#!/usr/bin/env node
import { realpathSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'
import { z } from 'zod'
import { isFinitePanelBounds } from '../src/main/services/transcoding/MeasuredSamplePlan.ts'
import { isDeepStrictEqual } from 'node:util'
import { createInterface } from 'node:readline'
import { candidateEncodingKey, sameOptimStreamSourceStat, resolveOptimStreamSourceIdentity } from '../src/main/services/transcoding/OptimStreamSourceIdentity.mjs'
import { probeSourceMetadata, optimStreamReportBinding, requireConfiguredOutputQuality, compareOptimStreamReplay, replayEconomicStopping, replaySeededSearch, compareSeededSearchPolicies, compareSameFamilyCatalogue, measureLocalVideo } from './optimization-measure-synthetic.mjs'
import { buildAliases } from '../buildAliases.mts'
import { codec, protocolVersion, productionRequest, requestErrorEnvelope, validateAnchoredDiscoveryReport, resolveProductionDiscoverySolver, completedObservedNoQualification } from '../src/shared/optimstream-protocol.mjs'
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

const capabilitySnapshot = z.strictObject({
  gpus: z.array(z.strictObject({ id: z.string().min(1), vendor: z.enum(['NVIDIA', 'Intel', 'AMD', 'Apple', 'Unknown']) })).max(8),
  deviceEncoders: z.record(z.string(), z.array(z.string().min(1)).max(16)),
  declaredPresetDomains: z.record(z.string(), z.array(z.string().min(1))).optional(),
  declaredCqDomains: z.record(z.string(), z.tuple([z.number().positive(), z.number().positive()]).nullable()).optional(),
})
const candidate = z.strictObject({
  encoder: z.string().min(1), gpuId: z.string().min(1).optional(), preset: z.string().min(1), quality: z.number(),
  outputBytes: z.number().int().positive(), sampledDurationSeconds: z.number().positive(),
  encodingDurationMs: z.number().nonnegative().optional(),
  vmafMean: z.number().min(0).max(100), vmafP5: z.number().min(0).max(100), cambiMean: z.number().nonnegative(),
  sampleResponseFingerprint: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  incompleteMeasurement: z.boolean(), playbackBlockers: z.array(z.string()),
  qualityRejectedReason: z.string().min(1).optional(),
})
const inputSchema = z.strictObject({
  evidenceKind: z.enum(['synthetic-fixture', 'recorded-evidence']),
  measurementVersion: z.number().int(), searchVersion: z.number().int(),
  scopeKey: z.string().min(1), measuredAt: z.iso.datetime(),
  targetCodec: codec, qualityProfile: z.enum(['transparent', 'balanced', 'maximum_savings']),
  maximumOutputBytesPerSecond: z.number().positive(),
  currentRateLimits: z.record(z.string(), z.number().positive()).optional(),
  hardwareDevices: z.array(z.strictObject({ encoder: z.string().min(1), gpuId: z.string().min(1) })).min(1).max(8).optional(),
  capabilitySnapshot: capabilitySnapshot.optional(),
  measurements: z.array(candidate).min(1).max(256),
  calibrationEvidence: z.array(z.strictObject({
    scopeKey: z.string().min(1), sourceCodec: z.string().min(1), targetCodec: codec,
    role: z.enum(['calibration', 'holdout']), mediaItemId: z.number().int().positive(),
    measuredCandidate: candidate, preflightValidated: z.boolean(),
    maximumOutputBytesPerSecond: z.number().positive(), rateLimit: z.number().positive().optional(),
  })).max(512),
})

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

export function hardwareFixture(policy) {
  const hardware = { encoder: 'nvenc_h265', gpuId: 'synthetic-hardware' }
  const scopeKey = 'synthetic-h264-to-hevc'
  const maximumOutputBytesPerSecond = 1000
  const point = (quality, vmafMean, vmafP5) => ({
    ...hardware, preset: 'p6', quality, vmafMean, vmafP5, cambiMean: 2,
    outputBytes: 30000 - quality * 450, sampledDurationSeconds: 30,
    encodingDurationMs: 2500 - quality * 10, incompleteMeasurement: false, playbackBlockers: [],
  })
  const measurements = [point(1, 99, 98), point(18, 98, 97), point(24, 96, 94), point(24.5, 95, 92.5), point(25, 94, 91), point(25.5, 93.5, 90.5), point(27, 92, 89), point(30, 90, 87)]
  return {
    evidenceKind: 'synthetic-fixture', measurementVersion: policy.MEASUREMENT_VERSION, searchVersion: policy.OPTIMIZATION_SEARCH_VERSION,
    scopeKey, measuredAt: '2026-12-03T00:00:00Z', targetCodec: 'hevc', qualityProfile: 'transparent',
    maximumOutputBytesPerSecond,
    // This synthetic evidence intentionally covers one declared preset, not
    // the expanded automatic production domain of an actual device.
    capabilitySnapshot:{gpus:[{id:hardware.gpuId,vendor:'NVIDIA'}],
      deviceEncoders:{[hardware.gpuId]:[hardware.encoder]},declaredPresetDomains:{[hardware.encoder]:['p6']}},
    measurements,
    calibrationEvidence: [1, 2, 3].map(mediaItemId => ({
      scopeKey, sourceCodec: 'h264', targetCodec: 'hevc', mediaItemId, role: mediaItemId === 3 ? 'holdout' : 'calibration',
      measuredCandidate: point(24, 96, 94), preflightValidated: true, maximumOutputBytesPerSecond,
    })),
  }
}

function replayWithPolicy(policy, encoderPolicy, raw) {
  const input = inputSchema.parse(raw)
  if (input.measurementVersion !== policy.MEASUREMENT_VERSION || input.searchVersion !== policy.OPTIMIZATION_SEARCH_VERSION) {
    throw new Error('Evidence versions do not match the current measurement and search policy')
  }
  const { targetCodec, qualityProfile, maximumOutputBytesPerSecond, hardwareDevices } = input
  const snapshot = input.capabilitySnapshot
  if (Boolean(snapshot) === Boolean(hardwareDevices)) throw new Error('Supply exactly one capability snapshot or legacy hardware device list')
  if (snapshot && new Set(snapshot.gpus.map(gpu => gpu.id)).size !== snapshot.gpus.length) throw new Error('Duplicate capability GPU identity')
  if (snapshot?.gpus.some(gpu => gpu.id === 'software')) throw new Error('Reserved capability GPU identity')
  if (snapshot?.declaredCqDomains !== undefined && !encoderPolicy.hasDeclaredCqDomains(snapshot.deviceEncoders, snapshot.declaredCqDomains))
    throw new Error('Invalid declared VBR CQ domain in replay snapshot')
  for (const row of [...input.measurements, ...input.calibrationEvidence.map(entry => entry.measuredCandidate)]) {
    const step = encoderPolicy.optimStreamQualityStep(row.encoder)
    if (!Number.isSafeInteger(row.quality / step) || row.quality < 0 || encoderPolicy.optimStreamUsesNvenc(row.encoder) && row.quality === 0)
      throw new Error('Replay quality is outside the explicit encoder lattice')
  }
  if (snapshot?.declaredCqDomains !== undefined) for (const row of input.measurements) {
    if (!encoderPolicy.optimStreamUsesNvenc(row.encoder)) continue
    const bounds = snapshot.declaredCqDomains[row.encoder]
    if (!bounds || row.quality < bounds[0] || row.quality > bounds[1]) throw new Error('Replay observation is outside the declared VBR CQ domain')
  }
  const devices = snapshot ? encoderPolicy.verifiedOptimizationDevices(targetCodec, snapshot) : hardwareDevices
  if (!devices.length) throw new Error('No registered, verified encoders for the target codec')
  const measurements = new Map(input.measurements.map(row => [policy.candidateEncodingKey(row), row]))
  if (measurements.size !== input.measurements.length) throw new Error('Duplicate measurement candidate identity')
  if (new Set(devices.map(policy.candidateDeviceKey)).size !== devices.length) throw new Error('Duplicate hardware device identity')
  const rateLimits = input.currentRateLimits ?? {}
  const entries = policy.scopedCalibrationEntries(policy.buildValidatedCalibrationEntries(input.calibrationEvidence, input.measuredAt), input.scopeKey, rateLimits)

  function run(entriesForArm) {
    const prior = { entries: entriesForArm, targetCodec, maximumOutputBytesPerSecond }
    const options = { ...prior, profile: qualityProfile }
    // The optional snapshot includes software as well as all verified hardware.
    // Use the canonical automatic domain per device; priors cannot delete a device.
    const ladder = snapshot ? devices.flatMap(device => device.gpuId === undefined
      ? policy.buildCandidateLadder(targetCodec, 'automatic', device.encoder, undefined, options, device.declaredPresets)
      : policy.buildCandidateLadder(targetCodec, 'automatic', undefined, [device], options))
      : policy.buildCandidateLadder(targetCodec, 'automatic', undefined, devices, options)
    const groups = Map.groupBy(ladder, policy.candidateFamilyKey)
    const budget = groups.size * policy.MAX_MEASURED_CANDIDATES_PER_PRESET
    const measured = []
    const seededFamilies = new Set()
    const report = missing => ({
      ...(snapshot ? { sampledFamilies: seededFamilies.size, eligibleFamilies: groups.size } : {}),
      budget,
      sequence: measured.map(({ encoder, gpuId, preset, quality }) => ({ encoder, gpuId, preset, quality })),
      evidenceEncodingMs: measured.every(point => point.encodingDurationMs !== undefined)
        ? measured.reduce((sum, point) => sum + point.encodingDurationMs, 0) : null,
      ...(missing ? { decision: 'missing-replay-evidence', missing } : {}),
    })
    while (measured.length < budget) {
      // Explore every eligible family (including software) once before refining.
      // Candidate proposals within each family always come from the real search.
      const unseeded = snapshot && [...groups].find(([key]) => !seededFamilies.has(key))?.[1]
      const next = policy.nextCandidateSearch(unseeded || ladder, measured, qualityProfile, policy.MAX_MEASURED_CANDIDATES_PER_PRESET, prior)
      if (!next.length) break
      for (const proposal of next) {
        const observation = measurements.get(policy.candidateEncodingKey(proposal))
        if (!observation) return report(proposal)
        measured.push(observation)
        seededFamilies.add(policy.candidateFamilyKey(observation))
      }
    }
    try {
      const chosen = policy.selectMeasuredCandidate(qualityProfile, measured, maximumOutputBytesPerSecond)
      const fullyTimed = measured.every(row => row.encodingDurationMs !== undefined)
      return {
        ...report(), decision: 'qualified-in-replay', selected: chosen,
        ...(snapshot ? {
          // Unknown encoding work cannot yield a complete time-aware frontier.
          measuredFrontier: fullyTimed ? policy.getNonDominatedMeasuredCandidates(qualityProfile, measured, maximumOutputBytesPerSecond) : null,
          frontierWorkScope: 'observed sample encoding duration only; not full search overhead',
          nominalQualityScope: 'ordered only within encoder, device, preset and fixed rate-control scope; not a work estimate',
        } : {}),
      }
    } catch (error) {
      if (!(error instanceof policy.MeasuredQualityError)) throw error
      return { ...report(), decision: error.decisionStatus }
    }
  }

  const baseline = run([])
  const calibrated = run(entries)
  const complete = !baseline.missing && !calibrated.missing
  return {
    evidenceKind: input.evidenceKind, policy: { measurementVersion: policy.MEASUREMENT_VERSION, searchVersion: policy.OPTIMIZATION_SEARCH_VERSION },
    mode: snapshot ? 'all-eligible-encoders-replay' : 'automatic-hardware-policy-replay', targetCodec, qualityProfile,
    ...(snapshot ? { eligibleDevices: devices } : {}),
    calibrationPriors: entries.length, runtimeMeasured: false, baseline, calibrated,
    comparison: complete ? {
      candidateCountChange: calibrated.sequence.length - baseline.sequence.length,
      sameSelectedCandidate: baseline.selected && calibrated.selected
        ? policy.candidateEncodingKey(baseline.selected) === policy.candidateEncodingKey(calibrated.selected) : null,
    } : null,
  }
}

export function replayOptimizationEvidence(input) {
  return withPolicy((policy, _, encoderPolicy) => replayWithPolicy(policy, encoderPolicy, input))
}

export function replayOptimizationFixture() {
  return withPolicy((policy, _, encoderPolicy) => replayWithPolicy(policy, encoderPolicy, hardwareFixture(policy)))
}

const replayQualityProfile = z.enum(['balanced', 'transparent', 'maximum_savings'])
const replayPoint = candidate.pick({ encoder: true, gpuId: true, preset: true, quality: true }).extend({ quality: z.number() })
const replayCoordinate = replayPoint.extend({ measuredRateControlMode: z.enum(['nvenc-hevc-constqp','libaom-constrained-quality']).optional(), measuredTargetRateKbps: z.number().int().positive().optional(),
    measuredBitDepth: z.union([z.literal(8), z.literal(10)]).optional(), measuredEncoderControl: z.string().optional() })
const grainSourceFields = { signalledFrames: z.number().int().nonnegative().optional(), nativeNoise: z.unknown().optional() }
const grainFrameCount = z.number().int().positive()
const grainVmaf = z.number().min(0).max(100)
const grainWindow = z.union([
  z.strictObject({ sampleIndex: z.number().int().nonnegative(), acceptanceEvaluated: z.literal(false),
    source: z.strictObject({ ...grainSourceFields, status: z.literal('unavailable'), reason: z.enum(['unsupported-filter', 'unsupported-reference-transform', 'unsupported-metric']) }) }),
  z.strictObject({ sampleIndex: z.number().int().nonnegative(), acceptanceEvaluated: z.literal(false),
    source: z.strictObject({ ...grainSourceFields, status: z.literal('measured'), sourceRemoved: z.strictObject({ frames: grainFrameCount,
      bitDepth: z.union([z.literal(8), z.literal(10)]), normalizedRms: z.strictObject({ y: z.number().nonnegative(), u: z.number().nonnegative(), v: z.number().nonnegative() }) }) }),
    structural: z.strictObject({ frames: grainFrameCount, vmafMean: grainVmaf, vmafP5: grainVmaf, cambiMean: z.number().nonnegative() }),
    synthesis: z.union([z.strictObject({ status: z.literal('measured'), frames: grainFrameCount, observedAv1GrainSideDataRecords: z.number().int().nonnegative(), differingDecodedFrameChecksums: z.number().int().nonnegative() }),
      z.strictObject({ status: z.literal('unavailable'), reason: z.literal('decoder-unavailable') })]).optional() }),
])
const replayBound = replayCoordinate.extend({ reason: z.literal('sampled-projection-proven-no-savings'),
  prefixOutputBytes: z.number().positive(), plannedSampleDurationSeconds: z.number().positive(),
  maximumSampleOutputBytesPerSecond: z.number().positive(), encodedWindows: z.number().int().positive(), scoredWindows: z.number().int().nonnegative(),
})
const replayCensored = replayBound.extend({ probeWallMs: z.number().nonnegative().optional() })
const replayQualityPair = z.strictObject({vmafMean: z.number().min(0).max(100), vmafP5: z.number().min(0).max(100)})
const replayRow = replayCoordinate.extend({
    pooledStructuralVmaf: replayQualityPair.extend({frames: z.number().int().positive()}).optional(),
    stratifiedPanelEvidence: replayQualityPair.extend({target: z.literal('declared-finite-panel'),
      estimatedPopulationSeconds: z.number().positive(), statisticalCoverage: z.literal(false),
      videoBytesPerSecond: z.number().positive(), encodeSecondsPerSampleSecond: z.number().positive(),
      cambiMean: z.number().nonnegative(), structural: replayQualityPair.optional(),
      finitePanelBounds: z.custom(isFinitePanelBounds).optional()}).nullable().optional(),
    grainDiagnostics: z.array(grainWindow).optional(),
    sourceSelfVmaf: grainVmaf.optional(), sourceCambiMean: z.number().nonnegative().optional(),
    outputBytes: z.number().positive(), sampledDurationSeconds: z.number().positive(), encodingDurationMs: z.number().nonnegative().optional(),
    vmafMean: z.number(), vmafP5: z.number(), cambiMean: z.number().nonnegative(),
    incompleteMeasurement: z.boolean().optional(), qualityRejectedReason: z.string().optional(),
    playbackBlockers: z.array(z.string()).optional(), probeWallMs: z.number().nonnegative().optional(),
    metricBasis: z.unknown().optional(), sampleResponseFingerprint: z.string().optional(),
  })
const replayBudget = z.strictObject({ probeLimit: z.number().int().min(1).max(2048), encodeBudgetMs: z.number().positive(),
  costBasis: z.enum(['encode', 'probe-wall']), solverKinds: z.array(z.string()).min(1).optional() })
const replayNativeObjective = z.strictObject({
  metricModel: z.enum(['vmaf_v1.0.16_3d0h','vmaf_v1.0.16_1d5h_2160','hdr_vmaf_v1.1.8_3d0h','hdr_vmaf_v1.1.8_1d5h_2160']),
  qualityBasis: z.enum(['primary-reference','symmetric-filtered']),
  sourceBytes: z.number().int().positive(), sourceRate: z.number().positive(), retainedRate: z.number().nonnegative(), sourceDurationSeconds: z.number().positive(),
})
const replayTransferSource = z.strictObject({sourceSha256:z.string().regex(/^[a-f0-9]{64}$/),group:z.string().min(1)})
const replayTransferRow = z.strictObject({point:replayCoordinate,sourceSha256:replayTransferSource.shape.sourceSha256,
  rateRatio:z.number().positive(),sourceRateRatio:z.number().positive(),censored:z.literal(true).optional(),
  p5:grainVmaf.optional(),mean:grainVmaf.optional(),structuralP5:grainVmaf.optional(),structuralMean:grainVmaf.optional(),
  cambi:z.number().nonnegative().optional(),probeSecondsPerSampleSecond:z.number().positive().optional(),
  encodeSecondsPerSampleSecond:z.number().positive().optional()})
const replayQualification = z.strictObject({
  effortReference:z.number().positive(),referenceBasis:z.enum(['training-only','declared-source']),
  checkpoints:z.array(z.number().int().positive()).min(1).max(2048),
  transfer:z.strictObject({evidenceKind:z.literal('synthetic-fixture'),tier:z.enum(['none','cross-group','partial-same-group']),
    target:replayTransferSource,trainingSources:z.array(replayTransferSource).max(2048),history:z.array(replayTransferRow).max(2048)}).optional()
})
const replayManifest = z.strictObject({ catalogue: z.array(replayCoordinate).min(1).max(2048),
    objectiveMode: z.enum(['legacy-non-production','native-anchored']).optional(),
    nativeObjective: replayNativeObjective.optional(), qualification: replayQualification.optional(),
    measurements: z.array(replayRow).max(2048), sizeLowerBounds: z.array(replayCensored).max(2048).optional(), qualityProfile: replayQualityProfile, maximumOutputBytesPerSecond: z.number().positive(),
    ...replayBudget.shape, costBasis: replayBudget.shape.costBasis.optional() })

export function replayOptimStreamBenchmark(input) {
  const data = replayManifest.parse(input)
  return withPolicy((policy, _, encoders, _modules, solver) => {
    const bases = data.measurements.map(row => row.metricBasis)
    if (bases.some(basis => basis !== undefined && !policy.isOptimizationMetricBasis(basis)) ||
        new Set(bases.map(basis => basis?.model ?? 'legacy')).size > 1) {
      throw new Error('OptimStream replay requires a single verified scoring scope')
    }
    if (new Set([...data.catalogue, ...data.measurements].map(row => row.measuredBitDepth)).size > 1 &&
        !(bases.length && bases.every(basis => basis?.domain === 'sdr' && basis.qualityContract === 'uncalibrated'))) {
      throw new Error('OptimStream replay requires one candidate-depth scoring scope; cross-depth evidence is not calibrated')
    }
    for (const point of [...data.catalogue, ...data.measurements, ...(data.sizeLowerBounds ?? []), ...(data.qualification?.transfer?.history.map(row=>row.point)??[])]) if (point.measuredEncoderControl) {
      encoders.parseMeasuredEncoderControl(point.measuredEncoderControl, point.encoder)
    }
    return compareOptimStreamReplay(policy, { ...data, solverModule: solver })
  })
}

/** Replay a source-bound fixed capture, not the result of an adaptive search.
 * Missing coordinates remain in the oracle catalogue and are never imputed. */
export async function replayOptimStreamCapture(report, events, options) {
  const budget = replayBudget.parse(options)
  const starts = events.filter(event => event.event === 'search-start')
  if (starts.length !== 1 || optimStreamReportBinding(report, starts[0]) !== 'exact')
    throw new Error('Capture replay requires one source-bound search-start event')
  if (report.evidenceKind !== 'local-file-sample' || report.runtimeMeasured !== true ||
      report.executionMode !== 'isolated-search' || report.benchmarkCaptureMetric !== 'v1' ||
      !Array.isArray(report.benchmarkCapture) || !report.benchmarkCapture.length ||
      !Array.isArray(report.measurements) || (!report.measurements.length && !report.sampledSavingsRejections?.length))
    throw new Error('Capture replay requires isolated v1 fixed-catalogue measurement evidence')
  const catalogue = report.benchmarkCapture.map(point => replayCoordinate.strip().parse(point))
  const keys = new Set(catalogue.map(candidateEncodingKey))
  const observed = new Map(), censored = new Map(), attempted = new Set()
  for (const event of events.filter(event => event.event === 'probe-result' && event.phase === 'tuning')) {
    const rejections = event.savingsRejections ?? []
    if (!Array.isArray(event.scores) || !Array.isArray(rejections) || event.scores.length + rejections.length > 1)
      throw new Error('Expected isolated single-coordinate probe evidence')
    const key = candidateEncodingKey(event.point)
    if (!keys.has(key) || attempted.has(key)) throw new Error('Duplicate or mismatched capture trace coordinate')
    attempted.add(key)
    if (event.scores.length) {
      const row = replayRow.strip().parse({ ...event.scores[0], probeWallMs: event.probeWallMs })
      if (candidateEncodingKey(row) !== key) throw new Error('Duplicate or mismatched capture trace coordinate')
      observed.set(key, row)
    } else if (rejections.length) {
      const bound = replayBound.strip().parse(rejections[0])
      if (candidateEncodingKey(bound) !== key) throw new Error('Duplicate or mismatched capture trace coordinate')
      censored.set(key, { bound, probeWallMs: event.probeWallMs })
    }
  }
  const compactTrace = events.some(event => event.traceSchema === 2)
  const compactCandidate = value => {
    const { samplePaths: _samplePaths, finalistValidation: _finalistValidation,
      grainDiagnostics: _grainDiagnostics, ...compact } = value
    return compact
  }
  const measurements = report.measurements.map(raw => {
    const row = replayRow.strip().parse(raw)
    const traceRow = observed.get(candidateEncodingKey(row))
    if (!traceRow || !isDeepStrictEqual(compactTrace ? compactCandidate(row) : row, traceRow))
      throw new Error('Capture report measurements disagree with trace')
    return row
  })
  if (observed.size !== measurements.length) throw new Error('Capture trace contains unreported measurements')
  const sizeLowerBounds = (report.sampledSavingsRejections ?? []).map(raw => {
    const bound = replayBound.strip().parse(raw)
    const receipt = censored.get(candidateEncodingKey(bound))
    if (!receipt || !isDeepStrictEqual(bound, receipt.bound)) throw new Error('Capture report size rejections disagree with trace')
    return { ...bound, probeWallMs: receipt.probeWallMs }
  })
  if (censored.size !== sizeLowerBounds.length) throw new Error('Capture trace contains unreported size rejections')
  const result = await replayOptimStreamBenchmark({ ...budget, catalogue, measurements, sizeLowerBounds,
    qualityProfile: report.qualityProfile, maximumOutputBytesPerSecond: report.maximumOutputBytesPerSecond })
  return { ...result, evidenceKind: 'recorded-fixed-capture-replay', sourceBinding: 'exact',
    sourceIdentity: report.sourceIdentity, measurementScope: report.measurementScope,
    measurementVersion: report.measurementVersion, recordedSearchVersion: report.searchVersion,
    replayComplete: Object.values(result.strategies).every(run => !['missing-measurement', 'missing-probe-wall-time',
      'missing-encode-time', 'out-of-catalogue-or-repeat'].includes(run.stop)) }
}

export function replayOptimStreamSeed(events, lookaheadRefinement) {
  return withPolicy((policy, _measurement, _encoderPolicy, _modules, _solver, engine) =>
    replaySeededSearch(policy, engine, events, lookaheadRefinement), false, null, true)
}

export function compareOptimStreamSeedPolicies(events, refinement) {
  return withPolicy((policy, _measurement, _encoderPolicy, _modules, _solver, engine) =>
    compareSeededSearchPolicies(policy, engine, events, refinement), false, null, true)
}

export function replayOptimStreamStopping(report, events) {
  return withPolicy(policy => replayEconomicStopping(policy, report, events))
}

export function replaySingleFamilyBenchmark({ observations, mode = 'software', targetCodec = 'hevc', encoder, preset, qualityProfile, maximumOutputBytesPerSecond, dense = false }) {
  return withPolicy(policy => {
    const anchors = policy.buildCandidateLadder(targetCodec, mode, encoder).filter(point => point.preset === preset)
    const low = Math.min(...anchors.map(point => point.quality)), high = Math.max(...anchors.map(point => point.quality))
    const catalogue = dense && anchors.length
      ? Array.from({ length: high - low + 1 }, (_, offset) => ({ ...anchors[0], quality: low + offset }))
      : anchors
    return compareSameFamilyCatalogue(policy, { catalogue, measurements: observations, qualityProfile, maximumOutputBytesPerSecond })
  })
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
    return { fingerprint, detectedAt: snapshot.detectedAt, deviceEncoders: snapshot.deviceEncoders }
  }, false, { ...options, operation: 'capabilities' })
}

async function main() {
  const args = process.argv.slice(2)
  if (args.length === 1 && args[0] === '--version') {
    console.log(JSON.stringify({ name: 'OptimStream', protocolVersion }))
    return
  }
  if (args[0] === '--request' && (args.length === 2 || args.length === 3 && args[2] === '--supervised' && args[1] !== '-')) {
    let request, supervisor, errorKind, lastPhase, started = false
    const startedAt = performance.now()
    const operation = () => request?.operation ?? (request?.reviewDirectory ? 'review'
      : request?.outputPath ? 'encode' : request ? 'discover' : 'request')
    const progress = (phase, evidence, event = 'optimization-progress') => {
      // Failure detail in this sample phase may include the inspected path.
      phase = phase.replace(/(Reference clip equivalence unavailable; scoring original source): .+$/s, '$1')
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
        const selection = request.operation==='encode-selection'?request.selection:undefined
        const options = selection ? {
          expectedSourceKey:request.expectedSourceKey, ffmpegPath:request.ffmpegPath, ffprobePath:request.ffprobePath,
          measurementVersion:selection.measurementVersion, searchVersion:selection.searchVersion,
          expectedCapabilityFingerprint:selection.capabilityFingerprint, expectedMeasurementFingerprint:selection.measurementFingerprint,
          targetCodec:selection.targetCodec, encoderPolicy:selection.encoderPolicy, gpuId:selection.gpuId,
          grainPolicy:selection.grainPolicy, outputContainer:selection.outputContainer, qualityProfile:selection.qualityProfile,
          samplePositions:selection.samplePositions, sampleDurationSeconds:selection.sampleDurationSeconds,
          selectedExecution:selection,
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
            true, { ...options, encodeTo: outputPath, signal: supervisor?.signal, reviewEvent, onProgress })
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
        console.log(JSON.stringify({ protocolVersion: version,
          ...(request.reviewDirectory?{operation:'review'}:selection?{operation:'encode-selection'}:{}), report }))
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
