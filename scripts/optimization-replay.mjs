#!/usr/bin/env node
import { realpathSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import packageManifest from '../package.json' with { type: 'json' }
import { createServer } from 'vite'
import { z } from 'zod'
import { createInterface } from 'node:readline'
import { sameOptimStreamSourceStat, resolveOptimStreamSourceIdentity } from '../src/main/services/transcoding/OptimStreamSourceIdentity.mjs'
import { requireConfiguredOutputQuality, measureLocalVideo } from './optimization-measure-synthetic.mjs'
import { buildAliases } from '../buildAliases.mts'
import { protocolVersion, productionRequest, requestErrorEnvelope, validateAnchoredDiscoveryReport, resolveProductionDiscoverySolver, completedObservedNoQualification } from '../src/shared/optimstream-protocol.mjs'
import { resolveOptimStreamStorage } from '../src/main/services/transcoding/OptimStreamDataDirectory.mjs'

const root = path.resolve(import.meta.dirname, '..')
/** Finalize independently measured output evidence at the protocol boundary.
 * Selected execution and standalone verification share the configured gate. */
export function verifyOutputTerminal({policy, measurement, request, quality, scoringBackend, signal, error, sourceBytes, outputBytes}) {
  const receipt = { protocolVersion, operation: 'verify-output' }
  try {
    if(error!==undefined)throw error
    signal?.throwIfAborted()
    if(request.recommendationTier==='space-saver'){
      const limit=policy.spaceSaverOutputLimit(sourceBytes)
      if(request.minimumSavingsFraction!==policy.SPACE_SAVER_MINIMUM_SAVINGS_FRACTION||limit===undefined||!Number.isSafeInteger(outputBytes)||outputBytes<=0||outputBytes>limit)
        throw new Error('Completed output fails configured minimum total-file space-saver savings')
    }
    if(Object.hasOwn(request,'grainRemoval')||Object.hasOwn(request.approvedFinalist,'grainRemoval'))
      throw new Error('Retired GPU grain transform is not supported')
    requireConfiguredOutputQuality(policy,measurement,request.approvedFinalist.measurement,quality,request.qualityProfile,request.recommendationTier)
    return { receipt: { ...receipt, report: scoringBackend ? { ...quality, scoringBackend } : quality }, exitCode: 0 }
  } catch (error) {
    const kind = error instanceof measurement.OptimStreamTerminationError ? 'termination-unconfirmed'
      : signal?.aborted ? 'cancelled'
      : error instanceof measurement.FullOutputQualityRegressionError ? 'quality-regression'
      : 'verification-failed'
    return { receipt: { ...receipt, error: { kind, message: error instanceof Error ? error.message : String(error) } }, exitCode: 1 }
  }
}

async function verifyRequestedOutput(policy, measurement, modules, request, signal, onProgress) {
  try {
    signal?.throwIfAborted()
    if (request.measurementVersion !== policy.MEASUREMENT_VERSION)
      throw new Error('Approved finalist measurement version differs from installed OptimStream')
    const approvedMeasurement=request.approvedFinalist.measurement
    if(request.recommendationTier==='space-saver'&&!policy.meetsConfiguredQualityGate(approvedMeasurement,'maximum_savings'))
      throw new Error('Approved space-saver finalist fails configured quality gate')
    if(!policy.isOptimizationMetricBasis(approvedMeasurement.metricBasis)||approvedMeasurement.metricBasis.qualityContract!=='uncalibrated'||
      !policy.isComparableOptimStreamObservation(approvedMeasurement))
      throw new Error('Verification requires complete comparable native quality evidence from the approved finalist')
    const paths = [request.sourcePath, request.outputPath]
    const before = await Promise.all(paths.map(file => stat(file, { bigint: true })))
    if (before.some(file => !file.isFile()) || before[0].dev === before[1].dev && before[0].ino === before[1].ino)
      throw new Error('Verification requires distinct regular source and staged output files')
    const service = new measurement.MeasuredOptimizationService({ getFFmpegPath: () => modules.ffmpeg },
      new measurement.ChildProcessMeasurementRunner(true), { frameMetricScorer: modules.configuredFrameMetricScorer })
    if (modules.scoringBackend) await service.getMeasurementFingerprint(signal)
    if(Object.hasOwn(request,'grainRemoval')||Object.hasOwn(request.approvedFinalist,'grainRemoval'))
      throw new Error('Retired GPU grain transform is not supported')
    const { protocolVersion: _version, operation: _operation, measurementVersion: _measurementVersion,
      ffmpegPath: _ffmpeg, ffprobePath: _ffprobe,recommendationTier:_tier,minimumSavingsFraction:_margin, ...verification } = request
    const result = await service.verifyOutputQuality({ ...verification, signal, onProgress })
    signal?.throwIfAborted()
    const after = await Promise.all(paths.map(file => stat(file, { bigint: true })))
    if (before.some((file, index) => !sameOptimStreamSourceStat(file, after[index])))
      throw new Error('Source or staged output changed during quality verification')
    return verifyOutputTerminal({policy,measurement,request,quality:result,scoringBackend:modules.scoringBackend,signal,
      sourceBytes:Number(before[0].size),outputBytes:Number(before[1].size)})
  } catch (error) {
    return verifyOutputTerminal({policy,measurement,request,signal,error})
  }
}

/** Explicitly pinned operations may inspect the current environment, but must
 * not replace shared capability evidence with a snapshot they cannot admit. */
export async function persistMatchingCapabilitySnapshot(snapshots, value, expectedFingerprint, fingerprintSnapshot) {
  if (expectedFingerprint) {
    const { fingerprint, deviceEncoders, declaredPresetDomains, declaredCqDomains } = JSON.parse(value)
    const observed = fingerprintSnapshot({ snapshotFingerprint: fingerprint, deviceEncoders, declaredPresetDomains, declaredCqDomains })
    if (observed !== expectedFingerprint) return false
  }
  await snapshots.write(value)
  return true
}

/** Explicit software requests skip hardware discovery. */
export function encodingCapabilityScope(localFile) {
  const softwareOnly = localFile?.software === true || localFile?.encoderPolicy === 'software'
  return { softwareOnly, persistHardwareSnapshot: Boolean(localFile && !softwareOnly && !localFile.experiment) }
}

export async function withPolicy(run, measure = false, localFile = null, replayEngine = false, storageOnly = false) {
  if ((measure || localFile) && process.platform === 'win32') {
    const { ensureOptimStreamWindowsAffinity } = await import('../src/main/services/transcoding/FfmpegCpuBudget.ts')
    await ensureOptimStreamWindowsAffinity()
  }
  const vite = await createServer({
    root, configFile: false, resolve: { alias: buildAliases },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  try {
    let capabilitySnapshot, capabilityQueries = 0, capabilityRechecks = 0
    const capability = localFile && localFile.operation !== 'verify-output' ? await vite.ssrLoadModule('/src/main/services/transcoding/EncoderCapabilityService.ts') : null
    const store = localFile && localFile.operation !== 'verify-output' || storageOnly
      ? await vite.ssrLoadModule('/src/main/services/transcoding/EncoderCapabilitySnapshotStore.ts') : null
    const evidence = localFile && localFile.operation !== 'capabilities' && localFile.operation !== 'verify-output' || storageOnly
      ? await vite.ssrLoadModule('/src/main/services/transcoding/OptimStreamObservationStore.ts') : null
    const storage = store ? resolveOptimStreamStorage(store.canonicalTotalityDataDirectory(), store.standaloneTotalityDataDirectory()) : null
    if (storage?.ownership === 'legacy')
      process.stderr.write('OptimStream: retaining existing legacy observation store until coordinated cache migration.\n')
    if(storageOnly)return await run(evidence.createCanonicalOptimStreamObservationStore(storage))
    const {softwareOnly,persistHardwareSnapshot}=encodingCapabilityScope(localFile)
    const snapshots = store && persistHardwareSnapshot ? store.createEncoderCapabilitySnapshotStore(storage.directory) : null
    const capabilityDiagnostics = []
    const ffmpeg = localFile?.ffmpegPath ?? 'ffmpeg'
    const ffprobe = localFile?.ffprobePath ?? 'ffprobe'
    const probe = capability ? new capability.EncoderCapabilityService({
      getFFmpegPath: () => ffmpeg, isFFmpegAvailable: async () => true, softwareOnly,
      log: (level, category, message) => {
        if (level !== 'warn' && level !== 'error') {
          localFile.trace?.({ event: 'capability-progress', level, category, message })
          return
        }
        const diagnostic = { level, category, message }
        capabilityDiagnostics.push(diagnostic)
        if (localFile.trace) localFile.trace({ event: 'capability-diagnostic', ...diagnostic })
        else process.stderr.write('OptimStream capability ' + level + ': ' + message + '\n')
      },
      storage: snapshots ? {
        get: key => key === store.ENCODER_CAPABILITY_SNAPSHOT_KEY ? snapshots.read() : Promise.resolve(undefined),
        set: async (key, value) => {
          if (key === store.ENCODER_CAPABILITY_SNAPSHOT_KEY)
            await persistMatchingCapabilitySnapshot(snapshots, value, localFile.expectedCapabilityFingerprint,
              snapshot => probe.getCapabilitySnapshotFingerprint(snapshot))
        },
      } : undefined,
    }) : null
    const capabilities = () => capabilitySnapshot ??= (async () => {
      capabilityQueries++
      const snapshot = await probe.getCapabilities({ refresh: localFile.refreshCapabilities })
      return { snapshot, fingerprint: probe.getCapabilitySnapshotFingerprint(snapshot) }
    })()
    if (localFile?.operation === 'capabilities')
      return await run(undefined, undefined, undefined, { capabilities, capabilityQueries: () => capabilityQueries })
    const measurementExperiment = localFile?.experiment
      ? localFile.experiment.sampling === 'equal-gap'
        ? { tuningWindowPlanner: new (await vite.ssrLoadModule('/src/main/services/transcoding/MeasuredSamplePlan.ts')).EqualGapTuningWindowPlanner() }
        : {}
      : undefined
    const vmafxBackend = process.env.OPTIMSTREAM_VMAFX_BACKEND
    if (vmafxBackend && !['cuda', 'sycl', 'hip', 'metal', 'cpu'].includes(vmafxBackend))
      throw new Error('OPTIMSTREAM_VMAFX_BACKEND must be cuda, sycl, hip, metal or cpu')
    const configuredScorer = process.env.OPTIMSTREAM_VMAFX_FFMPEG
    if (configuredScorer && (!vmafxBackend || !path.isAbsolute(configuredScorer)))
      throw new Error('OPTIMSTREAM_VMAFX_FFMPEG requires an absolute path and OPTIMSTREAM_VMAFX_BACKEND')
    const scorerBinary = configuredScorer ? realpathSync(configuredScorer) : undefined
    if (scorerBinary && !(await stat(scorerBinary)).isFile())
      throw new Error('OPTIMSTREAM_VMAFX_FFMPEG must point to a regular executable file')
    // The built-in backend changes only frame scoring. Explicit sampling and
    // injected measurement overrides remain experiments.
    const configuredFrameMetricScorer = vmafxBackend
      ? new (await vite.ssrLoadModule('/src/main/services/transcoding/FrameMetricScorer.ts')).VmafxFrameMetricScorer(
          new (await vite.ssrLoadModule('/src/main/services/MeasuredOptimizationService.ts')).ChildProcessMeasurementRunner(), vmafxBackend, scorerBinary)
      : undefined
    if (localFile?.operation === 'verify-output')
      return await run(await vite.ssrLoadModule('/src/main/services/MeasuredOptimizationPolicy.ts'),
        await vite.ssrLoadModule('/src/main/services/MeasuredOptimizationService.ts'), undefined,
        { ffmpeg, ffprobe, configuredFrameMetricScorer, scoringBackend: vmafxBackend })
    const scoringResources = localFile && vmafxBackend === 'cuda' && storage ?
      (await vite.ssrLoadModule('/src/main/services/transcoding/EncoderCapabilityProbe.ts')).createScoringResourceOwner(storage.directory) : undefined
    const solver = await vite.ssrLoadModule('/src/main/services/OptimizationSolver.ts')
    return await run(await vite.ssrLoadModule('/src/main/services/MeasuredOptimizationPolicy.ts'), measure
      ? await vite.ssrLoadModule('/src/main/services/MeasuredOptimizationService.ts') : undefined,
      await vite.ssrLoadModule('/src/main/services/transcoding/OptimizationEncoderPolicy.ts'), localFile ? {
        solver, engine: await vite.ssrLoadModule('/src/main/services/OptimizationEngine.ts'),
        grain: await vite.ssrLoadModule('/src/main/services/transcoding/GrainPolicy.ts'),
        noise: localFile.noiseDiagnostics ? await vite.ssrLoadModule('/src/main/services/SourceNoiseDetector.ts') : undefined,
        parser: await vite.ssrLoadModule('/src/main/services/utils/ffprobeParser.ts'),
        packetScanner: await vite.ssrLoadModule('/src/main/services/utils/ffprobePacketScanner.ts'),
        codec: await vite.ssrLoadModule('/src/main/services/transcoding/OptimizationCodecPolicy.ts'),
        command: await vite.ssrLoadModule('/src/main/services/transcoding/TranscodeCommandFactory.ts'),
        fullFileEncoder: new (await vite.ssrLoadModule('/src/main/services/transcoding/FullFileEncoder.ts')).FfmpegFullFileEncoder(),
        ...(localFile.previewSampleIndex!==undefined?{ PreviewSampleEncoder: (await vite.ssrLoadModule('/src/main/services/transcoding/MeasuredSampleEncoder.ts')).FfmpegMeasuredSampleEncoder }:{}),
        verify: await vite.ssrLoadModule('/src/main/services/transcoding/VerifyPlannedStreams.ts'),
        cacheEvidence: localFile?.reviewResume ? await vite.ssrLoadModule('/src/main/services/transcoding/MeasuredCacheEvidence.ts') : undefined,
        eligibility: await vite.ssrLoadModule('/src/main/services/transcoding/OptimizationEncoderPolicy.ts'),
        registry: await vite.ssrLoadModule('/src/main/services/TranscodingCapabilities.ts'),
        config: (await vite.ssrLoadModule('/src/main/config/index.ts')).APP_CONFIG,
        options: localFile, ffmpeg, ffprobe, capabilities, capabilityQueries: () => capabilityQueries,
        measurementExperiment, configuredFrameMetricScorer, scoringBackend: vmafxBackend, scoringResources,
        equalGapPlanner: localFile.compareSolvers ? new (await vite.ssrLoadModule('/src/main/services/transcoding/MeasuredSamplePlan.ts')).EqualGapTuningWindowPlanner() : undefined,
        toolSource: localFile.ffmpegPath ? 'explicit' : 'path', capabilityDiagnostics,
        observationStore: evidence.createCanonicalOptimStreamObservationStore(storage),
        optimStreamWarmSource: evidence.optimStreamWarmSource,
        recheckCapabilities: async () => {
          capabilityRechecks++
          return probe.getCapabilitySnapshotFingerprint(await probe.getCapabilities({ verifyEnvironment: true }))
        },
        capabilityRechecks: () => capabilityRechecks,
      } : undefined, solver, replayEngine ? await vite.ssrLoadModule('/src/main/services/OptimizationEngine.ts') : undefined)
  } finally {
    await vite.close()
  }
}

export async function readEvidence(filePath, maximumBytes = 1024 * 1024) {
  if (filePath !== '-') {
    const file = await stat(filePath)
    if (!file.isFile() || file.size > maximumBytes) throw new Error('Evidence must be a regular JSON file of at most ' + maximumBytes / (1024 * 1024) + ' MiB')
    const bytes = await readFile(filePath)
    if (bytes.length > maximumBytes) throw new Error('Evidence exceeds ' + maximumBytes / (1024 * 1024) + ' MiB')
    return JSON.parse(bytes.toString('utf8'))
  }
  const chunks = []
  let totalBytes = 0
  for await (const chunk of process.stdin) {
    totalBytes += chunk.length
    if (totalBytes > maximumBytes) throw new Error('Evidence exceeds ' + maximumBytes / (1024 * 1024) + ' MiB')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export async function discoverCapabilities(options) {
  return withPolicy(async (_policy, _measurement, _encoderPolicy, modules) => {
    const { snapshot, fingerprint } = await modules.capabilities()
    return {
      fingerprint,
      detectedAt: snapshot.detectedAt,
      ffmpeg: snapshot.ffmpeg,
      engines: snapshot.engines,
      gpus: snapshot.gpus,
      deviceEncoders: snapshot.deviceEncoders,
      encodingMatrix: snapshot.encodingMatrix,
    }
  }, false, { ...options, operation: 'capabilities' })
}

async function main() {
  const args = process.argv.slice(2)
  if (args.length === 1 && args[0] === '--version') {
    console.log(JSON.stringify({ name: 'OptimStream', version: packageManifest.version, protocolVersion }))
    return
  }
  if (args[0] === '--request' && (args.length === 2 || args.length === 3 && args[2] === '--supervised' && args[1] !== '-')) {
    let request, supervisor, errorKind, lastPhase, started = false
    const startedAt = performance.now()
    const operation = () => request?.operation ?? (request?.reviewDirectory ? 'review'
      : request?.outputPath ? 'encode' : request ? 'discover' : 'request')
    const progress = (phase, evidence, event = 'optimization-progress') => {
      // Failure detail in this sample phase may include the inspected path.
      phase = phase.replace(/(Reference clip equivalence unavailable): .+$/s, '$1')
      if (phase !== 'request-start' && phase !== 'request-end') lastPhase = phase
      process.stderr.write(JSON.stringify({
        event, operation: operation(), phase, pid: process.pid,
        timestamp: new Date().toISOString(), elapsedMs: Math.round(performance.now() - startedAt), ...evidence,
      }) + '\n')
    }
    const start = () => { if (!started) { started = true; progress('request-start') } }
    let kind = 'invalid-request'
    try {
      request = productionRequest.parse(await readEvidence(args[1], args[2] === '--supervised' ? 32 * 1024 * 1024 : undefined))
      kind = 'request-failed'
      start()
      if (request.operation === 'capabilities') {
        if (args[2] === '--supervised') throw new Error('Capability requests do not use supervised media execution')
        const { refreshCapabilities, ffmpegPath, ffprobePath } = request
        progress('encoder-capabilities')
        const report = await discoverCapabilities({ refreshCapabilities, ffmpegPath, ffprobePath })
        console.log(JSON.stringify({ protocolVersion, operation: 'capabilities', report }))
        return
      }
      if (request.operation === 'identify-source') {
        if (args[2] === '--supervised') throw new Error('Source identity requests do not use supervised media execution')
        progress('source-identity')
        const sourceIdentity = await resolveOptimStreamSourceIdentity(request.sourcePath, { expectedSourceKey: request.expectedSourceKey })
        console.log(JSON.stringify({ protocolVersion, operation: 'identify-source', sourceIdentity }))
        return
      }
      if (request.reviewResume && args[2] !== '--supervised') throw new Error('Review resume requires supervised application playback validation')
      if (args[2] === '--supervised' && request.reviewDirectory && (request.measurementVersion === undefined || request.searchVersion === undefined ||
          !request.expectedCapabilityFingerprint || !request.expectedMeasurementFingerprint || !request.samplePositions || request.sampleDurationSeconds === undefined))
        throw new Error('Supervised review requires explicit search, measurement, capability and sample-plan contracts')
      if (process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_QUALIFICATION === '1' || process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_CALIBRATION)
        throw new Error('Production requests cannot run in experimental calibration mode')
      // A supervised caller keeps stdin open for the lifetime of the job.
      // Closing it requests cancellation without killing FFmpeg's supervisor.
      supervisor = args[2] === '--supervised' ? new AbortController() : undefined
      const cancel = () => supervisor?.abort(new DOMException('OptimStream caller disconnected', 'AbortError'))
      const reviewAcknowledgements = supervisor && request.reviewDirectory ? createInterface({ input: process.stdin, crlfDelay: Infinity }) : undefined
      const acknowledgements = reviewAcknowledgements?.[Symbol.asyncIterator]()
      let reviewSequence = 0
      if (supervisor) {
        process.stdin.once('end', cancel)
        process.stdin.once('error', cancel)
        process.stdin.resume()
      }
      try {
        if (request.operation === 'verify-output') {
          progress('verify-output')
          const result = await withPolicy((policy, measurement, _, modules) =>
            verifyRequestedOutput(policy, measurement, modules, request, supervisor?.signal,
              phase => progress(phase, undefined, 'verification-progress')),
        true, { operation: 'verify-output', ffmpegPath: request.ffmpegPath, ffprobePath: request.ffprobePath })
          console.log(JSON.stringify(result.receipt))
          process.exitCode = result.exitCode
          errorKind = result.receipt.error?.kind
          return
        }
        const { sourcePath, outputPath, protocolVersion: version, ...requestOptions } = request
        const preview = request.operation==='preview-selection'
        const selection = request.operation==='encode-selection'||preview?request.selection:undefined
        const options = selection ? {
          expectedSourceKey:request.expectedSourceKey, ffmpegPath:request.ffmpegPath, ffprobePath:request.ffprobePath,
          measurementVersion:selection.measurementVersion, searchVersion:selection.searchVersion,
          expectedCapabilityFingerprint:selection.capabilityFingerprint, expectedMeasurementFingerprint:selection.measurementFingerprint,
          targetCodec:selection.targetCodec, encoderPolicy:selection.encoderPolicy, gpuId:selection.gpuId,
          grainPolicy:selection.grainPolicy, outputContainer:selection.outputContainer, qualityProfile:selection.qualityProfile,
          samplePositions:selection.samplePositions, sampleDurationSeconds:selection.sampleDurationSeconds,
          ...(selection.streamSelection!==undefined?{streamSelection:selection.streamSelection}:{}),
          ...(selection.audioConversions!==undefined?{audioConversions:selection.audioConversions}:{}),
          selectedExecution:selection,
          ...(preview?{previewSampleIndex:request.sampleIndex}:{}),
          encodeTimeoutSeconds:request.encodeTimeoutSeconds, verificationTimeoutSeconds:request.verificationTimeoutSeconds,
        } : { ...requestOptions, solverKind: resolveProductionDiscoverySolver(request) }
        const onProgress = request.reviewDirectory ? undefined : progress
        const reviewEvent = options.reviewDirectory ? async event => {
          supervisor?.signal.throwIfAborted()
          const sequence = ++reviewSequence
          await new Promise((resolve, reject) => process.stderr.write(JSON.stringify({ ...event, sequence }) + '\n', error => error ? reject(error) : resolve()))
          if (!acknowledgements) return
          const response = await acknowledgements.next()
          supervisor.signal.throwIfAborted()
          if (response.done) throw new Error('Review acknowledgement stream closed')
          const ack = z.strictObject({
            sequence: z.literal(sequence),
            blockers: z.array(z.string()).optional(),
            error: z.string().min(1).optional(),
          }).parse(JSON.parse(response.value))
          if (ack.error) throw new Error('Application rejected review checkpoint: ' + ack.error)
          if (event.event === 'review-validate-sample' && ack.blockers === undefined)
            throw new Error('Review sample acknowledgement requires playback findings')
          if (event.event !== 'review-validate-sample' && ack.blockers !== undefined)
            throw new Error('Unexpected playback findings for review checkpoint')
          return ack.blockers
        } : undefined
        let report
        try {
          report = await withPolicy((policy, measurement, _, modules) => measureLocalVideo(policy, measurement, modules, sourcePath),
            true, { ...options, encodeTo: outputPath,
              signal: preview ? AbortSignal.any([AbortSignal.timeout(request.timeoutSeconds*1000),
                ...(supervisor?[supervisor.signal]:[])]) : supervisor?.signal, reviewEvent, onProgress })
        } catch (error) {
          if (!acknowledgements) throw error
          const kind = error?.name === 'OptimStreamTerminationError' ? 'termination-unconfirmed'
            : supervisor.signal.aborted ? 'cancelled' : 'review-failed'
          console.log(JSON.stringify({ protocolVersion: version, operation: 'review', error: {
            kind, message: error instanceof Error ? error.message : String(error),
          } }))
          process.exitCode = 1
          errorKind = kind
          return
        }
        if(!selection&&options.solverKind==='anchored-replacement-experimental')
          validateAnchoredDiscoveryReport(report,options.expectedSourceKey)
        if(preview&&report.preview?.status!=='decoded-sample')
          throw new Error('Selected preview did not deliver a decoded presentation sample')
        console.log(JSON.stringify({ protocolVersion: version,
          ...(request.reviewDirectory?{operation:'review'}:preview?{operation:'preview-selection'}:selection?{operation:'encode-selection'}:{}), report }))
        process.exitCode = optimizationResultExitCode(report)
      } finally {
        reviewAcknowledgements?.close()
        if (supervisor) {
          process.stdin.off('end', cancel)
          process.stdin.off('error', cancel)
          process.stdin.destroy()
        }
      }
      return
    } catch (error) {
      const failure = error?.name === 'OptimStreamTerminationError' ? 'termination-unconfirmed'
        : supervisor?.signal.aborted ? 'cancelled' : kind
      const message = error instanceof Error ? error.message : String(error)
      const receipt = requestErrorEnvelope.parse({ protocolVersion, operation: operation(), error: {
        kind: failure, message: message || failure,
      } })
      console.log(JSON.stringify(receipt))
      process.exitCode = 1
      errorKind = failure
    } finally {
      start()
      progress('request-end', { exitCode: process.exitCode ?? 0, ...(errorKind ? { errorKind } : {}), ...(lastPhase ? { lastPhase } : {}) })
    }
    return
  }
  if (args.length === 1 && args[0] === '--help') {
    console.log('Usage: optimstream --request <json-file|-> [--supervised] | --version | --help')
    return
  }
  throw new Error('Unsupported OptimStream CLI arguments; use --help')
}

/** A complete keep-original verdict is successful; incomplete evidence is not. */
export function optimizationResultExitCode(result) {
  if(result.evidenceKind==='selection-preview-v1') return result.preview?.status==='decoded-sample'?0:2
  if(result.evidenceKind==='sample-to-full-quality-shadow-v1')return result.status==='shadow-evaluated'?0:2
  if(result.evidenceKind==='bounded-context-study')return result.partial?2:0
  if (result.evidenceKind === 'matched-recorded-search-comparison') return result.comparisonComplete ? 0 : 2
  if (typeof result.replayComplete === 'boolean') return result.replayComplete ? 0 : 2
  if (result.encoding?.status === 'verified-output') return 0
  if (['not-qualified', 'encoding-incomplete', 'verification-incomplete', 'no-verified-output'].includes(result.encoding?.status) || result.decision === 'no-comparable-model-observations' ||
    result.decision === 'unsupported-scoring-domain') return 2
  if (result.decision === 'observed-no-qualification') return completedObservedNoQualification(result)?0:2
  return result.comparison === null || result.partial === true || result.attempted === 0 ||
    result.finalistValidation?.status === 'insufficient-validation' || result.encoding?.status === 'not-qualified' ? 2 : 0
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) {
  try { await main() }
  catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}
