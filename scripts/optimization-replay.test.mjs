import { jointAuditContinuationScope, sampleProjectionCutoff, sourceContainerMatchesTarget, readEbmlDocType, selectStandalonePrimaryVideo, buildLocalSearchCatalogue, catalogueGpuCount, resolveBenchmarkCapturePoints, packReplayCatalogue, unpackReplayCatalogue, summarizeSolverDomains, summarizeCatalogueFamilies, withComparisonCheckpoint, compactComparisonReport, matchedMuxArms, canPersistComparisonTuning, usesMeasurementObservationScope, marginalUtilityHistoryScope, assertLocalMeasurementMode, readFrozenComparisonEvidence, freezeComparisonEvidence, outputQualityPassesConfiguredGate, requireConfiguredOutputQuality } from './optimization-measure-synthetic.mjs'
import { candidateDeviceKey, candidateFamilyKey, candidateEncodingKey, optimStreamMeasurementKey, optimStreamMeasurementScope, optimStreamCommandFingerprint, optimStreamObservationMatches, hashOptimStreamSourceIdentity, resolveOptimStreamSourceIdentity, optimStreamSourceKey, sameOptimStreamSourceStat } from '../src/main/services/transcoding/OptimStreamSourceIdentity.mjs'
import { summarizeSoftwareDecodeChecks, auditAcquisitionProgress, recommendationDispatchDisposition, controlContrastAuditProgress, comparableQualityDiscoveryProbe, hasPositiveCompletedSavings, acquisitionCoordinateToken, searchDecisionProgress, continuationEconomicsProgress, preflightOptimStreamOutputDelivery, traceDispatchedTuningForecast, settleDispatchedTuningForecast } from './optimization-measure-synthetic.mjs'
import { auditRankedFinalists, independentComparisonPlan, independentValidationPlan, createProgressiveAuditReceiptCache, finalistValidationReserveMs, finalistPanelMayStart, createOptimizationTimeBudget, estimateFinalistPanelMs, planActionableFinalistReserve, evaluateFinalistMeasurement, validateSelectionBindings, createIndependentFinalistPanel, selectIndependentPanelFinalist } from '../src/main/services/OptimizationFinalistValidation.mjs'
import { usesOrdinaryPacketAccounting, optimStreamReportBinding, isTemporalContextPacketStudy, projectedVideoRateCeiling, projectRetainedPacketBudget, retainedStreamAccounting, retainedAttachmentSignature, resolveTargetMuxPacketBudget, estimateIncrementalMuxOverhead, ordinaryStagingSizeAuthorityBlock, ordinaryTerminalActionEconomics, completedNoQualificationEvidence, selectedOutputSizeRejection, matchedOutputQualityRejection, assessmentArtifactReceipt } from './optimization-measure-synthetic.mjs'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { StreamByteAccumulator } from '../src/main/services/transcoding/StreamByteAccounting.ts'
import { createNestedFidelityProgression, recommendationUtilityAxes, measuredRecommendationSet, measuredRecommendationPoints, evaluateJointActionEconomics, jointSearchCompletion } from '../src/main/services/OptimStreamRecommendationSet.mjs'
import { requestErrorEnvelope, productionRequest, validateAnchoredDiscoveryReport } from '../src/shared/optimstream-protocol.mjs'
import { nativeOptimStreamCacheDirectory, resolveOptimStreamStorage } from '../src/main/services/transcoding/OptimStreamDataDirectory.mjs'
import { closeSync, openSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, rmdirSync, writeFileSync, statSync, symlinkSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import packageManifest from '../package.json' with { type: 'json' }
import { withPolicy, optimizationResultExitCode, verifyOutputTerminal, encodingCapabilityScope } from './optimization-replay.mjs'
import { parseMeasurementOptions, replayOptimizationEvidence, replayOptimizationFixture, replayOptimStreamBenchmark, replayOptimStreamCapture, replaySingleFamilyBenchmark, replayOptimStreamStopping, replayOptimStreamSeed, compareOptimStreamSeedPolicies } from './optimization-research.mjs'

test('recommendation utility axes stay distinct from physical measurement axes', () => {
  assert.deepEqual(recommendationUtilityAxes(undefined), ['quality', 'savings'])
  assert.deepEqual(recommendationUtilityAxes(4), ['quality', 'savings', 'encode-effort'])
})

test('review retains ordinary packet accounting', () => {
  assert.equal(usesOrdinaryPacketAccounting({
    sourceIdentity: { kind: 'filesystem-v1' }, capture: false, session: false,
    reviewDirectory: 'review', experimentalMeasurement: false, qualification: false,
    calibrationPath: undefined, anchoredSelection: false, knownRetainedRates: false,
    options: { solverKind: 'anchored-replacement-experimental' },
  }), true)
})

test('historical full-file calibration cannot pass production approval', async () => {
  const { evaluateFullFileApproval } = await import('./optimstream-adaptive-calibration.mjs')
  const historical = { status: 'insufficient-calibration',
    reason: 'historical-content-qualification-not-compatible-with-filesystem-identity' }
  const approval = evaluateFullFileApproval(historical, undefined, ['candidate'], {
    auditComplete: true, outputPlanIndependent: true,
  })
  assert.deepEqual(approval, { status: 'insufficient-validation',
    reason: 'historical-content-qualification-not-compatible-with-filesystem-identity', liveQualification: false })
})

test('qualified timing reserve uses one maximum residual per frozen calibration group and checks validation', async()=>{
  const {qualifyTuningTimingEnvelope,tuningQualificationCohortIdentity}=await import('./optimstream-adaptive-calibration.mjs')
  const hash=n=>n.toString(16).padStart(64,'0')
  const training=[hash(1),hash(2)],calibration=Array.from({length:19},(_,i)=>hash(i+3)),validation=[hash(22)]
  const groups=Object.fromEntries([...training,...calibration,...validation,hash(95)].map((key,i)=>[key,`declared-group-${i}`]))
  const compatibilityIdentity=hash(90)
  const cohort={state:'collecting',planId:1,plan:{policyScope:hash(92),scope:hash(93),training,calibration,validation,independentTitleGroups:groups,
    priorEvidence:{sourceKeys:[],fingerprint:hash(92)},independenceEvidenceIdentity:hash(94),
    timingPolicies:[{compatibilityIdentity,predictionClass:'extrapolation-shadow',maximumCqBracketDistance:2}]}}
  const cohortIdentity=tuningQualificationCohortIdentity(cohort)
  const event=(source,index,ratio)=>{
    const expectedIncrementalMs=1000,actualPhysicalElapsedMs=expectedIncrementalMs*Math.exp(ratio)
    const dispatch={identity:hash(100+index),sourceKey:source,scope:hash(96+index),cohortIdentity,timingQualification:{availability:'available',
      compatibilityIdentity,predictionClass:'extrapolation-shadow',cqBracketDistance:2}}
    const pricedSlot={scope:hash(91),slot:index,expectedIncrementalMs}
    const settlement={identity:hash(200+index),newlyObserved:true,actualPhysicalElapsedMs,timingCompatibility:compatibilityIdentity}
    return {kind:'matched-window-timing',residual:{dispatch,pricedSlot,settlement,
      actualOverPredictedLogRatio:Math.log(actualPhysicalElapsedMs/expectedIncrementalMs)}}
  }
  const events=[...calibration.map((key,i)=>event(key,i,.1)),event(validation[0],30,.05)]
  const base={timingEvidence:{timingScope:hash(97),excludedSource:hash(95),events,completeMatchedEvidence:false},cohort,
    currentSourceKey:hash(95),compatibilityIdentity,
    timingEvidenceScope:hash(97),predictionClass:'extrapolation-shadow',maximumCqBracketDistance:2,alpha:.05}
  const qualified=qualifyTuningTimingEnvelope(base)
  assert.equal(qualified.status,'available')
  assert.equal(qualified.rank,19)
  assert.ok(Math.abs(qualified.residualLogRatio-.1)<1e-12)
  assert.ok(Math.abs(qualified.multiplier-Math.exp(.1))<1e-12)
  assert.equal(qualified.validation[0].covered,true)
  assert.equal(qualifyTuningTimingEnvelope({...base,timingEvidence:{...base.timingEvidence,events:events.slice(0,-1)}}).reason,
    'missing-validation-group-timing-evidence')
  assert.equal(qualifyTuningTimingEnvelope({...base,maximumCqBracketDistance:1}).reason,
    'timing-policy-not-in-frozen-cohort')
  assert.equal(qualifyTuningTimingEnvelope({...base,timingEvidence:{...base.timingEvidence,timingScope:hash(98)}}).reason,
    'timing-evidence-unavailable')
  assert.equal(qualifyTuningTimingEnvelope({...base,cohort:{...base.cohort,plan:{...base.cohort.plan,
    independentTitleGroups:{...groups,[calibration[1]]:groups[calibration[0]]}}}}).reason,'title-groups-overlap-across-frozen-roles')
  assert.equal(qualifyTuningTimingEnvelope({...base,timingEvidence:{...base.timingEvidence,events:[...events,
    {kind:'unresolved',sourceKey:calibration[0],cohortIdentity,reason:'right-censored'}]}}).reason,
    'unresolved-or-censored-relevant-timing-evidence')
  assert.equal(qualifyTuningTimingEnvelope({...base,timingEvidence:{...base.timingEvidence,events:events.slice(1)}}).reason,
    'missing-calibration-group-timing-evidence')
  const failed=qualifyTuningTimingEnvelope({...base,timingEvidence:{...base.timingEvidence,events:[...events.slice(0,-1),event(validation[0],31,.2)]}})
  assert.equal(failed.reason,'independent-validation-exceeded-learned-bound')
})

test('built-in CUDA scorer preserves ordinary packet accounting and observation scope, explicit sampling experiments do not', async () => {
  const previous = process.env.OPTIMSTREAM_VMAFX_BACKEND
  process.env.OPTIMSTREAM_VMAFX_BACKEND = 'cuda'
  try {
    const check = (_policy, _measurement, _encoders, modules) => {
      assert.equal(modules.scoringBackend, 'cuda')
      assert.equal(modules.configuredFrameMetricScorer.constructor.name, 'VmafxFrameMetricScorer')
      const ordinary = usesOrdinaryPacketAccounting({ sourceIdentity: { kind: 'filesystem-v1' },
        options: { ...modules.options, solverKind: 'anchored-replacement-experimental' },
        experimentalMeasurement: modules.measurementExperiment })
      assert.equal(ordinary, !modules.options.experiment)
      assert.equal(usesMeasurementObservationScope(false, modules.measurementExperiment, false), ordinary)
      assert.equal(usesMeasurementObservationScope(true, modules.measurementExperiment, false), false)
      if (modules.options.experiment) assert.ok(modules.measurementExperiment.tuningWindowPlanner)
    }
    await withPolicy(check, true, { software: true })
    await withPolicy(check, true, { software: true, experiment: { sampling: 'equal-gap' } })
  } finally {
    if (previous === undefined) delete process.env.OPTIMSTREAM_VMAFX_BACKEND
    else process.env.OPTIMSTREAM_VMAFX_BACKEND = previous
  }
})

test('capability and output verification loaders isolate unrelated resources while ordinary discovery resolves its actual capability',{
  skip: process.env.TOTALITY_FFMPEG_SMOKE !== '1' && 'set TOTALITY_FFMPEG_SMOKE=1 for the real FFmpeg capability probe',
},async()=>{
  const dir=mkdtempSync(path.join(os.tmpdir(),'optimstream-loader-scope-'))
  const names=['OPTIMSTREAM_DATA_DIR','TOTALITY_OPTIMSTREAM_DATA_DIR','OPTIMSTREAM_VMAFX_BACKEND','OPTIMSTREAM_VMAFX_FFMPEG']
  const prior=Object.fromEntries(names.map(name=>[name,process.env[name]]))
  const restore=()=>{for(const name of names)if(prior[name]===undefined)delete process.env[name];else process.env[name]=prior[name]}
  try{
    process.env.OPTIMSTREAM_DATA_DIR=dir;delete process.env.TOTALITY_OPTIMSTREAM_DATA_DIR
    process.env.OPTIMSTREAM_VMAFX_BACKEND='invalid'
    await withPolicy((policy,measurement,encoders,modules)=>{
      assert.equal(policy,undefined);assert.equal(measurement,undefined);assert.equal(encoders,undefined)
      assert.deepEqual(Object.keys(modules).sort(),['capabilities','capabilityQueries'])
      assert.equal(typeof modules.capabilities,'function');assert.equal(modules.capabilityQueries(),0)
    },false,{operation:'capabilities',software:true})
    await assert.rejects(withPolicy(()=>assert.fail('Invalid scorer admitted'),true,{operation:'verify-output'}),/OPTIMSTREAM_VMAFX_BACKEND/)
    restore()
    process.env.OPTIMSTREAM_DATA_DIR=dir;process.env.TOTALITY_OPTIMSTREAM_DATA_DIR=path.join(dir,'conflict')
    await withPolicy((policy,measurement,encoders,modules)=>{
      assert.equal(typeof policy.meetsConfiguredQualityGate,'function')
      assert.equal(typeof measurement.MeasuredOptimizationService,'function');assert.equal(encoders,undefined)
      assert.deepEqual(Object.keys(modules).sort(),['configuredFrameMetricScorer','ffmpeg','ffprobe','scoringBackend'])
      assert.equal(modules.ffmpeg,'ffmpeg');assert.equal(modules.ffprobe,'ffprobe')
      assert.equal(modules.scoringBackend,prior.OPTIMSTREAM_VMAFX_BACKEND)
    },true,{operation:'verify-output'})
    delete process.env.TOTALITY_OPTIMSTREAM_DATA_DIR
    await withPolicy(async(policy,measurement,encoders,modules)=>{
      assert.equal(typeof policy.selectMeasuredCandidate,'function');assert.ok(measurement&&encoders&&modules.solver&&modules.engine)
      const resolved=await modules.capabilities()
      assert.match(resolved.fingerprint,/^[a-f0-9]{64}$/)
      assert.deepEqual(resolved.snapshot.gpus,[])
      assert.ok(resolved.snapshot.deviceEncoders.software.length>0)
      assert.equal(await modules.capabilities(),resolved)
      assert.equal(modules.capabilityQueries(),1)
    },true,{software:true})
  }finally{restore();rmSync(dir,{recursive:true,force:true})}
})
test('ordinary economic history learns from distinct titles with exact transform compatibility', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'optimstream-grain-economics-'))
  const names = ['OPTIMSTREAM_DATA_DIR','TOTALITY_OPTIMSTREAM_DATA_DIR']
  const prior = Object.fromEntries(names.map(name => [name,process.env[name]]))
  try {
    process.env.OPTIMSTREAM_DATA_DIR = dir
    delete process.env.TOTALITY_OPTIMSTREAM_DATA_DIR
    await withPolicy(async (policy,_measurement,_encoders,modules) => {
      const video = {index:0,codec:'h264',width:1920,height:1080,frameRate:24,bitDepth:10}
      const warm = (id,transform) => modules.optimStreamWarmSource(id.repeat(64),video,
        [policy.MEASUREMENT_VERSION,'capabilities','scorer','metric','.mkv',...(transform===undefined?[]:['remove',transform])],500)
      const cpuFilter='vaguedenoiser=threshold=4:method=soft:nsteps=4'
      // Historical GPU transform identity is a different compatibility scope.
      const retired=['vulkan-nlmeans','gpu',1,7,15,8,'device','uuid','10de','abcd','driver','yuv420p10le','a'.repeat(64)]
      const donor=warm('a',cpuFilter), current=warm('b',cpuFilter), preserve=warm('c'), changed=warm('d',retired)
      const input = warmSource => ({warmSource,solverKind:'anchored-replacement-experimental',
        sourceIdentity:{kind:'filesystem-v1',key:warmSource.sourceSha256},sourceKey:warmSource.sourceSha256,
        searchVersion:policy.OPTIMIZATION_SEARCH_VERSION,timingMode:'parallel-source-adaptive-pipeline-v1',
        samplePositions:[0.1,0.5,0.9],sampleDurationSeconds:1,catalogueDigest:'e'.repeat(64),qualityProfile:'balanced'})
      const scope = source => marginalUtilityHistoryScope(input(source))
      assert.match(scope(donor),/^[a-f0-9]{64}$/)
      assert.equal(scope(donor),scope(current))
      assert.notEqual(scope(donor),scope(preserve))
      assert.notEqual(scope(donor),scope(changed))
      assert.notEqual(scope(donor),marginalUtilityHistoryScope({...input(current),qualityProfile:'transparent'}))
      const receipt={phase:'recommendation-search',before:0.25,after:0.5,costSeconds:2,gain:0.25,gainPerSecond:0.125}
      const trajectory = source => ({sourceKey:source.sourceSha256,complete:false,receipts:[receipt]})
      for (const source of [donor,current,preserve,changed])
        await modules.observationStore.upsertMarginalUtilityTrajectory(scope(source),trajectory(source))
      assert.deepEqual(await modules.observationStore.readMarginalUtilityHistory(scope(current),current.sourceSha256),[trajectory(donor)])
      assert.deepEqual(await modules.observationStore.readMarginalUtilityHistory(scope(preserve),preserve.sourceSha256),[])
      assert.deepEqual(await modules.observationStore.readMarginalUtilityHistory(scope(changed),changed.sourceSha256),[])
      for (const exclusion of [{session:true},{capture:true},{reviewDirectory:dir},{isolatedJointEvidence:true},{solverKind:'baseline'},{warmSource:undefined}])
        assert.equal(marginalUtilityHistoryScope({...input(current),...exclusion}),undefined)
    },true,{software:true})
  } finally {
    for (const name of names) if(prior[name]===undefined) delete process.env[name]; else process.env[name]=prior[name]
    rmSync(dir,{recursive:true,force:true})
  }
})

test('explicit context research enables measured packet costing with filesystem identity, excluding historical SHA and ordinary paths',()=>{
  const digest='a'.repeat(64)
  const identity=Object.freeze({sha256:digest,bytes:'1000'})
  assert.equal(isTemporalContextPacketStudy(identity,{anchoredSearch:true,captureContextEvidence:true}),false)
  assert.equal(isTemporalContextPacketStudy(identity,{anchoredSearch:true}),false)
  assert.equal(isTemporalContextPacketStudy(identity,{captureContextEvidence:true}),false)
  assert.equal(isTemporalContextPacketStudy({kind:'filesystem-v1',key:digest},{anchoredSearch:true,captureContextEvidence:true}),true)
  assert.equal(identity.sha256,digest)
  const packetMetrics={streamBytes:{0:800,1:200}}
  const binding=freezeComparisonEvidence(digest,packetMetrics)
  assert.match(binding.digest,/^[a-f0-9]{64}$/)
  assert.equal(binding.digest,freezeComparisonEvidence(digest,{streamBytes:{0:800,1:200}}).digest)
  assert.notEqual(binding.digest,freezeComparisonEvidence(digest,{streamBytes:{0:801,1:200}}).digest)
  assert.equal(projectedVideoRateCeiling(1000,10000,undefined),undefined)
  assert.equal(projectedVideoRateCeiling(1000,10000,20),80)
})

test('projected video-rate ceiling includes retained streams in discovery and encoding', () => {
  assert.equal(projectedVideoRateCeiling(1000, 10000, 20), 80)
  assert.equal(projectedVideoRateCeiling(1000, 10000, 20, 50), 50)
  assert.equal(projectedVideoRateCeiling(1000, 10000, 0), 100)
  assert.equal(projectedVideoRateCeiling(1000, 10000, undefined), undefined)
  assert.equal(projectedVideoRateCeiling(1000, 10000, NaN), undefined)
  assert.equal(projectedVideoRateCeiling(1000, 10000, 100), 0)
  assert.equal(projectedVideoRateCeiling(1000, 10000, 120), 0)
  assert.equal(projectedVideoRateCeiling(1000, 0, 20), undefined)
})

test('measurement scopes isolate longer windows and revealed holdouts without invalidating tuning cache', () => {
  const base = { sourceSha256: 'a'.repeat(64), measurementVersion: 32, capabilityFingerprint: 'cap',
    measurementFingerprint: 'metric', metricBasis: { model: 'vmaf_v1.0.16_3d0h' }, outputExtension: '.mkv',
    grainPolicy: 'preserve', windows: [{ startSeconds: 2, durationSeconds: 1 }] }
  const tuning = optimStreamMeasurementScope(base)
  assert.equal(optimStreamMeasurementScope({ ...base, purpose: 'tuning' }), tuning)
  const longer = { ...base, windows: [{ startSeconds: 1, durationSeconds: 2 }] }
  assert.notEqual(optimStreamMeasurementScope(longer), tuning)
  const refined = optimStreamMeasurementScope({ ...longer, purpose: 'refinement' })
  const audit = optimStreamMeasurementScope({ ...longer, purpose: 'finalist-audit' })
  assert.notEqual(refined, tuning)
  assert.notEqual(audit, refined)
  assert.notEqual(audit, optimStreamMeasurementScope(longer))
  assert.equal(optimStreamMeasurementScope({ ...longer, purpose: 'finalist-audit' }), audit)
  assert.notEqual(optimStreamMeasurementScope({ ...longer, purpose: 'finalist-audit', windows: [{ startSeconds: 3, durationSeconds: 2 }] }), audit)
})

const fixtureResult = await replayOptimizationFixture()

test('folder catalogue reuse preserves the exact existing domain expansion', async () => {
  await withPolicy((policy, _, eligibility, production) => {
    const snapshot = { gpus: [], deviceEncoders: { software: ['x265'] } }
    const modules = { eligibility, grain: production.grain, searchCatalogues: new Map() }
    assert.equal(production.ffmpeg, 'ffmpeg')
    assert.equal(production.ffprobe, 'ffprobe')
    const domain = { targetCodecs: ['hevc'], snapshot, fingerprint: 'a', encoderPolicy: 'automatic',
      nativeBitDepth: 8, metricDomain: 'sdr', grainPolicy: 'preserve', legacyCapture: false }
    const first = buildLocalSearchCatalogue(policy, modules, domain)
    const uncached = buildLocalSearchCatalogue(policy, { ...modules, searchCatalogues: undefined }, domain)
    assert.ok(first.length > 0)
    assert.deepEqual(first, uncached)
    assert.equal(buildLocalSearchCatalogue(policy, modules, { ...domain }), first)
    for (const changed of [{ fingerprint: 'b' }, { nativeBitDepth: 10 }, { legacyCapture: true }]) {
      const other = { ...domain, ...changed }
      const result = buildLocalSearchCatalogue(policy, modules, other)
      assert.notEqual(result, first)
      assert.deepEqual(result, buildLocalSearchCatalogue(policy, { ...modules, searchCatalogues: undefined }, other))
    }
  }, true, { software: true })
})

test('bounded captures admit exactly requested legal variants without full control expansion', async () => {
  await withPolicy((policy, _, eligibility, production) => {
    const base = [{ encoder:'nvenc_h265', gpuId:'fixture', preset:'p6', quality:20, measuredBitDepth:8 },
      { encoder:'nvenc_h265', gpuId:'fixture', preset:'p6', quality:22, measuredBitDepth:8 },
      { encoder:'nvenc_h265', gpuId:'fixture', preset:'p6', quality:20, measuredBitDepth:8, measuredRateControlMode:'nvenc-hevc-constqp' },
      { encoder:'svt_av1', preset:'8', quality:24, measuredBitDepth:8 },
      { encoder:'qsv_h265', gpuId:'intel', preset:'medium', quality:18, measuredBitDepth:8 }]
    const requested = [base[0], {...base[1],measuredBitDepth:10,measuredEncoderControl:'spatial-aq-on'}, base[2],
      {...base[2],measuredEncoderControl:'spatial-aq-on'}, {...base[3],measuredEncoderControl:'svt-grain-8'},
      {...base[4],measuredBitDepth:10}, {...base[0],measuredEncoderControl:'unsupported'}]
    for (const changeDepth of [false,true]) for(const grain of ['preserve','remove']) {
      const full=policy.buildOptimStreamControlCatalogue(base,8,changeDepth,grain)
      const keys=new Set(requested.map(policy.candidateEncodingKey))
      const subset=policy.buildOptimStreamControlCatalogue(base,8,changeDepth,grain,requested)
      assert.deepEqual(subset,full.filter(point=>keys.has(policy.candidateEncodingKey(point))))
      assert.deepEqual(policy.buildOptimStreamControlCatalogue(base,8,changeDepth,grain,[base[0]]),[base[0]])
      assert.ok(full.length>subset.length)
    }
    const snapshot={gpus:[],deviceEncoders:{software:['x265']}}
    const modules={eligibility,grain:production.grain,searchCatalogues:new Map()}
    const domain={targetCodecs:['hevc'],snapshot,fingerprint:'bounded',encoderPolicy:'automatic',nativeBitDepth:8,metricDomain:'sdr',grainPolicy:'preserve',legacyCapture:false}
    const ordinary=buildLocalSearchCatalogue(policy,modules,domain)
    const points=[{encoder:'x265',preset:'medium',quality:18},{encoder:'x265',preset:'slow',quality:22,measuredBitDepth:10}]
    const bounded=buildLocalSearchCatalogue(policy,modules,{...domain,capturePoints:points})
    assert.deepEqual(resolveBenchmarkCapturePoints(policy,bounded,points,8),resolveBenchmarkCapturePoints(policy,ordinary,points,8))
    assert.equal(bounded.length,2)
    assert.equal(buildLocalSearchCatalogue(policy,modules,domain),ordinary)
    const illegal=[{...points[0],quality:17}]
    assert.throws(()=>resolveBenchmarkCapturePoints(policy,buildLocalSearchCatalogue(policy,modules,{...domain,capturePoints:illegal}),illegal,8),/verified encoder catalogue/)
  }, true, {software:true})
})

test('independent output quality uses the configured tier gate after finalist review', async () => {
  await withPolicy((policy,measurement) => {
    const basis = { model: 'vmaf_v1.0.16_3d0h', domain: 'sdr', vmafMaximum: 100,
      qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' }
    const selected = { encoder: 'x265', preset: 'medium', quality: 22, outputBytes: 100,
      sampledDurationSeconds: 3, vmafMean: 99, vmafP5: 99, cambiMean: 1,
      metricBasis: basis, incompleteMeasurement: false, playbackBlockers: [] }
    const good = { metricBasis: basis, vmafMean: 99, vmafP5: 99, cambiMean: 1 }
    const bad = { ...good, vmafP5: 80 }
    assert.equal(outputQualityPassesConfiguredGate(policy, selected, good, 'maximum_savings'), true)
    assert.equal(outputQualityPassesConfiguredGate(policy, selected, bad, 'maximum_savings'), false)
    const stale={...selected,stratifiedPanelEvidence:{target:'declared-finite-panel',statisticalCoverage:false,estimatedPopulationSeconds:10,videoBytesPerSecond:10,encodeSecondsPerSampleSecond:.2,vmafMean:99,vmafP5:99}}
    assert.equal(outputQualityPassesConfiguredGate(policy,stale,{...good,vmafMean:94,vmafP5:91},'maximum_savings'),false)
    assert.equal(outputQualityPassesConfiguredGate(policy,stale,undefined,'balanced'),false)
    const receiptShape = { ...bad, metricBasis: undefined, matchedAuditEvidence: { metricBasis: basis } }
    assert.equal(outputQualityPassesConfiguredGate(policy, selected, receiptShape, 'maximum_savings'), false)
    assert.doesNotThrow(()=>requireConfiguredOutputQuality(policy,measurement,selected,good,'balanced'))
    assert.throws(()=>requireConfiguredOutputQuality(policy,measurement,selected,receiptShape,'maximum_savings'),measurement.FullOutputQualityRegressionError)
    const heldOut={...bad,frameCount:24,outputAssessment:{coverage:'held-out-windows',metricBasis:basis,
      windows:[{startSeconds:8,durationSeconds:1,frames:24}]}}
    assert.throws(()=>requireConfiguredOutputQuality(policy,measurement,selected,heldOut,'maximum_savings'),error=>{
      const rejection=matchedOutputQualityRejection(error,1000,500,{encoding:12})
      assert.equal(rejection.completeness,'independent-quality-only')
      assert.deepEqual(rejection.outputObservation,{...heldOut.outputAssessment,frameCount:24,
        vmafMean:99,vmafP5:80,cambiMean:1})
      return true
    })
    assert.throws(()=>requireConfiguredOutputQuality(policy,measurement,stale,{...good,vmafMean:45,vmafP5:20},'balanced'),measurement.FullOutputQualityRegressionError)
    const request={qualityProfile:'balanced',approvedFinalist:{measurement:selected}}
    const terminal=quality=>verifyOutputTerminal({policy,measurement,request,quality,scoringBackend:'cuda'})
    const accepted=terminal(good)
    assert.equal(accepted.exitCode,0)
    assert.equal(accepted.receipt.report.scoringBackend,'cuda')
    const rejected=terminal({...good,vmafMean:45,vmafP5:20})
    assert.equal(rejected.exitCode,1)
    assert.equal(requestErrorEnvelope.parse(rejected.receipt).error.kind,'quality-regression')
    assert.equal(rejected.receipt.report,undefined)
    assert.equal(requestErrorEnvelope.parse(terminal(receiptShape).receipt).operation,'verify-output')
    const lower={...good,vmafMean:93,vmafP5:88}
    const spaceSaver={...request,recommendationTier:'space-saver',minimumSavingsFraction:.1,approvedFinalist:{measurement:{...selected,...lower}}}
    const verifyLower=(quality,outputBytes,margin=.1)=>verifyOutputTerminal({policy,measurement,request:{...spaceSaver,minimumSavingsFraction:margin},quality,sourceBytes:1001,outputBytes})
    assert.equal(verifyLower(lower,900).exitCode,0)
    assert.equal(verifyLower(lower,901).exitCode,1)
    assert.equal(verifyLower(lower,800,.09).exitCode,1)
    assert.equal(verifyLower({...lower,vmafP5:87.9},800).exitCode,1)
    assert.equal(terminal(lower).exitCode,1)
  }, true)
})

test('stock local media scoping marks every input and rejects external protocols',async()=>{
  await withPolicy((_policy,measurement)=>{
    const a=path.resolve('first.avi'),b=path.resolve('second.mkv')
    assert.deepEqual(measurement.scopeLocalMediaInputs(['-ss','1','-protocol_whitelist','file','-format_whitelist','avi','-i',a,'-i',b,'-f','null','-']),
      ['-ss','1','-protocol_whitelist','fd','-i',a,'-protocol_whitelist','fd','-i',b,'-f','null','-'])
    assert.throws(()=>measurement.scopeLocalMediaInputs(['-protocol_whitelist','file,http','-i',a]),/Nonlocal media input protocol/)
  },true)
})

test('actual input metadata determines primary video and exact target container independently of filename',()=>{
  const video={index:2,codec_type:'video',codec_name:'mpeg4'},audio={index:0,codec_type:'audio'}
  assert.equal(selectStandalonePrimaryVideo([audio,video]),video)
  assert.throws(()=>selectStandalonePrimaryVideo([audio]),/one playable video/)
  assert.throws(()=>selectStandalonePrimaryVideo([video,{...video,index:3}]),/one playable video/)
  const artwork={...video,index:3,codec_name:'png',disposition:{attached_pic:1}}
  assert.equal(selectStandalonePrimaryVideo([artwork,video]),video)
  assert.deepEqual(retainedStreamAccounting([artwork,video],'.mp4'),{timed:[],fixedBytes:0,artwork:[3]})
  assert.equal(sourceContainerMatchesTarget('avi','.mkv'),false)
  assert.equal(sourceContainerMatchesTarget('matroska,webm','.mkv'),false)
  assert.equal(sourceContainerMatchesTarget('matroska,webm','.mkv','matroska'),true)
  assert.equal(sourceContainerMatchesTarget('matroska,webm','.mkv','webm'),false)
  assert.equal(sourceContainerMatchesTarget('matroska,webm','.mp4','matroska'),false)
  assert.equal(sourceContainerMatchesTarget('webm','.mkv','matroska'),false)
  assert.equal(sourceContainerMatchesTarget('mov,mp4,m4a,3gp,3g2,mj2','.mp4'),false)
  assert.equal(sourceContainerMatchesTarget('matroska','.mkv'),true)
  assert.equal(sourceContainerMatchesTarget('mp4','.mp4'),true)
  assert.equal(sourceContainerMatchesTarget(undefined,'.mkv'),false)
})

test('bounded EBML DocType proof accepts exact header elements and rejects ambiguous bytes',async()=>{
  const directory=mkdtempSync(path.join(os.tmpdir(),'optimstream-ebml-'))
  const file=path.join(directory,'source.bin')
  // Native Matroska header bytes, independent of filename and codec.
  const matroska='1A45DFA3A34286810142F7810142F2810442F381084282886D6174726F736B614287810442858102'
  const fixtures=[
    [matroska,'matroska'],
    ['1a45dfa3874282847765626d','webm'],
    [matroska.slice(0,-2),undefined],
    ['1a45dfa38b4282886d6174726f736b61','matroska'],
    ['1a45dfa38b4282886d6174726f736b',undefined],
    ['1a45dfa3964282886d6174726f736b614282886d6174726f736b61',undefined],
    ['1a45dfa38bec896d6174726f736b6100',undefined],
    ['1a45dfa38b4282886d6174726f736b62',undefined],
    ['1a45dfa3ff4282886d6174726f736b61',undefined],
    ['1a45dfa38b4282ff6d6174726f736b61',undefined],
    ['1a45dfa3804282886d6174726f736b61',undefined],
  ]
  try{
    for(const [hex,expected] of fixtures){
      writeFileSync(file,Buffer.from(hex,'hex'))
      assert.equal(await readEbmlDocType(file,statSync(file,{bigint:true})),expected,hex)
    }
  }finally{rmSync(directory,{recursive:true,force:true})}
})
test('explicit protocol software encoding skips hardware discovery and shared snapshot scope',()=>{
  const request=encoderPolicy=>productionRequest.parse({protocolVersion:2,sourcePath:path.resolve('source.mkv'),encoderPolicy})
  assert.deepEqual(encodingCapabilityScope(request('software')),{softwareOnly:true,persistHardwareSnapshot:false})
  for(const mode of ['automatic','hardware'])assert.deepEqual(encodingCapabilityScope(request(mode)),{softwareOnly:false,persistHardwareSnapshot:true})
  assert.deepEqual(encodingCapabilityScope({software:true}),{softwareOnly:true,persistHardwareSnapshot:false})
  assert.deepEqual(encodingCapabilityScope({...request('automatic'),experiment:{}}),{softwareOnly:false,persistHardwareSnapshot:false})
})

test('external benchmark checks its manifest and refuses unauthenticated local artifacts', async () => {
  const { compareExternalOutputs, parseExternalComparison, upstreamRevisions } = await import('./optimstream-external-comparison.mjs')
  const artifact = (name, hash) => ({ path: path.resolve(name), sha256: hash.repeat(64) })
  const source = artifact('source.mkv', 'a')
  const contender = (tool, hash) => ({ tool, revision: upstreamRevisions[tool], executable: artifact(tool, 'b'),
    nativeReceipt: artifact(tool + '.log', 'c'), output: artifact(tool + '.mkv', hash) })
  const ab = contender('ab-av1', 'd'), enc = contender('encbench', 'e')
  const valid = { source, contenders: [ab, enc] }
  assert.deepEqual(parseExternalComparison(valid), valid)
  assert.throws(() => parseExternalComparison({ ...valid, contenders: [ab, ab] }), /distinct tools/)
  assert.throws(() => parseExternalComparison({ ...valid, contenders: [ab, { ...enc, revision: 'f'.repeat(40) }] }), /pinned comparison/)
  assert.throws(() => parseExternalComparison({ ...valid, contenders: [ab, { ...enc, output: source }] }), /source copy/)
  assert.throws(() => compareExternalOutputs(valid), /requires digest-authenticated artifacts/)
  const result = runResearch(['--compare-external-outputs', '-'], { input: JSON.stringify(valid) })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /filesystem assessment receipts do not establish byte equality/)
  assert.equal(result.stdout, '')
})

test('assessment artifact receipts use conditioned filesystem identity without claiming copy equality', async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'optimstream-assessment-artifacts-'))
  try {
    const source = path.join(directory, 'reference'), output = path.join(directory, 'encoded'), copy = path.join(directory, 'copy')
    writeFileSync(source, 'source'); writeFileSync(output, 'output'); writeFileSync(copy, 'output')
    const before = [source, output].map(file => statSync(file, { bigint: true }))
    const receipt = await assessmentArtifactReceipt(source, output, before)
    assert.equal(receipt.artifactIdentityContract, 'filesystem-conditioned-assessment-v1')
    assert.equal(receipt.byteEqualityCertified, false)
    assert.equal(receipt.sourceIdentity.kind, 'filesystem-v1')
    assert.equal(receipt.encodedIdentity.kind, 'filesystem-v1')
    assert.equal(receipt.encodedIdentity.sha256, undefined)
    assert.equal(receipt.encodedBytes, 6)
    await assert.rejects(assessmentArtifactReceipt(source, copy, before), /changed before identity resolution/)
    writeFileSync(output, 'changed output')
    await assert.rejects(assessmentArtifactReceipt(source, output, before), /changed before identity resolution/)
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('content SHA-256 binds exact bytes across identical copies and rejects stale stat', async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'optimstream-source-bytes-'))
  try {
    const a = path.join(directory, 'one.bin'), b = path.join(directory, 'different.bin'), c = path.join(directory, 'copy.bin')
    writeFileSync(a, 'abc123'); writeFileSync(b, 'abc124'); writeFileSync(c, 'abc123')
    const [first, different, copied] = await Promise.all([a, b, c].map(file => hashOptimStreamSourceIdentity(file)))
    const stat = statSync(a, { bigint: true })
    assert.deepEqual(await hashOptimStreamSourceIdentity(a, stat), first)
    assert.equal(first.sha256, '6ca13d52ca70c883e0f0bb101e425a89e8624de51db2d2392593af6a84118090')
    await assert.rejects(hashOptimStreamSourceIdentity(a, { ...stat, isFile: () => true, mtimeNs: stat.mtimeNs + 1n }), /Source changed/)
    assert.equal(sameOptimStreamSourceStat(stat, statSync(a, { bigint: true })), true)
    assert.equal(sameOptimStreamSourceStat(stat, { ...stat, isFile: () => true, mtimeNs: stat.mtimeNs + 1n }), false)
    assert.equal(first.bytes, different.bytes)
    assert.notEqual(first.sha256, different.sha256)
    assert.deepEqual(first, copied)
    const report = { sourceIdentity: first, measurementScope: optimStreamMeasurementKey([first.sha256, 'scope']) }
    assert.equal(optimStreamReportBinding(report, { ...report, sourceIdentity: copied }), 'exact')
    assert.equal(optimStreamReportBinding(report, { ...report, sourceIdentity: different }), 'mismatch')
    assert.equal(optimStreamReportBinding(report, { sourcePath: a, sourceSize: 6, measurementScope: report.measurementScope }), 'unbound')
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('ordinary local identity is metadata-bound while historical content evidence cannot bind a live source', async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'optimstream-stat-identity-'))
  try {
    const a = path.join(directory, 'first.bin'), b = path.join(directory, 'copy.bin')
    writeFileSync(a, 'abc123'); writeFileSync(b, 'abc123')
    const before = statSync(a, { bigint: true })
    const local = await resolveOptimStreamSourceIdentity(a, { expectedStat: before })
    assert.equal(local.kind, 'filesystem-v1')
    assert.equal(local.sha256, undefined)
    assert.equal(local.filesystem.ino, String(before.ino))
    assert.equal(local.bytes, '6')
    assert.deepEqual(await resolveOptimStreamSourceIdentity(a), local)
    assert.notEqual(optimStreamSourceKey(await resolveOptimStreamSourceIdentity(b)), local.key)
    const exact = await hashOptimStreamSourceIdentity(a)
    assert.deepEqual(exact, await hashOptimStreamSourceIdentity(b))
    assert.notEqual(optimStreamSourceKey(exact), local.key)
    await assert.rejects(resolveOptimStreamSourceIdentity(a, { sessionIdentity: exact }), /Source identity changed/)
    await assert.rejects(resolveOptimStreamSourceIdentity(a, { sessionIdentity: local, identityMode: 'content' }), /historical only/)
    assert.deepEqual(await resolveOptimStreamSourceIdentity(a, { sessionIdentity: { ...local, bytes: '999' } }), local)
    await assert.rejects(resolveOptimStreamSourceIdentity(a, { expectedSha256: exact.sha256 }), /historical only/)
    const report = { sourceIdentity: local, measurementScope: optimStreamMeasurementKey([local.key, 'scope']) }
    assert.equal(optimStreamReportBinding(report, { ...report }), 'exact')
    assert.equal(optimStreamReportBinding(report, { ...report, sourceIdentity: exact }), 'mismatch')
    writeFileSync(a, 'modified content')
    await assert.rejects(resolveOptimStreamSourceIdentity(a, { expectedStat: before }), /Source changed/)
    await assert.rejects(resolveOptimStreamSourceIdentity(a, { sessionIdentity: local }), /Source identity changed/)
    assert.notEqual(optimStreamSourceKey(await resolveOptimStreamSourceIdentity(a)), local.key)
    await assert.rejects(resolveOptimStreamSourceIdentity(a, { expectedSha256: exact.sha256, identityMode: 'content' }), /historical only/)
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('pinned capture matches depth and control against the live catalogue and starts on GPU', () => {
  const policy = { candidateEncodingKey: p => JSON.stringify([p.encoder, p.gpuId, p.preset, p.quality, p.measuredBitDepth, p.measuredEncoderControl]) }
  const sw = { encoder: 'x265', preset: 'medium', quality: 20, measuredBitDepth: 8 }
  const hw = { encoder: 'nvenc_h265', gpuId: 'fixture', preset: 'p7', quality: 20, measuredBitDepth: 10, measuredEncoderControl: 'spatial-aq-on' }
  assert.deepEqual(resolveBenchmarkCapturePoints(policy, [sw, hw], [sw, hw], 8), [hw, sw])
  assert.throws(() => resolveBenchmarkCapturePoints(policy, [sw, hw], [{ ...hw, measuredEncoderControl: 'unknown' }], 8), /verified encoder catalogue/)
  assert.throws(() => resolveBenchmarkCapturePoints(policy, [sw, hw], [{ ...hw, measuredBitDepth: 8 }], 8), /verified encoder catalogue/)
  assert.throws(() => resolveBenchmarkCapturePoints(policy, [sw, hw], [hw, hw], 8), /unique settings/)
})

test('chronological economic replay uses recorded coordinates without treating future scores as observations', async () => {
  const sourceIdentity = { sha256: 'a'.repeat(64), bytes: '10000' }
  const measurementScope = 'b'.repeat(64)
  const report = { sourceIdentity, measurementScope, maximumOutputBytesPerSecond: 100,
    samplePlan: { durationMs: 100000 }, executionMode: 'isolated-search' }
  const start = { event: 'search-start', sourceIdentity, measurementScope, catalogueSize: 1000 }
  const point = quality => ({ encoder: 'x265', preset: 'medium', quality })
  const event = (quality, p5, size) => ({ event: 'probe-result', phase: 'tuning', point: point(quality), dispatchWallMs: 100,
    scores: [{ ...point(quality), sampledDurationSeconds: 1, outputBytes: size, encodingDurationMs: 20,
      vmafP5: p5, vmafMean: p5, cambiMean: 0 }] })
  const events = [start, event(18, 90, 60), event(20, 95, 70), event(22, 99, 85)]
  const result = await replayOptimStreamStopping(report, events)
  assert.equal(result.sourceBinding, 'exact')
  assert.equal(result.recordedCoordinates, 3)
  assert.equal(result.fullCatalogueSize, 1000)
  assert.equal(result.productionStoppingReproduced, false)
  assert.equal(result.optimalityCertified, false)
  assert.equal(result.trace[0].choices[0].candidate.quality, 18)
  assert.equal(result.trace[0].recordedProbeMs, 100)
  assert.equal(result.trace[2].stopping.reason, 'catalogue-exhausted')
  assert.equal(result.trace[2].choices[0].candidate.quality, 22)
  await assert.rejects(replayOptimStreamStopping({ ...report, measurementScope: 'c'.repeat(64) }, events), /source-bound/)
  await assert.rejects(replayOptimStreamStopping(report, [...events, events[1]]), /Duplicate/)
})

test('comparison checkpoints persist completed arms before a later failure and never overwrite evidence', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'optimstream-comparison-checkpoint-'))
  const file = path.join(dir, 'comparison.jsonl')
  const start = { event: 'comparison-start', sourceVerification: 'provisional' }
  const arm = { event: 'comparison-arm-completed', sourceVerification: 'provisional', report: { measurements: [1] } }
  try {
    await assert.rejects(() => withComparisonCheckpoint(file, async append => {
      await append(start)
      await append(arm)
      assert.deepEqual(readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse), [start, arm])
      throw new Error('later arm failed')
    }), /later arm failed/)
    assert.deepEqual(readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse), [start, arm])
    await assert.rejects(() => withComparisonCheckpoint(file, async () => {}), { code: 'EEXIST' })
    assert.equal(await withComparisonCheckpoint(undefined, async append => { await append(start); return 42 }), 42)
    const sha256='a'.repeat(64)
    const historical=path.join(dir,'historical.jsonl')
    writeFileSync(historical,JSON.stringify({...start,sourceIdentity:{sha256,bytes:'5'},plannedArms:[]})+'\n')
    await assert.rejects(()=>withComparisonCheckpoint(historical,async()=>assert.fail('historical resume opened'),
      {sourceIdentity:{kind:'filesystem-v1',key:sha256,bytes:'5'},plannedArms:[]}),/Incompatible comparison checkpoint/)

  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('comparison checkpoint projection keeps scores and removes run-local diagnostic payloads', () => {
  const report = compactComparisonReport({
    measurements: [{ quality: 42, vmafMean: 95, vmafP5: 93, outputBytes: 10,
      samplePaths: ['D:/scratch/frame.png'], grainDiagnostics: [{ sampleIndex: 0,
        source: { status: 'measured', sourceRemoved: false, signalledFrames: 1 },
        structural: { noise: 0.1 }, nativeNoise: [1, 2, 3] }] }],
    sampleSoftwareDecode: { summary: { checked: 1 }, byProbe: [{ windows: [{ path: 'D:/scratch' }] }] },
    finalistValidation: { frames: [1, 2, 3] }, selected: { quality: 42 }, measurementCache: { saved: 1 },
  })
  assert.equal(report.measurements[0].vmafMean, 95)
  assert.equal('samplePaths' in report.measurements[0], false)
  assert.equal('finalistValidation' in report, false)
  assert.equal('byProbe' in report.sampleSoftwareDecode, false)
  assert.equal(report.measurementCache.saved, 1)
})

test('resume preserves the completed prefix and rejects mixed budgets, duplicate arms and terminal files', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'optimstream-resume-'))
  const file = path.join(dir, 'comparison.jsonl')
  const arm = { solverKind: 'lexicographic', sampling: 'native' }
  const contract = { plannedArms: [arm], sourceIdentity: { sha256: 'a'.repeat(64), bytes: '42' },
    searchBudgetMs: 300000, searchVersion: 71, measurementVersion: 25 }
  const report = { ...contract, solverKind: arm.solverKind, experiment: arm, measurementScope: 'b'.repeat(64),
    comparisonCatalogueKey: 'c'.repeat(64), comparisonCatalogue: [{ encoder: 'x265', preset: 'medium', quality: 20 }],
    comparisonSeed: { measured: [], sizeLowerBounds: [], costs: [], warmStarts: [], transferHistory: [], cache: {} } }
  const row = { event: 'comparison-arm-completed', ...arm, report }
  try {
    await withComparisonCheckpoint(file, append => append(row), contract)
    const before = readFileSync(file)
    await assert.rejects(withComparisonCheckpoint(file, assert.fail, { ...contract, searchBudgetMs: 900000 }), /Incompatible/)
    assert.deepEqual(readFileSync(file), before)
    await withComparisonCheckpoint(file, async (append, results) => {
      assert.deepEqual(results, [{ ...arm, report }])
      await append({ event: 'comparison-end' })
    }, contract)
    assert.deepEqual(readFileSync(file).subarray(0, before.length), before)
    await assert.rejects(withComparisonCheckpoint(file, assert.fail, contract), /terminal/)
    const duplicate = path.join(dir, 'duplicate.jsonl')
    await withComparisonCheckpoint(duplicate, async append => { await append(row); await append(row) }, contract)
    await assert.rejects(withComparisonCheckpoint(duplicate, assert.fail, contract), /Invalid/)
    const changed = path.join(dir, 'changed.jsonl')
    await withComparisonCheckpoint(changed, async append => { await append(row); await append(row) }, contract)
    const changedRecords = readFileSync(changed, 'utf8').trim().split('\n').map(JSON.parse)
    changedRecords[2].report.comparisonCatalogue[0].quality = 21
    writeFileSync(changed, changedRecords.map(record => JSON.stringify(record) + '\n').join(''))
    await assert.rejects(withComparisonCheckpoint(changed, assert.fail, contract), /Invalid/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('anchored discovery retains oversized scored panels and does not admit sample-only size cutoffs', () => {
  const cap = 100
  assert.equal(sampleProjectionCutoff(cap, { solverKind: 'anchored-replacement-experimental' }), undefined)
  assert.equal(sampleProjectionCutoff(cap, { solverKind: 'current-adaptive', sharedAnchoredComparison: true }), undefined)
  assert.equal(sampleProjectionCutoff(cap, { solverKind: 'current-adaptive' }), cap)
  assert.equal(sampleProjectionCutoff(cap), cap)
  assert.equal(sampleProjectionCutoff(undefined, { solverKind: 'anchored-replacement-experimental' }), undefined)
})

test('grouped solver domains retain measured, censored, unsupported and unscored coordinates', () => {
  const point = { encoder: 'x265', preset: 'medium' }
  const rows = [1,2,3,4].map(quality => ({ ...point, quality }))
  let familyKeyCalls = 0
  const familyKey = point => { familyKeyCalls++; return candidateFamilyKey(point) }
  const result = summarizeSolverDomains({ candidateEncodingKey, candidateFamilyKey: familyKey }, { x265: { codec: 'hevc' } },
    new Map([[candidateFamilyKey(rows[0]), rows]]), [rows[0]], [rows[1]], new Set([candidateEncodingKey(rows[2])]))
  assert.deepEqual(result, [{ targetCodec: 'hevc', ...point, gpuId: undefined, measuredRateControlMode: undefined,
    measuredBitDepth: undefined, measuredEncoderControl: undefined, measuredQualities: [1], sampledSavingsRejectedQualities: [2],
    unsupportedQualityCoordinates: [3], unmeasuredQualityCoordinates: [4], stop: 'unscored-coordinates' }])
  assert.equal(familyKeyCalls, 2) // only actual measured/censored rows
  let encodingKeyCalls = 0
  const encodingKey = row => { encodingKeyCalls++; return candidateEncodingKey(row) }
  const emptyUnsupported = summarizeSolverDomains({ candidateEncodingKey: encodingKey, candidateFamilyKey }, { x265: { codec: 'hevc' } },
    new Map([[candidateFamilyKey(rows[0]), rows]]), [rows[0]], [rows[1]], new Set())
  assert.deepEqual(emptyUnsupported, [{ ...result[0], unsupportedQualityCoordinates: [], unmeasuredQualityCoordinates: [3, 4] }])
  assert.equal(encodingKeyCalls, 0)
  const explicitUnsupported = summarizeSolverDomains({ candidateEncodingKey: encodingKey, candidateFamilyKey }, { x265: { codec: 'hevc' } },
    new Map([[candidateFamilyKey(rows[0]), rows]]), [rows[0]], [rows[1]], new Set([candidateEncodingKey(rows[2])]))
  assert.deepEqual(explicitUnsupported, result)
  assert.equal(encodingKeyCalls, rows.length)
})

test('GPU scheduling counts only enough distinct catalogue identities for the decision', () => {
  const cpu = { encoder: 'x265', preset: 'medium', quality: 20 }
  const a = { encoder: 'nvenc_h265', gpuId: 'a', preset: 'p6', quality: 20 }
  const b = { encoder: 'nvenc_h265', gpuId: 'b', preset: 'p6', quality: 20 }
  const rows = [cpu, a, { ...a, quality: 21 }, b, { ...b, quality: 21 }]
  let visits = 0
  function* countedCatalogue() {
    for (const row of rows) { visits++; yield row }
  }
  assert.equal(catalogueGpuCount(countedCatalogue(), false), 1)
  assert.equal(visits, 2)
  visits = 0
  assert.equal(catalogueGpuCount(countedCatalogue(), true), 2)
  assert.equal(visits, 4)
  assert.equal(catalogueGpuCount([cpu, { ...cpu, quality: 21 }], false), 0)
  assert.equal(catalogueGpuCount([cpu, a, { ...a, quality: 22 }], true), 1)
  assert.equal(catalogueGpuCount([], true), 0)
})

test('compact replay catalogue preserves interleaved coordinate order and rejects corrupt receipts', () => {
  const settings = Array.from({ length: 40 }, (_, i) => ({ encoder: 'nvenc_h265', gpuId: 'test-device',
    preset: 'p6', measuredBitDepth: 10, measuredEncoderControl: 'control-' + i }))
  const catalogue = Array.from({ length: 91 }, (_, i) => i / 2 + 10)
    .flatMap(quality => settings.map(point => ({ ...point, quality })))
  const receipt = packReplayCatalogue(catalogue)
  assert.equal(receipt.catalogueRuns.length, settings.length)
  assert.deepEqual(unpackReplayCatalogue(JSON.parse(JSON.stringify(receipt))), catalogue)
  const previous = { catalogueRuns: catalogue.map(({ quality, ...point }) => ({ point, qualities: [quality] })) }
  assert.deepEqual(unpackReplayCatalogue(previous), catalogue)
  assert.ok(JSON.stringify(receipt).length < JSON.stringify(previous).length / 10)
  assert.throws(() => unpackReplayCatalogue({ ...receipt, catalogueOrder: receipt.catalogueOrder.slice(1) }), /omits/)
  assert.throws(() => unpackReplayCatalogue({ ...receipt, catalogueOrder: [...receipt.catalogueOrder, 0] }), /exceeds/)
  assert.throws(() => unpackReplayCatalogue({ ...receipt, catalogueOrder: [settings.length] }), /index/)
})

test('seeded replay uses the full domain and reports the first missing observation', async () => {
  const sourceIdentity = { sha256: 'a'.repeat(64), bytes: '10000' }
  const measurementScope = 'b'.repeat(64)
  const p = { encoder: 'x265', preset: 'medium', quality: 20 }
  const observation = { ...p, sampledDurationSeconds: 1, outputBytes: 50, encodingDurationMs: 100,
    vmafP5: 95, vmafMean: 97, cambiMean: 0 }
  const start = { event: 'search-start', sourceIdentity, measurementScope, catalogueSize: 2 }
  const seed = { event: 'search-replay-seed', sourceIdentity, measurementScope, measurementVersion: fixtureResult.policy.measurementVersion,
    searchVersion: fixtureResult.policy.searchVersion, timingMode: 'isolated', ordered: false, solverKind: 'current-adaptive',
    searchBudgetMs: null, maximumOutputBytesPerSecond: 100, sourceDurationSeconds: 100,
    bytesPerComputeSecond: 0, qualityProfile: 'balanced', catalogueRuns: [{point: {encoder: p.encoder, preset: p.preset}, qualities: [20,21]}],
    measurements: [observation], attempted: [candidateEncodingKey(p)], probeWallMs: [[candidateEncodingKey(p), 100]],
    warmStarts: [], transferHistory: [], sizeLowerBounds: [] }
  const incomplete = await replayOptimStreamSeed([start, seed])
  assert.equal(incomplete.replayStop, 'missing-recorded-outcome')
  assert.equal(incomplete.replayComplete, false)
  assert.equal(optimizationResultExitCode(incomplete), 2)
  assert.equal(incomplete.missing.quality, 21)
  assert.equal(incomplete.consumedOutcomes, 0)
  assert.equal(incomplete.lookaheadRefinement, undefined)
  const compact = await replayOptimStreamSeed([start, { ...seed, ...packReplayCatalogue([p, { ...p, quality: 21 }]) }])
  assert.deepEqual(compact.missing, incomplete.missing)
  assert.equal(compact.replayStop, incomplete.replayStop)
  const options = { initialFantasyCount: 16, maxFantasyCount: 64, absoluteTolerance: .001 }
  const refined = await replayOptimStreamSeed([start, seed], options)
  assert.deepEqual(refined.lookaheadRefinement, options)
  const strict = await replayOptimStreamSeed([start, seed], { ...options, requireCoverage: true })
  assert.deepEqual(strict.lookaheadRefinement, { ...options, requireCoverage: true })
  assert.equal(refined.replayStop, 'missing-recorded-outcome')
  const coverageOnly = await replayOptimStreamSeed([start, seed], { requireCoverage: true })
  assert.deepEqual(coverageOnly.lookaheadRefinement, { requireCoverage: true })
  assert.equal(coverageOnly.replayStop, 'missing-recorded-outcome')
  await assert.rejects(replayOptimStreamSeed([start, seed], { requireCoverage: true, initialFantasyCount: 16 }), /Invalid explicit lookahead/)
  const comparison = await compareOptimStreamSeedPolicies([start, seed], { ...options, requireCoverage: true })
  assert.equal(comparison.comparisonComplete, false)
  assert.equal(comparison.baseline.missing.quality, 21)
  assert.equal(comparison.experimental.missing.quality, 21)
  assert.equal(comparison.firstDivergence, null)
  assert.equal(optimizationResultExitCode(comparison), 2)
  await assert.rejects(replayOptimStreamSeed([start, seed], { ...options, maxFantasyCount: 80 }), /Invalid explicit lookahead/)
  const complete = await replayOptimStreamSeed([start, seed, { event: 'probe-result', phase: 'tuning',
    point: {...p, quality: 21}, scores: [{...observation, quality: 21}], dispatchWallMs: 100 }])
  assert.equal(complete.replayStop, 'catalogue-exhausted')
  assert.equal(complete.replayComplete, true)
  assert.equal(optimizationResultExitCode(complete), 0)
  assert.equal(optimizationResultExitCode({ replayComplete: false, replayStop: 'no-predicted-feasible-coordinate' }), 2)
  assert.equal(optimizationResultExitCode({ replayComplete: false, replayStop: 'unresolved-measurements' }), 2)
  assert.equal(complete.consumedOutcomes, 1)
  await assert.rejects(replayOptimStreamSeed([start]), /replay seed/)
})

test('OptimStream replay separates missing observations from quality failures under a common budget', async () => {
  const p = quality => ({ encoder: 'x265', preset: 'medium', quality })
  const measured = quality => ({ ...p(quality), outputBytes: 100 - quality, sampledDurationSeconds: 1,
    encodingDurationMs: 5, vmafMean: 97, vmafP5: 96, cambiMean: 1 })
  const base = { catalogue: [18, 19, 20].map(p), qualityProfile: 'balanced', maximumOutputBytesPerSecond: 200, probeLimit: 3, encodeBudgetMs: 30 }
  const missing = await replayOptimStreamBenchmark({ ...base, measurements: [measured(19)] })
  assert.equal(missing.oracleScope, 'recorded-points-only')
  assert.equal(missing.legacy.stop, 'missing-measurement')
  assert.equal(missing.optimStream.stop, 'missing-measurement')
  assert.equal(missing.optimStream.best.quality, 19)
  const complete = await replayOptimStreamBenchmark({ ...base, measurements: [18, 19, 20].map(measured) })
  assert.equal(complete.oracleScope, 'entire-pinned-catalogue')
  assert.equal(complete.bestKnown.quality, 20)
  assert.ok(complete.optimStream.firstBestProbe > 0)
  assert.equal(complete.optimStream.best.quality, 20)
  const conditional=await replayOptimStreamBenchmark({...base,qualityProfile:'maximum_savings',measurements:[measured(18),measured(19),{...measured(20),vmafMean:93,vmafP5:88}]})
  assert.ok([18,19].includes(conditional.optimStream.best?.quality))
  assert.ok(conditional.optimStream.trace.every(row=>row.feasible!==candidateEncodingKey(p(20))))
})

test('replay selects registered solvers and records complete coordinates and separate proposal time', async () => {
  const point = quality => ({ encoder: 'x265', preset: 'medium', quality })
  const catalogue = [18, 19, 20].map(point)
  const measurements = catalogue.map(p => ({ ...p, outputBytes: 100 - p.quality, sampledDurationSeconds: 1,
    encodingDurationMs: 5, vmafMean: 97, vmafP5: 96, cambiMean: 1 }))
  const input = { catalogue, measurements, qualityProfile: 'balanced', maximumOutputBytesPerSecond: 200,
    probeLimit: 3, encodeBudgetMs: 30, solverKinds: ['lexicographic', 'current-adaptive'] }
  const result = await replayOptimStreamBenchmark(input)
  assert.deepEqual(Object.keys(result.strategies), ['lexicographic', 'currentAdaptive'])
  assert.equal(result.legacy, undefined)
  assert.equal(result.optimStream, undefined)
  for (const run of Object.values(result.strategies)) {
    assert.ok(run.trace.length > 0)
    assert.equal(run.encodeMs, run.trace.length * 5)
    assert.ok(Number.isFinite(run.selectionMs) && run.selectionMs >= 0)
    assert.ok(run.trace.every(row => typeof row.candidateKey === 'string' && row.selectionMs <= run.selectionMs))
    assert.equal(new Set(run.trace.map(row => row.candidateKey)).size, run.trace.length)
  }
  await assert.rejects(replayOptimStreamBenchmark({ ...input, solverKinds: ['unknown'] }), /distinct registered solver kinds/)
  await assert.rejects(replayOptimStreamBenchmark({ ...input, solverKinds: ['lexicographic', 'lexicographic'] }), /distinct registered solver kinds/)
})

const solverKinds = ['lexicographic', 'current-adaptive', 'constrained-pareto', 'hierarchical-family',
  'size-bracket-linear', 'size-bracket-quadratic', 'hybrid-adaptive-lexicographic']

test('all registered solvers share one finite oracle and recorded probe-wall budget', async () => {
  const catalogue = Array.from({ length: 11 }, (_, i) => ({ encoder: 'x265', preset: 'medium', quality: 20 + i }))
  const measurements = catalogue.map(point => ({ ...point, outputBytes: 150 - 2 * point.quality,
    sampledDurationSeconds: 1, encodingDurationMs: 5, probeWallMs: 10,
    vmafMean: 100 - point.quality / 10, vmafP5: 99 - point.quality / 10, cambiMean: 1 }))
  const result = await replayOptimStreamBenchmark({ catalogue, measurements, qualityProfile: 'balanced',
    maximumOutputBytesPerSecond: 100, probeLimit: 11, encodeBudgetMs: 50, costBasis: 'probe-wall', solverKinds })
  assert.equal(result.oracleScope, 'entire-pinned-catalogue')
  assert.deepEqual(Object.keys(result.strategies), ['lexicographic', 'currentAdaptive', 'constrainedPareto',
    'hierarchicalFamily', 'sizeBracketLinear', 'sizeBracketQuadratic', 'hybridAdaptiveLexicographic'])
  for (const run of Object.values(result.strategies)) {
    assert.ok(run.trace.length > 0)
    assert.ok(run.encodeMs <= 50)
    assert.equal(run.encodeMs, run.trace.length * 10)
    assert.equal(new Set(run.trace.map(row => row.candidateKey)).size, run.trace.length)
    assert.ok(run.trace.every(row => catalogue.some(point => candidateEncodingKey(point) === row.candidateKey)))
    if (run.best) assert.ok(run.best.outputBytes / run.best.sampledDurationSeconds <= 100)
  }
})

test('capture replay binds source, exact recorded observations and a sparse fixed catalogue', async () => {
  const catalogue = [20, 21, 22].map(quality => ({ encoder: 'x265', preset: 'medium', quality }))
  const row = { ...catalogue[1], outputBytes: 90, sampledDurationSeconds: 1, encodingDurationMs: 5,
    probeWallMs: 10, vmafMean: 97, vmafP5: 96, cambiMean: 1,
    grainDiagnostics: [{ sampleIndex: 0, source: { status: 'unavailable', reason: 'unsupported-filter' }, acceptanceEvaluated: false }] }
  // Synthetic protocol fixture: this tests binding, not media measurement.
  const binding = { sourceIdentity: { sha256: 'a'.repeat(64), bytes: '12345' }, measurementScope: 'b'.repeat(64) }
  const report = { ...binding, evidenceKind: 'local-file-sample', runtimeMeasured: true,
    executionMode: 'isolated-search', benchmarkCaptureMetric: 'v1', benchmarkCapture: catalogue,
    measurements: [row], qualityProfile: 'balanced', maximumOutputBytesPerSecond: 100 }
  const events = [{ ...binding, event: 'search-start' },
    { event: 'probe-result', phase: 'tuning', point: catalogue[1], scores: [row], probeWallMs: 10 }]
  const budget = { probeLimit: 3, encodeBudgetMs: 30, costBasis: 'probe-wall', solverKinds: ['lexicographic'] }
  const result = await replayOptimStreamCapture(report, events, budget)
  assert.equal(result.sourceBinding, 'exact')
  assert.equal(result.oracleScope, 'recorded-points-only')
  assert.equal(result.recordedCount, 1)
  assert.equal(result.strategies.lexicographic.stop, 'missing-measurement')
  assert.equal(result.replayComplete, false)
  await assert.rejects(replayOptimStreamCapture({ ...report, measurementScope: 'c'.repeat(64) }, events, budget), /source-bound/)
  await assert.rejects(replayOptimStreamCapture({ ...report, measurements: [{ ...row, outputBytes: 91 }] }, events, budget), /disagree/)
  await assert.rejects(replayOptimStreamCapture(report, [...events, events[1]], budget), /Duplicate or mismatched/)
  await assert.rejects(replayOptimStreamCapture({ ...report, executionMode: 'throughput-capture' }, events, budget), /isolated v1/)
  await assert.rejects(replayOptimStreamCapture({ ...report, measurements: [{ ...row, grainDiagnostics: [] }] }, events, budget), /disagree/)
  const bound = { ...catalogue[0], reason: 'sampled-projection-proven-no-savings', prefixOutputBytes: 101,
    plannedSampleDurationSeconds: 1, maximumSampleOutputBytesPerSecond: 100, encodedWindows: 1, scoredWindows: 0 }
  const boundEvents = [...events, { event: 'probe-result', phase: 'tuning', point: catalogue[0], scores: [], savingsRejections: [bound], probeWallMs: 7 }]
  const boundReport = { ...report, sampledSavingsRejections: [bound] }
  const withBound = await replayOptimStreamCapture(boundReport, boundEvents, budget)
  assert.equal(withBound.censoredCount, 1)
  await assert.rejects(replayOptimStreamCapture({ ...boundReport, sampledSavingsRejections: [{ ...bound, prefixOutputBytes: 102 }] }, boundEvents, budget), /disagree/)
  const onlyBound = await replayOptimStreamCapture({ ...boundReport, benchmarkCapture: [catalogue[0]], measurements: [] }, [events[0], boundEvents[2]], budget)
  assert.equal(onlyBound.strategies.lexicographic.trace[0].outcome, 'size-censored')
  assert.equal(onlyBound.strategies.lexicographic.encodeMs, 7)
  assert.equal(onlyBound.strategies.lexicographic.best, undefined)
  assert.equal(onlyBound.oracleScope, 'entire-pinned-catalogue')
  assert.equal(onlyBound.qualityAcceptanceEvaluated, false)
  const unknownEncodeCost = await replayOptimStreamCapture({ ...boundReport, benchmarkCapture: [catalogue[0]], measurements: [] }, [events[0], boundEvents[2]], { ...budget, costBasis: 'encode' })
  assert.equal(unknownEncodeCost.strategies.lexicographic.stop, 'missing-encode-time')
  assert.equal(unknownEncodeCost.replayComplete, false)
  const structural = { ...row, metricBasis: { model: 'vmaf_v1.0.16_3d0h', domain: 'sdr', vmafMaximum: 100,
    qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' },
    grainDiagnostics: [{ sampleIndex: 0, acceptanceEvaluated: false, source: { status: 'measured', signalledFrames: 12,
      sourceRemoved: { frames: 12, bitDepth: 8, normalizedRms: { y: 0.02, u: 0.01, v: 0.01 } } },
      structural: { frames: 12, vmafMean: 99, vmafP5: 98, cambiMean: 1 } }] }
  const structuralRun = await replayOptimStreamCapture({ ...report, benchmarkCapture: [catalogue[1]], measurements: [structural] },
    [events[0], { ...events[1], scores: [structural] }], budget)
  assert.deepEqual(structuralRun.bestKnown.grainDiagnostics, structural.grainDiagnostics)
  assert.equal(structuralRun.qualityAcceptanceEvaluated, false)
})

test('capture replay accepts compact schema-2 probe evidence', async () => {
  const point = { encoder: 'x265', preset: 'medium', quality: 20 }
  const row = { ...point, outputBytes: 90, sampledDurationSeconds: 1, encodingDurationMs: 5,
    probeWallMs: 10, vmafMean: 97, vmafP5: 96, cambiMean: 1, metricBasis: { model: 'vmaf_v1.0.16_3d0h', domain: 'sdr', vmafMaximum: 100,
      qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' } }
  const binding = { sourceIdentity: { sha256: 'd'.repeat(64), bytes: '12345' }, measurementScope: 'e'.repeat(64) }
  const report = { ...binding, evidenceKind: 'local-file-sample', runtimeMeasured: true, executionMode: 'isolated-search',
    benchmarkCaptureMetric: 'v1', benchmarkCapture: [point], measurements: [{ ...row,
      grainDiagnostics: [{ sampleIndex: 0, source: { status: 'unavailable', reason: 'unsupported-filter' }, acceptanceEvaluated: false }] }],
    qualityProfile: 'balanced', maximumOutputBytesPerSecond: 100 }
  const events = [{ ...binding, event: 'search-start', traceSchema: 2 },
    { event: 'probe-result', traceSchema: 2, phase: 'tuning', point, scores: [row], probeWallMs: 10 }]
  const result = await replayOptimStreamCapture(report, events, { probeLimit: 1, encodeBudgetMs: 30, costBasis: 'probe-wall', solverKinds: ['lexicographic'] })
  assert.equal(result.recordedCount, 1)
  assert.equal(result.sourceBinding, 'exact')
})

test('OS benchmark replays the production first probe and keeps current-model results observational', async () => {
  const catalogue = [10, 11, 20, 30].map(quality => ({
    encoder: 'nvenc_h265', gpuId: 'fixture', preset: 'p7', quality,
    measuredBitDepth: quality === 30 ? 10 : 8, measuredEncoderControl: 'spatial-aq-on',
  }))
  const metricBasis = { model: 'vmaf_v1.0.16_3d0h', domain: 'sdr', vmafMaximum: 100, qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' }
  // Keep the distance geometry identical to the live regression for the first three points.
  const measurements = catalogue.map(point => ({ ...point, metricBasis, outputBytes: 50,
    sampledDurationSeconds: 1, encodingDurationMs: 10, probeWallMs: 12, vmafMean: 97, vmafP5: 96, cambiMean: 1, incompleteMeasurement: false }))
  const result = await replayOptimStreamBenchmark({ catalogue, measurements, qualityProfile: 'balanced',
    maximumOutputBytesPerSecond: 100, probeLimit: 1, encodeBudgetMs: 100, costBasis: 'probe-wall' })
  assert.equal(result.optimStream.trace[0].quality, 20)
  assert.equal(result.qualityAcceptanceEvaluated, false)
  assert.equal(result.optimStream.trace[0].feasible, undefined)
  assert.equal(result.optimStream.best.metricBasis.model, metricBasis.model)
})

const { policy } = fixtureResult

test('quality-first replay preserves half-step probes and does not assume a prior improves the result', () => {
  const result = fixtureResult
  assert.equal(result.evidenceKind, 'synthetic-fixture')
  assert.equal(result.runtimeMeasured, false)
  assert.equal(result.calibrationPriors, 1)
  assert.equal(result.baseline.decision, 'qualified-in-replay')
  assert.equal(result.calibrated.decision, 'qualified-in-replay')
  assert.deepEqual(result.baseline.sequence.map(point => point.quality), [18, 30, 24, 27, 25.5])
  assert.deepEqual(result.calibrated.sequence.map(point => point.quality), [24, 30, 27, 25.5, 24.5])
  assert.deepEqual(result.comparison, { candidateCountChange: 0, sameSelectedCandidate: false })
  assert.equal(result.baseline.selected.quality, 18)
  assert.equal(result.calibrated.selected.quality, 24)
  assert.ok(result.baseline.selected.vmafP5 > result.calibrated.selected.vmafP5)
})

const hardware = { encoder: 'nvenc_h265', gpuId: 'fixture-hardware' }
const measurement = (quality, other = {}) => ({
  ...hardware, preset: 'p6', quality, outputBytes: 22000, sampledDurationSeconds: 30,
  vmafMean: 98, vmafP5: 95, cambiMean: 2, incompleteMeasurement: false, playbackBlockers: [], ...other,
})
const input = measurements => ({
  ...policy, evidenceKind: 'synthetic-fixture', scopeKey: 'fixture-scope', measuredAt: '2026-12-03T00:00:00Z',
  targetCodec: 'hevc', qualityProfile: 'balanced', maximumOutputBytesPerSecond: 1000,
  capabilitySnapshot:{gpus:[{id:hardware.gpuId,vendor:'NVIDIA'}],
    deviceEncoders:{[hardware.gpuId]:[hardware.encoder]},declaredPresetDomains:{[hardware.encoder]:['p6']}},
  calibrationEvidence: [], measurements,
})

test('a missing requested observation stops the arm instead of implicitly dropping work', async () => {
  const result = await replayOptimizationEvidence(input([measurement(18)]))
  assert.equal(result.baseline.decision, 'missing-replay-evidence')
  assert.equal(result.baseline.missing.quality, 30)
  assert.equal(result.calibrated.decision, 'missing-replay-evidence')
  assert.equal(result.comparison, null)
})

test('canonical playback and positive savings gates still reject nonqualifying outputs', async () => {
  const values = Array.from({ length: 59 }, (_, index) => 1 + index / 2)
  const blocked = await replayOptimizationEvidence(input(values.map(quality =>
    measurement(quality, { playbackBlockers: ['fixture: incompatible playback'] }))))
  assert.equal(blocked.baseline.decision, 'incompatible')
  const tooLarge = await replayOptimizationEvidence(input(values.map(quality => measurement(quality, { outputBytes: 30001 }))))
  assert.equal(tooLarge.baseline.decision, 'no_positive_savings')
})

test('old or duplicate evidence is rejected rather than silently reused', async () => {
  await assert.rejects(() => replayOptimizationEvidence({ ...input([measurement(18)]), searchVersion: 0 }), /versions do not match/)
  await assert.rejects(() => replayOptimizationEvidence(input([measurement(18), measurement(18)])), /Duplicate measurement candidate identity/)
})

test('recorded replay preserves declared positive fractional CQ and rejects invalid lattice/domain evidence', async () => {
  const { capabilitySnapshot, ...evidence } = input([measurement(18, {vmafMean:92, vmafP5:89}), measurement(0.5)])
  const snapshot = { gpus: [{id:hardware.gpuId, vendor:'NVIDIA'}], deviceEncoders:{[hardware.gpuId]:[hardware.encoder]},
    declaredPresetDomains:{[hardware.encoder]:['p6']}, declaredCqDomains:{[hardware.encoder]:[0.5,51]} }
  const result = await replayOptimizationEvidence({...evidence, capabilitySnapshot:snapshot})
  assert.deepEqual(result.baseline.sequence.map(point => point.quality), [18,0.5])
  assert.equal(result.baseline.decision, 'missing-replay-evidence')
  assert.equal(result.baseline.missing.quality, 9)
  for (const quality of [0,0.25,52]) await assert.rejects(() => replayOptimizationEvidence({...evidence, capabilitySnapshot:snapshot,
    measurements:[measurement(quality)]}), /lattice|declared VBR CQ domain/)
  for (const bounds of [[51,0.5],[0.5,51.25],[0,51]]) await assert.rejects(() => replayOptimizationEvidence({...evidence,
    capabilitySnapshot:{...snapshot, declaredCqDomains:{[hardware.encoder]:bounds}}}), /declared VBR CQ domain|declaredCqDomains/)
  await assert.rejects(() => replayOptimizationEvidence({...evidence, hardwareDevices:[{encoder:'qsv_h265',gpuId:'intel'}],
    measurements:[measurement(18.5,{encoder:'qsv_h265',gpuId:'intel',preset:'slow'})]}), /lattice/)
})

const allEncoderDevices = [
  { encoder: 'x265', preset: 'slow', seed: 22, low: 18, high: 26, step: 0.5 },
  { encoder: 'nvenc_h265', gpuId: 'nvidia', preset: 'p6', seed: 18, low: 1, high: 30, step: 0.5 },
  { encoder: 'qsv_h265', gpuId: 'intel', preset: 'slow', seed: 14, low: 6, high: 26 },
  { encoder: 'hevc_amf', gpuId: 'amd', preset: 'balanced', seed: 24, low: 18, high: 30 },
]
const softwarePresets=await withPolicy(policy=>[...new Set(policy.buildCandidateLadder('hevc','automatic','x265').map(point=>point.preset))])
const snapshotInput = () => {
  const { capabilitySnapshot: _, ...evidence } = input([])
  return {
    ...evidence,
    capabilitySnapshot: {
      gpus: [
        { id: 'nvidia', vendor: 'NVIDIA' }, { id: 'intel', vendor: 'Intel' },
        { id: 'amd', vendor: 'AMD' }, { id: 'apple', vendor: 'Apple' }, { id: 'untested', vendor: 'NVIDIA' },
      ],
      deviceEncoders: {
        software: ['x265'], nvidia: ['nvenc_h265'], intel: ['qsv_h265'], amd: ['hevc_amf'], apple: ['vt_h265'],
        untested: ['nvenc_av1'],
      },
      declaredPresetDomains:Object.fromEntries(allEncoderDevices.filter(device=>device.gpuId).map(({encoder,preset})=>[encoder,[preset]])),
    },
    measurements: allEncoderDevices.flatMap(({ seed, low, high, step = 1, ...device }, index) =>
      (device.gpuId?[device.preset]:softwarePresets).flatMap(preset=>
        Array.from({ length: (high - low) / step + 1 }, (_, offset) => {
          const quality = low + offset * step
          const extra = (quality === seed ? 0 : 1000)+(preset===device.preset?0:500)
          return measurement(quality, { gpuId: undefined, ...device,preset,
            outputBytes: 23000 - index * 1500 + extra, encodingDurationMs: 500 + index * 800 + extra })
        }))),
  }
}

test('all eligible hardware and software seed before any refinement; no raw quality comparison', async () => {
  const result = await replayOptimizationEvidence(snapshotInput())
  assert.equal(result.mode, 'all-eligible-encoders-replay')
  assert.equal(result.runtimeMeasured, false)
  assert.deepEqual(result.eligibleDevices.map(row => row.encoder), allEncoderDevices.map(row => row.encoder))
  const expectedFamilies=new Set(snapshotInput().measurements.map(candidateFamilyKey))
  assert.equal(result.baseline.eligibleFamilies,expectedFamilies.size)
  assert.equal(result.baseline.sampledFamilies,expectedFamilies.size)
  assert.deepEqual(new Set(result.baseline.sequence.slice(0,expectedFamilies.size).map(candidateFamilyKey)),expectedFamilies)
  assert.equal(result.baseline.sequence.length,expectedFamilies.size*5)
  assert.equal(result.baseline.selected.encoder, 'hevc_amf')
  assert.deepEqual(result.baseline.measuredFrontier.map(row => row.encoder), allEncoderDevices.map(row => row.encoder).reverse())
})

test('missing timings leave the timed frontier unknown but do not invent a work estimate', async () => {
  const evidence = snapshotInput()
  delete evidence.measurements.find(row => row.encoder === 'x265' && row.quality === 22).encodingDurationMs
  const result = await replayOptimizationEvidence(evidence)
  assert.equal(result.baseline.decision, 'qualified-in-replay')
  assert.equal(result.baseline.evidenceEncodingMs, null)
  assert.equal(result.baseline.measuredFrontier, null)
})


const sameFamilyBenchmark = (observations, dense = false) => replaySingleFamilyBenchmark({
  observations, dense, preset: 'medium', qualityProfile: 'transparent', maximumOutputBytesPerSecond: 1000,
})
const cpuPoint = (quality, other = {}) => measurement(quality, {
  encoder: 'x265', gpuId: undefined, preset: 'medium', encodingDurationMs: 100 + quality, ...other,
})

const denseCpuFixture = point => Array.from({ length: 9 }, (_, offset) => point(18 + offset))

test('same-family binary and adaptive references use pinned observations and canonical gates', async () => {
  const result = await sameFamilyBenchmark(denseCpuFixture(quality => cpuPoint(quality, {
    outputBytes: quality === 22 ? 24000 : quality === 26 ? 22000 : 26000,
    encodingDurationMs: quality < 22 ? 145 : 100 + quality,
    playbackBlockers: quality === 18 ? ['fixture playback failure'] : [],
  })), true)
  assert.deepEqual(result.exhaustive.sequence, [18, 19, 20, 21, 22, 23, 24, 25, 26])
  assert.deepEqual(result.fixedBinary.sequence, [22, 24, 25, 26])
  assert.deepEqual(result.adaptive.sequence, [22, 26, 18, 20, 24])
  assert.deepEqual(result.comparison, { binaryMatchesDense: true, adaptiveMatchesDense: true })
  assert.equal(result.exhaustive.selected.quality, 26)
  assert.deepEqual(result.observedFrontier.map(point => point.quality), [26, 22])
  assert.equal(result.fixedBinary.observedEncodeMs, 497)
})

test('equal scores do not fill unmeasured gaps or establish a complete dense baseline', async () => {
  const result = await sameFamilyBenchmark([cpuPoint(22), cpuPoint(26)])
  assert.equal(result.fixedBinary.selected.quality, 22)
  assert.equal(result.exhaustive.decision, 'missing-catalogue-evidence')
  assert.equal(result.exhaustive.missing[0].quality, 18)
  assert.equal(result.comparison, null)
  assert.equal(result.observedFrontier.some(point => point.quality === 18), false)
  assert.equal(result.exploratoryBudgetComparison, null)
})

test('a production midpoint not in the pinned catalogue triggers explicit abstention', async () => {
  const result = await sameFamilyBenchmark([
    cpuPoint(18), cpuPoint(22), cpuPoint(26, { vmafMean: 93, vmafP5: 89 }),
  ])
  assert.equal(result.exhaustive.decision, 'qualified-in-sampled-evidence')
  assert.equal(result.adaptive.decision, 'missing-catalogue-evidence')
  assert.equal(result.adaptive.missing[0].quality, 24)
  assert.equal(result.comparison, null)
})


test('dense plateau fixture finds an ignored endpoint and a cheaper interior point within five probes', async () => {
  for (const wanted of [18, 20]) {
    const result = await sameFamilyBenchmark(denseCpuFixture(quality => cpuPoint(quality, {
      vmafMean: 98, vmafP5: 95, cambiMean: 2,
      outputBytes: quality === wanted ? 18000 : 22000,
      encodingDurationMs: quality === wanted ? 100 : 150,
    })), true)
    assert.deepEqual(result.fixedBinary.sequence, [22, 24, 25, 26])
    assert.deepEqual(result.adaptive.sequence, [22, 26, 18, 20, 24])
    assert.equal(result.adaptive.selected.quality, wanted)
    assert.equal(result.exhaustive.selected.quality, wanted)
    assert.deepEqual(result.observedFrontier.map(point => point.quality), [wanted])
    assert.deepEqual(result.comparison, { binaryMatchesDense: false, adaptiveMatchesDense: true })
    const { reduced, current } = result.exploratoryBudgetComparison
    assert.deepEqual(reduced.sequence, [22, 26, 18])
    assert.equal(reduced.matchesDense, wanted === 18)
    assert.deepEqual(reduced.unseenNonDominated, wanted === 18 ? [] : [20])
    assert.equal(current.matchesDense, true)
    assert.deepEqual(current.unseenNonDominated, [])
    assert.ok(reduced.observedEncodeMs < current.observedEncodeMs)
    assert.deepEqual(result.responseAdaptiveComparison.experimental.sequence, current.sequence)
  }
})

test('response-adaptive scout tests one improving neighborhood without calling the search complete', async () => {
  const result = await sameFamilyBenchmark(denseCpuFixture(quality => cpuPoint(quality, {
    vmafMean: 100 - (quality - 18) * 0.2, vmafP5: 98 - (quality - 18) * 0.2,
    outputBytes: quality === 25 ? 18000 : 28000 - (quality - 18) * 900,
    encodingDurationMs: quality === 25 ? 165 : 125,
  })), true)
  const { experimental, current } = result.responseAdaptiveComparison
  assert.deepEqual(experimental.sequence, [22, 26, 18, 25, 20])
  assert.deepEqual(current.sequence, [22, 26, 18, 20, 24])
  assert.equal(experimental.selected.quality, 18)
  assert.equal(experimental.matchesDense, true)
  assert.equal(current.matchesDense, true)
  assert.equal(experimental.horizonComplete, false)
  assert.equal(experimental.stop, 'candidate-budget-incomplete')
  assert.equal(experimental.observedEncodeMs - current.observedEncodeMs, 40)
})


function runStandalone(args, options = {}) {
  return runCli('optimization-replay.mjs', args, options)
}

function runResearch(args, options = {}) {
  return runCli('optimization-research.mjs', args, options)
}

function runCli(script, args, options) {
  return spawnSync(process.execPath, [path.resolve(import.meta.dirname, script), ...args], {
    cwd: path.resolve(import.meta.dirname, '..'), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 45_000, killSignal: 'SIGKILL', ...options,
  })
}

test('standalone CLI separates invalid input, successful replay, and incomplete replay', () => {
  const unknown = runStandalone(['--bogus'])
  assert.equal(unknown.status, 1)
  assert.equal(unknown.stdout, '')
  assert.match(unknown.stderr, /--help/)
  const malformed = runResearch(['--evidence', '-'], { input: '{bad' })
  assert.equal(malformed.status, 1)
  assert.equal(malformed.stdout, '')
  assert.ok(malformed.stderr.trim())
  const fixture = runResearch(['--fixture-input'])
  assert.equal(fixture.status, 0)
  const full = runResearch(['--evidence', '-'], { input: fixture.stdout })
  assert.equal(full.status, 0)
  assert.equal(full.stderr, '')
  assert.equal(JSON.parse(full.stdout).runtimeMeasured, false)
  const evidence = JSON.parse(fixture.stdout)
  evidence.measurements = evidence.measurements.slice(0, 1)
  const sparse = runResearch(['--evidence', '-'], { input: JSON.stringify(evidence) })
  assert.equal(sparse.status, 2)
  assert.equal(sparse.stderr, '')
  assert.equal(JSON.parse(sparse.stdout).baseline.decision, 'missing-replay-evidence')
})

test('joint payoff replay CLI reports matched checkpoint evidence without certification', () => {
  const input={checkpoints:[{baselinePoints:[{key:'base',mean:.9,p5:.88,savings:.2}],candidateKey:'probe',
    channels:[{mean:.95,sd:.001},{mean:.94,sd:.001},{mean:Math.log(.5),sd:.001}],
    utilityAxes:['quality','savings'],
    approximationExpectedGain:.01,observedOutcome:{mean:.95,p5:.94,savings:.5},
    observedAlternatives:[{mean:.95,p5:.94,savings:.5},{mean:.99,p5:.99,savings:.5}]}],options:{quadratureOrder:2}}
  const run=runResearch(['--replay-joint-payoff','-'],{input:JSON.stringify(input)})
  assert.equal(run.status,0)
  const result=JSON.parse(run.stdout)
  assert.equal(result.evidence,'matched-joint-payoff-replay')
  assert.equal(result.statisticalCoverage,false)
  assert.equal(result.optimalityCertified,false)
  assert.ok(result.summary.meanRawRegret>0)
})

test('joint payoff replay binds rendered traces to exact checkpoints and same-batch alternatives', () => {
  const shadow=(candidateKey,sd,identity,cost)=>({event:'joint-payoff-shadow',candidateKey,
    ...identity,approximationExpectedGain:.01,jointPayoff:{replayInputs:{
      baselinePoints:[{key:'base',mean:.9,p5:.88,savings:.2}],candidateKey,
      channels:[{mean:.95,sd},{mean:.94,sd},{mean:Math.log(.5),sd}],utilityAxes:['quality','savings'],...cost,
    }}})
  const observed=(candidateKey,identity,mean,p5)=>({event:'joint-payoff-observed',candidateKey,
    ...identity,observedOutcome:{mean,p5,logRate:Math.log(.5)}})
  const checkpoint=checkpointId=>({scope:'scope',checkpointId})
  const batchCheckpoint=(checkpointId,batchId)=>({...checkpoint(checkpointId),batchId})
  const batch=(batchId,completedKeys)=>({event:'concurrent-batch',scope:'scope',batchId,keys:['a','b'],completedKeys})
  const events=[
    shadow('probe',.001,{}, {costSeconds:2}),observed('probe',{},.95,.94),
    shadow('probe',0,checkpoint(1),{}),observed('probe',checkpoint(1),.7,.7),
    shadow('probe',0,checkpoint(2),{}),shadow('probe',0,checkpoint(3),{}),observed('probe',checkpoint(3),.99,.99),
    shadow('a',.001,{}, {costSeconds:2}),observed('a',{},.95,.94),observed('b',{},.99,.99),
    {event:'concurrent-batch',keys:['a','b']},
    shadow('a',0,batchCheckpoint(1,1),{}),observed('a',batchCheckpoint(1,1),.9,.9),
    observed('b',batchCheckpoint(2,1),.99,.99),batch(1,['a','b']),
    shadow('a',0,batchCheckpoint(3,2),{}),observed('a',batchCheckpoint(3,2),.9,.9),batch(2,['a']),
  ]
  const run=runResearch(['--replay-joint-payoff','-'],{input:JSON.stringify({events,options:{quadratureOrder:2}})})
  assert.equal(run.status,0,run.stderr)
  const result=JSON.parse(run.stdout)
  assert.equal(result.evidence,'matched-joint-payoff-replay')
  const rows=result.checkpoints
  assert.equal(rows.length,7)
  assert.ok(Number.isFinite(rows[0].realizedRawGain))
  assert.equal(rows[1].checkpointId,1)
  assert.equal(rows[2].checkpointId,2)
  assert.equal(rows[2].observedOutcomeStatus,'missing')
  assert.ok(rows[1].realizedRawGain<rows[3].realizedRawGain)
  assert.ok(Number.isFinite(rows[4].oracleRawGain))
  assert.ok(Number.isFinite(rows[4].rawRegret))
  assert.ok(rows[4].rawRegret>0)
  assert.ok(rows[5].rawRegret>0)
  assert.equal(rows[6].rawRegret,undefined)
})

test('public CLI exposes only protocol operations, not research switches', () => {
  const help = runStandalone(['--help'])
  assert.equal(help.status, 0, help.stderr)
  assert.deepEqual([...new Set(help.stdout.match(/--[a-z-]+/g))].sort(), ['--help', '--request', '--supervised', '--version'])
  for (const args of [['--fixture'], ['--capabilities'], ['--measure-file', 'example.mkv'], ['--verify-affinity']]) {
    const result = runStandalone(args)
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.match(result.stderr, /--help/)
  }
})

test('actual output savings reject empty, equal-size and larger completed containers', () => {
  assert.equal(hasPositiveCompletedSavings(10_000n, 9_999n), true)
  assert.equal(hasPositiveCompletedSavings(10_000n, 10_000n), false)
  assert.equal(hasPositiveCompletedSavings(10_000n, 10_001n), false)
  assert.equal(hasPositiveCompletedSavings(10_000n, 0n), false)
})

test('selected execution cannot reuse the original as its output', async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'optimstream-preserve-original-'))
  try {
    const sourcePath = path.join(directory, 'original.mkv')
    const original = Buffer.from('original source sentinel')
    writeFileSync(sourcePath, original)
    const sourceKey = (await resolveOptimStreamSourceIdentity(sourcePath)).key
    const h = 'a'.repeat(64)
    await withPolicy(policy => {
      // A schema-valid staged request must refuse an existing output before
      // media inspection or qualification receipt lookup; the hashes here are
      // intentionally not approval evidence.
      const selection = {version:1, sourceKey, measurementScope:h, auditScope:h,
        measurementVersion:policy.MEASUREMENT_VERSION, searchVersion:policy.OPTIMIZATION_SEARCH_VERSION,
        capabilityFingerprint:h, measurementFingerprint:h, commandFingerprint:h,
        candidateKey:'candidate', tuningResponseFingerprint:h, auditResponseFingerprint:h,
        qualityProfile:'balanced', grainPolicy:'preserve', outputContainer:'mkv', targetCodec:'hevc', encoderPolicy:'automatic',
        samplePositions:[.1], sampleDurationSeconds:1,
        auditPlan:{independent:true,positions:[.5],windows:[{startSeconds:4,durationSeconds:1}],overlaps:[]},
        qualification:'audited-staging-recommendation', qualificationScope:h, qualificationObservationFingerprint:h}
      const request = productionRequest.parse({protocolVersion:2, operation:'encode-selection', sourcePath,
        outputPath:sourcePath, expectedSourceKey:sourceKey, selection})
      const result = runStandalone(['--request', '-'], {input:JSON.stringify(request)})
      assert.equal(result.status, 1, result.stderr)
      assert.match(requestErrorEnvelope.parse(JSON.parse(result.stdout)).error.message, /refusing to overwrite/)
      assert.deepEqual(readFileSync(sourcePath), original)
    })
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('installed executable entry point works through a symlink', { skip: process.platform === 'win32' }, () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'optimstream-bin-'))
  try {
    const executable = path.join(directory, 'optimstream')
    symlinkSync(path.resolve(import.meta.dirname, 'optimization-replay.mjs'), executable)
    const result = spawnSync(process.execPath, [executable, '--version'], { encoding: 'utf8', timeout: 45_000 })
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(JSON.parse(result.stdout), { name: 'OptimStream', version: packageManifest.version, protocolVersion: 2 })
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('versioned OptimStream requests reject incompatible contracts before running media work', () => {
  const version = runStandalone(['--version'])
  assert.equal(version.status, 0)
  assert.deepEqual(JSON.parse(version.stdout), { name: 'OptimStream', version: packageManifest.version, protocolVersion: 2 })
  const request = { protocolVersion: 2, sourcePath: path.resolve('missing.mkv') }
  const directlyValidated = [
    { ...request, targetCodec: 'h264' },
    { ...request, qualityProfile: 'unknown' },
    { ...request, encoderPolicy: 'unknown' },
    { ...request, encoderPolicy: 'software', gpuId: 'gpu-0' },
    { ...request, outputPath: path.resolve('output.mkv'), videoRateCeiling: 100 },
  ]
  for (const bad of directlyValidated)
    assert.equal(productionRequest.safeParse(bad).success, false, JSON.stringify(bad))
  const invalid = runStandalone(['--request', '-'], { input: JSON.stringify(directlyValidated[0]) })
  assert.equal(invalid.status, 1, invalid.stderr)
  assert.equal(requestErrorEnvelope.parse(JSON.parse(invalid.stdout)).error.kind, 'invalid-request')
  const malformed = runStandalone(['--request', '-'], { input: '{bad' })
  assert.equal(malformed.status, 1, malformed.stderr)
  assert.equal(requestErrorEnvelope.parse(JSON.parse(malformed.stdout)).error.kind, 'invalid-request')
})

test('control contrast reports each blocked comparison without exposing decision internals', () => {
  const decision = { acquisitionScope: { stage: 'control-contrast' }, point: { path: 'private-coordinate' },
    recommendationPhase: { phase: 'recommendation-search', evidence: 'private-evidence' } }
  const probe = { costSeconds: 4, gainPerSecond: .2, path: 'private-probe' }
  const readiness = (d, matches, p) => controlContrastAuditProgress(d, matches, p).blockers
  assert.deepEqual(readiness(decision, true, probe), [])
  assert.deepEqual(readiness(decision, true, { ...probe, gainPerSecond: 0 }), [])
  assert.deepEqual(readiness(decision, false, probe), ['projection-not-matched'])
  assert.deepEqual(readiness(decision, true, { ...probe, gainPerSecond: undefined }), ['missing-nonnegative-probe-value'])
  assert.deepEqual(readiness(decision, true, { ...probe, costSeconds: 0 }), ['missing-positive-probe-cost'])
  assert.deepEqual(readiness({ ...decision, point: undefined }, true, probe), ['missing-probe'])
  for (const stage of ['hardware-seed', 'hardware-preset', 'software-reserve', 'unrestricted'])
    assert.deepEqual(readiness({ ...decision, acquisitionScope: { stage } }, true, probe), ['not-control-contrast'])
  assert.deepEqual(controlContrastAuditProgress({ ...decision, recommendationPhase: { phase: 'quality-discovery' } }, false, undefined), {
    recommendationPhase: 'quality-discovery',
    blockers: ['incomparable-recommendation-phase', 'projection-not-matched', 'missing-positive-probe-cost', 'missing-nonnegative-probe-value'],
  })
  assert.doesNotMatch(JSON.stringify(controlContrastAuditProgress(decision, false, probe)), /private/)
})

test('control staging admits a priced quality probe only on the same frozen feasible frontier', () => {
  const points = [{ mean: .9, p5: .8, savings: .1 }, { mean: .8, p5: .9, savings: .1 }]
  const basis = 'symmetric-filtered'
  const frontierKey = JSON.stringify([{ x: .8, y: .9 }, { x: .9, y: .8 }])
  const decision = { reason: 'objective-improvement', point: {}, acquisitionScope: { stage: 'control-contrast' },
    recommendationPhase: { phase: 'quality-discovery' },
    prediction: { qualityDiscoveryAcquisition: { qualityBasis: basis, frontierKey, costSeconds: 2,
      qualityGainPerSecond: [.01, .02, .03], baselineQualityAnchor: [1, .9, .8] } } }
  const probe = comparableQualityDiscoveryProbe(decision, points, basis)
  assert.deepEqual(probe, { kind: 'probe', costSeconds: 2, qualityGainPerSecond: [.01, .02, .03],
    baselineQualityAnchor: [1, .9, .8], qualityProjection: { frontierKey, baselineQualityAnchor: [1, .9, .8] } })
  assert.deepEqual(controlContrastAuditProgress(decision, false, probe, true).blockers, [])
  assert.notEqual(controlContrastAuditProgress(decision, false, probe).blockers.length, 0)
  assert.equal(comparableQualityDiscoveryProbe(decision, [{ mean: .9, p5: .8, savings: .1 }], basis), undefined)
  assert.equal(comparableQualityDiscoveryProbe(decision, points, 'primary-reference'), undefined)
  assert.equal(comparableQualityDiscoveryProbe({ ...decision, reason: 'objective-warm-start' }, points, basis), undefined)
  assert.equal(comparableQualityDiscoveryProbe({ ...decision, prediction: { recommendationAcquisition: { gainPerSecond: .01 } } }, points, basis), undefined)
})

test('default acquisition diagnostics distinguish settings with the same visible encoder and quality', () => {
  const first = acquisitionCoordinateToken('nvenc_av1|p5|25|lookahead32|aq-on')
  const second = acquisitionCoordinateToken('nvenc_av1|p5|25|lookahead32|aq-off')
  assert.match(first, /^[0-9a-f]{12}$/)
  assert.equal(first, acquisitionCoordinateToken('nvenc_av1|p5|25|lookahead32|aq-on'))
  assert.notEqual(first, second)
})

test('audit acquisition progress reports only compact pricing and selection evidence', () => {
  const qualificationDomain = { pending: 8, priced: 3, unresolved: [{ key: 'private-candidate' }] }
  const probe = { kind: 'probe', row: { path: 'private-source' }, costSeconds: 6, gainPerSecond: .1 }
  const choice = { kind: 'probe-measured-pair', actionKind: 'probe-qualify', costSeconds: 8, gainPerSecond: .2, candidate: 'private' }
  const evidence = auditAcquisitionProgress({ qualificationDomain, eligible: 4, unpricedReasons: { 'missing-baseline-timing': 1 }, opportunityRate: .15, probe, choice,
    qualification:[{costSeconds:2,gainPerSecond:.03,row:{path:'private-source'}},
      {costSeconds:4,gainPerSecond:.07},{costSeconds:0,gainPerSecond:undefined}] })
  assert.deepEqual(evidence, { auditEligible: 4, auditPending: 8, auditPriced: 3, auditUnpriced: 5,
    unpricedEligibleAuditsByReason: { 'missing-baseline-timing': 1 }, opportunityRate: .15, probe: { costSeconds: 6, gainPerSecond: .1 },
    bestPricedAudit: { costSeconds: 4, gainPerSecond: .07 },
    selected: { kind: 'probe-measured-pair', actionKind: 'probe-qualify', costSeconds: 8, gainPerSecond: .2 } })
  const stop = auditAcquisitionProgress({ qualificationDomain, eligible: 0, economicStop: true })
  assert.equal(stop.opportunityRate, null)
  assert.deepEqual(stop.selected, { kind: 'economic-stop', costSeconds: null, gainPerSecond: null })
})

test('audit timing index preserves receipt-derived lane medians and compatible reserve prices', async () => {
  const { createAuditTimingPricingIndex } = await import('./optimization-measure-synthetic.mjs')
  const candidate = (gpuId, encoder, measuredBitDepth, sampledDurationSeconds) =>
    ({ gpuId, encoder, measuredBitDepth, sampledDurationSeconds })
  const target = candidate('gpu-a', 'nvenc_av1', 10, 10)
  const timings = [
    { candidate: target, elapsedMs: 1000 },
    { candidate: candidate('gpu-a', 'nvenc_av1', 10, 10), elapsedMs: 3000 },
    { candidate: candidate('gpu-a', 'nvenc_av1', 10, 10), elapsedMs: 2000 },
    { candidate: candidate('gpu-a', 'nvenc_av1', 10, 60), elapsedMs: 2000 },
    { candidate: candidate('gpu-a', 'nvenc_av1', 10, 40), elapsedMs: 9000 },
    { candidate: candidate('gpu-a', 'hevc_qsv', 10, 60), elapsedMs: 2000 },
    { candidate: candidate('gpu-a', 'nvenc_av1', 8, 40), elapsedMs: 9000 },
    { candidate: candidate('gpu-b', 'nvenc_av1', 10, 60), elapsedMs: 9000 },
    { candidate: candidate('gpu-a', 'nvenc_av1', 10, NaN), elapsedMs: 50000 },
  ]
  const index = createAuditTimingPricingIndex(timings)
  const legacyRates = timings.filter(row => candidateDeviceKey(row.candidate) === candidateDeviceKey(target))
    .map(row => row.elapsedMs / 1000 / row.candidate.sampledDurationSeconds)
    .filter(rate => Number.isFinite(rate) && rate > 0).sort((a, b) => a - b)
  assert.equal(index.medianRate(target), legacyRates[Math.floor(legacyRates.length / 2)])
  for (const durationSeconds of [1, 10, 11, 30, 40, 41, 50, 60, 61, 70]) {
    const legacyCompatible = timings.filter(row => candidateDeviceKey(row.candidate) === candidateDeviceKey(target) &&
      row.candidate.encoder === target.encoder && row.candidate.measuredBitDepth === target.measuredBitDepth &&
      row.candidate.sampledDurationSeconds >= durationSeconds)
    const expected = legacyCompatible.length ? Math.max(...legacyCompatible.map(row => row.elapsedMs)) : undefined
    assert.equal(index.maximumCompatibleElapsedMs(target, durationSeconds), expected)
  }
  assert.equal(index.medianRate(candidate('missing', 'nvenc_av1', 10, 10)), undefined)
  const refreshed = createAuditTimingPricingIndex([...timings,
    { candidate: candidate('gpu-a', 'nvenc_av1', 10, 10), elapsedMs: 500 }])
  assert.notEqual(refreshed.medianRate(target), index.medianRate(target))
})

test('completed selector preserves an affordable nomination before any finalist seal',async()=>{
  const {selectRecommendationAction}=await import('../src/main/services/OptimStreamRecommendationSet.mjs')
  const qualificationDomain={pending:1,priced:0}
  const probe={kind:'probe',costSeconds:10}
  const unknownRefinement={kind:'refine',costSeconds:4}
  const selectedProbe=selectRecommendationAction({probe,refinements:[unknownRefinement]})
  const disposition=recommendationDispatchDisposition(selectedProbe,probe)
  assert.equal(disposition,'probe')
  assert.equal(auditAcquisitionProgress({qualificationDomain,eligible:0,probe,choice:selectedProbe}).selected.kind,disposition)
  const initial=selectRecommendationAction({probe})
  assert.equal(recommendationDispatchDisposition(initial,probe),'probe')
  const positive={...probe,gainPerSecond:.2}
  const selected=selectRecommendationAction({probe:positive})
  assert.equal(recommendationDispatchDisposition(selected,positive),'probe')
  assert.equal(recommendationDispatchDisposition(undefined,undefined),'none')
  assert.equal(recommendationDispatchDisposition({kind:'refine'},positive,false,false),'unresolved-action-selection')
  assert.equal(recommendationDispatchDisposition({kind:'measured-pair'},positive,false,false),'unresolved-action-selection')
  assert.equal(recommendationDispatchDisposition(undefined,positive,undefined,false),'unresolved-action-selection')
  assert.equal(recommendationDispatchDisposition(undefined,positive,undefined,true),'defer-to-finalists')
  assert.equal(recommendationDispatchDisposition({kind:'refine'},positive,false,true),'defer-to-finalists')
  assert.equal(auditAcquisitionProgress({qualificationDomain,eligible:0,probe:positive,finalistAvailable:false}).selected.kind,'unresolved-action-selection')
  assert.equal(recommendationDispatchDisposition(selected,positive,false),'probe')
})

test('search diagnostics expose acquisition time and coverage without serializing raw decision evidence', () => {
  const evidence = searchDecisionProgress({ reason: 'objective-improvement', optimizerWallMs: 21,
    point: { path: 'private-source' }, resolution: { unresolvedAttempted: ['private-coordinate'] },
    selectionTiming: { preparationMs: 3, objectiveMs: 16 }, recommendationPhase: { phase: 'recommendation-search', coverage: 'model-uncovered' },
    acquisitionScope: { stage: 'control-contrast', eligible: 8, pending: 27 }, expectedProbeMs: 1500,
  }, { catalogue: 30, attempted: 3, measured: 2 })
  assert.deepEqual(evidence, { reason: 'objective-improvement', recommendationPhase: 'recommendation-search', coverage: 'model-uncovered',
    catalogue: 30, attempted: 3, measured: 2, unresolvedAttempted: 1, acquisitionScope: 'control-contrast',
    eligibleCoordinates: 8, pendingCoordinates: 27, proposalCostSeconds: 1.5, preparationMs: 3, objectiveMs: 16, selectorMs: 21 })
  assert.doesNotMatch(JSON.stringify(evidence), /private/)
})

test('continuation diagnostics separate missing valuations, blocked domains and estimated economic stopping', () => {
  const base = { domains: [
    { complete: false, pending: 8, priced: 3, minimumCostSeconds: 4, omitted: ['private-coordinate'] },
    { complete: true, pending: 0, priced: 0 }, { complete: true, pending: 2, priced: 2, minimumCostSeconds: 20 },
  ], axes: ['mean', 'p5', 'savings', 'encode-effort'], projectionMatches: true, effortReference: 4,
  remainingUtility: .02, valuation: { evidence: 'observed-title-prefixes', historicalTitles: 3, incompleteTitles: 1, currentTitle: true, samples: 8 } }
  const pending = continuationEconomicsProgress({ ...base, economics: { complete: false, reason: 'unpriced-action-domain' } })
  assert.equal(pending.reason, 'unpriced-action-domain')
  assert.equal(pending.comparisonComplete, false)
  assert.equal(pending.estimatedStopSupported, false)
  assert.equal(pending.opportunity.ratePerSecond, null)
  assert.equal(pending.opportunity.historicalTitles, 3)
  assert.deepEqual(pending.domains[0], { kind: 'probe', complete: false, pending: 8, priced: 3, unpriced: 5, minimumCostSeconds: 4 })
  assert.equal(pending.domains[3].pending, null)
  assert.doesNotMatch(JSON.stringify(pending), /private/)
  const restricted = continuationEconomicsProgress({ ...base, controlContrast: true })
  assert.equal(restricted.reason, 'restricted-control-contrast')
  assert.deepEqual(restricted.stoppingBlockers, ['restricted-control-contrast', 'unknown-opportunity-rate',
    'incomplete-probe-coverage', 'incomplete-concurrent-coverage', 'incomplete-model-refinement-coverage'])
  const estimated = continuationEconomicsProgress({ ...base, opportunityRate: .01,
    economics: { complete: true, adequate: true, reason: 'estimated-global-economic-bound', minimumCost: .03, utilityBasis: 'model-estimated-utility' } })
  assert.equal(estimated.estimatedStopSupported, true)
  assert.equal(estimated.opportunity.ratePerSecond, .01)
  assert.equal(estimated.optimisticRemainingUtility, .02)
  assert.equal(estimated.minimumContinuationCostUtility, .03)
  assert.equal(estimated.utilityUnits, 'normalized-recommendation-set-utility')
})

test('continuation diagnostics distinguish reserved audits from missing evidence without disclosing coordinates', () => {
  const result = continuationEconomicsProgress({ domains: [undefined, undefined, {
    complete: false, pending: 4, priced: 0, unresolved: [
      { key: 'private-first', reason: 'reserved-for-independent-validation' },
      { key: 'private-second', reason: 'reserved-for-independent-validation' },
      { key: 'private-third', reason: 'missing-compatible-audit-price' },
      { key: 'private-fourth', reason: 'private-unrecognized-reason' },
    ],
  }] })
  assert.deepEqual(result.domains[2].unpricedReasons, {
    'reserved-for-independent-validation': 2, 'missing-compatible-audit-price': 1, other: 1,
  })
  assert.doesNotMatch(JSON.stringify(result), /private/)
})

test('output delivery preflight exercises a tiny hardlink and leaves no files, including on permission denial', async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'optimstream-output-delivery-'))
  try {
    const untouched = path.join(directory, 'existing.mkv')
    writeFileSync(untouched, 'keep')
    try { await preflightOptimStreamOutputDelivery(directory) }
    catch (error) {
      assert.match(error.message, /atomic hardlink unavailable \(\w+\); no encode was started/)
      assert.equal(error.cause?.syscall, 'link')
    }
    assert.deepEqual(readdirSync(directory), ['existing.mkv'])
    assert.equal(readFileSync(untouched, 'utf8'), 'keep')
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('standalone discovery preserves live phase and terminal failure diagnostics on stderr', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'optimstream-progress-'))
  try {
    const sourcePath = path.join(directory, 'missing-private-source.mkv')
    const result = runStandalone(['--request', '-'], { input: JSON.stringify({ protocolVersion: 2, sourcePath }) })
    assert.equal(result.status, 1, result.stderr)
    const receipt = requestErrorEnvelope.parse(JSON.parse(result.stdout))
    assert.equal(receipt.error.kind, 'request-failed')
    const events = result.stderr.split('\n').filter(line => line.startsWith('{"event":"optimization-progress"')).map(JSON.parse)
    assert.equal(events[0]?.phase, 'request-start')
    assert.ok(events.slice(1, -1).some(row => row.phase === 'source-probe'))
    assert.equal(events.at(-1)?.phase, 'request-end')
    assert.equal(events.at(-1)?.exitCode, 1)
    assert.equal(events.at(-1)?.lastPhase, 'source-probe')
    assert.ok(events.every(row => !row.phase.startsWith('encode')))
    assert.equal(events.at(-1)?.errorKind, receipt.error.kind)
    assert.ok(events[0].pid > 0)
    assert.ok(events.every(row => row.operation === 'discover' && row.pid === events[0].pid))
    assert.ok(events.every(row => Number.isFinite(Date.parse(row.timestamp)) && row.elapsedMs >= 0))
    assert.ok(events.slice(1).every((row, index) => row.elapsedMs >= events[index].elapsedMs))
    assert.doesNotMatch(JSON.stringify(events), /missing-private-source/)
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('supervised request cancels when its caller closes stdin', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'optimstream-supervised-'))
  try {
    const sourcePath = path.join(directory, 'source.mkv')
    const requestPath = path.join(directory, 'request.json')
    // Cancellation must precede source probing, even when the input is a regular file.
    const bytes = Buffer.from('supervision test')
    writeFileSync(sourcePath, bytes)
    writeFileSync(requestPath, JSON.stringify({ protocolVersion: 2, sourcePath }))
    const result = runStandalone(['--request', requestPath, '--supervised'], { input: '' })
    assert.equal(result.status, 1, result.stderr)
    assert.equal(requestErrorEnvelope.parse(JSON.parse(result.stdout)).error.kind, 'cancelled')
    assert.match(JSON.parse(result.stdout).error.message, /OptimStream caller disconnected/)
    const events = result.stderr.split('\n').filter(line => line.startsWith('{"event":"optimization-progress"')).map(JSON.parse)
    assert.equal(events[0]?.phase, 'request-start')
    assert.equal(events.at(-1)?.phase, 'request-end')
    assert.equal(events.at(-1)?.errorKind, 'cancelled')
    assert.ok(events.every(row => Number.isFinite(Date.parse(row.timestamp)) && row.elapsedMs >= 0))
    assert.doesNotMatch(result.stderr, /source\.mkv/)
    assert.deepEqual(readFileSync(sourcePath), bytes)
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('retained review requests require source identity and prohibit publication', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'optimstream-review-contract-'))
  try {
    const sourcePath = path.join(directory, 'source.mkv')
    const request = { protocolVersion: 2, sourcePath, reviewDirectory: directory, targetCodec: 'av1',
      expectedSourceKey: '0'.repeat(64) }
    const invalidRequests = [
      { ...request, expectedSourceKey: undefined },
      { ...request, videoRateCeiling: 1000 },
      { ...request, outputPath: path.join(directory, 'output.mkv') },
    ]
    for (const bad of invalidRequests)
      assert.equal(productionRequest.safeParse(bad).success, false, JSON.stringify(bad))
    const invalid = runStandalone(['--request', '-'], { input: JSON.stringify(invalidRequests[0]) })
    assert.equal(invalid.status, 1, invalid.stderr)
    assert.equal(requestErrorEnvelope.parse(JSON.parse(invalid.stdout)).error.kind, 'invalid-request')
    // A valid-shaped request still has to match its local source identity before it
    // creates any retained artifacts or starts media probing.
    writeFileSync(sourcePath, 'source bytes')
    const stale = runStandalone(['--request', '-'], { input: JSON.stringify(request) })
    assert.equal(stale.status, 1, stale.stderr)
    assert.match(JSON.parse(stale.stdout).error.message, /Source filesystem identity mismatch/)
    const receipt = requestErrorEnvelope.parse(JSON.parse(stale.stdout))
    assert.equal(receipt.operation, 'review')
    assert.equal(receipt.error.kind, 'request-failed')
    assert.deepEqual(readdirSync(directory), ['source.mkv'])
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('verification requests fail closed on missing, overlapping or stale finalist evidence', () => {
  const file = name => path.resolve(name)
  const request = {
    protocolVersion: 2, operation: 'verify-output', measurementVersion: 1,
    sourcePath: file('source.mkv'), outputPath: file('staged.mkv'), outputDirectory: file('scratch'),
    durationMs: 100000, qualityProfile: 'balanced', ffmpegPath: file('ffmpeg'), ffprobePath: file('ffprobe'),
    approvedFinalist: { plan: { independent: true, positions: [.25], windows: [{ startSeconds: 24.5, durationSeconds: 1 }], overlaps: [] },
      measurement: { vmafMean: 99, vmafP5: 98, cambiMean: 1, metricBasis: { model: 'vmaf_v1.0.16_3d0h' } } },
  }
  const invalidRequests = [
    { ...request, approvedFinalist: undefined },
    { ...request, approvedFinalist: { ...request.approvedFinalist, plan: { ...request.approvedFinalist.plan, independent: false } } },
    { ...request, approvedFinalist: { ...request.approvedFinalist, plan: { ...request.approvedFinalist.plan, overlaps: [{ windowIndex: 0, with: 'tuning' }] } } },
  ]
  for (const bad of invalidRequests)
    assert.equal(productionRequest.safeParse(bad).success, false, JSON.stringify(bad))
  const invalid = runStandalone(['--request', '-'], { input: JSON.stringify(invalidRequests[0]) })
  assert.equal(invalid.status, 1, invalid.stderr)
  assert.equal(requestErrorEnvelope.parse(JSON.parse(invalid.stdout)).error.kind, 'invalid-request')
  const stale = runStandalone(['--request', '-'], { input: JSON.stringify(request) })
  assert.equal(stale.status, 1, stale.stderr)
  assert.equal(JSON.parse(stale.stdout).error.kind, 'verification-failed')
  assert.match(JSON.parse(stale.stdout).error.message, /measurement version/)
})

test('research help does not require a switch to explore encoder controls', () => {
  const result = runResearch(['--help'])
  assert.equal(result.status, 0, result.stderr)
  assert.doesNotMatch(result.stdout, /--(?:explore-controls|software|codec|solver|anchored-search)\b/)
  assert.match(result.stdout, /--noise-diagnostics/)
  assert.match(result.stdout, /--assess-grain/)
  assert.match(result.stdout, /--assess-output/)
})

test('experiment manifests reject unknown components, unbounded search and output publication', () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'optimstream-experiment-'))
  const input = path.join(temp, 'input.mkv'), manifest = path.join(temp, 'experiment.json')
  try {
    writeFileSync(manifest, JSON.stringify({ sampling: 'equal-gap', unexpected: true }))
    const malformed = runResearch(['--measure-file', input, '--experiment', manifest, '--timeout-seconds', '10'])
    assert.equal(malformed.status, 1)
    assert.match(malformed.stderr, /unexpected/)
    writeFileSync(manifest, JSON.stringify({ sampling: 'equal-gap' }))
    const unbounded = runResearch(['--measure-file', input, '--experiment', manifest])
    assert.equal(unbounded.status, 1)
    assert.match(unbounded.stderr, /requires bounded measurement-only search/)
    const publish = runResearch(['--measure-file', input, '--experiment', manifest, '--timeout-seconds', '10',
      '--encode-to', path.join(temp, 'output.mkv')])
    assert.equal(publish.status, 1)
    assert.match(publish.stderr, /qualified encode-selection request/)
    assert.equal(existsSync(path.join(temp, 'output.mkv')), false)
    writeFileSync(manifest, JSON.stringify({ sampling: 'native', solverKind: 'lexicographic' }))
    const conflict = runResearch(['--measure-file', input, '--experiment', manifest, '--timeout-seconds', '10'])
    assert.equal(conflict.status, 1)
    assert.match(conflict.stderr, /solverKind/)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('standalone rejects an unexpected filesystem identity before media probing', () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'totality-source-guard-'))
  const input = path.join(temp, 'input.mkv')
  try {
    writeFileSync(input, 'abc124')
    const expected = '0'.repeat(64)
    const result = runResearch(['--measure-file', input, '--expected-source-key', expected, '--trace-search'])
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.match(result.stderr, /Source filesystem identity mismatch/)
    assert.doesNotMatch(result.stderr, /"event":"search-start"/)
    assert.equal(readFileSync(input, 'utf8'), 'abc124')
    const malformed = runResearch(['--measure-file', input, '--expected-source-key', 'invalid'])
    assert.equal(malformed.status, 1)
    assert.match(malformed.stderr, /requires a filesystem identity key/)
    const prohibited = runResearch(['--measure-file', input, '--expected-source-sha256', expected])
    assert.equal(prohibited.status, 1)
    assert.match(prohibited.stderr, /Unknown|Unsupported|invalid/i)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('standalone adaptive search rejects caller-supplied encoding coordinates before media access', () => {
  for (const flags of [[], ['--encode-to', 'unused.mkv']]) {
    const result = runResearch(['--measure-file', 'nonexistent.mkv', '--first-probe', 'coordinate.json', ...flags])
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /Unknown or repeated measurement option/)
  }
})

test('standalone --encode-to does not overwrite an existing path even before probing', () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'totality-output-guard-'))
  const input = path.join(temp, 'input.mkv'), output = path.join(temp, 'existing.mkv')
  try {
    writeFileSync(input, 'only testing path admission')
    writeFileSync(output, 'keep this output intact')
    const result = runResearch(['--measure-file', input, '--encode-to', output])
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.match(result.stderr, /qualified encode-selection request/)
    assert.equal(readFileSync(output, 'utf8'), 'keep this output intact')
    assert.deepEqual(readdirSync(temp).sort(), ['existing.mkv', 'input.mkv'])
  } finally {
    rmSync(input, { force: true })
    rmSync(output, { force: true })
    rmdirSync(temp)
  }
})


test('standalone missing FFmpeg reports a dependency error and cleans up', () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'totality-cli-test-'))
  try {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(path|temp|tmp|tmpdir)$/i.test(key)))
    const result = runResearch(['--measure-synthetic'], { env: { ...env, PATH: '', TEMP: temp, TMP: temp, TMPDIR: temp } })
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.match(result.stderr, /spawn ffmpeg ENOENT/i)
    assert.deepEqual(readdirSync(temp), [])
  } finally {
    rmdirSync(temp)
  }
})

test('real stand-alone FFmpeg switches fixture and removes generated artifacts', {
  skip: process.env.TOTALITY_FFMPEG_SMOKE !== '1' && 'set TOTALITY_FFMPEG_SMOKE=1 for the CPU-only real FFmpeg smoke',
}, () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'totality-cli-test-'))
  try {
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(temp|tmp|tmpdir)$/i.test(key))), TEMP: temp, TMP: temp, TMPDIR: temp }
    const simple = runResearch(['--measure-synthetic'], { env })
    const mixed = runResearch(['--measure-mixed'], { env })
    assert.equal(simple.status, 0, simple.stderr)
    assert.equal(mixed.status, 0, mixed.stderr)
    const simpleResult = JSON.parse(simple.stdout)
    const mixedResult = JSON.parse(mixed.stdout)
    assert.equal(simpleResult.syntheticCase, 'simple')
    assert.equal(mixedResult.syntheticCase, 'mixed')
    assert.deepEqual(simpleResult.online.sequence, simpleResult.adaptive.sequence)
    assert.equal(simpleResult.online.sameSelectedCandidate, true)
    assert.equal(simpleResult.online.matchesDenseSampleMetrics, true)
    assert.equal(simpleResult.online.matchesReplayTrace, true)
    assert.equal(simpleResult.online.windows.length, 10)
    assert.deepEqual(simpleResult.pinnedQualities, [18, 19, 20, 21, 22, 23, 24, 25, 26])
    assert.deepEqual(mixedResult.pinnedQualities, [18, 19, 20, 21, 22, 23, 24, 25, 26])
    for (const result of [simpleResult, mixedResult]) {
      assert.equal(result.hardwareMeasured, false)
      assert.equal(result.runtimeMeasured, true)
      assert.match(result.measurementFingerprint, /^[a-f0-9]{64}$/)
      assert.match(result.samplePlan.sourceSha256, /^[a-f0-9]{64}$/)
      assert.deepEqual(result.samplePlan.startsSeconds, [0.5, 2.5])
      const { adaptive, exhaustive } = result
      assert.ok(adaptive.selected && exhaustive.selected)
      const sameWinner = adaptive.selected.quality === exhaustive.selected.quality
      assert.equal(result.comparison.adaptiveMatchesDense, sameWinner)
      // A balanced knee can favor size over raw P5 when the frontier expands.
      assert.deepEqual(exhaustive.sequence, result.pinnedQualities)
      assert.ok(adaptive.sequence.every(quality => exhaustive.sequence.includes(quality)))
      assert.ok(adaptive.sequence.includes(adaptive.selected.quality))
      assert.ok(result.observedFrontier.some(row =>
        candidateEncodingKey(row) === candidateEncodingKey(exhaustive.selected)))
      if (sameWinner) assert.deepEqual(adaptive.selected, exhaustive.selected)
    }
    assert.deepEqual(readdirSync(temp), [])
  } finally {
    rmdirSync(temp)
  }
})

test('ordinary short AVI uses descriptor decoding and verified native scoring references', {
  skip: process.env.TOTALITY_FFMPEG_SMOKE !== '1' && 'set TOTALITY_FFMPEG_SMOKE=1 for the real FFmpeg smoke',
}, async()=>{
  const dir=mkdtempSync(path.join(os.tmpdir(),'optimstream-avi-input-test-'))
  const source=path.join(dir,'short.avi'),bad=path.join(dir,'plain.txt'),playlist=path.join(dir,'manifest.ffconcat')
  try{
    const generated=spawnSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=320x240:rate=24',
      '-t','1.5','-c:v','mpeg4','-threads','1',source],{encoding:'utf8',timeout:15000})
    assert.equal(generated.status,0,generated.stderr)
    const original=readFileSync(source),identity=await resolveOptimStreamSourceIdentity(source)
    writeFileSync(bad,'not a video');writeFileSync(playlist,"ffconcat version 1.0\nfile '"+source.replaceAll('\\','/')+"'\n")
    const store=path.join(dir,'isolated-observations');mkdirSync(path.join(store,'scratch'),{recursive:true})
    const env={...process.env,OPTIMSTREAM_DATA_DIR:store,TOTALITY_OPTIMSTREAM_DATA_DIR:'',TEMP:dir,TMP:dir,TMPDIR:dir}
    const request={protocolVersion:2,sourcePath:source,expectedSourceKey:identity.key,encoderPolicy:'software',targetCodec:'hevc',ffmpegPath:'ffmpeg',ffprobePath:'ffprobe',timeoutSeconds:30}
    const result=runStandalone(['--request','-'],{env,input:JSON.stringify(request),timeout:45000})
    assert.ok([0,2].includes(result.status),result.stderr+' '+result.stdout)
    const report=JSON.parse(result.stdout).report
    const measurementVersion=await withPolicy(policy=>policy.MEASUREMENT_VERSION)
    assert.equal(report.measurementVersion,measurementVersion)
    assert.equal(report.sourceIdentity.key,identity.key)
    assert.ok(report.durationSeconds>0&&report.durationSeconds<2)
    assert.ok(report.measurements.length>0,'actual measured native frame evidence required')
    assert.ok(report.measurements.every(row=>Number.isFinite(row.vmafMean)&&Number.isFinite(row.vmafP5)))
    assert.equal(report.selectionReceipts?.length??0,0,'short source cannot fabricate independent output qualification')
    if(env.OPTIMSTREAM_VMAFX_FFMPEG&&env.OPTIMSTREAM_VMAFX_BACKEND){
      // Reuse a genuinely measured coordinate, the same isolated input/store
      // and actual capability/scorer identity. The grouped route must require
      // the FFV1 bridge and encoded target, not direct MPEG-4 from VMAFx.
      const observed=report.measurements[0]
      const point=Object.fromEntries(['encoder','gpuId','preset','quality','measuredBitDepth','measuredRateControlMode',
        'measuredTargetRateKbps','measuredEncoderControl'].flatMap(key=>observed[key]===undefined?[]:[[key,observed[key]]]))
      const capture={metric:'v1',groupedQualification:true,positions:[.5],durationSeconds:1,points:[point],
        expectedCapabilityFingerprint:report.hardwareSnapshotFingerprint,expectedMeasurementFingerprint:report.measurementFingerprint}
      const options={...request,capture,expectedCapabilityFingerprint:capture.expectedCapabilityFingerprint,
        expectedMeasurementFingerprint:capture.expectedMeasurementFingerprint}
      const oldStore=process.env.OPTIMSTREAM_DATA_DIR,oldOther=process.env.TOTALITY_OPTIMSTREAM_DATA_DIR
      try {
        process.env.OPTIMSTREAM_DATA_DIR=store;delete process.env.TOTALITY_OPTIMSTREAM_DATA_DIR
        const {measureLocalVideo}=await import('./optimization-measure-synthetic.mjs')
        const trace=[];options.trace=event=>trace.push(event)
        const grouped=await withPolicy((policy,measurement,_,modules)=>measureLocalVideo(policy,measurement,modules,source),true,options)
        const inventory=trace.find(event=>event.stage==='scorer-decoder-inventory')
        assert.deepEqual(inventory?.requiredDecoders,['ffv1','hevc'])
        assert.equal(grouped.sourceIdentity.key,identity.key)
        assert.equal(grouped.contentSha256,createHash('sha256').update(original).digest('hex'))
        assert.equal(grouped.measurements.length,1)
        assert.equal(grouped.measurements[0].incompleteMeasurement,false)
        assert.ok(Number.isFinite(grouped.measurements[0].vmafMean)&&Number.isFinite(grouped.measurements[0].vmafP5))
        assert.equal(grouped.sampleSoftwareDecode.byProbe[0].windows[0].status,'passed')
        assert.equal(grouped.selectionReceipts?.length??0,0)
      } finally {
        if(oldStore===undefined)delete process.env.OPTIMSTREAM_DATA_DIR;else process.env.OPTIMSTREAM_DATA_DIR=oldStore
        if(oldOther===undefined)delete process.env.TOTALITY_OPTIMSTREAM_DATA_DIR;else process.env.TOTALITY_OPTIMSTREAM_DATA_DIR=oldOther
      }
    }
    assert.deepEqual(readFileSync(source),original)
    for(const invalid of [bad,playlist]){
      const rejected=runStandalone(['--request','-'],{env,input:JSON.stringify({...request,sourcePath:invalid,expectedSourceKey:undefined}),timeout:15000})
      assert.equal(rejected.status,1,rejected.stderr)
      const failure=requestErrorEnvelope.parse(JSON.parse(rejected.stdout))
      assert.match(failure.error.message,/self-contained decodable video|Source input/)
    }
  }finally{rmSync(dir,{recursive:true,force:true})}
})

const publicCliSmokeSkip=process.env.TOTALITY_FFMPEG_SMOKE !== '1' && 'set TOTALITY_FFMPEG_SMOKE=1 for the real FFmpeg smoke'

async function withPublicCliSmokeFixture(includeFolder,run){
  const temp = mkdtempSync(path.join(os.tmpdir(), 'totality-cli-test-'))
  const fixture = path.join(temp, 'a sample.mkv'), bad = path.join(temp, 'z unreadable.mkv')
  const good2 = path.join(temp, 'b clip.mkv')
  const skipFile = path.join(temp, 'readme.txt')
  const nested = path.join(temp, 'nested')
  const evidenceDirectory=process.env.OPTIMSTREAM_PUBLIC_SMOKE_EVIDENCE_DIR
  if(evidenceDirectory!==undefined)assert.ok(path.isAbsolute(evidenceDirectory),'Smoke evidence directory must be explicit and absolute')
  const retainSyntheticReceipt=(stage,result)=>{
    if(!evidenceDirectory)return
    // These are only the synthetic fixture's process receipts. Preserve them
    // before asserting anything, outside its disposable media workspace.
    writeFileSync(path.join(evidenceDirectory,stage+'-stdout.raw'),result.stdout??'',{flag:'wx'})
    writeFileSync(path.join(evidenceDirectory,stage+'-stderr.raw'),result.stderr??'',{flag:'wx'})
    writeFileSync(path.join(evidenceDirectory,stage+'-status.json'),JSON.stringify({
      status:result.status,signal:result.signal,error:result.error?.message
    }),{flag:'wx'})
  }
  try {
    const generated = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=4,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
      '-t', '2', '-c:v', 'ffv1', '-threads', '1', fixture], { encoding: 'utf8', timeout: 30000 })
    assert.equal(generated.status, 0, generated.stderr)
    if(includeFolder){
      const second = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'smptebars=size=320x240:rate=4,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
        '-t', '2', '-c:v', 'ffv1', '-threads', '1', good2], { encoding: 'utf8', timeout: 30000 })
      assert.equal(second.status, 0, second.stderr)
      writeFileSync(bad, 'not a movie')
      writeFileSync(skipFile, 'ignored')
    }
    const original = readFileSync(fixture)
    const original2=includeFolder?readFileSync(good2):undefined
    mkdirSync(nested)
    const timeout = 90_000
    const isolatedHome = directory => ({ APPDATA: directory, LOCALAPPDATA: directory, HOME: directory, XDG_CONFIG_HOME: directory, XDG_CACHE_HOME: directory, TOTALITY_OPTIMSTREAM_DATA_DIR: '', OPTIMSTREAM_DATA_DIR: '' })
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(temp|tmp|tmpdir|appdata|home|xdg_config_home)$/i.test(key))),
      ...isolatedHome(nested), TEMP: temp, TMP: temp, TMPDIR: temp, TOTALITY_USER_DATA_DIR: nested }
    return await run({fixture,good2,bad,nested,temp,original,original2,env,timeout,isolatedHome,retainSyntheticReceipt})
  } finally {
    for (const file of [fixture, good2, bad, skipFile]) rmSync(file, { force: true })
    rmSync(nested, { recursive: true, force: true })
    rmdirSync(temp)
  }
}

test('public file CLI scans and samples its explicit input without writing media; legacy review retains samples', {
  skip:publicCliSmokeSkip,
},()=>withPublicCliSmokeFixture(false,async({fixture,original,nested,temp,env,timeout,retainSyntheticReceipt})=>{
    const expected = await resolveOptimStreamSourceIdentity(fixture)
    // This is a real scored-media smoke, not a speed qualification. Leave
    // time for native device admission to finish before asserting scores.
    const file = runResearch(['--measure-file', fixture, '--expected-source-key', expected.key, '--timeout-seconds', '30', '--trace-search'], { env, timeout })
    retainSyntheticReceipt('file-discovery',file)
    assert.ok([0, 2].includes(file.status), file.stderr)
    const measured = JSON.parse(file.stdout)
    const description=JSON.stringify({decision:measured.decision,qualification:measured.recommendationQualification,
      finalist:measured.finalistValidation?.status,reason:measured.recommendationUnavailableReason,partial:measured.partial})
    assert.doesNotThrow(()=>validateAnchoredDiscoveryReport(measured,expected.key),description)
    assert.equal(file.status,optimizationResultExitCode(measured),description)
    assert.equal(measured.evidenceKind, 'local-file-sample')
    assert.equal(measured.solverKind, 'anchored-replacement-experimental')
    assert.equal(measured.encoderPolicy, 'automatic')
    assert.deepEqual(measured.targetCodecs.toSorted(), ['av1', 'hevc'])
    assert.equal(measured.hardwareMeasured, measured.measurements.some(row => row.gpuId !== undefined))
    assert.equal(Object.hasOwn(measured, 'sourceNoise'), false)
    const receipts=measured.selectionReceipts??[]
    assert.equal(measured.encoding,undefined,description)
    assert.equal(measured.scoringEvidence.model, 'vmaf_v1.0.16_3d0h')
    assert.equal(measured.qualityAcceptance.evaluated, false)
    if(receipts.length){
      assert.equal(measured.decision,'audited-staging-recommendation',description)
      assert.equal(measured.finalistValidation?.status,'validated',description)
      assert.ok(measured.selected,description)
      assert.equal(candidateEncodingKey(measured.selected),receipts[0].candidateKey,description)
    }else if(!measured.recommendations.length){
      assert.equal(measured.selected,undefined,description)
      if(measured.decision==='observed-no-qualification'){
        // The canonical validator has checked actual finite exhaustion.
        assert.equal(file.status,0,description)
      }else{
        assert.equal(measured.decision,'insufficient-validation',description)
        assert.equal(file.status,2,description)
      }
    }else{
      // Unsealed rows are informative sample/audit evidence, never executable.
      assert.equal(measured.finalistValidation?.status,'insufficient-validation',description)
      assert.equal(file.status,2,description)
      const first=measured.recommendations[0]
      if(first.qualification==='relative-sample-recommendation'){
        assert.equal(measured.decision,'sample-relative-recommendation',description)
        assert.ok(measured.recommendations.every(row=>row.qualification==='relative-sample-recommendation'&&
          measured.measurements.some(witness=>candidateEncodingKey(witness)===row.candidateKey&&witness.incompleteMeasurement!==true)),description)
        assert.equal(measured.selected,undefined,description)
      }else{
        assert.ok(['independently-measured-relative-recommendation','adaptively-audited-relative-recommendation'].includes(first.qualification),description)
        const expectedDecision=measured.finalistValidation.reason==='qualified-selection-receipt-unavailable'?
          'insufficient-validation':first.qualification
        assert.equal(measured.decision,expectedDecision,description)
        assert.ok(measured.selected,description)
        assert.equal(candidateEncodingKey(measured.selected),first.candidateKey,description)
      }
    }
    assert.ok(measured.observationChart.length > 0)
    assert.ok(Array.isArray(measured.observedFrontier))
    assert.deepEqual(measured.samplePlan.samplePositions, [0.1, 0.5, 0.9])
    assert.match(measured.playbackScope, /no device/)
    const trace = file.stderr.split(/\r?\n/).filter(line => line.startsWith('{"trace":"optimstream"')).map(line => JSON.parse(line))
    assert.equal(trace[0].event, 'preflight')
    const start = trace.find(row => row.event === 'search-start')
    assert.equal(start.model, measured.scoringEvidence.model)
    // Alternative depths belong to the catalogue; the solver chooses when to probe them.
    const depths = start.families.map(({ key }) => JSON.parse(key)).filter(family => family[0] === 'x265').map(family => family[3])
    assert.deepEqual([...new Set(depths)].sort((a, b) => a - b), [8, 10])
    const controls = trace.filter(row => row.event === 'control-preflight')
    const traceFields = new Set(['trace', 'traceSchema', 'event', 'file', 'elapsedMs'])
    assert.ok(controls.every(row => row.traceSchema === 2), 'Control receipts must retain their trace schema')
    const observedControls = controls.map(row => Object.fromEntries(Object.entries(row).filter(([key]) => !traceFields.has(key))))
    assert.deepEqual(observedControls, measured.controlPreflight)
    const choices = trace.filter(row => row.event === 'search-choice')
    assert.equal(choices[0].reason, 'objective-coverage')
    // A bounded native run need not dispatch a refinement on every machine.
    // Require decision evidence for the probes it actually dispatched.
    const probes = trace.filter(row => row.event === 'probe-start')
    assert.ok(probes.length > 0)
    const attemptedKeys = new Set(probes.map(probe => candidateEncodingKey(probe.point)))
    assert.equal(attemptedKeys.size, measured.catalogueCoverage.attempted)
    assert.equal(new Set(measured.measurements.map(candidateEncodingKey)).size, measured.measurements.length)
    for (const probe of probes) {
      const choice = trace.slice(0, trace.indexOf(probe)).findLast(row =>
        row.event === 'search-choice' && row.point &&
        candidateEncodingKey(row.point) === candidateEncodingKey(probe.point))
      assert.ok(choice, 'Each dispatched probe must have an earlier choice receipt')
      assert.ok(Number.isFinite(choice.remainingMs))
      if (choice.reason === 'objective-improvement') assert.ok(Number.isFinite(choice.priority))
    }
    const preparations = trace.filter(row => row.event === 'source-preparation' && row.phase === 'tuning')
    assert.equal(preparations.length, 1)
    assert.match(preparations[0].identity, /^[a-f0-9]{64}$/)
    assert.equal(preparations[0].samples, measured.samplePlan.samplePositions.length)
    const scores = trace.filter(row => row.event === 'sample-scores')
    assert.ok(scores.length > 0)
    assert.ok(scores.every(row => row.frames > 0 && Number.isFinite(row.vmafMean) && Number.isFinite(row.vmafP5) && Number.isFinite(row.cambiMean)))
    assert.ok(trace.findIndex(row => row.event === 'sample-scores') < trace.findIndex(row => row.event === 'probe-result'))
    const complete = trace.flatMap(row => row.event === 'probe-result' && row.phase === 'tuning' ? row.scores : [])
    assert.deepEqual(complete, compactComparisonReport({ measurements: measured.measurements }).measurements)
    const tuningResults = trace.filter(row => row.event === 'probe-result' && row.phase === 'tuning')
    assert.equal(tuningResults.length, measured.measurements.length)
    assert.ok(tuningResults.every(row => row.tuningWindowEvidence?.plannedSlots === measured.samplePlan.samplePositions.length &&
      row.tuningWindowEvidence.recordedSlots === row.tuningWindowEvidence.bindings.length &&
      row.tuningWindowEvidence.timingRows.length === row.tuningWindowEvidence.recordedSlots))
    const stop = trace.find(row => row.event === 'search-stop')
    assert.ok(stop?.reason && stop.stopping?.reason, 'A bounded run must explain why it stopped')
    assert.equal(stop.reason, measured.catalogueCoverage.stop)
    assert.equal(stop.attempted, measured.catalogueCoverage.attempted)
    assert.equal(trace.at(-1).decision, measured.decision)
    assert.ok(!file.stderr.includes(temp))
    // Real-media review must retain its scored samples even when the short
    // source cannot qualify an independent publication panel.
    const review = runStandalone(['--request', '-'], {
      env, timeout: 120_000, input: JSON.stringify({
        protocolVersion: 2, sourcePath: fixture, expectedSourceKey: expected.key,
        reviewDirectory: nested, targetCodec: 'hevc', encoderPolicy: 'software',
        timeoutSeconds: 30,
      }),
    })
    retainSyntheticReceipt('canonical-review',review)
    assert.ok([0, 2].includes(review.status), review.stderr)
    const retained = JSON.parse(review.stdout).report
    assert.equal(retained.solverKind,'anchored-replacement-experimental')
    assert.doesNotThrow(()=>validateAnchoredDiscoveryReport(retained,expected.key))
    assert.equal(retained.measurementCache.reused, 0)
    assert.equal(retained.sampledSavingsPruning, false)
    const events = review.stderr.split(/\r?\n/).filter(line => line.startsWith('{"protocolVersion":2,"event":"review-')).map(line => JSON.parse(line))
    const started = events.find(event => event.event === 'review-started')
    assert.ok(started)
    assert.equal(started.directory, retained.reviewArtifacts.directory)
    assert.equal(path.dirname(started.directory), nested)
    const samples = events.filter(event => event.event === 'review-sample-scored')
    assert.ok(samples.length > 0)
    assert.equal(samples.length, retained.reviewArtifacts.sampleCount)
    assert.deepEqual(events.map(event => event.sequence), events.map((_, i) => i + 1))
    assert.ok(events.some(event => event.event === 'review-validate-sample'))
    for (const event of events) {
      assert.equal(event.sourceIdentity.key, expected.key)
      assert.equal(event.measurementScope, retained.measurementScope)
      assert.equal(event.directory, started.directory)
    }
    for (const event of samples) {
      assert.equal(path.dirname(event.sample.samplePath), started.directory)
      const identity = await hashOptimStreamSourceIdentity(event.sample.samplePath)
      assert.equal(identity.sha256, event.sha256)
      assert.equal(Number(identity.bytes), event.sample.outputBytes)
    }
    const retainedPaths = new Set(samples.map(event => event.sample.samplePath))
    assert.ok(retained.measurements.length > 0)
    assert.ok(retained.measurements.every(candidate => candidate.samplePaths?.every(file => retainedPaths.has(file))))
    assert.deepEqual(readFileSync(fixture), original)
 }))

test('public folder CLI scans and samples native files; blocked store fails without writing media', {
  skip:publicCliSmokeSkip,
},()=>withPublicCliSmokeFixture(true,async({fixture,good2,bad,temp,original,original2,env,timeout,isolatedHome,retainSyntheticReceipt})=>{
    const folder = runResearch(['--measure-folder', temp, '--timeout-seconds', '8'], { env, timeout })
    retainSyntheticReceipt('folder-discovery',folder)
    assert.ok([0,2].includes(folder.status),folder.stderr)
    assert.ok(!folder.stderr.includes('{"trace":"optimstream"'))
    const summary = JSON.parse(folder.stdout)
    assert.equal(folder.status,optimizationResultExitCode(summary))
    assert.equal(summary.hardwareCapabilityQueries, 1)
    const folderEntries=summary.results.filter(row=>row.status==='measured')
    const expectedKeys=new Map(await Promise.all([fixture,good2].map(async source=>[
      path.basename(source),(await resolveOptimStreamSourceIdentity(source)).key])))
    for(const {name,result:report} of folderEntries){
      assert.equal(report.solverKind,'anchored-replacement-experimental')
      assert.ok(expectedKeys.has(name))
      assert.doesNotThrow(()=>validateAnchoredDiscoveryReport(report,expectedKeys.get(name)),JSON.stringify({
        decision:report.decision,qualification:report.recommendationQualification,partial:report.partial
      }))
    }
    const snapshots = folderEntries.map(({result:report})=>report.hardwareSnapshotFingerprint)
    assert.equal(snapshots.length, 2)
    assert.equal(snapshots[0], snapshots[1])
    assert.deepEqual(summary.results.map(row => [row.name, row.status]), [
      ['a sample.mkv', 'measured'], ['b clip.mkv', 'measured'], ['nested', 'skipped'], ['readme.txt', 'skipped'], ['z unreadable.mkv', 'skipped'],
    ])
    // Durable observations are rooted in the canonical home, not the execution profile override.
    // A regular file blocking that root must fail before a new search.
    const withoutCache = runResearch(['--measure-file', fixture, '--timeout-seconds', '3'],
      { env: { ...env, ...isolatedHome(bad) }, timeout })
    retainSyntheticReceipt('blocked-store',withoutCache)
    assert.equal(withoutCache.status, 1)
    assert.match(withoutCache.stderr, /ENOTDIR|Could not read OptimStream observations/)
    assert.equal(withoutCache.stdout.trim(), '')
    assert.deepEqual(readFileSync(fixture), original)
    assert.deepEqual(readFileSync(good2), original2)
    assert.deepEqual(readdirSync(temp).sort(), ['a sample.mkv', 'b clip.mkv', 'nested', 'readme.txt', 'z unreadable.mkv'])
 }))

test('OptimStream replay counts recorded probe wall time and preserves playback blockers', async () => {
  const point = quality => ({ encoder: 'x265', preset: 'medium', quality })
  const row = (quality, playbackBlockers = []) => ({
    ...point(quality), outputBytes: 100 - quality, sampledDurationSeconds: 1,
    encodingDurationMs: 1, probeWallMs: 11, vmafMean: 97, vmafP5: 96, cambiMean: 1, playbackBlockers,
  })
  const base = { catalogue: [18, 19, 20].map(point), measurements: [row(18), row(19, ['decode failed']), row(20)],
    qualityProfile: 'balanced', maximumOutputBytesPerSecond: 200, probeLimit: 3, encodeBudgetMs: 11, costBasis: 'probe-wall' }
  const result = await replayOptimStreamBenchmark(base)
  assert.equal(result.optimStream.stop, 'recorded-probe-wall-budget')
  assert.equal(result.optimStream.trace[0].quality, 19)
  assert.equal(result.optimStream.trace[0].encodeMs, 11)
  assert.equal(result.optimStream.best, undefined)
  assert.equal(result.bestKnown.quality, 20)
  const untimed = row(19)
  delete untimed.probeWallMs
  const missing = await replayOptimStreamBenchmark({ ...base, measurements: [row(18), untimed, row(20)] })
  assert.equal(missing.optimStream.stop, 'missing-probe-wall-time')
})

test('OptimStream replay separates configured tier admission from the diagnostic leader', async () => {
  const point = quality => ({ encoder: 'x265', preset: 'medium', quality })
  const row = (quality, vmafMean, vmafP5) => ({
    ...point(quality), outputBytes: 100 - quality, sampledDurationSeconds: 1, probeWallMs: 5,
    vmafMean, vmafP5, cambiMean: 1,
  })
  const result = await replayOptimStreamBenchmark({
    catalogue: [18, 19, 20].map(point), measurements: [row(18, 97, 96), row(19, 91, 90), row(20, 88, 85)],
    qualityProfile: 'balanced', maximumOutputBytesPerSecond: 200, probeLimit: 3, encodeBudgetMs: 15, costBasis: 'probe-wall',
    solverKinds: ['current-adaptive'],
  })
  const run = result.strategies.currentAdaptive
  assert.equal(run.trace[0].quality, 19)
  assert.equal(run.trace[0].feasible, undefined)
  assert.equal(run.trace.at(-1).feasible, candidateEncodingKey(point(18)))
})

test('OptimStream replay defers a non-fitting proposal and measures a cheaper alternative', async () => {
  const point = quality => ({ encoder: 'x265', preset: 'medium', quality })
  const row = (quality, probeWallMs) => ({
    ...point(quality), outputBytes: 100 - quality, sampledDurationSeconds: 1,
    probeWallMs, vmafMean: 97, vmafP5: 96, cambiMean: 1,
  })
  const base = {
    catalogue: [18, 19, 20].map(point), measurements: [row(18, 6), row(19, 12), row(20, 6)],
    qualityProfile: 'balanced', maximumOutputBytesPerSecond: 200, probeLimit: 3, encodeBudgetMs: 11, costBasis: 'probe-wall',
  }
  const result = await replayOptimStreamBenchmark({ ...base, solverKinds: ['current-adaptive', 'anchored-replacement-experimental'] })
  for (const run of Object.values(result.strategies)) {
    assert.equal(run.stop, 'recorded-probe-wall-budget')
    assert.equal(run.encodeMs, 6)
    assert.equal(run.trace.length, 1)
    assert.notEqual(run.trace[0].quality, 19)
    assert.equal(run.trace[0].feasible, run.trace[0].candidateKey)
  }
  const absent = await replayOptimStreamBenchmark({ ...base, measurements: [row(18, 6), row(20, 6)], solverKinds: ['current-adaptive'] })
  assert.equal(absent.strategies.currentAdaptive.stop, 'missing-measurement')
  assert.equal(absent.strategies.currentAdaptive.missing.quality, 19)
  assert.equal(absent.strategies.currentAdaptive.encodeMs, 0)
})

test('sample projection prefix proof matches the inclusive source-size ceiling, including variable durations', () => {
  // Research reference only. Its row is exactly MeasuredCandidateSample's
  // sampleIndex/outputBytes, with total duration from the reference windows.
  function prefixProjection(windows, rows, cap) {
    if (!Array.isArray(windows) || windows.length === 0 ||
        !windows.every(duration => Number.isFinite(duration) && duration > 0) ||
        !Number.isFinite(cap) || cap <= 0) return 'unknown'
    const duration = windows.reduce((sum, seconds) => sum + seconds, 0)
    if (!Number.isFinite(duration)) return 'unknown'
    const indices = new Set()
    let bytes = 0
    for (const { sampleIndex, outputBytes } of rows) {
      if (!Number.isSafeInteger(sampleIndex) || sampleIndex < 0 || sampleIndex >= windows.length ||
          indices.has(sampleIndex) || !Number.isSafeInteger(outputBytes) || outputBytes < 0) return 'unknown'
      indices.add(sampleIndex)
      bytes += outputBytes
      if (!Number.isSafeInteger(bytes)) return 'unknown'
    }
    if (rows.length === 0) return 'unknown'
    // Keep float operation and comparator identical to production's
    // final gate; do not round the equivalent cap-times-duration product.
    if (bytes / duration > cap) return 'over-size-ceiling'
    return indices.size === windows.length ? 'sample-projection-passes' : 'unknown'
  }
  const row = (sampleIndex, outputBytes) => ({ sampleIndex, outputBytes })
  const durations = [0.5, 1.5, 2]
  assert.equal(prefixProjection(durations, [row(0, 9)], 2), 'over-size-ceiling')
  assert.equal(prefixProjection(durations, [row(0, 7)], 2), 'unknown')
  assert.equal(prefixProjection(durations, [row(0, 8), row(1, 0), row(2, 0)], 2), 'sample-projection-passes')
  for (const bad of [-1, Infinity, NaN, undefined, 1.5]) {
    assert.equal(prefixProjection(durations, [row(0, bad)], 2), 'unknown')
  }
  assert.equal(prefixProjection(durations, [row(0, 8), row(0, 8)], 2), 'unknown')
  assert.equal(prefixProjection([1, undefined], [row(0, 8)], 2), 'unknown')
  assert.equal(prefixProjection(durations, [row(0, 8)], undefined), 'unknown')
  assert.equal(prefixProjection(durations, [], 2), 'unknown')

  // Exhaustively check the invariant against every completion in the finite
  // test grid and every permutation of the observed window order.
  const orderings = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]
  for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) for (let c = 0; c <= 4; c++) {
    const bytes = [a, b, c]
    for (const cap of [0.75, 1.25, 2]) {
      const passes = (a + b + c) / 4 <= cap
      for (const order of orderings) {
        const full = order.map(index => row(index, bytes[index]))
        for (let n = 1; n < full.length; n++) {
          const result = prefixProjection(durations, full.slice(0, n), cap)
          if (result === 'over-size-ceiling') assert.equal(passes, false)
          else assert.equal(result, 'unknown')
        }
        assert.equal(prefixProjection(durations, full, cap), passes ? 'sample-projection-passes' : 'over-size-ceiling')
      }
    }
  }
})

test('shared finalist budget reserves time and classifies only comparable evidence', async () => {
  assert.deepEqual([0, 29999, 30000, 300000, 480000, 540000, 600000].map(finalistValidationReserveMs), [0, 0, 6000, 60000, 96000, 108000, 120000])
  const parent = new AbortController()
  const shared = createOptimizationTimeBudget(180_000, { parentSignal: parent.signal })
  assert.equal(shared.totalDeadline - shared.tuningDeadline, shared.reserveMs)
  assert.equal(shared.reserveMs, 36_000)
  assert.notEqual(shared.searchSignal, shared.validationSignal)
  parent.abort()
  assert.equal(shared.searchSignal.aborted, true)
  assert.equal(shared.validationSignal.aborted, true)
  const unlimited = createOptimizationTimeBudget(undefined, { parentSignal: parent.signal })
  assert.equal(unlimited.tuningDeadline, Infinity)
  assert.equal(unlimited.reserveMs, 0)
  assert.equal(unlimited.searchSignal, parent.signal)
  assert.equal(unlimited.validationSignal, parent.signal)
  assert.equal(unlimited.validationSignal.aborted, true)
  const capture = createOptimizationTimeBudget(180_000, { reserveFinalist: false })
  assert.equal(capture.tuningDeadline, capture.totalDeadline)
  assert.equal(capture.searchSignal, capture.validationSignal)
  await withPolicy(actualPolicy => {
  class MeasuredQualityError extends Error { decisionStatus = 'no_positive_savings' }
  const policy = { ...actualPolicy, MeasuredQualityError,
    selectMeasuredCandidate: () => { throw new MeasuredQualityError() } }
  const eligible = {encoder:'x265',preset:'medium',quality:20,outputBytes:1,sampledDurationSeconds:1,vmafMean:96,vmafP5:95,cambiMean:0}
  assert.equal(evaluateFinalistMeasurement(policy, 'balanced', 100, undefined).status, 'insufficient')
  assert.equal(evaluateFinalistMeasurement(policy, 'balanced', 100, { candidates: [{ incompleteMeasurement: true }] }).status, 'insufficient')
  assert.equal(evaluateFinalistMeasurement(policy, 'balanced', 100, { candidates: [eligible] }).reason, 'no_positive_savings')
  assert.equal(evaluateFinalistMeasurement({ ...policy }, 'balanced', 100,
    { candidates: [{ ...eligible, vmafMean: 1, vmafP5: 1 }] }).reason,
    'quality_threshold_unmet')
  assert.equal(evaluateFinalistMeasurement(policy, 'balanced', 100, { candidates: [], sampledSavingsRejections: [{}] }).reason, 'sampled-projection-proven-no-savings')
  assert.equal(evaluateFinalistMeasurement(policy, 'maximum_savings', 100, {candidates:[{...eligible,vmafMean:93,vmafP5:88}]}).status,'rejected')
  })
})

test('observed complete probe costs expand the finalist reserve without moving the total deadline', () => {
  const parent = new AbortController()
  const budget = createOptimizationTimeBudget(480_000, { parentSignal: parent.signal })
  const total = budget.totalDeadline, initial = budget.tuningDeadline
  const estimate = estimateFinalistPanelMs({ completeProbeMs: [17_160, 29_000], coldPreparationMs: 23_000,
    finalistCount: 3, tuningWindowSeconds: 3, auditWindowSeconds: 3 })
  assert.equal(estimate, 110_000)
  assert.equal(budget.reserveForFinalists(estimate), true)
  assert.equal(budget.reserveMs, 110_000)
  assert.equal(budget.totalDeadline, total)
  assert.equal(budget.tuningDeadline, initial - 14_000)
  assert.equal(budget.reserveForFinalists(50_000), false)
  assert.equal(budget.searchSignal.aborted, false)
  assert.equal(budget.reserveForFinalists(480_000), true)
  assert.equal(budget.searchSignal.aborted, true)
  assert.equal(budget.validationSignal.aborted, false)
  parent.abort()
  const capture = createOptimizationTimeBudget(480_000, { reserveFinalist: false })
  assert.equal(capture.reserveForFinalists(110_000), false)
  assert.equal(capture.tuningDeadline, capture.totalDeadline)
  assert.equal(estimateFinalistPanelMs({ completeProbeMs: [], coldPreparationMs: 0,
    finalistCount: 3, tuningWindowSeconds: 3, auditWindowSeconds: 3 }), undefined)
})

test('finalist and final-output panels must avoid tuning and each other', () => {
  // Fixed windows returned by the canonical planner are injected without media.
  const directPlan = { planMeasuredSampleWindows: (_duration, positions) => positions.map(([startSeconds, durationSeconds]) => ({ startSeconds, durationSeconds })) }
  const tuning = [{ label: 'tuning-1', startSeconds: 0, durationSeconds: 1 }]
  const audit = independentValidationPlan(directPlan, 12000, [[1, 1], [4, 1]], 1, tuning)
  assert.equal(audit.independent, true, 'touching endpoints are disjoint')
  const auditEvidence = audit.windows.map((window, i) => ({ ...window, label: `audit-${i + 1}` }))
  const blocked = independentValidationPlan(directPlan, 12000, [[0.5, 1], [4.5, 2], [6, 1]], 2, [...tuning, ...auditEvidence])
  assert.equal(blocked.independent, false)
  assert.deepEqual(blocked.overlaps, [
    { windowIndex: 0, with: 'tuning-1' }, { windowIndex: 0, with: 'audit-1' },
    { windowIndex: 1, with: 'audit-2' }, { windowIndex: 2, with: 'validation-2' },
  ])
})

test('shared Lower Decks holdout excludes both tuning plans before the first arm', async () => {
  const { planMeasuredSampleWindows, EqualGapTuningWindowPlanner } = await import('../src/main/services/transcoding/MeasuredSamplePlan.ts')
  const durationMs = 1639200
  const positions = [.1, .5, .9], windowSeconds = 1
  const native = planMeasuredSampleWindows(durationMs, positions, windowSeconds)
  const equal = new EqualGapTuningWindowPlanner().plan({ inputPath: 'source.mkv', durationMs, positions, windowSeconds })
  const excluded = [...native, ...equal].map((window, i) => ({ ...window, label: 'tuning-' + i }))
  const planner = { planMeasuredSampleWindows }
  const preferred = [.25, .65, .75]
  assert.equal(independentValidationPlan(planner, durationMs, preferred, 1, excluded).independent, false)
  const plan = independentComparisonPlan(planner, durationMs, preferred, 1, excluded)
  assert.equal(plan.independent, true)
  assert.equal(plan.windows.length, 3)
  assert.ok(plan.windows.every(window => window.durationSeconds === 1))
  assert.deepEqual(plan, independentComparisonPlan(planner, durationMs, preferred, 1, [...excluded].reverse()))
  assert.deepEqual(plan.windows, planMeasuredSampleWindows(durationMs, plan.positions, 1))
  assert.deepEqual(independentComparisonPlan(planner, durationMs, preferred, 1, native.map((window, i) => ({ ...window, label: 'native-' + i }))),
    independentValidationPlan(planner, durationMs, preferred, 1, native.map((window, i) => ({ ...window, label: 'native-' + i }))))
})

test('audit rejects both Tears-of-Steel-style candidates that pass quality but lose space; no tuning fallback', async () => {
  // The public pilot's held-out output/source rate ratios exceeded one
  // (1.291, 1.090); positive-savings failures must not become recommendations.
  const candidates = [{ encoder: 'x265', preset: 'medium', quality: 18 }, { encoder: 'svt_av1', preset: '8', quality: 24 }]
  const ratio = [1.291, 1.090], calls = []
  const signal = new AbortController().signal
  const result = await auditRankedFinalists(candidates, signal, async point => {
    calls.push(point)
    assert.ok(ratio[calls.length - 1] > 1)
    return { status: 'rejected', reason: 'no_positive_savings' }
  })
  assert.deepEqual(calls, candidates)
  assert.equal(result.status, 'no-audited-qualifier')
  assert.equal(result.winner, undefined)
})

test('only a definitive rejection allows the next ranked finalist; missing/deadline is not a pass', async () => {
  const candidates = [{ encoder: 'x265', preset: 'medium', quality: 18 }, { encoder: 'svt_av1', preset: '8', quality: 24 }]
  const signal = new AbortController().signal
  const result = await auditRankedFinalists(candidates, signal, async point =>
    point === candidates[0] ? { status: 'rejected', reason: 'quality_threshold_unmet' }
      : { status: 'passed', measurement: { ...point, outputBytes: 123 } })
  assert.equal(result.status, 'validated')
  assert.deepEqual(result.winner, { ...candidates[1], outputBytes: 123 })
  assert.equal(result.observations.length, 2)
  let calls = 0
  const missing = await auditRankedFinalists(candidates, signal, async () => {
    calls++
    return { status: 'insufficient', reason: 'no-comparable-audit-measurement' }
  })
  assert.equal(calls, 1)
  assert.equal(missing.status, 'insufficient-validation')
  assert.equal(missing.winner, undefined)
  const stop = new AbortController()
  stop.abort()
  const deadline = await auditRankedFinalists(candidates, stop.signal, async () => { assert.fail('probe started past deadline') })
  assert.equal(deadline.reason, 'search-deadline')
  const failure = new Error('storage error')
  await assert.rejects(() => auditRankedFinalists(candidates, signal, async () => { throw failure }), error => error === failure)
})

test('finalist audit uses the final canonical order after tuning, including cached candidates', async () => {
  const candidate = { encoder: 'nvenc_av1', gpuId: 'gpu', preset: 'p7', quality: 20, measuredBitDepth: 10, measuredEncoderControl: 'spatial-aq-on' }
  const previousLeader = { ...candidate, quality: 18 }
  const events = ['tune-18', 'tune-20']
  const result = await auditRankedFinalists([candidate, previousLeader], new AbortController().signal, async point => {
    events.push(`audit-${point.quality}`)
    return { status: 'passed', measurement: point }
  })
  assert.deepEqual(events, ['tune-18', 'tune-20', 'audit-20'])
  assert.equal(result.status, 'validated')
  assert.equal(result.winner, candidate)
  assert.equal(result.observations[0].candidate.measuredEncoderControl, 'spatial-aq-on')
})

test('independent profile panel measures distinct choices once and exposes holdout rejections', async () => {
  const metricBasis = { model: 'vmaf_v1.0.16_3d0h', domain: 'sdr', vmafMaximum: 100, qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' }
  const a = { encoder: 'x265', preset: 'medium', quality: 18, metricBasis }
  const b = { ...a, quality: 24 }
  const choices = [{ candidate: a, objectives: ['highest-quality', 'balanced'], qualification: 'diagnostic-only' },
    { candidate: b, objectives: ['smallest-file'], qualification: 'diagnostic-only' }]
  const calls = []
  const panel = createIndependentFinalistPanel(new AbortController().signal, async point => {
    calls.push(point.quality)
    return { candidates: [{ ...point, vmafP5: 95, incompleteMeasurement: false, playbackBlockers: point === b ? ['decode failed'] : [] }] }
  })
  const result = await panel.auditChoices(choices, [a,b])
  assert.deepEqual(calls, [18,24])
  assert.equal(result.status, 'panel-observed')
  assert.deepEqual(result.observations.map(row => row.status), ['observed', 'rejected'])
  assert.equal(result.observations[0].measurement.vmafP5, 95)
  await panel.measure(a)
  assert.deepEqual(calls, [18,24])
})

test('final output allows an independent winner from a partial search, not an unaudited or overlapping one', async () => {
  const { localEncodeEvidenceBlocker } = await import('./optimization-measure-synthetic.mjs')
  const selected = { encoder: 'x265', preset: 'medium', quality: 22 }
  const base = { selected, requiresIndependentValidation: true, partialSearch: true,
    maximumOutputBytesPerSecond: 1200, validation: { status: 'validated', winner: selected },
    finalOutputPlan: { independent: true } }
  assert.equal(localEncodeEvidenceBlocker(base), undefined)
  assert.equal(localEncodeEvidenceBlocker({ ...base, finalOutputPlan: undefined }).reason, 'final-output-validation-plan-unavailable')
  assert.equal(localEncodeEvidenceBlocker({ ...base, validation: { status: 'insufficient-validation', reason: 'search-deadline' } }).reason, 'search-deadline')
  assert.equal(localEncodeEvidenceBlocker({ ...base, validation: undefined }).reason, 'insufficient-validation')
  assert.equal(localEncodeEvidenceBlocker({ ...base, maximumOutputBytesPerSecond: 0 }).reason, 'unknown or nonpositive retained-stream savings ceiling')
  assert.equal(localEncodeEvidenceBlocker({ ...base, finalOutputPlan: { independent: false } }).reason, 'final-output-validation-windows-overlap')
  assert.match(localEncodeEvidenceBlocker({ ...base, requiresIndependentValidation: false }).reason, /search completion/)
})

test('CLI exit status distinguishes complete keep-original, unfinished evidence, and verified output', async () => {
  const { optimizationResultExitCode } = await import('./optimization-replay.mjs')
  const keep = { partial: false, finalistValidation: { status: 'no-audited-qualifier' } }
  assert.equal(optimizationResultExitCode(keep), 0)
  assert.equal(optimizationResultExitCode({ ...keep, partial: true }), 2)
  for (const status of ['not-qualified', 'encoding-incomplete', 'verification-incomplete', 'no-verified-output']) {
    assert.equal(optimizationResultExitCode({ ...keep, encoding: { status } }), 2)
  }
  assert.equal(optimizationResultExitCode({ partial: true, encoding: { status: 'verified-output' } }), 0)
  assert.equal(optimizationResultExitCode({ partial: false, finalistValidation: { status: 'insufficient-validation' } }), 2)
})

test('software decode time divides successful elapsed checks by successful planned duration only', () => {
  const good = [{ status: 'passed', wallMs: 125, plannedSampleSeconds: 0.5 },
    { status: 'passed', wallMs: 250, plannedSampleSeconds: 1.5 }]
  const bad = { status: 'failed', wallMs: 800, plannedSampleSeconds: 1 }
  assert.deepEqual(summarizeSoftwareDecodeChecks([good[0], bad, good[1]]), {
    completed: 3, passed: 2, failed: 1, successfulCheckWallMs: 375,
    successfulPlannedSampleSeconds: 2, wallMsPerPlannedSampleSecond: 187.5,
  })
  assert.deepEqual(summarizeSoftwareDecodeChecks([{...good[0],reused:true},bad,good[1]]),{
    completed:3,passed:2,failed:1,reused:1,historicalSuccessfulCheckWallMs:125,
    successfulCheckWallMs:250,successfulPlannedSampleSeconds:1.5,wallMsPerPlannedSampleSecond:250/1.5,
  })
  assert.equal(summarizeSoftwareDecodeChecks([{...good[0],reused:true}]).wallMsPerPlannedSampleSecond,undefined)
  assert.equal(summarizeSoftwareDecodeChecks([bad]).wallMsPerPlannedSampleSecond, undefined)
  assert.equal(summarizeSoftwareDecodeChecks([]).completed, 0)
})
test('OptimStream replay preserves explicit same-depth observations but rejects a mixed scoring scope', async () => {
  const eight = { encoder: 'x265', preset: 'medium', quality: 22, measuredBitDepth: 8 }
  const ten = { ...eight, measuredBitDepth: 10 }
  const observation = point => ({ ...point, outputBytes: 80, sampledDurationSeconds: 1,
    encodingDurationMs: 5, vmafMean: 97, vmafP5: 96, cambiMean: 1 })
  const base = { qualityProfile: 'balanced', maximumOutputBytesPerSecond: 200, probeLimit: 2, encodeBudgetMs: 20 }
  const real = await replayOptimStreamBenchmark({ ...base, catalogue: [eight], measurements: [observation(eight)] })
  assert.equal(real.optimStream.best.measuredBitDepth, 8)
  await assert.rejects(() => replayOptimStreamBenchmark({ ...base, catalogue: [eight, ten], measurements: [observation(ten)] }), /cross-depth evidence is not calibrated/)
})

test('uncalibrated output is blocked irrespective of an old winner', async () => {
  const { localEncodeEvidenceBlocker } = await import('./optimization-measure-synthetic.mjs')
  const { optimizationResultExitCode } = await import('./optimization-replay.mjs')
  const block = localEncodeEvidenceBlocker({ metricBasis: { qualityContract: 'uncalibrated' }, selected: { quality: 20 } })
  assert.equal(block.reason, 'missing-independent-native-finalist')
  assert.equal(optimizationResultExitCode({ decision: 'observed-no-qualification', partial: true }), 2)
  assert.equal(optimizationResultExitCode({ decision: 'no-comparable-model-observations' }), 2)
  assert.equal(optimizationResultExitCode({ decision: 'observed-no-qualification', encoding: { status: 'not-qualified' } }), 2)
})

test('terminal no-qualification requires exact exhausted action domain and complete actual nominee block evidence', async()=>{
  await withPolicy(policy=>{
    const metricBasis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',vmafMaximum:100,qualityContract:'uncalibrated',
      colorEvidence:'embedded',rangeEvidence:'embedded'}
    const row={encoder:'x265',preset:'medium',quality:24,metricBasis,
      outputBytes:50,sampledDurationSeconds:1,encodingDurationMs:100,
      vmafMean:91,vmafP5:85,cambiMean:0,incompleteMeasurement:false}
    const domains=['probe','fidelity','qualification','concurrent','model-refinement'].map(kind=>({kind,complete:true,pending:0,priced:0}))
    const economics=evaluateJointActionEconomics({remainingUtility:0,domains})
    const completion=jointSearchCompletion({economics,catalogueExhausted:true,interrupted:false,economicStop:false})
    assert.equal(completion.status,'catalogue-exhausted')
    const projection={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:0}
    const auditPlan={independent:true,windows:[{startSeconds:3,durationSeconds:1},{startSeconds:7,durationSeconds:1}]}
    const input={completion,economics,total:1,resolved:1,partial:false,qualityProfile:'balanced',maximumVideoRate:100,
      spaceSaverProjection:projection,auditPlan,metricBasis}
    const classify=(rows,fields={})=>completedNoQualificationEvidence(policy,{...input,measured:rows,nominationCandidates:rows,
      nominationAdmission:candidate=>policy.optimStreamRecommendationTier(candidate,'balanced',100,projection)!==undefined,...fields})
    const noQuality=classify([row])
    assert.deepEqual(noQuality,{status:'not-started-no-observed-qualifier',reason:'no-observed-quality-gate-pass'})
    const oversize={...row,vmafMean:97,vmafP5:95,outputBytes:110}
    assert.deepEqual(classify([oversize]),{status:'not-started-no-observed-qualifier',reason:'observed-size-or-space-saver-margin-unmet'})
    const lowerNotEnoughSavings={...row,vmafMean:94,vmafP5:90,outputBytes:95}
    assert.equal(classify([lowerNotEnoughSavings])?.reason,'observed-size-or-space-saver-margin-unmet')
    const eligible={...row,vmafMean:97,vmafP5:95}
    assert.equal(classify([eligible]),undefined)
    // A complete independent panel measured both exact blocks and rejected
    // the pooled result; an early observed prefix or missing physical block is not complete.
    const badAudit={...eligible,vmafMean:91,vmafP5:85}
    const {metricBasis:_,...coordinate}=eligible
    const observations=auditPlan.windows.map((window,block)=>({candidate:coordinate,block,status:'observed',
      measurement:{...badAudit,sampleResponseFingerprint:'a'.repeat(64),qualityWindows:[{...window,frames:30}]}}))
    const panel={status:'panel-observed',prefixes:[{blocks:2}],recommendations:[],observations,replacementPool:{keys:[candidateEncodingKey(eligible)]}}
    assert.deepEqual(classify([eligible],{panel}),{status:'no-audited-qualifier',reason:'completed-independent-panel-no-qualifier'})
    for(const incomplete of [
      {panel:{...panel,prefixes:[{blocks:1}]}},
      {panel:{...panel,observations:observations.slice(0,1)}},
      {panel:{...panel,observations:[observations[0],observations[0]]}},
      {panel:{...panel,observations:[observations[0],{...observations[0],block:1}]}},
      {panel:{...panel,observations:[observations[0],{...observations[1],measurement:{...observations[1].measurement,
        qualityWindows:[{...auditPlan.windows[1],frames:0}]}}]}},
      {panel:{...panel,observations:[observations[0],{...observations[1],measurement:{...observations[1].measurement,
        sampleResponseFingerprint:'invalid'}}]}},
      {panel,auditPlan:{...auditPlan,windows:[auditPlan.windows[0],auditPlan.windows[0]]}},
      {panel:{...panel,observations:[observations[0],{...observations[1],status:'insufficient'}]}},
      {panel:{...panel,status:'panel-prefix-observed'}},
      {panel:{...panel,replacementEvents:[{nominated:['missing-replacement']}]}},
      {panel:{...panel,replacementPool:{keys:['unrelated-coordinate']}}},
      {panel,auditPlan:{...auditPlan,independent:false}},
    ])assert.equal(classify([eligible],incomplete),undefined)
    for(const incomplete of [{partial:true},{resolved:0},{completion:jointSearchCompletion({economics,catalogueExhausted:true,interrupted:true})},
      {economics:{...economics,adequate:false}},{maximumVideoRate:undefined},{spaceSaverProjection:undefined}])
      assert.equal(classify([row],incomplete),undefined)
    assert.equal(classify([]),undefined)
    const otherMetric={...row,metricBasis:{...metricBasis,qualityContract:'calibrated'}}
    assert.equal(classify([row,otherMetric]),undefined)
    assert.equal(classify([row],{nominationCandidates:[row,otherMetric]}),undefined)
    assert.equal(classify([eligible],{nominationAdmission:candidate=>
      policy.optimStreamRecommendationTier(candidate,'balanced',100,projection,row)!==undefined}),undefined)
    const report={decision:'observed-no-qualification',searchCompleteness:completion.status,partial:false,jointSearchCompletion:completion,
      acquisitionEconomics:economics,catalogueCoverage:{total:1,resolved:1},scoringEvidence:metricBasis,measurements:[row],
      recommendations:[],recommendationUnavailableReason:noQuality.reason,maximumOutputBytesPerSecond:100,finalistValidation:noQuality}
    assert.equal(optimizationResultExitCode(report),0)
    assert.equal(optimizationResultExitCode({...report,partial:true}),2)
    assert.equal(optimizationResultExitCode({...report,measurements:[{}]}),2)
    assert.equal(optimizationResultExitCode({...report,encoding:{status:'no-verified-output'}}),2)
  })
})

test('ordinary exact terminal inventory derives exhaustion without forecasting or dispatching a candidate', async()=>{
  await withPolicy(async(policy,measurement)=>{
    const metricBasis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',vmafMaximum:100,qualityContract:'uncalibrated',
      colorEvidence:'embedded',rangeEvidence:'embedded'}
    const row={encoder:'x265',preset:'medium',quality:24,metricBasis,outputBytes:50,sampledDurationSeconds:1,
      encodingDurationMs:100,vmafMean:91,vmafP5:85,cambiMean:0,incompleteMeasurement:false}
    const baseWindows=[{startSeconds:0,durationSeconds:1}]
    const auditPlan={independent:true,windows:[{startSeconds:1,durationSeconds:1},{startSeconds:2,durationSeconds:1}]}
    const projection={sourceBytes:300,durationSeconds:3,retainedBytesPerSecond:0}
    const options={...projection,maximumVideoRate:100,candidateKey:candidateEncodingKey,
      comparable:policy.isComparableOptimStreamObservation,qualityBasis:'primary-reference'}
    const admitted=candidate=>policy.optimStreamRecommendationTier(candidate,'balanced',100,projection)!==undefined
    const signal=new AbortController().signal
    const progression=durationMs=>createNestedFidelityProgression({candidateKey:candidateEncodingKey,baseWindows,
      baseScope:optimStreamMeasurementKey(baseWindows),async planNext(previous){
        const request={inputPath:path.resolve('synthetic.mkv'),durationMs,positions:[.5],
          windowSeconds:2*previous[0].durationSeconds,signal,refinement:{previous,reserved:auditPlan.windows}}
        const context=measurement.planNextRefinedTuningWindows(request,1/30)
        const expanded=measurement.planExpandedTuningWindows(request)
        return [[context,'context-extension'],[expanded,'temporal-expansion']].flatMap(([windows,kind])=>
          windows?[{windows,kind,scope:optimStreamMeasurementKey([kind,windows])}]:[])
      }})
    const measureCache=createProgressiveAuditReceiptCache(undefined,undefined,measurement.poolProgressiveAuditCandidate)
    const input={catalogue:[row],resolvedKeys:policy.resolvedOptimizationCoordinateKeys([row]),
      measured:[row],nominationCandidates:[row],nominationAdmission:admitted,
      tuningRecommendationSet:measuredRecommendationSet([row].filter(admitted),options),
      fidelityProgress:progression(3000),qualificationReceipts:measureCache,progressiveBlockCount:2,
      poolBlocks:measurement.poolProgressiveAuditCandidate,probeWallMsByCandidate:new Map([[candidateEncodingKey(row),100]]),
      fidelityOptions:options,metricBasis,concurrentProbes:true,automaticPipeline:true,maxScoreCapacity:1,signal}
    const economics=await ordinaryTerminalActionEconomics(policy,input)
    assert.equal(economics?.reason,'declared-action-domain-exhausted')
    assert.deepEqual(economics.actionDomains,['probe','fidelity','qualification','concurrent','model-refinement'].map(kind=>({
      kind,complete:true,pending:0,priced:0})))
    assert.equal(economics.measuredActionDomains.fidelity.pending,0)
    assert.equal(economics.measuredActionDomains.qualification.pending,0)
    assert.equal(measureCache.settledCount(),0)
    const completion=jointSearchCompletion({economics,catalogueExhausted:true,interrupted:false,economicStop:false})
    assert.deepEqual(completedNoQualificationEvidence(policy,{completion,economics,total:1,resolved:1,partial:false,
      measured:input.measured,nominationCandidates:input.nominationCandidates,nominationAdmission:admitted,
      qualityProfile:'balanced',maximumVideoRate:100,spaceSaverProjection:projection,auditPlan,metricBasis}),
      {status:'not-started-no-observed-qualifier',reason:'no-observed-quality-gate-pass'})
    // A legal temporal expansion, an unresolved new coordinate or an eligible
    // unmeasured independent audit must not be fabricated as an empty domain.
    assert.equal(await ordinaryTerminalActionEconomics(policy,{...input,fidelityProgress:progression(4000)}),undefined)
    assert.equal(await ordinaryTerminalActionEconomics(policy,{...input,resolvedKeys:new Set()}),undefined)
    const high={...row,vmafMean:97,vmafP5:95}
    assert.equal(await ordinaryTerminalActionEconomics(policy,{...input,measured:[high],nominationCandidates:[high],
      tuningRecommendationSet:measuredRecommendationSet([high],options)}),undefined)
    assert.equal(await ordinaryTerminalActionEconomics(policy,{...input,tuningRecommendationSet:undefined}),undefined)
    assert.equal(jointSearchCompletion({economics,catalogueExhausted:true,interrupted:false,economicStop:false,
      blockedReason:'qualified-panel-handoff'}).status,'incomplete')
  },true)
})

test('OptimStream retains measurements across catalogue edits, not measurement edits', () => {
  const scope = ['source-digest', 21, 'hardware-fingerprint', 'ffmpeg-fingerprint', 'vmaf-v1', [150, 754, 1357], '.mkv']
  const oldCatalogue = new Map([['known', ['-cq', '20', '-spatial-aq', '1']]])
  const newCatalogue = new Map([...oldCatalogue, ['new', ['-cq', '19']]])
  const key = optimStreamMeasurementKey(scope)
  const evidence = new Map([[key, { command: optimStreamCommandFingerprint(oldCatalogue.get('known')), p5: 98.52 }]])
  const cached = evidence.get(optimStreamMeasurementKey([...scope]))
  assert.equal(cached.p5, 98.52)
  assert.equal(optimStreamObservationMatches(cached.command, newCatalogue.get('known')), true)
  assert.equal(optimStreamObservationMatches(cached.command, ['-cq', '20', '-spatial-aq', '0']), false)
  assert.equal(optimStreamObservationMatches(undefined, newCatalogue.get('known')), false)
  for (const [i, changed] of [[0, 'other-source'], [1, 22], [2, 'other-driver'], [3, 'other-ffmpeg'], [4, 'hdr'], [5, [1, 2, 3]], [6, '.mp4']]) {
    const altered = [...scope]; altered[i] = changed
    assert.equal(evidence.get(optimStreamMeasurementKey(altered)), undefined)
  }
})


test('held-out forecast replay separates titles and rejects overlapping scene evidence', async () => {
  const { readForecastEvidence, evaluateHeldOutTitles, evaluateFinalHeldOutTitles, bindFinalForecastCapture, calibratePinnedForecastBound } = await import('./optimstream-forecast-replay.mjs')
  const points = [20, 22].map(quality => ({ encoder: 'x265', preset: 'medium', quality }))
  const make = (title, startSeconds) => {
    const sourceIdentity = { sha256: title.repeat(64), bytes: '1000' }
    const measurementScope = String(startSeconds + 1).repeat(64).slice(0, 64)
    const contentSha256 = title.repeat(64)
    const report = { sourceIdentity, contentSha256, measurementScope, maximumOutputBytesPerSecond: 100,
      measurementVersion: 24, measurementFingerprint: 'ffmpeg', hardwareSnapshotFingerprint: 'host',
      grainPolicy: 'preserve', benchmarkCaptureMetric: 'v1', benchmarkCapture: points,
      samplePlan: { durationMs: 10000, sampleDurationSeconds: 1 } }
    const events = [{ event: 'search-start', sourceIdentity, contentSha256, measurementScope,
      model: 'vmaf_v1.0.16_3d0h', windows: [{ startSeconds }] },
      ...points.map(point => ({ event: 'probe-result', phase: 'tuning', point, probeWallMs: 1000,
        scores: [{ ...point, vmafMean: 97, vmafP5: 95, outputBytes: 80, sampledDurationSeconds: 1, encodingDurationMs: 500 }] }))]
    return { title, ...readForecastEvidence(report, events) }
  }
  const captures = ['a', 'b', 'c'].flatMap(title => [make(title, 0), make(title, 2)])
  const result = evaluateHeldOutTitles(captures)
  assert.equal(result.calibration, 'unvalidated')
  assert.equal(result.folds.length, 3)
  assert.equal(result.folds[0].scenes[0].train, 8)
  assert.equal(result.folds[0].scenes[0].test, 2)
  assert.equal(result.folds[0].scenes[0].falseFeasible, 0)
  const firstScene = result.folds[0].scenes[0]
  assert.deepEqual(Object.keys(firstScene.rawAxes), ['mean','p5','bytesPerSecond','encodeSecondsPerSampleSecond'])
  assert.equal(firstScene.rawAxes.mean.count, 2)
  assert.equal(firstScene.rawAxes.p5.count, 2)
  assert.equal(firstScene.rawAxes.encodeSecondsPerSampleSecond.count, 2)
  assert.equal(firstScene.probeCost.count, 2)
  assert.equal(firstScene.fullFourAxisPredictions, 2)
  assert.equal(firstScene.forecastReceipts.length,2)
  assert.ok(firstScene.forecastReceipts.every(row=>['logRate','mean','p5','logEncodeEffort','logProbeEffort'].every(axis=>
    Number.isFinite(row.latentMarginals[axis]?.mean)&&Number.isFinite(row.latentMarginals[axis]?.sd))))
  assert.equal(firstScene.posteriorCovariance.status, 'unavailable')
  assert.equal(firstScene.fourAxisQualification, 'incomplete')
  assert.equal(firstScene.posteriorCovariance.model.observations, 0)
  assert.equal(firstScene.posteriorCovariance.reason, 'no-scored-outcomes')
  assert.equal(firstScene.posteriorCovariance.model.pairedEffortObservations, 0)
  assert.equal(firstScene.posteriorCovariance.model.covarianceAvailable, false)
  const missingMean = structuredClone(captures)
  for (const scene of missingMean.filter(row=>row.title==='a')) for(const row of scene.rows) delete row.point.vmafMean
  const missingMeanResult = evaluateHeldOutTitles(missingMean).folds[0].scenes[0]
  assert.deepEqual(missingMeanResult.rawAxes.mean, {count:0,meanAbsoluteError:null})
  assert.equal(missingMeanResult.fullFourAxisPredictions, 0)
  assert.equal(missingMeanResult.rawAxes.p5.count, 2)
  assert.deepEqual(missingMeanResult.forecastReceipts.map(row=>row.predicted),firstScene.forecastReceipts.map(row=>row.predicted))
  const equalSize = structuredClone(captures)
  for (const scene of equalSize.filter(row => row.title === 'a')) {
    scene.rows[0].point.outputBytes = scene.cap * scene.rows[0].point.sampledDurationSeconds
    scene.rows[1].point.outputBytes = 2 * scene.cap * scene.rows[1].point.sampledDurationSeconds
  }
  const equalResult = evaluateHeldOutTitles(equalSize).folds[0].scenes[0]
  assert.deepEqual(equalResult.observedSizeFeasibility, {positiveSavings:0,equalSize:1,oversized:1})
  assert.equal(equalResult.falseFeasible,1)
  assert.throws(() => evaluateHeldOutTitles([captures[0], captures[0], ...captures.slice(2)]), /disjoint/)
  const filesystemCaptures = structuredClone(captures)
  for (const scene of filesystemCaptures) {
    const identity = { kind: 'filesystem-v1', key: scene.report.sourceIdentity.sha256, bytes: scene.report.sourceIdentity.bytes }
    scene.report.sourceIdentity = identity
    scene.start.sourceIdentity = identity
  }
  assert.equal(evaluateHeldOutTitles(filesystemCaptures).folds.length, 3)
  const duplicateContent = structuredClone(captures)
  for (const scene of duplicateContent.filter(row => row.title === 'b')) {
    scene.report.contentSha256 = 'a'.repeat(64)
    scene.start.contentSha256 = scene.report.contentSha256
  }
  assert.throws(() => evaluateHeldOutTitles(duplicateContent), /distinct content hashes/)
  const mismatchedContent = structuredClone(captures)
  mismatchedContent[0].start.contentSha256 = 'f'.repeat(64)
  assert.throws(() => evaluateHeldOutTitles(mismatchedContent), /distinct content hashes/)
  const missingContent = structuredClone(captures)
  delete missingContent[0].report.contentSha256
  assert.throws(() => evaluateHeldOutTitles(missingContent), /distinct content hashes/)
  const final = ['d', 'e'].flatMap(title => [make(title, 0), make(title, 2)])
  assert.equal(bindFinalForecastCapture({ title: 'd', sourceKey: 'd'.repeat(64) }, final[0]).title, 'd')
  assert.throws(() => bindFinalForecastCapture({ title: 'd', sourceKey: 'a'.repeat(64) }, final[0]), /frozen source key/)
  const finalResult = evaluateFinalHeldOutTitles(captures, final)
  assert.deepEqual(finalResult.folds.map(fold => fold.title), ['d', 'e'])
  assert.ok(finalResult.folds.every(fold => fold.scenes.every(scene => scene.train === 12 && scene.test === 2)))
  assert.throws(() => evaluateFinalHeldOutTitles(captures, captures.slice(0, 2)), /excluded from development/)
  const insufficient = calibratePinnedForecastBound(captures, ['a', 'b'], .05)
  assert.equal(insufficient.status, 'insufficient-independent-titles')
  assert.equal(insufficient.upperResidualP5, null)
  const finite = calibratePinnedForecastBound(captures, ['a', 'b'], .5)
  assert.equal(finite.upperResidualP5, 0)
  assert.equal(finite.productionStoppingAuthorized, false)
  assert.throws(() => calibratePinnedForecastBound(captures, ['a', 'a'], .05), /fixed training/)
})

test('forecast evidence separates size infeasibility from missing and rejected scores', async () => {
  const { readForecastEvidence } = await import('./optimstream-forecast-replay.mjs')
  const points = [20,21,22,23,24].map(quality => ({encoder:'x265',preset:'medium',quality}))
  const report = {maximumOutputBytesPerSecond:100,qualityAcceptance:{evaluated:false}}
  const rows = points.map((point,i)=>({event:'probe-result',phase:'tuning',point,probeWallMs:100,
    scores:[{...point,outputBytes:[80,100,120,70,60][i],sampledDurationSeconds:1,encodingDurationMs:50,vmafP5:95,
      ...(i===3?{incompleteMeasurement:true}:{}),...(i===4?{qualityRejectedReason:'test'}:{})}]}))
  const result=readForecastEvidence(report,rows)
  assert.deepEqual(result.observedSizeFeasibility,{positiveSavings:1,equalSize:1,oversized:1})
  assert.deepEqual(result.excludedEvidence,{scoredReceipts:5,unusable:2,incomplete:1,qualityRejected:1,playbackRejected:0})
  assert.equal(result.qualityAcceptanceEvaluated,false)
  assert.throws(()=>readForecastEvidence(report,[{...rows[0],point:points[1]}]),/coordinate differs/)
})

test('only fingerprint-bound grouped measurement capture admits configured VMAFx without publication or experiments', () => {
  const capture={metric:'v1',groupedQualification:true,positions:[.1],expectedCapabilityFingerprint:'a'.repeat(64),expectedMeasurementFingerprint:'b'.repeat(64)}
  const configuredFrameMetricScorer={}
  const input={capture,configuredFrameMetricScorer}
  assert.doesNotThrow(()=>assertLocalMeasurementMode(input))
  assert.equal(usesMeasurementObservationScope(capture,undefined,false),false)
  for (const change of [{capture:{...capture,groupedQualification:undefined}}, {capture:{...capture,metric:'legacy-audit'}},
    {capture:{...capture,expectedMeasurementFingerprint:undefined}}, {capture:{...capture,positions:[.1,.9]}},
    {experimentalMeasurement:{}}, {output:'out.mkv'}, {output:'out.mkv',anchoredSelection:true}, {qualification:true}, {calibrationPath:'calibration.json'}]) {
    assert.throws(()=>assertLocalMeasurementMode({...input,...change}),/restricted to measurement-only search/)
  }
  assert.doesNotThrow(()=>assertLocalMeasurementMode({configuredFrameMetricScorer}))
  assert.doesNotThrow(()=>assertLocalMeasurementMode({configuredFrameMetricScorer,output:'out.mkv',anchoredSelection:true}))
})

test('explicit grouped capture binds stable filesystem identity and exact digest to both replay receipts', async () => {
  const { groupedCaptureContentSha256 } = await import('./optimization-measure-synthetic.mjs')
  const { readForecastEvidence, evaluateHeldOutTitles } = await import('./optimstream-forecast-replay.mjs')
  const root = mkdtempSync(path.join(os.tmpdir(), 'optimstream-grouped-content-'))
  try {
    const points = [20, 22].map(quality => ({ encoder: 'x265', preset: 'medium', quality }))
    const capture = { metric: 'v1', groupedQualification: true, positions: [0], durationSeconds: 1, points }
    async function evidence(title, payload) {
      const file = path.join(root, title + '.mkv')
      writeFileSync(file, payload)
      const input = statSync(file, { bigint: true })
      const sourceIdentity = await resolveOptimStreamSourceIdentity(file, { expectedStat: input })
      const digest = await groupedCaptureContentSha256(capture, file, sourceIdentity, input, sourceIdentity.key)
      assert.equal(digest, (await hashOptimStreamSourceIdentity(file, input)).sha256)
      assert.equal(await groupedCaptureContentSha256({ ...capture, groupedQualification: undefined }, file, sourceIdentity, input, sourceIdentity.key), undefined)
      await assert.rejects(groupedCaptureContentSha256(capture, file, sourceIdentity, input, 'f'.repeat(64)), /explicitly selected/)
      await assert.rejects(groupedCaptureContentSha256({ ...capture, positions: [0, 1] }, file, sourceIdentity, input, sourceIdentity.key), /single-window/)
      const scenes = [0, 2].map(startSeconds => {
        const measurementScope = optimStreamMeasurementKey([sourceIdentity.key, startSeconds])
        const shared = { sourceIdentity, contentSha256: digest, measurementScope }
        const report = { ...shared, maximumOutputBytesPerSecond: 100, measurementVersion: 24,
          measurementFingerprint: 'ffmpeg', hardwareSnapshotFingerprint: 'host', grainPolicy: 'preserve',
          benchmarkCaptureMetric: 'v1', benchmarkCapture: points, samplePlan: { durationMs: 10000, sampleDurationSeconds: 1 } }
        const events = [{ event: 'search-start', ...shared, model: 'vmaf_v1.0.16_3d0h', windows: [{ startSeconds }] },
          ...points.map(point => ({ event: 'probe-result', phase: 'tuning', point, probeWallMs: 1000,
            scores: [{ ...point, vmafMean: 97, vmafP5: 95, outputBytes: 80, sampledDurationSeconds: 1, encodingDurationMs: 500 }] }))]
        return { title, ...readForecastEvidence(report, events) }
      })
      writeFileSync(file, payload + ' altered')
      await assert.rejects(groupedCaptureContentSha256(capture, file, sourceIdentity, input, sourceIdentity.key), /Source changed/)
      return scenes
    }
    const a = await evidence('a', 'same content'), b = await evidence('b', 'different content'), c = await evidence('c', 'third content')
    assert.equal(evaluateHeldOutTitles([...a, ...b, ...c]).folds.length, 3)
    const alias = await evidence('alias', 'same content')
    assert.throws(() => evaluateHeldOutTitles([...a, ...alias, ...c]), /distinct content hashes/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('real grain diagnostic compares aligned independent noise and self-control with symmetric denoising', {
  skip: process.env.TOTALITY_FFMPEG_SMOKE !== '1' && 'set TOTALITY_FFMPEG_SMOKE=1 for the real FFmpeg smoke',
}, () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'optimstream-structural-vmaf-'))
  const reference = path.join(temp, 'reference.mkv'), encoded = path.join(temp, 'comparison.mkv')
  try {
    for (const [file, seed] of [[reference, 42], [encoded, 43]]) {
      const generated = spawnSync('ffmpeg', ['-v', 'error', '-filter_threads', '1', '-f', 'lavfi', '-i',
        `testsrc2=size=320x1080:rate=4,noise=alls=12:allf=t+u:all_seed=${seed},setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709`,
        '-t', '2', '-pix_fmt', 'yuv420p', '-c:v', 'ffv1', '-threads', '1', file], { encoding: 'utf8', timeout: 30_000 })
      assert.equal(generated.status, 0, generated.stderr)
    }
    const original = readFileSync(reference), comparison = readFileSync(encoded)
    assert.notDeepEqual(original, comparison)
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(temp|tmp|tmpdir)$/i.test(key))),
      TEMP: temp, TMP: temp, TMPDIR: temp }
    const measure = output => {
      const result = runResearch(['--assess-grain', reference, output, '0'], { env, timeout: 150_000 })
      assert.equal(result.status, 0, result.stderr)
      const report = JSON.parse(result.stdout)
      assert.equal(report.evidenceKind, 'grain-vmaf-diagnostic')
      assert.equal(report.frames, 4)
      assert.equal(report.acceptanceEvaluated, false)
      assert.equal(report.matchedGrain, false)
      assert.ok(report.measurementFingerprint)
      assert.deepEqual(report.scores.map(row => row.comparison),
        ['displayed-vs-original', 'displayed-vs-denoised-reference', 'denoised-vs-denoised'])
      assert.ok(report.scores.every(row => Number.isFinite(row.vmafP5) && row.vmafP5 >= 0 && row.vmafP5 <= 100))
      assert.ok(report.residualEnergy.sourceRemoved.normalizedRms.y > 0)
      assert.ok(report.residualEnergy.displayedRemoved.normalizedRms.y > 0)
      return report
    }
    const control = measure(reference)
    assert.ok(control.scores[0].vmafMean >= 99)
    assert.ok(control.scores[2].vmafMean >= 99)
    const noisy = measure(encoded)
    assert.equal(noisy.residualEnergy.synthesized, undefined)
    const auto = runResearch(['--assess-grain', reference, encoded, 'auto'], { env, timeout: 390_000 })
    assert.equal(auto.status, 0, auto.stderr)
    const panel = JSON.parse(auto.stdout)
    assert.equal(panel.evidenceKind, 'multi-scene-grain-vmaf-diagnostic')
    assert.equal(panel.acceptanceEvaluated, false)
    assert.ok(panel.windows.length > 0)
    assert.equal(panel.frames, panel.windows.reduce((total, scene) => total + scene.frames, 0))
    assert.ok(panel.scores.every(row => Number.isFinite(row.worstWindowVmafP5)))
    assert.deepEqual(readFileSync(reference), original)
    assert.deepEqual(readFileSync(encoded), comparison)
    assert.deepEqual(readdirSync(temp).sort(), ['comparison.mkv', 'reference.mkv'])
  } finally { rmSync(temp, { recursive: true, force: true }) }
})

test('offline candidate identity retains the persisted live tuple format', () => {
  const baseline = { encoder: 'x265', preset: 'medium', quality: 20 }
  assert.equal(candidateDeviceKey(baseline), '["x265",null]')
  assert.equal(candidateFamilyKey(baseline), '["x265",null,"medium"]')
  assert.equal(candidateEncodingKey(baseline), '["x265",null,"medium",20]')
  assert.equal(candidateEncodingKey({ ...baseline, gpuId: null }), candidateEncodingKey(baseline))
  const controlled = { encoder: 'nvenc_h265', gpuId: 'gpu:0', preset: 'p5', quality: 22,
    measuredRateControlMode: 'nvenc-hevc-constqp', measuredBitDepth: 10, measuredEncoderControl: 'lookahead-off' }
  assert.deepEqual(JSON.parse(candidateEncodingKey(controlled)),
    ['nvenc_h265', 'gpu:0', 'p5', 22, 'nvenc-hevc-constqp', 10, 'lookahead-off'])
  assert.deepEqual(JSON.parse(candidateFamilyKey(controlled)),
    ['nvenc_h265', 'gpu:0', 'p5', 'nvenc-hevc-constqp', 10, 'lookahead-off'])
  assert.notEqual(candidateEncodingKey(controlled), candidateEncodingKey({ ...controlled, measuredBitDepth: 8 }))
})

test('retained stream policy accounts for fixed bytes once and refuses unsupported mapping', () => {
  const streams = [{ codec_type: 'video', index: 0 }, { codec_type: 'audio', index: 1 },
    { codec_type: 'attachment', index: 2, extradata_size: 100 }]
  const plan = retainedStreamAccounting(streams, '.mkv')
  assert.deepEqual(plan, { timed: [1], fixedBytes: 100 })
  const input = { sourceBytes: 1000, durationMs: 10000, videoIndex: 0, retainedIndexes: plan.timed,
    fixedRetainedBytes: plan.fixedBytes, streamBytes: { 0: 700, 1: 150 } }
  const same = projectRetainedPacketBudget({ ...input, sameContainer: true })
  assert.equal(same.retainedPayloadBytes, 250)
  assert.equal(same.sourceContainerResidualBytes, 50)
  assert.equal(same.effectiveRetainedBytesPerSecond, 30)
  const other = projectRetainedPacketBudget({ ...input, sameContainer: false })
  assert.equal(other.muxEvidence, 'target-mux-overhead-unmeasured')
  assert.equal(resolveTargetMuxPacketBudget(other, { additionalMuxAllowanceBytes: 10 }, input.durationMs).effectiveRetainedBytesPerSecond, 26)
  assert.throws(() => retainedStreamAccounting(streams, '.mp4'), /Unsupported retained stream.*attachment/)
  assert.throws(() => retainedStreamAccounting([{ codec_type: 'data' }], '.mkv'), /Unsupported retained stream.*data/)
  assert.throws(() => retainedStreamAccounting([{ codec_type: 'attachment' }], '.mkv'), /byte count is unavailable/)
  assert.throws(() => retainedAttachmentSignature(streams), /payload hash is unavailable/)
})

test('real PNG attached picture survives canonical MP4 full encode and retained packet verification', {
  skip: process.env.TOTALITY_FFMPEG_SMOKE !== '1' && 'set TOTALITY_FFMPEG_SMOKE=1 for the real FFmpeg smoke',
}, async()=>{
  const temp=mkdtempSync(path.join(os.tmpdir(),'optimstream-png-artwork-'))
  const source=path.join(temp,'source.mp4'),base=path.join(temp,'base.mp4'),cover=path.join(temp,'cover.png'),target=path.join(temp,'encoded.mp4')
  const run=(binary,args)=>{const result=spawnSync(binary,args,{encoding:'utf8',timeout:10000});assert.equal(result.status,0,result.stderr||result.error?.message);return result.stdout}
  const previous=process.env.OPTIMSTREAM_DATA_DIR,previousTotality=process.env.TOTALITY_OPTIMSTREAM_DATA_DIR
  try{
    mkdirSync(path.join(temp,'scratch'))
    process.env.OPTIMSTREAM_DATA_DIR=temp
    delete process.env.TOTALITY_OPTIMSTREAM_DATA_DIR
    run('ffmpeg',['-v','error','-f','lavfi','-i','color=orange:size=32x32','-frames:v','1','-threads','1',cover])
    run('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=160x120:rate=4','-t','2','-c:v','libx264','-threads','1',base])
    run('ffmpeg',['-v','error','-i',base,'-i',cover,'-map','0:V:0','-map','1:v:0','-c','copy','-disposition:v:1','attached_pic',source])
    const original=readFileSync(source)
    await withPolicy(async(_policy,measurement,_eligibility,modules)=>{
      const runner=new measurement.ChildProcessMeasurementRunner(true),inputArgs=['-protocol_whitelist','fd']
      const probe=async file=>{const result=await measurement.runOptimStreamMediaProcess(modules.ffprobe,['-v','error',...inputArgs,'-show_format','-show_streams','-show_data_hash','sha256','-of','json',file]);assert.equal(result.stderr.trim(),'');return JSON.parse(result.stdout)}
      const scan=async(file,metadata)=>modules.packetScanner.scanFFprobePacketMetrics(modules.ffprobe,file,{inputArgs,
        orderedRetainedStreamIndexes:metadata.streams.filter(row=>row.disposition?.attached_pic===1).map(row=>row.index)})
      const metadata=await probe(source),analysis=modules.parser.parseFFprobeOutput(source,metadata)
      const options={encoder:'x265',targetCodec:'hevc',preset:'medium',crf:28,measuredBitDepth:8,optimizationMode:'transcode'}
      const template=modules.command.TranscodeCommandFactory.buildMeasuredCandidateTemplate(options,analysis,'.mp4')
      assert.equal(await modules.fullFileEncoder.encode({binary:modules.ffmpeg,inputPath:source,outputPath:target,template,outputMode:'new',inputArgs,durationMs:analysis.durationMs}),true)
      const staged=await probe(target),sourceMetrics=await scan(source,metadata),outputMetrics=await scan(target,staged)
      const artworkIndex=analysis.embeddedArtwork[0].streamIndex
      const identity=sourceMetrics.orderedRetainedPacketIdentities[artworkIndex]
      assert.equal(identity.packetCount,1);assert.ok(identity.bytes>0)
      const retained=retainedStreamAccounting(metadata.streams,'.mp4')
      const budget=projectRetainedPacketBudget({...sourceMetrics,sourceBytes:original.length,durationMs:analysis.durationMs,
        videoIndex:analysis.video.index,retainedIndexes:[...retained.timed,...retained.artwork],sameContainer:false})
      assert.equal(budget.retainedPayloadBytes,identity.bytes)
      const timingAnalysis=modules.packetScanner.applyPacketMetricsToAnalysis(analysis,sourceMetrics)
      const outputAnalysis=modules.packetScanner.applyPacketMetricsToAnalysis(modules.parser.parseFFprobeOutput(target,staged),outputMetrics)
      const {streamPlan}=await modules.verify.verifyCompletedOutputStreams({sourceAnalysis:analysis,timingAnalysis,outputAnalysis,
        options,params:{encoder:'x265'},runner,binary:modules.ffmpeg,outputPath:target})
      await modules.verify.verifyRetainedPacketPayloads(streamPlan,{metadata,metrics:sourceMetrics},{metadata:staged,metrics:outputMetrics})
      assert.equal(outputAnalysis.embeddedArtwork.length,1)
      assert.deepEqual(readFileSync(source),original)
    },true,{software:true})
  }finally{
    if(previous===undefined)delete process.env.OPTIMSTREAM_DATA_DIR;else process.env.OPTIMSTREAM_DATA_DIR=previous
    if(previousTotality===undefined)delete process.env.TOTALITY_OPTIMSTREAM_DATA_DIR;else process.env.TOTALITY_OPTIMSTREAM_DATA_DIR=previousTotality
    rmSync(temp,{recursive:true,force:true})
  }
})

test('real Matroska attachment survives the canonical full-file encoder mapping', {
  skip: process.env.TOTALITY_FFMPEG_SMOKE !== '1' && 'set TOTALITY_FFMPEG_SMOKE=1 for the real FFmpeg smoke',
}, async () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'optimstream-attachment-'))
  const source = path.join(temp, 'source.mkv')
  const target = path.join(temp, 'encoded.mkv')
  const attachment = path.join(temp, 'notes.txt')
  const run = (binary, args) => {
    const result = spawnSync(binary, args, { encoding: 'utf8', timeout: 30_000 })
    assert.equal(result.status, 0, result.stderr || result.error?.message)
    return result.stdout
  }
  const probe = file => JSON.parse(run('ffprobe',
    ['-v', 'error', '-show_streams', '-show_format', '-show_data_hash', 'sha256', '-of', 'json', file]))
  try {
    writeFileSync(attachment, 'fixed bytes, not a per-window rate')
    run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i',
      'testsrc2=size=64x64:rate=4', '-t', '3', '-c:v', 'ffv1', '-threads', '1', '-attach', attachment,
      '-metadata:s:t:0', 'mimetype=text/plain', source])
    const metadata = probe(source)
    const fixed = retainedStreamAccounting(metadata.streams, '.mkv')
    assert.equal(fixed.fixedBytes, statSync(attachment).size)
    await withPolicy(async (_, __, ___, modules) => {
      const analysis = modules.parser.parseFFprobeOutput(source, metadata)
      const options = { encoder: 'x265', targetCodec: 'hevc', preset: 'ultrafast', crf: 28 }
      const template = modules.command.TranscodeCommandFactory.buildMeasuredCandidateTemplate(options, analysis, '.mkv')
      const progress = []
      assert.equal(await modules.fullFileEncoder.encode({binary:modules.ffmpeg,inputPath:source,outputPath:target,
        template,outputMode:'new',inputArgs:['-protocol_whitelist','fd'],durationMs:analysis.durationMs,
        onProgress:value=>progress.push(value)}),true)
      assert.ok(progress.length > 0)
      assert.ok(progress.every(value=>value.status==='encoding'&&Number.isFinite(value.percent)&&value.percent>=0&&value.percent<=99.9))
      const packetMetrics = await modules.packetScanner.scanFFprobePacketMetrics('ffprobe', source)
      const budget = projectRetainedPacketBudget({ ...packetMetrics, sourceBytes: statSync(source).size,
        durationMs: analysis.durationMs, videoIndex: analysis.video.index, retainedIndexes: fixed.timed,
        fixedRetainedBytes: fixed.fixedBytes, sameContainer: true })
      assert.equal(budget.status, 'observed-packet-budget')
      assert.equal(budget.retainedPayloadBytes, fixed.fixedBytes)
      assert.deepEqual(retainedAttachmentSignature(probe(target).streams), retainedAttachmentSignature(metadata.streams))
    }, true, { software: true })
  } finally { rmSync(temp, { recursive: true, force: true }) }
})


test('real Matroska remux preserves protected audio and selected hearing-impaired subtitles', {
  skip: process.env.TOTALITY_FFMPEG_SMOKE !== '1' && 'set TOTALITY_FFMPEG_SMOKE=1 for the real FFmpeg smoke',
}, async () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'optimstream-disposition-'))
  const source = path.join(temp, 'source.mkv'), target = path.join(temp, 'output.mkv')
  const subtitle = path.join(temp, 'subtitle.srt')
  const run = (binary, args) => {
    const result = spawnSync(binary, args, { encoding: 'utf8', timeout: 30_000 })
    assert.equal(result.status, 0, result.stderr || result.error?.message)
    return result.stdout
  }
  const probe = file => JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]))
  try {
    writeFileSync(subtitle, '1\n00:00:00,000 --> 00:00:01,000\nTest subtitle\n')
    run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=64x64:rate=4:duration=1',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-i', subtitle,
      '-map', '0:v', '-map', '1:a', '-map', '1:a', '-map', '1:a', '-map', '1:a', '-map', '1:a',
      '-map', '2:s', '-map', '2:s', '-c:v', 'ffv1', '-threads', '1', '-c:a', 'pcm_s16le', '-c:s', 'srt',
      '-metadata:s:a:0', 'language=eng', '-disposition:a:0', 'default',
      '-metadata:s:a:1', 'language=fra', '-disposition:a:1', 'comment',
      '-metadata:s:a:2', 'language=fra', '-disposition:a:2', 'visual_impaired+hearing_impaired',
      '-metadata:s:a:3', 'language=fra', '-metadata:s:a:3', 'title=Director commentary', '-disposition:a:3', '0',
      '-metadata:s:a:4', 'language=fra', '-disposition:a:4', '0',
      '-metadata:s:s:0', 'language=eng', '-disposition:s:0', 'hearing_impaired',
      '-metadata:s:s:1', 'language=eng', '-disposition:s:1', 'default', source])
    await withPolicy(async (_, __, ___, modules) => {
      const analysis = modules.parser.parseFFprobeOutput(source, probe(source))
      assert.deepEqual(analysis.audioTracks.map(track => [track.isCommentary, track.isAudioDescription, track.isAccessibility]),
        [[false,false,false],[true,false,false],[false,true,true],[false,false,false],[false,false,false]])
      assert.deepEqual(analysis.subtitleTracks.map(track => [track.isDefault, track.isHearingImpaired]), [[false,true],[true,false]])
      const options = { optimizationMode: 'remux_only', streamSelection: { audio: 'original-and-protected', originalLanguage: 'eng',
        subtitle: 'all', defaultSubtitle: { language: 'eng', hearingImpaired: true } } }
      const template = modules.command.TranscodeCommandFactory.buildCommandTemplate(undefined, options, analysis, '.mkv')
      assert.equal(await modules.fullFileEncoder.encode({ binary: modules.ffmpeg, inputPath: source, outputPath: target,
        template, outputMode: 'new', inputArgs: ['-protocol_whitelist','fd'], durationMs: analysis.durationMs }), true)
      const output = modules.parser.parseFFprobeOutput(target, probe(target))
      const plan = modules.verify.verifyPlannedStreams(analysis, output, options, { encoder: 'copy' })
      assert.deepEqual(plan.audioStreamIndexes, [1,2,3,4])
      assert.equal(plan.defaultSubtitle, 6)
      assert.deepEqual(output.audioTracks.map(track => [track.isCommentary, track.isAudioDescription, track.isAccessibility]),
        [[false,false,false],[true,false,false],[false,true,true],[false,false,false]])
      assert.equal(output.audioTracks[3].title, 'Director commentary')
      assert.deepEqual(output.subtitleTracks.map(track => [track.isDefault, track.isHearingImpaired]), [[true,true],[false,false]])
    }, true, { software: true })
  } finally { rmSync(temp, { recursive: true, force: true }) }
})

test('real low-resolution SDR measurement does not manufacture a calibrated quality contract', {
  skip: process.env.TOTALITY_FFMPEG_SMOKE !== '1' && 'set TOTALITY_FFMPEG_SMOKE=1 for the real FFmpeg smoke',
}, () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'optimstream-uncalibrated-'))
  const source = path.join(temp, 'source.mkv')
  try {
    const generated = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i',
      'testsrc2=size=320x240:rate=8,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
      '-t', '4', '-c:v', 'ffv1', '-threads', '1', source], { encoding: 'utf8', timeout: 30_000 })
    assert.equal(generated.status, 0, generated.stderr)
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(temp|tmp|tmpdir)$/i.test(key))),
      TEMP: temp, TMP: temp, TMPDIR: temp, TOTALITY_USER_DATA_DIR: path.join(temp, 'profile') }
    const result = runResearch(['--measure-file', source, '--timeout-seconds', '30'], { env, timeout: 90_000 })
    assert.ok([0, 2].includes(result.status), result.stderr)
    const report = JSON.parse(result.stdout)
    assert.equal(report.scoringEvidence.qualityContract, 'uncalibrated')
    assert.equal(report.qualityAcceptance.evaluated, false)
    assert.ok(report.measurements.length > 0)
    assert.ok(report.measurements.every(row => row.metricBasis?.qualityContract === 'uncalibrated'))
    assert.notEqual(report.encoding?.status, 'verified-output')
  } finally { rmSync(temp, { recursive: true, force: true }) }
})

test('real standalone discovery deadline returns an unqualified protocol report', {
  skip: process.env.TOTALITY_FFMPEG_SMOKE !== '1' && 'set TOTALITY_FFMPEG_SMOKE=1 for the real FFmpeg smoke',
}, () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'optimstream-discovery-deadline-'))
  const sourcePath = path.join(directory, 'source.mkv')
  try {
    mkdirSync(path.join(directory, 'scratch'))
    const generated = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i',
      'testsrc2=size=320x240:rate=4,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
      '-t', '60', '-c:v', 'ffv1', '-threads', '1', sourcePath], { encoding: 'utf8', timeout: 30_000 })
    assert.equal(generated.status, 0, generated.stderr)
    const result = runStandalone(['--request', '-'], {
      input: JSON.stringify({ protocolVersion: 2, sourcePath, timeoutSeconds: 1 }),
      env: { ...process.env, OPTIMSTREAM_DATA_DIR: directory, TOTALITY_OPTIMSTREAM_DATA_DIR: directory }, timeout: 90_000,
    })
    const envelope = JSON.parse(result.stdout)
    assert.equal(result.status, 2, envelope.error?.message ?? result.error?.message)
    assert.equal(envelope.report.searchCompleteness, 'incomplete')
    assert.equal(envelope.report.recommendationQualification, 'independent-qualification-pending')
    assert.equal(typeof envelope.report.recommendationUnavailableReason, 'string')
    assert.deepEqual(envelope.report.recommendations, [])
    assert.deepEqual(envelope.report.selectionReceipts ?? [], [])
    assert.match(result.stderr, /search-stop: measurement-deadline/)
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('desktop and standalone use the same scope independently of client and solver', () => {
  const input = { sourceSha256: 'a'.repeat(64), measurementVersion: 27, capabilityFingerprint: 'gpu',
    measurementFingerprint: 'ffmpeg', windows: [{ startSeconds: 2, durationSeconds: 1 }], outputExtension: '.mkv',
    grainPolicy: 'preserve', metricBasis: { model: 'vmaf_v1.0.16_3d0h', domain: 'sdr', vmafMaximum: 100,
      qualityContract: 'calibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' } }
  const key = optimStreamMeasurementScope(input)
  assert.equal(key, optimStreamMeasurementKey([input.sourceSha256, input.measurementVersion, input.capabilityFingerprint,
    input.measurementFingerprint, input.metricBasis, input.windows, input.outputExtension]))
  assert.equal(key, optimStreamMeasurementScope({ ...input, client: 'desktop', solver: 'different' }))
  assert.notEqual(key, optimStreamMeasurementScope({ ...input, grainPolicy: 'remove', referenceFilter: 'vaguedenoiser' }))
  assert.notEqual(key, optimStreamMeasurementScope({ ...input, windows: [{ startSeconds: 3, durationSeconds: 1 }] }))
})


test('independent panel re-ranks finalists and never promotes a winner from an incomplete comparison', async () => {
  const metricBasis = { model: 'vmaf_v1.0.16_3d0h', domain: 'sdr', vmafMaximum: 100, qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' }
  const a = { encoder: 'x265', preset: 'medium', quality: 18, metricBasis }
  const b = { ...a, quality: 24 }
  const choices = [{ candidate: a, objectives: ['highest-quality'], qualification: 'diagnostic-only' },
    { candidate: b, objectives: ['balanced', 'smallest-file'], qualification: 'diagnostic-only' }]
  await withPolicy(async policy => {
  const panel = createIndependentFinalistPanel(new AbortController().signal, async point => ({
    candidates: [{ ...point, outputBytes: 50, sampledDurationSeconds: 1, vmafMean: point === a ? 90 : 97,
      vmafP5: point === a ? 85 : 97, cambiMean: point === a ? 1 : 0.5, incompleteMeasurement: false }]
  }))
  const measured = await panel.auditChoices(choices,[a,b])
  const outcome = selectIndependentPanelFinalist(policy,'transparent',100,undefined,measured)
  assert.equal(outcome.status,'validated')
  assert.equal(outcome.winner.quality,24)
  const partial = selectIndependentPanelFinalist(policy,'transparent',100,undefined,{...measured,status:'panel-incomplete'})
  assert.equal(partial.status,'insufficient-validation')
  assert.equal(partial.winner,undefined)
  })
})

test('finalist panel rejects identical but missing metric contracts', async () => {
  const candidate = { encoder: 'x265', preset: 'medium', quality: 18 }
  const panel = createIndependentFinalistPanel(new AbortController().signal, async point => ({
    candidates: [{ ...point, incompleteMeasurement: false }],
  }))
  await assert.rejects(panel.auditChoices([{ candidate, objectives: ['highest-quality'], qualification: 'diagnostic-only' }], [candidate]), /metric contract mismatch/)
})

test('shared finalist qualification preserves incomplete panels and reuses previously measured coordinates', async () => {
  const metricBasis = { model: 'vmaf_v1.0.16_3d0h', domain: 'sdr', vmafMaximum: 100, qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' }
  const a = { encoder: 'x265', preset: 'medium', quality: 18, metricBasis }
  const b = { ...a, quality: 24 }
  await withPolicy(async policy => {
  const calls = []
  const panel = createIndependentFinalistPanel(new AbortController().signal, async point => {
    calls.push(point.quality)
    return { candidates: [{ ...point, outputBytes: point === a ? 150 : 50, sampledDurationSeconds: 1,
      vmafMean: 96, vmafP5: 95, cambiMean: 0, incompleteMeasurement: false }] }
  })
  const diagnostics = await panel.auditChoices([{ candidate: a, objectives: ['highest-quality'], qualification: 'diagnostic-only' }], [a,b])
  const incomplete = await panel.qualify(policy, 'balanced', 100, undefined, { ...diagnostics, status: 'panel-incomplete' },
    () => assert.fail('Incomplete comparison cannot promote a lower-ranked candidate'))
  assert.equal(incomplete.status, 'insufficient-validation')
  const winner = await panel.qualify(policy, 'balanced', 100, undefined, diagnostics, () => [a,b])
  assert.equal(winner.status, 'validated')
  assert.equal(winner.winner.quality, 24)
  assert.deepEqual(calls, [18,24])
  assert.equal(await panel.qualify(policy, 'balanced', 100, undefined, diagnostics, () => undefined), undefined)
  assert.equal((await panel.qualify(policy, 'balanced', 100, undefined, diagnostics, () => [])).status, 'no-audited-qualifier')
  })
})

test('export stage reports completion and rejects a result produced after cancellation', async () => {
  const { runLocalExportStage } = await import('./optimization-measure-synthetic.mjs')
  const events = []
  const trace = (event, details) => events.push({ event, ...details })
  assert.equal(await runLocalExportStage('encoding', new AbortController().signal, trace, async () => 42), 42)
  const timeout = new AbortController()
  const reason = new DOMException('verification deadline', 'TimeoutError')
  await assert.rejects(runLocalExportStage('quality-verification', timeout.signal, trace, async () => {
    timeout.abort(reason)
    return 'late score'
  }), error => error === reason)
  assert.deepEqual(events.map(({ event, stage, status }) => [event, stage, status]), [
    ['export-stage-start', 'encoding', undefined], ['export-stage-end', 'encoding', 'completed'],
    ['export-stage-start', 'quality-verification', undefined], ['export-stage-end', 'quality-verification', 'timed-out'],
  ])
  assert.ok(events.filter(row => row.event === 'export-stage-end').every(row => row.wallMs >= 0))
})

test('export allowances are optional, aggregated across attempts, and respect parent cancellation', async () => {
  const { createExportStageBudget }=await import('./optimization-measure-synthetic.mjs')
  let now=0
  const deadlines=[],events=[]
  const controller=new AbortController()
  const spend=createExportStageBudget({encodeTimeoutMs:2400000,verificationTimeoutMs:null,parentSignal:controller.signal,
    now:()=>now,deadlineSignal:(ms,parent)=>{
      deadlines.push(ms)
      return AbortSignal.any([parent,AbortSignal.timeout(ms)])
    }})
  const trace=(event,details)=>events.push([event,details.stage,details.timeoutMs])
  await assert.rejects(spend('encoding',async()=>{now+=1200000;throw Error('failed candidate')},trace),/failed candidate/)
  assert.equal(await spend('encoding',async()=>{now+=1200000;return 1},trace),1)
  await assert.rejects(spend('encoding',async()=>{throw Error('must not dispatch')},trace),/encoding budget exhausted/)
  assert.equal(await spend('verification',async signal=>{assert.equal(signal,controller.signal);now+=3600000;return 2},trace),2)
  assert.deepEqual(deadlines,[2400000,1200000])
  assert.deepEqual(events,[['export-budget','encoding',2400000],['export-budget','encoding',1200000],['export-budget','verification',null]])
  controller.abort(new Error('caller disconnected'))
  await assert.rejects(spend('verification',async()=>{throw Error('must not dispatch')},trace),/caller disconnected/)
})
test('standalone export timeout options require output and positive bounded integers', () => {
  for (const flag of ['--encode-timeout-seconds', '--verification-timeout-seconds']) {
    const noOutput = runResearch(['--measure-file', path.resolve('fixture.mkv'), flag, '600'])
    assert.notEqual(noOutput.status, 0)
    assert.match(noOutput.stderr, /Export budgets require a qualified encode-selection request/)
    const invalid = runResearch(['--measure-file', path.resolve('fixture.mkv'), '--encode-to', path.resolve('output.mkv'), flag, '0'])
    assert.notEqual(invalid.status, 0)
    assert.match(invalid.stderr, /qualified encode-selection request/)
  }
})

test('solver comparison requires a bounded isolated measurement-only operation', () => {
  const source = path.resolve('fixture.mkv')
  for (const args of [
    ['--compare-solvers'],
    ['--compare-solvers', '--timeout-seconds', '10', '--grain-policy', 'remove'],
    ['--compare-solvers', '--timeout-seconds', '10', '--encode-to', path.resolve('output.mkv')],
  ]) {
    const result = runResearch(['--measure-file', source, ...args])
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /--compare-solvers requires bounded measurement-only search|qualified encode-selection request/)
  }
})

test('live searches reject overrides that restrict the comparison catalogue or solver registry', async () => {
  const input = path.resolve('fixture.mkv')
  const modes = [['--measure-file', input], ['--measure-folder', input],
    ['--measure-file', input, '--compare-solvers', '--timeout-seconds', '10']]
  const overrides = [['--software'], ['--codec', 'hevc'], ['--solver', 'lexicographic'], ['--refresh-capabilities']]
  for (const mode of modes) {
    for (const override of overrides) {
      await assert.rejects(parseMeasurementOptions([...mode, ...override], process.env), /Unknown or repeated measurement option/)
    }
    const result = runResearch([...mode, ...overrides[0]])
    assert.equal(result.status, 1)
    assert.match(result.stderr, /Unknown or repeated measurement option/)
  }
})

test('real comparison shares the full native catalogue and isolates the sampling control', {
  skip: process.env.TOTALITY_FFMPEG_SMOKE !== '1' && 'set TOTALITY_FFMPEG_SMOKE=1 for the real FFmpeg smoke',
}, async () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'optimstream-comparison-'))
  const source = path.join(temp, 'source.mkv')
  try {
    const generated = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i',
      'testsrc2=size=320x240:rate=4,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
      '-t', '60', '-c:v', 'ffv1', '-threads', '1', source], { encoding: 'utf8', timeout: 30_000 })
    assert.equal(generated.status, 0, generated.stderr)
    // Preserve the complete hardware catalogue without the test runner's
    // capture-buffer limit. Status and parsed evidence are still checked.
    const registered = await withPolicy((_, __, ___, modules) => modules.solver.optimizationSolverKinds, true, { software: true })
    const armCount=registered.length+1+Number(registered.includes('anchored-replacement-experimental'))
    mkdirSync(path.join(temp,'scratch'))
    const stdoutPath = path.join(temp, 'comparison.json'), stderrPath = path.join(temp, 'comparison.stderr.log')
    const stdout = openSync(stdoutPath, 'wx')
    let result
    try {
      const stderr = openSync(stderrPath, 'wx')
      try {
        result = runResearch(['--measure-file', source, '--compare-solvers', '--timeout-seconds', '3'],
          { env: { ...process.env, TOTALITY_USER_DATA_DIR: temp, TEMP: temp, TMP: temp, TMPDIR: temp,
              OPTIMSTREAM_DATA_DIR:temp,TOTALITY_OPTIMSTREAM_DATA_DIR:temp },
            // Each arm performs native preflight and teardown outside its search clock.
            timeout: armCount*30_000, stdio: ['ignore', stdout, stderr] })
      } finally { closeSync(stderr) }
    } finally { closeSync(stdout) }
    assert.ok([0, 2].includes(result.status), result.error?.message ?? readFileSync(stderrPath, 'utf8'))
    const comparison = JSON.parse(readFileSync(stdoutPath, 'utf8'))
    assert.equal(comparison.failure, undefined)
    assert.equal(comparison.sourceHashReads, 0)
    assert.match(comparison.catalogueKey, /^[a-f0-9]{64}$/)
    const native = comparison.results.filter(row => row.sampling === 'native')
    assert.deepEqual(native.map(row => row.solverKind), registered)
    assert.equal(new Set(native.map(row => row.report.measurementScope)).size, 1)
    assert.match(native[0].report.measurementCache.seedKey, /^[a-f0-9]{64}$/)
    for (const { report } of native) {
      const { saved, ...seedCache } = report.measurementCache
      const { saved: _firstSaved, ...firstSeedCache } = native[0].report.measurementCache
      assert.deepEqual(seedCache, firstSeedCache)
      assert.equal(saved, report.measurements.filter(row => row.incompleteMeasurement === false &&
        !row.qualityRejectedReason && !row.playbackBlockers?.length && row.metricBasis).length - seedCache.reused)
    }
    assert.deepEqual(comparison.results.filter(row => row.sampling === 'equal-gap').map(row => row.solverKind), ['current-adaptive'])
    assert.deepEqual(comparison.results.filter(row => row.sampling === 'content-aware').map(row => row.solverKind),
      registered.includes('anchored-replacement-experimental') ? ['anchored-replacement-experimental'] : [])
    for (const { solverKind, report } of comparison.results) {
      assert.equal(report.solverKind, solverKind)
      assert.equal(report.searchBudgetMs, 3000)
      assert.equal(report.encoderPolicy, 'automatic')
      assert.deepEqual(report.targetCodecs.toSorted(), ['av1', 'hevc'])
      assert.equal(report.catalogueCoverage.total, native[0].report.catalogueCoverage.total)
      assert.match(report.catalogueCoverage.catalogueDigest,/^[a-f0-9]{64}$/)
      assert.equal(report.catalogueCoverage.catalogueDigest,native[0].report.catalogueCoverage.catalogueDigest)
    }
  } finally { rmSync(temp, { recursive: true, force: true }) }
})

test('public identity request uses the canonical resolver without media probing', async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'optimstream-identify-'))
  try {
    const sourcePath = path.join(directory, 'not-a-video.bin')
    writeFileSync(sourcePath, 'identity only')
    const request = { protocolVersion: 2, operation: 'identify-source', sourcePath }
    const first = runStandalone(['--request', '-'], { input: JSON.stringify(request) })
    assert.equal(first.status, 0, first.stderr)
    const sourceIdentity = await resolveOptimStreamSourceIdentity(sourcePath)
    assert.deepEqual(JSON.parse(first.stdout), { protocolVersion: 2, operation: 'identify-source', sourceIdentity })
    const bound = { ...request, expectedSourceKey: sourceIdentity.key }
    const second = runStandalone(['--request', '-'], { input: JSON.stringify(bound) })
    assert.equal(second.status, 0, second.stderr)
    assert.deepEqual(JSON.parse(second.stdout).sourceIdentity, sourceIdentity)
    writeFileSync(sourcePath, 'changed file size')
    const stale = runStandalone(['--request', '-'], { input: JSON.stringify(bound) })
    assert.equal(stale.status, 1, stale.stderr)
    const receipt = requestErrorEnvelope.parse(JSON.parse(stale.stdout))
    assert.equal(receipt.operation, 'identify-source')
    assert.equal(receipt.error.kind, 'request-failed')
    assert.match(JSON.parse(stale.stdout).error.message, /Source filesystem identity mismatch/)
    assert.deepEqual(readdirSync(directory), ['not-a-video.bin'])
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('obsolete anchored CLI flag fails explicitly before media execution', async () => {
  const input=path.resolve('fixture.mkv')
  const fileArgs=['--measure-file',input,'--anchored-search']
  const conflicts=[
    ['--encode-to',path.resolve('output.mkv')],
    ['--compare-solvers','--timeout-seconds','10'],
    ['--replay-seed-only'],
    ['--expected-source-key','a'.repeat(64)]
  ]
  for(const conflicting of conflicts){
    await assert.rejects(parseMeasurementOptions([...fileArgs,...conflicting],process.env),/--anchored-search is obsolete/)
  }
  const legacyEnv={...process.env,TOTALITY_OPTIMSTREAM_ADAPTIVE_QUALIFICATION:'1'}
  const folderArgs=['--measure-folder',path.dirname(input),'--anchored-search']
  await assert.rejects(parseMeasurementOptions(fileArgs,legacyEnv),/--anchored-search is obsolete/)
  await assert.rejects(parseMeasurementOptions(folderArgs,process.env),/--anchored-search is obsolete/)
  for(const [args,options] of [[ [...fileArgs,...conflicts[0]], {} ], [fileArgs,{env:legacyEnv}], [folderArgs,{}]]){
    const result=runResearch(args,options)
    assert.notEqual(result.status,0)
    assert.match(result.stderr,/--anchored-search is obsolete/)
  }
})

test('explicit context study retains isolation and refuses output or ordinary source-key scope',()=>{
  const input=path.resolve('fixture.mkv')
  for(const conflict of [
    ['--encode-to',path.resolve('output.mkv')],
    ['--expected-source-key','a'.repeat(64)],
  ]){
    const result=runResearch(['--measure-file',input,'--capture-context-evidence','--timeout-seconds','10',...conflict])
    assert.notEqual(result.status,0)
    assert.match(result.stderr,/Explicit anchored studies require isolated nonpublishing measurement|qualified encode-selection request/)
  }
})

test('selected audited winner remains export-admissible when its earlier tuning estimate is oversized',async()=>{
  const {localEncodeEvidenceBlocker}=await import('./optimization-measure-synthetic.mjs')
  await withPolicy(policy=>{
    // Trace-shaped physical observations from the same selected NVENC point.
    const tuning={encoder:'nvenc_h265',preset:'p1',quality:19,measuredBitDepth:8,
      measuredEncoderControl:'lookahead-16',outputBytes:718151,sampledDurationSeconds:3.0029991,
      vmafMean:96.700735,vmafP5:95.561182,cambiMean:0,incompleteMeasurement:false,playbackBlockers:[]}
    const audit={...tuning,outputBytes:469611,vmafMean:96.753824,vmafP5:96.215801}
    const cap=187367.48125679622
    assert.throws(()=>policy.selectMeasuredCandidate('balanced',[tuning],cap),
      error=>error instanceof policy.MeasuredQualityError&&error.decisionStatus==='no_positive_savings')
    assert.equal(policy.selectMeasuredCandidate('balanced',[audit],cap),audit)
    const validation={status:'validated',winner:audit,observations:[{candidate:tuning,status:'passed',measurement:audit}]}
    const base={selected:audit,requiresIndependentValidation:true,validation,partialSearch:false,
      maximumOutputBytesPerSecond:cap,finalOutputPlan:{independent:true}}
    assert.equal(localEncodeEvidenceBlocker(base),undefined)
    assert.equal(localEncodeEvidenceBlocker({...base,selected:tuning}).reason,'insufficient-validation')
    assert.equal(localEncodeEvidenceBlocker({...base,validation:undefined}).reason,'insufficient-validation')
    assert.equal(localEncodeEvidenceBlocker({...base,priorRejection:{identity:'exact-rejection'}}).reason,'exact-prior-output-quality-rejected')
  })
})
test('selected execution binds source, exact stored outcomes, tools and independent geometry',()=>{
  const h='a'.repeat(64),receipt={version:1,qualification:'independently-measured-relative-recommendation',
    sourceKey:h,measurementScope:h,auditScope:h,measurementVersion:33,searchVersion:76,
    capabilityFingerprint:h,measurementFingerprint:h,candidateKey:'candidate',commandFingerprint:h,
    qualityProfile:'balanced',grainPolicy:'preserve',outputContainer:'mkv',encoderPolicy:'automatic',
    samplePositions:[.1,.9],sampleDurationSeconds:1,tuningResponseFingerprint:h,auditResponseFingerprint:h,
    auditPlan:{independent:true,positions:[.5],windows:[{startSeconds:4,durationSeconds:1}],overlaps:[]}}
  assert.equal(validateSelectionBindings(receipt,receipt),true)
  const grainRemoval={backend:'vulkan-nlmeans',gpuId:'gpu',strength:1,patchSize:7,researchSize:15,parallelism:8,
    deviceName:'device',deviceUuid:'uuid',vendorId:'10de',deviceId:'abcd',driverVersion:'driver',pixelFormat:'yuv420p10le',ffmpegFingerprint:h}
  const gpuReceipt={...receipt,grainPolicy:'remove',grainRemoval}
  assert.throws(()=>validateSelectionBindings(gpuReceipt,gpuReceipt),/Retired GPU grain transform/)
  const lower={...receipt,qualification:'audited-staging-recommendation',qualificationScope:h,qualificationObservationFingerprint:h,recommendationTier:'space-saver',minimumSavingsFraction:.1}
  assert.equal(validateSelectionBindings(lower,lower),true)
  assert.throws(()=>validateSelectionBindings(lower,{...lower,minimumSavingsFraction:.09}),/minimumSavingsFraction/)
  assert.throws(()=>validateSelectionBindings(lower,{...lower,recommendationTier:undefined}),/recommendationTier/)
  for(const field of ['sourceKey','measurementScope','auditScope','capabilityFingerprint','measurementFingerprint','candidateKey','commandFingerprint',
    'tuningResponseFingerprint','auditResponseFingerprint','grainPolicy','outputContainer','qualityProfile','searchVersion','measurementVersion'])
    assert.throws(()=>validateSelectionBindings(receipt,{...receipt,[field]:'changed'}),/selection/i)
  assert.throws(()=>validateSelectionBindings(receipt,{...receipt,auditPlan:{...receipt.auditPlan,independent:false}}),/audit plan/)
  assert.throws(()=>validateSelectionBindings(receipt,{...receipt,samplePositions:[.2]}),/sampling/)
  assert.throws(()=>validateSelectionBindings({...receipt,qualification:'provisional'},receipt),/Unsupported/)
  assert.throws(()=>validateSelectionBindings(receipt,{...receipt,auditResponseFingerprint:undefined}),/authoritative/)
})

test('exact prior completed output rejection blocks only identical staged execution and tier',async()=>{
  const {exactRejectedOutput,localEncodeEvidenceBlocker}=await import('./optimization-measure-synthetic.mjs')
  const {selectionApprovalBinding}=await import('../src/main/services/OptimizationFinalistValidation.mjs')
  await withPolicy(policy=>{
    const h='a'.repeat(64),other='b'.repeat(64)
    const basis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',vmafMaximum:100,
      qualityContract:'uncalibrated',colorEvidence:'embedded',rangeEvidence:'embedded'}
    const candidate={encoder:'qsv_h265',preset:'veryfast',quality:16,outputBytes:100, sampledDurationSeconds:3,
      vmafMean:95.834007,vmafP5:95.050864,cambiMean:0,metricBasis:basis,incompleteMeasurement:false,playbackBlockers:[]}
    const approval={version:1,qualification:'audited-staging-recommendation',qualificationScope:h,
      qualificationObservationFingerprint:h,sourceKey:h,measurementScope:h,auditScope:h,measurementVersion:38,searchVersion:104,
      capabilityFingerprint:h,measurementFingerprint:h,candidateKey:'candidate',commandFingerprint:h,
      qualityProfile:'balanced',grainPolicy:'preserve',outputContainer:'mkv',targetCodec:'hevc',encoderPolicy:'hardware',gpuId:'qsv',
      samplePositions:[.1,.9],sampleDurationSeconds:1,tuningResponseFingerprint:h,auditResponseFingerprint:h,
      auditPlan:{independent:true,positions:[.5],windows:[{startSeconds:4,durationSeconds:1}],overlaps:[]}}
    const current={...approval,searchVersion:105,qualificationScope:other}
    assert.notDeepEqual(selectionApprovalBinding(current),selectionApprovalBinding(approval))
    const plan={independent:true,windows:[{startSeconds:8,durationSeconds:1}]}
    const observed={coverage:'held-out-windows',metricBasis:basis,windows:[{...plan.windows[0],frames:30}],
      frameCount:30,vmafMean:94.093314,vmafP5:92.467092,cambiMean:0}
    const feedback={identity:other,stage:'primary',completeness:'matched-quality-only',outputObservation:observed}
    const rejected=[{feedback,approval}]
    assert.equal(exactRejectedOutput(policy,candidate,current,plan,rejected),feedback)
    assert.deepEqual(localEncodeEvidenceBlocker({priorRejection:feedback}),{
      reason:'exact-prior-output-quality-rejected',rejectedOutputFeedbackIdentity:other})
    for(const field of ['sourceKey','measurementScope','auditScope','capabilityFingerprint','measurementFingerprint',
      'commandFingerprint','candidateKey','tuningResponseFingerprint','auditResponseFingerprint','qualificationObservationFingerprint'])
      assert.equal(exactRejectedOutput(policy,candidate,{...current,[field]:other},plan,rejected),undefined,field)
    assert.equal(exactRejectedOutput(policy,candidate,{...current,auditPlan:{...current.auditPlan,windows:[{startSeconds:5,durationSeconds:1}]}},plan,rejected),undefined)
    assert.equal(exactRejectedOutput(policy,candidate,{...current,recommendationTier:'space-saver',minimumSavingsFraction:.1},plan,rejected),undefined)
    assert.equal(exactRejectedOutput(policy,candidate,current,{...plan,windows:[{startSeconds:9,durationSeconds:1}]},rejected),undefined)
    assert.equal(exactRejectedOutput(policy,candidate,current,plan,[{approval,feedback:{...feedback,outputObservation:{...observed,vmafMean:96}}}]),undefined)
    assert.equal(exactRejectedOutput(policy,candidate,current,plan,[{approval,feedback:{...feedback,outputObservation:undefined}}]),undefined)
  })
})

test('native cache paths use the platform conventions and absolute XDG roots', () => {
  assert.equal(nativeOptimStreamCacheDirectory('win32', { LOCALAPPDATA: 'C:\\local' }, 'C:\\home'), 'C:\\local\\OptimStream\\Cache')
  assert.equal(nativeOptimStreamCacheDirectory('darwin', {}, '/Users/test'), '/Users/test/Library/Caches/OptimStream')
  assert.equal(nativeOptimStreamCacheDirectory('linux', { XDG_CACHE_HOME: '/cache' }, '/home/test'), '/cache/optimstream')
  assert.equal(nativeOptimStreamCacheDirectory('linux', { XDG_CACHE_HOME: 'relative' }, '/home/test'), '/home/test/.cache/optimstream')
})

test('one cache root is resolved without losing legacy observations or silently splitting knowledge', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'optimstream-cache-root-'))
  const legacy = path.join(root, 'totality'), profile = path.join(root, 'totality-dev'), native = path.join(root, 'optimstream')
  const database = 'optimstream-observations.sqlite3'
  const previous = process.env.TOTALITY_OPTIMSTREAM_DATA_DIR
  const previousNative = process.env.OPTIMSTREAM_DATA_DIR
  try {
    delete process.env.OPTIMSTREAM_DATA_DIR
    delete process.env.TOTALITY_OPTIMSTREAM_DATA_DIR
    assert.deepEqual(resolveOptimStreamStorage(legacy, profile, native), { directory: native, ownership: 'native' })
    mkdirSync(profile)
    writeFileSync(path.join(profile, database), 'existing')
    assert.deepEqual(resolveOptimStreamStorage(legacy, profile, native), { directory: profile, ownership: 'legacy' })
    mkdirSync(legacy)
    writeFileSync(path.join(legacy, database), 'another legacy store')
    assert.throws(() => resolveOptimStreamStorage(legacy, profile, native), /cache conflict/)
    rmSync(legacy, { recursive: true })
    mkdirSync(native)
    writeFileSync(path.join(native, database), 'other')
    assert.throws(() => resolveOptimStreamStorage(legacy, profile, native), /cache conflict/)
    process.env.TOTALITY_OPTIMSTREAM_DATA_DIR = profile
    assert.deepEqual(resolveOptimStreamStorage(legacy, profile, native), { directory: profile, ownership: 'explicit' })
    assert.equal(readFileSync(path.join(profile, database), 'utf8'), 'existing')
    assert.equal(readFileSync(path.join(native, database), 'utf8'), 'other')
    process.env.OPTIMSTREAM_DATA_DIR = profile
    assert.deepEqual(resolveOptimStreamStorage(legacy, profile, native), { directory: profile, ownership: 'explicit' })
    process.env.OPTIMSTREAM_DATA_DIR = native
    assert.throws(() => resolveOptimStreamStorage(legacy, profile, native), /Conflicting OptimStream data directory bindings/)
    delete process.env.TOTALITY_OPTIMSTREAM_DATA_DIR
    assert.deepEqual(resolveOptimStreamStorage(legacy, profile, native), { directory: native, ownership: 'explicit' })
    process.env.OPTIMSTREAM_DATA_DIR = 'relative'
    assert.throws(() => resolveOptimStreamStorage(legacy, profile, native), /absolute local directory/)
    delete process.env.OPTIMSTREAM_DATA_DIR
    delete process.env.TOTALITY_OPTIMSTREAM_DATA_DIR
    rmSync(native, { recursive: true })
    rmSync(profile, { recursive: true })
    mkdirSync(profile)
    writeFileSync(path.join(profile, 'observations-' + 'a'.repeat(64) + '.json'), 'historical')
    assert.deepEqual(resolveOptimStreamStorage(legacy, profile, native), { directory: profile, ownership: 'legacy' })
  } finally {
    if (previousNative === undefined) delete process.env.OPTIMSTREAM_DATA_DIR
    else process.env.OPTIMSTREAM_DATA_DIR = previousNative
    if (previous === undefined) delete process.env.TOTALITY_OPTIMSTREAM_DATA_DIR
    else process.env.TOTALITY_OPTIMSTREAM_DATA_DIR = previous
    rmSync(root, { recursive: true, force: true })
  }
})


test('complete packet accounting resolves missing retained metadata and distinguishes target mux evidence',()=>{
  const args={sourceBytes:1000,durationMs:10000,videoIndex:0,retainedIndexes:[1,2],streamBytes:{0:700,1:200},sameContainer:true}
  const measured=projectRetainedPacketBudget(args)
  assert.equal(measured.retainedPayloadBytes,200)
  assert.equal(measured.sourceContainerResidualBytes,100)
  assert.equal(measured.additionalMuxAllowanceBytes,100)
  assert.equal(measured.effectiveRetainedBytesPerSecond,30)
  const different=projectRetainedPacketBudget({...args,sameContainer:false})
  assert.equal(different.effectiveRetainedBytesPerSecond,20)
  assert.equal(different.additionalMuxAllowanceBytes,undefined)
  assert.equal(different.muxEvidence,'target-mux-overhead-unmeasured')
  assert.equal(projectRetainedPacketBudget({...args,incompleteStreamIndexes:[2]}).status,'insufficient-packet-bytes')
  const compressed=projectRetainedPacketBudget({...args,streamBytes:{0:900,1:200}})
  assert.equal(compressed.status,'target-mux-measurement-required')
  assert.equal(compressed.effectiveRetainedBytesPerSecond,undefined)
  assert.equal(compressed.sourceContainerResidualBytes,undefined)
  assert.equal(compressed.muxEvidence,'target-mux-overhead-unmeasured')
  assert.equal(compressed.sourcePacketBytes,1100)
  assert.equal(projectRetainedPacketBudget({...args,streamBytes:{0:700,1:200,3:1}}).status,'incompatible-packet-stream-domain')
  const selected=projectRetainedPacketBudget({...args,retainedIndexes:[1,2],sourceStreamIndexes:[1,2,3],
    streamBytes:{0:600,1:200,3:150},sameContainer:true})
  assert.equal(selected.retainedPayloadBytes,200)
  assert.equal(selected.sourceContainerResidualBytes,50)
  assert.equal(selected.effectiveRetainedBytesPerSecond,25)
  assert.equal(projectRetainedPacketBudget({...args,retainedIndexes:[1],sourceStreamIndexes:[1,2,3],
    streamBytes:{0:600,1:200,3:150},incompleteStreamIndexes:[3]}).status,'insufficient-packet-bytes')
  assert.equal(projectRetainedPacketBudget({...args,retainedIndexes:[1,4],sourceStreamIndexes:[1,2,3],
    streamBytes:{0:600,1:200,3:150}}).status,'incompatible-packet-stream-domain')
})


test('selected execution reports measured or censored size rejection, not an unrelated failure', () => {
  const reason = new Error('Output does not save bytes')
  const active = new AbortController()
  const timings = { encoding: 12 }
  for (const censored of [true, false]) {
    const evidence = { reason, censored, bytes: 1234 }
    const encoding = selectedOutputSizeRejection(reason, evidence, timings, active.signal)
    assert.deepEqual(encoding, { status: 'no-verified-output', reason: reason.message, stageTimesMs: timings,
      ...(censored ? { lowerBoundBytes: 1234 } : { actualOutputBytes: 1234 }) })
    assert.equal(optimizationResultExitCode({ encoding }), 2)
    assert.equal(selectedOutputSizeRejection(new Error(reason.message), evidence, timings, active.signal), undefined)
  }
  active.abort()
  assert.equal(selectedOutputSizeRejection(reason, { reason, bytes: 1234 }, timings, active.signal), undefined)
})

test('matched output regression preserves measured bytes, timing and limited absolute quality evidence', () => {
  const quality = {
    metricBasis: { model: 'vmaf_v1.0.16_3d0h', domain: 'sdr', qualityContract: 'uncalibrated' },
    windows: [{ startSeconds: 20, durationSeconds: 1, frames: 24 }],
    primary: { frames: 24, approvedMean: 90, approvedP5: 85, outputMean: 89.9, outputP5: 85.1 },
    pooledDenoised: { frames: 24, approvedMean: 93, approvedP5: 89, outputMean: 92.9, outputP5: 89.1 },
  }
  const error = Object.assign(new Error('Matched mean regressed'), { stage: 'primary', evidence: quality })
  const stageTimesMs = { encoding: 120, 'quality-verification': 15 }
  const rejection = matchedOutputQualityRejection(error, 1000, 500, stageTimesMs)
  const encoding = JSON.parse(JSON.stringify({ status: 'no-verified-output', ...rejection }))
  assert.deepEqual(encoding, {
    status: 'no-verified-output', reason: error.message, stage: 'primary', sourceBytes: 1000, actualOutputBytes: 500,
    stageTimesMs, completeness: 'matched-quality-only', quality,
  })
  assert.equal(optimizationResultExitCode({ encoding }), 2)
  stageTimesMs.encoding = 999
  assert.equal(rejection.stageTimesMs.encoding, 120)
  const withoutMatchedEvidence = matchedOutputQualityRejection({ message: error.message, stage: 'structural' }, 1000, 500, stageTimesMs)
  assert.equal(withoutMatchedEvidence.quality, undefined)
  assert.equal(withoutMatchedEvidence.completeness, undefined)
})

test('cross-container packets cannot qualify a size ceiling without matched target mux evidence', () => {
  const packet = { sourceBytes: 1000, durationMs: 10000, videoIndex: 0, retainedIndexes: [1], sameContainer: false }
  for (const videoBytes of [700, 900]) {
    const budget = projectRetainedPacketBudget({ ...packet, streamBytes: { 0: videoBytes, 1: 200 } })
    for (const reason of [undefined, 'target-mux-incompatible-stream']) {
      const unresolved = resolveTargetMuxPacketBudget(budget, undefined, packet.durationMs, reason)
      assert.equal(unresolved.status, 'target-mux-measurement-required')
      assert.equal(unresolved.muxProjectionReason, reason ?? 'unmatched-packet-sample')
      assert.equal(unresolved.retainedPayloadBytes, 200)
      const missing=projectedVideoRateCeiling(packet.sourceBytes, packet.durationMs, unresolved.effectiveRetainedBytesPerSecond)
      assert.equal(missing, undefined)
      assert.equal(ordinaryStagingSizeAuthorityBlock(true,undefined,missing),'missing-measured-positive-video-budget')
      assert.equal(ordinaryStagingSizeAuthorityBlock(false,undefined,missing),undefined)
    }
    const matched = resolveTargetMuxPacketBudget(budget, { additionalMuxAllowanceBytes: 50 }, packet.durationMs)
    assert.equal(matched.status, 'observed-packet-budget')
    const ceiling=projectedVideoRateCeiling(packet.sourceBytes, packet.durationMs, matched.effectiveRetainedBytesPerSecond)
    assert.equal(ceiling, 75)
    assert.equal(ordinaryStagingSizeAuthorityBlock(true,undefined,ceiling),undefined)
    assert.equal(ordinaryStagingSizeAuthorityBlock(true,undefined,0),'missing-measured-positive-video-budget')
  }
})

test('matched target mux overhead charges only the additional packet-container residual',()=>{
  const plannedTimedStreams=[{index:0,codecType:'video',codecName:'h264'},{index:1,codecType:'audio',codecName:'ac3'}]
  // Deterministic packet fixture; not claimed as the captured media's raw
  // packet hashes. Use the actual scanner for order and timing identities.
  const packets=[{bytes:40,pts:0,dts:-500,duration:500,content:'frame-a'},
    {bytes:60,pts:500,dts:0,duration:500,content:'frame-b'}]
  const clip=(bytes,records,{offset=0,audio=0}={})=>{
    const acc=new StreamByteAccumulator(undefined,0)
    const lines=records.map(p=>'packet|stream_index=0|size='+p.bytes+'|pts='+(p.pts+offset)+
      '|dts='+(p.dts===undefined?'N/A':p.dts+offset)+'|duration='+p.duration+
      '|duration_time='+(p.duration/1000)+(p.sideData?'|side_data':'')+'|data_hash=SHA256:'+createHash('sha256').update(p.content).digest('hex'))
    if(audio)lines.push('packet|stream_index=1|size='+audio+'|pts='+offset+'|duration=1000|duration_time=1')
    acc.write(lines.join('\n'))
    const metrics=acc.finishWithBitrate()
    return {bytes,streamBytes:metrics.streamBytes,incompleteStreamIndexes:metrics.incompleteStreamIndexes??[],
      videoStartTicks:offset,videoDurationTicks:metrics.streamDurationTicks?.[0],videoTimeBase:'1/1000',
      orderedVideoPacketIdentity:metrics.orderedVideoPacketIdentity,timedStreams:audio?plannedTimedStreams:plannedTimedStreams.slice(0,1)}
  }
  const videoOnly=clip(110,packets),withRetained=clip(145,packets,{audio:20})
  const pair={durationSeconds:1,inclusionProbability:1,plannedTimedStreams,videoOnly,withRetained}
  assert.equal(estimateIncrementalMuxOverhead([pair],10).additionalMuxAllowanceBytes,150)
  // Static artwork packet payload is charged once for the source, not multiplied by sample rate.
  const art={index:2,codecType:'artwork',codecName:'png',packetCount:1,bytes:122,contentSha256:'7d7710898e4ea89842a32988c8fc22c43df57b22b4d9327009b5342e4b253e7f'}
  const artPair={...pair,plannedArtworkStreams:[art],withRetained:{...withRetained,bytes:267,streamBytes:{...withRetained.streamBytes,2:122},artworkStreams:[art]}}
  const artProjection=estimateIncrementalMuxOverhead([artPair],10,undefined,plannedTimedStreams,[art])
  assert.equal(artProjection.additionalMuxAllowanceBytes,150)
  const fixedSource=projectRetainedPacketBudget({sourceBytes:1000,durationMs:10000,videoIndex:0,retainedIndexes:[1,2],streamBytes:{0:700,1:100,2:122},sameContainer:false})
  assert.equal(fixedSource.retainedPayloadBytes,222)
  assert.equal(resolveTargetMuxPacketBudget(fixedSource,artProjection,10000).effectiveRetainedBytesPerSecond,37.2)
  assert.equal(estimateIncrementalMuxOverhead([{...artPair,withRetained:{...artPair.withRetained,artworkStreams:[{...art,contentSha256:'a'.repeat(64)}]}}],10,undefined,plannedTimedStreams,[art]),undefined)

  const second={...pair,inclusionProbability:.5,withRetained:{...withRetained,bytes:130}}
  assert.equal(estimateIncrementalMuxOverhead([pair,second],10).additionalMuxAllowanceBytes,50)
  const extended=packets.map(p=>({...p,pts:p.pts*5,dts:p.dts*5,duration:p.duration*5}))
  const longer={...pair,videoOnly:clip(110,extended),withRetained:clip(145,extended,{audio:20})}
  assert.equal(estimateIncrementalMuxOverhead([longer],10).additionalMuxAllowanceBytes,30)
  assert.equal(estimateIncrementalMuxOverhead([{...pair,withRetained:{...withRetained,videoDurationTicks:999}}],10),undefined)
  let witness
  const mismatched={...pair,withRetained:{...withRetained,videoStartTicks:1}}
  assert.equal(estimateIncrementalMuxOverhead([pair,mismatched],10,value=>{witness=value}),undefined)
  assert.deepEqual(witness,{reason:'video-relative-stream-start-mismatch',pairIndex:1,durationSeconds:1,inclusionProbability:1,
    plannedTimedStreams,videoOnly,withRetained:mismatched.withRetained})
  const source=projectRetainedPacketBudget({sourceBytes:33904780,durationMs:157257,videoIndex:0,retainedIndexes:[1],
    streamBytes:{0:29445838,1:4402944},sameContainer:false})
  assert.equal(source.sourceContainerResidualBytes,55998)
  const unresolved=resolveTargetMuxPacketBudget(source,undefined,157257,undefined,witness)
  assert.deepEqual(unresolved.muxComparisonFailure,witness)
  assert.equal(unresolved.effectiveRetainedBytesPerSecond,undefined)
  assert.equal(ordinaryStagingSizeAuthorityBlock(true,undefined,
    projectedVideoRateCeiling(33904780,157257,unresolved.effectiveRetainedBytesPerSecond)),
    'missing-measured-positive-video-budget')
  assert.equal(estimateIncrementalMuxOverhead([{...pair,withRetained:{...withRetained,videoTimeBase:'1/90000'}}],10),undefined)
  assert.equal(estimateIncrementalMuxOverhead([{...pair,withRetained:{...withRetained,streamBytes:{0:99,1:20}}}],10),undefined)
  assert.equal(estimateIncrementalMuxOverhead([{...pair,withRetained:{...withRetained,incompleteStreamIndexes:[1]}}],10),undefined)
  assert.equal(estimateIncrementalMuxOverhead([{...pair,withRetained:{...withRetained,bytes:119}}],10),undefined)

  // Observed aggregate witness: both video packet sums 924543, spans
  // 3203 ticks, first origin differs by 80 ticks at 1/1000. The packet
  // labels below are deliberately synthetic and exercise B-frame order.
  const observedSpanFixture=[
    {bytes:300000,pts:0,dts:undefined,duration:1068,content:'I',sideData:true},
    {bytes:300000,pts:2135,dts:0,duration:1068,content:'P'},
    {bytes:324543,pts:1068,dts:1068,duration:1067,content:'B'},
  ]
  const observedVideo=clip(925870,observedSpanFixture)
  const shifted=clip(1016298,observedSpanFixture,{offset:80,audio:89600})
  const observedPair={durationSeconds:1,inclusionProbability:1,plannedTimedStreams,videoOnly:observedVideo,withRetained:shifted}
  assert.equal(observedVideo.streamBytes[0],924543)
  assert.equal(shifted.streamBytes[0],924543)
  assert.equal(observedVideo.videoDurationTicks,3203)
  assert.equal(shifted.videoDurationTicks,3203)
  const projection=estimateIncrementalMuxOverhead([observedPair],157.257)
  assert.equal(projection.additionalMuxAllowanceBytes,Math.ceil(828/3.203*157.257))
  const convertedStreams=[plannedTimedStreams[0],{...plannedTimedStreams[1],codecName:'aac',convertedAudio:true}]
  const convertedProjection=estimateIncrementalMuxOverhead([{...observedPair,plannedTimedStreams:convertedStreams,
    withRetained:{...shifted,timedStreams:convertedStreams}}],157.257,undefined,convertedStreams)
  assert.equal(convertedProjection.convertedAudioBytesPerSecond,89600)
  assert.deepEqual(projection.videoOriginOffsets,[{pairIndex:0,ticks:'80',timeBase:'1/1000'}])
  const rejectArm=(arm,reason)=>{
    let error
    assert.equal(estimateIncrementalMuxOverhead([{...observedPair,withRetained:arm}],157.257,w=>{error=w}),undefined)
    assert.equal(error.reason,reason)
  }
  rejectArm(clip(1016298,observedSpanFixture.toReversed(),{offset:80,audio:89600}),'ordered-video-packet-content-mismatch')
  rejectArm(clip(1016298,observedSpanFixture.map((p,i)=>i===2?{...p,content:'altered'}:p),{offset:80,audio:89600}),
    'ordered-video-packet-content-mismatch')
  for(const altered of [
    observedSpanFixture.map((p,i)=>i===2?{...p,pts:p.pts+1}:p),
    observedSpanFixture.map((p,i)=>i===2?{...p,dts:p.dts+1}:p),
    observedSpanFixture.map((p,i)=>i===2?{...p,duration:p.duration+1}:p),
    observedSpanFixture.map((p,i)=>i===0?{...p,dts:-1068}:p),
  ])rejectArm(clip(1016298,altered,{offset:80,audio:89600}),'ordered-video-relative-timing-mismatch')
  rejectArm({...shifted,orderedVideoPacketIdentity:undefined},'missing-ordered-video-packet-identity')
  rejectArm({...shifted,timedStreams:[plannedTimedStreams[0],{...plannedTimedStreams[1],codecName:'aac'}]},'retained-timed-stream-mismatch')
  rejectArm({...shifted,streamBytes:{0:924543}},'retained-timed-stream-mismatch')
  const wrongPlan=[plannedTimedStreams[0],{...plannedTimedStreams[1],codecName:'aac'}]
  let wrongPlanFailure
  assert.equal(estimateIncrementalMuxOverhead([{...observedPair,plannedTimedStreams:wrongPlan,
    withRetained:{...shifted,timedStreams:wrongPlan}}],157.257,w=>{wrongPlanFailure=w},plannedTimedStreams),undefined)
  assert.equal(wrongPlanFailure.reason,'planned-timed-stream-contract-mismatch')
})

test('matched mux comparison reverses exactly two native arms and isolates its frozen input', () => {
  const forward = matchedMuxArms('adaptive-first')
  assert.deepEqual(forward, [{solverKind:'current-adaptive',sampling:'native'},
    {solverKind:'anchored-replacement-experimental',sampling:'native'}])
  assert.deepEqual(matchedMuxArms('anchored-first'), forward.toReversed())
  assert.equal(canPersistComparisonTuning('known-authoritative-scope', {seedPolicy:'cold'}),false)
  assert.equal(canPersistComparisonTuning('known-authoritative-scope', {seedPolicy:'cache'}),false)
  assert.equal(canPersistComparisonTuning('known-authoritative-scope', undefined),true)
  assert.throws(() => matchedMuxArms('whatever'), /order/)
  const value = { pairs:[{videoOnly:{bytes:100}}] }
  const frozen = freezeComparisonEvidence('bound-geometry',value)
  value.pairs[0].videoOnly.bytes = 99
  const armOne = readFrozenComparisonEvidence(frozen,'bound-geometry')
  armOne.pairs.push({videoOnly:{bytes:12}})
  assert.deepEqual(readFrozenComparisonEvidence(frozen,'bound-geometry'),{pairs:[{videoOnly:{bytes:100}}]})
  assert.throws(() => readFrozenComparisonEvidence(frozen,'changed-streams'), /changed or is invalid/)
  assert.throws(() => readFrozenComparisonEvidence({...frozen,value},'bound-geometry'), /invalid/)
  const unknown = freezeComparisonEvidence('bound-geometry',{failed:'target-mux-incompatible-stream',reused:false})
  assert.deepEqual(readFrozenComparisonEvidence(unknown,'bound-geometry'),{failed:'target-mux-incompatible-stream',reused:false})
})

test('matched mux checkpoint rejects post-start seed, mux and order changes', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'optimstream-matched-mux-'))
  const plannedArms = matchedMuxArms('adaptive-first')
  const contract = { plannedArms, sourceIdentity: { sha256: 'a'.repeat(64), bytes: '42' },
    matchedMux: { version: 1, order:'adaptive-first',seedPolicy:'cache' }, searchBudgetMs: 1000, searchVersion: 71, measurementVersion: 25 }
  const matchedMuxEvidence = { packet: null, mux: freezeComparisonEvidence('scope',{ failed:'target-mux-incompatible-stream' }), projectionKey: 'p' }
  const comparisonSeed = { measured: [], sizeLowerBounds: [], costs: [], warmStarts: [], transferHistory: [], cache: {} }
  const row = (arm, changes = {}) => ({ event:'comparison-arm-completed', ...arm, report: {
    ...contract, solverKind:arm.solverKind, experiment:arm, measurementScope:'b'.repeat(64), comparisonCatalogueKey:'c'.repeat(64),
    comparisonCatalogue:[{encoder:'x265',preset:'medium',quality:20}], matchedMuxEvidence, comparisonSeed, ...changes } })
  try {
    const valid = path.join(dir, 'valid.jsonl')
    await withComparisonCheckpoint(valid, async append => { await append(row(plannedArms[0])); await append(row(plannedArms[1])) }, contract)
    await withComparisonCheckpoint(valid, async (_append, arms) => {
      assert.deepEqual(arms.map(arm=>arm.report.comparisonSeed),[comparisonSeed,comparisonSeed])
      assert.deepEqual(arms.map(arm=>arm.report.matchedMuxEvidence),[matchedMuxEvidence,matchedMuxEvidence])
    }, contract)
    await assert.rejects(withComparisonCheckpoint(valid, assert.fail, { ...contract, matchedMux:{...contract.matchedMux,order:'anchored-first'} }), /Incompatible/)
    for (const [label, changes] of [['seed',{comparisonSeed:{...comparisonSeed,warmStarts:['arm-one-probe']}}],
      ['mux',{matchedMuxEvidence:{...matchedMuxEvidence,projectionKey:'different-mux'}}]]) {
      const bad = path.join(dir, label+'.jsonl')
      await withComparisonCheckpoint(bad, async append => { await append(row(plannedArms[0])); await append(row(plannedArms[1],changes)) }, contract)
      await assert.rejects(withComparisonCheckpoint(bad, assert.fail, contract), /Invalid/)
    }
  } finally { rmSync(dir,{recursive:true,force:true}) }
})

test('evidence-driven finalist reserve follows real unique roles and releases before expiry', () => {
  const options={completeProbeMs:[43_000,45_000],coldPreparationMs:1000,tuningWindowSeconds:5,auditWindowSeconds:3}
  const budget=createOptimizationTimeBudget(190_000,{evidenceDrivenReserve:true})
  const total=budget.totalDeadline
  const oversized = planActionableFinalistReserve([],options)
  assert.deepEqual(oversized,{ status:'no-eligible-finalist',nomineeCount:0,reserveMs:0 })
  assert.equal(budget.reserveMs,0)
  const named = planActionableFinalistReserve([{key:'same',probeMs:38_000},{key:'same',probeMs:38_000}],options)
  assert.deepEqual(named,{ status:'eligible-finalists',nomineeCount:1,reserveMs:39_000 })
  assert.equal(budget.reconcileFinalistReserve(named.reserveMs),true)
  assert.equal(budget.tuningDeadline,total-39_000)
  assert.equal(budget.reconcileFinalistReserve(oversized.reserveMs),true)
  assert.equal(budget.tuningDeadline,total)
  assert.equal(budget.searchSignal.aborted,false)
  const untimed = planActionableFinalistReserve([{key:'real'}],{...options,completeProbeMs:[]})
  assert.deepEqual(untimed,{ status:'unpriced-finalist',nomineeCount:1 })
  assert.equal(budget.reconcileFinalistReserve(untimed.reserveMs),false)
  assert.equal(budget.reserveForFinalists(190_000),true)
  assert.equal(budget.searchSignal.aborted,true)
  assert.equal(budget.validationSignal.aborted,false)
  assert.equal(budget.reconcileFinalistReserve(0),false)
})

test('unbounded independent discovery hands off unpriced work and reenters only after rejection', async () => {
  const {initialIndependentPanelHandoff,planProgressiveReserve,recycleProgressiveAuditReserve}=await import('../src/main/services/OptimizationFinalistValidation.mjs')
  const windows=[{startSeconds:10,durationSeconds:1}]
  const roles=[{key:'candidate-a',nextBlock:0}]
  const plan=planProgressiveReserve(roles,windows,{price:()=>undefined,coldPreparationMs:0})
  assert.equal(plan.status,'unpriced-finalist')
  const panel={roles,tuningSet:{keys:roles.map(role=>role.key)},plan,pendingWork:true}
  const input={stagingDiscovery:true,evidenceDrivenReserve:true,panel,auditPlan:{independent:true,windows},
    remainingMs:Infinity,validationAborted:false,reenteringAfterPanel:false}
  assert.equal(initialIndependentPanelHandoff(input),true)
  assert.equal(initialIndependentPanelHandoff({...input,remainingMs:10_000}),false)
  assert.equal(initialIndependentPanelHandoff({...input,validationAborted:true}),false)
  assert.equal(initialIndependentPanelHandoff({...input,reenteringAfterPanel:true,panel:{...panel,pendingWork:false}}),false)
  const controller=new AbortController()
  const budget=createOptimizationTimeBudget(undefined,{parentSignal:controller.signal,evidenceDrivenReserve:true})
  let cycles=0
  const rejected={panel:{status:'panel-observed'},blockedByReserve:true,settledAudits:1}
  const final=await recycleProgressiveAuditReserve(budget,rejected,previous=>{
    cycles++
    const nextRoles=[{key:'candidate-b',nextBlock:0}]
    const nextPanel={roles:nextRoles,tuningSet:{keys:['candidate-b']},pendingWork:true,
      plan:planProgressiveReserve(nextRoles,windows,{price:()=>undefined,coldPreparationMs:0})}
    assert.equal(initialIndependentPanelHandoff({...input,reenteringAfterPanel:true,panel:nextPanel}),true)
    return {...previous,settledAudits:2,blockedByReserve:false}
  })
  assert.equal(cycles,1)
  assert.equal(final.settledAudits,2)
  controller.abort()
  assert.equal(budget.resumeTuningAfterAudit(true),false)
})

test('expired total deadlines do not start a new finalist panel', () => {
  assert.equal(finalistPanelMayStart({ validationAborted: false, totalDeadline: 100, now: 99 }), true)
  assert.equal(finalistPanelMayStart({ validationAborted: false, totalDeadline: 100, now: 100 }), false)
  assert.equal(finalistPanelMayStart({ validationAborted: true, totalDeadline: 100, now: 1 }), false)
})

test('the total deadline aborts initial tuning even when the reserve remains zero',async()=>{
  const budget=createOptimizationTimeBudget(25,{evidenceDrivenReserve:true})
  const initialSearchSignal=budget.searchSignal
  const parent=new AbortController()
  const parentBudget=createOptimizationTimeBudget(60_000,{evidenceDrivenReserve:true,parentSignal:parent.signal})
  parent.abort(new Error('cancelled by owner'))
  assert.equal(parentBudget.searchSignal.reason,parent.signal.reason)
  assert.equal(parentBudget.validationSignal.reason,parent.signal.reason)
  const reserved=createOptimizationTimeBudget(25,{evidenceDrivenReserve:true})
  reserved.reconcileFinalistReserve(25)
  assert.equal(reserved.searchSignal.aborted,true)
  assert.equal(reserved.validationSignal.aborted,false)
  assert.equal(budget.reserveMs,0)
  await new Promise(resolve=>setTimeout(resolve,50))
  assert.equal(budget.validationSignal.aborted,true)
  assert.equal(initialSearchSignal.aborted,true)
  assert.equal(initialSearchSignal.reason,budget.validationSignal.reason)
})

test('completed audit can reopen tuning without resetting the total deadline or cancellation', () => {
  const parent = new AbortController()
  const budget = createOptimizationTimeBudget(190_000,{evidenceDrivenReserve:true,parentSignal:parent.signal})
  const total = budget.totalDeadline
  const validation = budget.validationSignal
  assert.equal(budget.resumeTuningAfterAudit(),false)
  budget.reserveForFinalists(190_000)
  const initialTuning = budget.searchSignal
  assert.equal(initialTuning.aborted,true)
  assert.equal(validation.aborted,false)
  assert.equal(budget.resumeTuningAfterAudit(),true)
  assert.notEqual(budget.searchSignal,initialTuning)
  assert.equal(budget.searchSignal.aborted,false)
  assert.equal(initialTuning.aborted,true)
  assert.equal(budget.totalDeadline,total)
  assert.equal(budget.tuningDeadline,total)
  assert.equal(budget.validationSignal,validation)
  assert.equal(budget.reconcileFinalistReserve(30_000),true)
  assert.equal(budget.tuningDeadline,total-30_000)
  parent.abort()
  assert.equal(budget.searchSignal.aborted,true)
  assert.equal(budget.resumeTuningAfterAudit(),false)
})

test('warm committed finalist panel takes priority over control contrast without claiming convergence',async()=>{
  const {initialIndependentPanelHandoff,planProgressiveReserve,prospectiveFinalistReserveAdmission,
    retainCompletedFinalistPanel}=await import('../src/main/services/OptimizationFinalistValidation.mjs')
  const roles=Array.from({length:5},(_,i)=>({key:'candidate-'+i,nextBlock:0}))
  const windows=[{startSeconds:10,durationSeconds:1},{startSeconds:30,durationSeconds:1},{startSeconds:60,durationSeconds:1}]
  // Actual observed trace: 15 pending blocks priced 42.896s, remaining 598.498s;
  // another probe and expanded reserve fit but would delay the first panel.
  const options={price:()=>2.8,coldPreparationMs:896}
  const plan=planProgressiveReserve(roles,windows,options)
  assert.equal(plan.blocks,15)
  assert.equal(plan.reserveMs,42896)
  assert.equal(prospectiveFinalistReserveAdmission({roles,prospective:[{key:'new',nextBlock:0}],windows,
    remainingMs:598498,dispatchMs:8058,retainedMs:42896,options}).status,'admitted')
  const panel={roles,plan,tuningSet:{keys:roles.slice(0,3).map(r=>r.key)}}
  const input={stagingDiscovery:true,evidenceDrivenReserve:true,reenteringAfterPanel:false,
    panel,auditPlan:{independent:true,windows},remainingMs:598498,validationAborted:false}
  assert.equal(initialIndependentPanelHandoff(input),true)
  const cachedRoles=roles.map(role=>({...role,nextBlock:windows.length}))
  const cachedPlan=planProgressiveReserve(cachedRoles,windows,options)
  assert.equal(cachedPlan.reserveMs,0)
  assert.equal(initialIndependentPanelHandoff({...input,panel:{...panel,roles:cachedRoles,plan:cachedPlan}}),true)
  assert.equal(initialIndependentPanelHandoff({...input,panel:{...panel,plan:cachedPlan}}),false)
  for(const changed of [{panel:undefined},{panel:{...panel,roles:[]}},{panel:{...panel,plan:{...plan,status:'unpriced-finalist'}}},
    {panel:{...panel,plan:{...plan,blocks:0}}},{remainingMs:42895},{validationAborted:true},
    {reenteringAfterPanel:true},{stagingDiscovery:false},{auditPlan:{independent:false,windows}}])
    assert.equal(initialIndependentPanelHandoff({...input,...changed}),false)
  const completed={panel:{status:'panel-observed',prefixes:[{blocks:3}],recommendations:[{key:'candidate-0'}]},
    nominationCandidates:roles,tuningRecommendationSet:panel.tuningSet}
  const partial={panel:{status:'panel-incomplete',prefixes:[{blocks:2}],recommendations:[]},
    nominationCandidates:[...roles,{key:'new'}],tuningRecommendationSet:{keys:['new']}}
  const retained=retainCompletedFinalistPanel(completed,partial,3)
  assert.equal(retained.retainedCompletedPanel,true)
  assert.equal(retained.panel,completed.panel)
  assert.equal(retained.nominationCandidates,completed.nominationCandidates)
  assert.equal(retained.tuningRecommendationSet,completed.tuningRecommendationSet)
  assert.equal(retainCompletedFinalistPanel(partial,partial,3),partial)
  assert.equal(retainCompletedFinalistPanel(completed,completed,3),completed)
})

test('coordinator passes missing costs to the cold selector as absent, not NaN',async()=>{
  const {recommendationProbe}=await import('./optimization-measure-synthetic.mjs')
  const {selectRecommendationAction}=await import('../src/main/services/OptimStreamRecommendationSet.mjs')
  const decision={point:{encoder:'nvenc_h265',preset:'p2',quality:17}}
  const probe=recommendationProbe(decision,undefined)
  assert.equal(probe.costSeconds,undefined)
  assert.equal(selectRecommendationAction({probe,remainingSeconds:329}),probe)
  const priced=recommendationProbe({...decision,expectedProbeMs:7000},.01)
  assert.equal(priced.costSeconds,7)
  assert.equal(selectRecommendationAction({probe:priced,remainingSeconds:329}),priced)
  for(const malformed of [NaN,Infinity,null,'7000']){
    assert.throws(()=>recommendationProbe({...decision,prediction:{probeWallMs:malformed}},undefined),/Invalid predicted probe cost/)
  }
})

test('coordinator preserves the original priced probe and dispatches the canonical winner under a bounded unknown timing nomination',async()=>{
  const {selectBoundedUnknownTimingAction}=await import('./optimization-measure-synthetic.mjs')
  const key=row=>candidateEncodingKey(row)
  const nominated={encoder:'nvenc_h265',preset:'p2',quality:19}
  const protectedRow={encoder:'nvenc_h265',preset:'p2',quality:20}
  const decision={point:nominated,reason:'objective-no-time-fit',boundedUnknownTiming:{
    protectedAction:{kind:'probe',candidateKey:key(protectedRow),costSeconds:1.2,dispatchReservationSeconds:2.4,gainPerSecond:.4}},
    unresolvedObservationAllowanceMs:900,
    recommendationPhase:{phase:'recommendation-search'}}
  const quote=decision.boundedUnknownTiming.protectedAction
  const selected=selectBoundedUnknownTimingAction({decision,probeNomination:{points:[nominated]},
    refinements:[],remainingSeconds:8,candidateKey:key})
  assert.equal(selected?.kind,'unresolved-timing')
  assert.equal(selected?.candidateKey,key(nominated))
  assert.equal(selected?.protectedAction,quote)
  const competing={kind:'refine',candidateKey:key(protectedRow),costSeconds:1.2,gainPerSecond:.8}
  assert.equal(selectBoundedUnknownTimingAction({decision,probeNomination:{points:[nominated]},
    refinements:[competing],remainingSeconds:8,candidateKey:key}),competing)
  assert.equal(selectBoundedUnknownTimingAction({decision,probeNomination:{points:[nominated]},
    refinements:[],remainingSeconds:1.1,candidateKey:key}),undefined)
  assert.equal(selectBoundedUnknownTimingAction({decision,probeNomination:{points:[nominated]},
    refinements:[],remainingSeconds:2.0,candidateKey:key}),undefined)
  assert.equal(selectBoundedUnknownTimingAction({decision,probeNomination:{points:[nominated]},
    refinements:[],remainingSeconds:2.4,candidateKey:key}),'reselect-probe')
  const cheaper={kind:'refine',candidateKey:key(protectedRow),costSeconds:.6,gainPerSecond:.8}
  assert.equal(selectBoundedUnknownTimingAction({decision:{...decision,unresolvedObservationAllowanceMs:0},
    probeNomination:{points:[nominated]},refinements:[cheaper],remainingSeconds:1.2,candidateKey:key}),cheaper)
  assert.equal(selectBoundedUnknownTimingAction({decision:{...decision,unresolvedObservationAllowanceMs:undefined},
    probeNomination:{points:[nominated]},refinements:[],remainingSeconds:8,candidateKey:key}),'reselect-probe')
  assert.equal(selectBoundedUnknownTimingAction({decision,probeNomination:{points:[protectedRow]},
    refinements:[],remainingSeconds:8,candidateKey:key}),undefined)
})

test('historical title rate does not suppress an affordable positive probe',async()=>{
  const {selectRecommendationAction}=await import('../src/main/services/OptimStreamRecommendationSet.mjs')
  const probe={kind:'probe',costSeconds:8.69,gainPerSecond:.0070698}
  const historicalTitleRate=.0115691
  const selected=selectRecommendationAction({probe,remainingSeconds:567})
  assert.equal(selected,probe)
  assert.ok(historicalTitleRate>probe.gainPerSecond)
})

test('qualified independent staged panel finalizes before optional reserve reentry',async()=>{
  const {recycleProgressiveAuditReserve,hasSealedFinalistPanel}=await import('../src/main/services/OptimizationFinalistValidation.mjs')
  const {selectRecommendationAction}=await import('../src/main/services/OptimStreamRecommendationSet.mjs')
  const {evaluateAuditedStagingApproval}=await import('./optimstream-adaptive-calibration.mjs')
  const budget=createOptimizationTimeBudget(600000,{evidenceDrivenReserve:true})
  const deadline=budget.totalDeadline
  budget.reserveForFinalists(38517)
  const panel={status:'panel-observed',set:{keys:['candidate-a','candidate-b']},prefixes:[{blocks:3}]}
  const evidence={scope:'a'.repeat(64),selectedKeys:panel.set.keys,auditComplete:true,outputPlanIndependent:true,eligible:true}
  const approval=evaluateAuditedStagingApproval(evidence)
  assert.equal(approval.status,'validated')
  assert.equal(approval.publicationQualified,false)
  assert.deepEqual(approval.keys,panel.set.keys)
  const state={panel,stagingApproval:approval,blockedByReserve:true,settledAudits:15}
  const final=await recycleProgressiveAuditReserve(budget,state,()=>{throw Error('qualified panel reopened tuning')})
  assert.equal(final,state)
  assert.equal(budget.reserveMs,38517)
  assert.equal(budget.totalDeadline,deadline)
  const unqualified=evaluateAuditedStagingApproval({...evidence,eligible:false})
  let cycles=0
  const resumed=await recycleProgressiveAuditReserve(budget,{...state,stagingApproval:unqualified},previous=>{
    cycles++
    assert.equal(budget.totalDeadline,deadline)
    return {...previous,stagingApproval:approval,settledAudits:18,blockedByReserve:true}
  })
  assert.equal(cycles,1)
  assert.equal(resumed.stagingApproval,approval)
  assert.equal(resumed.panel,panel)
  for(const changed of [{auditComplete:false},{outputPlanIndependent:false},{selectedKeys:[]}])
    assert.equal(evaluateAuditedStagingApproval({...evidence,...changed}).status,'insufficient-validation')
  budget.reserveForFinalists(38517)
  const partial={...state,panel:{status:'panel-incomplete'},stagingApproval:unqualified}
  assert.equal(await recycleProgressiveAuditReserve(budget,partial,()=>{throw Error('partial panel reopened tuning')}),partial)
  // Actual SEARCH102 BSG: a complete rejected panel and a priced next probe;
  // missing first-admission recourse is not a rejection of that nomination.
  const rejected={panel:{status:'panel-observed',set:{keys:[]},prefixes:[{blocks:3}]},
    stagingApproval:unqualified,sealedReceipts:[],blockedByReserve:true,settledAudits:3}
  const probe={kind:'probe',costSeconds:5.326579759366453,gainPerSecond:.00013778881113121904}
  const cached=createOptimizationTimeBudget(600000,{evidenceDrivenReserve:true})
  const originalSignal=cached.searchSignal,originalDeadline=cached.totalDeadline
  let cachedCycles=0
  const cachedResult=await recycleProgressiveAuditReserve(cached,rejected,previous=>{
    cachedCycles++
    assert.equal(cached.searchSignal,originalSignal)
    assert.equal(cached.totalDeadline,originalDeadline)
    assert.equal(selectRecommendationAction({probe,remainingSeconds:581.453}),probe)
    return previous // no new audit evidence cannot trigger another cache-only cycle
  })
  assert.equal(cachedCycles,1);assert.equal(cachedResult,rejected)
  const sealed={...state,sealedReceipts:panel.set.keys.map(candidateKey=>({candidateKey}))}
  assert.equal(hasSealedFinalistPanel(sealed),true)
  const lowerOnly={...sealed,panel:{...panel,set:{keys:['candidate-a']}},
    stagingApproval:{...approval,keys:['candidate-a']},
    sealedReceipts:[{candidateKey:'candidate-a',recommendationTier:'space-saver'}]}
  assert.equal(hasSealedFinalistPanel(lowerOnly),true)
  const lowerBudget=createOptimizationTimeBudget(600000,{evidenceDrivenReserve:true})
  lowerBudget.reserveForFinalists(38517)
  const lowerDeadline=lowerBudget.totalDeadline
  let lowerCycles=0
  const retainedLower=await recycleProgressiveAuditReserve(lowerBudget,lowerOnly,previous=>{
    lowerCycles++
    assert.equal(previous,lowerOnly)
    assert.equal(lowerBudget.totalDeadline,lowerDeadline)
    // An operationally interrupted continuation that settled no new audit
    // keeps its previous receipt and cannot recycle the cached panel again.
    return {...previous,blockedByReserve:true,retainedCompletedPanel:true}
  })
  assert.equal(lowerCycles,1)
  assert.equal(retainedLower.sealedReceipts,lowerOnly.sealedReceipts)
  assert.equal(retainedLower.panel,lowerOnly.panel)
})

test('sealed staged results may resume the original reserve but are not replaced by worse or incomparable panels',async()=>{
  const {recycleProgressiveAuditReserve,retainCompletedFinalistPanel,hasSealedFinalistPanel}=await import('../src/main/services/OptimizationFinalistValidation.mjs')
  const budget=createOptimizationTimeBudget(600000,{evidenceDrivenReserve:true})
  const deadline=budget.totalDeadline
  budget.reserveForFinalists(38517)
  const state=(lower=0.2,{anchor='a',fastest='b',reference=4,keys=[anchor,fastest],sealed=true,status='validated',blocks=3}={})=>({
    panel:{status:'panel-observed',prefixes:[{blocks}],recommendations:keys.map(key=>({key})),
      set:{keys,axes:['mean','p5','savings','encode-effort'],effortReference:reference,
        fastestObservedSampleKey:fastest,bounds:[{k:1,keys:[anchor],lower:0.1},{k:3,keys,lower}]}},
    stagingApproval:{status,keys},sealedReceipts:sealed?keys.map(candidateKey=>({candidateKey})):[],
    settledAudits:15,blockedByReserve:true
  })
  const prior=state()
  assert.equal(hasSealedFinalistPanel(prior),true)
  assert.equal(hasSealedFinalistPanel({...prior,sealedReceipts:[{candidateKey:'unknown'}]}),false)
  for(const next of [state(0.19),state(0.2),state(0.3,{sealed:false}),state(0.3,{status:'insufficient-validation'}),
    state(0.3,{blocks:2}),state(0.3,{anchor:'better-quality'}),state(0.3,{fastest:'faster'}),
    state(0.3,{reference:5})]){
    const result=retainCompletedFinalistPanel(prior,next,3)
    assert.equal(result.retainedCompletedPanel,true)
    assert.equal(result.panel,prior.panel)
    assert.equal(result.sealedReceipts,prior.sealedReceipts)
  }
  const better=state(0.3,{keys:['a','b','c']})
  assert.equal(retainCompletedFinalistPanel(prior,better,3).panel,prior.panel) // no second comparator outside the canonical union
  // The selector admits an unpriced bounded probe; it declines nonpositive
  // and unaffordable actions without inventing a value or cost.
  const {selectRecommendationAction}=await import('../src/main/services/OptimStreamRecommendationSet.mjs')
  assert.deepEqual(selectRecommendationAction({probe:{kind:'probe',costSeconds:1},remainingSeconds:60}),{kind:'probe',costSeconds:1})
  assert.equal(selectRecommendationAction({probe:{kind:'probe',costSeconds:1,gainPerSecond:0},remainingSeconds:60}),undefined)
  assert.equal(selectRecommendationAction({probe:{kind:'probe',costSeconds:100,gainPerSecond:2},remainingSeconds:60}),undefined)
  const priced={kind:'probe',costSeconds:1,gainPerSecond:2}
  assert.equal(selectRecommendationAction({probe:priced,remainingSeconds:60}),priced)
  let cycles=0
  const result=await recycleProgressiveAuditReserve(budget,prior,previous=>{
    cycles++
    assert.equal(budget.totalDeadline,deadline)
    return {...previous,blockedByReserve:false} // no worthwhile affordable action
  })
  assert.equal(cycles,1)
  assert.equal(result.panel,prior.panel)
  assert.equal(result.sealedReceipts,prior.sealedReceipts)
  assert.equal(budget.totalDeadline,deadline)
  // A fully cached sealed panel has zero reserve and an already active
  // tuning signal. Optional pricing can run once without resetting it.
  const cached=createOptimizationTimeBudget(600000,{evidenceDrivenReserve:true})
  const signal=cached.searchSignal, total=cached.totalDeadline
  let cachedCycles=0
  await recycleProgressiveAuditReserve(cached,prior,previous=>{
    cachedCycles++
    assert.equal(cached.searchSignal,signal)
    assert.equal(cached.totalDeadline,total)
    return {...previous,blockedByReserve:false}
  })
  assert.equal(cachedCycles,1)
})
test('same-scope sealed panel union retains exact receipts while canonical selector changes protected quality anchor',async()=>{
  const {selectSealedFinalistUnion}=await import('../src/main/services/OptimizationFinalistValidation.mjs')
  const {measuredRecommendationSet}=await import('../src/main/services/OptimStreamRecommendationSet.mjs')
  const options={sourceBytes:100000,durationSeconds:100,retainedBytesPerSecond:10,maximumVideoRate:900,
    candidateKey:candidateEncodingKey,comparable:()=>true,includeEffort:false}
  const row=(quality,mean,p5,outputBytes)=>({encoder:'libx265',preset:'medium',quality,vmafMean:mean,vmafP5:p5,
    outputBytes,sampledDurationSeconds:1,sampleResponseFingerprint:String(quality).padStart(64,'0')})
  const oldRow=row(30,94,90,200),newRow=row(20,99,98,800)
  const scope='same-audit'
  function sealed(rows,sourceKey='same-source',selectionOptions=options){
    const set=measuredRecommendationSet(rows,selectionOptions)
    const recommendations=set.keys.map(key=>rows.find(row=>candidateEncodingKey(row)===key))
    return {panel:{set,recommendations},stagingApproval:{status:'validated',scope,keys:set.keys},
      sealedReceipts:recommendations.map(row=>({candidateKey:candidateEncodingKey(row),auditResponseFingerprint:row.sampleResponseFingerprint,
        sourceKey,qualificationScope:scope,auditPlan:{independent:true,windows:[{startSeconds:10,durationSeconds:1}]}}))}
  }
  const prior=sealed([oldRow]),successor=sealed([newRow])
  // A lower-only approval must not veto the actual engine's bounded, unpriced
  // selected continuation after releasing a fully settled audit reserve.
  await withPolicy(async(policy,_measurement,_encoder,_native,_solver,engine)=>{
    const {recycleProgressiveAuditReserve,nextActionFitsRetainedReserve}=await import('../src/main/services/OptimizationFinalistValidation.mjs')
    const {selectRecommendationAction}=await import('../src/main/services/OptimStreamRecommendationSet.mjs')
    const {recommendationProbe}=await import('./optimization-measure-synthetic.mjs')
    const lower={...prior,panel:{...prior.panel,status:'panel-observed'},blockedByReserve:true,settledAudits:1,
      sealedReceipts:prior.sealedReceipts.map(receipt=>({...receipt,recommendationTier:'space-saver'}))}
    const budget=createOptimizationTimeBudget(10000,{evidenceDrivenReserve:true})
    budget.reserveForFinalists(2000)
    const a={encoder:'nvenc_h265',gpuId:'fixture-gpu',preset:'p4',quality:20},b={...a,quality:21}
    const observations=[],attempted=new Set(),admission=policy.createOptimStreamControlVerification(
      async()=>{throw Error('Unexpected native admission')},[],undefined,()=>undefined)
    const final=await recycleProgressiveAuditReserve(budget,lower,async previous=>{
      assert.equal(previous,lower)
      assert.equal(budget.reserveMs,0)
      const search=engine.createOptimizationEngine(budget.tuningDeadline,'anchored-replacement-experimental')
      await search.run({catalogue:[a,b],measurements:observations,attempted,admission,profile:'balanced',
        ordered:false,enforceBudget:true,maximumCandidates:1,maximumOutputBytesPerSecond:900,probeWallMs:new Map(),
        feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
          recommendationAcquisition:true,recommendationSource:{sourceRate:1000,retainedRate:10},economics:{sourceDurationSeconds:100},
          tuningWindowCosts:{observations:()=>[],remainingSeconds:()=>3,isPending:()=>false}},
        async refineBeforeProbe(decision,nomination){
          const probe=recommendationProbe(decision,undefined),selected=selectRecommendationAction({probe,remainingSeconds:8})
          assert.equal(probe.costSeconds,undefined)
          assert.equal(recommendationDispatchDisposition(selected,probe,undefined,true),'probe')
          assert.deepEqual(nomination.dispatchEstimates,[undefined])
          assert.equal(nextActionFitsRetainedReserve(nomination,8000,2000,true),false)
          assert.equal(nextActionFitsRetainedReserve(nomination,8000,0,false),false)
          assert.equal(nextActionFitsRetainedReserve(nomination,8000,0,true),true)
          return false
        },async measure(point,_time,decision,signal,localTimeout){
          assert.equal(decision.coldUnpricedAlternativeCount,2)
          assert.ok(localTimeout);assert.equal(signal.aborted,false)
          observations.push({...point,outputBytes:2400,sampledDurationSeconds:3,encodingDurationMs:20,
            vmafMean:99,vmafP5:98,cambiMean:0,incompleteMeasurement:false,sampleResponseFingerprint:'new-audit'})
        }})
      assert.equal(observations.length,1)
      const qualified=sealed(observations),union=selectSealedFinalistUnion(previous,qualified,options)
      assert.ok(union)
      return {...previous,panel:{...previous.panel,set:union.set,recommendations:union.recommendations},
        stagingApproval:{...previous.stagingApproval,keys:union.set.keys},sealedReceipts:union.sealedReceipts,
        settledAudits:2,blockedByReserve:false}
    })
    assert.equal(final.panel.set.keys[0],candidateEncodingKey(observations[0]))
    assert.ok(final.sealedReceipts.includes(lower.sealedReceipts[0]))
  },false,null,true)
  const merged=selectSealedFinalistUnion(prior,successor,options)
  assert.ok(merged)
  assert.equal(merged.set.keys[0],candidateEncodingKey(newRow))
  assert.deepEqual(merged.set,measuredRecommendationSet([oldRow,newRow],options))
  assert.ok(merged.sealedReceipts.includes(prior.sealedReceipts[0]))
  assert.ok(merged.sealedReceipts.includes(successor.sealedReceipts[0]))
  const worse=row(31,93,89,500)
  const retained=selectSealedFinalistUnion(prior,sealed([worse]),options)
  assert.deepEqual(retained.set.keys,prior.panel.set.keys)
  assert.deepEqual(retained.sealedReceipts,prior.sealedReceipts)
  assert.equal(selectSealedFinalistUnion(prior,sealed([newRow],'other-source'),options),undefined)
  assert.equal(selectSealedFinalistUnion(prior,sealed([{...oldRow,sampleResponseFingerprint:'different'}]),options),undefined)
  // Real-shaped v94 audited outcomes: the initial CRF26 panel had no
  // effort projection; subsequent independent evidence adds the 4th axis.
  const metricBasis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',vmafMaximum:100,qualityContract:'uncalibrated',
    colorEvidence:'embedded',rangeEvidence:'embedded'}
  const audit=(quality,mean,p5,bytes,effort,denoisedMean,denoisedP5)=>({...row(quality,mean,p5,bytes),
    metricBasis,sampledDurationSeconds:3,encodingDurationMs:effort,pooledStructuralVmaf:{frames:12,vmafMean:denoisedMean,vmafP5:denoisedP5}})
  const x26=audit(26,98.822877,95.974602,58418,293.4323,97.120569,94.243696)
  const x18=audit(18,100,100,85072,293.6553,99.779108,99.061282)
  const x24=audit(24,99.608883,98.590978,64178,297.4212,98.482604,96.573255)
  const commonOptions={...options,sourceBytes:5742129,durationSeconds:180,retainedBytesPerSecond:0,
    maximumVideoRate:5742129/180,qualityBasis:'symmetric-filtered'}
  const initial=sealed([x26],'same-source',commonOptions)
  const laterOptions={...commonOptions,includeEffort:true,effortReference:.10273897777777671}
  const later=sealed([x18,x26,x24],'same-source',laterOptions)
  assert.deepEqual(initial.panel.set.axes,['mean','p5','savings'])
  assert.deepEqual(later.panel.set.axes,['mean','p5','savings','encode-effort'])
  assert.deepEqual(later.panel.set.keys,[x18,x26,x24].map(candidateEncodingKey))
  const matured=selectSealedFinalistUnion(initial,later,commonOptions)
  assert.ok(matured)
  assert.equal(matured.set,later.panel.set)
  assert.deepEqual(matured.recommendations,later.panel.recommendations)
  assert.deepEqual(matured.sealedReceipts,later.sealedReceipts)
  assert.equal(matured.sealedReceipts[1],initial.sealedReceipts[0])
  const clone=()=>structuredClone(later)
  const conflict=clone();conflict.sealedReceipts[1].auditResponseFingerprint='changed'
  const changedScope=clone();changedScope.stagingApproval.scope='other'
  const changedTiming=clone();changedTiming.panel.recommendations[1].encodingDurationMs+=1
  const missingTiming=clone();delete missingTiming.panel.recommendations[2].encodingDurationMs
  const changedBasis=clone();changedBasis.panel.recommendations[2].metricBasis={...metricBasis,model:'vmaf_v0.6.1'}
  const invalidReference=clone();invalidReference.panel.set.effortReference=0
  const wrongAxes=clone();wrongAxes.panel.set.axes=['mean','p5','encode-effort']
  const wrongRole=clone();wrongRole.panel.set.fastestObservedSampleKey='not-qualified'
  const missingPrior=sealed([x18,x24],'same-source',laterOptions)
  for(const invalid of [conflict,changedScope,changedTiming,missingTiming,changedBasis,invalidReference,wrongAxes,wrongRole,missingPrior])
    assert.equal(selectSealedFinalistUnion(initial,invalid,commonOptions),undefined)
  assert.equal(selectSealedFinalistUnion(later,initial,commonOptions),undefined)
  const otherReference=sealed([x18,x26,x24],'same-source',{...laterOptions,effortReference:.12})
  const {createRunRecommendationProjection,projectedVideoRateCeiling}=await import('./optimization-measure-synthetic.mjs')
  const durationMs=1000.1
  const {sourceBytes,retainedBytesPerSecond}=options
  const cap=projectedVideoRateCeiling(sourceBytes,durationMs,retainedBytesPerSecond)
  assert.notEqual(sourceBytes/(durationMs/1000)-retainedBytesPerSecond,cap)
  const run=createRunRecommendationProjection(options,durationMs),source=run.source
  assert.equal(source.sourceRate-source.retainedRate,cap)
  const measuredOptions={...commonOptions,includeEffort:true}
  assert.equal(run.select(measuredRecommendationPoints([],measuredOptions),measuredOptions).effortReference,undefined)
  assert.deepEqual(run.select(measuredRecommendationPoints([x26],measuredOptions),measuredOptions).axes,initial.panel.set.axes)
  assert.equal(source.effortReference,undefined)
  const first=run.select(measuredRecommendationPoints([x26,x18],measuredOptions),measuredOptions)
  const expanded=[x26,x18,x24]
  const independent=measuredRecommendationSet(expanded,measuredOptions)
  assert.ok(independent.effortReference>first.effortReference)
  run.observe(independent)
  assert.equal(source.effortReference,first.effortReference)
  const frozen={...measuredOptions,effortReference:first.effortReference}
  assert.deepEqual(run.select(measuredRecommendationPoints(expanded,measuredOptions),measuredOptions),measuredRecommendationSet(expanded,frozen))
  const earlier=sealed([x26,x18],'same-source',frozen)
  const larger=sealed(expanded,'same-source',measuredOptions)
  const reentered=selectSealedFinalistUnion(earlier,larger,frozen)
  assert.deepEqual(reentered.set,measuredRecommendationSet(expanded,frozen))
  for(const invalid of [changedScope,changedTiming,conflict,wrongAxes,invalidReference,changedBasis,missingTiming])
    assert.equal(selectSealedFinalistUnion(earlier,invalid,frozen),undefined)
  const compatibleReference=selectSealedFinalistUnion(later,otherReference,commonOptions)
  assert.ok(compatibleReference)
  assert.equal(compatibleReference.set.effortReference,later.panel.set.effortReference)
  assert.deepEqual(compatibleReference.set,measuredRecommendationSet([x18,x26,x24],{...commonOptions,includeEffort:true,effortReference:later.panel.set.effortReference}))
  const incompatibleAxes=clone();incompatibleAxes.panel.set.axes=['mean','p5','savings'];incompatibleAxes.panel.set.effortReference=undefined
  assert.equal(selectSealedFinalistUnion(later,incompatibleAxes,commonOptions),undefined)
})
test('audit reserve cycles reopen only after new settled evidence and keep the original deadline', async () => {
  const {recycleProgressiveAuditReserve}=await import('../src/main/services/OptimizationFinalistValidation.mjs')
  const budget=createOptimizationTimeBudget(190_000,{evidenceDrivenReserve:true})
  const total=budget.totalDeadline
  budget.reserveForFinalists(190_000)
  const complete={status:'panel-observed'},incomplete={status:'panel-incomplete'}
  let cycles=0
  const state=await recycleProgressiveAuditReserve(budget,{panel:complete,blockedByReserve:true,settledAudits:3},
    async previous=>{
      cycles++
      assert.equal(budget.searchSignal.aborted,false)
      assert.equal(budget.totalDeadline,total)
      if(cycles===1){
        budget.reserveForFinalists(190_000)
        return {panel:complete,blockedByReserve:true,settledAudits:previous.settledAudits+3}
      }
      budget.reserveForFinalists(190_000)
      return {panel:incomplete,blockedByReserve:true,settledAudits:previous.settledAudits+1}
    })
  assert.equal(cycles,2)
  assert.equal(state.panel, incomplete)
  let stable=0
  await recycleProgressiveAuditReserve(budget,{panel:complete,blockedByReserve:true,settledAudits:6},
    async previous=>{
      stable++
      budget.reserveForFinalists(190_000)
      return previous
    })
  assert.equal(stable,1)
})

test('no-deadline sealed lower panel can continue for genuine higher evidence, then stops without progress', async () => {
  const {recycleProgressiveAuditReserve}=await import('../src/main/services/OptimizationFinalistValidation.mjs')
  const budget=createOptimizationTimeBudget(undefined,{evidenceDrivenReserve:true})
  const lower={candidateKey:'lower',recommendationTier:'space-saver'}
  const higher={candidateKey:'higher',recommendationTier:'quality-first'}
  const initial={panel:{status:'panel-observed',set:{keys:['lower']}},
    stagingApproval:{status:'validated',keys:['lower']},sealedReceipts:[lower],
    blockedByReserve:true,settledAudits:3}
  let cycles=0
  const final=await recycleProgressiveAuditReserve(budget,initial,previous=>{
    cycles++
    if(cycles===1){
      return {...previous,panel:{...previous.panel,set:{keys:['lower','higher']}},
        stagingApproval:{status:'validated',keys:['lower','higher']},
        sealedReceipts:[lower,higher],settledAudits:previous.settledAudits+1}
    }
    return previous
  })
  assert.equal(cycles,2)
  assert.deepEqual(final.stagingApproval.keys,['lower','higher'])
  assert.deepEqual(final.sealedReceipts,[lower,higher])
})

test('joint audit continuation transfers across titles without merging exact batch timing scopes',()=>{
  const digest=c=>c.repeat(64),common={measurementVersion:1,capabilityFingerprint:digest('c'),
    measurementFingerprint:digest('d'),metricBasis:{model:'vmaf_v1.0.16_3d0h'},
    windows:[{startSeconds:1,durationSeconds:1}],outputExtension:'.mkv',grainPolicy:'preserve',purpose:'tuning'}
  const exactA=optimStreamMeasurementScope({...common,sourceSha256:digest('a')})
  const exactB=optimStreamMeasurementScope({...common,sourceSha256:digest('b')})
  assert.notEqual(exactA,exactB)
  const outputScope=digest('e'),decisionScope=digest('f')
  const historyScope=jointAuditContinuationScope(outputScope,decisionScope,1)
  assert.equal(historyScope,jointAuditContinuationScope(outputScope,decisionScope,1))
  assert.notEqual(historyScope,jointAuditContinuationScope(outputScope,decisionScope,2))
  assert.notEqual(historyScope,jointAuditContinuationScope(digest('a'),decisionScope,1))
  assert.notEqual(historyScope,jointAuditContinuationScope(outputScope,digest('b'),1))
})

test('local progress reports an early failure without adding stdout or logging source arguments',()=>{
  const source='PRIVATE_TEST_PATH_SENTINEL.mkv'
  const run=spawnSync(process.execPath,[path.resolve(import.meta.dirname,'optimization-research.mjs'),
    '--measure-file',source,'--capture-context-evidence'],{encoding:'utf8',timeout:10000})
  assert.equal(run.status,1)
  assert.equal(run.stdout,'')
  const lifecycle=run.stderr.split(/\r?\n/).filter(line=>line.startsWith('{')).map(JSON.parse)
  assert.deepEqual(lifecycle.map(({diagnostic,event,status})=>[diagnostic,event,status]),
    [['optimstream-cli','start',undefined],['optimstream-cli','terminal','failed']])
  assert.ok(!JSON.stringify(lifecycle).includes(source))
})

test('accepted native-engine dispatch links its frozen forecast to complete fresh observations only', async () => {
  await withPolicy(async (policy, _measurement, _encoder, _native, _solver, engine) => {
    const basis = { model: 'vmaf_v1.0.16_3d0h', domain: 'sdr', vmafMaximum: 100,
      qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' }
    const first = { encoder: 'nvenc_h265', gpuId: 'gpu', preset: 'p5', quality: 18, measuredBitDepth: 8 }
    const next = { ...first, quality: 21 }
    const row = { ...first, outputBytes: 120, sampledDurationSeconds: 2, encodingDurationMs: 1000,
      vmafMean: 98, vmafP5: 96, cambiMean: 0, metricBasis: basis, sampleResponseFingerprint: 'fixture-seed' }
    const windows = [{ startSeconds: 4, durationSeconds: 1 }, { startSeconds: 9, durationSeconds: 1 }]
    const trace = []
    const run = async traceEnabled => {
      const {createRunRecommendationProjection}=await import('./optimization-measure-synthetic.mjs')
      const projection=createRunRecommendationProjection({sourceBytes:1320,retainedBytesPerSecond:10},12000)
      const measurements = [row,{...row,quality:19,encodingDurationMs:900,outputBytes:110},
        {...row,quality:20,encodingDurationMs:850,outputBytes:105,vmafMean:97,vmafP5:95}]
      const feasibilityPolicy={recommendationSource:projection.source}
      const projectionOptions={sourceBytes:1320,durationSeconds:12,retainedBytesPerSecond:10,maximumVideoRate:100,
        candidateKey:candidateEncodingKey,comparable:policy.isComparableOptimStreamObservation}
      const initialProjection=projection.select(measuredRecommendationPoints(measurements.slice(0,2),projectionOptions),projectionOptions)
      const search = engine.createOptimizationEngine(Infinity, 'anchored-replacement-experimental')
      const admission = policy.createOptimStreamControlVerification(async () => { throw new Error('fixture asks for no control check') }, [], 8, () => undefined)
      await search.run({ catalogue: [...measurements, next], measurements, attempted: new Set(measurements.map(candidateEncodingKey)),
        admission, profile: 'balanced', nativeBitDepth: 8, maximumOutputBytesPerSecond: 100, ordered: false,
        probeWallMs: new Map(measurements.map(x=>[candidateEncodingKey(x),8000])),
        feasibilityPolicy: { metricModel: basis.model, history: [], recommendationQualityBasis: 'primary-reference',
          ...feasibilityPolicy, recommendationAcquisition:true,traceDispatchedForecasts: traceEnabled,
          economics: policy.optimStreamEconomicSearch(12), activateStopping: false },
        async measure(point, _dispatchTime, decision) {
          assert.deepEqual(decision.prediction?.recommendationAcquisition?.axes,initialProjection.axes)
          assert.equal(decision.prediction?.recommendationAcquisition?.effortReference,initialProjection.effortReference)
          assert.deepEqual(point, next)
          const observation = { ...row, ...point, outputBytes: 100, encodingDurationMs: 800, vmafMean: 97,
            vmafP5: 95, sampleResponseFingerprint: 'fresh-fixture-response' }
          if (traceEnabled) {
            const frozen = traceDispatchedTuningForecast({ id: 1, point, decision, scope: 'fixture-tuning', windows,
              commandFingerprint: 'fixture-command', metricBasis: basis, maximumVideoRate: 100, timingMode: 'isolated',
              solverKind: search.solverKind, searchVersion: policy.OPTIMIZATION_SEARCH_VERSION })
            assert.equal(frozen.status, 'available')
            assert.deepEqual(frozen.coordinate, candidateEncodingKey(next))
            assert.deepEqual(Object.keys(frozen.vector), ['logRate', 'mean', 'p5', 'logEncodeEffort'])
            for(const [axis,value] of Object.entries(frozen.vector)){
              assert.equal(frozen.fittedMarginals[axis].mean,value)
              assert.ok(Number.isFinite(frozen.fittedMarginals[axis].sd)&&frozen.fittedMarginals[axis].sd>=0)
            }
            trace.push({ event: 'probe-forecast', ...frozen })
            const samples = windows.map((window, sampleIndex) => ({ ...window, sampleIndex, frames: 24,
              coordinate: candidateEncodingKey(point), metricBasis: basis }))
            const settled = { phase: 'tuning', scope: frozen.scope, point, samples, sourceUnchanged: true,
              result: { metricBasis: basis, candidates: [observation] }, comparable: policy.isComparableOptimStreamObservation }
            const pair = settleDispatchedTuningForecast(frozen, settled)
            trace.push({ event: 'probe-result', forecastPair: pair })
            assert.deepEqual(pair.observed, { logRate: Math.log(.5), mean: .97, p5: .95, logEncodeEffort: Math.log1p(.4) })
            assert.deepEqual(pair.residual, Object.fromEntries(Object.entries(pair.observed)
              .map(([axis, value]) => [axis, value - frozen.vector[axis]])))
            for (const [override, expected] of [
              [{ phase: 'audit' }, 'scope-mismatch'],
              [{ point: first }, 'scope-mismatch'],
              [{ scope: 'different-window-signature' }, 'scope-mismatch'],
              [{ samples: [...samples].reverse() }, 'incomplete-window-evidence'],
              [{ samples: [{ ...samples[0], startSeconds: 5 }, samples[1]] }, 'incomplete-window-evidence'],
              [{ samples: [{ ...samples[0], screeningOnly: true }, samples[1]] }, 'incomplete-window-evidence'],
              [{ sourceUnchanged: false }, 'source-changed'],
              [{ result: { ...settled.result, metricBasis: { ...basis, qualityContract: 'calibrated' } } }, 'metric-mismatch'],
              [{ result: { ...settled.result, candidates: [row] } }, 'coordinate-mismatch'],
              [{ result: { ...settled.result, candidates: [], sampledSavingsRejections: [{}] } }, 'size-censored'],
              [{ result: { ...settled.result, candidates: [] } }, 'unmeasured'],
              [{ result: { ...settled.result, tuningWindowEvidence:{reusedSlots:1} } }, 'reused-samples'],
            ]) {
              const rejected = settleDispatchedTuningForecast(frozen, { ...settled, ...override })
              assert.equal(rejected.status, expected)
              assert.equal(rejected.residual, undefined)
            }
            assert.equal(settleDispatchedTuningForecast({ ...frozen, status: 'reused-samples' }, settled).status, 'reused-samples')
            assert.equal(traceDispatchedTuningForecast({ ...frozen, point, decision: { ...decision, point: first } }).status, 'no-dispatch-forecast')
          } else assert.equal(decision?.prediction?.jointCenter, undefined)
          measurements.push(observation)
        },
      })
      return measurements
    }
    assert.deepEqual(await run(true), await run(false))
    assert.deepEqual(trace.map(e => [e.event, e.id ?? e.forecastPair.id]), [['probe-forecast', 1], ['probe-result', 1]])
    assert.equal(trace[1].forecastPair.status, 'matched-fresh-tuning')
  }, false, null, true)
})

test('chronological replay reuses only unchanged covariance factors with identical forecasts', async () => {
  const { evaluateChronologicalForecast } = await import('./optimstream-forecast-replay.mjs')
  const { createOptimStreamPosteriorCache } = await import('../src/main/services/OptimStreamObjective.ts')
  const rows = [18, 20, 22, 24, 26, 28].map((quality, i) => ({
    point: {encoder: 'x265', preset: 'medium', quality, vmafP5: 98-i, vmafMean: 99-i,
      outputBytes: 90-i*8, sampledDurationSeconds: 1, encodingDurationMs: 600-i*50},
    probeMs: 1200-i*100,
  }))
  const train = rows.slice(0,3), targets = rows.slice(3), catalogue = rows.map(row=>row.point)
  const cache = createOptimStreamPosteriorCache()
  let entries = 0
  const update = cache.full.update.bind(cache.full)
  cache.full.update = function* (points) {
    for (const step of update(points)) { entries++; yield step }
  }
  const warm = targets.map(target=>evaluateChronologicalForecast(train,[target],catalogue,100,cache))
  assert.equal(entries, 6) // 3x3 triangular covariance factor, built once.
  const cold = targets.map(target=>evaluateChronologicalForecast(train,[target],catalogue,100))
  assert.deepEqual(warm,cold)
  const aggregate = evaluateChronologicalForecast(train,targets,catalogue,100)
  assert.equal(aggregate.unavailable,0)
  assert.equal(Object.values(aggregate.meanAbsoluteError).reduce((n,row)=>n+row.count,0),3)
})

let capabilityTestServer
function loadCapabilityTestServer() {
  capabilityTestServer ??= (async () => {
    const { createServer } = await import('vite')
    const { buildAliases } = await import('../buildAliases.mts')
    const root = path.resolve(import.meta.dirname, '..')
    return createServer({root, configFile: false, resolve: {alias: buildAliases},
      optimizeDeps: {noDiscovery: true, include: []},
      server: {middlewareMode: true, hmr: false, ws: false, watch: null}})
  })()
  return capabilityTestServer
}
after(async () => {
  if (capabilityTestServer) await (await capabilityTestServer).close()
})

test('rejected frozen capability preflight cannot replace shared capability snapshot', async () => {
  const { persistMatchingCapabilitySnapshot } = await import('./optimization-replay.mjs')
  const vite = await loadCapabilityTestServer()
  const directory = mkdtempSync(path.join(os.tmpdir(), 'optimstream-capability-pin-'))
  try {
    const { EncoderCapabilityService } = await vite.ssrLoadModule('/src/main/services/transcoding/EncoderCapabilityService.ts')
    const { createEncoderCapabilitySnapshotStore } = await vite.ssrLoadModule('/src/main/services/transcoding/EncoderCapabilitySnapshotStore.ts')
    const fingerprintSnapshot = snapshot => EncoderCapabilityService.prototype.getCapabilitySnapshotFingerprint(snapshot)
    const admitted = {fingerprint: 'stock', deviceEncoders: {gpu: ['nvenc_h265']}}
    const rejected = {fingerprint: 'scorer', deviceEncoders: {software: []}}
    const expected = fingerprintSnapshot({snapshotFingerprint: admitted.fingerprint, deviceEncoders: admitted.deviceEncoders})
    const store = createEncoderCapabilitySnapshotStore(directory)
    await store.write(JSON.stringify(admitted))
    assert.equal(await persistMatchingCapabilitySnapshot(store, JSON.stringify(rejected), expected, fingerprintSnapshot), false)
    assert.equal(await store.read(), JSON.stringify(admitted))
    assert.equal(await persistMatchingCapabilitySnapshot(store, JSON.stringify(admitted), expected, fingerprintSnapshot), true)
    assert.equal(await store.read(), JSON.stringify(admitted))
    assert.equal(await persistMatchingCapabilitySnapshot(store, JSON.stringify(rejected), undefined, fingerprintSnapshot), true)
    assert.equal(await store.read(), JSON.stringify(rejected))
  } finally {
    rmSync(path.join(directory, "transcoding.capabilities.snapshot.v2.json"), {force: true})
    rmdirSync(directory)
  }
})

test('capability durability requires actual registered targets on verified devices', async () => {
  const vite=await loadCapabilityTestServer()
  const {hasDurableEncoderEvidence}=await vite.ssrLoadModule('/src/main/services/transcoding/EncoderCapabilityService.ts')
  // The no-device empty matrix is the observed scoring-only capability
  // snapshot shape. H.264-only, unknown or hardware-in-software entries
  // likewise cannot establish a usable HEVC/AV1 optimization target.
  for(const software of [[],['libx264'],['wrapped_avframe'],['nvenc_h265']])
    assert.equal(hasDurableEncoderEvidence([],{software}),false)
  assert.equal(hasDurableEncoderEvidence([],{}),false)
  for(const software of [['x265'],['libaom_av1'],['svt_av1']])
    assert.equal(hasDurableEncoderEvidence([],{software}),true)
  const gpu={id:'gpu',name:'NVIDIA',vendor:'NVIDIA',encoderDeviceSelector:{kind:'nvenc',index:0}}
  const {encoderDeviceSelector,...unmapped}=gpu
  assert.equal(hasDurableEncoderEvidence([gpu],{software:['x265'],gpu:[]}),false)
  assert.equal(hasDurableEncoderEvidence([gpu],{gpu:['nvenc_h264']}),false)
  assert.equal(hasDurableEncoderEvidence([unmapped],{gpu:['nvenc_h265']}),false)
  assert.equal(hasDurableEncoderEvidence([gpu],{gpu:['nvenc_h265']}),true)
  assert.equal(hasDurableEncoderEvidence([gpu],{gpu:['nvenc_av1']}),true)
})

test('catalogue family coverage reuses exact grouping instead of rescanning coordinates', () => {
  const families = [
    {encoder:'x265',preset:'medium'},
    {encoder:'nvenc_av1',gpuId:'gpu',preset:'p5'},
    {encoder:'x265',preset:'fast'},
  ]
  const catalogue = Array.from({length: 100}, (_, quality) => families.map(point => ({...point,quality}))).flat()
  const groups = Map.groupBy(catalogue,candidateFamilyKey)
  const codecs = {x265:'hevc',nvenc_av1:'av1'}
  let calls = 0
  const actual = summarizeCatalogueFamilies(groups,catalogue.length,point=>{calls++;return codecs[point.encoder]})
  assert.equal(calls,groups.size)
  assert.deepEqual([...actual.codecs],[...new Set(catalogue.map(point=>codecs[point.encoder]))])
  assert.equal(actual.explorationInterval,Math.max(1,Math.ceil(catalogue.length/new Set(catalogue.map(candidateFamilyKey)).size)))
  assert.deepEqual(summarizeCatalogueFamilies(new Map(),0,assert.fail),{codecs:new Set(),explorationInterval:1})
})

test('native-anchored replay requires explicit matching context and preserves weighted structural evidence',async()=>{
  const point=quality=>({encoder:'x265',preset:'medium',quality,measuredBitDepth:8})
  const metricBasis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',qualityContract:'uncalibrated',vmafMaximum:100,colorEvidence:'embedded',rangeEvidence:'embedded'}
  const row=(quality,rate,mean,p5)=>({...point(quality),metricBasis,outputBytes:120,sampledDurationSeconds:1,
    encodingDurationMs:100,probeWallMs:100,vmafMean:80,vmafP5:70,cambiMean:1,incompleteMeasurement:false,
    stratifiedPanelEvidence:{target:'declared-finite-panel',estimatedPopulationSeconds:10,statisticalCoverage:false,
      videoBytesPerSecond:rate,encodeSecondsPerSampleSecond:.1,vmafMean:80,vmafP5:70,cambiMean:1,structural:{vmafMean:mean,vmafP5:p5}}})
  const finitePanelBounds={target:'declared-finite-panel-planned-duration',status:'bounded',statisticalCoverage:false,
    populationSlots:10,observedSlots:1,populationSeconds:10,observedSeconds:1,
    primary:{mean:[8,98],p5:[0,80]},structural:{mean:[9.9,99.9],p5:[0,99]},sampleBytesPerPlannedSecond:{lower:12,upper:null}}
  const observed=row(18,90,99,98)
  const bounded={...observed,stratifiedPanelEvidence:{...observed.stratifiedPanelEvidence,finitePanelBounds}}
  const data={catalogue:[18,19,20].map(point),measurements:[bounded,row(19,80,97,95),row(20,70,95,93)],
    qualityProfile:'transparent',maximumOutputBytesPerSecond:100,probeLimit:3,encodeBudgetMs:10000,costBasis:'probe-wall',
    solverKinds:['anchored-replacement-experimental','current-adaptive']}
  const nativeObjective={metricModel:metricBasis.model,qualityBasis:'symmetric-filtered',sourceBytes:1100,sourceRate:110,retainedRate:10,sourceDurationSeconds:10}
  const invalid={...bounded,stratifiedPanelEvidence:{...bounded.stratifiedPanelEvidence,finitePanelBounds:{...finitePanelBounds,
    sampleBytesPerPlannedSecond:{lower:12,upper:120}}}}
  assert.throws(()=>replayOptimStreamBenchmark({...data,measurements:[invalid,...data.measurements.slice(1)],
    objectiveMode:'native-anchored',nativeObjective}),/finitePanelBounds/)
  await assert.rejects(replayOptimStreamBenchmark({...data,objectiveMode:'native-anchored'}),/explicit native objective/)
  await assert.rejects(replayOptimStreamBenchmark({...data,nativeObjective}),/legacy replay is non-production/)
  await assert.rejects(replayOptimStreamBenchmark({...data,objectiveMode:'native-anchored',nativeObjective:{...nativeObjective,retainedRate:9}}),/matching metric and source geometry/)
  await assert.rejects(replayOptimStreamBenchmark({...data,objectiveMode:'native-anchored',nativeObjective,costBasis:'encode'}),/recorded probe-wall costs/)
  const unweighted={...data.measurements[0],stratifiedPanelEvidence:undefined,pooledStructuralVmaf:{frames:10,vmafMean:99,vmafP5:98}}
  await assert.rejects(replayOptimStreamBenchmark({...data,measurements:[unweighted,...data.measurements.slice(1)],objectiveMode:'native-anchored',nativeObjective}),/matching scored structural or weighted projection/)
  const missingStructural={...data.measurements[0],stratifiedPanelEvidence:{...data.measurements[0].stratifiedPanelEvidence,structural:undefined}}
  await assert.rejects(replayOptimStreamBenchmark({...data,measurements:[missingStructural,...data.measurements.slice(1)],objectiveMode:'native-anchored',nativeObjective}),/matching scored structural or weighted projection/)
  const old=await replayOptimStreamBenchmark(data)
  assert.equal(old.objectiveMode,'legacy-non-production')
  assert.equal(old.productionEngineReproduced,false)
  const result=await replayOptimStreamBenchmark({...data,objectiveMode:'native-anchored',nativeObjective})
  assert.equal(result.objectiveMode,'native-anchored')
  assert.equal(result.productionEngineReproduced,false)
  assert.equal(result.nativeOracle.feasible,3)
  assert.equal(result.nativeOracle.admitted,0)
  assert.deepEqual(result.nativeOracle.recommendationSet.keys,[])
  assert.ok(Math.abs(result.nativeOracle.qualityHypervolume-.99*.98)<1e-12)
  for(const run of Object.values(result.strategies)){
    assert.ok(run.trace.length)
    assert.equal(run.nativeEvidence.feasible,run.trace.length)
    assert.equal(run.nativeEvidence.admitted,0)
    assert.deepEqual(run.nativeEvidence.recommendationSet.keys,[])
    assert.ok(run.nativeEvidence.qualityHypervolume>0)
    assert.ok(run.lastDecision.reason)
  }
  assert.ok(result.strategies.anchoredReplacementExperimental.trace.some(row=>row.recommendationPhase?.phase==='quality-discovery'))
  const sourceBytes=1001,sourceDurationSeconds=11.2,sourceRate=sourceBytes/sourceDurationSeconds
  const fractional={...nativeObjective,sourceBytes,sourceDurationSeconds,sourceRate,retainedRate:0}
  assert.notEqual(sourceRate*sourceDurationSeconds,sourceBytes)
  const saver={...bounded,vmafMean:95,vmafP5:89,stratifiedPanelEvidence:{...bounded.stratifiedPanelEvidence,
    vmafMean:95,vmafP5:89,videoBytesPerSecond:70}}
  const exact=await replayOptimStreamBenchmark({...data,qualityProfile:'balanced',maximumOutputBytesPerSecond:sourceRate,
    measurements:[saver,...data.measurements.slice(1)],objectiveMode:'native-anchored',nativeObjective:fractional})
  assert.equal(exact.nativeOracle.admitted,1)
  assert.equal(exact.nativeOracle.recommendationSet.spaceSaverKey,candidateEncodingKey(saver))
  await assert.rejects(replayOptimStreamBenchmark({...data,maximumOutputBytesPerSecond:sourceRate,objectiveMode:'native-anchored',
    nativeObjective:{...fractional,sourceBytes:sourceBytes+1}}),/matching metric and source geometry/)
})

test('native replay owns one posterior cache per trajectory and preserves guarded decisions',async()=>{
  await withPolicy(async(policy,_measurement,_encoders,_modules,solverModule)=>{
    const {compareOptimStreamReplay}=await import('./optimization-measure-synthetic.mjs')
    const metricBasis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',qualityContract:'uncalibrated',vmafMaximum:100,colorEvidence:'embedded',rangeEvidence:'embedded'}
    const catalogue=[18,20,22,24,26,28].map(quality=>({encoder:'x265',preset:'medium',quality,measuredBitDepth:8}))
    const measurements=catalogue.map((point,i)=>({...point,metricBasis,outputBytes:110+i*3,sampledDurationSeconds:1,
      encodingDurationMs:100,probeWallMs:100,vmafMean:99-i*.2,vmafP5:97-i*.2,
      pooledStructuralVmaf:{frames:10,vmafMean:99-i*.2,vmafP5:97-i*.2},cambiMean:1,incompleteMeasurement:false,playbackBlockers:[]}))
    const history=['a','b'].map((id,i)=>({point:catalogue[i],sourceSha256:id.repeat(64),rateRatio:1.2+i*.1,
      sourceRateRatio:1,p5:97,mean:99,structuralMean:99,structuralP5:97,cambi:1,probeSecondsPerSampleSecond:.1,encodeSecondsPerSampleSecond:.1}))
    const caches=[]
    for(const warm of [true,false,true]){
      const reference=solverModule.createOptimizationSolver('anchored-replacement-experimental')
      let cache, proposals=0
      const observed={...solverModule,createOptimizationSolver(kind){
        const solver=solverModule.createOptimizationSolver(kind)
        return {async nextProbe(signal,context){
          const options=context.probeOptions
          if(!cache){
            cache=options.posteriorCache
            assert.ok(cache)
            assert.equal(cache.transferScores.size,0)
            assert.equal(cache.hierarchical.size,0)
          }
          assert.equal(options.posteriorCache,cache)
          const next={...context,probeOptions:{...options,feasibilityPolicy:{...options.feasibilityPolicy,history:warm?history:[]}}}
          const actual=await solver.nextProbe(signal,next)
          const expected=await reference.nextProbe(signal,{...next,probeOptions:{...next.probeOptions,posteriorCache:policy.createOptimStreamPosteriorCache()}})
          assert.deepEqual(actual,expected)
          proposals++
          return actual
        }}
      }}
      const result=await compareOptimStreamReplay(policy,{catalogue,measurements,qualityProfile:'transparent',
        maximumOutputBytesPerSecond:100,probeLimit:5,encodeBudgetMs:100000,costBasis:'probe-wall',objectiveMode:'native-anchored',
        nativeObjective:{metricModel:metricBasis.model,qualityBasis:'symmetric-filtered',sourceBytes:1000,sourceRate:100,retainedRate:0,sourceDurationSeconds:10},
        solverModule:observed,solverKinds:['anchored-replacement-experimental']})
      assert.equal(result.strategies.anchoredReplacementExperimental.trace.length,5)
      assert.equal(proposals,5)
      assert.equal(cache.transferScores.size>0,warm)
      caches.push(cache)
    }
    assert.equal(new Set(caches).size,3)
  })
})
test('native qualification seals oracle, validates transfer scope and freezes common four-axis evaluation',async()=>{
  const point=quality=>({encoder:'x265',preset:'medium',quality,measuredBitDepth:8})
  const metricBasis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',qualityContract:'uncalibrated',vmafMaximum:100,colorEvidence:'embedded',rangeEvidence:'embedded'}
  const catalogue=[18,20,22].map(point)
  const measurements=catalogue.map((p,i)=>({...p,metricBasis,outputBytes:i===0?120:70-i*5,sampledDurationSeconds:1,
    encodingDurationMs:100+100*i,probeWallMs:100,vmafMean:97-i,vmafP5:95-i,
    pooledStructuralVmaf:{frames:10,vmafMean:97-i,vmafP5:95-i},cambiMean:1,incompleteMeasurement:false,playbackBlockers:[]}))
  const nativeObjective={metricModel:metricBasis.model,qualityBasis:'symmetric-filtered',sourceBytes:1000,sourceRate:100,retainedRate:0,sourceDurationSeconds:10}
  const target={sourceSha256:'a'.repeat(64),group:'test'},training={sourceSha256:'b'.repeat(64),group:'train'}
  const history=[{point:catalogue[0],sourceSha256:training.sourceSha256,rateRatio:.8,sourceRateRatio:1,
    structuralP5:90,structuralMean:95,encodeSecondsPerSampleSecond:.3,probeSecondsPerSampleSecond:.1}]
  const transfer={evidenceKind:'synthetic-fixture',tier:'cross-group',target,trainingSources:[training],history}
  const qualification={effortReference:1,referenceBasis:'training-only',checkpoints:[1,2,3],transfer}
  const data={catalogue,measurements,qualityProfile:'transparent',maximumOutputBytesPerSecond:100,
    probeLimit:3,encodeBudgetMs:10000,costBasis:'probe-wall',objectiveMode:'native-anchored',nativeObjective,
    solverKinds:['anchored-replacement-experimental'],qualification}
  await assert.rejects(replayOptimStreamBenchmark({...data,qualification:{...qualification,transfer:{...transfer,target:training}}}),/independent target/)
  await assert.rejects(replayOptimStreamBenchmark({...data,qualification:{...qualification,transfer:{...transfer,trainingSources:[{...training,group:target.group}]}}}),/tier-compatible/)
  await assert.rejects(replayOptimStreamBenchmark({...data,qualification:{...qualification,transfer:{...transfer,history:[...history,...history]}}}),/Duplicate transfer/)
  await assert.rejects(replayOptimStreamBenchmark({...data,qualification:{...qualification,transfer:{...transfer,history:[{...history[0],sourceSha256:target.sourceSha256}]}}}),/outside qualified training/)
  await assert.rejects(replayOptimStreamBenchmark({...data,qualification:{...qualification,transfer:{...transfer,tier:'cross-group',history:[]}}}),/tier-compatible/)
  await assert.rejects(replayOptimStreamBenchmark({...data,qualification:{...qualification,transfer:{...transfer,tier:'none'}}}),/tier-compatible/)
  const partial=await replayOptimStreamBenchmark({...data,qualification:{...qualification,
    transfer:{...transfer,tier:'partial-same-group',trainingSources:[{...training,group:target.group}]}}})
  assert.equal(partial.qualification.transfer.tier,'partial-same-group')
  assert.equal(partial.qualification.transfer.observations,1)
  await assert.rejects(replayOptimStreamBenchmark({...data,qualification:{...qualification,transfer:{...transfer,
    tier:'partial-same-group',trainingSources:[target],history:[{...history[0],sourceSha256:target.sourceSha256}]}}}),/independent target/)
  const actual=await replayOptimStreamBenchmark(data)
  assert.equal(actual.nativeOracle.commonEvaluation.effortReference,1)
  assert.deepEqual(actual.nativeOracle.commonEvaluation.axes,['mean','p5','savings','encode-effort'])
  await withPolicy(async(policy,_m,_e,_l,registry)=>{
    const {compareOptimStreamReplay}=await import('./optimization-measure-synthetic.mjs')
    let probes=0
    const solverModule={...registry,createOptimizationSolver(){
      return {nextProbe(_signal,context){
        assert.equal(context.measurements.length,probes)
        assert.equal(context.catalogue[0].vmafMean,undefined)
        assert.equal(context.probeOptions.feasibilityPolicy.history[0].point.outputBytes,undefined)
        assert.equal(context.probeOptions.feasibilityPolicy.history[0].sourceSha256,training.sourceSha256)
        assert.equal(context.probeOptions.feasibilityPolicy.effortReference,undefined)
        assert.equal(context.qualification,undefined)
        const point=context.catalogue[probes]
        const p=[.25,0,1][probes++]
        context.probeOptions.onDecision({point,reason:'objective-improvement',pending:3-probes,prediction:{sizeFeasibility:p}})
        return point
      }}
    }}
    const result=await compareOptimStreamReplay(policy,{...data,solverModule,
      catalogue:catalogue.map(p=>({...p,vmafMean:99})),
      qualification:{...qualification,transfer:{...transfer,history:[{...history[0],point:{...history[0].point,outputBytes:1}}]}}})
    const run=result.strategies.anchoredReplacementExperimental
    assert.equal(run.firstFeasibleProbe,2)
    assert.equal(run.forecast.scored,3)
    assert.equal(run.forecast.missing,0)
    assert.equal(run.forecast.positive,2)
    assert.equal(run.forecast.brier,(.25**2+1)/3)
    assert.equal(run.forecast.infiniteLosses,1)
    assert.equal(run.forecast.logLoss,null)
    assert.deepEqual(run.checkpoints.map(c=>c.probes),[1,2,3])
    assert.equal(run.checkpoints[0].evidence.commonEvaluation.utility,0)
    assert.ok(run.checkpoints[1].evidence.commonEvaluation.utility>0)
    assert.ok(run.checkpoints.every(c=>c.evidence.commonEvaluation.effortReference===1))
    assert.equal(run.nativeEvidence.commonEvaluation.effortReference,1)
    assert.equal(result.nativeOracle.commonEvaluation.effortReference,1)
  })
})
test('native constrained-rate capture and replay preserve active targets, legal commands and one evaluator', async () => {
  const pure={encoder:'libaom_av1',preset:'8',quality:18,measuredBitDepth:10}
  const constrained={...pure,measuredRateControlMode:'libaom-constrained-quality',measuredTargetRateKbps:1000}
  const higher={...constrained,measuredTargetRateKbps:2000}
  const catalogue=[pure,constrained,higher]
  assert.equal(new Set(catalogue.map(candidateEncodingKey)).size,3)
  assert.equal(new Set(catalogue.map(candidateFamilyKey)).size,3)
  assert.deepEqual(unpackReplayCatalogue(packReplayCatalogue(catalogue)),catalogue)
  for(const point of [{...pure,measuredTargetRateKbps:1000},{...constrained,measuredTargetRateKbps:0},{...constrained,encoder:'x265'}, {...constrained,quality:1.5}])
    assert.throws(()=>candidateEncodingKey(point),/Invalid measured rate-control identity/)
  await withPolicy(async policy=>{
    const modules={eligibility:{verifiedOptimizationDevices:()=>[{encoder:'libaom_av1',declaredPresets:['0','1','2','3','4','5','6','7','8']}]},grain:{supportsGrainPolicyEncoder:()=>true}}
    const options={targetCodecs:['av1'],snapshot:{},fingerprint:'fixture',encoderPolicy:'software',nativeBitDepth:10,metricDomain:'sdr',grainPolicy:'preserve',legacyCapture:false,capturePoints:catalogue}
    const legal=buildLocalSearchCatalogue(policy,modules,options)
    assert.deepEqual(resolveBenchmarkCapturePoints(policy,legal,catalogue,10).map(candidateEncodingKey),catalogue.map(candidateEncodingKey))
    const newlyDeclared={...constrained,preset:'0'}
    const declaredCatalogue=buildLocalSearchCatalogue(policy,modules,{...options,capturePoints:[newlyDeclared]})
    assert.deepEqual(resolveBenchmarkCapturePoints(policy,declaredCatalogue,[newlyDeclared],10).map(candidateEncodingKey),[candidateEncodingKey(newlyDeclared)])
    for(const point of [{...constrained,measuredBitDepth:8},{...constrained,preset:'9'},
      {...constrained,quality:64},{...constrained,measuredTargetRateKbps:0},
      {...constrained,measuredEncoderControl:'aom-grain-4'},{...constrained,gpuId:'gpu'}])
      assert.throws(()=>buildLocalSearchCatalogue(policy,modules,{...options,capturePoints:[point]}),/outside the verified native encoder catalogue/)
    const ordinary=buildLocalSearchCatalogue(policy,modules,{...options,capturePoints:undefined})
    assert.ok(ordinary.length>0&&ordinary.every(p=>p.measuredTargetRateKbps===undefined))
  })
  const metricBasis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',qualityContract:'uncalibrated',vmafMaximum:100,colorEvidence:'embedded',rangeEvidence:'embedded'}
  const measurements=catalogue.map((p,i)=>({...p,metricBasis,outputBytes:[240000,75000,160000][i],sampledDurationSeconds:1,
    encodingDurationMs:[300,190,230][i],probeWallMs:100,vmafMean:[98,90,96][i],vmafP5:[96,85,94][i],
    pooledStructuralVmaf:{frames:10,vmafMean:[98,90,96][i],vmafP5:[96,85,94][i]},cambiMean:1,incompleteMeasurement:false,playbackBlockers:[]}))
  const nativeObjective={metricModel:metricBasis.model,qualityBasis:'symmetric-filtered',sourceBytes:2000000,sourceRate:200000,retainedRate:0,sourceDurationSeconds:10}
  const target={sourceSha256:'a'.repeat(64),group:'target'},training={sourceSha256:'b'.repeat(64),group:'training'}
  const history=[{point:{...constrained},sourceSha256:training.sourceSha256,rateRatio:.6,sourceRateRatio:2,structuralP5:90,structuralMean:95,encodeSecondsPerSampleSecond:.3,probeSecondsPerSampleSecond:.1}]
  const qualification={effortReference:1,referenceBasis:'training-only',checkpoints:[1,2,3],transfer:{evidenceKind:'synthetic-fixture',tier:'cross-group',target,trainingSources:[training],history}}
  const result=await replayOptimStreamBenchmark({catalogue,measurements,qualityProfile:'transparent',maximumOutputBytesPerSecond:200000,probeLimit:3,encodeBudgetMs:10000,costBasis:'probe-wall',objectiveMode:'native-anchored',nativeObjective,solverKinds:['anchored-replacement-experimental'],qualification})
  assert.equal(result.nativeOracle.feasible,2)
  assert.equal(result.qualification.transfer.observations,1)
  const run=result.strategies.anchoredReplacementExperimental
  assert.equal(run.trace.length,3)
  assert.equal(new Set(run.trace.map(r=>r.candidateKey)).size,3)
  assert.ok(run.trace.some(row=>row.candidateKey===candidateEncodingKey(constrained)))
  assert.ok(run.trace.some(row=>row.candidateKey===candidateEncodingKey(higher)))
  assert.equal(run.nativeEvidence.commonEvaluation.utility,result.nativeOracle.commonEvaluation.utility)
})


test('E11 durable physical window coordinates prove all six size impossibilities before completion', async () => {
  const {weightedPanelRateLowerBound}=await import('./optimization-measure-synthetic.mjs')
  // Actual SEARCH133 frozen slots/probabilities/durations and first-window bytes.
  const slots=[4,7,8],durations=[1.001,1.001,1.001],probabilities=[.5,1,1/6]
  const cap=1849676.8015391792
  const bytes=[8898301,8798150,8798150,8741820,8508688,8354740]
  for(const outputBytes of bytes){
    const receipt=[[4,{outputBytes}]]
    const rate=weightedPanelRateLowerBound(receipt,slots,durations,probabilities)
    assert.ok(rate>cap)
    assert.equal(rate,outputBytes/.5/(1.001/.5+1.001+1.001/(1/6)))
    assert.equal(weightedPanelRateLowerBound([...receipt,...receipt],slots,durations,probabilities),undefined)
    assert.ok(weightedPanelRateLowerBound([...receipt,[7,{outputBytes}]],slots,durations,probabilities)>rate)
  }
  assert.equal(weightedPanelRateLowerBound([[0,{outputBytes:bytes[0]}]],slots,durations,probabilities),undefined)
  assert.equal(weightedPanelRateLowerBound([[4,{outputBytes:NaN}]],slots,durations,probabilities),undefined)
  assert.equal(weightedPanelRateLowerBound([],slots,durations,probabilities),undefined)
})
