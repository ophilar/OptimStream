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
import { candidateEncodingKey, grainRemovalIdentity, sameOptimStreamSourceStat, resolveOptimStreamSourceIdentity } from '../src/main/services/transcoding/OptimStreamSourceIdentity.mjs'
import { probeSourceMetadata, optimStreamReportBinding, requireConfiguredOutputQuality, calibrateLocalVmaf, compareOptimStreamReplay, replayEconomicStopping, replaySeededSearch, compareSeededSearchPolicies, compareSameFamilyCatalogue, measureLocalFolder, measureLocalVideo, compareLocalSolvers, measureSyntheticCatalogue } from './optimization-measure-synthetic.mjs'
import { replayJointDecision, replayJointCatalogueTrajectory, assembleJointReferenceCalibration, assembleFullFileCalibration, installFullFileCalibration, registerFullFileCalibrationPlan } from './optimstream-adaptive-calibration.mjs'
import { benchmarkPrefixScoring } from './optimization-screening-benchmark.mjs'
import { compareExternalOutputs } from './optimstream-external-comparison.mjs'
import { buildAliases } from '../buildAliases.mts'
import { codec, protocolVersion, productionRequest, requestErrorEnvelope, validateAnchoredDiscoveryReport, resolveProductionDiscoverySolver, completedObservedNoQualification } from '../src/shared/optimstream-protocol.mjs'
import { resolveOptimStreamStorage } from '../src/main/services/transcoding/OptimStreamDataDirectory.mjs'
import { compareJointPosteriorPayoffReplay } from '../src/main/services/OptimStreamRecommendationSet.mjs'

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
    if(JSON.stringify(grainRemovalIdentity(quality?.grainRemoval))!==JSON.stringify(grainRemovalIdentity(request.approvedFinalist.grainRemoval)))
      throw new Error('Completed output verification changed the approved grain transform')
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
    const grainRemoval = request.grainRemoval ? await (async () => {
      const metadata = await probeSourceMetadata(measurement, modules, request.sourcePath, signal)
      const analysis = modules.parser.parseFFprobeOutput(request.sourcePath, metadata)
      const {snapshot} = await modules.capabilities()
      const resolved = await modules.resolveVulkanGrainRemoval(modules.ffmpeg, request.grainRemoval, snapshot.gpus, analysis.video?.pixelFormat, signal)
      modules.grain.assertGrainPolicySource({grainPolicy: request.grainPolicy, grainRemoval: resolved}, analysis.video)
      return resolved
    })() : undefined
    if (JSON.stringify(grainRemovalIdentity(grainRemoval)) !== JSON.stringify(grainRemovalIdentity(request.approvedFinalist.grainRemoval)))
      throw new Error('Approved finalist GPU grain transform differs from the current verified transform')
    const { protocolVersion: _version, operation: _operation, measurementVersion: _measurementVersion,
      ffmpegPath: _ffmpeg, ffprobePath: _ffprobe,recommendationTier:_tier,minimumSavingsFraction:_margin, ...verification } = request
    const result = await service.verifyOutputQuality({ ...verification, grainRemoval, signal, onProgress })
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

/** Explicit software requests skip hardware discovery unless an explicit GPU
 * reference transform independently requires physical-device capability. */
export function encodingCapabilityScope(localFile) {
  const softwareOnly = !localFile?.grainRemoval && (localFile?.software === true || localFile?.encoderPolicy === 'software')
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
    const capability = localFile && (localFile.operation !== 'verify-output' || localFile.grainRemoval) ? await vite.ssrLoadModule('/src/main/services/transcoding/EncoderCapabilityService.ts') : null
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
        { ffmpeg, ffprobe, configuredFrameMetricScorer, scoringBackend: vmafxBackend, ...(localFile.grainRemoval ? {
          capabilities, parser: await vite.ssrLoadModule('/src/main/services/utils/ffprobeParser.ts'),
          grain: await vite.ssrLoadModule('/src/main/services/transcoding/GrainPolicy.ts'),
          resolveVulkanGrainRemoval: (await vite.ssrLoadModule('/src/main/services/transcoding/EncoderCapabilityProbe.ts')).resolveVulkanGrainRemoval
        } : {}) })
    const scoringResources = localFile && vmafxBackend === 'cuda' && storage ?
      (await vite.ssrLoadModule('/src/main/services/transcoding/EncoderCapabilityProbe.ts')).createScoringResourceOwner(storage.directory) : undefined
    const solver = await vite.ssrLoadModule('/src/main/services/OptimizationSolver.ts')
    return await run(await vite.ssrLoadModule('/src/main/services/MeasuredOptimizationPolicy.ts'), measure
      ? await vite.ssrLoadModule('/src/main/services/MeasuredOptimizationService.ts') : undefined,
      await vite.ssrLoadModule('/src/main/services/transcoding/OptimizationEncoderPolicy.ts'), localFile ? {
        solver, engine: await vite.ssrLoadModule('/src/main/services/OptimizationEngine.ts'),
        grain: await vite.ssrLoadModule('/src/main/services/transcoding/GrainPolicy.ts'),
        resolveVulkanGrainRemoval: (await vite.ssrLoadModule('/src/main/services/transcoding/EncoderCapabilityProbe.ts')).resolveVulkanGrainRemoval,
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

function hardwareFixture(policy) {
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
    maximumOutputBytesPerSecond, hardwareDevices: [hardware], measurements,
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

async function readEvidence(filePath, maximumBytes = 1024 * 1024) {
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

async function discoverCapabilities(options) {
  return withPolicy(async (_policy, _measurement, _encoderPolicy, modules) => {
    const { snapshot, fingerprint } = await modules.capabilities()
    return { fingerprint, detectedAt: snapshot.detectedAt, deviceEncoders: snapshot.deviceEncoders }
  }, false, { ...options, operation: 'capabilities' })
}

const localMeasureProgress = {
  write(event, fields={}) {
    process.stderr.write(JSON.stringify({diagnostic:'optimstream-cli',version:1,event,
      elapsedMs:Math.round(performance.now()),...fields})+'\n')
  },
  sink() {
    // Emit only fixed stage labels; never serialize paths or per-probe events.
    const preflight=new Set(['source-probe','source-identity','source-identity-complete',
      'source-metadata-complete','encoder-capabilities','scratch-workspace','measurement-fingerprint','measurement-cache-identity'])
    const milestones=new Set(['source-size-projection','measurement-cache','search-start','search-stop','profile-validation'])
    const seen=new Set()
    return ({event,stage})=>{
      const phase=event==='preflight'&&preflight.has(stage)?stage:milestones.has(event)?event:undefined
      if(phase&&!seen.has(phase)){seen.add(phase);this.write('stage',{stage:phase})}
    }
  },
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
            true, { operation: 'verify-output', ffmpegPath: request.ffmpegPath, ffprobePath: request.ffprobePath, grainRemoval: request.grainRemoval })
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
          grainPolicy:selection.grainPolicy, grainRemoval:selection.grainRemoval&&{backend:selection.grainRemoval.backend,gpuId:selection.grainRemoval.gpuId,
            strength:selection.grainRemoval.strength,patchSize:selection.grainRemoval.patchSize,researchSize:selection.grainRemoval.researchSize,parallelism:selection.grainRemoval.parallelism}, outputContainer:selection.outputContainer, qualityProfile:selection.qualityProfile,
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

async function researchMain(args) {
  if (args.length === 1 && args[0] === '--verify-affinity') {
    const { verifyOptimStreamWindowsAffinity } = await import('../src/main/services/transcoding/FfmpegCpuBudget.ts')
    console.log('Verified inherited affinity: ' + await verifyOptimStreamWindowsAffinity() + ' logical CPUs')
    return
  }
  if (args.length === 1 && args[0] === '--help') {
    console.log('Usage: node scripts/optimization-research.mjs --verify-affinity | --fixture | --fixture-input | --measure-synthetic | --measure-mixed | --benchmark-prefix | --calibrate-vmaf|--calibrate-vmaf-hdr <reference> <encoded> [start-seconds] | --assess-grain <reference> <encoded> [start-seconds|auto] | --assess-hdr-grain-removal <reference> <encoded> [start-seconds] | --assess-output <reference> <encoded> [preserve|remove] | --measure-file <absolute-path> [--expected-source-key HEX] [--outcome-topology-policy <policy.json>] [--timeout-seconds N] [--trace-search] [--replay-seed-only] [--experiment <manifest.json> | --full-file-reference-capture | --full-file-reference <report.json> [--reference-prior-sources <keys.json>] [--reference-seed-policy cold|cache] | [--parallel-scoring] [--joint-payoff-integration gauss-hermite|monte-carlo [--joint-payoff-mode shadow|acquisition] [--joint-payoff-samples N] [--joint-payoff-replicates N]] [--capture-context-evidence [--resume-context-continuous] | --joint-panel-capture | --joint-reference <report.json> | --joint-calibration-shadow <receipt.json> | --joint-audit-stop <receipt.json> | --parallel-search]] [--compare-solvers [--matched-mux-order adaptive-first|anchored-first --comparison-seed cold|cache] [--comparison-checkpoint <new-absolute-jsonl>]] [--noise-diagnostics] [--libaom-noise-model <absolute-executable>] [--grain-policy preserve|remove] [--diagnose-qsv <manifest.json> | --benchmark-capture <plan.json>] | --measure-folder <absolute-path> [--outcome-topology-policy <policy.json>] [--timeout-seconds N] [--trace-search] [--noise-diagnostics] [--libaom-noise-model <absolute-executable>] [--parallel-devices [--parallel-scoring]] [--file-limit N] [--throughput-capture <plan.json>] | --capabilities [--refresh-capabilities] | --benchmark-os-replay <json-file|-> | --replay-capture <report.json> <trace.jsonl> <budget.json> | --compare-external-outputs <manifest.json> | --replay-search <trace.jsonl> [--lookahead-refinement <options.json>] | --compare-search <trace.jsonl> <options.json> | --replay-stopping <report.json> <trace.jsonl> | --replay-joint-trajectory <json-file|-> | --replay-joint-payoff <json-file|-> | --assemble-joint-calibration <json-file|-> | --assemble-full-file-calibration <json-file|-> | --install-full-file-calibration <manifest.json|-> | --register-full-file-calibration-plan <manifest.json|-> | --replay-joint-decision <json-file|-> | --evidence <json-file|->')
    return
  }
  if (args.length === 1 && args[0] === '--fixture-input') {
    console.log(JSON.stringify(await withPolicy(hardwareFixture), null, 2))
    return
  }
  let result
  if (args.length === 1 && args[0] === '--fixture') result = await replayOptimizationFixture()
  else if (args.length === 1 && args[0] === '--measure-synthetic') result = await withPolicy((policy, measurement) => measureSyntheticCatalogue(policy, measurement), true)
  else if (args.length === 1 && args[0] === '--measure-mixed') result = await withPolicy((policy, measurement) => measureSyntheticCatalogue(policy, measurement, 'mixed'), true)
  else if (args.length === 1 && args[0] === '--benchmark-prefix') result = await withPolicy((policy, measurement) => benchmarkPrefixScoring(policy, measurement), true)
  else if (args.length === 2 && args[0] === '--compare-external-outputs') {
    result = compareExternalOutputs(await readEvidence(args[1]))
  }
  else if (args[0] === '--assess-output' && (args.length === 3 || args.length === 4 && ['preserve', 'remove'].includes(args[3]))) {
    result = await withPolicy((_, measurement, _encoderPolicy, modules) =>
      calibrateLocalVmaf(measurement, modules, args[1], args[2], 0, false, false, args[3] ?? 'preserve'), true, { software: true })
  }
  else if (args[0] === '--assess-hdr-grain-removal' && (args.length === 3 || args.length === 4)) {
    result = await withPolicy((_, measurement, _encoderPolicy, modules) =>
      calibrateLocalVmaf(measurement, modules, args[1], args[2], args[3] === undefined ? 0 : Number(args[3]), true, false, undefined, true), true, { software: true })
  }
  else if (['--calibrate-vmaf', '--calibrate-vmaf-hdr', '--assess-grain'].includes(args[0]) && (args.length === 3 || args.length === 4)) {
    result = await withPolicy((_, measurement, _encoderPolicy, modules) =>
      calibrateLocalVmaf(measurement, modules, args[1], args[2], args[0] === '--assess-grain' && args[3] === 'auto' ? 'auto' : args[3] === undefined ? 0 : Number(args[3]), args[0] === '--calibrate-vmaf-hdr', args[0] === '--assess-grain'), true, { software: true })
  }
  else if (args[0] === '--capabilities' && (args.length === 1 || args.length === 2 && args[1] === '--refresh-capabilities')) {
    result = await discoverCapabilities({ refreshCapabilities: args.length === 2 })
  }
  else if (args.length >= 2 && (args[0] === '--measure-file' || args[0] === '--measure-folder')) {
    const options = {}
    for (let index = 2; index < args.length; index++) {
      if (args[index] === '--anchored-search') throw new Error('--anchored-search is obsolete; ordinary discovery uses the anchored solver automatically')
      else if(args[0]==='--measure-file'&&args[index]==='--capture-context-evidence'&&!options.captureContextEvidence)
        options.captureContextEvidence=true
      else if(args[0]==='--measure-file'&&args[index]==='--resume-context-continuous'&&!options.resumeContextContinuous)
        options.resumeContextContinuous=true
      else if (args[0] === '--measure-file' && args[index] === '--full-file-reference-capture' && !options.fullFileReferenceCapture) {
        options.fullFileReferenceCapture = args[index+1] && !args[index+1].startsWith('--')
          ? z.strictObject({ sourceKey: z.string().regex(/^[a-f0-9]{64}$/),
            candidateKeys: z.array(z.string().min(1)).min(1).max(64),
            timeoutSeconds: z.number().int().min(1).max(86400),
          }).parse(await readEvidence(args[++index]))
          : true
        options.solverKind='anchored-replacement-experimental'
      }
      else if (args[0] === '--measure-file' && args[index] === '--full-file-reference' && !options.fullFileReference && args[index+1]) {
        options.fullFileReference=await readEvidence(args[++index],64*1024*1024)
        options.solverKind='anchored-replacement-experimental'
      }
      else if(args[0]==='--measure-file'&&args[index]==='--reference-prior-sources'&&options.referencePriorSources===undefined&&args[index+1]){
        options.referencePriorSources=z.array(z.string().regex(/^[a-f0-9]{64}$/)).parse(await readEvidence(args[++index]))
      }
      else if(args[0]==='--measure-file'&&args[index]==='--reference-seed-policy'&&!options.referenceSeedPolicy&&args[index+1]){
        options.referenceSeedPolicy=z.enum(['cold','cache']).parse(args[++index])
      }
      else if (args[0] === '--measure-file' && args[index] === '--joint-reference' && !options.jointReference && args[index+1]) options.jointReference=await readEvidence(args[++index],64*1024*1024)
      else if (args[0] === '--measure-file' && args[index] === '--joint-audit-stop' && !options.jointCalibrationShadow && args[index+1]) {
        options.jointCalibrationShadow=await readEvidence(args[++index],64*1024*1024)
        options.jointAuditStop=true
      }
      else if (args[0] === '--measure-file' && args[index] === '--joint-calibration-shadow' && !options.jointCalibrationShadow && args[index+1]) options.jointCalibrationShadow = await readEvidence(args[++index],64 * 1024 * 1024)
      else if (args[0] === '--measure-file' && args[index] === '--parallel-search' && !options.parallelSearch) options.parallelSearch = true
      else if (args[0] === '--measure-file' && args[index] === '--joint-payoff-integration' && !options.jointPayoffIntegration && args[index + 1]) {
        const method = z.enum(['gauss-hermite', 'monte-carlo']).parse(args[++index])
        options.jointPayoffIntegration = { method }
      }
      else if (args[0] === '--measure-file' && args[index] === '--joint-payoff-mode' && options.jointPayoffIntegration && options.jointPayoffIntegration.mode === undefined && args[index + 1]) {
        options.jointPayoffIntegration.mode = z.enum(['shadow', 'acquisition']).parse(args[++index])
      }
      else if (args[0] === '--measure-file' && args[index] === '--joint-payoff-samples' && options.jointPayoffIntegration && options.jointPayoffIntegration.sampleCount === undefined) {
        const value = args[++index]
        if (!/^\d+$/.test(value ?? '') || !Number.isSafeInteger(Number(value)) || Number(value) < 1) throw new Error('--joint-payoff-samples requires a positive integer')
        options.jointPayoffIntegration.sampleCount = Number(value)
      }
      else if (args[0] === '--measure-file' && args[index] === '--joint-payoff-replicates' && options.jointPayoffIntegration && options.jointPayoffIntegration.replicateCount === undefined) {
        const value = args[++index]
        if (!/^\d+$/.test(value ?? '') || !Number.isSafeInteger(Number(value)) || Number(value) < 2) throw new Error('--joint-payoff-replicates requires an integer of at least 2')
        options.jointPayoffIntegration.replicateCount = Number(value)
      }
      else if (args[0] === '--measure-file' && args[index] === '--joint-panel-capture' && !options.jointPanelCapture) options.jointPanelCapture = true
      else if (args[0] === '--measure-file' && args[index] === '--experiment' && !options.experiment && args[index + 1]) {
        options.experiment = z.strictObject({ sampling: z.enum(['native', 'equal-gap', 'content-aware']), workspace: z.enum(['auto', 'system']).optional() }).parse(await readEvidence(args[++index]))
        if (options.experiment.sampling === 'content-aware') options.solverKind = 'anchored-replacement-experimental'
      }
      else if (args[0] === '--measure-file' && args[index] === '--diagnose-qsv' && !options.qsvDiagnostic && args[index + 1]) {
        options.qsvDiagnostic = z.strictObject({
          point: z.strictObject({ encoder: z.enum(['qsv_h265', 'qsv_av1']), gpuId: z.string().min(1),
            preset: z.string().min(1), quality: z.number().finite(), measuredBitDepth: z.union([z.literal(8), z.literal(10)]).optional() }),
          startSeconds: z.number().finite().nonnegative(), durationSeconds: z.number().min(1).max(30),
        }).parse(await readEvidence(args[++index]))
      }
      else if (args[0] === '--measure-file' && args[index] === '--compare-solvers' && !options.compareSolvers) options.compareSolvers = true
      else if ((args[0] === '--measure-file' || args[0] === '--measure-folder') && args[index] === '--outcome-topology-policy' && !options.outcomeTopologyPolicy && args[index + 1]) {
        options.outcomeTopologyPolicy = z.strictObject({
          policyId: z.string().min(1),
          qualityMean: z.number().finite().positive(),
          qualityP5: z.number().finite().positive(),
          savingsAbsoluteBytes: z.number().finite().positive().optional(),
          savingsRelative: z.number().finite().positive().optional(),
          encodeTimeAbsoluteSeconds: z.number().finite().positive().optional(),
          encodeTimeRelative: z.number().finite().positive().optional(),
        }).parse(await readEvidence(args[++index]))
      }
      else if (args[0] === '--measure-file' && args[index] === '--matched-mux-order' && !options.matchedMuxOrder)
        options.matchedMuxOrder = z.enum(['adaptive-first','anchored-first']).parse(args[++index])
      else if (args[0] === '--measure-file' && args[index] === '--comparison-seed' && !options.comparisonSeedPolicy)
        options.comparisonSeedPolicy = z.enum(['cold','cache']).parse(args[++index])
      else if (args[0] === '--measure-file' && args[index] === '--comparison-checkpoint' &&
          !options.comparisonCheckpoint && args[index + 1] && !args[index + 1].startsWith('--')) options.comparisonCheckpoint = args[++index]
      else if (args[0] === '--measure-folder' && args[index] === '--parallel-devices' && !options.parallelDevices) options.parallelDevices = true
      else if (args[0] === '--measure-folder' && args[index] === '--parallel-scoring' && !options.parallelScoring) options.parallelScoring = true
      else if (args[0] === '--measure-file' && args[index] === '--parallel-scoring' && !options.parallelScoring) options.parallelScoring = true
      else if (args[0] === '--measure-folder' && args[index] === '--file-limit' && options.fileLimit === undefined) {
        const value = args[++index]
        if (!/^\d+$/.test(value ?? '') || !Number.isSafeInteger(Number(value)) || Number(value) < 1) throw new Error('--file-limit requires a positive integer')
        options.fileLimit = Number(value)
      }
      else if (args[index] === '--noise-diagnostics' && !options.noiseDiagnostics) options.noiseDiagnostics = true
      else if (args[index] === '--libaom-noise-model' && !options.libaomNoiseModel && args[index + 1]) options.libaomNoiseModel = args[++index]
      else if (args[index] === '--grain-policy' && !options.grainPolicy && ['preserve', 'remove'].includes(args[index + 1])) options.grainPolicy = args[++index]
      else if (args[0] === '--measure-file' && args[index] === '--expected-source-key' && !options.expectedSourceKey) {
        const value = args[++index]
        if (!/^[a-f0-9]{64}$/.test(value ?? '')) throw new Error('--expected-source-key requires a filesystem identity key')
        options.expectedSourceKey = value
      }

      else if (args[0] === '--measure-file' && args[index] === '--replay-seed-only') options.replaySeedOnly = true
      else if (args[index] === '--trace-search' && !options.trace) options.trace = event => {
        process.stderr.write(JSON.stringify({ trace: 'optimstream', ...event }) + '\n')
      }
      else if (args[index] === '--sdr-v1-diagnostics') throw new Error('SDR VMAF v1 is now the standard scoring route; omit --sdr-v1-diagnostics')
      else if (args[index] === '--timeout-seconds') {
        const value = args[++index]
        if (options.timeoutSeconds !== undefined) throw new Error('Repeated --timeout-seconds')
        if (!/^\d+$/.test(value ?? '') || Number(value) < 1 || Number(value) > 86_400) throw new Error('--timeout-seconds requires an integer between 1 and 86400')
        options.timeoutSeconds = Number(value)
      }
      else if (['--encode-timeout-seconds','--verification-timeout-seconds'].includes(args[index]))
        throw new Error('Export budgets require a qualified encode-selection request')
      else if (((args[0] === '--measure-file' && args[index] === '--benchmark-capture') || (args[0] === '--measure-folder' && args[index] === '--throughput-capture')) && args[index + 1]) {
        const point = z.strictObject({ encoder: z.string().min(1), preset: z.string().min(1), quality: z.number().finite(),
          gpuId: z.string().min(1).optional(), measuredRateControlMode: z.enum(['nvenc-hevc-constqp','libaom-constrained-quality']).optional(), measuredTargetRateKbps: z.number().int().positive().optional(), measuredBitDepth: z.union([z.literal(8), z.literal(10)]).optional(),
          measuredEncoderControl: z.string().min(1).optional() })
        if (options.capture) throw new Error('Specify one capture plan')
        if (args[index] === '--throughput-capture') options.throughputCapture = true
        options.capture = z.discriminatedUnion('metric', [
          z.strictObject({ metric: z.literal('legacy-audit'), points: z.array(point.omit({ measuredEncoderControl: true })).min(1).max(64),
            positions: z.array(z.number().min(0).max(1)).min(1).max(10), durationSeconds: z.number().min(1).max(30) }),
          z.strictObject({ metric: z.literal('v1'), groupedQualification: z.literal(true).optional(),
            expectedCapabilityFingerprint: z.string().regex(/^[a-f0-9]{64}$/).optional(), expectedMeasurementFingerprint: z.string().regex(/^[a-f0-9]{64}$/).optional(), points: z.array(point).min(1).max(64),
          positions: z.array(z.number().min(0).max(1)).min(1).max(10),
          durationSeconds: z.number().min(1).max(30) }),
        ]).parse(await readEvidence(args[++index]))
      }
      else if (args[0] === '--measure-file' && args[index] === '--encode-to') throw new Error('--encode-to is retired; use a qualified encode-selection request')
      else throw new Error('Unknown or repeated measurement option; use --help for usage')
    }
    // Former explicit anchored research operations retain their nonpublishing isolation
    // until retired; ordinary local discovery must use the same resolver as protocol 2.
    if (options.captureContextEvidence || options.jointReference || options.jointCalibrationShadow ||
        options.parallelSearch || options.jointPayoffIntegration || options.jointPanelCapture) {
      options.anchoredSearch = true
      options.solverKind = 'anchored-replacement-experimental'
    }
    if((options.referencePriorSources!==undefined||options.referenceSeedPolicy)&&!options.fullFileReferenceCapture&&!options.fullFileReference)
      throw new Error('Reference prior and seed options require a full-file reference operation')
    if((options.fullFileReferenceCapture||options.fullFileReference)&&(options.fullFileReferenceCapture&&options.fullFileReference||options.anchoredSearch||options.jointReference||options.jointCalibrationShadow||
      options.jointPanelCapture||options.parallelSearch||options.capture||options.experiment||options.compareSolvers||
      options.timeoutSeconds!==undefined||options.replaySeedOnly||options.qsvDiagnostic||
      options.grainPolicy==='remove'||process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_QUALIFICATION==='1'||process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_CALIBRATION))
      throw new Error('Full-file reference operations require the ordinary anchored filesystem policy with preserved grain and no output publication')
    if(options.captureContextEvidence&&(options.parallelSearch||options.jointPanelCapture||
      options.fullFileReference||options.jointReference||options.jointCalibrationShadow||options.grainPolicy==='remove'))
      throw new Error('--capture-context-evidence requires an isolated nonpublishing context study with preserved grain')
    if(options.resumeContextContinuous&&(!options.captureContextEvidence||options.compareSolvers||options.capture||
      options.experiment||options.qsvDiagnostic||options.replaySeedOnly||options.fullFileReferenceCapture))
      throw new Error('--resume-context-continuous requires isolated context evidence capture without other execution modes')
    if(options.captureContextEvidence&&!Number.isSafeInteger(options.timeoutSeconds))
      throw new Error('--capture-context-evidence requires an explicit --timeout-seconds research ceiling')
    if (args[0] === '--measure-folder' && options.parallelScoring && !options.parallelDevices) throw new Error('--parallel-scoring requires --parallel-devices')
    if (args[0] === '--measure-file' && options.parallelScoring && !options.parallelSearch) throw new Error('--parallel-scoring requires --parallel-search')
    if(options.jointReference&&(options.jointPanelCapture||options.parallelSearch||
      options.grainPolicy==='remove'||options.timeoutSeconds!==undefined||options.jointCalibrationShadow))
      throw new Error('--joint-reference requires an unbounded isolated anchored measurement-only run with preserved grain')
    if(options.jointAuditStop&&(options.parallelSearch||options.timeoutSeconds!==undefined||options.grainPolicy==='remove'))
      throw new Error('--joint-audit-stop requires the isolated unbounded preserve-grain reference policy')
    if (options.jointCalibrationShadow && options.jointPanelCapture)
      throw new Error('--joint-calibration-shadow requires standalone anchored search without panel capture')
    if (options.parallelSearch && options.jointPanelCapture)
      throw new Error('--parallel-search requires standalone anchored research without joint-panel capture')
    if (options.jointPayoffIntegration?.method === 'monte-carlo' && options.jointPayoffIntegration.sampleCount === undefined)
      throw new Error('--joint-payoff-integration monte-carlo requires --joint-payoff-samples')
    if (options.jointPayoffIntegration?.method === 'gauss-hermite' && options.jointPayoffIntegration.sampleCount !== undefined)
      throw new Error('--joint-payoff-samples is only valid with Monte Carlo integration')
    if (options.jointPayoffIntegration?.method === 'gauss-hermite' && options.jointPayoffIntegration.replicateCount !== undefined)
      throw new Error('--joint-payoff-replicates is only valid with Monte Carlo integration')
    if (options.jointPayoffIntegration?.mode === 'acquisition' && options.jointPayoffIntegration.method !== 'monte-carlo')
      throw new Error('--joint-payoff-mode acquisition requires Monte Carlo integration')
    if (options.jointPanelCapture && options.grainPolicy === 'remove')
      throw new Error('--joint-panel-capture requires preserved grain')
    if (options.anchoredSearch && (options.experiment || options.compareSolvers || options.capture ||
        options.replaySeedOnly || options.qsvDiagnostic || options.expectedSourceKey ||
        process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_QUALIFICATION === '1' || process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_CALIBRATION))
      throw new Error('Explicit anchored studies require isolated nonpublishing measurement without comparison, capture plans, direct output or legacy calibration')
    if (options.qsvDiagnostic && (options.capture || options.compareSolvers ||
        options.experiment || options.replaySeedOnly || options.grainPolicy === 'remove' ||
        options.timeoutSeconds === undefined || process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_QUALIFICATION === '1' || process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_CALIBRATION))
      throw new Error('--diagnose-qsv requires a bounded isolated preserve-grain run without search, capture or publication options')
    if ((options.matchedMuxOrder || options.comparisonSeedPolicy) &&
        (!options.compareSolvers || !options.matchedMuxOrder || !options.comparisonSeedPolicy))
      throw new Error('Matched mux comparison requires --compare-solvers, --matched-mux-order and --comparison-seed')
    if (options.comparisonCheckpoint && !options.compareSolvers)
      throw new Error('--comparison-checkpoint requires --compare-solvers')
    if (options.compareSolvers && (options.timeoutSeconds === undefined || options.experiment || options.grainPolicy === 'remove' ||
        options.capture || options.replaySeedOnly ||
        process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_QUALIFICATION === '1' || process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_CALIBRATION))
      throw new Error('--compare-solvers requires bounded measurement-only search with preserved grain and no capture, publication or experiment')
    if (options.experiment) {
      if (options.capture || options.replaySeedOnly || options.timeoutSeconds === undefined ||
          process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_QUALIFICATION === '1' || process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_CALIBRATION)
        throw new Error('--experiment requires bounded measurement-only search without capture, publication, explicit first probe, replay seed or adaptive qualification/calibration')
    }
    if (options.replaySeedOnly) {
      if (options.capture || options.timeoutSeconds !== undefined)
        throw new Error('--replay-seed-only requires ordinary unbounded measurement mode')
      options.trace ??= event => process.stderr.write(JSON.stringify({ trace: 'optimstream', ...event }) + '\n')
    }
    if (options.capture?.groupedQualification && (args[0] !== '--measure-file' || options.throughputCapture ||
        options.capture.positions.length !== 1 || !options.expectedSourceKey || options.timeoutSeconds === undefined ||
        options.parallelSearch || options.compareSolvers || options.experiment))
      throw new Error('Grouped qualification requires a bounded single-window v1 file capture with --expected-source-key')
    if (options.capture?.groupedQualification) {
      if (!options.capture.expectedCapabilityFingerprint || !options.capture.expectedMeasurementFingerprint)
        throw new Error('Grouped qualification requires frozen capability and measurement fingerprints')
      options.expectedCapabilityFingerprint = options.capture.expectedCapabilityFingerprint
      options.expectedMeasurementFingerprint = options.capture.expectedMeasurementFingerprint
    } else if (options.capture?.expectedCapabilityFingerprint || options.capture?.expectedMeasurementFingerprint) {
      throw new Error('Frozen capture fingerprints require grouped qualification')
    }
    if (options.throughputCapture && options.capture.metric !== 'v1') throw new Error('Throughput capture requires v1 measurement')
    if (options.libaomNoiseModel) options.noiseDiagnostics = true
    if (!options.capture && !options.compareSolvers && !options.experiment &&
        !options.replaySeedOnly && !options.qsvDiagnostic && !options.fullFileReferenceCapture &&
        !options.fullFileReference && !options.anchoredSearch && !options.outcomeTopologyPolicy &&
        !process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_QUALIFICATION && !process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_CALIBRATION)
      options.solverKind = resolveProductionDiscoverySolver({})
    options.trace ??= localMeasureProgress.sink()
    const measure = args[0] === '--measure-file' ? measureLocalVideo : measureLocalFolder
    result = await withPolicy((policy, measurement, _, modules) => options.compareSolvers
      ? compareLocalSolvers(policy, measurement, modules, args[1])
      : measure(policy, measurement, modules, args[1]), true, options)
  }
  else if (args[0] === '--replay-search' && (args.length === 2 ||
    (args.length === 4 && args[2] === '--lookahead-refinement'))) {
    const events = (await readFile(args[1], 'utf8')).split(/\r?\n/).filter(line => line.startsWith('{')).map(line => JSON.parse(line))
    const refinement = args.length === 4 ? JSON.parse(await readFile(args[3], 'utf8')) : undefined
    result = await replayOptimStreamSeed(events, refinement)
  }
  else if (args.length === 3 && args[0] === '--compare-search') {
    const events = (await readFile(args[1], 'utf8')).split(/\r?\n/).filter(line => line.startsWith('{')).map(line => JSON.parse(line))
    result = await compareOptimStreamSeedPolicies(events, JSON.parse(await readFile(args[2], 'utf8')))
  }
  else if (args.length === 3 && args[0] === '--replay-stopping') {
    const report = JSON.parse(await readFile(args[1], 'utf8'))
    const events = (await readFile(args[2], 'utf8')).split(/\r?\n/).filter(line => line.startsWith('{')).map(line => JSON.parse(line))
    result = await replayOptimStreamStopping(report, events)
  }
  else if (args.length === 4 && args[0] === '--replay-capture') {
    const events = (await readFile(args[2], 'utf8')).split(/\r?\n/).filter(line => line.startsWith('{')).map(line => JSON.parse(line))
    result = await replayOptimStreamCapture(await readEvidence(args[1]), events, await readEvidence(args[3]))
  }
  else if (args.length === 2 && args[0] === '--replay-joint-trajectory') {
    const report=await readEvidence(args[1],64*1024*1024)
    result=await withPolicy(policy=>replayJointCatalogueTrajectory(report,{nextProbe:(catalogue,rows,attempted,options)=>policy.nextOptimStreamProbeAsync(undefined,catalogue,rows,attempted,options),comparable:policy.isComparableOptimStreamObservation}))
  }
  else if (args.length === 2 && args[0] === '--replay-joint-payoff') {
    const evidence=await readEvidence(args[1],64*1024*1024)
    const source=evidence.checkpoints??evidence.events??evidence
    const traceEvents=Array.isArray(source)&&source.every(row=>row?.event)
    const checkpoints=traceEvents&&source.some(row=>row.event==='joint-payoff-shadow')
      ? (() => {
        const lane=row=>JSON.stringify([row.arm??null,row.file??null,row.scope??null])
        const binding=row=>JSON.stringify([lane(row),row.checkpointId??null,row.candidateKey])
        const batchBinding=row=>JSON.stringify([lane(row),row.batchId])
        const append=(map,key,value)=>{const rows=map.get(key)??[];rows.push(value);map.set(key,rows)}
        const observations=new Map(),shadows=new Map(),batches=new Map(),batchObservations=new Map(),legacyBatches=[]
        const isBatch=row=>['concurrent-batch','concurrent-measured-action-batch','concurrent-probe-measured-action-batch'].includes(row.event)
        for(const [index,row] of source.entries()){
          if(row.event==='joint-payoff-shadow'&&typeof row.candidateKey==='string')append(shadows,binding(row),{row,index})
          if(row.event==='joint-payoff-observed'&&typeof row.candidateKey==='string'){
            append(observations,binding(row),{row,index})
            if(row.batchId!==undefined)append(batchObservations,batchBinding(row),{row,index})
          }
          if(isBatch(row)){
            const keys=row.completedKeys??row.keys
            if(Array.isArray(keys)&&keys.length>1){
              if(row.batchId!==undefined)append(batches,batchBinding(row),{row,index,keys})
              else legacyBatches.push({row,index,keys})
            }
          }
        }
        // Every fresh observation belongs to one exact dispatch, never to
        // an earlier suggestion of the same coordinate. Legacy events are
        // usable only when the coordinate is unambiguous within its lane.
        const unique=(map,key)=>map.get(key)?.length===1?map.get(key)[0]:undefined
        return [...shadows.values()].flat().sort((a,b)=>a.index-b.index).map(({row,index})=>{
          const key=binding(row)
          const matched=unique(shadows,key)&&unique(observations,key)
          const observed=matched&&matched.index>index?matched:undefined
          let alternatives=[]
          if(observed&&row.batchId!==undefined&&observed.row.batchId===row.batchId){
            const batch=unique(batches,batchBinding(row))
            if(batch&&batch.index>observed.index&&batch.keys.includes(row.candidateKey)){
              const peers=batchObservations.get(batchBinding(row))??[]
              alternatives=batch.keys.filter(key=>key!==row.candidateKey).flatMap(key=>{
                const matches=peers.filter(peer=>peer.row.candidateKey===key&&peer.index<batch.index)
                return matches.length===1&&matches[0].row.observedOutcome?[matches[0].row.observedOutcome]:[]
              })
            }
          }else if(observed&&row.checkpointId===undefined){
            const matching=legacyBatches.filter(batch=>lane(batch.row)===lane(row)&&batch.index>observed.index&&batch.keys.includes(row.candidateKey))
            if(matching.length===1)alternatives=matching[0].keys.filter(key=>key!==row.candidateKey).flatMap(key=>{
              const peer=unique(observations,binding({...row,candidateKey:key}))
              return peer&&peer.index>index&&peer.index<matching[0].index&&peer.row.observedOutcome?[peer.row.observedOutcome]:[]
            })
          }
          return {...(row.jointPayoff?.replayInputs??{}),checkpointId:row.checkpointId,
            approximationExpectedGain:row.approximationExpectedGain,
            ...(observed?.row.observedOutcome?{observedOutcome:observed.row.observedOutcome}:{}),
            ...(alternatives.length?{observedAlternatives:alternatives}:{})}
        })
      })()
      : source
    result=compareJointPosteriorPayoffReplay(checkpoints,evidence.options??{})
    if(!result) throw new Error('Joint payoff replay requires complete shadow replay inputs and approximation values')
  }
  else if (args.length === 2 && args[0] === '--assemble-joint-calibration') result=assembleJointReferenceCalibration(await readEvidence(args[1],64*1024*1024))
  else if (args.length === 2 && args[0] === '--evaluate-output-quality-shadow') {
    const { evaluateSampleToFullQualityShadow } = await import('./optimstream-adaptive-calibration.mjs')
    const manifest=await readEvidence(args[1])
    const directory=args[1]==='-'?process.cwd():path.dirname(path.resolve(args[1]))
    const pathEntry=z.strictObject({titleGroup:z.string().min(1),discovery:z.string().min(1),capture:z.string().min(1)})
    for(const role of ['training','calibration','validation']){
      const rows=z.array(pathEntry).min(1).parse(manifest[role])
      manifest[role]=[]
      for(const {titleGroup,discovery,capture} of rows){
        const target=await readEvidence(path.resolve(directory,capture),64*1024*1024)
        const document=await readEvidence(path.resolve(directory,discovery),64*1024*1024)
        const report=document.report??document
        const keys=new Set(target.reference?.rows?.map(candidateEncodingKey))
        manifest[role].push({titleGroup,capture:target,discovery:{
          sourceIdentity:report.sourceIdentity,
          selectionReceipts:report.selectionReceipts?.filter(row=>keys.has(row.candidateKey)),
          recommendations:report.recommendations?.filter(row=>keys.has(row.candidateKey)),
        }})
      }
    }
    result=evaluateSampleToFullQualityShadow(manifest)
  }
  else if (args.length === 2 && args[0] === '--assemble-full-file-calibration') result=assembleFullFileCalibration(await readEvidence(args[1],64*1024*1024))
  else if (args.length === 2 && args[0] === '--register-full-file-calibration-plan') {
    const plan=await readEvidence(args[1],64*1024*1024)
    result=await withPolicy(store=>registerFullFileCalibrationPlan(plan,store),false,null,false,true)
  }
  else if (args.length === 2 && args[0] === '--install-full-file-calibration') {
    const receipt=assembleFullFileCalibration(await readEvidence(args[1],64*1024*1024))
    result=await withPolicy(store=>installFullFileCalibration(receipt,store),false,null,false,true)
  }
  else if (args.length === 2 && args[0] === '--replay-joint-decision') result = replayJointDecision(await readEvidence(args[1], 64 * 1024 * 1024))
  else if (args.length === 2 && args[0] === '--benchmark-os-replay') result = await replayOptimStreamBenchmark(await readEvidence(args[1]))
  else if (args.length === 2 && args[0] === '--evidence') result = await replayOptimizationEvidence(await readEvidence(args[1]))
  else throw new Error('Specify --fixture, --fixture-input, --measure-synthetic, --measure-mixed, --measure-file <absolute-path>, --measure-folder <absolute-path>, or --evidence <json-file|->; use --help for usage')
  // Large solver-comparison receipts are machine-readable evidence. Keep
  // their complete schema while avoiding repeated indentation per coordinate.
  console.log(JSON.stringify(result, null, result.evidenceKind === 'live-solver-comparison' ? undefined : 2))
  process.exitCode = optimizationResultExitCode(result)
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

export async function runOptimizationResearch(args = process.argv.slice(2)) {
  const progress=args[0] === '--measure-file'
  if(progress)localMeasureProgress.write('start')
  try {
    await researchMain(args)
    if(progress)localMeasureProgress.write('terminal',{status:process.exitCode===2?'incomplete':'completed',exitCode:process.exitCode??0})
  } catch (error) {
    if(progress)localMeasureProgress.write('terminal',{status:'failed',exitCode:1})
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) {
  try { await main() }
  catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}
