import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { candidateEncodingKey } from '../src/main/services/transcoding/OptimStreamSourceIdentity.mjs'
import { resolveProductionDiscoverySolver } from '../src/shared/optimstream-protocol.mjs'
import { measureLocalVideo, measureLocalFolder, compareLocalSolvers, measureSyntheticCatalogue, calibrateLocalVmaf } from './optimization-measure-synthetic.mjs'
import { withPolicy, hardwareFixture, readEvidence, discoverCapabilities, replayOptimizationEvidence, replayOptimizationFixture, replayOptimStreamBenchmark, replayOptimStreamCapture, replayOptimStreamSeed, compareOptimStreamSeedPolicies, replayOptimStreamStopping, optimizationResultExitCode } from './optimization-replay.mjs'
import { replayJointDecision, replayJointCatalogueTrajectory, assembleJointReferenceCalibration, assembleFullFileCalibration, installFullFileCalibration, registerFullFileCalibrationPlan } from './optimstream-adaptive-calibration.mjs'
import { benchmarkPrefixScoring } from './optimization-screening-benchmark.mjs'
import { compareExternalOutputs } from './optimstream-external-comparison.mjs'
import { compareJointPosteriorPayoffReplay } from '../src/main/services/OptimStreamRecommendationSet.mjs'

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

await runOptimizationResearch()
