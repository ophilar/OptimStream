import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, rm, writeFile, copyFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { withPolicy } from './optimization-replay.mjs'
import { approvedAuditScope, coldAuditBlockSeconds, planProgressiveReserve, prospectiveFinalistReserveAdmission, progressiveAuditHasPendingWork, validateFrozenSamplingPlan, resolveFrozenSamplingPlanIdentity, weightedTuningMeasurementScope, freezeSamplingRevealOrder, chooseProgressiveAuditBatch, createIndependentFinalistPanel, auditProgressiveRecommendationSet, captureMatchedCataloguePanels, createProgressiveAuditReceiptCache, orderIndependentAuditPlan, selectionApprovalBinding, qualifiedObservationBinding } from '../src/main/services/OptimizationFinalistValidation.mjs'
import { candidateEncodingKey, candidateFamilyKey, optimStreamMeasurementKey, hashOptimStreamSourceIdentity, resolveOptimStreamSourceIdentity } from '../src/main/services/transcoding/OptimStreamSourceIdentity.mjs'
import { test } from 'node:test'
import { matchedQualityFidelityContext, controlContrastAuditProgress } from './optimization-measure-synthetic.mjs'
import { evaluateJointGaussianPayoff } from '@fluxcommon/optimization'
import { planColdTemporalContextPilot, parseTemporalContextFrameHashes, sameTemporalContextFrames, pairTemporalContextTrial, summarizeMatchedContextEvidence, observeMatchedContextCorpus, fullFileCalibrationPolicyScope, boundFullFileQualificationScope, installFullFileCalibration, assignFullFileCalibrationCohort, registerFullFileCalibrationPlan, collectFullFileCalibrationTrajectory, calibratedPanelEconomicHeadroom, calibratedFullFileEconomicHeadroom, evaluateFullFileApproval, evaluateAuditedStagingApproval, resolveCalibratedCardinality, applyCalibratedCardinality, captureFullFileReference, createFullFileReferenceObserver, assembleFullFileCalibration, resolveFullFileCalibration, resolveSelectedOutputQuality, calibratedOutputQualityBinding, canonicalPriorSourceKeys, assertReferenceTrainingContext, evaluateResearchAuditStop, assembleJointReferenceCalibration, usesIsolatedJointEvidence, createJointReferenceObserver, evaluateLiveJointEpoch, evaluateJointDecisionEnvelope, calibrateJointDecisionResolution, replayJointDecision, replayJointCatalogueTrajectory } from './optimstream-adaptive-calibration.mjs'
import { evaluateOutputContinuation, shadowQualificationChoice, linkedFidelityOutputEvidence, priceAuditCompletion, priceProbeAuditCompletion, priceRefinementAuditCompletion, refinementContinuationHistory, priceJointAuditReveal, priceJointAcquisitionCompletion, priceAdaptiveAuditReveal, outputRevealUtility, estimateOutputOpportunityRate, stagedOutputScenarios, priceStagedOutputAction, fidelityTransferGeometry, fidelityPairSupport, historicalFidelityPairs, modelMatchedOutputErrors, expectedGainWithMatchedOutputErrors, matchedOutputContextPairs, provisionalRecommendationSet, isFeasibleAnchoredRecommendation, summarizeRecommendationProjection, summarizeMeasuredActionDomain, createMeasuredSubsetRefinement, compatibleRefinedKeys, createNestedFidelityProgression, chooseConcurrentScoreCapacity, summarizeConcurrentActionDomain, accumulatePairedDiscrepancy, completedOutputDiscrepancies, widenWithPairedDiscrepancy, evaluateJointActionEconomics, jointEconomicStopReceipt, jointSearchCompletion, preferredProbeAcquisition, measuredAuditPair, estimateConcurrentBatchCost, selectRecommendationAction, nominateAuditReplacementPool, measureBatchMarginalUtility, matchedRecommendationPanelEvidence, boundJointRecommendationGap, estimateFidelityAction, estimateJointFidelityAction, estimateIncrementalFidelitySeconds, nominateConcurrentRefinement, buildMixedMeasuredActionPanel, summarizeMixedConcurrentDomain, summarizeProbeMeasuredConcurrentDomain, combineConcurrentActionDomains, matchedFidelityFrameEvidence, measuredFidelityPair, recommendationQuality, recommendationVideoRate, recommendationEncodeEffort, measuredRecommendationPoints, selectAnchoredRecommendationSet, measuredRecommendationSet, prepareAnchoredReplacementGain, prepareJointQualityDiscovery, measureMarginalUtility, estimateMarginalUtilityRate, estimateTitleMarginalUtilityRate, estimatedEconomicBound, recommendationUtilityAxes } from '../src/main/services/OptimStreamRecommendationSet.mjs'
import { estimateJointOutcomeCorrelation, estimateJointOutcomeCovariance, evaluateJointPosteriorHypervolumePayoff, prepareJointPosteriorHypervolumePayoff, compareJointPosteriorPayoffReplay, qualityAnchorValue, compareQualityAnchorValues } from '../src/main/services/OptimStreamRecommendationSet.mjs'

const p = (key, mean, p5, savings, effort) => ({ key, mean, p5, savings, effort })
const sample = [p('quality', .99, .98, .1, 2), p('compact', .9, .89, .8, 1),
  p('fast', .96, .95, .4, .2), p('other-anchor', .98, .99, .09, 1.8),
  p('dominated', .8, .8, .1, 3)]

test('terminal roles keep quality lexicographic and allow a distinct saver', () => {
  const rows = [p('high', .96, .94, .2, 2), p('lower', .93, .90, .7, 1), {...p('saver', .91, .88, .8, .5), spaceSaverOnly: true}]
  const result = selectAnchoredRecommendationSet(rows)
  assert.equal(result.roles.quality, 'high')
  assert.equal(result.roles['space-saver'], 'saver')
  assert.equal(result.value[1], .94)
})

test('stage-1 quality anchor is P5-first and admission-aware', () => {
  const gate={vmafMean:95,vmafP5:92}
  assert.deepEqual(qualityAnchorValue([
    p('mean-heavy',.99,.92,.1), {...p('p5-anchor',.95,.94,.1),primaryMean:.95,primaryP5:.94}], {primaryQualityGate:gate}), [1,.94,.95])
  assert.deepEqual(qualityAnchorValue([p('lower',.97,.91,.2)], {primaryQualityGate:gate}), [0,0,0])
  assert.deepEqual(qualityAnchorValue([{...p('saver',.99,.99,.2),spaceSaverOnly:true}]), [0,0,0])
  assert.deepEqual(qualityAnchorValue([{key:'oversized',mean:.99,p5:.99,savings:0}]), [0,0,0])
  assert.deepEqual(qualityAnchorValue([p('missing-primary',.99,.99,.2)], {primaryQualityGate:gate,separatePrimary:true}), [0,0,0])
  assert.equal(compareQualityAnchorValues([1,.94,.95],[1,.92,.99])>0,true)
  assert.equal(compareQualityAnchorValues([1,.94,.95],[1,.94,.95]),0)
  assert.equal(compareQualityAnchorValues([1,.94,.95],[0,1,1])>0,true)
})

test('same-draw stage-one quote values feasible P5-first anchor rather than lower-role hypervolume', () => {
  const scope={objective:'quality-discovery',baselinePoints:[],candidateKey:'candidate',
    axes:['mean','p5','log-rate'],primaryQualityGate:{vmafMean:95,vmafP5:92},
    spaceSaverAdmission:{qualityGate:{vmafMean:90,vmafP5:88},maximumOutputBytes:900},
    sourceBytes:1000,costSeconds:2}
  const quote=(mean,p5,rate=.8,extra={})=>evaluateJointPosteriorHypervolumePayoff({
    ...scope,...extra,channels:[{mean,sd:0},{mean:p5,sd:0},{mean:Math.log(rate),sd:0}]})
  const high=quote(.95,.94), higherMean=quote(.99,.92), lower=quote(.97,.91)
  assert.ok(compareQualityAnchorValues(high.qualityGainPerSecond,higherMean.qualityGainPerSecond)>0)
  assert.ok(Math.abs(high.qualityGain[0]-1)<1e-12)
  assert.ok(Math.abs(high.qualityGain[1]-.94)<1e-12)
  assert.deepEqual(lower.qualityGain,[0,0,0])
  assert.deepEqual(quote(.99,.98,1.1).qualityGain,[0,0,0])
  const baselinePoints=[p('anchor',.95,.94,.1)]
  assert.deepEqual(quote(.99,.92,.8,{baselinePoints}).qualityGain,[0,0,0])
  const improved=quote(.96,.95,.8,{baselinePoints,integrationMethod:'monte-carlo',sampleCount:8,replicateCount:3})
  assert.ok(Math.abs(improved.qualityGain[1]-.01)<1e-12)
  assert.equal(improved.qualityGain[0],0)
  assert.equal(quote(.97,.91,.8,{objective:'anchored-replacement'}).qualityGain,undefined)
})

test('canonical action selector compares ordered quality quotes only within stage one',()=>{
  const quality={kind:'probe',costSeconds:2,gainPerSecond:.01,qualityGainPerSecond:[0,.02,-.01]}
  const savings={kind:'refine',costSeconds:2,gainPerSecond:.2,qualityGainPerSecond:[0,.01,.1]}
  assert.equal(selectRecommendationAction({probe:quality,refinements:[savings],phase:'quality-discovery'}),quality)
  assert.equal(selectRecommendationAction({probe:quality,refinements:[savings],phase:'recommendation-search'}),savings)
  const zero={...quality,qualityGainPerSecond:[0,0,0]}
  const scalarOnly={kind:'refine',costSeconds:1,gainPerSecond:10}
  assert.equal(selectRecommendationAction({probe:zero,refinements:[scalarOnly],phase:'quality-discovery'}),undefined)
  const unpriced={kind:'probe',costSeconds:2}
  assert.equal(selectRecommendationAction({probe:unpriced,refinements:[scalarOnly],phase:'quality-discovery'}),unpriced)
})

test('optimistic terminal bounds do not displace a priced audit or refinement', async () => {
  const { selectRecommendationAction } = await import('../src/main/services/OptimStreamRecommendationSet.mjs')
  const priced = { kind: 'refine', costSeconds: 1, gainPerSecond: 2 }
  const selected = selectRecommendationAction({
    probe: undefined,
    refinements: [priced],
    cold: [{ kind: 'probe', costSeconds: 1, terminalAcquisitionBound: { optimisticGainUpper: 100 } }],
    remainingSeconds: 2,
  })
  assert.equal(selected, priced)
  assert.equal(selectRecommendationAction({ probe: undefined, refinements: [], cold: [], remainingSeconds: 2 }), undefined)
})


test('one space-saver is permitted without a high anchor and cannot displace high quality or speed roles',()=>{
  const model={model:'fixture'},unapproved={key:'raw',metricBasis:model,vmafMean:99,vmafP5:98,outputBytes:80,sampledDurationSeconds:1,encodingDurationMs:100}
  const options={sourceBytes:100,durationSeconds:1,retainedBytesPerSecond:0,maximumVideoRate:100,candidateKey:row=>row.key,comparable:()=>true}
  assert.equal(measuredRecommendationPoints([unapproved],options).length,1)
  assert.deepEqual(measuredRecommendationPoints([unapproved],{...options,recommendationTier:()=>undefined}),[])
  const lower={...p('space-saver',.96,.95,.55,.1),spaceSaverOnly:true}
  const other={...p('other-lower',.95,.94,.4,.05),spaceSaverOnly:true}
  const high=p('high-quality',.94,.93,.2,.8),fast=p('high-speed',.93,.92,.3,.3)
  const only=selectAnchoredRecommendationSet([lower,other]);assert.deepEqual(only.keys,['space-saver'])
  assert.deepEqual(only.qualityAnchorKeys,[]);assert.equal(only.fastestObservedSampleKey,undefined);assert.equal(only.spaceSaverKey,lower.key)
  const mixed=selectAnchoredRecommendationSet([lower,other,high,fast]);assert.equal(mixed.keys[0],high.key)
  assert.equal(mixed.fastestObservedSampleKey,undefined);assert.equal(mixed.spaceSaverKey,lower.key);assert.ok(mixed.keys.includes(lower.key));assert.ok(!mixed.keys.includes(other.key))
  const refined=createMeasuredSubsetRefinement([lower,other,high,fast]);while(!refined.snapshot().complete)refined.step()
  assert.ok(refined.snapshot().keysByCardinality.every(keys=>keys.filter(key=>[lower.key,other.key].includes(key)).length<=1))
})

test('empty anchored replacement uses positive-part normalized HV and saver admission',()=>{
  assert.deepEqual(selectAnchoredRecommendationSet([]).keys,[])
  const gate={vmafMean:95,vmafP5:93}
  const admission={qualityGate:{vmafMean:90,vmafP5:89},maximumOutputBytes:80}
  const base={baselinePoints:[],channelCount:3,axes:['mean','p5','log-rate'],sourceBytes:100,primaryQualityGate:gate,spaceSaverAdmission:admission,
    integrationMethod:'gauss-hermite',quadratureOrder:3}
  const saver=prepareJointPosteriorHypervolumePayoff(base)?.({candidateKey:'saver',channels:[{mean:.94,sd:0},{mean:.90,sd:0},{mean:Math.log(.8),sd:0}]})
  assert.ok(Math.abs(saver.expectedRawGain-Math.sqrt(.94*.90)*.2)<1e-12)
  const rejected=prepareJointPosteriorHypervolumePayoff(base)?.({candidateKey:'rejected',channels:[{mean:.94,sd:0},{mean:.90,sd:0},{mean:Math.log(.91),sd:0}]})
  assert.equal(rejected.expectedRawGain,0)
  const high=prepareJointPosteriorHypervolumePayoff(base)?.({candidateKey:'high',channels:[{mean:.96,sd:0},{mean:.94,sd:0},{mean:Math.log(.95),sd:0}]})
  assert.ok(Math.abs(high.expectedRawGain-Math.sqrt(.96*.94)*.05)<1e-12)
})

test('prepared mixed-tier replacement preserves canonical high anchors and one saver',()=>{
  const high=p('high',.96,.94,.05,2), saver={...p('saver',.91,.90,.2,.4),spaceSaverOnly:true}, stronger=p('stronger-saver',.94,.92,.3,.1)
  const baseline=[high,saver], reference=3.5
  const primaryQualityGate={vmafMean:95,vmafP5:93},spaceSaverAdmission={qualityGate:{vmafMean:90,vmafP5:89},maximumOutputBytes:80}
  const prepared=prepareJointPosteriorHypervolumePayoff({baselinePoints:baseline,channelCount:4,axes:['mean','p5','log-rate','log1p-effort'],effortReference:reference,sourceBytes:100,primaryQualityGate,spaceSaverAdmission,integrationMethod:'gauss-hermite'})
  const actual=prepared?.({candidateKey:stronger.key,channels:[{mean:stronger.mean,sd:0},{mean:stronger.p5,sd:0},{mean:Math.log1p(-stronger.savings),sd:0},{mean:Math.log1p(stronger.effort),sd:0}]})
  assert.deepEqual(actual?.utilityAxes,recommendationUtilityAxes(reference))
  const expected=selectAnchoredRecommendationSet([high,saver,{...stronger,spaceSaverOnly:true}],{effortReference:reference})
  const before=selectAnchoredRecommendationSet(baseline,{effortReference:reference}).bounds.at(-1)?.lower??0
  const after=expected.bounds.at(-1)?.lower??0
  assert.ok(Math.abs(actual?.expectedRawGain-Math.max(0,after-before))<1e-12)
  assert.ok(Math.abs(actual?.expectedSignedRawGain-(after-before))<1e-12)
  assert.equal(expected.keys[0],high.key)
  const lowerOnly=selectAnchoredRecommendationSet([saver,{...stronger,spaceSaverOnly:true}],{effortReference:reference})
  assert.equal(lowerOnly.keys[0],stronger.key)
})

test('prepared posterior replacement exactly matches a complete selector on every draw', () => {
  const bases = [
    [p('a', .9, .9, .15, .2)],
    [p('z', .97, .96, .2, .7), p('a', .9, .8, .8, .5)],
    sample,
    [p('z', .95, .95, .5, .5), p('a', .95, .95, .5, .5),
      p('low', .9, .9, .2, 1), p('tiny', 1e-11, 1e-12, 1e-10, 1)],
  ]
  const cases = [
    { mean: .96, p5: .97, savings: .4, effort: .6, sd: 0 },
    { mean: .8, p5: .8, savings: .01, effort: 2.1, sd: 0 },
    { mean: .95, p5: .95, savings: .5, effort: .5, sd: 0 },
    { mean: .9, p5: .89, savings: .5, effort: .7, sd: .07 },
    { mean: 1e-11, p5: 1e-12, savings: 1e-10, effort: 1e-10, sd: 1e-12 },
  ]
  for (const points of bases) for (const dimensions of [3, 4]) {
    const baselinePoints = dimensions === 3 ? points.map(({ effort, ...row }) => row) : points
    const effortReference = dimensions === 4 ? 3.5 : undefined
    const baseline = selectAnchoredRecommendationSet(baselinePoints, { effortReference }).bounds.at(-1).lower
    for (const c of cases) for (const dependence of ['independent', 'rank-deficient', 'near-singular']) {
      const correlation = Array.from({length:dimensions}, (_, i) => Array.from({length:dimensions}, (_, j) =>
        i===j ? 1 : dependence==='independent' ? 0 : dependence==='rank-deficient' ? 1 : 1-1e-10))
      const channels = [{ mean:c.mean, sd:c.sd }, { mean:c.p5, sd:c.sd },
        { mean:Math.log1p(-c.savings), sd:c.sd },
        ...(dimensions===4?[{mean:Math.log1p(c.effort),sd:c.sd}]:[])]
      const candidateKey = '0-candidate'
      const integration = { channels, correlation, integrationMethod:'monte-carlo', sampleCount:257, randomSeed:'prepared-parity' }
      const actual = evaluateJointPosteriorHypervolumePayoff({
        baselinePoints, candidateKey, effortReference, ...integration,
      })
      const expected = evaluateJointGaussianPayoff({ ...integration, trackMeaningful:true, payoff:([mean,p5,logRate,logEffort])=>{
        const savings=-Math.expm1(logRate)
        const effort=dimensions===4 ? Math.expm1(logEffort) : undefined
        if (![mean,p5].every(v=>Number.isFinite(v)&&v>=0&&v<=1) ||
          !Number.isFinite(savings)||savings<=0||savings>1||
          dimensions===4&&!(Number.isFinite(effort)&&effort>0))return undefined
        const candidate={key:candidateKey,mean,p5,savings,...(dimensions===4?{effort}:{})}
        const utility=selectAnchoredRecommendationSet([...baselinePoints,candidate],{effortReference}).bounds.at(-1).lower
        const signed=utility-baseline
        return {gain:signed,meaningful:signed>0}
      } })
      assert.equal(actual?.baselineAnchoredHypervolume,baseline)
      for(const key of ['feasibleProbability','scenarios'])
        assert.deepEqual(actual?.[key],expected?.[key], JSON.stringify({dimensions,dependence,c,key}))
      assert.equal(actual?.expectedRawGain,expected?.expectedMeaningfulGain)
      assert.equal(actual?.expectedSignedRawGain,expected?.expectedRawGain)
      assert.equal(actual?.monteCarloStandardError.rawGain,expected?.monteCarloStandardError.meaningfulGain)
      assert.equal(actual?.monteCarloStandardError.signedRawGain,expected?.monteCarloStandardError.rawGain)
    }
  }
})

test('balanced selection does not force faster coverage',()=>{
  const points=[p('quality',.99,.98,.1,2),p('compact',.96,.93,.8,1),p('fast',.96,.95,.4,.2),
    p('other-anchor',.98,.99,.09,1.8)]
  const candidate=p('new-faster',.95,.92,.001,.001),effortReference=3.5
  const before=selectAnchoredRecommendationSet(points,{effortReference})
  const after=selectAnchoredRecommendationSet([...points,candidate],{effortReference})
  const delta=after.bounds.at(-1).lower-before.bounds.at(-1).lower
  assert.deepEqual(before.keys,['other-anchor','compact','fast'])
  assert.deepEqual(after.keys,['other-anchor','compact','fast'])
  assert.equal(delta,0)
  const checkpoint={baselinePoints:points,candidateKey:candidate.key,effortReference,utilityAxes:recommendationUtilityAxes(effortReference),
    channels:[{mean:candidate.mean,sd:0},{mean:candidate.p5,sd:0},{mean:Math.log1p(-candidate.savings),sd:0},
      {mean:Math.log1p(candidate.effort),sd:0}],approximationExpectedGain:0,observedOutcome:candidate}
  const result=evaluateJointPosteriorHypervolumePayoff(checkpoint)
  assert.equal(result.feasibleProbability,1)
  assert.equal(result.expectedRawGain,0)
  assert.ok(Math.abs(result.expectedSignedRawGain-delta)<1e-14)
  assert.equal(result.payoffKind,'expected-positive-part-hypervolume-improvement')
  const replay=compareJointPosteriorPayoffReplay([checkpoint]).checkpoints[0]
  assert.equal(replay.realizedRawGain,0)
  assert.equal(replay.realizedSignedRawGain,delta)
  assert.ok(Math.abs(replay.expectedSignedRawJointGain-delta)<1e-14)
})

test('quality-discovery posterior and replay reward only quality on the feasible domain', () => {
  const baselinePoints=[p('base',.96,.94,.15)]
  const channels=[{mean:.96,sd:0},{mean:.94,sd:0},{mean:Math.log(.1),sd:0}]
  const fixture={baselinePoints,candidateKey:'probe',channels,approximationExpectedGain:0}
  const discovery=evaluateJointPosteriorHypervolumePayoff({...fixture,objective:'quality-discovery'})
  const replacement=evaluateJointPosteriorHypervolumePayoff({...fixture,objective:'anchored-replacement'})
  assert.equal(discovery.expectedRawGain,0)
  assert.ok(replacement.expectedRawGain>.67)
  assert.equal(discovery.baselineQualityHypervolume, .96*.94)
  assert.equal(discovery.baselineAnchoredHypervolume,undefined)
  const improved=[{mean:.98,sd:0},channels[1],{mean:Math.log(.99),sd:0}]
  const expected=(.98-.96)*.94
  const result=evaluateJointPosteriorHypervolumePayoff({...fixture,channels:improved,objective:'quality-discovery'})
  assert.ok(Math.abs(result.expectedRawGain-expected)<1e-12)
  assert.equal(evaluateJointPosteriorHypervolumePayoff({...fixture,objective:'quality-discovery',
    channels:[...improved.slice(0,2),{mean:.01,sd:0}]}).expectedRawGain,0)
  const observedOutcome={mean:.96,p5:.94,savings:.9}
  const replay=compareJointPosteriorPayoffReplay([
    {...fixture,objective:'quality-discovery',observedOutcome},
    {...fixture,objective:'anchored-replacement',utilityAxes:recommendationUtilityAxes(),observedOutcome},
  ])
  assert.equal(replay.checkpoints[0].realizedRawGain,0)
  assert.ok(replay.checkpoints[1].realizedRawGain>.67)
  assert.equal(replay.summary.meanExpectedJointGain,undefined)
  assert.equal(replay.summary.byObjective['quality-discovery'].meanExpectedJointGain,0)
  assert.ok(replay.summary.byObjective['anchored-replacement'].meanExpectedJointGain>.67)
})

test('replay preserves checkpoint bytes and saver admission for anchored empty-frontier outcomes', () => {
  const checkpoint={objective:'anchored-replacement',utilityAxes:recommendationUtilityAxes(),baselinePoints:[],candidateKey:'saver',
    axes:['mean','p5','log-rate'],sourceBytes:100,primaryQualityGate:{vmafMean:95,vmafP5:93},
    spaceSaverAdmission:{qualityGate:{vmafMean:90,vmafP5:89},maximumOutputBytes:80},
    channels:[{mean:.94,sd:0},{mean:.90,sd:0},{mean:Math.log(.8),sd:0}],
    approximationExpectedGain:0,observedOutcome:{mean:.94,p5:.90,savings:.2}}
  const direct=evaluateJointPosteriorHypervolumePayoff(checkpoint)
  assert.ok(direct.expectedRawGain>0)
  const replay=compareJointPosteriorPayoffReplay([checkpoint]).checkpoints[0]
  assert.equal(replay.payoffBasis,'raw')
  assert.ok(Math.abs(replay.expectedJointGain-Math.sqrt(.94*.90)*.2)<1e-12)
  assert.equal(compareJointPosteriorPayoffReplay([{...checkpoint,utilityAxes:undefined}]),undefined)
  assert.equal(compareJointPosteriorPayoffReplay([{...checkpoint,utilityAxes:['mean','p5','savings']}]),undefined)
  assert.ok(Math.abs(replay.realizedRawGain-Math.sqrt(.94*.90)*.2)<1e-12)
  assert.equal(replay.observedOutcomeStatus,'feasible')
  assert.equal(compareJointPosteriorPayoffReplay([checkpoint],{sourceBytes:101}),undefined)
})

test('joint quality payoff prices the first feasible point from an empty frontier', () => {
  const options={objective:'quality-discovery',baselinePoints:[],candidateKey:'first',
    channels:[{mean:.9,sd:0},{mean:.8,sd:0},{mean:Math.log(.5),sd:0}],
    integrationMethod:'monte-carlo',sampleCount:8,
  }
  const result=evaluateJointPosteriorHypervolumePayoff(options)
  assert.equal(result?.baselineQualityHypervolume,0)
  assert.ok(Math.abs(result.expectedRawGain-.72)<1e-12)
  assert.equal(result.feasibleProbability,1)
  const blocked=evaluateJointPosteriorHypervolumePayoff({...options,
    channels:[...options.channels.slice(0,2),{mean:Math.log(1.2),sd:0}]})
  assert.equal(blocked?.expectedRawGain,0)
  assert.equal(blocked?.feasibleProbability,0)
  const anchored=evaluateJointPosteriorHypervolumePayoff({...options,objective:'anchored-replacement'})
  assert.equal(anchored?.baselineAnchoredHypervolume,0)
  const withResolution={outcomeResolution:{version:1,qualityMean:1,qualityP5:1,sourceBytes:1000,sourceDurationSeconds:10,policyId:'test'},
    sourceBytes:1000,sourceDurationSeconds:10}
  const explicit=evaluateJointPosteriorHypervolumePayoff({...options,...withResolution})
  assert.equal(explicit?.expectedRawGain,result.expectedRawGain)
  assert.equal(explicit?.expectedMeaningfulGain,undefined)
  assert.equal(explicit?.meaningfulProbability,undefined)
  const replay=compareJointPosteriorPayoffReplay([{...options,approximationExpectedGain:.7,
    observedOutcome:{mean:.9,p5:.8,logRate:Math.log(.5)}}],withResolution)
  assert.ok(Math.abs(replay.checkpoints[0].expectedJointGain-.72)<1e-12)
  assert.ok(Math.abs(replay.checkpoints[0].realizedRawGain-.72)<1e-12)
  assert.equal(replay.checkpoints[0].realizedMeaningfulGain,undefined)
})

test('joint replay keeps first-discovery raw and later materiality payoffs distinct in the same objective', () => {
  const first={objective:'quality-discovery',baselinePoints:[],candidateKey:'first',approximationExpectedGain:.7,
    channels:[{mean:.9,sd:0},{mean:.8,sd:0},{mean:Math.log(.5),sd:0}]}
  const next={...first,baselinePoints:[p('first',.9,.8,.5)],candidateKey:'next',approximationExpectedGain:.1,
    channels:[{mean:.98,sd:0},{mean:.97,sd:0},{mean:Math.log(.5),sd:0}]}
  const replay=compareJointPosteriorPayoffReplay([first,next],{
    outcomeResolution:{version:1,qualityMean:1,qualityP5:1,sourceBytes:1000,sourceDurationSeconds:10,policyId:'test'},
    sourceBytes:1000,sourceDurationSeconds:10})
  assert.deepEqual(replay.checkpoints.map(row=>row.payoffBasis),['raw','meaningful'])
  assert.equal(replay.summary.meanExpectedJointGain,undefined)
  assert.equal(replay.summary.byObjective['quality-discovery'].meanExpectedJointGain,undefined)
  assert.equal(replay.summary.byObjective['quality-discovery'].byPayoffBasis.raw.count,1)
  assert.equal(replay.summary.byObjective['quality-discovery'].byPayoffBasis.meaningful.count,1)
})

test('posterior payoff equals complete recommendation selection on every shared draw', () => {
  for (const dimensions of [3,4]) {
    const effortReference=dimensions===4?4:undefined
    const baselinePoints=dimensions===4?sample:sample.map(({effort,...point})=>point)
    const channels=[{mean:.94,sd:.05},{mean:.92,sd:.04},{mean:Math.log(.5),sd:.7},
      ...(dimensions===4?[{mean:Math.log1p(.8),sd:.35}]:[])]
    const rateScale=.9
    const integrationMethod='monte-carlo',sampleCount=128,randomSeed='bound-equality'
    const baseline=selectAnchoredRecommendationSet(baselinePoints,{effortReference}).bounds.at(-1).lower
    const expected=evaluateJointGaussianPayoff({channels,integrationMethod,sampleCount,randomSeed,trackMeaningful:true,
      payoff:([mean,p5,logRate,logEffort])=>{
        const savings=rateScale * -Math.expm1(logRate)
        const effort=dimensions===4?Math.expm1(logEffort):undefined
        if(!(mean>=0&&mean<=1&&p5>=0&&p5<=1&&savings>0&&savings<=1)||
          dimensions===4&&!(effort>0))return undefined
        const point=p('probe',mean,p5,savings,effort)
        const result=selectAnchoredRecommendationSet([...baselinePoints,point],{effortReference})
        const signed=result.bounds.at(-1).lower-baseline
        return {gain:signed,meaningful:signed>0}
      }})
    const actual=evaluateJointPosteriorHypervolumePayoff({baselinePoints,candidateKey:'probe',channels,
      effortReference,rateScale,integrationMethod,sampleCount,randomSeed})
    assert.equal(actual.expectedRawGain,expected.expectedMeaningfulGain)
    assert.equal(actual.expectedSignedRawGain,expected.expectedRawGain)
    assert.equal(actual.feasibleProbability,expected.feasibleProbability)
    assert.equal(actual.monteCarloStandardError.rawGain,expected.monteCarloStandardError.meaningfulGain)
    assert.equal(actual.monteCarloStandardError.signedRawGain,expected.monteCarloStandardError.rawGain)
  }
})

test('joint covariance preserves explicit axes and measured cross-axis dependence', () => {
  const result = estimateJointOutcomeCovariance([[1, 2, 4], [3, 4, 8], [5, 6, 12]], ['mean', 'p5', 'log-rate'])
  assert.deepEqual(result?.axes, ['mean', 'p5', 'log-rate'])
  assert.equal(result?.observations, 3)
  assert.deepEqual(result?.mean, [3, 4, 8])
  assert.deepEqual(result?.covariance, [[4, 4, 8], [4, 4, 8], [8, 8, 16]])
  assert.equal(result?.statisticalCoverage, false)
  assert.equal(estimateJointOutcomeCovariance([[1, 2], [3]], ['a', 'b']), undefined)
})

test('joint covariance preserves valid zero-variance axes', () => {
  const correlation=estimateJointOutcomeCorrelation([
    {mean:.90,p5:.88,savings:.20}, {mean:.92,p5:.89,savings:.25},
  ])
  assert.ok(correlation)
  const result=evaluateJointPosteriorHypervolumePayoff({
    baselinePoints:[p('base',.90,.88,.20)],candidateKey:'probe',
    channels:[{mean:.92,sd:.01},{mean:.89,sd:.01},{mean:Math.log(.7),sd:.01}],
    covariance:[[.01,0,0],[0,.01,0],[0,0,0]],quadratureOrder:2,
  })
  assert.ok(result)
})

test('joint posterior payoff applies materiality and hypervolume to the same draw', () => {
  const result=evaluateJointPosteriorHypervolumePayoff({
    baselinePoints:[p('base',.95,.90,.20,.5)],candidateKey:'probe',effortReference:1,
    channels:[{mean:.96,sd:.001},{mean:.91,sd:.001},{mean:Math.log(.6),sd:.001},{mean:Math.log1p(.4),sd:.001}],
    correlation:Array.from({length:4},(_,i)=>Array.from({length:4},(_,j)=>i===j?1:0)),
    sourceBytes:1000,sourceDurationSeconds:10,
    outcomeResolution:{version:1,qualityMean:.1,qualityP5:.1,savingsAbsoluteBytes:1,savingsRelative:.001,
      encodeTimeAbsoluteSeconds:.1,encodeTimeRelative:.01,sourceBytes:1000,sourceDurationSeconds:10,policyId:'test'},
  })
  assert.equal(result?.scenarios,81)
  assert.equal(result?.evidence,'joint-posterior-hypervolume-payoff-replay')
  assert.equal(result?.statisticalCoverage,false)
  assert.equal(result?.optimalityCertified,false)
  assert.ok((result?.expectedRawGain??0)>0)
  assert.ok((result?.expectedMeaningfulGain??0)>0)
  assert.equal(result?.meaningfulProbability,1)
  assert.equal(result.expectedSignedRawGain,undefined)
  assert.equal(result.expectedSignedRawGainUnavailableReason,'materiality-uses-second-joint-aggregate')
})

test('joint payoff gates actual primary evidence on the same structural, rate and effort draw', () => {
  const gate={vmafMean:95,vmafP5:92}
  const axes=['mean','p5','log-rate','primary-mean','primary-p5','log1p-effort']
  const common={baselinePoints:[p('base',.95,.93,.20,.5)],candidateKey:'probe',effortReference:1,utilityAxes:recommendationUtilityAxes(1),
    axes,primaryQualityGate:gate,costSeconds:2,quadratureOrder:2}
  const proposal=primaryP5=>({...common,channels:[.99,.98,Math.log(.5),.97,primaryP5,Math.log1p(.4)].map(mean=>({mean,sd:0}))})
  const reject=evaluateJointPosteriorHypervolumePayoff(proposal(.91))
  const accept=evaluateJointPosteriorHypervolumePayoff(proposal(.92))
  assert.equal(reject.feasibleProbability,0)
  assert.equal(reject.expectedRawGain,0)
  assert.ok(accept.feasibleProbability>.999999999)
  assert.ok(accept.expectedRawGain>0)
  assert.equal(accept.expectedRawGainPerSecond,accept.expectedRawGain/2)
  assert.deepEqual(accept.axes,axes)
  const replay=compareJointPosteriorPayoffReplay([{...proposal(.92),approximationExpectedGain:.01,
    observedOutcome:{mean:.99,p5:.98,savings:.5,effort:.4,primaryMean:.97,primaryP5:.91}}])
  assert.equal(replay.checkpoints[0].realizedRawGain,0)
  // The primary-reference ranking pair is also the gate: no redundant dimensions.
  const direct=evaluateJointPosteriorHypervolumePayoff({baselinePoints:[],candidateKey:'probe',objective:'quality-discovery',
    axes:['mean','p5','log-rate'],primaryQualityGate:gate,channels:[.96,.91,Math.log(.5)].map(mean=>({mean,sd:0}))})
  assert.equal(direct.feasibleProbability,0)
  assert.equal(evaluateJointPosteriorHypervolumePayoff({...proposal(.92),axes:axes.slice(0,-1)}),undefined)
  // Identical marginals and admission probability, different dependent gains.
  const dependent=sign=>evaluateJointPosteriorHypervolumePayoff({...common,
    channels:[{mean:.96,sd:.01},{mean:.96,sd:0},{mean:Math.log(.5),sd:0},
      {mean:.97,sd:0},{mean:.92,sd:.01},{mean:Math.log1p(.4),sd:0}],
    correlation:axes.map((_,i)=>axes.map((_,j)=>i===j?1:((i===0&&j===4)||(i===4&&j===0))?sign*.9:0))})
  const positive=dependent(1), negative=dependent(-1)
  assert.equal(positive.feasibleProbability,negative.feasibleProbability)
  assert.ok(positive.expectedRawGain>negative.expectedRawGain)
})

test('joint payoff supports five-point normal quadrature for boundary sensitivity replay', () => {
  const result=evaluateJointPosteriorHypervolumePayoff({
    baselinePoints:[p('base',.90,.88,.20)],candidateKey:'probe',
    channels:[{mean:.95,sd:.01},{mean:.94,sd:.01},{mean:Math.log(.5),sd:.01}],
    quadratureOrder:5,
  })
  assert.equal(result?.quadratureOrder,5)
  assert.equal(result?.scenarios,125)
  assert.ok(Number.isFinite(result?.expectedRawGain))
})

test('joint payoff Monte Carlo mode is deterministic and reports sampling error', () => {
  const options={
    baselinePoints:[p('base',.90,.88,.20)],candidateKey:'probe',
    channels:[{mean:.95,sd:.08},{mean:.90,sd:.08},{mean:Math.log(.5),sd:1}],
    integrationMethod:'monte-carlo',sampleCount:2048,randomSeed:'replay-seed',
  }
  const first=evaluateJointPosteriorHypervolumePayoff(options)
  const second=evaluateJointPosteriorHypervolumePayoff(options)
  assert.deepEqual(first,second)
  assert.equal(first?.integrationMethod,'monte-carlo')
  assert.equal(first?.sampleCount,2048)
  assert.equal(first?.scenarios,2048)
  assert.ok(Number.isFinite(first?.monteCarloStandardError?.rawGain))
  assert.equal(evaluateJointPosteriorHypervolumePayoff({ ...options, sampleCount: 0 }),undefined)
})

test('joint Monte Carlo does not invent feasibility under perfect negative dependence', () => {
  const result=evaluateJointPosteriorHypervolumePayoff({
    baselinePoints:[p('base',.01,.01,.2)],candidateKey:'probe',
    channels:[{mean:0,sd:.2},{mean:0,sd:.2},{mean:Math.log(.5),sd:0}],
    correlation:[[1,-1,0],[-1,1,0],[0,0,1]],
    integrationMethod:'monte-carlo',sampleCount:2048,randomSeed:'negative-dependence',
  })
  assert.equal(result?.feasibleProbability,0)
  assert.equal(result?.expectedRawGain,0)
})

test('joint payoff replicated Monte Carlo reports between-replicate error', () => {
  const result=evaluateJointPosteriorHypervolumePayoff({
    baselinePoints:[p('base',.90,.88,.20)],candidateKey:'probe',
    channels:[{mean:.95,sd:.08},{mean:.90,sd:.08},{mean:Math.log(.5),sd:1}],
    integrationMethod:'monte-carlo',sampleCount:512,replicateCount:4,randomSeed:'replicated-replay',
  })
  assert.equal(result?.scenarios,2048)
  assert.equal(result?.replicateCount,4)
  assert.ok(Number.isFinite(result?.monteCarloStandardError?.rawGain))
  assert.equal(evaluateJointPosteriorHypervolumePayoff({
    baselinePoints:[p('base',.90,.88,.20)],candidateKey:'probe',channels:[{mean:.95,sd:.08},{mean:.90,sd:.08},{mean:Math.log(.5),sd:1}],
    integrationMethod:'monte-carlo',sampleCount:512,replicateCount:1,
  }),undefined)
})

test('joint payoff replay reuses captured integration settings unless overridden', () => {
  const checkpoint = {
    baselinePoints: [p('base', .90, .88, .20)], candidateKey: 'probe',utilityAxes:recommendationUtilityAxes(),
    channels: [{mean:.95,sd:.08},{mean:.90,sd:.08},{mean:Math.log(.5),sd:1}],
    approximationExpectedGain: .02, integrationMethod: 'monte-carlo',
    sampleCount: 64, replicateCount: 4, randomSeed: 'checkpoint',
  }
  const expected = evaluateJointPosteriorHypervolumePayoff(checkpoint)
  const [replayed] = compareJointPosteriorPayoffReplay([checkpoint]).checkpoints
  assert.equal(replayed.expectedRawJointGain, expected.expectedRawGain)
  assert.equal(replayed.scenarios, 256)
  assert.equal(replayed.integrationMethod, 'monte-carlo')
  assert.equal(replayed.sampleCount, 64)
  const [overridden] = compareJointPosteriorPayoffReplay([checkpoint], {
    integrationMethod: 'gauss-hermite', quadratureOrder: 2,
  }).checkpoints
  assert.equal(overridden.integrationMethod, 'gauss-hermite')
  assert.equal(overridden.scenarios, 8)
})

test('joint payoff replay reports approximation gaps and observed regret without steering', () => {
  const result=compareJointPosteriorPayoffReplay([{
    checkpointId:'c1', baselinePoints:[p('base',.90,.88,.20)], candidateKey:'probe',utilityAxes:recommendationUtilityAxes(),
    channels:[{mean:.95,sd:.001},{mean:.94,sd:.001},{mean:Math.log(.5),sd:.001}],
    approximationExpectedGain:.01,
    observedOutcome:{mean:.95,p5:.94,savings:.5},
    observedAlternatives:[{mean:.95,p5:.94,savings:.5},{mean:.99,p5:.99,savings:.5}],
  }],{quadratureOrder:2})
  assert.equal(result?.evidence,'matched-joint-payoff-replay')
  assert.equal(result?.statisticalCoverage,false)
  assert.equal(result?.optimalityCertified,false)
  assert.equal(result?.checkpoints.length,1)
  assert.ok(Number.isFinite(result?.checkpoints[0].expectedGainGap))
  assert.ok((result?.checkpoints[0].rawRegret??0)>0)
  assert.equal(result?.summary.count,1)
})

test('joint payoff and replay include retained streams in the same whole-container savings geometry', () => {
  const checkpoint={
    baselinePoints:[p('base',.90,.88,.20)], candidateKey:'probe',utilityAxes:recommendationUtilityAxes(), rateScale:.5,
    rateProjection:'container-savings-v2',
    channels:[{mean:.99,sd:0},{mean:.99,sd:0},{mean:Math.log(.4),sd:0}],
    approximationExpectedGain:0,
    observedOutcome:{mean:.99,p5:.99,logRate:Math.log(.4)},
  }
  // Source = 100, retained = 50, cap = 50, candidate video rate = 20.
  // Whole output = 70, savings = .30, never .80.
  const expected = Math.sqrt(.99*.99)*.3 - Math.sqrt(.90*.88)*.20
  const direct=evaluateJointPosteriorHypervolumePayoff(checkpoint)
  assert.ok(Math.abs(direct.expectedRawGain-expected)<1e-12)
  const result=compareJointPosteriorPayoffReplay([checkpoint])
  assert.ok(Math.abs(result.checkpoints[0].expectedRawJointGain-expected)<1e-12)
  assert.ok(Math.abs(result.checkpoints[0].realizedRawGain-expected)<1e-12)
  for(const ratio of [1,1.1]) {
    const oversize={...checkpoint,channels:[...checkpoint.channels.slice(0,2),{mean:Math.log(ratio),sd:0}],
      observedOutcome:{...checkpoint.observedOutcome,logRate:Math.log(ratio)}}
    const row=compareJointPosteriorPayoffReplay([oversize]).checkpoints[0]
    assert.equal(row.feasibleProbability,0)
    assert.equal(row.expectedRawJointGain,0)
    assert.equal(row.observedOutcomeStatus,'invalid-or-infeasible')
  }
  assert.equal(evaluateJointPosteriorHypervolumePayoff({...checkpoint,baselinePoints:[p('base',.9,.88,.6)]}),undefined)
  // Old live traces with retained streams used a different, unphysical baseline projection.
  assert.equal(compareJointPosteriorPayoffReplay([{...checkpoint,rateProjection:undefined}]),undefined)
})

test('joint payoff rejects non-correlation matrices instead of factoring a lower triangle', () => {
  const channels=[{mean:.95,sd:.01},{mean:.94,sd:.01},{mean:Math.log(.5),sd:.01}]
  const asymmetric=[[1,.2,0],[.1,1,0],[0,0,1]]
  const nonUnitDiagonal=[[1,.2,0],[.2,.99,0],[0,0,1]]
  assert.equal(evaluateJointPosteriorHypervolumePayoff({
    baselinePoints:[p('base',.9,.88,.2)],candidateKey:'probe',channels,correlation:asymmetric,
  }),undefined)
  assert.equal(evaluateJointPosteriorHypervolumePayoff({
    baselinePoints:[p('base',.9,.88,.2)],candidateKey:'probe',channels,correlation:nonUnitDiagonal,
  }),undefined)
})

test('joint payoff does not silently drop an unnormalised effort axis', () => {
  const channels=[{mean:.95,sd:.01},{mean:.94,sd:.01},{mean:Math.log(.5),sd:.01},{mean:Math.log1p(.5),sd:.01}]
  const baseline=[p('base',.9,.88,.2,.4)]
  assert.equal(evaluateJointPosteriorHypervolumePayoff({baselinePoints:baseline,candidateKey:'probe',channels}),undefined)
  assert.ok(evaluateJointPosteriorHypervolumePayoff({baselinePoints:baseline,candidateKey:'probe',channels,effortReference:1}))
  const slow=evaluateJointPosteriorHypervolumePayoff({baselinePoints:baseline,candidateKey:'slow',effortReference:1,
    channels:[{mean:.89,sd:0},{mean:.87,sd:0},{mean:Math.log(.5),sd:0},{mean:Math.log1p(2),sd:0}]})
  assert.equal(slow.feasibleProbability,1)
  assert.equal(slow.expectedRawGain,0)

})

test('joint payoff excludes physically impossible negative-rate draws', () => {
  const result=evaluateJointPosteriorHypervolumePayoff({
    baselinePoints:[p('base',.9,.88,.2)],candidateKey:'probe',
    channels:[{mean:.95,sd:.01},{mean:.94,sd:.01},{mean:Math.log(.01),sd:3}],quadratureOrder:3,
  })
  assert.ok(result)
  assert.ok(result.feasibleProbability<1)
})

test('joint payoff excludes out-of-domain quality draws instead of clamping them', () => {
  const result=evaluateJointPosteriorHypervolumePayoff({
    baselinePoints:[p('base',.9,.88,.2)],candidateKey:'probe',
    channels:[{mean:1.2,sd:0},{mean:.94,sd:0},{mean:Math.log(.5),sd:0}],
  })
  assert.equal(result?.expectedRawGain,0)
  assert.equal(result?.feasibleProbability,0)
})

test('joint three-axis payoff and replay freeze baseline and trial on the same axes', () => {
  const checkpoint = {
    baselinePoints:[p('best',.95,.95,.5,.9),p('other',.9,.9,.4,1)],utilityAxes:recommendationUtilityAxes(),
    candidateKey:'dominated', channels:[{mean:.8,sd:0},{mean:.8,sd:0},{mean:Math.log(.9),sd:0}],
    approximationExpectedGain:0, observedOutcome:{mean:.8,p5:.8,savings:.1,effort:.1},
  }
  assert.equal(evaluateJointPosteriorHypervolumePayoff(checkpoint)?.expectedRawGain,0)
  assert.equal(compareJointPosteriorPayoffReplay([checkpoint])?.checkpoints[0].realizedRawGain,0)
})

test('joint replay distinguishes observed infeasibility from unknown payoff', () => {
  const checkpoint = {
    baselinePoints:[p('base',.7,.65,.2,.4)],candidateKey:'probe',
    channels:[{mean:.9,sd:0},{mean:.85,sd:0},{mean:-.5,sd:0},{mean:Math.log(3),sd:0}],
    effortReference:1,utilityAxes:recommendationUtilityAxes(1), approximationExpectedGain:0,
    observedAlternatives:[{mean:.9,p5:.85,savings:.5,effort:.2}],
  }
  const replay = observedOutcome => compareJointPosteriorPayoffReplay([{...checkpoint, observedOutcome}])?.checkpoints[0]
  const missing=replay(undefined), invalid=replay({mean:NaN,p5:.85,savings:.5,effort:.2})
  assert.equal(missing?.observedOutcomeStatus,'missing')
  assert.equal(invalid?.observedOutcomeStatus,'invalid-or-infeasible')
  for (const row of [missing,invalid]) {
    assert.ok(row?.oracleRawGain>0)
    assert.equal(row?.rawRegret,undefined)
    assert.equal(row?.meaningfulRegret,undefined)
  }
  const noSaving=replay({mean:.9,p5:.85,savings:0,effort:.2})
  assert.equal(noSaving?.observedOutcomeStatus,'invalid-or-infeasible')
  assert.equal(noSaving?.realizedRawGain,0)
  assert.equal(noSaving?.realizedSignedRawGain,0)
  assert.equal(noSaving?.rawRegret,noSaving?.oracleRawGain)
  // The frozen effort reference is a normalization extent, not a time cap.
  const slow=replay({mean:.9,p5:.85,savings:.5,effort:2})
  assert.equal(slow?.observedOutcomeStatus,'feasible')
  assert.equal(slow?.realizedRawGain,0)
  assert.equal(slow?.realizedSignedRawGain,0)
  assert.equal(slow?.rawRegret,slow?.oracleRawGain)
  const posterior=evaluateJointPosteriorHypervolumePayoff(checkpoint)
  assert.equal(posterior?.feasibleProbability,1)
  assert.equal(posterior?.expectedRawGain,0)
  assert.equal(posterior?.expectedSignedRawGain,0)
})

test('joint payoff replicated Monte Carlo pools meaningful probability', () => {
  const options={
    baselinePoints:[p('base',.95,.9,.2)],candidateKey:'probe',
    channels:[{mean:.95,sd:.08},{mean:.90,sd:.08},{mean:Math.log(.6),sd:.6}],
    sourceBytes:1000,sourceDurationSeconds:10,
    outcomeResolution:{version:1,qualityMean:.1,qualityP5:.1,savingsAbsoluteBytes:1,savingsRelative:.001,
      sourceBytes:1000,sourceDurationSeconds:10,policyId:'test'},
    integrationMethod:'monte-carlo',sampleCount:32,
  }
  const probabilities=Array.from({length:4},(_,index)=>
    evaluateJointPosteriorHypervolumePayoff({...options,randomSeed:`m#${index}`})?.meaningfulProbability)
  const pooled=evaluateJointPosteriorHypervolumePayoff({...options,randomSeed:'m',replicateCount:4})
  assert.equal(pooled?.meaningfulProbability,probabilities.reduce((sum,value)=>sum+value,0)/4)
})

test('joint quality discovery does not assume independence for invalid dependence', () => {
  const mean={mean:.95,sd:.01}, p5={mean:.94,sd:.01}, rate={mean:-.5,sd:.01}
  const points=[p('base',.9,.88,.2)]
  const correlation=[[1,.2,0],[.1,1,0],[0,0,1]]
  assert.equal(prepareJointQualityDiscovery(points,{correlation}).expectedGain(mean,p5,rate),undefined)
  assert.ok(prepareJointQualityDiscovery(points).expectedGain(mean,p5,rate)>0)
})

test('joint payoff prices one supplied action cost without inventing a value rate', () => {
  const result=evaluateJointPosteriorHypervolumePayoff({
    baselinePoints:[p('base',.9,.88,.2)],candidateKey:'probe',costSeconds:2,
    channels:[{mean:.95,sd:.01},{mean:.94,sd:.01},{mean:Math.log(.5),sd:.01}],
  })
  assert.equal(result?.costSeconds,2)
  assert.equal(result?.expectedRawGainPerSecond,(result?.expectedRawGain??0)/2)
})

test('selects at most three distinct choices, with a joint-quality anchor and stable order', () => {
  const r = selectAnchoredRecommendationSet(sample, { effortReference: 4 })
  assert.deepEqual(r.axes,['mean','p5','savings','encode-effort'])
  assert.deepEqual(r.utilityAxes,recommendationUtilityAxes(4))
  assert.equal(r.keys.length, 3)
  assert.equal(new Set(r.keys).size, r.keys.length)
  assert.ok(r.keys.some(key => r.qualityAnchorKeys.includes(key)))
  assert.deepEqual(r.qualityAnchorKeys, ['other-anchor', 'quality'])
  assert.deepEqual(r, selectAnchoredRecommendationSet([...sample].reverse(), { effortReference: 4 }))
  assert.equal(r.optimalityCertified, false)
})

test('quality anchor remains the highest-quality feasible point when savings differ', () => {
  const rows = [
    p('highest-quality', .99, .99, .05, 4),
    p('smaller', .90, .90, .95, .1),
    p('other-quality', .98, .995, .06, 4),
  ]
  const result = selectAnchoredRecommendationSet(rows, { effortReference: 5 })
  assert.equal(result.keys[0], 'other-quality')
  assert.deepEqual(result.qualityAnchorKeys, ['highest-quality', 'other-quality'])
})

test('stage two uses one geometric quality coordinate while stage one stays raw and quality first',()=>{
  assert.deepEqual(recommendationUtilityAxes(),['quality','savings'])
  assert.deepEqual(recommendationUtilityAxes(4),['quality','savings','encode-effort'])
  const a=p('a',.81,.64,.5),b=p('b',.72,.72,.5)
  const set=selectAnchoredRecommendationSet([a,b])
  assert.equal(set.bounds[0].keys[0],'b')
  assert.ok(Math.abs(Math.sqrt(a.mean*a.p5)-.72)<1e-15)
  assert.ok(Math.abs(Math.sqrt(b.mean*b.p5)-.72)<1e-15)
  assert.deepEqual(set.axes,['mean','p5','savings'])
  assert.deepEqual(set.utilityAxes,recommendationUtilityAxes())
  const zero=selectAnchoredRecommendationSet([p('zero',0,.9,.5)])
  assert.equal(zero.bounds.at(-1).lower,0)
})

test('old separate-quality refinement identity is rejected under the grouped contract',()=>{
  const point=p('candidate',.9,.8,.4),selection=selectAnchoredRecommendationSet([point])
  const receipt={coordinateKeys:[point.key],axes:['mean','p5','savings'],utilityAxes:['mean','p5','savings'],effortReference:undefined,
    keysByCardinality:[[point.key],[point.key],[point.key]]}
  assert.equal(compatibleRefinedKeys([point],receipt,selection),undefined)
  assert.deepEqual(compatibleRefinedKeys([point],{...receipt,utilityAxes:recommendationUtilityAxes()},selection),receipt.keysByCardinality)
})

test('measured recommendation selection preserves quality and savings with a distinct balanced compromise',()=>{
  const points=[p('quality',.99,.99,.05,3),p('large-saving',.98,.98,.9,2),
    p('balanced',.97,.97,.5,.2),p('fast',.95,.92,.02,.1),p('dominated-fast',.94,.91,.01,.1)]
  const rows=points.map(point=>({encoder:point.key,preset:'p',quality:20,vmafMean:point.mean*100,vmafP5:point.p5*100,
    outputBytes:1000*(1-point.savings),sampledDurationSeconds:10,encodingDurationMs:point.effort*10000}))
  const options={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:0,maximumVideoRate:100,
    candidateKey:row=>row.encoder,comparable:row=>row.vmafMean>=95&&row.vmafP5>=92,effortReference:4}
  const set=measuredRecommendationSet(rows,options)
  assert.equal(set.keys[0],'quality')
  assert.equal(set.fastestObservedSampleKey,undefined)
  assert.equal(set.spaceSaverKey,'large-saving')
  assert.equal(set.balancedKey,'balanced')
  assert.ok(set.keys.length<=3&&!set.keys.includes('dominated-fast'))
  const domain=measuredRecommendationPoints(rows,options)
  const refinement=createMeasuredSubsetRefinement(domain,{effortReference:4})
  let step=refinement.snapshot();while(!step.complete)step=refinement.step()
  assert.ok(step.bounds.slice(1).every(b=>b.keys.includes('quality')&&b.keys.includes('large-saving')&&b.gap===0))
  assert.equal(step.optimalityCertified,false)
  const fastestAlsoAnchor=selectAnchoredRecommendationSet([p('both',.99,.99,.1,.1),...points.slice(1)],{effortReference:4})
  assert.equal(fastestAlsoAnchor.fastestObservedSampleKey,'both')
  assert.equal(fastestAlsoAnchor.keys[0],'both')
  assert.equal(new Set(fastestAlsoAnchor.keys).size,fastestAlsoAnchor.keys.length)
  const incomplete=selectAnchoredRecommendationSet([points[0],{...points[1],effort:undefined}],{effortReference:4})
  assert.equal(incomplete.fastestObservedSampleKey,undefined)
})

test('bounds the exhaustive anchored optimum on deterministic small fronts', () => {
  // Independent inclusion-exclusion oracle for <=3 boxes.
  const hv = rows => {
    let value = 0
    for (let mask = 1; mask < 1 << rows.length; mask++) {
      const subset = rows.filter((_, i) => mask & (1 << i))
      const box = [0,1,2].reduce((v, axis) => v * Math.min(...subset.map(row =>
        [Math.sqrt(row.mean*row.p5),row.savings,1-row.effort/4][axis])), 1)
      value += subset.length % 2 ? box : -box
    }
    return value
  }
  for (let seed = 0; seed < 24; seed++) {
    const rows = Array.from({ length: 7 }, (_, i) => p(String(i),
      ((seed * 19 + i * 17) % 97 + 1) / 100, ((seed * 31 + i * 23) % 97 + 1) / 100,
      ((seed * 7 + i * 37) % 97 + 1) / 100, ((seed * 3 + i * 11) % 37 + 1) / 10))
    const result = selectAnchoredRecommendationSet(rows, { effortReference: 4 })
    const anchors = rows.filter(a => !rows.some(b => b.mean >= a.mean && b.p5 >= a.p5 &&
      (b.mean > a.mean || b.p5 > a.p5)))
    for (const bound of result.bounds) {
      let optimum = 0
      for (let mask = 1; mask < 1 << rows.length; mask++) {
        const set = rows.filter((_, i) => mask & (1 << i))
        if (set.length <= bound.k && set.some(row => anchors.includes(row))) optimum = Math.max(optimum, hv(set))
      }
      assert.ok(bound.lower <= optimum + 1e-12 && bound.upper >= optimum - 1e-12)
      assert.ok(Math.abs(bound.lower - hv(rows.filter(row => bound.keys.includes(row.key)))) < 1e-12)
    }
  }
})

test('explicitly projects missing or constant effort and removes redundant choices', () => {
  const row = p('a', .9, .9, .5, 1)
  assert.deepEqual(selectAnchoredRecommendationSet([row, { ...row, key: 'b' }]).keys, ['a'])
  assert.deepEqual(selectAnchoredRecommendationSet([row, { ...row, key: 'b', effort: undefined }]).axes,['mean','p5','savings'])
  assert.deepEqual(selectAnchoredRecommendationSet([row], { effortReference: 2 }).utilityAxes,recommendationUtilityAxes(2))
  assert.deepEqual(selectAnchoredRecommendationSet([]).keys, [])
  assert.throws(() => selectAnchoredRecommendationSet([row,row]), /duplicate/)
  assert.throws(() => selectAnchoredRecommendationSet([{ ...row, savings: 0 }]), /Invalid/)
})

test('replacement acquisition charges the removed slot and preserves the measured anchor', () => {
  const points = [p('anchor', .99, .99, .1), p('middle', .8, .8, .5), p('compact', .5, .5, .99)]
  const estimate = prepareAnchoredReplacementGain(points)
  assert.equal(estimate.keys.length, 3)
  const deterministic = (mean,p5,savings) => [
    {mean,sd:0,transform:'identity'}, {mean:p5,sd:0,transform:'identity'},
    {mean:Math.log1p(-savings),sd:0,transform:'survival'},
  ]
  assert.ok(estimate.expectedGain(deterministic(.5,.5,.99)) < 1e-12)
  assert.ok(estimate.expectedGain(deterministic(.1,.1,.01)) < 1e-12)
  assert.ok(estimate.expectedGain(deterministic(.95,.95,.95)) > 0)
  assert.equal(prepareAnchoredReplacementGain([]), undefined)
  const one = prepareAnchoredReplacementGain([points[0]])
  assert.ok(one.expectedGain(deterministic(.8,.8,.5)) > 0)
})

test('replacement helper prices deterministic effort and leaves uncertain grouped quality unresolved', () => {
  const rows = [p('anchor', .9, .9, .5, 1)]
  const estimate = prepareAnchoredReplacementGain(rows, { effortReference: 4 })
  const fixed = [{ mean:.9, sd:0, transform:'identity' }, { mean:.9, sd:0, transform:'identity' },
    { mean:Math.log(.5), sd:0, transform:'survival' }]
  const gain = (mean,sd=0) => estimate.expectedGain([...fixed,{ mean,sd,transform:'survival' }])
  assert.equal(estimate.effortReference, 4)
  assert.equal(estimate.axes.length, 4)
  assert.equal(estimate.utilityAxes.length, 3)
  assert.ok(gain(Math.log1p(.5))>=0)
  assert.ok(gain(Math.log1p(2)) < 1e-12)
  assert.ok(gain(Math.log1p(5)) < 1e-12)
  assert.ok(gain(-1)>=0)
  const mean = Math.log1p(.8), sd=.5
  assert.equal(gain(mean,sd),undefined)
  const missing = prepareAnchoredReplacementGain([rows[0], p('unknown',.8,.8,.8)], { effortReference:4 })
  assert.deepEqual(missing.axes,['mean','p5','savings'])
  assert.deepEqual(missing.utilityAxes,recommendationUtilityAxes())
  assert.equal(missing.effortReference,undefined)
  assert.equal(estimate.expectedGain(fixed),undefined)
})

test('joint quality discovery covers only jointly dominated corners and prices feasibility', () => {
  const search = prepareJointQualityDiscovery([{mean:.99,p5:.8},{mean:.8,p5:.99},{mean:.7,p5:.7}])
  assert.equal(search.frontier.length,2)
  assert.equal(search.covers(.98,.79),true)
  assert.equal(search.covers(.79,.98),true)
  assert.equal(search.covers(.9,.9),false)
  assert.equal(search.covers(NaN,.8),false)
  const g = mean => ({mean,sd:0})
  const gain = search.expectedGain(g(.9),g(.9),g(-1))
  assert.ok(Math.abs(gain-.01)<1e-12)
  assert.equal(search.expectedGain(g(.9),g(.9),g(0)),0)
  assert.equal(search.expectedGain(g(.9),g(.9),g(1)),0)
  assert.ok(Math.abs(search.expectedGain(g(.9),g(.9),{mean:0,sd:1})-gain/2)<1e-7)
  assert.ok(search.expectedGain(g(.75),g(.75),g(-1))<1e-12)
  assert.equal(search.expectedGain(g(NaN),g(.9),g(-1)),undefined)
  const empty=prepareJointQualityDiscovery([])
  assert.equal(empty.baseline,0)
  assert.equal(empty.covers(0,0),false)
  assert.ok(Math.abs(empty.expectedGain({mean:.9,sd:0},{mean:.8,sd:0},{mean:-.1,sd:0})-.72)<1e-12)
  assert.equal(empty.expectedGain({mean:.9,sd:0},{mean:.8,sd:0},{mean:0,sd:0}),0)
  assert.ok(Math.abs(empty.expectedGain({mean:.9,sd:0},{mean:.8,sd:0},{mean:0,sd:1})-.36)<1e-7)
})

test('joint quality discovery uses compatible cross-axis covariance when available', () => {
  const correlation=estimateJointOutcomeCorrelation([
    {mean:.80,p5:.70,savings:.20}, {mean:.85,p5:.75,savings:.25},
    {mean:.90,p5:.80,savings:.30},
  ])
  assert.equal(correlation?.length,3)
  assert.ok((correlation?.[0][1] ?? 0) > .99)
  const search=prepareJointQualityDiscovery([{mean:.8,p5:.7}],{correlation})
  const gain=(mean,sd)=>({mean,sd})
  assert.ok(Number.isFinite(search.expectedGain(gain(.9,.2),gain(.9,.2),gain(-.2,.1))))
})

test('control contrast prices size-boundary refinement on the actual feasible quality frontier', () => {
  // Explicit deterministic scenario shaped like the observed weighted panel:
  // a lower-tier size-feasible point and an oversized high-tier point.
  const row=(key,mean,p5,rate)=>({key,encoder:'nvenc_av1',preset:'p5',measuredBitDepth:10,vmafMean:mean,vmafP5:p5,outputBytes:rate*3,
    sampledDurationSeconds:3,encodingDurationMs:3000,stratifiedPanelEvidence:{target:'declared-finite-panel',
      estimatedPopulationSeconds:9,vmafMean:mean,vmafP5:p5,videoBytesPerSecond:rate,encodeSecondsPerSampleSecond:1,statisticalCoverage:false}})
  const feasible=row('low-quality-fit',93.38,89.12,123627.344)
  const boundary=row('high-quality-oversize',96.17,92.05,171756.19)
  const measured=[feasible,boundary], options={sourceBytes:55123018,durationSeconds:369.331,
    retainedBytesPerSecond:12360.262203822587,maximumVideoRate:136890.72945406695,
    candidateKey:r=>r.key,comparable:()=>true,qualityBasis:'primary-reference'}
  const points=measuredRecommendationPoints(measured,options)
  assert.deepEqual(points.map(p=>p.key),[feasible.key])
  const frontierKey=JSON.stringify(prepareJointQualityDiscovery(points).frontier)
  const decision={reason:'objective-improvement',point:{},acquisitionScope:{stage:'control-contrast'},
    recommendationPhase:{phase:'quality-discovery'},prediction:{qualityDiscoveryAcquisition:{
      qualityBasis:options.qualityBasis,frontierKey,costSeconds:10,gainPerSecond:.001}}}
  const context=matchedQualityFidelityContext(decision,measured,options)
  assert.deepEqual(context.modelRows,measured)
  assert.deepEqual(controlContrastAuditProgress(decision,false,context.probe,true).blockers,[])
  const cheap={kind:'refine',row:boundary,costSeconds:4}
  const expensive={kind:'refine',row:feasible,costSeconds:46}
  for(const remaining of [20,60]){
    assert.equal(selectRecommendationAction({probe:context.probe,cold:[cheap,expensive],remainingSeconds:remaining}),context.probe)
    assert.equal(selectRecommendationAction({cold:[cheap,expensive],remainingSeconds:remaining}),undefined)
  }
  const pair=(key,ratio)=>({key,qualityBasis:options.qualityBasis,deltaMean:0,deltaP5:0,
    logRateRatio:Math.log(ratio),baselineWallMs:10000,refinedWallMs:10000})
  // These are hypothetical paired outcomes, not measured Freedom evidence.
  const pairs=[pair('fits',.70),pair('still-oversize',1)]
  const estimate=estimateFidelityAction(context.modelRows,boundary,pairs,{...options,...context.valuation,baselineWallMs:10000})
  assert.ok(estimate.gain>0&&estimate.gainPerSecond>context.probe.gainPerSecond)
  assert.equal(estimate.statisticalCoverage,false)
  assert.equal(selectRecommendationAction({probe:context.probe,refinements:[{kind:'refine',...estimate}]}).kind,'refine')
  assert.equal(estimateFidelityAction(context.modelRows,boundary,pairs.slice(0,1),{...options,...context.valuation,baselineWallMs:10000}),undefined)
  assert.equal(estimateFidelityAction(context.modelRows,boundary,pairs,{...options,...context.valuation}),undefined)
  assert.equal(matchedQualityFidelityContext({...decision,prediction:{qualityDiscoveryAcquisition:{...decision.prediction.qualityDiscoveryAcquisition,frontierKey:'[]'}}},measured,options),undefined)
  assert.equal(matchedQualityFidelityContext(decision,measured,{...options,outcomeResolution:{}}),undefined)
  const emptyDecision={...decision,prediction:{qualityDiscoveryAcquisition:{...decision.prediction.qualityDiscoveryAcquisition,frontierKey:'[]'}}}
  const empty=matchedQualityFidelityContext(emptyDecision,[boundary],options)
  assert.ok(estimateFidelityAction(empty.modelRows,boundary,pairs,{...options,...empty.valuation,baselineWallMs:10000}).gain>0)
})

test('paired audit can beat a new probe on the same nonempty quality frontier without inventing price or a stop', () => {
  const row = { key: 'incumbent', outputBytes: 80, sampledDurationSeconds: 1, vmafMean: 80, vmafP5: 80 }
  const opts = { sourceBytes: 100, durationSeconds: 1, retainedBytesPerSecond: 0, maximumVideoRate: 100,
    candidateKey: x => x.key, comparable: () => true, baselineWallMs: 2000,
    qualityDiscoveryProjection: { frontierKey: JSON.stringify(prepareJointQualityDiscovery([{mean:.8,p5:.8}]).frontier) } }
  const pair = (key, delta, logRateRatio = 0) => ({ key, qualityBasis: 'primary-reference',
    deltaMean: delta, deltaP5: delta, logRateRatio, baselineWallMs: 2000, refinedWallMs: 1000 })
  const better = estimateFidelityAction([row],row,[pair('a',10),pair('b',10)],opts)
  assert.equal(better.evidence, 'paired-quality-frontier-acquisition')
  assert.deepEqual(better.axes, ['mean','p5'])
  assert.equal(better.costSeconds, 1)
  const untimed=[pair('a',10),pair('b',10)].map(({baselineWallMs,refinedWallMs,...row},index)=>({...row,incrementalTiming:{windowCount:3,reusedSlots:[0,1],elapsedMs:500+index*200}}))
  assert.equal(estimateIncrementalFidelitySeconds(untimed,3,[0,1]),.6)
  assert.equal(estimateIncrementalFidelitySeconds(untimed,3,[0,2]),undefined)
  assert.equal(estimateIncrementalFidelitySeconds(untimed,4,[0,1]),undefined)
  const incremental=estimateFidelityAction([row],row,untimed,{...opts,baselineWallMs:undefined,incrementalCostSeconds:.6})
  assert.equal(incremental.costSeconds,.6)
  assert.ok(Math.abs(incremental.gain-better.gain)<1e-12)
  assert.equal(estimateFidelityAction([row],row,untimed,{...opts,incrementalCostSeconds:0}),undefined)
  assert.equal(estimateFidelityAction([row],row,[pair('a',10),pair('b',10)],{...opts,batchCostSeconds:.25}).costSeconds,.25)
  assert.ok(Math.abs(better.gainPerSecond - .17) < 1e-12)
  const probe = {kind:'probe',costSeconds:1,gainPerSecond:.1}
  assert.equal(selectRecommendationAction({probe,qualification:[{ kind: 'qualify', ...better }]}).kind, 'qualify')
  assert.equal(selectRecommendationAction({probe,qualification:[{ kind: 'qualify', ...better }],remainingSeconds:.5}),undefined)
  assert.equal(better.optimalityCertified,false)
  const rejections=[]
  assert.equal(estimateFidelityAction([row],row,[pair('a',10)],{...opts,onUnpriced:r=>rejections.push(r)}),undefined)
  assert.equal(estimateFidelityAction([row],row,[pair('a',10),pair('b',10)],{
    ...opts,baselineWallMs:undefined,onUnpriced:r=>rejections.push(r),
  }),undefined)
  assert.equal(estimateFidelityAction([row],row,[pair('a',10),pair('b',10)],{
    ...opts,canContinue:()=>false,onUnpriced:r=>rejections.push(r),
  }),undefined)
  assert.deepEqual(rejections,['insufficient-compatible-pair-support','missing-baseline-timing','valuation-budget-exhausted'])
  const risk = estimateFidelityAction([row],row,[pair('a',10),pair('b',10,Math.log(2))],opts)
  // EI is the mean positive part, not a clamp of the mean displacement.
  assert.ok(Math.abs(risk.gain-.085)<1e-12)
  assert.ok(Math.abs(risk.signedGain-(-.235))<1e-12)
  assert.equal(risk.payoffKind,'expected-positive-part-hypervolume-improvement')
  assert.equal(selectRecommendationAction({probe,refinements:[{kind:'refine',...risk}]}).kind,'probe')
  assert.equal(estimateFidelityAction([row],row,[pair('a',10),pair('b',10)],{
    ...opts,qualityDiscoveryProjection:{frontierKey:'[]'}, }),undefined)
})

test('terminal refinement and new probe compare positive-part anchored gains in physical seconds',()=>{
  const row={key:'candidate',outputBytes:80,sampledDurationSeconds:1,vmafMean:92,vmafP5:88,encodingDurationMs:1000}
  const opts={sourceBytes:100,durationSeconds:1,retainedBytesPerSecond:0,maximumVideoRate:100,
    candidateKey:x=>x.key,comparable:()=>true,baselineWallMs:1000,expectedAxes:recommendationUtilityAxes(),
    recommendationTier:x=>x.vmafMean>=95&&x.vmafP5>=92?'high':x.vmafMean>=93&&x.vmafP5>=88&&x.outputBytes<=90?'space-saver':undefined}
  const pair=(key,delta)=>({key,qualityBasis:'primary-reference',deltaMean:delta,deltaP5:delta,logEffortRatio:0,
    logRateRatio:0,baselineWallMs:1000,refinedWallMs:2000})
  const pairs=[pair('good',2),pair('bad',-2)]
  const refinement=estimateFidelityAction([row],row,pairs,opts)
  assert.equal(refinement.evidence,'paired-anchored-replacement-acquisition')
  const groupedGain=Math.sqrt(.94*.90)*.2/2
  assert.ok(Math.abs(refinement.gain-groupedGain)<1e-12)
  assert.ok(Math.abs(refinement.signedGain-groupedGain)<1e-12)
  assert.ok(Math.abs(refinement.gainPerSecond-groupedGain/2)<1e-12)
  const probe={kind:'probe',costSeconds:3,gainPerSecond:.04512/3}
  assert.equal(selectRecommendationAction({probe,refinements:[{kind:'refine',...refinement}]}).kind,'refine')
  const slow=estimateFidelityAction([row],row,pairs,{...opts,batchCostSeconds:10})
  assert.equal(selectRecommendationAction({probe,refinements:[{kind:'refine',...slow}]}).kind,'probe')
  const admitted={...row,vmafMean:94,vmafP5:90}
  const risk=estimateFidelityAction([admitted],admitted,[pair('good',2),pair('bad',-2)],opts)
  assert.ok(risk.gain>0&&risk.signedGain<0)
  assert.equal(estimateFidelityAction([row],row,pairs,{...opts,expectedAxes:['mean','p5','savings','encode-effort']}),undefined)
  const withEffort=estimateFidelityAction([row],row,pairs,{...opts,effortReference:4,expectedAxes:recommendationUtilityAxes(4)})
  assert.deepEqual(withEffort?.utilityAxes,recommendationUtilityAxes(4))
  assert.equal(estimateFidelityAction([row],row,pairs,{...opts,maximumVideoRate:90}),undefined)
  assert.equal(estimateFidelityAction([row],row,pairs,{...opts,actionKind:'qualify'}),undefined)
})

test('reports quality-audit recourse as unpriced when paired point shifts do not model decision admissibility',()=>{
  const row=(key,quality,outputBytes)=>({key,outputBytes,sampledDurationSeconds:1,vmafMean:quality,vmafP5:quality})
  const a=row('candidate',80,80),b=row('alternative',70,70)
  const opts={sourceBytes:100,durationSeconds:1,retainedBytesPerSecond:0,maximumVideoRate:100,
    candidateKey:x=>x.key,comparable:()=>true,baselineWallMs:2000,
    qualityDiscoveryProjection:{frontierKey:JSON.stringify(prepareJointQualityDiscovery([{mean:.8,p5:.8},{mean:.7,p5:.7}]).frontier)}}
  const pair=(key,ratio,shift=0)=>({key,qualityBasis:'primary-reference',deltaMean:shift,deltaP5:shift,
    logRateRatio:Math.log(ratio),baselineWallMs:2000,refinedWallMs:1000})
  const measured=[a,b],mixed=[pair('fits',1),pair('oversized',1.5)]
  // A conditional qualification policy could select the better valid
  // coordinate in each scenario: .565 informed versus .49 best fixed.
  // These observations alone do not bind that admissibility policy.
  assert.ok(Math.abs((.64+.49)/2-Math.max(.64/2,.49)-.075)<1e-12)
  const mixedValue=estimateFidelityAction(measured,a,mixed,opts)
  assert.equal(mixedValue.gain,0)
  assert.ok(Math.abs(mixedValue.signedGain-(-.075))<1e-12)
  const diagnostics=[]
  const qualification={...opts,actionKind:'qualify',onUnpriced:(reason,details)=>diagnostics.push({reason,...details})}
  assert.equal(estimateFidelityAction(measured,a,mixed,qualification),undefined)
  assert.equal(diagnostics[0].reason,'qualification-recourse-unmodeled')
  assert.equal(diagnostics[0].costSeconds,1)
  assert.ok(diagnostics[0].signedPointFrontierGain<0)
  const gains=[pair('better-a',1,10),pair('better-b',1,10)]
  assert.ok(estimateFidelityAction(measured,a,gains,opts).gain>0)
  assert.equal(estimateFidelityAction(measured,a,gains,qualification),undefined)
  assert.ok(diagnostics[1].signedPointFrontierGain>0)
})

test('uses whole-container savings and requires known retained rates', () => {
  const row = { key: 'a', outputBytes: 60, sampledDurationSeconds: 1, vmafMean: 100, vmafP5: 100, encodingDurationMs: 1000 }
  const options = { sourceBytes: 1000, durationSeconds: 10, retainedBytesPerSecond: 20, maximumVideoRate: 80,
    candidateKey: row => row.key, comparable: () => true }
  const r = measuredRecommendationSet([row, { ...row, key: 'equal', outputBytes: 80 }], options)
  assert.deepEqual(r.keys, ['a'])
  assert.ok(Math.abs(r.bounds[0].lower - .2) < 1e-12)
  assert.equal(measuredRecommendationSet([row], { ...options, retainedBytesPerSecond: undefined }), undefined)
})

test('marginal valuation includes zeros and freezes phase and reference', () => {
  const before = [p('a',.9,.9,.5,1)]
  const after = [...before,p('b',.9,.9,.5,.5)]
  const r = measureMarginalUtility(before,after,{phase:'recommendation-search',effortReference:4,costSeconds:2})
  assert.ok(Math.abs(r.gain-.9*.5*.125)<1e-12)
  const zero = measureMarginalUtility(after,after,{phase:'recommendation-search',effortReference:4,costSeconds:2})
  assert.equal(zero.gain,0)
  assert.equal(measureMarginalUtility(before,[...after,p('c',.95,.95,.6)],{phase:'recommendation-search',effortReference:4,costSeconds:2}),undefined)
  const three = measureMarginalUtility(before,after,{phase:'recommendation-search',costSeconds:2})
  assert.equal(three.gain,0)
  const quality = measureMarginalUtility(before,[...after,p('q',.95,.95,.1)],{phase:'quality-discovery',costSeconds:2})
  assert.ok(Math.abs(quality.gain-(.95**2-.9**2))<1e-12)
  const estimate = estimateMarginalUtilityRate([r,zero,three,quality],'recommendation-search',4)
  assert.equal(estimate.samples,2)
  assert.ok(Math.abs(estimate.rate-r.gainPerSecond/2)<1e-12)
  assert.equal(estimateMarginalUtilityRate([r],'recommendation-search',5),undefined)
  assert.equal(estimateMarginalUtilityRate([zero],'recommendation-search',4).rate,0)
  assert.equal(measureMarginalUtility(before,after,{phase:'recommendation-search',costSeconds:0}),undefined)
})

test('estimated stop compares remaining total utility with the first probe cost', () => {
  const scope = {baseline:.75,maximumUtility:.8,minimumProbeSeconds:10,valuation:.01,complete:true}
  assert.equal(estimatedEconomicBound(scope).stop,true)
  assert.equal(estimatedEconomicBound({...scope,baseline:.5}).stop,false)
  assert.equal(estimatedEconomicBound({...scope,complete:false}),undefined)
  assert.equal(estimatedEconomicBound({...scope,valuation:0}),undefined)
  assert.equal(estimatedEconomicBound({...scope,minimumProbeSeconds:Infinity}),undefined)
  assert.equal(estimatedEconomicBound({...scope,baseline:.9}),undefined)
  assert.equal(estimatedEconomicBound({...scope,baseline:0,maximumUtility:.5,valuation:.05}).stop,false)
})

test('anchored panel audits only utility-selected coordinates and reuses measurements', async () => {
  const metricBasis = { model:'vmaf_v1.0.16_3d0h',domain:'sdr',vmafMaximum:100,qualityContract:'uncalibrated',colorEvidence:'embedded',rangeEvidence:'embedded' }
  const row = (quality,mean,p5,bytes) => ({ encoder:'x265',preset:'medium',quality,vmafMean:mean,vmafP5:p5,
    outputBytes:bytes,sampledDurationSeconds:1,encodingDurationMs:1000,metricBasis,incompleteMeasurement:false })
  const rows = [row(20,99,98,80),row(30,90,89,40),row(40,80,79,20),row(50,70,69,30)]
  const options = { sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,
    candidateKey:candidateEncodingKey,comparable:r=>!r.incompleteMeasurement }
  const tuning = measuredRecommendationSet(rows,options)
  const calls = []
  const panel = createIndependentFinalistPanel(new AbortController().signal,async candidate=>{
    calls.push(candidateEncodingKey(candidate))
    return {candidates:[{...candidate,outputBytes:candidate.quality===40?100:candidate.outputBytes}]}
  })
  const result = await panel.auditRecommendationSet(rows,tuning,options)
  assert.deepEqual(calls,tuning.keys)
  assert.equal(result.status,'panel-observed')
  assert.equal(result.qualification,'independent-panel-measured')
  assert.ok(result.recommendations.length>0 && result.recommendations.every(r=>r.quality!==40 && tuning.keys.includes(candidateEncodingKey(r))))
  assert.equal(result.set.axes.length,tuning.axes.length)
  await panel.auditRecommendationSet(rows,tuning,options)
  assert.equal(calls.length,tuning.keys.length)
  const missing = createIndependentFinalistPanel(new AbortController().signal,async()=>undefined)
  const incomplete = await missing.auditRecommendationSet(rows,tuning,options)
  assert.equal(incomplete.status,'panel-incomplete')
  assert.deepEqual(incomplete.recommendations,[])
})

test('pooled denoised selection never substitutes primary quality or per-window summaries', () => {
  const row = { key:'a',vmafMean:99,vmafP5:98,outputBytes:30,sampledDurationSeconds:1,encodingDurationMs:1000 }
  const b = {...row,key:'b',vmafMean:90,vmafP5:89,pooledStructuralVmaf:{frames:40,vmafMean:97,vmafP5:96}}
  assert.equal(recommendationQuality(row,'symmetric-filtered'),undefined)
  assert.deepEqual(recommendationQuality(b,'symmetric-filtered'),{mean:97,p5:96})
  const options = {sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,
    candidateKey:r=>r.key,comparable:()=>true,qualityBasis:'symmetric-filtered'}
  assert.deepEqual(measuredRecommendationSet([row,b],options).keys,['b'])
  assert.deepEqual(measuredRecommendationSet([row],options).keys,[])
})

test('paired fidelity evidence preserves scope and compares rates and denoised quality', () => {
  const a = {key:'a',metricBasis:'native',sampledDurationSeconds:3,outputBytes:300,encodingDurationMs:300,
    vmafMean:99,vmafP5:98,pooledStructuralVmaf:{frames:72,vmafMean:90,vmafP5:85}}
  const b = {...a,sampledDurationSeconds:6,outputBytes:480,encodingDurationMs:720,
    pooledStructuralVmaf:{frames:144,vmafMean:91,vmafP5:84}}
  const options = {candidateKey:r=>r.key,comparable:()=>true,sameMetricContract:(x,y)=>x===y,
    qualityBasis:'symmetric-filtered',baselineScope:'short',refinedScope:'long',baselineWallMs:100,refinedWallMs:250}
  const receipt = measuredFidelityPair(a,b,options)
  assert.equal(receipt.deltaMean,1)
  assert.equal(receipt.deltaP5,-1)
  assert.equal(receipt.logRateRatio,Math.log(.8))
  assert.ok(Math.abs(receipt.logEffortRatio-Math.log(1.2))<1e-12)
  assert.equal(receipt.refinedWallMs,250)
  assert.equal(receipt.matchedInterior,false)
  assert.equal(measuredFidelityPair(a,b,{...options,refinedScope:'short'}),undefined)
  assert.equal(measuredFidelityPair(a,{...b,key:'b'},options),undefined)
  assert.equal(measuredFidelityPair(a,{...b,pooledStructuralVmaf:undefined},options),undefined)
})

test('paired structural fidelity applies primary admission to every actual scenario', () => {
  const row=(key,mean,p5,structuralMean,structuralP5)=>({key,metricBasis:'native',sampledDurationSeconds:1,outputBytes:50,
    vmafMean:mean,vmafP5:p5,pooledStructuralVmaf:{frames:24,vmafMean:structuralMean,vmafP5:structuralP5}})
  const target=row('target',96,93,90,85),peer=row('peer',97,94,80,80)
  const options={sourceBytes:100,durationSeconds:1,retainedBytesPerSecond:0,maximumVideoRate:100,
    candidateKey:r=>r.key,comparable:()=>true,qualityBasis:'symmetric-filtered',baselineWallMs:1000,
    recommendationTier:r=>r.vmafMean>=95&&r.vmafP5>=92?'high':undefined}
  const projection=rows=>({frontierKey:JSON.stringify(prepareJointQualityDiscovery(measuredRecommendationPoints(rows,options)).frontier)})
  const paired=(key,after)=>measuredFidelityPair({...target,key},{...after,key,sampledDurationSeconds:2,outputBytes:100},
    {...options,sameMetricContract:(a,b)=>a===b,baselineScope:'short',refinedScope:'long',refinedWallMs:2000})
  const after=row('target',94,91,99,98),a=paired('a',after),b=paired('b',after)
  assert.deepEqual([a.deltaMean,a.deltaP5,a.primaryDeltaMean,a.primaryDeltaP5],[9,13,-2,-2])
  const opts={...options,qualityDiscoveryProjection:projection([target,peer])}
  const decision={reason:'objective-improvement',point:{},recommendationPhase:{phase:'quality-discovery'},prediction:{qualityDiscoveryAcquisition:{
    qualityBasis:options.qualityBasis,frontierKey:opts.qualityDiscoveryProjection.frontierKey,costSeconds:1,gainPerSecond:.01}}}
  assert.deepEqual(matchedQualityFidelityContext(decision,[target,peer,after],options)?.valuation.qualityDiscoveryProjection,opts.qualityDiscoveryProjection)
  assert.equal(matchedQualityFidelityContext(decision,[target,peer,after],{...options,recommendationTier:undefined}),undefined)
  const unpriced=[]
  assert.equal(estimateJointFidelityAction([target,peer],[],{...options,newProbe:{key:'new',costSeconds:1,channels:[]},onUnpriced:r=>unpriced.push(r)}),undefined)
  assert.deepEqual(unpriced,['probe-admission-recourse-unmodeled'])
  const loss=estimateFidelityAction([target,peer],target,[a,b],opts)
  assert.equal(loss.gain,0); assert.ok(loss.signedGain<0)
  const missing={...a,key:'missing',primaryDeltaMean:undefined,primaryDeltaP5:undefined}
  assert.equal(fidelityPairSupport([a,missing],{qualityBasis:options.qualityBasis,primaryAdmission:true}),1)
  assert.equal(estimateFidelityAction([target,peer],target,[a,missing],opts),undefined)
  assert.deepEqual(estimateFidelityAction([target,peer],target,[a,b,missing],opts),loss)
  const recovery={...after,pooledStructuralVmaf:{frames:24,vmafMean:90,vmafP5:85}}
  const recovered={...recovery,vmafMean:96,vmafP5:93,pooledStructuralVmaf:{frames:24,vmafMean:95,vmafP5:90}}
  const gainPair=key=>measuredFidelityPair({...recovery,key},{...recovered,key,sampledDurationSeconds:2,outputBytes:100},
    {...options,sameMetricContract:(a,b)=>a===b,baselineScope:'short',refinedScope:'long',refinedWallMs:2000})
  const gain=estimateFidelityAction([recovery,peer],recovery,[gainPair('a'),gainPair('b')],
    {...options,qualityDiscoveryProjection:projection([recovery,peer])})
  assert.ok(gain.gain>0)
})

test('fidelity diagnostics isolate uniquely matched reference frames and reject ambiguous sequences', () => {
  const frame = (startSeconds,durationSeconds,checksums,scores) => ({startSeconds,durationSeconds,
    checksums:checksums.map(v=>v.toString(16).padStart(8,'0')),scores,
    timestamps:checksums.map((_,i)=>i*.25),precision:.001})
  const short = frame(1,1,[2,3,4],[80,90,100])
  const long = frame(.5,2,[1,2,3,4,5],[0,90,95,100,0])
  const result = matchedFidelityFrameEvidence([short],[long])
  assert.equal(result.frames,3)
  assert.equal(result.deltaMean,5)
  assert.equal(result.deltaP5,10)
  assert.equal(result.matchedInterior,true)
  const detect=(refined,expected)=> {
    let diagnostic
    const result=matchedFidelityFrameEvidence([short],[refined],r=>{diagnostic=r})
    assert.equal(diagnostic.reason,expected)
    return result
  }
  assert.equal(detect(frame(.5,3,[2,3,4,2,3,4],[1,2,3,4,5,6]),'repeated-content-and-relative-timestamps'),undefined)
  assert.equal(detect({...long,timestamps:[0,.25,.51,.75,1]},'matching-content-timestamp-drift'),undefined)
  assert.equal(detect({...long,scores:[]},'missing-or-invalid-frames'),undefined)
  assert.equal(detect({...long,startSeconds:1.25},'parent-outside-child-window'),undefined)
  assert.equal(detect(frame(.5,2,[6,7,8,9],[1,2,3,4]),'no-matching-decoded-content'),undefined)
  assert.equal(detect(frame(1,2,[2,3,4,5],[1,2,3,4]),'match-touches-child-boundary').matchedInterior,false)
  const distinct=frame(.5,3,[1,2,3,4,9,2,3,4,5],[1,2,3,4,5,6,7,8,9])
  distinct.timestamps[6]+=.05
  assert.equal(matchedFidelityFrameEvidence([short],[distinct]).matches[0].leadingFrames,1)
})

test('empty feasible frontier prices fidelity discovery from paired oversized measurements',()=>{
 const row={key:'a',vmafMean:90,vmafP5:80,sampledDurationSeconds:1,outputBytes:100,encodingDurationMs:100}
 const options={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,
   candidateKey:r=>r.key,comparable:()=>true,baselineWallMs:100,coldQualityDiscovery:true}
 const a={key:'first',qualityBasis:'primary-reference',deltaMean:0,deltaP5:0,
   logRateRatio:Math.log(.8),baselineWallMs:100,refinedWallMs:200}
 const b={...a,key:'second',logRateRatio:0}
 const result=estimateFidelityAction([row],row,[a,b],options)
 assert.ok(Math.abs(result.gain-.36)<1e-12)
 assert.ok(Math.abs(result.gainPerSecond-1.8)<1e-12)
 assert.deepEqual(result.axes,['mean','p5'])
 assert.equal(result.costSeconds,.2)
 assert.equal(result.statisticalCoverage,false)
 assert.equal(estimateFidelityAction([row],row,[a],options),undefined)
 assert.equal(estimateFidelityAction([row],row,[a,b],{...options,coldQualityDiscovery:false}),undefined)
 assert.equal(estimateFidelityAction([{...row,outputBytes:80}],{...row,outputBytes:80},[a,b],options),undefined)
 assert.equal(selectRecommendationAction({probe:{kind:'probe',costSeconds:1,gainPerSecond:.5},
   refinements:[{...result,kind:'refine'}]}).kind,'refine')
 assert.equal(selectRecommendationAction({probe:{kind:'probe',costSeconds:1,gainPerSecond:2},
   refinements:[{...result,kind:'refine'}]}).kind,'probe')
})

test('empirical refinement value requires distinct outcomes and prices information rather than score change', () => {
  const rows = Array.from({length:4},(_,i)=>({key:String(i),vmafMean:99-i*5,vmafP5:98-i*5,
    sampledDurationSeconds:1,outputBytes:80-i*15,encodingDurationMs:100}))
  const opts={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,
    candidateKey:r=>r.key,comparable:()=>true,baselineWallMs:100}
  const a={key:'a',qualityBasis:'primary-reference',deltaMean:0,deltaP5:0,logRateRatio:0,baselineWallMs:100,refinedWallMs:200}
  const b={...a,key:'b',deltaMean:-60,deltaP5:-60,logRateRatio:Math.log(2)}
  assert.equal(estimateFidelityAction(rows,rows[0],[a],opts),undefined)
  const result=estimateFidelityAction(rows,rows[0],[a,b],opts)
  assert.ok(result.gain>0)
  assert.equal(result.costSeconds,.2)
  assert.equal(result.scenarios,2)
  assert.equal(estimateFidelityAction(rows,rows[0],[a,{...a,key:'b'}],opts).gain,0)
})

test('joint interval coverage requires the same feasible measured point and all catalogue keys',()=>{
 const row=(key,lower,upper=lower,measured=true,qualified=true)=>({key,lower,upper,measured,qualified})
 const intervals=[row('a',[.99,.7,.4]),row('b',[.7,.99,.4]),row('c',[.8,.8,-.1],[.9,.9,.5],false,false)]
 const opts={catalogueKeys:['a','b','c'],intervals,selectedKeys:['a','b'],qualityResolution:[0,0]}
 const out=boundJointRecommendationGap(opts)
 assert.equal(out.covered,false)
 assert.equal(out.anchored,true)
 assert.ok(out.upper>=out.lower)
 assert.equal(boundJointRecommendationGap({...opts,intervals:intervals.slice(0,2)}),undefined)
 assert.equal(boundJointRecommendationGap({...opts,selectedKeys:['c']}),undefined)
 const single=[row('a',[.9,.9,.5]),row('b',[.8,.8,-.2],[.99,.99,0],false,false)]
 const complete=boundJointRecommendationGap({catalogueKeys:['a','b'],intervals:single,selectedKeys:['a'],qualityResolution:[0,0]})
 assert.equal(complete.covered,true)
 assert.equal(complete.anchored,true)
 assert.equal(complete.gap,0)
 assert.equal(complete.possiblyFeasible,1)
})

test('joint recommendation bound projects simultaneous corners to grouped three-axis utility',()=>{
 const interval={key:'anchor',lower:[.81,.64,.5],upper:[.81,.64,.5],measured:true,qualified:true}
 const bound=boundJointRecommendationGap({catalogueKeys:['anchor'],intervals:[interval],selectedKeys:['anchor'],qualityResolution:[0,0]})
 assert.equal(bound.dimensions,3)
 assert.ok(Math.abs(bound.lower-.72*.5)<1e-12)
 assert.equal(bound.gap,0)
 const missing=boundJointRecommendationGap({catalogueKeys:['anchor','missing'],intervals:[interval],selectedKeys:['anchor'],qualityResolution:[0,0]})
 assert.equal(missing,undefined)
})

test('joint grouped bound uses monotone simultaneous four-axis corners and signed savings',()=>{
 const make=(lower,upper=lower)=>({key:'a',lower,upper,measured:true,qualified:true})
 const interval=make([.9,.81,.4,.2],[1,.9,.6,.8])
 const args={catalogueKeys:['a'],intervals:[interval],selectedKeys:['a'],qualityResolution:[0,0]}
 const bound=boundJointRecommendationGap(args)
 const midpoint=[.95,.855,.5,.5],projected=[Math.sqrt(midpoint[0]*midpoint[1]),midpoint[2],midpoint[3]]
 const trueUtility=projected.reduce((p,v)=>p*v,1)
 assert.ok(bound.lower<=trueUtility&&trueUtility<=bound.upper)
 assert.ok(bound.lower<bound.upper)
 const point=make([.9,.81,.4,.2])
 const exact=boundJointRecommendationGap({...args,intervals:[point]})
 assert.ok(Math.abs(exact.lower-Math.sqrt(.9*.81)*.4*.2)<1e-12)
 const oversized=boundJointRecommendationGap({...args,catalogueKeys:['a','b'],intervals:[point,{...make([.9,.81,-.4,.2]),key:'b'}]})
 assert.equal(oversized.possiblyFeasible,1)
 const crossesZero=boundJointRecommendationGap({...args,catalogueKeys:['a','b'],intervals:[point,{...make([.9,.81,-.4,.2],[.9,.81,.4,.2]),key:'b'}]})
 assert.equal(crossesZero.possiblyFeasible,2)
})

test('paired refinement nominates an oversized base coordinate without replacing its audit binding',async()=>{
 const metricBasis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',vmafMaximum:100,
   qualityContract:'uncalibrated',colorEvidence:'embedded',rangeEvidence:'embedded'}
 const base={encoder:'x265',preset:'medium',quality:20,metricBasis,vmafMean:90,vmafP5:90,outputBytes:100,sampledDurationSeconds:1}
 const refined={...base,outputBytes:80,sampledDurationSeconds:2}
 const audit={...base,outputBytes:45}
 const options={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,
   candidateKey:candidateEncodingKey,comparable:()=>true}
 const tuningSet=measuredRecommendationSet([refined],options)
 assert.deepEqual(measuredRecommendationSet([base],options).keys,[])
 const args={tuningCandidates:[base],nominationCandidates:[refined],tuningSet,options,
   windows:[{startSeconds:4,durationSeconds:1}],signal:new AbortController().signal,includeReplacements:true,
   async measureBlock(candidate){assert.equal(candidate,base);return {candidate:audit,sample:{}}},
   poolBlocks:blocks=>blocks[0].candidate}
 const result=await auditProgressiveRecommendationSet(args)
 assert.equal(result.status,'panel-observed')
 assert.deepEqual(result.recommendations,[audit])
 assert.equal(result.statisticalCoverage,false)
 const admitted=await auditProgressiveRecommendationSet({...args,nominationAdmission:row=>row.outputBytes>=50})
 assert.equal(admitted.status,'panel-observed')
 assert.deepEqual(admitted.recommendations,[])
 await assert.rejects(()=>auditProgressiveRecommendationSet({...args,nominationCandidates:[{...refined,quality:30}]}),/nomination domain/)
})

test('marginal utility retains loss of the last feasible recommendation',()=>{
 const before=[{key:'a',mean:.9,p5:.8,savings:.4}]
 const receipt=measureMarginalUtility(before,[],{phase:'recommendation-search',costSeconds:2})
 assert.equal(receipt.before,Math.sqrt(.9*.8)*.4)
 assert.equal(receipt.after,0)
 assert.equal(receipt.gain,-receipt.before)
 assert.equal(receipt.gainPerSecond,-receipt.before/2)
})

test('progressive audit retries incomplete and unpoolable blocks without marking a prefix complete',async()=>{
 const candidate={encoder:'x265',preset:'medium',quality:20}
 const result={candidate,sample:{vmafScores:[90]}}
 let dispatches=0
 const cache=createProgressiveAuditReceiptCache(async()=>{
   dispatches++
   if(dispatches===1)return {...result,candidate:{...candidate,incompleteMeasurement:true}}
   if(dispatches===2)return {...result,sample:{vmafScores:[]}}
   return result
 },async()=>({result:{...result,candidate:{...candidate,incompleteMeasurement:true}},elapsedMs:20}),
 blocks=>blocks.every(b=>b.sample.vmafScores.length)?candidate:undefined)
 const signal=new AbortController().signal
 for(let i=0;i<2;i++){
   assert.equal((await cache.measure(candidate,0,signal)).reused,false)
   assert.equal(cache.progress(candidate,1,()=>undefined).nextBlock,0)
   assert.equal(cache.progress(candidate,1,()=>undefined).complete,false)
 }
 await cache.measure(candidate,0,signal)
 assert.equal(dispatches,3)
 assert.equal(cache.progress(candidate,1,()=>undefined).complete,false)
 assert.equal(cache.progress(candidate,1,()=>candidate).complete,true)
 assert.equal((await cache.measure(candidate,0,signal)).reused,true)
 assert.equal(dispatches,3)
})

test('progressive audit cache rehydrates exact persisted blocks before dispatch',async()=>{
 const candidate={encoder:'x265',preset:'medium',quality:20}
 const result={candidate,sample:{vmafScores:[90]}}
 let dispatches=0,reads=0
 const cache=createProgressiveAuditReceiptCache(async()=>{dispatches++;return result},
   async(_,index)=>{reads++;return index===0?{result,elapsedMs:50,reused:true}:undefined})
 const first=await cache.measure(candidate,0,new AbortController().signal)
 assert.equal(first.reused,true)
 assert.equal(first.elapsedMs,50)
 assert.equal(dispatches,0)
 assert.equal(cache.progress(candidate,2,blocks=>blocks[0].candidate).nextBlock,1)
 assert.equal((await cache.measure(candidate,0,new AbortController().signal)).reused,true)
 assert.equal(reads,1)
 assert.equal((await cache.measure(candidate,1,new AbortController().signal)).reused,false)
 assert.equal(dispatches,1)
})

test('ordinary valuation sees a persisted prefix without dispatch or fresh qualification',async()=>{
 const candidate={encoder:'x265',preset:'medium',quality:20}
 const result={candidate,sample:{vmafScores:[90]}}
 const pool=()=>candidate
 let dispatches=0
 const reads=[]
 const cache=createProgressiveAuditReceiptCache(async()=>{dispatches++;return result},async(_,index)=>{
   reads.push(index)
   return index!==1?{result,elapsedMs:50}:undefined
 },pool)
 assert.equal(cache.progress(candidate,3,pool).nextBlock,0)
 assert.equal(cache.hasPersistedExposure(),false)
 await cache.hydratePrefix(candidate,3)
 await cache.hydratePrefix(candidate,3)
 const prefix=cache.progress(candidate,3,pool)
 assert.deepEqual(reads,[0,1])
 assert.equal(dispatches,0)
 assert.equal(prefix.nextBlock,1)
 assert.equal(prefix.persistedBlocks,1)
 assert.equal(prefix.elapsedMs,50)
 assert.equal(prefix.paidElapsedMs,0)
 assert.equal((await cache.measure(candidate,0)).persisted,true)
 await cache.measure(candidate,1)
 const last=await cache.measure(candidate,2)
 assert.equal(last.persisted,true)
 assert.equal(dispatches,1)
 const complete=cache.progress(candidate,3,pool)
 assert.equal(complete.complete,true)
 assert.equal(complete.persistedBlocks,2)
 assert.ok(Math.abs(complete.paidElapsedMs-(complete.elapsedMs-100))<1e-9)
 const input={scope:'a'.repeat(64),selectedKeys:['candidate'],eligible:true,outputPlanIndependent:true}
 assert.equal(evaluateAuditedStagingApproval({...input,auditComplete:complete.complete}).status,'validated')
 assert.equal(evaluateAuditedStagingApproval({...input,auditComplete:complete.complete&&!cache.hasPersistedExposure()}).status,'insufficient-validation')
})

test('progressive finalist audit shares frozen blocks and withholds incomplete prefixes',async()=>{
  const metricBasis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',vmafMaximum:100,
    qualityContract:'uncalibrated',colorEvidence:'embedded',rangeEvidence:'embedded'}
  const row=(quality,vmafMean,vmafP5,outputBytes)=>({encoder:'x265',preset:'medium',quality,metricBasis,
    vmafMean,vmafP5,outputBytes,sampledDurationSeconds:1,encodingDurationMs:100,incompleteMeasurement:false})
  const rows=[row(20,99,98,80),row(30,90,89,20)]
  const options={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,
    candidateKey:candidateEncodingKey,comparable:r=>!r.incompleteMeasurement}
  const tuningSet=measuredRecommendationSet(rows,options)
  const calls=[]
  const args={tuningCandidates:rows,tuningSet,options,
    windows:[{startSeconds:1,durationSeconds:1},{startSeconds:4,durationSeconds:1}],
    signal:new AbortController().signal,
    async measureBlock(candidate,index){calls.push([candidateEncodingKey(candidate),index]);return {candidate,sample:{}}},
    poolBlocks:blocks=>blocks[0].candidate}
  const result=await auditProgressiveRecommendationSet(args)
  assert.deepEqual(calls,[...tuningSet.keys.map(key=>[key,0]),...tuningSet.keys.map(key=>[key,1])])
  assert.equal(result.status,'panel-observed')
  assert.equal(result.prefixes.length,2)
  assert.equal(result.prefixes[0].matchedPanelStatus,'observed')
  assert.equal(result.prefixes[0].matchedPanel.completeCalibrationTrajectory,false)
  assert.equal(result.prefixes[0].matchedPanel.pairs.length,tuningSet.keys.length)
  assert.equal(result.statisticalCoverage,false)
  assert.equal(result.qualification,'independent-panel-measured')
  const incomplete=await auditProgressiveRecommendationSet({...args,measureBlock:async(candidate,index)=>index===0?{candidate,sample:{}}:undefined})
  assert.equal(incomplete.status,'panel-incomplete')
  assert.equal(incomplete.prefixes.length,1)
  assert.deepEqual(incomplete.recommendations,[])
  assert.equal(incomplete.qualification,'insufficient-validation')
})

 test('joint decision resolution uses independent title maxima and one risk envelope',()=>{
  const scope='a'.repeat(64), id=n=>n.toString(16).padStart(64,'0')
  const title=(n,v=1)=>({sourceSha256:id(n),scope,complete:true,
    panelDifferences:[[.01*v,.02*v,.03*v]],utilityDifferences:[[.01*v,.02*v,.03*v]],
    residuals:[[.02*v,.04*v,.06*v]]})
  const args={scope,axes:['mean','p5','savings'],training:[title(1),title(2)],
    calibration:Array.from({length:19},(_,i)=>title(i+3)),alpha:.05}
  const result=calibrateJointDecisionResolution(args)
  assert.equal(result.rank,19)
  assert.equal(result.residual,1)
  assert.deepEqual(result.qualityResolution,[.01,.02])
  assert.deepEqual(result.panelWidths,[.01,.02,.03])
  assert.equal(result.widths[2],.06)
  assert.equal(result.utilityResolution,.03)
  assert.equal(result.contract,'joint-decision-separate-scales-v2')
  assert.equal(result.liveQualification,false)
  assert.equal(calibrateJointDecisionResolution({...args,calibration:args.calibration.slice(1)}).residual,null)
  assert.equal(calibrateJointDecisionResolution({...args,training:[title(1,0),title(2,0)]}).status,'unresolved-training-resolution')
  assert.throws(()=>calibrateJointDecisionResolution({...args,calibration:[title(1)]}),/overlapping/)
  assert.throws(()=>calibrateJointDecisionResolution({...args,calibration:[{...title(3),utilityDifferences:[[1,2]]}]}),/residual/)
  assert.throws(()=>calibrateJointDecisionResolution({...args,calibration:[{...title(3),complete:false}]}),/title/)
  const high=title(3)
  high.utilityDifferences.push([.09,.01,.01])
  assert.equal(calibrateJointDecisionResolution({...args,calibration:[high,...args.calibration.slice(1)]}).residual,3)
  const largeForecast=title(3)
  largeForecast.residuals=[[.08,.16,.24]]
  const widened=calibrateJointDecisionResolution({...args,calibration:[largeForecast,...args.calibration.slice(1)]})
  assert.equal(widened.residual,4)
  assert.equal(widened.widths[0],.08)
  assert.equal(widened.qualityResolution[0],.04)
  assert.equal(calibrateJointDecisionResolution({...args,training:[{...title(1),residuals:[[0,0,0]]},{...title(2),residuals:[[0,0,0]]}]}).status,'unresolved-training-resolution')
  assert.throws(()=>calibrateJointDecisionResolution({...args,training:[{...title(1),residuals:undefined},title(2)]}),/residual/)
})

test('joint decision replay enforces full catalogue, independent evidence and numerical error',()=>{
  const scope='b'.repeat(64), id=n=>n.toString(16).padStart(64,'0')
  const title=n=>({sourceSha256:id(n),scope,complete:true,
    panelDifferences:[[.001,.001,.001]],utilityDifferences:[[.02,.02,.02]],
    residuals:[[.001,.001,.001]]})
  const calibration={scope,axes:['mean','p5','savings'],alpha:.05,
    training:[title(1),title(2)],calibration:Array.from({length:19},(_,i)=>title(i+3))}
  const decision={scope,sourceSha256:id(99),catalogueKeys:['a'],selectedKeys:['a'],numericalError:0,
    coordinates:[{key:'a',center:[1,1,.5],measured:true,independentlyObserved:true}]}
  const run=changes=>replayJointDecision({calibration,decision:{...decision,...changes}})
  const result=run({})
  assert.equal(result.status,'statistical-criteria-met')
  assert.equal(result.liveQualification,false)
  assert.equal(result.economicStoppingEvaluated,false)
  assert.equal(run({numericalError:.1}).statisticallyAdequate,false)
  assert.equal(run({catalogueKeys:['a','b']}).replayComplete,false)
  assert.equal(run({coordinates:[{...decision.coordinates[0],independentlyObserved:false}]}).replayComplete,false)
  assert.equal(run({selectedKeys:[]}).statisticallyAdequate,false)
  assert.equal(run({catalogueKeys:['a','b'],coordinates:[...decision.coordinates,
    {key:'b',center:[.99,.99,.9]}]}).statisticallyAdequate,false)
  assert.throws(()=>run({sourceSha256:id(3)}),/source mismatch/)
  assert.throws(()=>run({scope:'c'.repeat(64)}),/scope/)
  assert.equal(replayJointDecision({calibration:{...calibration,calibration:calibration.calibration.slice(1)},
    decision}).replayComplete,false)
  assert.equal(run({coordinates:[{...decision.coordinates[0],center:[.9,.9,.5]}]}).statisticallyAdequate,true)
  const uncertain=run({coordinates:[{...decision.coordinates[0],center:[.9,.9,.0005]}]})
  assert.equal(uncertain.replayComplete,true)
  assert.equal(uncertain.statisticallyAdequate,false)
  assert.deepEqual(uncertain.feasibleSelectedKeys,[])
  assert.equal(uncertain.feasibility.selected[0].status,'uncertain')
})

test('historical opportunity cost weights titles rather than probe counts and exposes censoring',()=>{
  const r=(gain,phase='recommendation-search',effortReference=2)=>({phase,effortReference,gainPerSecond:gain})
  const history=[{sourceKey:'a',complete:true,receipts:Array(100).fill(r(.8))},
    {sourceKey:'b',complete:false,receipts:[r(0)]},
    {sourceKey:'c',complete:true,receipts:[r(.2)]},
    {sourceKey:'d',complete:false,receipts:[r(.9,'recommendation-search',3)]}]
  const out=estimateTitleMarginalUtilityRate([],history,'recommendation-search',2)
  assert.equal(out.rate,.2)
  assert.equal(out.historicalTitles,3)
  assert.equal(out.incompleteTitles,1)
  assert.equal(out.samples,102)
  assert.equal(estimateTitleMarginalUtilityRate([r(.4)],history,'recommendation-search',2).rate,.30000000000000004)
  assert.equal(estimateTitleMarginalUtilityRate([],history,'quality-discovery'),undefined)
  assert.equal(estimateTitleMarginalUtilityRate([r(0)],[],'recommendation-search',2).rate,0)
  assert.throws(()=>estimateTitleMarginalUtilityRate([],[history[0],history[0]],'recommendation-search',2),/Duplicate/)
})

test('matched panel evidence keeps signed savings and rejects incomplete coordinate domains',()=>{
  const row=(key,mean,p5,bytes)=>({key,vmafMean:mean,vmafP5:p5,outputBytes:bytes,
    sampledDurationSeconds:1,encodingDurationMs:100})
  const tuning=[row('a',99,98,80),row('b',90,89,20)]
  const audit=[row('a',97,95,110),row('b',89,88,25)]
  const opts={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,
    candidateKey:r=>r.key,comparable:()=>true,includeEffort:false}
  const evidence=matchedRecommendationPanelEvidence(tuning,audit,opts)
  assert.equal(evidence.pairs.length,2)
  assert.ok(evidence.pairs[0].audit[2]<0)
  assert.ok(Math.abs(evidence.panelDifferences[0][0]-.02)<1e-12)
  assert.ok(Math.abs(evidence.qualityContrastDifferences[0][0]-.01)<1e-12)
  assert.equal(evidence.utilityDifferenceUpperEstimates.length,3)
  assert.equal(evidence.completeCalibrationTrajectory,false)
  assert.equal(evidence.statisticalCoverage,false)
  assert.equal(matchedRecommendationPanelEvidence(tuning,audit.slice(1),opts),undefined)
  assert.equal(matchedRecommendationPanelEvidence(tuning,[audit[0],audit[0]],opts),undefined)
  assert.equal(matchedRecommendationPanelEvidence(tuning,audit,{...opts,includeEffort:true}),undefined)
  const four=matchedRecommendationPanelEvidence(tuning,audit,{...opts,includeEffort:true,effortReference:1})
  assert.equal(four.pairs[0].audit.length,4)
  // Numerical contract: clipping the hypervolume effort axis must not hide
  // differences in the original physical effort coordinate. No calibration
  // or independent-title claim is made by these arithmetic inputs.
  const clipped=matchedRecommendationPanelEvidence(tuning,
    [{...audit[0],encodingDurationMs:200},audit[1]],
    {...opts,includeEffort:true,effortReference:.05})
  assert.equal(clipped.pairs[0].tuning[3],0)
  assert.equal(clipped.pairs[0].audit[3],0)
  assert.equal(clipped.physicalPanelResolution.widths.encodeEffortSecondsPerSourceSecond,.1)
  assert.equal(clipped.physicalPanelResolution.widths.encodeTimeRelative,1)
  assert.ok(Math.abs(clipped.physicalPanelResolution.widths.qualityMean-2)<1e-12)
  assert.equal(clipped.statisticalCoverage,false)
  assert.equal(matchedRecommendationPanelEvidence(tuning.slice(0,1),audit.slice(0,1),
    {...opts,includeEffort:true,effortReference:1}).physicalPanelResolution,undefined)
  assert.equal(matchedRecommendationPanelEvidence(tuning,[{...audit[0],encodingDurationMs:undefined},audit[1]],
    {...opts,includeEffort:true,effortReference:1}),undefined)
})

test('full catalogue panel capture measures oversized coordinates and fails closed on incomplete evidence',async()=>{
  const metricBasis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',vmafMaximum:100,qualityContract:'uncalibrated',colorEvidence:'embedded',rangeEvidence:'embedded'}
  const row=(quality,bytes)=>({encoder:'x265',preset:'medium',quality,metricBasis,vmafMean:99,vmafP5:98,
    outputBytes:bytes,sampledDurationSeconds:1,encodingDurationMs:100})
  const tuning=[row(20,80),row(30,120)]
  const options={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,candidateKey:candidateEncodingKey,comparable:()=>true}
  const args={catalogue:tuning,tuning,options,tuningWindows:[{startSeconds:0,durationSeconds:1}],
    plan:{independent:true,windows:[{startSeconds:3,durationSeconds:1}]},signal:new AbortController().signal,
    measureAudit:async row=>({...row,outputBytes:row.outputBytes+1})}
  const result=await captureMatchedCataloguePanels(args)
  assert.equal(result.status,'catalogue-panels-observed')
  assert.equal(result.audit.length,2)
  assert.ok(result.evidence.pairs[1].audit[2]<0)
  assert.equal(result.completeCalibrationTrajectory,false)
  assert.equal(result.statisticalCoverage,false)
  assert.equal((await captureMatchedCataloguePanels({...args,tuning:tuning.slice(0,1)})).reason,'incomplete-tuning-catalogue')
  assert.equal((await captureMatchedCataloguePanels({...args,plan:{independent:true,windows:args.tuningWindows}})).reason,'missing-disjoint-audit-plan')
  assert.equal((await captureMatchedCataloguePanels({...args,measureAudit:async()=>undefined})).reason,'incomplete-audit-coordinate')
})

test('joint trajectory does not certify missing or cold-start forecasts',async()=>{
 const result=await replayJointCatalogueTrajectory({}, {nextProbe:()=>{throw Error('unexpected probe')},comparable:()=>true})
 assert.equal(result.replayComplete,false)
 assert.equal(result.completeCalibrationTrajectory,false)
 assert.equal(result.reason,'missing-catalogue-panels')
})

test('concurrent utility receipts use one joint gain over elapsed wall time',()=>{
  const before=[{key:'a',mean:.8,p5:.8,savings:.4}]
  const after=[...before,{key:'b',mean:.9,p5:.9,savings:.3}]
  const action={resolved:true,phase:'quality-discovery',selectionMs:100}
  const receipt=measureBatchMarginalUtility(before,after,[action,action],800)
  assert.equal(receipt.costSeconds,1)
  assert.ok(Math.abs(receipt.gain-.17)<1e-12)
  assert.ok(Math.abs(receipt.gainPerSecond-.17)<1e-12)
  assert.equal(measureBatchMarginalUtility(before,after,[action,{...action,resolved:false}],800),undefined)
  assert.equal(measureBatchMarginalUtility(before,after,[action,{...action,phase:'recommendation-search'}],800),undefined)
  assert.equal(measureBatchMarginalUtility(before,after,[action,{...action,effortReference:2}],800),undefined)
  assert.equal(measureBatchMarginalUtility(before,after,[action,{...action,selectionMs:undefined}],800),undefined)
})

test('freezes utility-selected replacement alternatives before audit',()=>{
 const rows=[{key:'a',vmafMean:99,vmafP5:98,outputBytes:50,sampledDurationSeconds:1,encodingDurationMs:100},
 {key:'b',vmafMean:95,vmafP5:94,outputBytes:55,sampledDurationSeconds:1,encodingDurationMs:100},
 {key:'c',vmafMean:90,vmafP5:89,outputBytes:60,sampledDurationSeconds:1,encodingDurationMs:100}]
 const opts={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,candidateKey:r=>r.key,comparable:()=>true}
 const tuning=measuredRecommendationSet(rows,opts)
 assert.deepEqual(tuning.keys,['a'])
 const pool=nominateAuditReplacementPool(rows,tuning,opts)
 assert.deepEqual(pool.keys,['a','b'])
 assert.equal(pool.omitted,1)
 assert.equal(pool.omittedKeys,undefined)
 assert.deepEqual(nominateAuditReplacementPool(rows,tuning,opts,{includeOmittedKeys:true}),
   {...pool,omittedKeys:['c']})
 assert.equal(pool.statisticalCoverage,false)
 assert.equal(nominateAuditReplacementPool(rows.slice(1),tuning,opts),undefined)
})

test('live joint shadow requires complete compatible centers and never authorizes qualification',()=>{
 const scope='c'.repeat(64), id=n=>n.toString(16).padStart(64,'0')
 const title=n=>({sourceSha256:id(n),scope,complete:true,panelDifferences:[[.001,.001,.001]],residuals:[[.01,.01,.01]],utilityDifferences:[[.02,.02,.02]]})
 const envelope=calibrateJointDecisionResolution({scope,axes:['mean','p5','savings'],alpha:.05,training:[title(1),title(2)],calibration:Array.from({length:19},(_,i)=>title(i+3))})
 const a={encoder:'x265',preset:'medium',quality:20,vmafMean:90,vmafP5:90,outputBytes:40,sampledDurationSeconds:1,encodingDurationMs:100}
 const b={...a,quality:30}
 const args={envelope,excludedSources:[id(1)],scope,sourceSha256:id(99),catalogue:[a],measured:[a],forecasts:new Map(),
   sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,numericalError:0,comparable:()=>true,qualityBasis:'primary-reference'}
 const out=evaluateLiveJointEpoch(args)
 assert.equal(out.statisticallyAdequate,true)
 assert.equal(out.provisional,true)
 assert.equal(out.liveQualification,false)
 assert.equal(evaluateLiveJointEpoch({...args,catalogue:[a,b]}).reason,'missing-or-invalid-coordinate-center')
 assert.equal(evaluateLiveJointEpoch({...args,numericalError:undefined}).reason,'unavailable-source-projection-or-numerical-bound')
 assert.throws(()=>evaluateLiveJointEpoch({...args,sourceSha256:id(1)}),/scope or source/)
})

test('compares priced probe and refinement actions without imputed cold gain',()=>{
 const probe={kind:'probe',costSeconds:3,gainPerSecond:.2}
 const refine={kind:'refine',costSeconds:2,gainPerSecond:.3}
 const cold={kind:'refine',costSeconds:1}
 const choose=(overrides={})=>selectRecommendationAction({probe,refinements:[refine],cold:[cold],...overrides})
 assert.equal(choose(),refine)
 assert.equal(choose({refinements:[]}),probe)
 assert.equal(choose({remainingSeconds:1,probe:undefined}),undefined)
 assert.equal(choose({remainingSeconds:1,probe:undefined,cold:[]}),undefined)
 // Historical opportunity rates are diagnostic only; they cannot veto an
 // affordable, positive comparable action.
 assert.equal(choose({opportunityRate:.4}),refine)
 assert.equal(choose({opportunityRate:.4,cold:[]}),refine)
 assert.equal(choose({probe:undefined,refinements:[],opportunityRate:0}),undefined)
 assert.equal(choose({probe:undefined,refinements:[],opportunityRate:0,cold:[]}),undefined)
 assert.equal(choose({probe:{kind:'probe'},refinements:[]}).kind,'probe')
})

test('unpriced optional actions never displace a priced probe or bypass opportunity cost',()=>{
 const probe={kind:'probe',costSeconds:10,gainPerSecond:.02}
 for(const kind of ['refine','frozen-slot-pair','model-refinement','qualify'])for(const costSeconds of [4,46]){
   const unknown={kind,costSeconds}
   assert.equal(selectRecommendationAction({probe,refinements:[unknown],cold:[unknown],remainingSeconds:60}),probe)
   assert.equal(selectRecommendationAction({probe,cold:[unknown],remainingSeconds:60,opportunityRate:.03}),probe)
   assert.equal(selectRecommendationAction({cold:[unknown],remainingSeconds:60}),undefined)
 }
 const coverage={kind:'coverage-probe',costSeconds:4}
 assert.equal(selectRecommendationAction({probe,cold:[coverage]}),probe)
 assert.equal(selectRecommendationAction({cold:[coverage]}),coverage)
})

test('audit feedback replaces rejected finalists using equal-prefix measurements',async()=>{
 const metricBasis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',vmafMaximum:100,qualityContract:'uncalibrated',colorEvidence:'embedded',rangeEvidence:'embedded'}
 const rows=[20,30,40].map((quality,i)=>({encoder:'x265',preset:'medium',quality,metricBasis,
   vmafMean:99-i*5,vmafP5:98-i*5,outputBytes:50+i*5,sampledDurationSeconds:1,encodingDurationMs:100}))
 const options={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,
   candidateKey:candidateEncodingKey,comparable:r=>!r.incompleteMeasurement}
 const tuningSet=measuredRecommendationSet(rows,options)
 const calls=[]
 const args={tuningCandidates:rows,tuningSet,options,includeReplacements:true,
   windows:[{startSeconds:1,durationSeconds:1},{startSeconds:4,durationSeconds:1}],signal:new AbortController().signal,
   async measureBlock(candidate,index){calls.push([candidate.quality,index]);return {candidate:candidate.quality!==40&&index===1?
     {...candidate,playbackBlockers:['decode rejected']}:candidate,sample:{}}},
   poolBlocks:blocks=>blocks[0].candidate}
 const result=await auditProgressiveRecommendationSet(args)
 assert.equal(result.status,'panel-observed')
 assert.equal(result.replacementEvents.length,1)
 assert.deepEqual(result.replacementEvents[0].nominated,[candidateEncodingKey(rows[2])])
 assert.deepEqual(calls,[[20,0],[30,0],[20,1],[30,1],[40,0],[40,1]])
 assert.equal(result.recommendations[0].quality,40)
 assert.equal(result.statisticalCoverage,false)
 assert.equal(result.prefixes[1].matchedPanelStatus,'incomplete-matched-domain')
 const incomplete=await auditProgressiveRecommendationSet({...args,measureBlock:async(candidate,index)=>
   candidate.quality===40?undefined:args.measureBlock(candidate,index)})
 assert.equal(incomplete.status,'panel-incomplete')
 assert.deepEqual(incomplete.recommendations,[])
})

test('final quality admission reselects all pooled passing alternatives and catches up only after the last block',async()=>{
 const metricBasis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',vmafMaximum:100,qualityContract:'uncalibrated',colorEvidence:'embedded',rangeEvidence:'embedded'}
 const rows=[99,97,95,93,92,91].map((vmafMean,i)=>({encoder:'x265',preset:'medium',quality:20+i,metricBasis,
   vmafMean,vmafP5:vmafMean-1,outputBytes:[80,60,40,20,21,22][i],sampledDurationSeconds:1,encodingDurationMs:100}))
 const options={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,
   candidateKey:candidateEncodingKey,comparable:r=>!r.incompleteMeasurement}
 // Fixture's injected qualification contract; production uses its existing configured gate.
 const nominationAdmission=row=>row.vmafMean>=90&&row.vmafP5>=89
 const tuningSet=measuredRecommendationSet(rows,options)
 const pool=nominateAuditReplacementPool(rows,tuningSet,options,{includeOmittedKeys:true})
 const failed=rows.slice(3,5),late=rows[5],lateKey=candidateEncodingKey(late)
 assert.equal(tuningSet.keys.length,3)
 assert(failed.every(row=>pool.keys.includes(candidateEncodingKey(row))))
 assert(pool.omittedKeys.includes(lateKey))
 const auditRow=row=>failed.includes(row)?{...row,vmafMean:85,vmafP5:84,outputBytes:5+row.quality-23}:row
 const calls=[]
 const result=await auditProgressiveRecommendationSet({tuningCandidates:rows,tuningSet,options,includeReplacements:true,
   windows:[{startSeconds:1,durationSeconds:1},{startSeconds:4,durationSeconds:1}],signal:new AbortController().signal,
   async measureBlock(row,index){calls.push([candidateEncodingKey(row),index]);return {candidate:auditRow(row),sample:{}}},
   poolBlocks:blocks=>blocks[0].candidate,nominationAdmission})
 assert.equal(result.status,'panel-observed')
 assert.equal(result.recommendations.length,3)
 assert(result.recommendations.every(nominationAdmission))
 assert.deepEqual(result.set.keys,measuredRecommendationSet(rows.map(auditRow).filter(nominationAdmission),options).keys)
 assert.deepEqual(result.recommendations.map(candidateEncodingKey),result.set.keys)
 assert(failed.some(row=>result.prefixes[0].keys.includes(candidateEncodingKey(row))))
 assert.equal(result.replacementEvents.length,1)
 assert.equal(result.replacementEvents[0].blocks,2)
 assert(result.replacementEvents[0].nominated.includes(lateKey))
 assert.deepEqual(calls.filter(([key])=>key===lateKey),[[lateKey,0],[lateKey,1]])
 assert(calls.findIndex(([key])=>key===lateKey)>calls.findLastIndex(([key,block])=>block===1&&pool.keys.includes(key)))
 assert(result.observations.some(row=>row.status==='observed'&&row.measurement&&!nominationAdmission(row.measurement)))
 // Recycled reserve uses exactly the same final gate and treats a definitive
 // rejection as settled rather than perpetually pending.
 const progress=new Map(pool.keys.map(key=>[key,{complete:true,pooled:auditRow(rows.find(row=>candidateEncodingKey(row)===key))}]))
 const reserveArgs={keys:pool.keys,nominationCandidates:rows,tuningSet,options,nominationAdmission,
   progressForKey:key=>progress.get(key)??{complete:false}}
 assert.equal(progressiveAuditHasPendingWork(reserveArgs),true)
 progress.set(lateKey,{complete:true,pooled:late})
 assert.equal(progressiveAuditHasPendingWork(reserveArgs),false)
 for(const row of failed)progress.set(candidateEncodingKey(row),{complete:false,rejected:true})
 assert.equal(progressiveAuditHasPendingWork(reserveArgs),false)
})
test('measured batch cost remains empirical',()=>{
 assert.equal(estimateConcurrentBatchCost(2,3,[]).costSeconds,3)
 assert.equal(estimateConcurrentBatchCost(2,3,[]).evidence,'hypothetical-full-overlap')
 const learned=estimateConcurrentBatchCost(2,3,[{elapsedMs:4000,predictedMaxMs:2000},{elapsedMs:6000,predictedMaxMs:3000}])
 assert.equal(learned.costSeconds,6)
 assert.equal(learned.samples,2)
 assert.equal(estimateConcurrentBatchCost(0,3,[]),undefined)
})

test('qualification actions share utility ranking and exact run-local block receipts',async()=>{
 const a={encoder:'x265',preset:'medium',quality:20,vmafMean:95,vmafP5:92,outputBytes:100,sampledDurationSeconds:2,encodingDurationMs:200}
 const b={...a,vmafMean:93,vmafP5:90,outputBytes:60,sampledDurationSeconds:1,encodingDurationMs:150}
 const options={candidateKey:candidateEncodingKey,comparable:()=>true,sameMetricContract:()=>true,qualityBasis:'primary-reference',
   baselineScope:'tuning',refinedScope:'audit',baselineWallMs:200,refinedWallMs:150}
 assert.equal(measuredFidelityPair(a,b,options),undefined)
 const pair=measuredAuditPair(a,b,options)
 assert.equal(pair.evidence,'paired-audit-block')
 assert.equal(pair.deltaP5,-2)
 assert.equal(pair.refinedWallMs,150)
 assert.equal(measuredAuditPair(a,b,{...options,refinedScope:'tuning'}),undefined)
 const qualify={kind:'qualify',costSeconds:1,gainPerSecond:.4}
 assert.equal(selectRecommendationAction({probe:{kind:'probe',costSeconds:2,gainPerSecond:.2},qualification:[qualify]}),qualify)
 let calls=0
 const cache=createProgressiveAuditReceiptCache(async(candidate,index)=>{
   calls++
   return index===0?{candidate,sample:{}}:undefined
 })
 const first=await cache.measure(a,0),second=await cache.measure(a,0)
 assert.equal(first.reused,false)
 assert.equal(second.reused,true)
 assert.equal(calls,1)
 await cache.measure(a,1);await cache.measure(a,1)
 assert.equal(calls,3)
})

test('paired fidelity discrepancies widen later proposals and all action domains govern stopping',()=>{
 const pair={evidence:'paired-panel-aggregate',deltaMean:-2,deltaP5:3,logRateRatio:-.4,logEffortRatio:.1}
 const a=accumulatePairedDiscrepancy(undefined,pair)
 assert.equal(a.mean,.02)
 assert.equal(a.p5,.03)
 assert.equal(a.logRate,.4)
 assert.equal(accumulatePairedDiscrepancy(a,{...pair,deltaP5:1}).p5,.03)
 assert.equal(accumulatePairedDiscrepancy(a,{...pair,logRateRatio:NaN}),a)
 const b=accumulatePairedDiscrepancy(undefined,{...pair,evidence:'paired-audit-block',deltaP5:5})
 const wide=widenWithPairedDiscrepancy({mean:.01,p5:.01,logRate:0,logCambi:0},a,b)
 assert.ok(Math.abs(wide.p5-.06)<1e-12)
 assert.equal(wide.logRate,.4)
 const kinds=['probe','fidelity','qualification','concurrent','model-refinement']
 const domains=kinds.map(kind=>({kind,complete:true,pending:1,priced:1,minimumCostSeconds:2}))
 const args={remainingUtility:.1,valuation:.1,domains}
 assert.equal(evaluateJointActionEconomics(args).adequate,true)
 assert.equal(evaluateJointActionEconomics({...args,remainingUtility:.3}).adequate,false)
 assert.equal(evaluateJointActionEconomics({...args,domains:domains.slice(1)}).complete,false)
 const incomplete=evaluateJointActionEconomics({...args,domains:domains.map(row=>row.kind==='qualification'?{...row,complete:false}:row)})
 assert.equal(incomplete.adequate,false)
 assert.deepEqual(incomplete.unresolved,['qualification'])
 assert.equal(evaluateJointActionEconomics({...args,valuation:undefined}).complete,false)
 assert.equal(evaluateJointActionEconomics({...args,domains:domains.map(row=>({...row,pending:0,priced:0}))}).adequate,true)
})

test('audit-prefix decisions use separately calibrated simultaneous residuals',()=>{
 const scope='d'.repeat(64), id=n=>n.toString(16).padStart(64,'0')
 const title=n=>({sourceSha256:id(n),scope,complete:true,panelDifferences:[[.001,.001,.001]],
   residuals:[[.01,.01,.01]],utilityDifferences:[[.02,.02,.02]],auditPrefixResiduals:[[.002,.002,.002]]})
 const calibration={scope,axes:['mean','p5','savings'],alpha:.05,training:[title(1),title(2)],
   calibration:Array.from({length:19},(_,i)=>title(i+3))}
 const envelope=calibrateJointDecisionResolution(calibration)
 assert.equal(envelope.contract,'joint-decision-audit-prefix-scales-v3')
 assert.deepEqual(envelope.auditWidths,[.002,.002,.002])
 const a={encoder:'x265',preset:'medium',quality:20,vmafMean:90,vmafP5:90,outputBytes:40,sampledDurationSeconds:1,encodingDurationMs:100}
 const args={envelope,excludedSources:[id(1)],scope,sourceSha256:id(99),catalogue:[a],measured:[a],
   forecasts:new Map(),sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,
   numericalError:0,comparable:()=>true,qualityBasis:'primary-reference',auditRows:[a],auditSelectedKeys:[candidateEncodingKey(a)]}
 const out=evaluateLiveJointEpoch(args)
 assert.equal(out.statisticallyAdequate,true)
 assert.equal(out.provisional,false)
 assert.equal(out.liveQualification,false)
 assert.equal(evaluateLiveJointEpoch({...args,envelope:{...envelope,auditWidths:undefined}}).reason,'missing-audit-prefix-envelope')
 assert.equal(evaluateLiveJointEpoch({...args,auditRows:[]}).reason,'missing-audited-selection')
 assert.equal(evaluateLiveJointEpoch({...args,auditRows:[a,a]}).reason,'incompatible-audit-coordinate')
 const oversized={...a,outputBytes:100}
 assert.equal(evaluateLiveJointEpoch({...args,measured:[oversized]}).statisticallyAdequate,true)
 assert.equal(evaluateLiveJointEpoch({...args,measured:[oversized],auditRows:undefined,auditSelectedKeys:undefined}).reason,
   'unavailable-compatible-measured-set')
 assert.throws(()=>calibrateJointDecisionResolution({...calibration,training:[title(1),{...title(2),auditPrefixResiduals:undefined}]}),/residual/)
})

test('catalogue capture pools audit prefixes once and identifies terminal panel truth explicitly',async()=>{
 const metricBasis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',vmafMaximum:100,qualityContract:'uncalibrated',colorEvidence:'embedded',rangeEvidence:'embedded'}
 const row=(quality,bytes)=>({encoder:'x265',preset:'medium',quality,metricBasis,vmafMean:90,vmafP5:88,
   outputBytes:bytes,sampledDurationSeconds:1,encodingDurationMs:100})
 const tuning=[row(20,40),row(30,120)]
 const options={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,candidateKey:candidateEncodingKey,comparable:()=>true}
 const calls=[]
 const args={catalogue:tuning,tuning,options,tuningWindows:[{startSeconds:0,durationSeconds:1}],
   plan:{independent:true,windows:[{startSeconds:3,durationSeconds:1},{startSeconds:5,durationSeconds:1}]},signal:new AbortController().signal,
   async measureAuditBlock(candidate,index){calls.push([candidate.quality,index]);return {candidate:{...candidate,
     vmafMean:90-index*10,vmafP5:88-index*10,outputBytes:candidate.outputBytes+index*10},sample:{}}},
   poolBlocks:blocks=>({...blocks[0].candidate,vmafMean:blocks.reduce((sum,b)=>sum+b.candidate.vmafMean,0)/blocks.length,
     vmafP5:Math.min(...blocks.map(b=>b.candidate.vmafP5)),outputBytes:blocks.reduce((sum,b)=>sum+b.candidate.outputBytes,0),
     sampledDurationSeconds:blocks.length,encodingDurationMs:100*blocks.length})}
 const result=await captureMatchedCataloguePanels(args)
 assert.equal(result.status,'catalogue-panels-observed')
 assert.deepEqual(calls,[[20,0],[20,1],[30,0],[30,1]])
 assert.equal(result.audit[0].sampledDurationSeconds,2)
 assert.equal(result.auditPrefixEvidence.target,'terminal-reserved-panel')
 assert.equal(result.auditPrefixEvidence.prefixes.length,1)
 assert.ok(Math.abs(result.auditPrefixEvidence.residualMaxima[0]-.05)<1e-12)
 assert.ok(Math.abs(result.auditPrefixEvidence.residualMaxima[1]-.10)<1e-12)
 assert.equal(result.auditPrefixEvidence.statisticalCoverage,false)
 assert.equal(result.completeCalibrationTrajectory,false)
 const missing=await captureMatchedCataloguePanels({...args,measureAuditBlock:async()=>undefined})
 assert.equal(missing.reason,'incomplete-audit-prefix-block')
})

test('recommendation convergence uses G3 while retaining smaller cardinality gaps',()=>{
 const scope='a'.repeat(64),sourceSha256='b'.repeat(64)
 const catalogueKeys=['anchor','savings','middle']
 const centers=[[.99,.99,.1],[.8,.8,.9],[.9,.9,.4]]
 // Exact synthetic intervals isolate subset-selection uncertainty.
 const envelope={scope,axes:['mean','p5','savings'],widths:[0,0,0],
   panelWidths:[0,0,0],qualityResolution:[0,0],utilityResolution:.001}
 const decision={scope,sourceSha256,catalogueKeys,selectedKeys:catalogueKeys,
   coordinates:centers.map((center,i)=>({key:catalogueKeys[i],center,
     measured:true,independentlyObserved:true})),numericalError:.0001}
 const result=evaluateJointDecisionEnvelope(envelope,decision,[])
 assert.ok(result.bounds.maximumCardinalityGap>envelope.utilityResolution)
 assert.equal(result.bounds.gap,0)
 assert.equal(result.gapWithNumericalError,decision.numericalError)
 assert.equal(result.statisticallyAdequate,true)
 assert.equal(evaluateJointDecisionEnvelope({...envelope,utilityResolution:.00001},
   decision,[]).statisticallyAdequate,false)
})

test('cold quality discovery accounts for resolved zero-gain probes and the first feasible incumbent',()=>{
 const opts={phase:'quality-discovery',costSeconds:2}
 const point=p('first',.9,.8,.1)
 const zero=measureMarginalUtility([],[],opts)
 assert.deepEqual(zero,{phase:'quality-discovery',effortReference:undefined,before:0,after:0,costSeconds:2,gain:0,gainPerSecond:0})
 const first=measureMarginalUtility([],[point],opts)
 assert.equal(first.before,0)
 assert.ok(Math.abs(first.gain-.72)<1e-12)
 assert.ok(Math.abs(first.gainPerSecond-.36)<1e-12)
 // Actual cold search93 receipt and immediately proposed continuation.
 // Keep the measured startup gain; it cannot price an improvement on an
 // already nonempty frontier. No independent price is not a zero price.
 const startup={phase:'quality-discovery',before:0,after:.9051593294187935,
   costSeconds:2.8576047,gain:.9051593294187935,gainPerSecond:.31675456350515996}
 const probe={kind:'probe',costSeconds:2.930386585208898,gainPerSecond:.009856064987048902}
 assert.ok((1-startup.after)/2.848493419253182<startup.gainPerSecond)
 assert.equal(estimateMarginalUtilityRate([startup],'quality-discovery'),undefined)
 const historical=[{sourceKey:'cold-title',complete:false,receipts:[startup]}]
 assert.equal(estimateTitleMarginalUtilityRate([startup],historical,'quality-discovery'),undefined)
 assert.deepEqual(selectRecommendationAction({probe,remainingSeconds:174.4188828,
   opportunityRate:estimateTitleMarginalUtilityRate([startup],historical,'quality-discovery')?.rate}),probe)
 assert.equal(selectRecommendationAction({probe,remainingSeconds:2}),undefined)
 assert.equal(selectRecommendationAction({probe,remainingSeconds:174.4188828,
   opportunityRate:startup.gainPerSecond}),probe)
 const continuation={phase:'quality-discovery',before:startup.after,after:.9251593294187935,
   costSeconds:4,gain:.02,gainPerSecond:.005}
 assert.deepEqual(estimateMarginalUtilityRate([startup,continuation],'quality-discovery'),{samples:1,rate:.005})
 assert.deepEqual(estimateTitleMarginalUtilityRate([], [{...historical[0],receipts:[startup,continuation]}],
   'quality-discovery'),{samples:1,rate:.005,historicalTitles:1,incompleteTitles:1,currentTitle:false,evidence:'observed-title-prefixes'})
 assert.deepEqual(estimateMarginalUtilityRate([startup,zero],'quality-discovery'),{samples:1,rate:0})
 const action={phase:'quality-discovery',selectionMs:100,resolved:true}
 assert.equal(measureBatchMarginalUtility([],[],[action,action],800).gain,0)
 assert.equal(measureBatchMarginalUtility([],[],[action,{...action,resolved:false}],800),undefined)
 assert.equal(measureMarginalUtility([],[point],{...opts,phase:'recommendation-search'}),undefined)
})

test('joint decision bounds preserve the quality anchor at every recommendation cardinality',()=>{
 const row=(key,v)=>({key,lower:v,upper:v,measured:true,qualified:true})
 const intervals=[row('anchor',[.99,.99,.1]),row('savings',[.8,.8,.9]),row('middle',[.9,.9,.4])]
 const result=boundJointRecommendationGap({catalogueKeys:intervals.map(r=>r.key),intervals,selectedKeys:intervals.map(r=>r.key),qualityResolution:[0,0]})
 assert.equal(result.anchored,true)
 assert.deepEqual(result.cardinalityBounds.map(r=>r.k),[1,2,3])
 assert.deepEqual(result.cardinalityBounds[0].keys,['anchor'])
 assert.ok(result.cardinalityBounds.every(r=>r.lower<=r.upper&&r.keys.length<=r.k))
 assert.ok(result.cardinalityBounds[1].lower>result.cardinalityBounds[0].lower)
 assert.ok(result.cardinalityBounds[2].lower>result.cardinalityBounds[1].lower)
 assert.equal(result.maximumCardinalityGap,Math.max(...result.cardinalityBounds.map(r=>r.gap)))
 assert.equal(result.gap,result.cardinalityBounds[2].gap)
 const only=boundJointRecommendationGap({catalogueKeys:['anchor'],intervals:intervals.slice(0,1),selectedKeys:['anchor'],qualityResolution:[0,0]})
 assert.equal(only.maximumCardinalityGap,0)
})

test('score capacity is selected from separate measured batch cost histories',()=>{
 const choose=(history,max=2)=>chooseConcurrentScoreCapacity(2,3,history,max)
 const first=choose([])
 assert.equal(first.scoreCapacity,1)
 assert.equal(first.trial,true)
 const one={elapsedMs:4500,predictedMaxMs:3000,scoreCapacity:1}
 const two={elapsedMs:6000,predictedMaxMs:3000,scoreCapacity:2}
 const trial=choose([one])
 assert.equal(trial.scoreCapacity,2)
 assert.equal(trial.costSeconds,4.5)
 assert.equal(trial.evidence,'incumbent-priced-capacity-trial')
 assert.equal(choose([one,two]).scoreCapacity,1)
 assert.equal(choose([one,{...two,elapsedMs:3000}]).scoreCapacity,2)
 assert.equal(choose([one,two]).trial,false)
 assert.equal(choose([one],1).scoreCapacity,1)
})

test('joint quality equivalence to a different frontier point preserves the optimistic bound',()=>{
 const make=(key,v)=>({key,lower:v,upper:v,measured:true,qualified:true})
 const intervals=[make('a',[.99,.8,.01]),make('b',[.79,.81,.01]),
   make('c',[.8,.8,.9]),make('d',[.5,.5,.9])]
 const result=boundJointRecommendationGap({catalogueKeys:intervals.map(r=>r.key),
   intervals,selectedKeys:['a'],qualityResolution:[.02,.02]})
 // c is dominated by a, yet equivalent to frontier point b in both axes.
 // Its singleton hypervolume must be covered; d is provably too distant.
 assert.equal(result.possibleQualityAnchors,3)
 assert.ok(result.cardinalityBounds[0].upper>=.8*.8*.9)
})

test('optimistic utility respects feasible quality anchors and bounds exhaustive subsets',()=>{
 const make=(key,v)=>({key,lower:v,upper:v,measured:true,qualified:true})
 const intervals=[make('anchor',[.99,.99,.1]),make('savings',[.8,.8,.9]),make('middle',[.9,.9,.4])]
 const result=boundJointRecommendationGap({catalogueKeys:intervals.map(r=>r.key),intervals,selectedKeys:intervals.map(r=>r.key),qualityResolution:[0,0]})
 assert.equal(result.possibleQualityAnchors,1)
 assert.equal(result.cardinalityBounds[0].gap,0)
 assert.equal(result.cardinalityBounds[2].gap,0)
 assert.ok(result.maximumCardinalityGap<.1)
 const wider=intervals.map((r,i)=>i===1?{...r,upper:[.995,.995,.9]}:r)
 const uncertain=boundJointRecommendationGap({catalogueKeys:wider.map(r=>r.key),intervals:wider,selectedKeys:['anchor'],qualityResolution:[0,0]})
 assert.equal(uncertain.possibleQualityAnchors,2)
 assert.equal(uncertain.anchored,false)
 for(let seed=1;seed<=24;seed++){
   const rows=Array.from({length:6},(_,i)=>make(String(i),[.5+((seed*17+i*13)%47)/100,.5+((seed*23+i*7)%43)/100,.1+((seed*31+i*19)%83)/100]))
   const utilityPoint=r=>[Math.sqrt(r.lower[0]*r.lower[1]),r.lower[2]]
   const anchors=rows.filter(p=>!rows.some(q=>q.lower[0]>=p.lower[0]&&q.lower[1]>=p.lower[1]&&
     (q.lower[0]>p.lower[0]||q.lower[1]>p.lower[1])))
   const selected=[anchors[0],...rows.filter(r=>r!==anchors[0]).slice(0,2)]
   const bounds=boundJointRecommendationGap({catalogueKeys:rows.map(r=>r.key),intervals:rows,selectedKeys:selected.map(r=>r.key),qualityResolution:[0,0]})
   const maxima=[0,0,0]
   for(let mask=1;mask<2**rows.length;mask++){
     const chosen=rows.filter((_,i)=>mask&(1<<i))
     if(chosen.length>3||!chosen.some(r=>anchors.includes(r)))continue
     let utility=0
     for(let sub=1;sub<2**chosen.length;sub++){
       const group=chosen.filter((_,i)=>sub&(1<<i))
       const volume=[0,1].reduce((p,k)=>p*Math.min(...group.map(r=>utilityPoint(r)[k])),1)
       utility+=(group.length%2?1:-1)*volume
     }
     for(let k=chosen.length;k<=3;k++)maxima[k-1]=Math.max(maxima[k-1],utility)
   }
   assert.ok(bounds.cardinalityBounds.every((b,i)=>b.upper+1e-12>=maxima[i]&&b.lower<=maxima[i]+1e-12))
 }
})

test('live reference observer accumulates actual eligible epochs without exposing truth',()=>{
 const scope='f'.repeat(64), sourceSha256='a'.repeat(64)
 const make=(quality,bytes)=>({encoder:'x265',preset:'medium',quality,vmafMean:95,vmafP5:92,
   pooledStructuralVmaf:{frames:10,vmafMean:95,vmafP5:92},outputBytes:bytes,sampledDurationSeconds:1,encodingDurationMs:100})
 const a=make(20,40),b=make(30,60),catalogue=[a,b]
 const tuningWindows=[{startSeconds:0,durationSeconds:1}],auditWindows=[{startSeconds:3,durationSeconds:1}]
 const options={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,
   comparable:()=>true,candidateKey:candidateEncodingKey,qualityBasis:'symmetric-filtered'}
 const report={sourceIdentity:{sha256:sourceSha256},jointDecisionScope:scope,executionMode:'isolated-search',grainPolicy:'preserve',
   measurements:catalogue,jointCataloguePanels:{status:'catalogue-panels-observed',catalogue,tuningWindows,auditWindows,
   sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,audit:catalogue}}
 const args={scope,sourceSha256,catalogue,tuningWindows,auditWindows,options,sameMetricContract:()=>true}
 const observer=createJointReferenceObserver(report,args)
 const forecasts=new Map([[candidateEncodingKey(b),{mean:.94,p5:.9,logRate:Math.log(60/90)}]])
 observer.observe({measured:[],forecasts:new Map()})
 observer.observe({measured:[a],forecasts})
 observer.observe({measured:[a],forecasts,auditRows:[{...a,pooledStructuralVmaf:{frames:10,vmafMean:94,vmafP5:90}}]})
 const receipt=observer.finish({auditCompleted:true,interrupted:false})
 assert.equal(receipt.titles[0].complete,true)
 assert.equal(receipt.titles[0].epochs,2)
 assert.equal(receipt.skipped,1)
 assert.ok(Math.abs(receipt.titles[0].residuals[0][1]-.02)<1e-12)
 assert.ok(Math.abs(receipt.titles[0].auditPrefixResiduals[0][0]-.01)<1e-12)
 assert.equal(receipt.liveQualification,false)
 assert.equal(observer.finish({auditCompleted:false}).titles[0].complete,false)
 observer.observe({measured:[a],forecasts:new Map()})
 assert.equal(observer.finish({auditCompleted:true}).titles[0].complete,false)
 assert.throws(()=>createJointReferenceObserver(report,{...args,sourceSha256:'b'.repeat(64)}),/scope, source/)
})

test('qualification continuation pools only contiguous cached audit blocks',async()=>{
 const candidate={encoder:'x265',quality:20,preset:'medium'}
 const cache=createProgressiveAuditReceiptCache(async(row,index)=>({candidate:{...row,outputBytes:40+index},sample:{index}}))
 const pool=blocks=>({outputBytes:blocks.reduce((sum,row)=>sum+row.candidate.outputBytes,0)})
 assert.equal(cache.progress(candidate,3,pool).nextBlock,0)
 await cache.measure(candidate,1)
 assert.equal(cache.progress(candidate,3,pool).nextBlock,0)
 await cache.measure(candidate,0)
 const prefix=cache.progress(candidate,3,pool)
 assert.equal(prefix.nextBlock,2)
 assert.equal(prefix.pooled.outputBytes,81)
 assert.equal(prefix.complete,false)
 assert.equal(prefix.usable,true)
 await cache.measure(candidate,2)
 assert.equal(cache.progress(candidate,3,pool).complete,true)
 assert.equal(cache.progress(candidate,3,()=>undefined).usable,false)
 const rejected=createProgressiveAuditReceiptCache(async row=>({candidate:{...row,qualityRejectedReason:'quality'}}))
 await rejected.measure(candidate,0)
 assert.equal(rejected.progress(candidate,3,pool).rejected,true)
 assert.equal(rejected.progress(candidate,3,pool).complete,false)
})

test('assemble independent reference titles and isolate research cache reads',()=>{
 const scope='a'.repeat(64), id=n=>n.toString(16).padStart(64,'0')
 const axes=['mean','p5','savings']
 const report=n=>{
   const title={sourceSha256:id(n),scope,axes,complete:true,epochs:2,auditEpochs:1,missingEpochs:0,
     counts:{panel:1,forecast:1,audit:1,utility:2},panelDifferences:[[.01,.02,.03]],
     residuals:[[.02,.04,.06]],auditPrefixResiduals:[[.03,.04,.05]],utilityDifferences:[[.01,.02,.03]]}
   return {sourceIdentity:{sha256:id(n)},jointDecisionScope:scope,jointReferenceTrajectory:{
     evidenceKind:'live-joint-reference-trajectory',target:'terminal-reserved-panel',scope,sourceSha256:id(n),
     liveQualification:false,statisticalCoverage:false,titles:[title]}}
 }
 const args={training:[report(1),report(2)],calibration:Array.from({length:19},(_,i)=>report(i+3)),axes,alpha:.05}
 const out=assembleJointReferenceCalibration(args)
 assert.equal(out.envelope.status,'finite-joint-decision-envelope')
 assert.equal(out.shadowOnly,true)
 assert.equal(out.liveQualification,false)
 assert.equal(out.calibration.training.length,2)
 assert.equal(out.empiricalResolution.reason,'missing-declared-title-groups')
 const titleGroups=[...args.training,...args.calibration].map((r,i)=>({sourceSha256:r.sourceIdentity.sha256,titleGroup:String(i)}))
 assert.equal(assembleJointReferenceCalibration({...args,titleGroups}).empiricalResolution.reason,
   'missing-compatible-physical-panel-evidence')
 assert.equal(assembleJointReferenceCalibration({...args,titleGroups:titleGroups.map((x,i)=>i===1?{...x,titleGroup:titleGroups[0].titleGroup}:x)}).empiricalResolution.reason,
   'invalid-or-overlapping-title-groups')
 assert.equal(assembleJointReferenceCalibration({...args,calibration:args.calibration.slice(1)}).envelope.status,'insufficient-independent-titles')
 assert.throws(()=>assembleJointReferenceCalibration({...args,calibration:[report(1),...args.calibration]}),/overlapping/)
 const bad=report(3);bad.jointReferenceTrajectory.titles[0].missingEpochs=1
 assert.throws(()=>assembleJointReferenceCalibration({...args,calibration:[bad,...args.calibration.slice(1)]}),/Incomplete/)
 assert.throws(()=>assembleJointReferenceCalibration({...args,training:[{...report(1),sourceIdentity:{sha256:id(9)}},report(2)]}),/source-bound/)
 assert.equal(usesIsolatedJointEvidence({}),false)
 assert.equal(usesIsolatedJointEvidence({anchoredSearch:true}),false)
 for(const key of ['jointPanelCapture','jointReference','jointCalibrationShadow'])assert.equal(usesIsolatedJointEvidence({[key]:true}),true)
})

test('frozen finalist report binds refinement evidence to the projected rows, not array identity',()=>{
  const original={key:'candidate-a',sampledDurationSeconds:1}
  const other={key:'candidate-b',sampledDurationSeconds:1}
  const progress=createNestedFidelityProgression({candidateKey:row=>row.key,baseWindows:[{startSeconds:0,durationSeconds:1}],
    baseScope:'base',planNext:()=>[]})
  const copied=progress.project([original,other],{nominationEvidence:true})
  assert.equal(copied.refinedNominationEvidence,undefined)
  assert.deepEqual(copied.rows,[original,other])
  const first=progress.read(original,100)
  const extended={...original,sampledDurationSeconds:2}
  progress.settle(first,{row:extended,plan:{scope:'refined-1',windows:[{startSeconds:0,durationSeconds:2}]},wallMs:200,paired:true})
  const frozen=progress.project([original,other],{nominationEvidence:true})
  assert.deepEqual(frozen.rows,[extended,other])
  assert.deepEqual(frozen.refinedNominationEvidence,{basis:'paired-mixed-fidelity-nomination',
    coordinates:[{key:'candidate-a',scope:'refined-1',level:1}],statisticalCoverage:false})
  const second=progress.read(original,100),latest={...original,sampledDurationSeconds:3}
  progress.settle(second,{row:latest,plan:{scope:'refined-2',windows:[{startSeconds:0,durationSeconds:3}]},wallMs:300,paired:true})
  const fresh=progress.project([original,other],{nominationEvidence:true})
  assert.deepEqual(fresh.rows,[latest,other])
  assert.deepEqual(fresh.refinedNominationEvidence.coordinates,[{key:'candidate-a',scope:'refined-2',level:2}])
  assert.deepEqual(frozen.rows,[extended,other])
  assert.deepEqual(frozen.refinedNominationEvidence.coordinates,[{key:'candidate-a',scope:'refined-1',level:1}])
  assert.deepEqual(progress.project([original,other]),fresh.rows)
})

test('fidelity projection updates decision evidence without replacing base receipts',async()=>{
 const base={key:'a',vmafMean:90,vmafP5:80,outputBytes:100,sampledDurationSeconds:1}
 const other={...base,key:'b',outputBytes:120}
 const rows=[base,other]
 const progress=createNestedFidelityProgression({candidateKey:r=>r.key,baseWindows:[{startSeconds:0,durationSeconds:1}],baseScope:'base',
   planNext:async()=>({windows:[{startSeconds:0,durationSeconds:2}],scope:'refined'})})
 assert.equal(progress.project(rows),rows)
 const state=progress.read(base,100),plan=await progress.plan(state)
 const refined={...base,outputBytes:120,sampledDurationSeconds:2}
 progress.settle(state,{row:refined,plan,wallMs:200,paired:true})
 assert.deepEqual(progress.project(rows),[refined,other])
 assert.deepEqual(progress.project([other]),[other])
 assert.equal(rows[0],base)
 const opts={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,
   candidateKey:r=>r.key,comparable:()=>true}
 assert.deepEqual(measuredRecommendationSet(rows,opts).keys,[])
 assert.deepEqual(measuredRecommendationSet(progress.project(rows),opts).keys,['a'])
 progress.settle(progress.read(other,100),{paired:false})
 assert.deepEqual(progress.project(rows),[refined,other])
})

test('nested fidelity progresses across multiple levels without replacing baseline observations',async()=>{
 const a={key:'a',sampledDurationSeconds:1},b={key:'b',sampledDurationSeconds:1}
 let plans=0
 const progress=createNestedFidelityProgression({candidateKey:r=>r.key,baseWindows:[{startSeconds:0,durationSeconds:1}],baseScope:'base',
   planNext:windows=>{plans++;const w=windows[0];return w.durationSeconds>=4?undefined:{
     windows:[{startSeconds:0,durationSeconds:2*w.durationSeconds}],scope:'s'+2*w.durationSeconds}}})
 const first=progress.read(a,100),other=progress.read(b,200)
 const p1=await progress.plan(first),p2=await progress.plan(other)
 assert.equal(p1,p2);assert.equal(plans,1)
 progress.settle(first,{row:{...a,sampledDurationSeconds:2},plan:p1,wallMs:200,paired:true})
 assert.equal(progress.read(a,100).level,1)
 assert.equal(progress.read(a,100).row.sampledDurationSeconds,2)
 assert.equal(a.sampledDurationSeconds,1)
 assert.throws(()=>progress.settle(first,{paired:false}),/Stale/)
 const second=progress.read(a,100),p4=await progress.plan(second)
 progress.settle(second,{row:{...a,sampledDurationSeconds:4},plan:p4,wallMs:400,paired:true})
 assert.equal(progress.read(a,100).level,2)
 assert.equal(await progress.plan(progress.read(a,100)),undefined)
 assert.equal(progress.eligible(progress.read(a,100)),false)
 assert.equal(progress.eligible(other),true)
 progress.settle(other,{paired:false})
 assert.equal(progress.eligible(progress.read(b,200)),false)
 assert.equal(progress.read(b,200).row.sampledDurationSeconds,1)
 const probe={kind:'probe',costSeconds:4},cold={kind:'refine',costSeconds:1}
 assert.equal(selectRecommendationAction({probe,cold:[cold]}),probe)
})

test('research audit early exit requires statistical and economic evidence and explicit activation',async()=>{
 const evaluation={replayComplete:true,provisional:false,statisticallyAdequate:true,gapWithNumericalError:.01}
 const args={evaluation,valuation:.1,pendingCosts:[1,2]}
 assert.equal(evaluateResearchAuditStop(args).stop,true)
 assert.equal(evaluateResearchAuditStop(args).liveQualification,false)
 assert.equal(evaluateResearchAuditStop({...args,pendingCosts:[1,undefined]}).reason,'unpriced-audit-action')
 assert.equal(evaluateResearchAuditStop({...args,pendingCosts:[]}).stop,false)
 assert.equal(evaluateResearchAuditStop({...args,evaluation:{...evaluation,provisional:true}}).stop,false)
 assert.equal(evaluateResearchAuditStop({...args,valuation:undefined}).stop,false)
 assert.equal(evaluateResearchAuditStop({...args,evaluation:{...evaluation,gapWithNumericalError:.1}}).stop,false)
 const metricBasis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',vmafMaximum:100,qualityContract:'uncalibrated',colorEvidence:'embedded',rangeEvidence:'embedded'}
 const a={encoder:'x265',preset:'medium',quality:20,metricBasis,vmafMean:95,vmafP5:90,outputBytes:40,sampledDurationSeconds:1,encodingDurationMs:100}
 const options={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,candidateKey:candidateEncodingKey,comparable:()=>true}
 let calls=0
 const auditArgs={tuningCandidates:[a],tuningSet:measuredRecommendationSet([a],options),options,
   windows:[{startSeconds:1,durationSeconds:1},{startSeconds:4,durationSeconds:1}],signal:new AbortController().signal,
   measureBlock:async row=>{calls++;return {candidate:row,sample:{}}},poolBlocks:blocks=>blocks[0].candidate,
   onPrefix:()=>({auditStop:evaluateResearchAuditStop(args)})}
 const shadow=await auditProgressiveRecommendationSet(auditArgs)
 assert.equal(shadow.status,'panel-observed')
 assert.equal(calls,2)
 calls=0
 const active=await auditProgressiveRecommendationSet({...auditArgs,allowAdaptiveStop:true})
 assert.equal(active.status,'panel-prefix-observed')
 assert.equal(calls,1)
 assert.equal(active.qualification,'research-prefix-adequate')
 assert.equal(active.statisticalCoverage,false)
 assert.equal(active.recommendations.length,1)
})

test('incremental measured subset refinement uses the same anchored utility and exact finite domain',()=>{
 const points=[{key:'a',mean:.98,p5:.8,savings:.2},{key:'b',mean:.8,p5:.98,savings:.21},
 {key:'c',mean:.79,p5:.79,savings:.9},{key:'d',mean:.92,p5:.91,savings:.3},{key:'e',mean:.88,p5:.89,savings:.5}]
 const state=createMeasuredSubsetRefinement(points)
 const initial=state.snapshot()
 let after=initial
 while(!after.complete)after=state.step()
 assert.ok(after.units<=10)
 assert.equal(after.optimalityCertified,false)
 assert.ok(after.bounds.every(b=>b.lower>=initial.bounds[b.k-1].lower&&b.gap===0))
 const selected=selectAnchoredRecommendationSet(points,{preferredKeysByCardinality:after.keysByCardinality})
 assert.ok(Math.abs(selected.bounds[2].lower-after.bounds[2].lower)<1e-12)
 const receipt={coordinateKeys:points.map(p=>p.key),axes:after.axes,utilityAxes:after.utilityAxes,
   effortReference:after.effortReference,keysByCardinality:after.keysByCardinality}
 assert.equal(compatibleRefinedKeys(points,receipt,selected),receipt.keysByCardinality)
 assert.equal(compatibleRefinedKeys(points.slice(1),receipt,selected),undefined)
 const action={kind:'model-refinement',costSeconds:1,gainPerSecond:.4}
 assert.equal(selectRecommendationAction({probe:{kind:'probe',costSeconds:2,gainPerSecond:.2},modelRefinement:[action]}),action)
 // Exhaustive inclusion-exclusion check of all three cardinalities.
 const anchors=new Set([selected.bounds[0].keys[0]]), maxima=[0,0,0]
 for(let mask=1;mask<2**points.length;mask++){
   const chosen=points.filter((_,i)=>mask&(1<<i))
   if(chosen.length>3||!chosen.some(p=>anchors.has(p.key)))continue
   let u=0
   for(let m=1;m<2**chosen.length;m++){
     const s=chosen.filter((_,i)=>m&(1<<i))
     const v=[Math.min(...s.map(row=>Math.sqrt(row.mean*row.p5))),
       Math.min(...s.map(row=>row.savings))].reduce((p,x)=>p*x,1)
     u+=(s.length%2?1:-1)*v
   }
   for(let k=chosen.length;k<=3;k++)maxima[k-1]=Math.max(maxima[k-1],u)
 }
 assert.ok(after.bounds.every((b,i)=>Math.abs(b.lower-maxima[i])<1e-12))
})

test('measured subset refinement completes beyond 32 coordinates without a powerset sweep',()=>{
 const points=[p('a',.98,.8,.2),p('b',.8,.98,.21),p('c',.79,.79,.9),
  p('d',.92,.91,.3),p('z-beneficial',.88,.89,.5)]
 const expanded=[...points,...Array.from({length:31},(_,i)=>p('extra-'+i,.5,.5,.01+i*.0001))]
 const program = [
  'import {createMeasuredSubsetRefinement} from '+JSON.stringify(new URL('../src/main/services/OptimStreamRecommendationSet.mjs',import.meta.url).href),
  'const points='+JSON.stringify(expanded),
  'const s=createMeasuredSubsetRefinement(points);let r=s.snapshot();while(!r.complete)r=s.step();console.log(JSON.stringify(r))',
 ].join('\n')
 const child=spawnSync(process.execPath,['--input-type=module','-e',program],{encoding:'utf8',timeout:5000})
 assert.equal(child.error,undefined,child.error?.message)
 assert.equal(child.status,0,child.stderr)
 const actual=JSON.parse(child.stdout)
 const reference=createMeasuredSubsetRefinement(points)
 let expected=reference.snapshot()
 while(!expected.complete)expected=reference.step()
 assert.ok(actual.units<=expanded.length*(expanded.length-1)/2)
 assert.ok(actual.bounds.every((b,i)=>Math.abs(b.lower-expected.bounds[i].lower)<1e-12&&b.gap===0))
 assert.ok(actual.keysByCardinality[2].includes('z-beneficial'))
})

test('whole measured action census distinguishes missing prices from exclusions',()=>{
 const keys=['priced','cold','failed','excluded','resolved','omitted']
 const actions=[{key:'priced',status:'pending',costSeconds:2,gainPerSecond:0},
   {key:'cold',status:'pending',costSeconds:1},{key:'failed',status:'unresolved',reason:'failed-refinement'},
   {key:'excluded',status:'excluded'},{key:'resolved',status:'resolved'}]
 const result=summarizeMeasuredActionDomain('fidelity',keys,actions)
 assert.equal(result.pending,4)
 assert.equal(result.priced,1)
 assert.equal(result.minimumCostSeconds,2)
 assert.equal(result.complete,false)
 assert.deepEqual(result.unresolved.map(row=>row.key),['cold','failed','omitted'])
 assert.deepEqual(result.excluded,['excluded'])
 const complete=summarizeMeasuredActionDomain('qualification',['priced','resolved'],[actions[0],actions[4]])
 assert.equal(complete.complete,true)
 assert.equal(complete.pending,1)
 assert.throws(()=>summarizeMeasuredActionDomain('fidelity',['a','a'],[]),/Duplicate/)
 assert.throws(()=>summarizeMeasuredActionDomain('fidelity',['a'],[actions[0]]),/Invalid/)
})

test('whole-domain economic receipt is available before a pending probe dispatch, never for incomplete or stale evidence',()=>{
  const kinds=['probe','fidelity','qualification','concurrent','model-refinement']
  const domains=kinds.map(kind=>({kind,complete:true,pending:1,priced:1,minimumCostSeconds:2}))
  const args={remainingUtility:.125,valuation:.125,domains}
  const result=evaluateJointActionEconomics(args)
  assert.deepEqual(jointEconomicStopReceipt(result,1024),{
    optimisticAdditionalBytes:128,minimumEstimatedProbeCostBytes:256
  })
  assert.equal(jointEconomicStopReceipt(undefined,1024),undefined)
  assert.equal(jointEconomicStopReceipt(evaluateJointActionEconomics({...args,remainingUtility:.5}),1024),undefined)
  assert.equal(jointEconomicStopReceipt(evaluateJointActionEconomics({...args,domains:domains.slice(1)}),1024),undefined)
  assert.equal(jointEconomicStopReceipt(evaluateJointActionEconomics({...args,domains:domains.map(row=>({...row,pending:0,priced:0}))}),1024),undefined)
  assert.equal(jointEconomicStopReceipt(result,Infinity),undefined)
  assert.equal(jointEconomicStopReceipt({...result,minimumCost:result.remainingUtility},1024),undefined)
  assert.equal(jointEconomicStopReceipt({...result,estimatedOnly:false},1024),undefined)
})

test('concurrent action coverage prices all device pairs and capacities without enumerating coordinates',()=>{
  const devices=[{gpuId:'a',pending:100,priced:100,minimumCostSeconds:2},
    {gpuId:'b',pending:200,priced:200,minimumCostSeconds:4},
    {gpuId:'c',pending:300,priced:300,minimumCostSeconds:3}]
  const key=(a,b)=>JSON.stringify([a,b])
  const receipt=(scoreCapacity,elapsedMs)=>({scoreCapacity,elapsedMs,predictedMaxMs:1000})
  const history=new Map([[key('a','b'),[receipt(1,1000),receipt(2,500)]],
    [key('a','c'),[receipt(1,1000),receipt(2,1000)]],
    [key('b','c'),[receipt(1,1000),receipt(2,1000)]]])
  const complete=summarizeConcurrentActionDomain(devices,history,2,true,true)
  assert.equal(complete.complete,true)
  assert.equal(complete.pending,220000)
  assert.equal(complete.priced,220000)
  assert.equal(complete.minimumCostSeconds,2)
  const cold=new Map(history);cold.delete(key('a','b'))
  const partial=summarizeConcurrentActionDomain(devices,cold,2,true,true)
  assert.equal(partial.complete,false)
  assert.equal(partial.priced,180000)
  assert.equal(partial.unresolved.length,2)
  assert.equal(summarizeConcurrentActionDomain([{...devices[0],priced:99},...devices.slice(1)],history,2,true,true).complete,false)
  assert.equal(summarizeConcurrentActionDomain([devices[0]],history,2,true,true).pending,0)
  assert.equal(summarizeConcurrentActionDomain([devices[0]],history,2,true,true).complete,true)
  assert.equal(summarizeConcurrentActionDomain(undefined,history,2,true,true).complete,false)
  assert.equal(summarizeConcurrentActionDomain(undefined,history,2,false,true).complete,true)
  const unavailable=summarizeConcurrentActionDomain(devices,history,2,true,false)
  assert.equal(unavailable.pending,220000)
  assert.equal(unavailable.priced,0)
  assert.equal(summarizeConcurrentActionDomain([],history,2,true,false).complete,true)
  assert.equal(unavailable.complete,false)
  assert.ok(unavailable.unresolved.every(row=>row.reason==='missing-compatible-joint-posterior'))
})

test('historical opportunity cost does not veto comparable selection or cold coverage',()=>{
  const probe={kind:'probe',costSeconds:4,gainPerSecond:.1}
  const cold={kind:'qualify',costSeconds:2}
  const args={probe,cold:[cold],opportunityRate:.2}
  assert.equal(selectRecommendationAction(args),probe)
  assert.equal(selectRecommendationAction({...args,probe:undefined}),undefined)
  assert.equal(selectRecommendationAction({...args,remainingSeconds:1}),undefined)
  const good={kind:'refine',costSeconds:3,gainPerSecond:.3}
  assert.equal(selectRecommendationAction({...args,refinements:[good]}),good)
  const unknown={kind:'probe'}
  assert.equal(selectRecommendationAction({...args,probe:unknown}),unknown)
  assert.equal(selectRecommendationAction({...args,cold:[]}),probe)
 assert.equal(selectRecommendationAction({...args,probe:unknown}),unknown)
 assert.equal(selectRecommendationAction({...args,probe:{...probe,gainPerSecond:0}}),undefined)
 assert.equal(selectRecommendationAction({...args,refinements:[good]}),good)
 assert.equal(selectRecommendationAction({...args,refinements:[good],opportunityRate:good.gainPerSecond}),good)

  const warm={kind:'refine',costSeconds:8.69,gainPerSecond:.0070698}
  assert.equal(selectRecommendationAction({refinements:[warm],opportunityRate:.0115691}),warm)
  assert.equal(selectRecommendationAction({refinements:[warm],opportunityRate:.0115691,remainingSeconds:8.689}),undefined)
})

test('prices oversized but scored refinement targets without admitting them as measured incumbents',()=>{
  const rows=[{key:'a',vmafMean:90,vmafP5:89,sampledDurationSeconds:1,outputBytes:40,encodingDurationMs:100},
    {key:'b',vmafMean:99,vmafP5:98,sampledDurationSeconds:1,outputBytes:100,encodingDurationMs:200}]
  const opts={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,
    candidateKey:r=>r.key,comparable:()=>true,baselineWallMs:100}
  const good={key:'x',qualityBasis:'primary-reference',deltaMean:0,deltaP5:0,logRateRatio:Math.log(.2),
    logEffortRatio:0,baselineWallMs:100,refinedWallMs:200}
  const bad={...good,key:'y',logRateRatio:0}
  assert.deepEqual(measuredRecommendationSet(rows,opts).keys,['a'])
  const result=estimateFidelityAction(rows,rows[1],[good,bad],opts)
  assert.equal(result.scenarios,2)
  assert.equal(result.costSeconds,.2)
  assert.ok(Number.isFinite(result.gain)&&result.gain>=0)
  assert.equal(estimateFidelityAction(rows,{...rows[1],vmafP5:undefined},[good,bad],opts),undefined)
  assert.equal(estimateFidelityAction(rows,rows[1],[good,bad],{...opts,comparable:r=>r.key!=='b'}),undefined)
  assert.equal(estimateFidelityAction([rows[0]],rows[1],[good,bad],opts),undefined)
  assert.equal(estimateFidelityAction(rows,{...rows[1],encodingDurationMs:undefined},[good,bad],{...opts,effortReference:1}),undefined)
})

test('joint search distinguishes exhausted coordinates from exhausted actions and estimated convergence',()=>{
  const kinds=['probe','fidelity','qualification','concurrent','model-refinement']
  const domains=kinds.map(kind=>({kind,complete:true,pending:0,priced:0}))
  const exhausted=evaluateJointActionEconomics({domains})
  assert.equal(exhausted.reason,'declared-action-domain-exhausted')
  assert.deepEqual(evaluateJointActionEconomics({domains:[...domains].reverse()}),exhausted)
  assert.equal(evaluateJointActionEconomics({domains:[...domains.slice(1),domains[1]]}).complete,false)
  assert.equal(evaluateJointActionEconomics({domains:domains.map(row=>row.kind==='fidelity'?{...row,pending:1,priced:1,minimumCostSeconds:1}:row)}).reason,'unknown-remaining-utility')
  assert.equal(evaluateJointActionEconomics({domains:domains.map(row=>row.kind==='fidelity'?{...row,complete:false}:row)}).complete,false)
  const args={economics:exhausted,catalogueExhausted:true,interrupted:false,economicStop:false}
  assert.equal(jointSearchCompletion(args).status,'catalogue-exhausted')
  const blockedReason='missing-measured-positive-video-budget'
  assert.deepEqual(jointSearchCompletion({...args,blockedReason}),{status:'incomplete',reason:blockedReason,
    coordinateStatus:'exhausted',optimalityCertified:false})
  assert.equal(jointSearchCompletion({...args,catalogueExhausted:false}).status,'incomplete')
  assert.equal(jointSearchCompletion({...args,economics:undefined}).status,'incomplete')
  assert.equal(jointSearchCompletion({...args,interrupted:true}).status,'incomplete')
  const pending=evaluateJointActionEconomics({remainingUtility:.2,valuation:.3,domains:domains.map((row,i)=>i===1?
    {...row,pending:1,priced:1,minimumCostSeconds:1}:row)})
  assert.equal(jointSearchCompletion({...args,economics:pending}).status,'incomplete')
  const estimated=jointSearchCompletion({...args,economics:pending,economicStop:true})
  assert.equal(estimated.status,'estimated-convergence')
  assert.equal(estimated.coordinateStatus,'exhausted')
  assert.equal(estimated.optimalityCertified,false)
  assert.equal(jointSearchCompletion({...args,economics:pending,economicStop:true,blockedReason}).status,'incomplete')
  assert.equal(jointSearchCompletion({...args,economics:pending,economicStop:true,interrupted:true}).status,'incomplete')
  const unresolved=evaluateJointActionEconomics({remainingUtility:.2,domains:domains.map((row,i)=>i===1?
    {...row,complete:false,pending:1}:row)})
  assert.equal(jointSearchCompletion({...args,economics:unresolved}).status,'incomplete')
})

test('compares admitted concurrent acquisition against refinement and audit on one utility rate',()=>{
  const single={kind:'probe',costSeconds:2,gainPerSecond:.1}
  const pair={costSeconds:3,gainPerSecond:.3}
  const audit={kind:'qualify',costSeconds:1,gainPerSecond:.2}
  assert.equal(selectRecommendationAction({probe:single,qualification:[audit]}),audit)
  const preferred=preferredProbeAcquisition(single,pair)
  assert.equal(preferred.concurrent,true)
  assert.equal(selectRecommendationAction({probe:preferred,qualification:[audit]}),preferred)
  assert.equal(selectRecommendationAction({probe:preferred,qualification:[audit],remainingSeconds:2}),audit)
  assert.equal(preferredProbeAcquisition(single,{...pair,costSeconds:0}),single)
  assert.equal(preferredProbeAcquisition(single,{...pair,gainPerSecond:NaN}),single)
  assert.equal(preferredProbeAcquisition(undefined,pair),undefined)
})

test('nested fidelity admits temporal expansion without weakening context or overlap checks',async()=>{
  const a={key:'a',sampledDurationSeconds:1},b={key:'b',sampledDurationSeconds:1}
  const base=[{startSeconds:0,durationSeconds:1}]
  const windows=[...base,{startSeconds:3,durationSeconds:1}]
  const progress=createNestedFidelityProgression({candidateKey:r=>r.key,baseWindows:base,baseScope:'base',
    planNext:rows=>rows.length===1?{kind:'temporal-expansion',windows,scope:'expanded'}:undefined})
  const first=progress.read(a,100),other=progress.read(b,100)
  progress.settle(other,{paired:false})
  const plan=await progress.plan(first)
  assert.equal(plan.kind,'temporal-expansion')
  progress.settle(first,{row:{...a,sampledDurationSeconds:2},plan,wallMs:200,paired:true})
  const after=progress.read(a,100)
  assert.equal(after.windows.length,2)
  assert.equal(after.level,1)
  assert.equal(await progress.plan(after),undefined)
  assert.equal(progress.status(after),'excluded')
  assert.equal(progress.status(progress.read(b,100)),'unresolved')
  const bad=createNestedFidelityProgression({candidateKey:r=>r.key,baseWindows:base,baseScope:'base',
    planNext:()=>({kind:'temporal-expansion',windows:[...base,{startSeconds:.5,durationSeconds:1}],scope:'bad'})})
  let rejected=false
  try{await bad.plan(bad.read(a,100))}catch(error){rejected=/Non-nested/.test(error.message)}
  assert.equal(rejected,true)
})

test('only explicitly activated compatible audited-panel adequacy tightens economic headroom',()=>{
  const evaluation={replayComplete:true,provisional:false,statisticallyAdequate:true,
    bounds:{covered:true,anchored:true},gapWithNumericalError:.02}
  assert.deepEqual(calibratedPanelEconomicHeadroom(evaluation,true),{
    remainingUtility:.02,basis:'calibrated-terminal-reserved-panel',liveQualification:false})
  assert.equal(calibratedPanelEconomicHeadroom(evaluation,false),undefined)
  assert.equal(calibratedPanelEconomicHeadroom({...evaluation,provisional:true},true),undefined)
  assert.equal(calibratedPanelEconomicHeadroom({...evaluation,replayComplete:false},true),undefined)
  assert.equal(calibratedPanelEconomicHeadroom({...evaluation,bounds:{covered:false,anchored:true}},true),undefined)
  assert.equal(calibratedPanelEconomicHeadroom({...evaluation,bounds:{covered:true,anchored:false}},true),undefined)
  assert.equal(calibratedPanelEconomicHeadroom({...evaluation,statisticallyAdequate:false},true),undefined)
  assert.equal(calibratedPanelEconomicHeadroom({...evaluation,gapWithNumericalError:NaN},true),undefined)
  assert.equal(calibratedPanelEconomicHeadroom({...evaluation,gapWithNumericalError:1.1},true),undefined)
})

test('weighted tuning projection drives quality, savings and effort while raw audit receipts stay physical',()=>{
 const base={key:'a',vmafMean:90,vmafP5:80,outputBytes:60,sampledDurationSeconds:1,encodingDurationMs:2000,
   pooledStructuralVmaf:{frames:20,vmafMean:88,vmafP5:78}}
 const evidence={target:'declared-finite-panel',estimatedPopulationSeconds:4,statisticalCoverage:false,
   vmafMean:97,vmafP5:94,structural:{vmafMean:96,vmafP5:93},videoBytesPerSecond:40,encodeSecondsPerSampleSecond:1}
 const weighted={...base,stratifiedPanelEvidence:evidence}
 const opts={sourceBytes:100,durationSeconds:1,retainedBytesPerSecond:10,maximumVideoRate:90,candidateKey:r=>r.key,
   comparable:()=>true,qualityBasis:'symmetric-filtered'}
 assert.deepEqual(recommendationQuality(weighted,'symmetric-filtered'),{mean:96,p5:93})
 assert.equal(recommendationVideoRate(weighted),40)
 assert.equal(recommendationEncodeEffort(weighted),1)
 assert.deepEqual(measuredRecommendationPoints([weighted],opts),[{key:'a',mean:.96,p5:.93,savings:.5,effort:1}])
 assert.deepEqual(measuredRecommendationPoints([base],opts),[{key:'a',mean:.88,p5:.78,savings:1-.7,effort:2}])
 assert.deepEqual(measuredRecommendationPoints([{...weighted,stratifiedPanelEvidence:null}],opts),[])
 assert.deepEqual(measuredRecommendationPoints([{...weighted,stratifiedPanelEvidence:{...evidence,videoBytesPerSecond:95}}],opts),[])
 assert.equal(weighted.outputBytes,60)
 assert.equal(weighted.encodingDurationMs,2000)
 const pair=measuredAuditPair(weighted,base,{candidateKey:r=>r.key,comparable:()=>true,sameMetricContract:()=>true,
   qualityBasis:'symmetric-filtered',baselineScope:'weighted',refinedScope:'audit',baselineWallMs:100,refinedWallMs:200})
 assert.equal(pair.deltaMean,-8)
 assert.equal(pair.logRateRatio,Math.log(1.5))
 assert.equal(pair.logEffortRatio,Math.log(2))
 const estimates=estimateFidelityAction([weighted],weighted,[pair,{...pair,key:'other',deltaMean:1,deltaP5:1}],{...opts,baselineWallMs:100})
 assert.equal(estimates.scenarios,2)
 assert.equal(weighted.stratifiedPanelEvidence,evidence)
})

test('audit order is drawn once and replays only the exact reserved panel',()=>{
  const windows=[{startSeconds:1,durationSeconds:1},{startSeconds:4,durationSeconds:1},{startSeconds:7,durationSeconds:1}]
  const plan={independent:true,windows,positions:[.15,.45,.75],overlaps:[]}
  const ordered=orderIndependentAuditPlan(plan,()=>0)
  assert.deepEqual(ordered.windows,[windows[1],windows[2],windows[0]])
  assert.deepEqual(ordered.positions,[.45,.75,.15])
  assert.deepEqual(plan.windows,windows)
  assert.deepEqual(orderIndependentAuditPlan(plan,()=>{throw Error('no new random draw')},ordered.windows),ordered)
  assert.throws(()=>orderIndependentAuditPlan(plan,()=>0,[windows[0],windows[0],windows[2]]),/reserved panel/)
  assert.throws(()=>orderIndependentAuditPlan(plan,()=>0,[windows[0]]),/reserved panel/)
  assert.throws(()=>orderIndependentAuditPlan(plan,size=>size),/random draw/)
  assert.equal(orderIndependentAuditPlan(undefined,()=>0),undefined)
  const unavailable={...plan,independent:false}
  assert.equal(orderIndependentAuditPlan(unavailable,()=>0),unavailable)
})

test('calibrated feasibility can qualify a supported subset without approving uncertain nominees',()=>{
 const scope='a'.repeat(64),sourceSha256='b'.repeat(64)
 const catalogueKeys=['anchor','uncertain','equal']
 const envelope={scope,axes:['mean','p5','savings'],widths:[0,0,.02],panelWidths:[0,0,.02],
   auditWidths:[0,0,.02],qualityResolution:[0,0],utilityResolution:.05}
 const decision={scope,sourceSha256,catalogueKeys,selectedKeys:catalogueKeys.slice(0,2),
   coordinates:[[.99,.99,.8],[.8,.8,.01],[.7,.7,-.02]].map((center,i)=>({
     key:catalogueKeys[i],center,measured:true,independentlyObserved:true,auditPrefix:true})),numericalError:.0001}
 const evaluation=evaluateJointDecisionEnvelope(envelope,decision,[])
 assert.equal(evaluation.statisticallyAdequate,true)
 assert.deepEqual(evaluation.feasibleSelectedKeys,['anchor'])
 assert.equal(evaluation.feasibility.feasible,1)
 assert.equal(evaluation.feasibility.uncertain,1)
 assert.equal(evaluation.feasibility.infeasible,1)
 assert.equal(evaluation.feasibility.selected[1].status,'uncertain')
 const calibration={status:'available',target:'complete-encoded-file',fingerprint:scope,envelope}
 const opts={auditComplete:true,outputPlanIndependent:true}
 const approval=evaluateFullFileApproval(calibration,evaluation,decision.selectedKeys,opts)
 assert.equal(approval.status,'validated')
 assert.deepEqual(approval.keys,['anchor'])
 const headroom=calibratedFullFileEconomicHeadroom(calibration,evaluation,{axes:envelope.axes})
 assert.deepEqual(headroom.selectedKeys,['anchor'])
 assert.equal(calibratedFullFileEconomicHeadroom(calibration,{...evaluation,feasibleSelectedKeys:[]},
   {axes:envelope.axes}),undefined)
 const uncertain=evaluateJointDecisionEnvelope(envelope,{...decision,selectedKeys:['uncertain']},[])
 assert.equal(uncertain.statisticallyAdequate,false)
 assert.equal(evaluateFullFileApproval(calibration,uncertain,['uncertain'],opts).status,'insufficient-validation')
 const unqualified=evaluateJointDecisionEnvelope(envelope,{...decision,coordinates:decision.coordinates.map((row,i)=>
   i===1?{...row,independentlyObserved:false}:row)},[])
 assert.equal(unqualified.replayComplete,false)
 const missingBounds={...evaluation,bounds:{...evaluation.bounds,cardinalityBounds:undefined}}
 assert.equal(evaluateFullFileApproval(calibration,missingBounds,decision.selectedKeys,opts).status,'insufficient-validation')
})

test('full-file approval requires simultaneous audited feasibility and independent output geometry',()=>{
 const h='a'.repeat(64),c={status:'available',target:'complete-encoded-file',fingerprint:h,
   envelope:{scope:h,alpha:.05,utilityResolution:.02}}
 const e={replayComplete:true,provisional:false,statisticallyAdequate:true,bounds:{covered:true,anchored:true},
   selectedKeys:['a'],gapWithNumericalError:.01}
 const opts={auditComplete:true,outputPlanIndependent:true}
 assert.equal(evaluateFullFileApproval(c,e,['a'],opts).status,'validated')
 assert.equal(evaluateFullFileApproval({...c,target:'terminal-reserved-panel'},e,['a'],opts).status,'insufficient-validation')
 assert.equal(evaluateFullFileApproval(c,{...e,provisional:true},['a'],opts).status,'insufficient-validation')
 assert.equal(evaluateFullFileApproval(c,{...e,bounds:{covered:false,anchored:true}},['a'],opts).status,'insufficient-validation')
 assert.equal(evaluateFullFileApproval(c,{...e,gapWithNumericalError:.03},['a'],opts).status,'insufficient-validation')
 assert.equal(evaluateFullFileApproval(c,e,['b'],opts).status,'insufficient-validation')
 assert.equal(evaluateFullFileApproval(c,e,['a'],{...opts,outputPlanIndependent:false}).status,'insufficient-validation')
 assert.equal(evaluateFullFileApproval(c,e,['a'],{...opts,auditComplete:false}).status,'insufficient-validation')
 const receipt={version:1,sourceKey:h,candidateKey:'a',qualification:'calibrated-full-file-recommendation',
   calibrationFingerprint:h,samplePositions:[.1],auditPlan:{positions:[.5],windows:[{startSeconds:4,durationSeconds:1}],independent:true,overlaps:[]}}
 assert.deepEqual(selectionApprovalBinding(receipt),selectionApprovalBinding({...receipt}))
 assert.ok(JSON.stringify(selectionApprovalBinding(receipt))!==JSON.stringify(selectionApprovalBinding({...receipt,calibrationFingerprint:'b'.repeat(64)})))
 assert.ok(JSON.stringify(selectionApprovalBinding(receipt))!==JSON.stringify(selectionApprovalBinding({...receipt,qualification:'independently-measured-relative-recommendation'})))
})

test('shadow compares supported probe and audit rates but never stops on an omitted domain',()=>{
 const axes=recommendationUtilityAxes()
 const terminal=(key,expectedTerminalUtility,estimatedAttemptCostSeconds)=>({key,status:'priced',axes,expectedTerminalUtility,estimatedAttemptCostSeconds})
 const action=(key,kind,costSeconds,end)=>({key,kind,costSeconds,scenarios:[{weight:1,terminal:end}]})
 const audit=action('audit','audit',1,[terminal('next',.45,2)])
 const probe=action('probe','probe',5,[terminal('next',.65,2)])
 const args={terminal:[terminal('now',.1,1)],measurements:[probe,audit],axes,opportunityRate:.02,remainingSeconds:30}
 const result=shadowQualificationChoice(args)
 assert.equal(result.decision,'audit')
 assert.equal(result.preferredKey,'audit')
 assert.equal(result.priced[1].continuationCostSeconds,2)
 assert.equal(result.changesSearch,false)
 assert.equal(result.optimalityCertified,false)
 const missing=shadowQualificationChoice({...args,opportunityRate:undefined})
 assert.equal(missing.decision,'insufficient-evidence')
 assert.equal(missing.unpriced.length,2)
 const zero=action('audit','audit',1,[terminal('now',.1,1)])
 const incomplete=shadowQualificationChoice({...args,measurements:[{key:'probe',kind:'probe'},zero]})
 assert.equal(incomplete.decision,'insufficient-evidence')
 assert.equal(incomplete.status,'incomplete')
 assert.deepEqual(incomplete.unpriced,[{key:'probe',kind:'measurement'}])
})

test('qualification observation binding survives diagnostic compaction but detects structural or timing changes',()=>{
 const row={sampleResponseFingerprint:'a',outputBytes:100,sampledDurationSeconds:1,encodingDurationMs:20,
   vmafMean:97,vmafP5:94,cambiMean:1,pooledStructuralVmaf:{frames:20,vmafMean:96,vmafP5:93},
   grainDiagnostics:[{sampleIndex:0,source:{status:'measured',sourceRemoved:{frames:20},extra:'scratch'},structural:{frames:20,vmafMean:96,vmafP5:93}}]}
 const compact={...row,grainDiagnostics:[{...row.grainDiagnostics[0],source:{status:'measured',sourceRemoved:{frames:20}}}]}
 assert.deepEqual(qualifiedObservationBinding(row),qualifiedObservationBinding(compact))
 const scope=candidate=>approvedAuditScope('panel',JSON.stringify(qualifiedObservationBinding(candidate)))
 assert.equal(scope(row),scope(compact))
 assert.notEqual(scope(row),scope({...compact,encodingDurationMs:21}))
 assert.notEqual(scope(row),approvedAuditScope('another-panel',JSON.stringify(qualifiedObservationBinding(row))))
 assert.equal(approvedAuditScope('panel',undefined),'panel')
 assert.ok(JSON.stringify(qualifiedObservationBinding(row))!==JSON.stringify(qualifiedObservationBinding({...compact,encodingDurationMs:21})))
 assert.ok(JSON.stringify(qualifiedObservationBinding(row))!==JSON.stringify(qualifiedObservationBinding({...compact,pooledStructuralVmaf:{...row.pooledStructuralVmaf,vmafP5:92}})))
})

test('full-file reference capture retains oversized results and rejects missing aligned evidence',async()=>{
 const h='a'.repeat(64),catalogue=[{encoder:'x265',preset:'medium',quality:20},{encoder:'x265',preset:'medium',quality:21}]
 const row=point=>({...point,actualOutputBytes:point.quality===20?200:80,actualEncodeWallMs:100,frameCount:10,outputFrameCount:10,
   vmafMean:98,vmafP5:95,cambiMean:1,pooledStructuralVmaf:{frames:10,vmafMean:97,vmafP5:94},
   streamsVerified:true,commandFingerprint:h,metricBasis:{model:'vmaf_v1.0.16_3d0h'}})
 const args={catalogue,sourceFrames:10,scope:h,sourceKey:h,sourceIdentityKind:'filesystem-v1',contentSha256:h,measure:async point=>row(point)}
 const result=await captureFullFileReference(args)
 assert.equal(result.status,'catalogue-full-files-observed')
 assert.deepEqual(result.rows.map(x=>x.actualOutputBytes),[200,80])
 assert.equal(result.fullFileEvidence.coordinateCount,2)
 assert.equal(result.fullFileEvidence.coverage,'all-aligned-frames')
 assert.equal(result.fullFileEvidence.sourceIdentityKind,'filesystem-v1')
 assert.equal(result.fullFileEvidence.contentSha256,h)
 assert.equal(result.fullFileEvidence.statisticalCoverage,false)
 await assert.rejects(()=>captureFullFileReference({...args,contentSha256:undefined}),/Invalid full-file reference domain/)
 await assert.rejects(()=>captureFullFileReference({...args,contentSha256:'bad'}),/Invalid full-file reference domain/)
 const other=await captureFullFileReference({...args,contentSha256:'b'.repeat(64)})
 assert.notEqual(other.fullFileEvidence.referenceFingerprint,result.fullFileEvidence.referenceFingerprint)

 assert.equal(result.publicationQualified,false)
 for(const change of [{frameCount:9},{outputFrameCount:9},{streamsVerified:false},{pooledStructuralVmaf:undefined},{actualEncodeWallMs:0}]){
   let failed=false
   try{await captureFullFileReference({...args,measure:async point=>({...row(point),...change})})}
   catch(error){failed=/Incomplete full-file reference/.test(error.message)}
   assert.equal(failed,true)
 }
})


test('local full-file capture replays exact reference truth without admitting it as independent calibration',async()=>{
 const h='a'.repeat(64),other='b'.repeat(64),metricBasis={model:'native'}
 const catalogue=[{encoder:'x265',preset:'medium',quality:20}]
 const reference=await captureFullFileReference({catalogue,sourceFrames:10,scope:h,sourceKey:h,sourceIdentityKind:'filesystem-v1',contentSha256:h,
   measure:async point=>({...point,actualOutputBytes:200,actualEncodeWallMs:100,frameCount:10,outputFrameCount:10,
     vmafMean:98,vmafP5:95,cambiMean:1,pooledStructuralVmaf:{frames:10,vmafMean:97,vmafP5:94},
     streamsVerified:true,commandFingerprint:h,metricBasis})})
 const tuningWindows=[{startSeconds:0,durationSeconds:1}],auditWindows=[{startSeconds:4,durationSeconds:1}]
 const sizing={sourceBytes:100,durationSeconds:10,retainedBytesPerSecond:1,maximumVideoRate:9}
 const report={...sizing,reference,tuningWindows,auditWindows,sourceIdentity:{kind:'filesystem-v1',key:h},
   evidenceKind:'full-file-dual-reference-capture-v1',publicationQualified:false,statisticalCoverage:false,
   fullFilePolicyScope:h,fullFileQualificationScope:h,measurementFingerprint:h,capabilityFingerprint:h}
 const args={scope:h,sourceKey:h,contentSha256:h,catalogue,tuningWindows,auditWindows,options:{...sizing,comparable:()=>true},
   sameMetricContract:(a,b)=>a.model===b.model,metricBasis,commandFingerprint:()=>h,measurementFingerprint:h,capabilityFingerprint:h}
 const observer=createFullFileReferenceObserver(report,args)
 const outcome=observer.finish({auditCompleted:false,interrupted:true})
 assert.equal(outcome.target,'complete-encoded-file')
 assert.equal(outcome.statisticalCoverage,false)
 assert.equal(outcome.liveQualification,false)
 for(const change of [{sourceKey:other},{measurementFingerprint:other},{capabilityFingerprint:other},
   {auditWindows:tuningWindows},{commandFingerprint:()=>other},{contentSha256:undefined},{contentSha256:other}])
   assert.throws(()=>createFullFileReferenceObserver(report,{...args,...change}),/Incompatible|incompatible/)
 assert.throws(()=>createFullFileReferenceObserver({...report,reference:{...reference,rows:[{...reference.rows[0],actualOutputBytes:150}]}},args),
   /Incompatible whole-file reference/)
 for(const override of [{statisticalCoverage:true},{publicationQualified:true},{evidenceKind:'full-file-local-reference-capture-v2'},{reference:{...reference,fullFileEvidence:{...reference.fullFileEvidence,catalogueComplete:false}}}])
   assert.throws(()=>createFullFileReferenceObserver({...report,...override},args),/Incompatible whole-file reference/)
 // The collector cannot promote dual provenance without independent title evidence.
 const trajectory={...outcome,titles:[{fullFileEvidence:reference.fullFileEvidence}]}
 assert.deepEqual(await collectFullFileCalibrationTrajectory({...report,jointReferenceTrajectory:trajectory},{}),
   {status:'research-only',reason:'independent-content-identity-unavailable'})
})

test('incomplete qualification returns the measured set provisionally and excludes rejected coordinates',()=>{
  const row=(quality,vmafMean,vmafP5,outputBytes)=>({encoder:'x265',preset:'medium',quality,vmafMean,vmafP5,outputBytes,
    sampledDurationSeconds:1,encodingDurationMs:100})
  const rows=[row(20,99,98,80),row(30,90,89,20)]
  const options={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,
    candidateKey:candidateEncodingKey,comparable:()=>true}
  const tuningSet=measuredRecommendationSet(rows,options)
  const provisional=provisionalRecommendationSet(rows,tuningSet,undefined,options)
  assert.deepEqual(provisional.set,tuningSet)
  assert.deepEqual(provisional.recommendations.map(candidateEncodingKey),tuningSet.keys)
  const afterRejection=provisionalRecommendationSet(rows,tuningSet,{status:'panel-incomplete',reason:'search-deadline',
    observations:[{candidate:rows[0],status:'rejected'}]},options)
  assert.deepEqual(afterRejection.recommendations,[rows[1]])
  assert.equal(afterRejection.reason,'search-deadline')
  const afterOversize=provisionalRecommendationSet(rows,tuningSet,{status:'panel-incomplete',reason:'search-deadline',
    replacementEvents:[{excluded:[candidateEncodingKey(rows[0])]}]},options)
  assert.deepEqual(afterOversize.recommendations,[rows[1]])
  assert.equal(provisionalRecommendationSet(rows,tuningSet,{status:'panel-incomplete',
    replacementEvents:[{excluded:rows.map(candidateEncodingKey)}]},options),undefined)
  assert.equal(provisionalRecommendationSet(rows,tuningSet,{status:'panel-observed',recommendations:[]},options),undefined)
  assert.equal(provisionalRecommendationSet(rows,tuningSet,{status:'panel-prefix-observed'},options),undefined)
  assert.equal(provisionalRecommendationSet(rows,tuningSet,{status:'panel-incomplete',observations:rows.map(candidate=>({candidate,status:'rejected'}))},options),undefined)
})

test('cardinality-aware recommendation projections match the selected whole-file utility',()=>{
  const row={encoder:'x265',preset:'medium',quality:24,vmafMean:99,vmafP5:98,outputBytes:80,
    sampledDurationSeconds:1,encodingDurationMs:100}
  const options={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,
    candidateKey:candidateEncodingKey,comparable:()=>true}
  const result=summarizeRecommendationProjection(row,options)
  assert.equal(result.estimatedOutputBytes,900)
  assert.equal(result.estimatedSavingsBytes,100)
  assert.equal(result.estimatedSavingsPercent,10)
  assert.equal(result.estimatedEncodingSeconds,undefined)
  assert.equal(result.estimatedEncodingSecondsUnavailableReason,'compatible-completed-output-timing-unavailable')
  assert.equal(result.sampleEncodingWallSecondsPerMediaSecond,.1)
  assert.deepEqual(result.recommendationQuality,{mean:99,p5:98,basis:'primary-reference'})
  assert.equal(summarizeRecommendationProjection({...row,encodingDurationMs:undefined},options).sampleEncodingWallSecondsPerMediaSecond,undefined)
  // Continuous savings less than half a byte would round to the source size.
  const rounded={...row,outputBytes:8999,sampledDurationSeconds:100}
  assert.equal(measuredRecommendationPoints([rounded],options).length,0)
  assert.throws(()=>summarizeRecommendationProjection(rounded,options),/feasible comparable projection/)
})

test('whole-file ETA uses only matching completed attempts, never a short-window rate or censored encode',()=>{
 const row={encoder:'x265',preset:'medium',quality:24,vmafMean:99,vmafP5:98,outputBytes:80,
  sampledDurationSeconds:3,encodingDurationMs:2250,sampleResponseFingerprint:'matched-audit'}
 const options={sourceBytes:100000,durationSeconds:1000,retainedBytesPerSecond:10,maximumVideoRate:90,
  candidateKey:candidateEncodingKey,comparable:()=>true}
 const exact={sourceKey:'source',candidateKey:candidateEncodingKey(row),lane:'device',commandFingerprint:'command',
  sourceBytes:100000,durationSeconds:1000,actualOutputBytes:41000}
 const verified={...exact,identity:'verified',actualEncodeWallMs:100000,auditResponseFingerprint:'matched-audit',
  auditVideoRate:80/3,retainedRate:10,auditEffort:.75}
 const rejected={...exact,identity:'quality-only',outcome:'rejected',stage:'primary',completeness:'matched-quality-only',
  stageTimesMs:{encoding:120000,'quality-verification':900000}}
 const estimate=summarizeRecommendationProjection(row,{...options,completedOutputTiming:{...exact,
  verified:[verified,verified,{...verified,identity:'other-source',sourceKey:'other'},
   {...verified,identity:'other-command',commandFingerprint:'other'},
   {...verified,identity:'other-lane',lane:'other'},{...verified,identity:'other-candidate',candidateKey:'other'},
   {...verified,identity:'other-duration',durationSeconds:1001},{...verified,identity:'other-source-bytes',sourceBytes:100001},
   {...verified,identity:'invalid',actualEncodeWallMs:0}],
  rejected:[rejected,{...rejected,identity:'censored',stage:'size',completeness:'censored-container-bytes'},
   {...rejected,identity:'incomplete',completeness:'encoding-incomplete'}]}})
 assert.equal(estimate.estimatedEncodingSeconds,110)
 assert.equal(estimate.estimatedEncodingSecondsUnavailableReason,undefined)
 assert.equal(estimate.sampleEncodingWallSecondsPerMediaSecond,.75)
 assert.deepEqual(estimate.matchedProjectionEvidence,{kind:'exact-source-candidate-audit-completed-output',
  observations:[{projectedBytes:36667,actualBytes:41000,sampleEffortExtrapolationSeconds:750,actualEncodeSeconds:100}],statisticalCoverage:false})
 assert.deepEqual(estimate.encodingTimeEvidence,{kind:'compatible-completed-output-encode-wall-time',
  attempts:2,verifiedAttempts:1,minimumSeconds:100,maximumSeconds:120,statisticalCoverage:false})
 const conflict=summarizeRecommendationProjection(row,{...options,completedOutputTiming:{...exact,
  verified:[verified,{...verified,actualEncodeWallMs:160000}]}})
 assert.equal(conflict.estimatedEncodingSeconds,undefined)
 assert.equal(conflict.estimatedEncodingSecondsUnavailableReason,'compatible-completed-output-timing-unavailable')
})


test('weighted quality survives timing-context invalidation without reusing encode effort',()=>{
  const row={outputBytes:100,sampledDurationSeconds:1,encodingDurationMs:100,
    stratifiedPanelEvidence:{target:'declared-finite-panel',statisticalCoverage:false,estimatedPopulationSeconds:3,
      videoBytesPerSecond:80,encodeSecondsPerSampleSecond:.2,vmafMean:98,vmafP5:96}}
  assert.equal(recommendationEncodeEffort(row),.2)
  const incompatible={...row,encodingDurationMs:undefined}
  assert.equal(recommendationVideoRate(incompatible),80)
  assert.deepEqual(recommendationQuality(incompatible),{mean:98,p5:96})
  assert.ok(Number.isNaN(recommendationEncodeEffort(incompatible)))
})


test('frozen sampling plans bind disjoint windows, complete strata and exact probabilities',()=>{
  const pool=[1,3,5].map(startSeconds=>({startSeconds,durationSeconds:1}))
  const plan={version:1,windows:[pool[1]],auditPlan:{independent:true,positions:[.7],windows:[{startSeconds:7,durationSeconds:1}],overlaps:[]},
    sourceContent:{version:1,contract:'panel',values:[.1,.2,.3,0,0,0]},
    contentSampling:{probabilitySampling:true,featureVersion:1,inferenceTarget:'declared-finite-panel',
      candidateWindows:pool,strata:[{medoid:0,selected:1,members:[0,1,2],inclusionProbability:1/3}]}}
  const contract={version:1,durationSeconds:12,count:1,poolCount:3,auditCount:1,reservedOutputWindows:[{startSeconds:9,durationSeconds:1}]}
  assert.deepEqual(validateFrozenSamplingPlan(plan,contract),plan)
  const sparsePositions=structuredClone(plan);delete sparsePositions.auditPlan.positions[0]
  assert.throws(()=>validateFrozenSamplingPlan(sparsePositions,contract),/Invalid frozen/)
  const sparseDescriptor=structuredClone(plan);delete sparseDescriptor.sourceContent.values[3]
  assert.throws(()=>validateFrozenSamplingPlan(sparseDescriptor,contract),/Invalid frozen/)
  const nonArrayPositions=structuredClone(plan);nonArrayPositions.auditPlan.positions='x'
  assert.throws(()=>validateFrozenSamplingPlan(nonArrayPositions,contract),/Invalid frozen/)
  const changed=structuredClone(plan);changed.contentSampling.strata[0].inclusionProbability=.5
  assert.throws(()=>validateFrozenSamplingPlan(changed,contract),/Invalid frozen/)
  assert.throws(()=>validateFrozenSamplingPlan({...plan,windows:[pool[0]]},contract),/Invalid frozen/)
  assert.throws(()=>validateFrozenSamplingPlan(plan,{...contract,reservedOutputWindows:[pool[2]]}),/Invalid frozen/)
  const original=structuredClone(plan),currentContract={...contract,version:2}
  const ids={sourceKey:'source',measurementFingerprint:'metric',measurementVersion:38,durationMs:12000,
    samplePositions:[.25],sampleDurationSeconds:1,outputWindows:contract.reservedOutputWindows}
  const legacyKey=optimStreamMeasurementKey(['frozen-stratified-content-panel-v1',ids.sourceKey,ids.measurementFingerprint,
    ids.measurementVersion,ids.durationMs,ids.samplePositions,ids.sampleDurationSeconds,ids.outputWindows])
  const identity=resolveFrozenSamplingPlanIdentity(ids)
  assert.equal(identity.version,2);assert.equal(identity.legacyKey,legacyKey);assert.notEqual(identity.key,legacyKey)
  assert.deepEqual(resolveFrozenSamplingPlanIdentity(ids,legacyKey),{key:legacyKey,version:1})
  assert.deepEqual(resolveFrozenSamplingPlanIdentity(ids,identity.key),{key:identity.key,version:2})
  assert.throws(()=>resolveFrozenSamplingPlanIdentity({...ids,durationMs:12001},identity.key),/Stale selection/)
  const historical=freezeSamplingRevealOrder(plan,currentContract,()=>0,'historical-plan-upgrade')
  const fresh=freezeSamplingRevealOrder(plan,currentContract,size=>size-1,'before-initial-scoring')
  assert.deepEqual(plan,original)
  assert.equal(historical.contentSampling.revealOrderOrigin,'historical-plan-upgrade')
  assert.equal(fresh.contentSampling.revealOrderOrigin,'before-initial-scoring')
  assert.deepEqual(historical.contentSampling.strata[0].revealOrder,[1,2,0])
  assert.deepEqual(fresh.contentSampling.strata[0].revealOrder,[1,0,2])
  assert.deepEqual(historical.windows,plan.windows);assert.deepEqual(historical.auditPlan,plan.auditPlan)
  assert.deepEqual(historical.sourceContent,plan.sourceContent)
  const initialScope=optimStreamMeasurementKey(['native','stratified-tuning-v1',pool,plan.contentSampling.strata])
  assert.equal(weightedTuningMeasurementScope('native',plan.contentSampling),initialScope)
  assert.equal(weightedTuningMeasurementScope('native',historical.contentSampling),initialScope)
  assert.equal(weightedTuningMeasurementScope('native',fresh.contentSampling),initialScope)
  const changedInitial={...fresh.contentSampling,strata:[{...fresh.contentSampling.strata[0],selected:0,revealOrder:[0,1,2]}]}
  assert.notEqual(weightedTuningMeasurementScope('native',changedInitial),initialScope)
  assert.deepEqual(validateFrozenSamplingPlan(JSON.parse(JSON.stringify(historical)),currentContract),historical)
  assert.throws(()=>validateFrozenSamplingPlan(historical,contract),/Invalid frozen/)
  assert.throws(()=>validateFrozenSamplingPlan(plan,currentContract),/Invalid frozen/)
  for(const order of [[0,1,2],[1,2,2],[1,2,3],[1,2],Array(3)]){
    const invalid=structuredClone(historical);invalid.contentSampling.strata[0].revealOrder=order
    assert.throws(()=>validateFrozenSamplingPlan(invalid,currentContract),/Invalid frozen/)
  }
  const mislabeled=structuredClone(historical);mislabeled.contentSampling.revealOrderOrigin='unverified'
  assert.throws(()=>validateFrozenSamplingPlan(mislabeled,currentContract),/Invalid frozen/)
  assert.throws(()=>freezeSamplingRevealOrder(plan,currentContract,size=>size,'before-initial-scoring'),/random draw/)
  const singleton={...plan,windows:[pool[0]],contentSampling:{...plan.contentSampling,candidateWindows:[pool[0]],
    strata:[{medoid:0,selected:0,members:[0],inclusionProbability:1}]}}
  assert.deepEqual(freezeSamplingRevealOrder(singleton,{...currentContract,poolCount:1},()=>assert.fail('singleton requires no draw'),
    'before-initial-scoring').contentSampling.strata[0].revealOrder,[0])
})


test('joint calibrated convergence requires current whole-file statistical evidence and priced economic adequacy',()=>{
 const h='a'.repeat(64),envelope={scope:h,axes:['mean','p5','savings'],alpha:.05,utilityResolution:.02,qualityResolution:[.01,.01]}
 const c={status:'available',target:'complete-encoded-file',fingerprint:h,envelope}
 const e={envelope,replayComplete:true,provisional:false,statisticallyAdequate:true,bounds:{covered:true,anchored:true},
   selectedKeys:['a'],gapWithNumericalError:.01}
 const projection={axes:envelope.axes},statisticalEvidence=calibratedFullFileEconomicHeadroom(c,e,projection)
 assert.equal(statisticalEvidence.remainingUtility,.01)
 assert.equal(calibratedFullFileEconomicHeadroom(c,{...e,provisional:true},projection),undefined)
 assert.equal(calibratedFullFileEconomicHeadroom(c,{...e,envelope:{...envelope}},projection),undefined)
 assert.equal(calibratedFullFileEconomicHeadroom({...c,target:'terminal-reserved-panel'},e,projection),undefined)
 assert.equal(calibratedFullFileEconomicHeadroom(c,e,{axes:['mean','p5','savings','encode-effort']}),undefined)
 const effortEnvelope={...envelope,axes:[...envelope.axes,'encode-effort']}
 const effortCalibration={...c,envelope:effortEnvelope}
 const effortEvaluation={...e,envelope:effortEnvelope,effortReference:2}
 assert.equal(calibratedFullFileEconomicHeadroom(effortCalibration,effortEvaluation,{axes:effortEnvelope.axes,effortReference:3}),undefined)
 assert.equal(calibratedFullFileEconomicHeadroom(effortCalibration,effortEvaluation,{axes:effortEnvelope.axes}),undefined)
 assert.equal(calibratedFullFileEconomicHeadroom(effortCalibration,effortEvaluation,{axes:effortEnvelope.axes,effortReference:2}).remainingUtility,.01)
 const economics={complete:true,adequate:true,reason:'estimated-global-economic-bound',remainingUtility:.01,
   minimumCost:.02,estimatedOnly:true,utilityBasis:'calibrated-full-file',statisticalEvidence}
 const status=changes=>jointSearchCompletion({economics,catalogueExhausted:false,interrupted:false,economicStop:true,...changes}).status
 assert.equal(status({}),'calibrated-convergence')
 assert.equal(status({interrupted:true}),'incomplete')
 assert.equal(status({economicStop:false}),'incomplete')
 assert.equal(status({economics:{...economics,statisticalEvidence:undefined}}),'estimated-convergence')
 assert.equal(status({economics:{...economics,remainingUtility:.015}}),'estimated-convergence')
 assert.equal(selectRecommendationAction({probe:{kind:'probe',costSeconds:10,gainPerSecond:1},remainingSeconds:1}),undefined)
})


test('stage-pipelined acquisition counts same-device and mixed CPU/GPU pairs without counting CPU-only pairs',()=>{
  const devices=[{gpuId:'g',pending:3,priced:3,minimumCostSeconds:2},{gpuId:null,pending:2,priced:2,minimumCostSeconds:4}]
  const history=new Map([['["g","g"]',[{elapsedMs:3000,predictedMaxMs:2000,scoreCapacity:1}]],
    ['["g",null]',[{elapsedMs:6000,predictedMaxMs:4000,scoreCapacity:1}]]])
  const complete=summarizeConcurrentActionDomain(devices,history,1,true,true,true)
  assert.equal(complete.pending,9)
  assert.equal(complete.priced,9)
  assert.equal(complete.minimumCostSeconds,3)
  assert.equal(complete.complete,true)
  assert.equal(summarizeConcurrentActionDomain(devices,new Map(),1,true,true,true).complete,false)
  assert.equal(summarizeConcurrentActionDomain([{...devices[1]}],new Map(),1,true,true,true).pending,0)
})


test('registered calibration turns independently validated physical margins into a qualified search input',async()=>{
  const {prepareRegisteredSearchCalibration}=await import('./optimstream-adaptive-calibration.mjs')
  const key=i=>i.toString(16).padStart(64,'0'),policyScope=key(900),axes=['mean','p5','savings','encode-effort']
  const priorEvidence={contract:'training-prior-corpus-v1',sourceKeys:[],fingerprint:key(901)},seedPolicy='cache'
  const scope=boundFullFileQualificationScope(policyScope,priorEvidence,seedPolicy)
  const widths={qualityMean:1,qualityP5:1,savingsRelative:.01,encodeEffortSecondsPerSourceSecond:.1,encodeTimeRelative:.1}
  const title=i=>({sourceIdentity:{kind:'filesystem-v1',key:key(i)},fullFilePolicyScope:policyScope,fullFileQualificationScope:scope,
    referencePriorEvidence:priorEvidence,referenceSeedPolicy:seedPolicy,referenceInitialEvidenceFingerprint:key(i),
    jointReferenceTrajectory:{evidenceKind:'live-joint-reference-trajectory',target:'complete-encoded-file',liveQualification:false,statisticalCoverage:false,
      scope,sourceSha256:key(i),titles:[{sourceSha256:key(i),scope,axes,complete:true,epochs:1,missingEpochs:0,auditEpochs:1,
        counts:{panel:1,forecast:1,audit:1,utility:1},panelDifferences:[[.01,.01,.01,.01]],residuals:[[.02,.02,.02,.02]],
        auditPrefixResiduals:[[.01,.01,.01,.01]],utilityDifferences:[[.01,.01,.01]],
        physicalPanelResolution:{contract:'matched-physical-panel-resolution-v1',epochs:1,sourceBytes:1000,sourceDurationSeconds:10,widths},
        fullFileEvidence:{target:'complete-encoded-file',coverage:'all-aligned-frames',rateBasis:'actual-container-bytes',
          effortBasis:'actual-full-encode-wall-time',catalogueComplete:true,coordinateCount:3,sourceIdentityKind:'filesystem-v1',
          contentSha256:key(i+200),referenceFingerprint:key(i+400)}}]}})
  const training=[title(1),title(2)],calibration=Array.from({length:19},(_,i)=>title(i+3)),validation=[title(22)]
  const independentTitleGroups=Object.fromEntries(Array.from({length:23},(_,i)=>[key(i+1),`title-${i+1}`]))
  const input={training,calibration,validation,axes,alpha:.05,numericalError:.001,independentTitleGroups,independenceEvidenceIdentity:key(902)}
  const receipt=assembleFullFileCalibration(input)
  assert.equal(receipt.qualificationStatus,'available')
  const plan={policyScope,scope,axes,alpha:.05,numericalError:.001,priorEvidence,seedPolicy,independentTitleGroups,independenceEvidenceIdentity:key(902),
    ...Object.fromEntries(['training','calibration','validation'].map(role=>[role,input[role].map(row=>row.sourceIdentity.key)]))}
  const registration={plan,planId:1,state:'installed'}
  const actual=prepareRegisteredSearchCalibration(receipt,registration,key(23))
  assert.equal(actual.status,'available')
  assert.equal(actual.empiricalResolution.status,'qualified-physical-resolution')
  assert.equal(actual.empiricalResolution.widths.qualityMean,1)
  assert.equal(prepareRegisteredSearchCalibration(receipt,registration,key(24)).status,'unavailable')
  assert.equal(prepareRegisteredSearchCalibration(receipt,{...registration,state:'collecting'},key(23)).status,'unavailable')
  const bad=title(22);bad.jointReferenceTrajectory.titles[0].physicalPanelResolution.widths={...widths,qualityMean:2}
  const badReceipt=assembleFullFileCalibration({...input,validation:[bad]})
  assert.equal(prepareRegisteredSearchCalibration(badReceipt,registration,key(23)).reason,'physical-margin-validation-failed')
})

test('whole-file assembly preserves explicit title splits and rejects panel-only trajectories',async()=>{
  const scope='a'.repeat(64),axes=['mean','p5','savings']
  const title=i=>{
    const key=i.toString(16).padStart(64,'0')
    return {sourceIdentity:{kind:'filesystem-v1',key},fullFileQualificationScope:scope,
      referencePriorEvidence:{contract:'training-prior-corpus-v1',sourceKeys:[],fingerprint:'c'.repeat(64)},
      referenceSeedPolicy:'cold',referenceInitialEvidenceFingerprint:key,jointReferenceTrajectory:{
      evidenceKind:'live-joint-reference-trajectory',target:'complete-encoded-file',liveQualification:false,statisticalCoverage:false,
      scope,sourceSha256:key,titles:[{sourceSha256:key,scope,axes,complete:true,epochs:3,missingEpochs:0,auditEpochs:1,
        counts:{panel:1,forecast:1,audit:1,utility:1},panelDifferences:[[.01,.01,.01]],residuals:[[.02,.02,.02]],
        auditPrefixResiduals:[[.01,.01,.01]],utilityDifferences:[[.01,.01,.01]],fullFileEvidence:{
          target:'complete-encoded-file',coverage:'all-aligned-frames',rateBasis:'actual-container-bytes',
          effortBasis:'actual-full-encode-wall-time',catalogueComplete:true,coordinateCount:3,
          contentSha256:(i+100).toString(16).padStart(64,'0'),referenceFingerprint:'b'.repeat(64)}}]}}
  }
  const input={training:[title(1),title(2)],calibration:Array.from({length:4},(_,i)=>title(i+3)),
    validation:[title(8)],axes,alpha:.25,numericalError:.001}
  const receipt=assembleFullFileCalibration(input)
  assert.equal(receipt.qualificationStatus,'available')
  const unseenKey='e'.repeat(64)
  assert.equal(resolveFullFileCalibration(receipt,{scope,sourceKey:unseenKey,contentSha256:input.training[0].jointReferenceTrajectory.titles[0].fullFileEvidence.contentSha256}).reason,'source-content-used-for-calibration')
  assert.equal(resolveFullFileCalibration(receipt,{scope,sourceKey:unseenKey}).reason,'independent-content-identity-unavailable')
  assert.equal(resolveFullFileCalibration(receipt,{scope,sourceKey:unseenKey,contentSha256:'d'.repeat(64)}).status,'available')
  assert.equal(receipt.calibration.scope,scope)
  assert.equal(receipt.seedPolicy,'cold')
  assert.deepEqual(receipt.priorEvidence.sourceKeys,[])
  assert.equal(receipt.validation[0].sourceSha256,title(8).sourceIdentity.key)
  assert.throws(()=>assembleFullFileCalibration({...input,validation:[title(1)]}),/overlapping/)
  const panel=title(8);panel.jointReferenceTrajectory.target='terminal-reserved-panel'
  assert.throws(()=>assembleFullFileCalibration({...input,validation:[panel]}),/whole-file trajectory/)
  const miss=title(8);miss.jointReferenceTrajectory.titles[0].residuals=[[.5,.5,.5]]
  assert.equal(assembleFullFileCalibration({...input,validation:[miss]}).qualificationStatus,'insufficient-calibration')
  // Verify selected consumption against the real isolated SQLite registry;
  // numerical trajectory fixtures above test the contract, not empirical coverage.
  const directory=await mkdtemp(path.join(os.tmpdir(),'os-calibration-admission-'))
  const old=[process.env.OPTIMSTREAM_DATA_DIR,process.env.TOTALITY_OPTIMSTREAM_DATA_DIR]
  process.env.OPTIMSTREAM_DATA_DIR=process.env.TOTALITY_OPTIMSTREAM_DATA_DIR=directory
  try{
    await withPolicy(async store=>{
      const source=path.join(directory,'source.bin'),copy=path.join(directory,'copy.bin')
      await writeFile(source,'exact content');await copyFile(source,copy)
      const digest=(await hashOptimStreamSourceIdentity(source)).sha256
      const originalIdentity=await resolveOptimStreamSourceIdentity(source),copyIdentity=await resolveOptimStreamSourceIdentity(copy)
      assert.notEqual(originalIdentity.key,copyIdentity.key)
      const selection={sourceKey:copyIdentity.key,qualificationScope:scope,qualification:'audited-staging-recommendation'}
      const metricBasis={model:'test-contract',domain:'sdr',qualityContract:'uncalibrated'}
      const binding=calibratedOutputQualityBinding(selection,metricBasis)
      let hashes=0
      const hashCopy=async()=>{hashes++;return (await hashOptimStreamSourceIdentity(copy)).sha256}
      assert.equal(await resolveSelectedOutputQuality(selection,copyIdentity.key,store,metricBasis,hashCopy),undefined)
      assert.equal(hashes,0)
      const prior=await store.trainingPriorFingerprint([])
      const groups={training:[title(1),title(2)],calibration:[title(3),title(4),title(5),title(6)],validation:Array.from({length:11},(_,i)=>title(i+8))}
      for(const report of Object.values(groups).flat()){
        report.referencePriorEvidence.fingerprint=prior
        Object.assign(report.jointReferenceTrajectory.titles[0],{outputQualityBinding:binding,outputQualityOverstatement:[1,1,1,1]})
      }
      const original=groups.training[0]
      original.sourceIdentity=originalIdentity
      original.jointReferenceTrajectory.sourceSha256=original.jointReferenceTrajectory.titles[0].sourceSha256=originalIdentity.key
      original.jointReferenceTrajectory.titles[0].fullFileEvidence.contentSha256=digest
      const active=assembleFullFileCalibration({...groups,axes,alpha:.25,numericalError:.001,outputQualityPolicy:{contract:'calibrated-output-quality-v1',binding,floors:[90,85,90,85]}})
      assert.equal(active.qualificationStatus,'available')
      await store.activateFullFileCalibration(scope,active.calibrationFingerprint,active)
      const certified={...selection,qualification:'calibrated-full-file-recommendation',calibrationFingerprint:active.calibrationFingerprint}
      for(const request of [selection,certified]){
        await assert.rejects(()=>resolveSelectedOutputQuality(request,copyIdentity.key,store,metricBasis),/evidence is incompatible/)
        await assert.rejects(()=>resolveSelectedOutputQuality(request,copyIdentity.key,store,metricBasis,hashCopy),/evidence is incompatible/)
      }
      assert.equal(hashes,2)
      const novel=path.join(directory,'novel.bin')
      await writeFile(novel,'different content')
      const hashNovel=async()=> (await hashOptimStreamSourceIdentity(novel)).sha256
      const novelIdentity=await resolveOptimStreamSourceIdentity(novel)
      for(const request of [selection,certified])
        assert.deepEqual((await resolveSelectedOutputQuality({...request,sourceKey:novelIdentity.key},novelIdentity.key,store,metricBasis,hashNovel)).widths,[1,1,1,1])
      const priorKey='f'.repeat(64),priorFingerprint=await store.trainingPriorFingerprint([priorKey])
      for(const report of Object.values(groups).flat()){
        report.referencePriorEvidence={contract:'training-prior-corpus-v1',sourceKeys:[priorKey],fingerprint:priorFingerprint}
        report.referenceSeedPolicy='cache'
      }
      const withPrior=assembleFullFileCalibration({...groups,axes,alpha:.25,numericalError:.001})
      assert.equal(resolveFullFileCalibration(withPrior,{scope,sourceKey:unseenKey,contentSha256:await hashNovel()}).reason,'prior-content-independence-unavailable')
    },false,null,false,true)
  }finally{
    for(const [i,name] of ['OPTIMSTREAM_DATA_DIR','TOTALITY_OPTIMSTREAM_DATA_DIR'].entries()){
      if(old[i]===undefined)delete process.env[name];else process.env[name]=old[i]
    }
    await rm(directory,{recursive:true,force:true})
  }
})


test('matched audit batches respect prices, exclusive CPU and operational budget',()=>{
  const a={candidate:{gpuId:'a'}},b={candidate:{gpuId:'b'}},cpu={candidate:{}},same={candidate:{gpuId:'a'}}
  const options={price:()=>2,history:new Map(),remainingSeconds:5}
  assert.deepEqual(chooseProgressiveAuditBatch([a,b],options),[a,b])
  assert.deepEqual(chooseProgressiveAuditBatch([a,b],{...options,remainingSeconds:3}),[a])
  assert.deepEqual(chooseProgressiveAuditBatch([a,cpu],{...options,pipelinedPairs:true}),[a])
  assert.deepEqual(chooseProgressiveAuditBatch([a,same],{...options,pipelinedPairs:true}),[a,same])
  const slow=new Map([['["a","b"]',[{elapsedMs:5000,predictedMaxMs:2000}]]])
  assert.deepEqual(chooseProgressiveAuditBatch([a,b],{...options,history:slow}),[a])
  assert.deepEqual(chooseProgressiveAuditBatch([a,b],{...options,price:()=>undefined}),[a])
})
test('configured calibration with a different scope remains explicitly unavailable',()=>{
  const receipt={evidenceKind:'full-file-joint-calibration-v1',target:'complete-encoded-file',calibration:{scope:'a'.repeat(64)}}
  assert.equal(resolveFullFileCalibration(receipt,{scope:'b'.repeat(64),sourceKey:'c'.repeat(64)}).reason,'incompatible-full-file-calibration-scope')
})


test('joint empirical refinement uses one frozen utility and distinct outcome products',()=>{
  const rows=Array.from({length:4},(_,i)=>({key:String(i),vmafMean:99-i*5,vmafP5:98-i*5,
    sampledDurationSeconds:1,outputBytes:80-i*15,encodingDurationMs:100}))
  const options={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,
    candidateKey:r=>r.key,comparable:()=>true,baselineWallMs:100}
  const a={key:'a',qualityBasis:'primary-reference',deltaMean:0,deltaP5:0,logRateRatio:0,baselineWallMs:100,refinedWallMs:200}
  const b={...a,key:'b',deltaMean:-60,deltaP5:-60,logRateRatio:Math.log(2)}
  const actions=rows.slice(0,2).map(target=>({target,pairs:[a,b],baselineWallMs:100}))
  const joint=estimateJointFidelityAction(rows,actions,{...options,batchCostSeconds:.25})
  assert.equal(joint.scenarios,4)
  assert.equal(joint.costSeconds,.25)
  assert.ok(joint.gain>0)
  assert.equal(joint.statisticalCoverage,false)
  assert.equal(estimateJointFidelityAction(rows,[actions[0],actions[0]],options),undefined)
  assert.equal(estimateJointFidelityAction(rows,actions,{...options,canContinue:()=>false}),undefined)
  assert.equal(estimateJointFidelityAction(rows,actions.map(action=>({...action,pairs:[a,{...a,key:'b'}]})),options).gain,0)
})
test('concurrent refinement nomination honours cold budgets and unpriced lanes',()=>{
  const a={row:{key:'a',gpuId:'g'},costSeconds:2,gainPerSecond:.5}
  const b={row:{key:'b',gpuId:'g'},costSeconds:2,gainPerSecond:.4}
  const cpu={row:{key:'c'},costSeconds:2,gainPerSecond:.3}
  const options={candidateKey:r=>r.key,history:new Map(),pipelinedPairs:true,scoreCapacity:1,remainingSeconds:5}
  assert.deepEqual(nominateConcurrentRefinement([a,b,cpu],options).actions,[a,b])
  assert.equal(nominateConcurrentRefinement([a,b],{...options,remainingSeconds:3}),undefined)
  assert.equal(nominateConcurrentRefinement([a,cpu],options),undefined)
  assert.equal(nominateConcurrentRefinement([a,b],{...options,pipelinedPairs:false}),undefined)
  const out=combineConcurrentActionDomains([{complete:true,pending:2,priced:2,minimumCostSeconds:3},{complete:false,pending:1,priced:0}])
  assert.equal(out.complete,false)
  assert.equal(out.pending,3)
  assert.equal(out.priced,2)
})


test('anchored receipt feasibility is the selector projection, not a legacy profile gate',()=>{
  const options={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,
    candidateKey:r=>r.key,comparable:r=>!r.qualityRejectedReason,qualityBasis:'symmetric-filtered'}
  const row={key:'a',outputBytes:80,sampledDurationSeconds:1,encodingDurationMs:100,
    vmafMean:80,vmafP5:75,pooledStructuralVmaf:{frames:2,vmafMean:98,vmafP5:95}}
  assert.equal(isFeasibleAnchoredRecommendation(row,options),true)
  assert.equal(isFeasibleAnchoredRecommendation({...row,outputBytes:90},options),false)
  assert.equal(isFeasibleAnchoredRecommendation({...row,qualityRejectedReason:'failed'},options),false)
  assert.equal(isFeasibleAnchoredRecommendation({...row,pooledStructuralVmaf:undefined},options),false)
  assert.equal(isFeasibleAnchoredRecommendation({...row,outputBytes:8999,sampledDurationSeconds:100},options),false)
  assert.equal(isFeasibleAnchoredRecommendation(row,{...options,retainedBytesPerSecond:undefined}),false)
})


test('full-file reference replay requires identical frozen corpus and initial cache evidence',()=>{
  const a='a'.repeat(64),b='b'.repeat(64)
  assert.deepEqual(canonicalPriorSourceKeys([b,a]),[a,b])
  assert.throws(()=>canonicalPriorSourceKeys([a,a]),/duplicate/)
  const referencePriorEvidence={contract:'training-prior-corpus-v1',sourceKeys:[a,b],fingerprint:a}
  const context={referencePriorEvidence,referenceSeedPolicy:'cache',referenceInitialEvidenceFingerprint:b}
  assertReferenceTrainingContext(context,structuredClone(context))
  assert.throws(()=>assertReferenceTrainingContext(context,{...context,referenceSeedPolicy:'cold'}),/changed/)
  assert.throws(()=>assertReferenceTrainingContext(context,{...context,referenceInitialEvidenceFingerprint:a}),/changed/)
  assert.throws(()=>assertReferenceTrainingContext(context,{...context,referencePriorEvidence:{...referencePriorEvidence,fingerprint:b}}),/changed/)
})


test('calibrated cardinality minimizes supported slots against the full three-slot bound',()=>{
 const h='a'.repeat(64),calibration={status:'available',target:'complete-encoded-file',fingerprint:h,
   envelope:{scope:h,alpha:.05,utilityResolution:.031}}
 const bounds={covered:true,anchored:true,cardinalityBounds:[
   {k:1,keys:['a'],lower:.61,upper:.62},
   {k:2,keys:['a','b'],lower:.68,upper:.70},
   {k:3,keys:['a','b','c'],lower:.69,upper:.70}]}
 const evaluation={replayComplete:true,provisional:false,statisticallyAdequate:true,bounds,
   selectedKeys:['a','b','c'],gapWithNumericalError:.025,numericalError:.005}
 const decision=resolveCalibratedCardinality(evaluation,.031)
 assert.deepEqual(decision.keys,['a','b'])
 assert.equal(decision.cardinality,2)
 assert.ok(Math.abs(decision.lossUpper-.025)<1e-12)
 assert.deepEqual(resolveCalibratedCardinality(evaluation,.016).keys,['a','b','c'])
 assert.equal(resolveCalibratedCardinality(evaluation,.014),undefined)
 assert.equal(resolveCalibratedCardinality({...evaluation,numericalError:undefined},.031),undefined)
 assert.equal(resolveCalibratedCardinality({...evaluation,provisional:true},.031),undefined)
 assert.equal(resolveCalibratedCardinality({...evaluation,bounds:{...bounds,anchored:false}},.031),undefined)
 const approval=evaluateFullFileApproval(calibration,evaluation,evaluation.selectedKeys,{auditComplete:true,outputPlanIndependent:true})
 assert.equal(approval.status,'validated')
 assert.deepEqual(approval.keys,['a','b'])
 const panel={set:{keys:['a','b','c'],bounds:bounds.cardinalityBounds,qualityAnchorKeys:['a'],
   fastestObservedSampleKey:'b',fastestEvidence:'comparable-measured-sample-effort',spaceSaverKey:'c'},
   recommendations:['a','b','c'].map(key=>({key}))}
 const reduced=applyCalibratedCardinality(panel,approval,row=>row.key)
 assert.deepEqual(reduced.set.keys,['a','b'])
 assert.deepEqual(reduced.recommendations,[panel.recommendations[0],panel.recommendations[1]])
 assert.equal(reduced.set.bounds,panel.set.bounds)
 assert.equal(reduced.set.fastestObservedSampleKey,'b')
 assert.equal(reduced.set.fastestEvidence,'comparable-measured-sample-effort')
 assert.equal(reduced.set.spaceSaverKey,undefined)
 assert.equal(panel.set.spaceSaverKey,'c')
 assert.deepEqual(reduced.preReductionKeys,panel.set.keys)
 assert.deepEqual(panel.set.keys,['a','b','c'])
 assert.throws(()=>applyCalibratedCardinality({...panel,recommendations:panel.recommendations.slice(0,1)},approval,row=>row.key),/unaudited/)
 assert.equal(applyCalibratedCardinality(panel,{status:'insufficient-validation'},row=>row.key),panel)
 // A valid independently calibrated subset can retain a non-anchor high row.
 const alternateBounds={...bounds,cardinalityBounds:[
   {k:1,keys:['b'],lower:.68,upper:.69},
   {k:2,keys:['b','a'],lower:.69,upper:.70},
   bounds.cardinalityBounds[2]]}
 const alternate=evaluateFullFileApproval(calibration,{...evaluation,bounds:alternateBounds},evaluation.selectedKeys,
   {auditComplete:true,outputPlanIndependent:true})
 assert.equal(alternate.status,'validated')
 assert.deepEqual(alternate.keys,['b'])
 const alternateReduced=applyCalibratedCardinality(panel,alternate,row=>row.key)
 assert.deepEqual(alternateReduced.set.keys,['b'])
 assert.deepEqual(alternateReduced.set.qualityAnchorKeys,['a'])
 assert.equal(alternateReduced.set.fastestObservedSampleKey,'b')
 assert.equal(alternateReduced.set.spaceSaverKey,undefined)
 assert.deepEqual(alternateReduced.recommendations,[panel.recommendations[1]])
})


test('mixed refinement and qualification use exact baselines and distinct coordinates',()=>{
 const rows=[{key:'a'},{key:'b'},{key:'c'}],refined={...rows[0],fidelity:2},audit={...rows[1],audit:1}
 assert.deepEqual(buildMixedMeasuredActionPanel(rows,[refined],[audit],r=>r.key),[refined,audit,rows[2]])
 assert.deepEqual(buildMixedMeasuredActionPanel(rows,[refined],[{...rows[0],audit:1}],r=>r.key),[{key:'a',audit:1},rows[1],rows[2]])
 assert.throws(()=>buildMixedMeasuredActionPanel(rows,[{key:'unknown'}],[],r=>r.key),/Invalid/)
 const a={row:{key:'a',gpuId:'g'},kind:'refine',costSeconds:2,gainPerSecond:.5}
 const b={row:{key:'b',gpuId:'g'},kind:'refine',costSeconds:2,gainPerSecond:.4}
 const c={row:{key:'c',gpuId:'g'},kind:'qualify',costSeconds:2,gainPerSecond:.3}
 const opts={candidateKey:r=>r.key,history:new Map(),pipelinedPairs:true,scoreCapacity:1,remainingSeconds:5,mixedKinds:true}
 assert.deepEqual(nominateConcurrentRefinement([a,b,c],opts).actions,[a,c])
 assert.equal(nominateConcurrentRefinement([a,b],opts),undefined)
 assert.equal(nominateConcurrentRefinement([a,{...c,row:a.row}],opts),undefined)
 const left=[{key:'a',gpuId:'g',costSeconds:2},{key:'b',gpuId:'g',costSeconds:2}]
 const right=[{key:'a',gpuId:'g',costSeconds:2},{key:'c',gpuId:'g',costSeconds:3}]
 const unpriced=summarizeMixedConcurrentDomain(left,right,new Map(),1,true,true)
 assert.equal(unpriced.pending,3)
 assert.equal(unpriced.priced,0)
 assert.equal(unpriced.complete,false)
 const history=new Map([['["g","g"]',[{elapsedMs:3000,predictedMaxMs:2000,scoreCapacity:1}]]])
 const priced=summarizeMixedConcurrentDomain(left,right,history,1,true,true)
 assert.equal(priced.pending,3)
 assert.equal(priced.priced,3)
 assert.equal(priced.complete,true)
 assert.equal(priced.minimumCostSeconds,3)
 assert.equal(summarizeMixedConcurrentDomain(left,right,history,1,true,false).pending,0)
 assert.equal(summarizeMixedConcurrentDomain(left,[{...right[1],costSeconds:undefined}],history,1,true,true).complete,false)
})


test('mixed probe and measured action use weighted joint outcomes without pre-observation access to the probe',()=>{
 const rows=[{key:'a',vmafMean:90,vmafP5:85,sampledDurationSeconds:1,outputBytes:40,encodingDurationMs:100},
   {key:'b',vmafMean:80,vmafP5:75,sampledDurationSeconds:1,outputBytes:20,encodingDurationMs:100}]
 const options={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,
   candidateKey:r=>r.key,comparable:()=>true,expectedAxes:recommendationUtilityAxes()}
 const probe={key:'new',costSeconds:1,channels:[{mean:.99,sd:0},{mean:.98,sd:0},{mean:Math.log(.2),sd:0}]}
 const value=estimateJointFidelityAction(rows,[],{...options,newProbe:probe})
 assert.ok(value.gain>0)
 assert.equal(value.scenarios,1)
 assert.equal(value.costSeconds,1)
 const p={key:'x',qualityBasis:'primary-reference',deltaMean:0,deltaP5:0,logRateRatio:0,baselineWallMs:100,refinedWallMs:100}
 const actions=[{target:rows[0],pairs:[p,{...p,key:'y',deltaMean:-20,deltaP5:-20}],baselineWallMs:100}]
 const joint=estimateJointFidelityAction(rows,actions,{...options,newProbe:probe,batchCostSeconds:1})
 assert.equal(joint.scenarios,2)
 assert.equal(joint.costSeconds,1)
 assert.ok(joint.gain>0)
 assert.equal(joint.statisticalCoverage,false)
 assert.equal(estimateJointFidelityAction(rows,actions,{...options,newProbe:{...probe,key:'a'}}),undefined)
 assert.equal(estimateJointFidelityAction(rows,actions,{...options,newProbe:probe,canContinue:()=>false}),undefined)
 const history=new Map([['["g","g"]',[{elapsedMs:1500,predictedMaxMs:1000,scoreCapacity:1}]]])
 const probes=[{gpuId:'g',pending:10,priced:10,minimumCostSeconds:1}]
 const measured=[{key:'a',gpuId:'g',costSeconds:2},{key:'b',gpuId:'g',costSeconds:3}]
 const domain=summarizeProbeMeasuredConcurrentDomain(probes,measured,history,1,true,true,true)
 const unpriced=summarizeProbeMeasuredConcurrentDomain(probes,measured,history,1,true,false,true)
 assert.equal(unpriced.pending,domain.pending)
 assert.equal(unpriced.priced,0)
 assert.equal(unpriced.complete,false)
 assert.equal(domain.pending,20)
 assert.equal(domain.priced,20)
 assert.equal(domain.minimumCostSeconds,3)
 assert.equal(domain.complete,true)
 assert.equal(summarizeProbeMeasuredConcurrentDomain(probes,measured,new Map(),1,true,true,true).complete,false)
 assert.equal(summarizeProbeMeasuredConcurrentDomain(probes,measured,history,1,true,true,false).pending,0)
})


test('full-file reference checkpoints resume completed coordinates without exposing hidden truth to tuning',async()=>{
 const h='a'.repeat(64),metricBasis={model:'native'},catalogue=[20,21,22].map(quality=>({encoder:'x265',preset:'medium',quality}))
 const row=point=>({...point,actualOutputBytes:200,actualEncodeWallMs:100,frameCount:10,outputFrameCount:10,
   vmafMean:98,vmafP5:95,cambiMean:1,pooledStructuralVmaf:{frames:10,vmafMean:97,vmafP5:94},
   streamsVerified:true,commandFingerprint:h,metricBasis})
 const cache=new Map(),calls=[]
 const args={catalogue,sourceFrames:10,scope:h,sourceKey:h,sourceIdentityKind:'filesystem-v1',contentSha256:h,metricBasis,commandFingerprint:()=>h,
   sameMetricContract:(a,b)=>a.model===b.model,readCoordinate:async key=>cache.get(key),
   recordCoordinate:async(key,value)=>{cache.set(key,value);return value}}
 let failed=false
 try{await captureFullFileReference({...args,measure:async point=>{
   calls.push(point.quality);if(point.quality===21)throw Error('interrupted');return row(point)
 }})}catch(e){failed=e.message==='interrupted'}
 assert.equal(failed,true)
 assert.equal(cache.size,1)
 const resumed=await captureFullFileReference({...args,measure:async point=>{calls.push(point.quality);return row(point)}})
 assert.deepEqual(calls,[20,21,21,22])
 assert.equal(resumed.reusedCoordinates,1)
 assert.deepEqual(resumed.rows,catalogue.map(row))
 const clean=await captureFullFileReference({catalogue,sourceFrames:10,scope:h,sourceKey:h,sourceIdentityKind:'filesystem-v1',contentSha256:h,measure:async point=>row(point)})
 assert.equal(resumed.fullFileEvidence.referenceFingerprint,clean.fullFileEvidence.referenceFingerprint)
 assert.equal(cache.size,3)
 let rejected=false
 try{await captureFullFileReference({...args,readCoordinate:async()=>({...row(catalogue[0]),commandFingerprint:'b'.repeat(64)}),measure:async()=>{throw Error('unexpected encode')}})}
 catch(e){rejected=/Incomplete full-file reference/.test(e.message)}
 assert.equal(rejected,true)
})


test('policy-bound calibration installs only validated evidence with the frozen prior corpus',async()=>{
 const priorEvidence={contract:'training-prior-corpus-v1',sourceKeys:[],fingerprint:'c'.repeat(64)}
 const policyScope=fullFileCalibrationPolicyScope({jointDecisionScope:'a'.repeat(64),muxEvidence:'observed',encoderPolicy:'automatic',qualityProfile:'transparent'})
 const scope=boundFullFileQualificationScope(policyScope,priorEvidence,'cold'),axes=['mean','p5','savings']
 assert.ok(scope!==boundFullFileQualificationScope(policyScope,priorEvidence,'cache'))
 const title=i=>{
   const key=i.toString(16).padStart(64,'0')
   return {sourceIdentity:{kind:'filesystem-v1',key},fullFilePolicyScope:policyScope,fullFileQualificationScope:scope,
     referencePriorEvidence:priorEvidence,referenceSeedPolicy:'cold',referenceInitialEvidenceFingerprint:key,
     jointReferenceTrajectory:{evidenceKind:'live-joint-reference-trajectory',target:'complete-encoded-file',liveQualification:false,statisticalCoverage:false,
       scope,sourceSha256:key,titles:[{sourceSha256:key,scope,axes,complete:true,epochs:3,missingEpochs:0,auditEpochs:1,
         counts:{panel:1,forecast:1,audit:1,utility:1},panelDifferences:[[.01,.01,.01]],residuals:[[.02,.02,.02]],
         auditPrefixResiduals:[[.01,.01,.01]],utilityDifferences:[[.01,.01,.01]],fullFileEvidence:{
           target:'complete-encoded-file',coverage:'all-aligned-frames',rateBasis:'actual-container-bytes',
           effortBasis:'actual-full-encode-wall-time',catalogueComplete:true,coordinateCount:3,
           contentSha256:(i+100).toString(16).padStart(64,'0'),referenceFingerprint:'b'.repeat(64)}}]}}
 }
 const manifest={training:[title(1),title(2)],calibration:[title(3),title(4),title(5),title(6)],validation:[title(7)],axes,alpha:.25,numericalError:.001}
 const receipt=assembleFullFileCalibration(manifest),writes=[]
 assert.equal(receipt.policyScope,policyScope)
 const store={trainingPriorFingerprint:async()=>priorEvidence.fingerprint,activateFullFileCalibration:async(...args)=>writes.push(args)}
 assert.equal((await installFullFileCalibration(receipt,store)).status,'installed')
 assert.equal(writes.length,1)
 assert.equal(writes[0][0],policyScope)
 for(const [bad,invalidStore] of [[{...receipt,calibrationFingerprint:'d'.repeat(64)},store],[receipt,{...store,trainingPriorFingerprint:async()=> 'd'.repeat(64)}]]){
   let rejected=false
   try{await installFullFileCalibration(bad,invalidStore)}catch{rejected=true}
   assert.equal(rejected,true)
 }
 assert.equal(writes.length,1)
 assert.throws(()=>assembleFullFileCalibration({...manifest,validation:[{...title(7),fullFilePolicyScope:'d'.repeat(64)}]}),/policy scope/)
 const reports=new Map()
 let registration
 const automaticWrites=[]
 const automaticStore={...store,
   registerFullFileCalibrationPlan:async(_,plan)=>{registration={plan,expectedActiveFingerprint:null,planId:1,state:'collecting'};return 1},
   rejectFullFileCalibrationPlan:async()=>{},
   readFullFileCalibrationPlan:async()=>registration,
   recordFullFileCalibrationTrajectory:async(_,key,report)=>{
     if(!reports.has(key))reports.set(key,report)
     return [...reports.values()]
   },
   activateFullFileCalibration:async(...args)=>automaticWrites.push(args)}
 const plan={policyScope,priorEvidence,seedPolicy:'cold',axes,alpha:.25,numericalError:.001,
   ...Object.fromEntries(['training','calibration','validation'].map(group=>[group,manifest[group].map(r=>r.sourceIdentity.key)]))}
 assert.equal((await registerFullFileCalibrationPlan(plan,automaticStore)).status,'registered')
 assert.equal((await collectFullFileCalibrationTrajectory(title(8),automaticStore)).status,'not-assigned')
 const unverifiable=title(1);delete unverifiable.jointReferenceTrajectory.titles[0].fullFileEvidence.contentSha256
 assert.deepEqual(await collectFullFileCalibrationTrajectory(unverifiable,automaticStore),
   {status:'research-only',reason:'independent-content-identity-unavailable'})
 assert.equal(reports.size,0)
 const incomplete=title(1);incomplete.jointReferenceTrajectory.titles[0].complete=false
 assert.equal((await collectFullFileCalibrationTrajectory(incomplete,automaticStore)).status,'incomplete-trajectory')
 for(let i=1;i<=6;i++)assert.equal((await collectFullFileCalibrationTrajectory(title(i),automaticStore)).status,'collecting')
 assert.equal(automaticWrites.length,0)
 assert.equal((await collectFullFileCalibrationTrajectory(title(7),automaticStore)).status,'installed')
 assert.equal(automaticWrites[0][1],receipt.calibrationFingerprint)
 assert.equal(automaticWrites[0][3],null)
 assert.equal(automaticWrites[0][4],1)
 reports.clear();automaticWrites.length=0
 const miss=title(7);miss.jointReferenceTrajectory.titles[0].residuals=[[.5,.5,.5]]
 for(let i=1;i<=6;i++)await collectFullFileCalibrationTrajectory(title(i),automaticStore)
 assert.equal((await collectFullFileCalibrationTrajectory(miss,automaticStore)).status,'insufficient-calibration')
 assert.equal((await collectFullFileCalibrationTrajectory(title(7),automaticStore)).status,'insufficient-calibration')
 assert.equal(automaticWrites.length,0)
})

test('ordinary audited staging needs no calibration and grants no publication or statistical authority',()=>{
 const input={scope:'a'.repeat(64),selectedKeys:['a','b'],auditComplete:true,outputPlanIndependent:true,eligible:true}
 const result=evaluateAuditedStagingApproval(input)
 assert.equal(result.status,'validated')
 assert.equal(result.qualification,'audited-staging-recommendation')
 assert.equal(result.publicationQualified,false)
 assert.equal(result.liveQualification,false)
 assert.equal(result.statisticalCoverage,false)
 assert.equal(result.calibrationFingerprint,undefined)
 for(const invalid of [{auditComplete:false},{outputPlanIndependent:false},{eligible:false},{selectedKeys:[]},{selectedKeys:['a','a']},{selectedKeys:['a','b','c','d']},{scope:'invalid'}])
   assert.equal(evaluateAuditedStagingApproval({...input,...invalid}).status,'insufficient-validation')
})

test('verified output feedback learns empirical residuals without treating current source or replay as independent evidence',()=>{
 const row={identity:'one',sourceKey:'other',lane:'gpu',sourceBytes:1000,actualOutputBytes:900,durationSeconds:10,
   retainedRate:10,auditVideoRate:70,auditMean:98,auditP5:96,outputMean:97,outputP5:94,auditEffort:1,actualEncodeWallMs:15000}
 const prior=completedOutputDiscrepancies([row,row,{...row,identity:'current',sourceKey:'current'},{...row,identity:'invalid',actualOutputBytes:1000}],'current').get('gpu')
 assert.equal(prior.samples,1)
 assert.equal(prior.mean,.01)
 assert.equal(prior.p5,.02)
 assert.equal(prior.logRate,Math.log(80/70))
 assert.equal(prior.logEncodeEffort,Math.log1p(1.5)-Math.log1p(1))
 const widened=widenWithPairedDiscrepancy({mean:.01,p5:.02,logRate:.1,logCambi:0},undefined,undefined,prior)
 assert.equal(widened.mean,.02)
 assert.equal(widened.p5,.04)
 assert.equal(widened.logRate,.1+prior.logRate)
 assert.equal(completedOutputDiscrepancies([row],'other').size,0)
})


test('branching fidelity keeps same-depth panels distinct and failed siblings eligible',async()=>{
  const w=(startSeconds,durationSeconds)=>({startSeconds,durationSeconds})
  const base=[w(3,1)], extended=[w(2,2)], expanded=[...base,w(8,1)]
  const candidate=(key,duration)=>({key,sampledDurationSeconds:duration})
  const [a,b]=['a','b'].map(key=>candidate(key,1))
  const progress=createNestedFidelityProgression({
    candidateKey:r=>r.key,baseWindows:base,baseScope:'base',
    planNext:windows=>windows===base?[
      {kind:'context-extension',scope:'extend',windows:extended},
      {kind:'temporal-expansion',scope:'append',windows:expanded}]:
      windows===extended?[{kind:'temporal-expansion',scope:'from-extend',windows:[...extended,w(8,2)]}]:
        [{kind:'context-extension',scope:'from-append',windows:[w(2,2),w(7,2)]}]
  })
  const beforeA=progress.read(a,10),beforeB=progress.read(b,10)
  const [extend,append]=await progress.alternatives(beforeA)
  assert.notEqual(extend.transitionKey,append.transitionKey)
  progress.settle(beforeA,{plan:append,paired:false})
  assert.equal(progress.failedAction(beforeA,append),true)
  assert.equal(progress.failedAction(beforeA,extend),false)
  assert.equal(progress.failedAction(beforeB,append),false)
  assert.equal(progress.project([a])[0],a)
  progress.settle(beforeA,{plan:extend,row:candidate('a',2),wallMs:20,paired:true})
  progress.settle(beforeB,{plan:append,row:candidate('b',2),wallMs:20,paired:true})
  const afterA=progress.read(a,10),afterB=progress.read(b,10)
  assert.equal(afterA.level,afterB.level)
  const [nextA]=await progress.alternatives(afterA),[nextB]=await progress.alternatives(afterB)
  assert.equal(nextA.scope,'from-extend')
  assert.equal(nextB.scope,'from-append')
  assert.notEqual(nextA.transitionKey,nextB.transitionKey)
})

test('economic choice changes with incremental timing and does not price missing branches',()=>{
  const extend={kind:'refine',actionKey:'extend',costSeconds:4,gainPerSecond:.04/4}
  const append={kind:'refine',actionKey:'append',costSeconds:2,gainPerSecond:.03/2}
  assert.equal(selectRecommendationAction({refinements:[extend,append]}),append)
  const slower={...append,costSeconds:6,gainPerSecond:.03/6}
  assert.equal(selectRecommendationAction({refinements:[extend,slower]}),extend)
  assert.equal(selectRecommendationAction({refinements:[extend,slower],remainingSeconds:3}),undefined)
  const domain=summarizeMeasuredActionDomain('fidelity',[extend.actionKey,append.actionKey],[
    {key:extend.actionKey,status:'pending',...extend},{key:append.actionKey,status:'pending'}])
  assert.equal(domain.complete,false)
  assert.equal(domain.priced,1)
  assert.deepEqual(domain.unresolved.map(row=>row.key),[append.actionKey])
})


test('a cancelled geometry request remains retryable and is not marked excluded',async()=>{
  const a={key:'a',sampledDurationSeconds:1}
  const before=[{startSeconds:0,durationSeconds:1}]
  let signal=AbortSignal.abort()
  const progression=createNestedFidelityProgression({candidateKey:r=>r.key,baseWindows:before,baseScope:'base',
    planNext:()=>{signal.throwIfAborted();return {scope:'next',windows:[{startSeconds:0,durationSeconds:2}]}}})
  const state=progression.read(a,100)
  await assert.rejects(progression.alternatives(state),{name:'AbortError'})
  assert.equal(progression.status(state),'pending')
  signal=new AbortController().signal
  assert.equal((await progression.alternatives(state))[0].scope,'next')
})


test('matched full-file context pairs retain outcomes and exclude legacy and held-out scopes',()=>{
  const windows=[{startSeconds:2,durationSeconds:1,frames:24}]
  const quality={metricBasis:'metric-v1',windows,pooledDenoised:{
    frames:24,approvedMean:94,approvedP5:92,outputMean:93,outputP5:91}}
  const source=(identity,sourceKey)=>({identity,sourceKey,lane:'gpu-1',commandFingerprint:'command',
    auditResponseFingerprint:'audit',actualOutputBytes:800})
  const matchedAudit={scope:'scoped-audit',quality,stageTimesMs:{encoding:3000}}
  const verified={...source('v','train-v'),matchedAudit:{...matchedAudit,quality:{...quality,
    pooledDenoised:{...quality.pooledDenoised,outputMean:95,outputP5:93}}}}
  const reject={...source('r','train-r'),outcome:'rejected',completeness:'matched-quality-only',
    quality,auditScope:'scope-r',stageTimesMs:{encoding:4000}}
  const pairs=matchedOutputContextPairs([verified,source('legacy','train-v')],
    [reject,{...reject,identity:'duplicate-scope',sourceKey:'excluded'},
      {...reject,identity:'censored',completeness:'censored-container-bytes'},
      {...reject,identity:'other-panel',quality:{...quality,windows:[{...windows[0],startSeconds:3}]}}],
    {trainingSources:['train-v','train-r','excluded'],excludedSources:['excluded'],lane:'gpu-1',windows,
      metricBasis:'metric-v1',sameMetricContract:(a,b)=>a===b})
  assert.deepEqual(pairs.map(row=>[row.outcome,row.deltaMean,row.deltaP5,row.encodeWallMs]),
    [['verified',1,1,3000],['rejected',-1,-1,4000]])
})

function temporalContextFixture(){
  const h=x=>x.repeat(64)
  const base={contentSha256:h('1'),candidateKey:'candidate',commandFingerprint:h('2'),
    metricFingerprint:h('3'),scorerContextFingerprint:h('4'),timeBase:[1,1000],
    windows:[{startSeconds:2,durationSeconds:1,frames:[[2010,h('a')],[2050,h('b')]]}]}
  const parent={...base,scope:h('5'),denoised:{mean:94,p5:91}}
  const child={...base,scope:h('6'),denoised:{mean:93,p5:90}}
  const full={...base,denoised:{mean:92,p5:89},sourceBytes:100,actualOutputBytes:80,byteStatus:'complete',outcome:'verified'}
  const cost={timingMode:'isolated',reused:false,incrementalProbeWallMs:430}
  return {trial:{parent,child,full,kind:'context-extension',cost},
    split:{trainingSources:[h('1')],heldOutSources:[h('9')],reservedAuditWindows:[{startSeconds:6,durationSeconds:1}]}}
}

test('exact temporal context triplets measure signed denoised prediction error at incremental probe cost',()=>{
  const {trial,split}=temporalContextFixture()
  const result=pairTemporalContextTrial(trial,split)
  assert.deepEqual(result.predictionError,{short:{mean:2,p5:2},refined:{mean:1,p5:1}})
  assert.equal(result.incrementalProbeWallMs,430)
  assert.equal(result.actualBytesSaved,20)
  assert.equal(result.publicationQualified,false)
  assert.equal(result.fitEligible,true)
  const rejected=pairTemporalContextTrial({...trial,full:{...trial.full,outcome:'rejected',actualOutputBytes:105}},split)
  assert.equal(rejected.outcome,'rejected')
  assert.equal(rejected.fitEligible,true)
  assert.equal(rejected.actualBytesSaved,-5)
  assert.deepEqual(rejected.predictionError,result.predictionError)
})

test('temporal context pairing rejects different frames, measurement conditions, audit overlap and missing costs',()=>{
  const {trial,split}=temporalContextFixture()
  const {parent,child,full,cost}=trial
  const [center]=parent.windows
  for(const change of [
    {windows:[{...center,frames:[[2010,'b'.repeat(64)],[2050,'a'.repeat(64)]]}]},
    {windows:[{...center,frames:[[2011,'a'.repeat(64)],[2050,'b'.repeat(64)]]}]},
    {windows:[{...center,startSeconds:2.01}]},
    {timeBase:[1,90000]},
    {scorerContextFingerprint:'7'.repeat(64)},
    {metricFingerprint:'7'.repeat(64)},
    {commandFingerprint:'7'.repeat(64)},
    {denoised:undefined},
  ]){
    assert.equal(pairTemporalContextTrial({...trial,child:{...child,...change}},split),undefined)
    assert.equal(pairTemporalContextTrial({...trial,full:{...full,...change}},split),undefined)
  }
  for(const change of [{incrementalProbeWallMs:undefined},{incrementalProbeWallMs:0},{reused:true},{timingMode:'parallel'}])
    assert.equal(pairTemporalContextTrial({...trial,cost:{...cost,...change}},split),undefined)
  assert.equal(pairTemporalContextTrial(trial,{...split,reservedAuditWindows:[{startSeconds:2.9,durationSeconds:1}]}),undefined)
  assert.equal(pairTemporalContextTrial(trial,{...split,trainingSources:[],heldOutSources:[parent.contentSha256]}),undefined)
  assert.throws(()=>pairTemporalContextTrial(trial,{...split,heldOutSources:[parent.contentSha256]}),/Overlapping/)
})

test('size-censored temporal attempts retain only a lower bound and never become fit data',()=>{
  const {trial,split}=temporalContextFixture()
  const full={...trial.full,outcome:'rejected',byteStatus:'size-censored',
    lowerBoundBytes:100,actualOutputBytes:undefined,denoised:undefined}
  const result=pairTemporalContextTrial({...trial,full},split)
  assert.equal(result.outcome,'rejected')
  assert.equal(result.fitEligible,false)
  assert.equal(result.lowerBoundBytes,100)
  assert.equal(result.actualOutputBytes,undefined)
  assert.equal(result.predictionError,undefined)
  assert.equal(pairTemporalContextTrial({...trial,full:{...full,lowerBoundBytes:99}},split),undefined)
  assert.equal(pairTemporalContextTrial({...trial,full:{...full,denoised:trial.full.denoised}},split),undefined)
})

test('native context crop evidence compares SHA-256 and exact cadence across rational clocks',()=>{
  const hashes=(step,base,start=0)=>parseTemporalContextFrameHashes('#tb 0: '+base+
    '\n0, 0, '+start+', 1, 4, '+'a'.repeat(64)+'\n0, 0, '+(start+step)+', 1, 4, '+'b'.repeat(64))
  assert.equal(sameTemporalContextFrames(hashes(40,'1/1000'),hashes(3600,'1/90000',4)),true)
  assert.equal(sameTemporalContextFrames(hashes(40,'1/1000'),hashes(3600,'1/90000',4),true,true),false)
  assert.equal(sameTemporalContextFrames(hashes(41,'1/1000'),hashes(3600,'1/90000')),false)
  const altered=hashes(40,'1/1000')
  altered.sequence[1][1]='c'.repeat(64)
  assert.equal(sameTemporalContextFrames(hashes(40,'1/1000'),altered),false)
  assert.equal(sameTemporalContextFrames(hashes(40,'1/1000'),altered,false),true)
  assert.throws(()=>parseTemporalContextFrameHashes('#tb 0: 1/1000\n0, 0, 0, 1, 4, finite'),/ordered native/)
})

test('nonpublishing context study clears scratch and keeps censored and interrupted attempts distinct',async()=>{
  const {mkdtemp,writeFile,readdir,readFile,rm}=await import('node:fs/promises')
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const {captureLocalTemporalContext}=await import('./optimization-measure-synthetic.mjs')
  const dir=await mkdtemp(join(tmpdir(),'optimstream-context-test-'))
  const sourcePath=join(dir,'source.mkv')
  try{
    await writeFile(sourcePath,'immutable source')
    const trials=[]
    const window={startSeconds:1,durationSeconds:1}
    const req={sourcePath,sourceBytes:16,workDirectory:dir,signal:new AbortController().signal,sourceUnchanged:async()=>true,
      trial:{anchor:{},parentScope:'a'.repeat(64),childScope:'b'.repeat(64),parentWindows:[window],childWindows:[window]},
      contentSha256:'c'.repeat(64),measureRows:async()=>({frames:[],paths:[]}),
      matchedFrames:()=>({matchedInterior:true,matches:[{frames:10}]}),
      async encodeFull(_point,outputPath){await writeFile(outputPath,'scratch');return {completed:false,lowerBoundBytes:18}},
      checkpoint:{read:async()=>undefined,write:async(_key,receipt)=>{trials.push(receipt);return receipt}},
      contract:{candidateKey:'candidate',commandFingerprint:'d'.repeat(64),outputExtension:'.mkv',isTerminationError:()=>false}}
    const outcome=await captureLocalTemporalContext(req)
    assert.equal(outcome.status,'size-censored')
    assert.equal(outcome.receipt.fitEligible,false)
    assert.equal(outcome.receipt.lowerBoundBytes,18)
    assert.equal(trials.length,1)
    const completeReq={...req,
      trial:{...req.trial,childWindows:[{startSeconds:0,durationSeconds:3}]},
      matchedFrames:()=>({matchedInterior:true,matches:[{frames:2,leadingFrames:1}]}),
      measureRows:async()=>({frames:[],paths:['fixture.mkv']}),
      async encodeFull(_point,out){await writeFile(out,'candidate');return {completed:true}},
      measureFrames:async()=>({timeBase:[1,25],sequence:[[0,'e'.repeat(64)],[1,'f'.repeat(64)]]}),
      cutCenter:async(_file,_start,_offset,_count,cut)=>({file:cut,frames:{timeBase:[1,25],
        sequence:[[0,'e'.repeat(64)],[1,'f'.repeat(64)]]}}),
      scoreCenter:async(_source,file)=>({measurementFingerprint:'fixture',metricBasis:'fixture',pooledStructuralVmaf:{
        frames:2,vmafMean:file.endsWith('score-short.mkv')?95:94,vmafP5:90}}),
      contract:{...req.contract,reservedAuditWindows:[],sameMetric:(a,b)=>a===b}}
    const completed=await captureLocalTemporalContext(completeReq)
    assert.equal(completed.status,'observed')
    assert.equal(completed.receipt.actualOutputBytes,9)
    assert.equal(completed.receipt.centerOutcome,'center-quality-regression')
    assert.equal(completed.receipt.wholeFileQualityAccepted,false)
    assert.equal(completed.receipt.fitEligible,false)
    assert.deepEqual(completed.receipt.predictionError,{short:{mean:1,p5:0},refined:{mean:0,p5:0}})
    assert.equal(trials.length,2)
    assert.deepEqual(await readdir(dir),['source.mkv'])
    const interrupted=await captureLocalTemporalContext({...req,encodeFull:async()=>{throw new Error('worker failure')}})
    assert.equal(interrupted.status,'incomplete')
    assert.equal(trials.length,2)
    let previous
    let fullCalls=0, sampleCalls=0
    const sampleReq={...completeReq,sampleOnly:true,
      encodeFull:async()=>{fullCalls++;throw new Error('full encode not allowed')},
      measureRows:async(_anchor,windows)=>{sampleCalls++;return {frames:[],paths:['fixture.mkv'],
        measuredMediaSeconds:windows[0].durationSeconds,
        stageTimings:['preparation','encode','score'].map(stage=>({stage,status:'completed',serviceMs:1}))}},
      checkpoint:{read:async()=>previous,write:async(_key,receipt)=>(previous=receipt)}}
    const partial=await captureLocalTemporalContext(sampleReq)
    assert.equal(partial.status,'samples-observed')
    assert.equal(partial.receipt.fullFileStatus,'not-attempted')
    assert.equal(partial.receipt.fitEligible,false)
    assert.equal(partial.receipt.parentCost.measuredMediaSeconds,1)
    assert.equal(partial.receipt.childCost.measuredMediaSeconds,3)
    assert.equal(partial.receipt.shortDenoised.mean,95)
    assert.equal(partial.receipt.refinedDenoised.mean,94)
    assert.equal((await captureLocalTemporalContext(sampleReq)).reused,true)
    assert.equal(sampleCalls,2)
    const pair=previous
    let matchedScoringCalls=0
    const resume={...completeReq,resumeContinuous:true,
      measureRows:async()=>assert.fail('continuous resume must never rerun the sample probes'),
      scoreCenter:async(...args)=>{matchedScoringCalls++;return completeReq.scoreCenter(...args)},
      checkpoint:{read:async()=>pair,write:async(_key,receipt)=>receipt}}
    const resumed=await captureLocalTemporalContext(resume)
    assert.equal(resumed.status,'observed')
    assert.equal(resumed.receipt.reusedExactSamplePair,true)
    assert.equal(resumed.receipt.wholeFileQualityAccepted,false)
    assert.equal(resumed.receipt.fitEligible,false)
    assert.equal(resumed.receipt.outcome,'rejected')
    assert.deepEqual(resumed.receipt.predictionError,completed.receipt.predictionError)
    assert.equal(matchedScoringCalls,1)
    const mismatch=await captureLocalTemporalContext({...resume,
      measureFrames:async()=>({timeBase:[1,25],sequence:[[1,'e'.repeat(64)],[2,'f'.repeat(64)]]}),
      encodeFull:async()=>assert.fail('source-clock mismatch must stop before encoding')})
    assert.equal(mismatch.reason,'persisted-sample-source-identity-mismatch')
    const nonmatching=await captureLocalTemporalContext({...resume,
      checkpoint:{read:async()=>({...pair,commandFingerprint:'4'.repeat(64)})},
      encodeFull:async()=>assert.fail('command mismatch must stop before encoding')})
    assert.equal(nonmatching.reason,'missing-exact-sample-pair')
    assert.equal(fullCalls,0)
    const rightEdge={...sampleReq,
      trial:{...sampleReq.trial,childWindows:[{startSeconds:0,durationSeconds:2}]},
      matchedFrames:()=>({matchedInterior:false,matches:[{sampleIndex:0,frames:2,leadingFrames:1,trailingFrames:0}]}),
      checkpoint:{read:async()=>undefined,write:async(_key,receipt)=>receipt}}
    const right=await captureLocalTemporalContext(rightEdge)
    assert.equal(right.status,'samples-observed')
    assert.equal(right.receipt.scoringGeometry,'shared-right-edge-center-reset')
    assert.equal(right.receipt.warmContextQualified,false)
    assert.equal((await captureLocalTemporalContext({...rightEdge,sampleOnly:false})).reason,'center-frame-identity-ambiguous')
    assert.equal((await captureLocalTemporalContext({...rightEdge,trial:{...rightEdge.trial,
      childWindows:[{startSeconds:0,durationSeconds:2.000000000000001}]}})).reason,'center-frame-identity-ambiguous')
    assert.equal((await captureLocalTemporalContext({...rightEdge,matchedFrames:()=>undefined})).reason,'center-frame-identity-ambiguous')
    assert.equal((await captureLocalTemporalContext({...rightEdge,matchedFrames:()=>({matchedInterior:false,
      matches:[{sampleIndex:0,frames:2,leadingFrames:0,trailingFrames:1}]})})).reason,'center-frame-identity-ambiguous')
    for(const bad of ['pts','hash']){
      const nativeFailure=await captureLocalTemporalContext({...rightEdge,measureFrames:async(_file,_start,offset)=>{
        const frames=await completeReq.measureFrames()
        if(offset&&bad==='pts')frames.sequence=frames.sequence.map(([pts,hash])=>[pts+1,hash])
        if(offset&&bad==='hash')frames.sequence[0][1]='a'.repeat(64)
        return frames
      }})
      assert.equal(nativeFailure.reason,'native-source-frame-identity-mismatch')
      assert.equal(nativeFailure.receipt,undefined)
    }
    assert.equal(fullCalls,0)
    assert.deepEqual(await readdir(dir),['source.mkv'])
    assert.equal(await readFile(sourcePath,'utf8'),'immutable source')
  }finally{await rm(dir,{recursive:true,force:true})}
})

test('cold context pilots freeze before outcomes and preserve unpriceable nominal selections',()=>{
  const h=x=>x.repeat(64)
  const a={key:'a',lane:'exact hardware lane',kind:'context-extension',commandFingerprint:h('c'),
    parentScope:h('a'),childScope:h('b'),parentWindows:[{startSeconds:2,durationSeconds:1}],
    childWindows:[{startSeconds:1.5,durationSeconds:2}],probeWallMs:100,
    encodeSecondsPerSourceSecond:0.5,timingMode:'isolated',quality:99}
  const b={...a,key:'b',commandFingerprint:h('d'),quality:0}
  const scope={contentSha256:h('1'),muxFingerprint:h('2'),sourceDurationSeconds:10,ceilingMs:7000,remainingMs:7000}
  const first=planColdTemporalContextPilot({...scope,candidates:[a,b]})
  assert.equal(first.status,'unresolved')
  assert.equal(first.measuredParentProbeMs,100)
  assert.equal(first.requiredCostEvidence.length,3)
  assert.equal(first.trial,undefined)
  const second=planColdTemporalContextPilot({...scope,candidates:[{...b,quality:100},{...a,quality:0}]})
  assert.equal(first.candidateKey,second.candidateKey)
  assert.equal(first.nominationFingerprint,second.nominationFingerprint)
  assert.equal(first.estimate,undefined)
  const rows=[a,b].map(row=>row.key===first.candidateKey?{...row,timingMode:'parallel'}:row)
  const unpriced=planColdTemporalContextPilot({...scope,candidates:rows})
  assert.equal(unpriced.reason,'selected-transition-unpriceable')
  assert.equal(unpriced.nominationFingerprint,first.nominationFingerprint)
  assert.equal(unpriced.candidateKey,first.candidateKey)
  assert.equal(unpriced.measuredParentProbeMs,null)
  const costly=planColdTemporalContextPilot({...scope,candidates:[a,b],remainingMs:5599})
  assert.equal(costly.reason,'selected-transition-unpriceable')
  assert.equal(costly.nominationFingerprint,first.nominationFingerprint)
  assert.equal(planColdTemporalContextPilot({...scope,candidates:[a,b],ceilingMs:undefined}).reason,'missing-explicit-research-ceiling')
})


const h=c=>c.repeat(64)
const scope={metricFingerprint:h('a'),scorerContextFingerprint:h('b'),kind:'context-extension',candidateKeys:['x']}
const options={scope,trainingSources:[h('1'),h('2')],heldOutSources:[h('3')],reservedAuditWindows:[]}
function row(title,delta,{candidateKey='x',clock=1,outcome='rejected',cost=2000,censored=false}={}){
  const shared={contentSha256:h(title),candidateKey,commandFingerprint:h('c'),
    metricFingerprint:scope.metricFingerprint,scorerContextFingerprint:scope.scorerContextFingerprint,
    timeBase:[1,1000],windows:[{startSeconds:1,durationSeconds:.5,frames:[[clock,h('d')],[clock+1,h('e')]]}]}
  const denoised=(mean,p5)=>({mean,p5})
  const receipt=pairTemporalContextTrial({
    parent:{...shared,scope:h('4'),denoised:denoised(90-load(delta,0),80-load(delta,1))},
    child:{...shared,scope:h('5'),denoised:denoised(90-load(delta,2),80-load(delta,3))},
    full:{...shared,sourceBytes:100,...(censored?{byteStatus:'size-censored',outcome:'rejected',lowerBoundBytes:104}:
      {byteStatus:'complete',outcome,actualOutputBytes:90,denoised:denoised(90,80)})},
    kind:scope.kind,cost:{timingMode:'isolated',reused:false,incrementalProbeWallMs:cost}
  },{...options,trainingSources:[h(title)],heldOutSources:[]})
  return {...receipt,actualEncodeWallMs:4000,addedVerificationWallMs:500}
}
const load=(a,i)=>-a[i]

test('matched covariance is signed and title weighted, not inflated by coordinates or exact duplicates',()=>{
  const a=row('1',[1,2,3,4]),b=row('1',[1,2,3,4],{clock:2}),c=row('2',[3,0,1,2],{cost:4000})
  const result=summarizeMatchedContextEvidence([a,a,b,c],options)
  assert.equal(result.quality.coordinates,3)
  assert.equal(result.quality.titles,2)
  assert.deepEqual(result.quality.mean,[2,1,2,3])
  assert.deepEqual(result.quality.covariance,[[1,-1,-1,-1],[-1,1,1,1],[-1,1,1,1],[-1,1,1,1]])
  assert.deepEqual(result.costs.refinementDispatch,{titles:2,coordinates:3,meanMs:3000})
  assert.equal(result.costs.fullEncodeAndVerification.meanMs,4500)
  assert.equal(result.publicationQualified,false)
})

test('matched covariance leaves holdouts and smoke out and does not impute censored quality or complete cost',()=>{
  const a=row('1',[1,2,3,4]),c=row('2',[0,0,0,0],{censored:true})
  const result=summarizeMatchedContextEvidence([a,c,row('3',[9,9,9,9]),
    {...row('2',[9,9,9,9]),trialRole:'research-smoke'},
    {...row('2',[2,2,2,2]),scorerContextFingerprint:undefined}],options)
  assert.equal(result.quality.covariance,null)
  assert.equal(result.quality.titles,1)
  assert.deepEqual(result.observedSize,{completeCoordinates:1,censoredCoordinates:1,knownOversizeCoordinates:1})
  assert.equal(result.costs.fullEncode.coordinates,1)
  assert.equal(result.costs.sizeCensoredEncodeAttempt.coordinates,1)
  assert.throws(()=>summarizeMatchedContextEvidence([], {...options,heldOutSources:[h('1')]}),/Overlapping/)
})

test('matched covariance excludes contradictory evidence and out-of-scope configurations',()=>{
  const a=row('1',[1,2,3,4]),b=row('1',[2,2,3,4]),c=row('2',[1,2,3,4],{candidateKey:'other'})
  const result=summarizeMatchedContextEvidence([a,b,c],options)
  assert.equal(result.conflictingCoordinates,1)
  assert.equal(result.quality.mean,null)
  assert.equal(result.costs.refinementDispatch.meanMs,null)
})


test('native context crops preserve unspecified range without assigning it',async()=>{
  const {temporalCropCarrier}=await import('./optimization-measure-synthetic.mjs')
  assert.deepEqual(temporalCropCarrier(undefined),{codec:'rawvideo',extension:'.mkv'})
  assert.deepEqual(temporalCropCarrier('unknown'),{codec:'rawvideo',extension:'.mkv'})
  assert.deepEqual(temporalCropCarrier('tv'),{codec:'ffv1',extension:'.mkv'})
  assert.deepEqual(temporalCropCarrier('pc'),{codec:'ffv1',extension:'.mkv'})
})

test('matched corpus shadow is source-only, scoped, and never publishes or steers',async()=>{
  const metricFingerprint=scope.metricFingerprint,scorerContextFingerprint=scope.scorerContextFingerprint
  const trial=row('1',[1,2,3,4])
  let reads=0
  const options={metricFingerprint,scorerContextFingerprint,candidateKeys:['x'],readCorpus:async(...args)=>{
    reads++;assert.deepEqual(args,[metricFingerprint,scorerContextFingerprint])
    return [trial,row('2',[3,0,1,2]),row('3',[1,1,1,1],{candidateKey:'other'})]
  }}
  const shadow=await observeMatchedContextCorpus(options)
  assert.equal(reads,1)
  assert.equal(shadow.binding,'corpus-only-unbound-current-title')
  assert.equal(shadow.summaries[0].quality.titles,2)
  assert.equal(shadow.changesSearch,false)
  assert.equal(shadow.publicationQualified,false)
  assert.equal(JSON.stringify(shadow).includes(h('1')),false)
  const heldout=await observeMatchedContextCorpus({...options,excludedContentSha256:h('1')})
  assert.equal(heldout.binding,'content-excluded')
  assert.equal(heldout.summaries[0].quality.titles,1)
  assert.equal(heldout.summaries[0].quality.covariance,null)
})

test('matched corpus shadow reports missing, oversized and failed reads as unpriced',async()=>{
  const input={metricFingerprint:scope.metricFingerprint,scorerContextFingerprint:scope.scorerContextFingerprint,candidateKeys:['x']}
  for(const [readCorpus,reason] of [
    [async()=>[],'no-qualified-matched-context-corpus'],
    [async()=>undefined,'diagnostic-corpus-exceeds-bounded-read'],
    [async()=>{throw Error('private path')},'diagnostic-corpus-read-failed'],
    [async()=>[{...row('1',[1,2,3,4]),trialRole:'research-smoke'}],'no-qualified-matched-context-corpus']
  ]){
    const shadow=await observeMatchedContextCorpus({...input,readCorpus})
    assert.equal(shadow.status,'unpriced')
    assert.equal(shadow.reason,reason)
    assert.equal(shadow.changesSearch,false)
    assert.equal(JSON.stringify(shadow).includes('private path'),false)
  }
})

test('joint matched-output acquisition preserves signed mean/P5 dependence and learns from rejected audits',()=>{
  const metricBasis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',vmafMaximum:100,qualityContract:'uncalibrated',colorEvidence:'embedded',rangeEvidence:'embedded'}
  const windows=[{startSeconds:0,durationSeconds:1,frames:24}]
  const row=(sourceKey,identity,mean,p5,candidateKey='same')=>{
    const primary={frames:24,approvedMean:90,approvedP5:80,outputMean:mean,outputP5:p5}
    return {sourceKey,identity,candidateKey,lane:'lane',commandFingerprint:'cmd',auditResponseFingerprint:'audit',
      outcome:'rejected',completeness:'matched-quality-only',auditScope:'scope',stageTimesMs:{encoding:10},
      quality:{metricBasis,windows,primary,pooledDenoised:primary}}
  }
  const a=row('a','a',92,78),b=row('b','b',88,82)
  const verified={...a,matchedAudit:{scope:a.auditScope,quality:a.quality,stageTimesMs:a.stageTimesMs}}
  const input={excludedSource:'current',metricBasis,windows,sameMetricContract:(a,b)=>a===b}
  const models=modelMatchedOutputErrors([verified],[a,b,{...b,identity:'repeat'},row('current','c',99,99),row('z','z',90,80,'other')],input)
  const model=models.get('same')
  assert.equal(model.sources,2)
  assert.equal(model.scenarios.length,2)
  assert.deepEqual(model.mean,[0,0])
  assert.equal(model.covariance[0][1],-.0004)
  assert.equal(models.has('other'),false)
  assert.equal(expectedGainWithMatchedOutputErrors(model,[{mean:0,sd:0},{mean:0,sd:0}],axes=>axes[0].mean*axes[1].mean),-.0004)
  assert.equal(expectedGainWithMatchedOutputErrors(undefined,[{mean:1,sd:0}],axes=>axes[0].mean),1)
  assert.equal(modelMatchedOutputErrors([],[a,b,{...b,identity:'conflict',quality:{...b.quality,pooledDenoised:{...b.quality.pooledDenoised,outputMean:89}}}],input).size,0)
  assert.equal(modelMatchedOutputErrors([],[a,b],{...input,windows:[{durationSeconds:2}]}).size,0)
  assert.equal(modelMatchedOutputErrors([],[a,b],{...input,excludedSource:'a'}).size,0)
})

test('durable fidelity evidence transfers only matching exact coordinates and relative geometry',()=>{
 const state={windows:[{startSeconds:10,durationSeconds:1}],row:{}}
 const plan={kind:'context-extension',windows:[{startSeconds:9,durationSeconds:2}]}
 const geometry=fidelityTransferGeometry(state,plan)
 assert.equal(geometry,fidelityTransferGeometry({windows:[{startSeconds:20,durationSeconds:1}],row:{}},
  {kind:'context-extension',windows:[{startSeconds:19,durationSeconds:2}]}))
 assert.notEqual(geometry,fidelityTransferGeometry(state,{...plan,windows:[{startSeconds:10,durationSeconds:2}]}))
 const receipt=(sourceKey,identity,changes={})=>({sourceKey,identity,candidateKey:'same',geometry,
   pair:{key:'same',deltaMean:1,deltaP5:1,logRateRatio:Math.log(.9),baselineWallMs:100,refinedWallMs:50},...changes})
 const rows=[receipt('a','a'),receipt('a','a'),receipt('a','a2'),receipt('b','b'),receipt('current','c'),receipt('d','d',{candidateKey:'other'}),receipt('e','e',{geometry:'other'})]
 const pairs=historicalFidelityPairs(rows,{sourceKey:'current',candidateKey:'same',geometry})
 assert.equal(pairs.length,3)
 assert.equal(fidelityPairSupport(pairs),2)
 assert.deepEqual(pairs.map(p=>p.scenarioWeight),[.5,.5,1])
 assert.equal(historicalFidelityPairs(rows,{sourceKey:'b',candidateKey:'same',geometry}).some(p=>p.supportSource==='b'),false)
 assert.equal(historicalFidelityPairs(rows.slice(0,3),{sourceKey:'current',candidateKey:'same',geometry}).length,0)
})

test('staged output action pricing retains rejected and censored attempts without fabricated quality',()=>{
 const metricBasis={model:'test'},windows=[{startSeconds:0,durationSeconds:1,frames:24}]
 const primary={frames:24,approvedMean:90,approvedP5:80,outputMean:91,outputP5:82}
 const good={sourceKey:'a',identity:'a',candidateKey:'x',lane:'l',commandFingerprint:'c',auditResponseFingerprint:'a',
  durationSeconds:100,sourceBytes:1000,actualOutputBytes:400,auditVideoRate:4,retainedRate:1,
  matchedAudit:{scope:'s',quality:{metricBasis,windows,primary,pooledDenoised:primary},
    stageTimesMs:{encoding:10000,'quality-verification':2000}}}
 const bad={sourceKey:'b',identity:'b',candidateKey:'x',lane:'l',commandFingerprint:'c',auditResponseFingerprint:'b',
  durationSeconds:100,sourceBytes:1000,lowerBoundBytes:1001,auditScope:'s',stage:'size',
  outcome:'rejected',completeness:'censored-container-bytes',stageTimesMs:{encoding:6000}}
 const input={sourceKey:'current',candidateKey:'x',lane:'l',metricBasis,windows,sameMetricContract:(a,b)=>a===b,
  durationSeconds:200,sourceBytes:2000,projectedBytes:1000,quality:{mean:90,p5:80}}
 const model=stagedOutputScenarios([good],[bad,{...bad,identity:'retry'}],input)
 assert.equal(model.sources,2)
 assert.equal(model.scenarios.length,2)
 assert.equal(model.scenarios[1].point,null)
 assert.equal(model.scenarios[1].censored,true)
 const price=priceStagedOutputAction(model)
 assert.equal(price.estimatedAttemptCostSeconds,17)
 assert.equal(price.estimatedEncodingSeconds,16)
 assert.equal(price.estimatedVerificationSeconds,1)
 assert.equal(price.estimatedAdmissibleFraction,.5)
 assert.equal(price.censoredAttemptFraction,.5)
 assert.ok(Math.abs(price.expectedTerminalUtility-.5*Math.sqrt(.91*.82)*.6)<1e-12)
 assert.deepEqual(price.utilityAxes,recommendationUtilityAxes())
 assert.equal(price.publicationQualified,false)
 assert.equal(price.changesSearch,false)
 assert.equal(stagedOutputScenarios([good],[bad],{...input,sourceKey:'a'}),undefined)
 assert.equal(stagedOutputScenarios([good],[{...bad,durationSeconds:undefined}],input),undefined)
 assert.equal(stagedOutputScenarios([good],[bad],{...input,candidateKey:'y'}),undefined)
})

test('staged output economics preserve measured quality discrepancies without relabeling rejections',()=>{
 const metricBasis={model:'test'},windows=[{startSeconds:0,durationSeconds:1,frames:24}]
 const row=(sourceKey,outputMean,outputP5)=>{
  const scores={frames:24,approvedMean:90,approvedP5:80,outputMean,outputP5}
  return {sourceKey,identity:sourceKey,candidateKey:'x',lane:'l',commandFingerprint:'c',auditResponseFingerprint:'a',
   durationSeconds:100,sourceBytes:1000,actualOutputBytes:400,auditVideoRate:4,retainedRate:1,
   matchedAudit:{scope:'s',quality:{metricBasis,windows,primary:scores,pooledDenoised:scores},
    stageTimesMs:{encoding:10000,'quality-verification':2000}}}
 }
 const input={sourceKey:'current',candidateKey:'x',lane:'l',metricBasis,windows,sameMetricContract:(a,b)=>a===b,
  durationSeconds:100,sourceBytes:1000,projectedBytes:500,quality:{mean:90,p5:80}}
 const inside=row('a',89.97,79.97),outsideMean=row('b',89.94,80),outsideP5=row('c',90,79.94)
 const reject={sourceKey:'d',identity:'d',candidateKey:'x',lane:'l',commandFingerprint:'c',auditResponseFingerprint:'a',
  durationSeconds:100,sourceBytes:1000,actualOutputBytes:400,auditScope:'s',stage:'primary',outcome:'rejected',
  completeness:'matched-quality-only',quality:{metricBasis,windows,primary:{frames:24,approvedMean:90,approvedP5:80,outputMean:89.92,outputP5:80},
   pooledDenoised:{frames:24,approvedMean:90,approvedP5:80,outputMean:89.97,outputP5:79.97}},
  stageTimesMs:{encoding:10000,'quality-verification':2000}}
 const model=stagedOutputScenarios([inside,outsideMean,outsideP5],[reject],input)
 assert.deepEqual(model.scenarios.map(scenario=>scenario.point!==null),[true,true,true,false])
 assert.equal(priceStagedOutputAction(model).estimatedAdmissibleFraction,.75)
})

test('common output continuation charges sample and expected terminal costs once and abstains on missing support',()=>{
 const axes=recommendationUtilityAxes()
 const p=(key,u,c)=>({key,status:'priced',axes,expectedTerminalUtility:u,estimatedAttemptCostSeconds:c})
 const terminal=[p('a',.5,10),p('dominated',.4,20)]
 const measurements=[{key:'sample',costSeconds:2,scenarios:[
  {weight:1,terminal:[p('a',.8,10)]},{weight:1,terminal:[p('a',.2,20)]}
 ]}]
 const cold=evaluateOutputContinuation({terminal,measurements,axes})
 assert.equal(cold.status,'unpriced-opportunity-rate')
 assert.deepEqual(cold.frontier.map(p=>p.key),['a'])
 const result=evaluateOutputContinuation({terminal,measurements,axes,opportunityRate:.02})
 assert.ok(Math.abs(result.baseline.net-.3)<1e-12)
 assert.equal(result.actions[0].continuationCostSeconds,5)
 assert.equal(result.actions[0].costSeconds,7)
 assert.ok(Math.abs(result.actions[0].net-.26)<1e-12)
 assert.equal(result.best.key,'a')
 const valuable=evaluateOutputContinuation({terminal,axes,opportunityRate:.02,measurements:[
  {key:'sample',costSeconds:1,scenarios:[{weight:1,terminal:[p('b',.9,5)]}]}
 ]})
 assert.equal(valuable.best.key,'sample')
 assert.equal(valuable.best.costSeconds,6)
 assert.ok(Math.abs(valuable.best.incrementalNet-.48)<1e-12)
 const tight=evaluateOutputContinuation({terminal,measurements,axes,opportunityRate:.02,remainingSeconds:11})
 assert.equal(tight.actions[0].continuationCostSeconds,0)
 const missing=evaluateOutputContinuation({terminal,axes,opportunityRate:.02,measurements:[
  {key:'unknown',costSeconds:1,scenarios:[{weight:1,terminal:[{key:'b',status:'unpriced'}]}]}
 ]})
 assert.equal(missing.status,'incomplete')
 assert.deepEqual(missing.unresolved,[{kind:'measurement',key:'unknown'}])
 assert.equal(missing.optimalityCertified,false)
})

test('links only explicitly bound historical common anchors without claiming a causal trajectory',()=>{
 const d=c=>c.repeat(64)
 const lineage={anchorScope:d('a'),anchorResponseFingerprint:d('b'),baselineResponseFingerprint:d('b'),
  refinedResponseFingerprint:d('c'),commandFingerprint:d('d')}
 const transition={sourceKey:d('e'),identity:d('1'),candidateKey:'x',geometry:'nested',pair:{key:'x'},lineage}
 const output={sourceKey:transition.sourceKey,identity:d('2'),candidateKey:'x',commandFingerprint:d('d'),
  auditResponseFingerprint:d('3'),tuningAnchor:{scope:d('a'),responseFingerprint:d('b'),selectionApprovalIdentity:d('4')}}
 const rejection={...output,identity:d('5'),outcome:'rejected'}
 const unrelated=[{...output,identity:d('6'),candidateKey:'y'},
  {...output,identity:d('7'),commandFingerprint:d('f')},
  {...output,identity:d('8'),tuningAnchor:undefined},
  {...output,identity:d('9'),tuningAnchor:{...output.tuningAnchor,responseFingerprint:d('f')}},
  {...output,identity:d('0'),sourceKey:d('f')}]
 const result=linkedFidelityOutputEvidence([transition,transition,{...transition,identity:d('c'),pairIdentity:transition.identity},{...transition,identity:d('a'),lineage:undefined}],
  [output,output,...unrelated],[rejection,rejection],{sourceKey:d('f')})
 assert.deepEqual(result,{sources:1,transitions:1,verifiedOutputs:1,rejectedOutputs:1,
  evidence:'exact-common-tuning-anchor',causalTrajectory:false,changesSearch:false,statisticalCoverage:false})
 assert.equal(linkedFidelityOutputEvidence([transition],[output],[],{sourceKey:transition.sourceKey}).transitions,0)
})

test('final audit reveal prices conditional expected terminal utility from disjoint historical outcomes',()=>{
 const axes=recommendationUtilityAxes(),prefix={mean:90,p5:80,videoRate:4}
 const row=(sourceKey,identity,extra={})=>({sourceKey,identity,candidateKey:'x',lane:'gpu',geometry:'g',
  before:prefix,after:{mean:91,p5:82,videoRate:3},costSeconds:2,outcome:'completed',...extra})
 const history=[row('a','1'),row('a','1'),row('b','2',{outcome:'rejected',after:undefined,costSeconds:4}),
  row('current','3'),row('c','4',{geometry:'different'})]
 const p=(key,u,c)=>({key,status:'priced',axes,expectedTerminalUtility:u,estimatedAttemptCostSeconds:c})
 const terminal=[p('existing',.1,1)],calls=[]
 const args={sourceKey:'current',candidateKey:'x',lane:'gpu',geometry:'g',prefix,terminal,
  sourceBytes:1000,durationSeconds:100,retainedRate:1,terminalPrice:s=>{calls.push(s);return p('x',.8,2)}}
 const action=priceAuditCompletion(history,args)
 assert.equal(action.sources,2);assert.equal(action.costSeconds,3);assert.equal(action.scenarios.length,2)
 assert.deepEqual(calls,[{quality:{mean:91,p5:82},projectedBytes:400,excludedSource:'a'}])
 assert.equal(action.scenarios[1].terminal.length,1)
 const result=evaluateOutputContinuation({terminal,measurements:[action],axes,opportunityRate:.01})
 assert.equal(result.best.kind,'measurement')
 assert.equal(priceAuditCompletion(history,{...args,terminalPrice:()=>({status:'unpriced'})}),undefined)
 assert.equal(priceAuditCompletion(history.filter(x=>x.sourceKey!=='b'),args),undefined)
 assert.equal(outputRevealUtility([{key:'missing',status:'unpriced'}],axes),undefined)
 assert.equal(outputRevealUtility([],axes),0)
 const rate=estimateOutputOpportunityRate([row('a','1',{valuation:{axes,before:0,after:.4}}),
  row('b','2',{valuation:{axes,before:.2,after:.1}}),row('current','3',{valuation:{axes,before:0,after:1}})],
  {sourceKey:'current',axes})
 assert.ok(Math.abs(rate.rate-.075)<1e-12);assert.equal(rate.sources,2)
 assert.equal(estimateOutputOpportunityRate([row('a','1',{valuation:{axes,before:0,after:.4}})],{sourceKey:'current',axes}),undefined)
})

test('audit completion joins exact observed suffixes without pricing missing or ambiguous reveals',()=>{
 const axes=recommendationUtilityAxes(),positions=[.2,.8],durations=[1,1]
 const g0=JSON.stringify([positions,durations,2,0,[[.5],[2]]])
 const g1=JSON.stringify([positions,durations,1,1])
 const point=(responseFingerprint,mean=90,videoRate=4)=>({responseFingerprint,mean,p5:80,videoRate})
 const before=point('t'),mid=point('m',91),after=point('a',92,3)
 const row=(sourceKey,identity,geometry,before,after,costSeconds,extra={})=>({sourceKey,identity,candidateKey:'x',lane:'gpu',
  auditScope:'scope',runIdentity:sourceKey,commandFingerprint:'command',geometry,before,after,costSeconds,outcome:'completed',...extra})
 const a0=row('a','a0',g0,before,mid,2),a1=row('a','a1',g1,mid,after,3)
 const b0=row('b','b0',g0,before,undefined,1,{outcome:'rejected'})
 const calls=[],args={sourceKey:'target',candidateKey:'x',lane:'gpu',geometry:g0,prefix:before,terminal:[],
  remainingBlocks:2,sourceBytes:1000,durationSeconds:100,retainedRate:1,terminalPrice:s=>{
    calls.push(s);return {key:'x',status:'priced',axes,expectedTerminalUtility:.5,estimatedAttemptCostSeconds:4}}}
 const result=priceAuditCompletion([a0,a1,b0],args)
 assert.equal(result.evidence,'linked-serial-audit-suffix')
 assert.equal(result.costSeconds,3)
 assert.equal(result.remainingBlocks,2)
 assert.deepEqual(calls,[{quality:{mean:92,p5:80},projectedBytes:400,excludedSource:'a'}])
 assert.equal(result.scenarios[1].terminal.length,0)
 assert.equal(priceAuditCompletion([a0,b0],args),undefined)
 assert.equal(priceAuditCompletion([a0,{...a1,auditScope:'other'},b0],args),undefined)
 assert.equal(priceAuditCompletion([a0,{...a1,runIdentity:'other'},b0],args),undefined)
 assert.equal(priceAuditCompletion([{...a0,runIdentity:undefined},{...a1,runIdentity:undefined},b0],args),undefined)
 assert.equal(priceAuditCompletion([a0,{...a1,before:point('different',91)},b0],args),undefined)
 assert.equal(priceAuditCompletion([a0,a1,{...a1,identity:'alternative'},b0],args),undefined)
 assert.equal(priceAuditCompletion([a0,a1,b0],{...args,remainingBlocks:3}),undefined)
 assert.equal(priceAuditCompletion([a0,{...a1,outcome:'unresolved',after:undefined},b0],args),undefined)
 assert.equal(priceAuditCompletion([a0,a1,b0,{...a0,sourceKey:'c',identity:'unresolved',outcome:'unresolved',after:undefined}],args),undefined)
})

test('probe continuation requires exact same-run audit coverage of every retained attempt',()=>{
 const axes=recommendationUtilityAxes(),positions=[.2,.8],durations=[1,1],tuning=[[.5],[2]]
 const geometry=JSON.stringify([positions,durations,...tuning])
 const g0=JSON.stringify([positions,durations,2,0,tuning]),g1=JSON.stringify([positions,durations,1,1])
 const point=(responseFingerprint,mean=90,videoRate=4)=>({responseFingerprint,mean,p5:80,videoRate})
 const row=(sourceKey,identity,extra={})=>({sourceKey,identity,runIdentity:sourceKey,candidateKey:'x',lane:'gpu',
  auditScope:'scope',commandFingerprint:'command',geometry,responseFingerprint:'t',costSeconds:2,maximumVideoRate:8,...extra})
 const a=row('a','p1'),b=row('b','p2')
 const audit=(probe,identity,g,before,after,costSeconds,extra={})=>({...probe,identity,geometry:g,before,after,costSeconds,
  nominationResponseFingerprint:probe.responseFingerprint,outcome:'completed',...extra})
 const t=point('t'),m=point('m',91),z=point('z',92,2)
 const a0=audit(a,'a0',g0,t,m,3),a1=audit(a,'a1',g1,m,z,4),b0=audit(b,'b0',g0,t,undefined,1,{outcome:'rejected'})
 const calls=[],args={sourceKey:'current',candidateKey:'x',lane:'gpu',geometry,remainingBlocks:2,terminal:[],
  sourceBytes:1000,durationSeconds:100,retainedRate:2,terminalPrice:s=>{
   calls.push(s);return {key:'x',status:'priced',axes,expectedTerminalUtility:.4,estimatedAttemptCostSeconds:5}}}
 const result=priceProbeAuditCompletion([a,b],[a0,a1,b0],args)
 assert.equal(result.costSeconds,6);assert.equal(result.sources,2)
 assert.deepEqual(calls,[{quality:{mean:92,p5:80},projectedBytes:400,excludedSource:'a'}])
 assert.equal(result.scenarios[1].terminal.length,0)
 assert.equal(priceProbeAuditCompletion([a,b],[a0,{...a1,runIdentity:'other'},b0],args),undefined)
 assert.equal(priceProbeAuditCompletion([a,b,row('c','p3',{responseFingerprint:undefined})],[a0,a1,b0],args),undefined)
 assert.equal(priceProbeAuditCompletion([a,b],[a0,a1],args),undefined)
 assert.equal(priceProbeAuditCompletion([a,b],[{...a0,nominationResponseFingerprint:'refined'},a1,b0],args),undefined)
 assert.equal(priceProbeAuditCompletion([a,b],[{...a0,nominationResponseFingerprint:undefined},a1,b0],args),undefined)
 assert.equal(priceProbeAuditCompletion([a,b],[a0,a1,b0],{...args,terminalPrice:()=>undefined}),undefined)
})

test('refinement continuation binds the actual nomination and charges the full observed audit suffix',()=>{
 const axes=recommendationUtilityAxes(),positions=[.2,.8],durations=[1,1],tuning=[[.5],[2]]
 const auditGeometry=JSON.stringify([positions,durations,...tuning]),geometry=JSON.stringify(['context',auditGeometry])
 const g0=JSON.stringify([positions,durations,2,0,tuning]),g1=JSON.stringify([positions,durations,1,1])
 const point=(responseFingerprint,mean=90,videoRate=4)=>({responseFingerprint,mean,p5:80,videoRate})
 const before=point('t'),refined=point('r',91),mid=point('m',91),end=point('z',92,2)
 const row=(sourceKey,identity,extra={})=>({sourceKey,identity,runIdentity:sourceKey,candidateKey:'x',lane:'gpu',
  auditScope:'scope',commandFingerprint:'command',geometry,anchorResponseFingerprint:'t',
  before,after:refined,costSeconds:2,outcome:'completed',...extra})
 const a=row('a','r1'),b=row('b','r2')
 const audit=(r,identity,g,before,after,costSeconds,extra={})=>({...r,identity,geometry:g,before,after,costSeconds,
  nominationResponseFingerprint:'r',...extra})
 const a0=audit(a,'a0',g0,before,mid,3),a1=audit(a,'a1',g1,mid,end,4)
 const b0=audit(b,'b0',g0,before,undefined,1,{outcome:'rejected'})
 const calls=[],args={sourceKey:'current',candidateKey:'x',lane:'gpu',geometry,auditGeometry,remainingBlocks:2,
  prefix:before,terminal:[],sourceBytes:1000,durationSeconds:100,retainedRate:1,terminalPrice:s=>{
   calls.push(s);return {key:'x',status:'priced',axes,expectedTerminalUtility:.4,estimatedAttemptCostSeconds:5}}}
 const result=priceRefinementAuditCompletion([a,b],[a0,a1,b0],args)
 assert.equal(result.costSeconds,6);assert.equal(result.sources,2)
 assert.equal(result.evidence,'same-run-refinement-and-audit-suffix')
 assert.deepEqual(calls,[{quality:{mean:92,p5:80},projectedBytes:300,excludedSource:'a'}])
 assert.equal(result.scenarios[1].terminal.length,0)
 assert.equal(priceRefinementAuditCompletion([a,b],[{...a0,nominationResponseFingerprint:'later'},a1,b0],args),undefined)
 assert.equal(priceRefinementAuditCompletion([a,b],[a0,{...a1,runIdentity:'another'},b0],args),undefined)
 assert.equal(priceRefinementAuditCompletion([a,b,row('c','r3',{after:undefined,outcome:'unresolved'})],[a0,a1,b0],args),undefined)
 assert.equal(priceRefinementAuditCompletion([a,b],[a0,b0],args),undefined)
})

test('joint audit continuation retains correlated outcomes and prices elapsed batch time once',()=>{
 const axes=recommendationUtilityAxes(),point=(mean=90,videoRate=4)=>({mean,p5:80,videoRate})
 const members=[{key:'x',lane:'gpu0',prefix:point()},{key:'y',lane:'gpu1',prefix:point()}]
 const reveal=(i,outcome)=>({key:members[i].key,lane:members[i].lane,before:point(),
  outcome,...(outcome==='completed'?{after:point(92,2)}:{})})
 const row=(sourceKey,identity,costSeconds,members)=>({sourceKey,identity,costSeconds,geometry:'joint',members})
 const a=row('a','1',3,[reveal(0,'completed'),reveal(1,'rejected')])
 const b=row('b','2',5,[reveal(0,'rejected'),reveal(1,'completed')])
 const calls=[],args={sourceKey:'current',members,geometry:'joint',terminal:[],sourceBytes:1000,durationSeconds:100,
  retainedRate:1,terminalPrice:s=>{calls.push(s);return {key:s.key,status:'priced',axes,expectedTerminalUtility:.4,estimatedAttemptCostSeconds:5}}}
 const action=priceJointAuditReveal([a,b],args)
 assert.equal(action.costSeconds,4);assert.equal(action.sources,2)
 assert.deepEqual(action.scenarios.map(s=>s.terminal.map(t=>t.key)),[['x'],['y']])
 assert.deepEqual(calls.map(s=>s.excludedSource),['a','b'])
 assert.equal(calls[0].projectedBytes,300)
 assert.equal(priceJointAuditReveal([a],args),undefined)
 assert.equal(priceJointAuditReveal([a,b,row('c','3',1,[reveal(0,'unresolved'),reveal(1,'completed')])],args),undefined)
 assert.equal(priceJointAuditReveal([a,{...b,members:[...b.members].reverse()}],args),undefined)
 assert.equal(priceJointAuditReveal([a,b],{...args,terminalPrice:()=>undefined}),undefined)
 const result=evaluateOutputContinuation({terminal:[],measurements:[action],axes,opportunityRate:.01})
 assert.equal(result.best.costSeconds,9);assert.equal(result.best.continuationCostSeconds,5)
})

test('joint audit completion follows exact same-run suffixes and surviving coordinates',()=>{
 const axes=recommendationUtilityAxes(),point=(responseFingerprint,mean=90,videoRate=4)=>({responseFingerprint,mean,p5:80,videoRate})
 const members=[{key:'x',lane:'gpu0',prefix:point('tx')},{key:'y',lane:'gpu1',prefix:point('ty')}]
 const g0=JSON.stringify([[.2,.8],[1,1],[2,2],0]),g1=JSON.stringify([[.2,.8],[1,1],[1],1])
 const entry=(i,before,after,outcome='completed')=>({key:members[i].key,lane:members[i].lane,
  commandFingerprint:'command'+i,before,after,outcome})
 const row=(sourceKey,identity,geometry,costSeconds,members)=>({sourceKey,identity,geometry,costSeconds,members,
  runIdentity:sourceKey,auditScope:'audit'})
 const a0=row('a','a0',g0,3,[entry(0,point('tx'),point('ax',91)),entry(1,point('ty'),undefined,'rejected')])
 const a1=row('a','a1',g1,2,[entry(0,point('ax',91),point('zx',92,2))])
 const b0=row('b','b0',g0,1,[entry(0,point('tx'),undefined,'rejected'),entry(1,point('ty'),undefined,'rejected')])
 const args={sourceKey:'current',members,geometry:g0,remainingBlocks:2,terminal:[],sourceBytes:1000,durationSeconds:100,
  retainedRate:1,terminalPrice:s=>({key:s.key,status:'priced',axes,expectedTerminalUtility:.4,estimatedAttemptCostSeconds:5})}
 const action=priceJointAuditReveal([a0,a1,b0],args)
 assert.equal(action.costSeconds,3);assert.equal(action.sources,2);assert.equal(action.remainingBlocks,2)
 assert.deepEqual(action.scenarios.map(s=>s.terminal.map(t=>t.key)),[['x'],[]])
 assert.equal(action.evidence,'observed-joint-audit-suffix')
 assert.equal(priceJointAuditReveal([a0,b0],args),undefined)
 assert.equal(priceJointAuditReveal([a0,{...a1,runIdentity:'other'},b0],args),undefined)
 assert.equal(priceJointAuditReveal([a0,{...a1,members:[{...a1.members[0],before:point('wrong',91)}]},b0],args),undefined)
 assert.equal(priceJointAuditReveal([a0,a1,{...a1,identity:'ambiguous'},b0],args),undefined)
 assert.equal(priceJointAuditReveal([a0,{...a1,members:[{...a1.members[0],outcome:'unresolved',after:undefined}]},b0],args),undefined)
})

test('opportunity estimates share the median primitive but keep objective-specific signed aggregation',()=>{
 const axes=recommendationUtilityAxes()
 const reveal=(sourceKey,identity,before,after)=>({sourceKey,identity,costSeconds:1,valuation:{axes,before,after}})
 const history=[reveal('a','1',0,.5),reveal('b','2',.3,0)]
 const output=estimateOutputOpportunityRate(history,{sourceKey:'current',axes})
 assert.ok(Math.abs(output.rate-.1)<1e-12)
 const receipts=history.map(r=>({phase:'recommendation-search',gainPerSecond:r.valuation.after-r.valuation.before}))
 const set=estimateTitleMarginalUtilityRate([],receipts.map((r,i)=>({sourceKey:String(i),complete:true,receipts:[r]})),'recommendation-search')
 assert.equal(set.rate,.25)
 assert.equal(estimateMarginalUtilityRate([{phase:'recommendation-search',gainPerSecond:Number.MAX_VALUE},
  {phase:'recommendation-search',gainPerSecond:Number.MAX_VALUE}],'recommendation-search').rate,Number.MAX_VALUE)
})

test('successful refinement reuses the existing paired receipt and repeated runs do not inflate pair support',()=>{
 const before={responseFingerprint:'b',mean:90,p5:80,videoRate:4},after={...before,responseFingerprint:'r'}
 const paired={identity:'pair-run',sourceKey:'s',candidateKey:'x',geometry:'nested',pair:{refinedWallMs:2000},
  lineage:{baselineResponseFingerprint:'b',refinedResponseFingerprint:'r',anchorResponseFingerprint:'a',commandFingerprint:'c'},
  continuation:{pairIdentity:'pair',runIdentity:'run',lane:'gpu',auditScope:'audit',geometry:'g',before,after}}
 const unresolved={identity:'unresolved',sourceKey:'s',candidateKey:'x',runIdentity:'other',geometry:'g',before,outcome:'unresolved'}
 const result=refinementContinuationHistory([paired],[unresolved])
 assert.equal(result.length,2)
 assert.deepEqual(result[0],{identity:'pair-run',sourceKey:'s',candidateKey:'x',runIdentity:'run',lane:'gpu',auditScope:'audit',
  geometry:'g',commandFingerprint:'c',anchorResponseFingerprint:'a',before,after,outcome:'completed',costSeconds:2})
 assert.equal(result[1],unresolved)
 assert.deepEqual(refinementContinuationHistory([{...paired,continuation:undefined}],[]),[])
 const old={...paired,identity:'pair',continuation:undefined}
 const other={...old,identity:'other',sourceKey:'other'}
 const repeat={...old,identity:'pair-new',pairIdentity:'pair'}
 const history=historicalFidelityPairs([repeat,paired,old,other],{sourceKey:'target',candidateKey:'x',geometry:'nested'})
 assert.equal(history.length,2)
 assert.deepEqual(history.map(x=>x.scenarioWeight),[1,1])
})

test('progressive audit cache reuses pooled frames until a coordinate receives new evidence',async()=>{
 const candidate={encoder:'x265',preset:'medium',quality:20},other={...candidate,quality:30}
 const result=row=>({candidate:row,sample:{vmafScores:[90]}})
 let calls=0
 const pool=blocks=>{calls++;return {...blocks[0].candidate,frames:blocks.length}}
 const cache=createProgressiveAuditReceiptCache(async(row,index)=>({ ...result(row),
  candidate:index===2?{...row,qualityRejectedReason:'quality'}:row}))
 const signal=new AbortController().signal
 await cache.measure(candidate,0,signal)
 const initial=cache.progress(candidate,3,pool)
 assert.equal(initial.pooled.frames,1)
 assert.deepEqual(cache.progress(candidate,3,pool),initial)
 assert.equal(calls,1)
 await cache.measure(other,0,signal)
 assert.deepEqual(cache.progress(candidate,3,pool),initial)
 assert.equal(calls,1)
 await cache.measure(candidate,1,signal)
 assert.equal(cache.progress(candidate,3,pool).pooled.frames,2)
 assert.equal(calls,2)
 assert.equal(cache.progress(candidate,1,pool).pooled.frames,1)
 assert.equal(calls,3)
 assert.equal(cache.progress(candidate,3,pool).pooled.frames,2)
 assert.equal(calls,4)
 assert.equal(cache.progress(candidate,3,()=>undefined).complete,false)
 assert.equal(cache.progress(candidate,3,pool).pooled.frames,2)
 await cache.measure(candidate,2,signal)
 const rejected=cache.progress(candidate,3,pool)
 assert.equal(rejected.rejected,true)
 assert.equal(rejected.complete,false)
 assert.equal(rejected.pooled.frames,2)
 assert.deepEqual(cache.progress(candidate,3,pool),rejected)
 assert.equal(calls,6)
})

test('joint acquisition continuation uses correlated probe/refinement outcomes and counts each later audit dispatch once',()=>{
 const point=(responseFingerprint,mean=90,videoRate=4)=>({responseFingerprint,mean,p5:80,videoRate})
 const plan=[[.2,.8],[1,1]],geometry=JSON.stringify([...plan,'acquisition'])
 const g0=JSON.stringify([...plan,[2,2],0]),g1=JSON.stringify([...plan,[1,1],1])
 const members=[{key:'x',lane:'gpu0',kind:'probe'},{key:'y',lane:'gpu1',kind:'refine',prefix:point('parent')}]
 const common=(sourceKey,identity,geometry,costSeconds,members)=>({sourceKey,identity,geometry,costSeconds,members,runIdentity:sourceKey,auditScope:'scope'})
 const root=source=>({...common(source,source+'root',geometry,2,[
  {key:'x',lane:'gpu0',kind:'probe',commandFingerprint:'cx',anchorResponseFingerprint:'tx',after:point('tx'),outcome:'completed'},
  {key:'y',lane:'gpu1',kind:'refine',commandFingerprint:'cy',anchorResponseFingerprint:'ty',before:point('parent'),after:point('ry'),outcome:'completed'}
 ]),acquisition:true,maximumVideoRate:8})
 const entry=(key,lane,commandFingerprint,before,after,nominationResponseFingerprint)=>({key,lane,commandFingerprint,before,after,
  nominationResponseFingerprint,outcome:'completed'})
 const first=source=>common(source,source+'first',g0,3,[
  entry('x','gpu0','cx',point('tx'),point('mx'),'tx'),entry('y','gpu1','cy',point('ty'),point('my'),'ry')])
 const end=source=>common(source,source+'end',g1,4,[
  entry('x','gpu0','cx',point('mx'),point('zx',92,2)),entry('y','gpu1','cy',point('my'),point('zy',91,3))])
 const history=['a','b'].flatMap(source=>[root(source),first(source),end(source)])
 const args={sourceKey:'current',members,geometry,terminal:[],sourceBytes:1000,durationSeconds:100,retainedRate:2,
  remainingBlocks:2,terminalPrice:s=>({key:s.key,status:'priced',axes:recommendationUtilityAxes(),expectedTerminalUtility:.5,estimatedAttemptCostSeconds:5})}
 const action=priceJointAcquisitionCompletion(history,args)
 assert.equal(action.costSeconds,9);assert.equal(action.sources,2)
 assert.deepEqual(action.scenarios.map(s=>s.terminal.map(t=>t.key)),[['x','y'],['x','y']])
 assert.equal(priceJointAcquisitionCompletion(history.filter(r=>r.identity!=='aend'),args),undefined)
 assert.equal(priceJointAcquisitionCompletion(history.map(r=>r.identity==='afirst'?{...r,members:r.members.map(m=>({...m,nominationResponseFingerprint:'wrong'}))}:r),args),undefined)
 assert.equal(priceJointAcquisitionCompletion([...history,{...end('a'),identity:'ambiguous'}],args),undefined)
 const split=history.flatMap(r=>r.identity==='aend'?r.members.map((m,i)=>({...r,identity:r.identity+i,members:[m],costSeconds:2})):r)
 assert.equal(priceJointAcquisitionCompletion(split,args).costSeconds,9)
 const axes=recommendationUtilityAxes(),auditMembers=first('a').members.map(m=>({key:m.key,lane:m.lane,prefix:m.before}))
 const audit=priceJointAuditReveal(history,{...args,members:auditMembers,geometry:g0})
 const unexpectedCohort=priceJointAcquisitionCompletion(history,{...args,members:members.slice(0,1)})
 assert.equal(unexpectedCohort,undefined)
 const shadow=shadowQualificationChoice({terminal:[],measurements:[
   {...action,kind:'probe'}, {...audit,kind:'audit'}, {key:'unsupported-cohort',kind:'probe'},
 ],axes,opportunityRate:.01,remainingSeconds:30,scope:'nominated-concurrent-subset'})
 assert.equal(shadow.scope,'nominated-concurrent-subset')
 assert.equal(shadow.decision,'audit')
 assert.deepEqual(shadow.priced.map(row=>[row.kind,row.measurementCostSeconds]),[['probe',9],['audit',7]])
 assert.deepEqual(shadow.unpriced,[{kind:'measurement',key:'unsupported-cohort'}])
 assert.equal(shadow.optimalityCertified,false)
 assert.equal(shadow.changesSearch,false)
})

test('conditional continuation chooses a further measurement only after the first reveal',()=>{
 const axes=recommendationUtilityAxes(),p=(key,u,c)=>({key,status:'priced',axes,expectedTerminalUtility:u,estimatedAttemptCostSeconds:c})
 const terminal=[p('old',.3,1)]
 const follow={key:'suffix',costSeconds:2,scenarios:[{weight:1,terminal:[...terminal,p('new',.9,1)]}]}
 const action={key:'reveal',costSeconds:1,scenarios:[
  {weight:1,terminal,measurements:[follow]},
  {weight:1,terminal,measurements:[]}]}
 const result=evaluateOutputContinuation({terminal,measurements:[action],axes,opportunityRate:.05})
 assert.equal(result.best.key,'reveal')
 assert.ok(Math.abs(result.best.utility-.6)<1e-12)
 assert.equal(result.best.costSeconds,3)
 assert.ok(Math.abs(result.best.net-.45)<1e-12)
 const limited=evaluateOutputContinuation({terminal,measurements:[action],axes,opportunityRate:.05,remainingSeconds:3})
 assert.equal(limited.best.key,'old')
 const missing=evaluateOutputContinuation({terminal,axes,opportunityRate:.05,measurements:[
  {...action,scenarios:[{weight:1,terminal,measurements:[{key:'unknown'}]}]}]})
 assert.equal(missing.status,'incomplete')
 assert.deepEqual(missing.unresolved,[{kind:'measurement',key:'reveal'}])
})

test('adaptive audit recourse prices the suffix using other titles rather than the revealed title future',()=>{
 const axes=recommendationUtilityAxes(),point=(responseFingerprint,mean=90,videoRate=4)=>({responseFingerprint,mean,p5:80,videoRate})
 const g0=JSON.stringify([[.2,.8],[1,1],2,0]),g1=JSON.stringify([[.2,.8],[1,1],1,1])
 const members=[{key:'x',lane:'gpu',prefix:point('target')}]
 const row=(sourceKey,identity,geometry,before,after,extra={})=>({sourceKey,identity,geometry,candidateKey:'x',lane:'gpu',
  runIdentity:sourceKey,auditScope:'scope',commandFingerprint:'command',before,after,costSeconds:1,outcome:'completed',...extra})
 const history=['a','b','c'].flatMap((s,i)=>[
  row(s,s+'0',g0,point('t'),point('m',91+i),{nextGeometry:g1}),
  row(s,s+'1',g1,point('m',91+i),point('z',92+i,2))])
 const calls=[],args={sourceKey:'target',members,geometry:g0,remainingBlocks:2,terminal:[],
  sourceBytes:1000,durationSeconds:100,retainedRate:1,terminalPrice:s=>{
   calls.push(s);return {key:s.key,status:'priced',axes,expectedTerminalUtility:.8,estimatedAttemptCostSeconds:1}}}
 const action=priceAdaptiveAuditReveal(history,args)
 assert.equal(action.sources,3);assert.equal(action.costSeconds,1)
 assert.equal(action.scenarios.length,3)
 assert.ok(action.scenarios.every(s=>s.measurements[0].sources===2))
 assert.equal(calls.length,6)
 assert.ok(calls.every(s=>new Set(s.excludedSources).size===2&&s.excludedSources.includes(s.excludedSource)))
 const result=evaluateOutputContinuation({terminal:[],measurements:[action],axes,opportunityRate:.05})
 assert.equal(result.best.key,action.key)
 assert.equal(result.best.costSeconds,3)
 assert.equal(priceAdaptiveAuditReveal(history.filter(r=>r.sourceKey!=='c'),args),undefined)
 assert.equal(priceAdaptiveAuditReveal(history.map(r=>r.identity==='a0'?{...r,nextGeometry:undefined}:r),args),undefined)
})

test('frozen calibration roster automatically assigns disjoint roles independent of order',()=>{
 const key=i=>i.toString(16).padStart(64,'0')
 const sourceKeys=Array.from({length:24},(_,i)=>key(i+1))
 const input={policyScope:key(100),sourceKeys,alpha:.05,trainingCount:3,validationCount:2}
 const plan=assignFullFileCalibrationCohort(input)
 assert.deepEqual(plan,assignFullFileCalibrationCohort({...input,sourceKeys:[...sourceKeys].reverse()}))
 assert.equal(plan.training.length,3);assert.equal(plan.calibration.length,19);assert.equal(plan.validation.length,2)
 assert.equal(new Set([...plan.training,...plan.calibration,...plan.validation]).size,24)
 assert.throws(()=>assignFullFileCalibrationCohort({...input,sourceKeys:sourceKeys.slice(1)}),/Insufficient/)
 assert.throws(()=>assignFullFileCalibrationCohort({...input,sourceKeys:[...sourceKeys,sourceKeys[0]]}),/Invalid/)
})

test('an unpriced optional audit cannot substitute for a declined quality probe',()=>{
 const audit={kind:'qualify',costSeconds:2,evidence:'cold-start-audit-learning'}
 const probe={kind:'probe',costSeconds:5,gainPerSecond:.2}
 const options={probe,cold:[audit]}
 assert.equal(selectRecommendationAction({...options,remainingSeconds:3}),undefined)
 assert.equal(selectRecommendationAction({...options,opportunityRate:.3}),probe)
 assert.equal(selectRecommendationAction({...options,opportunityRate:.1}),probe)
 assert.equal(selectRecommendationAction({...options,remainingSeconds:1}),undefined)
})

test('cold audit reserve preserves a measured per-window overhead floor',()=>{
 const tuning=[{durationSeconds:3},{durationSeconds:3},{durationSeconds:3}]
 assert.equal(coldAuditBlockSeconds(12_000,tuning,1),4)
 assert.equal(coldAuditBlockSeconds(12_000,tuning,6),8)
 assert.equal(coldAuditBlockSeconds(undefined,tuning,1),undefined)
 const roles=[{key:'candidate',candidate:{},nextBlock:2}]
 const result=planProgressiveReserve(roles,Array.from({length:3},()=>({durationSeconds:1})),
   {price:action=>coldAuditBlockSeconds(12_000,tuning,action.window.durationSeconds),coldPreparationMs:0})
 assert.equal(result.blocks,1)
 assert.equal(result.reserveMs,4_000)
})

test('progressive reserve charges remaining blocks and only measured overlap',()=>{
  const a={key:'a',candidate:{gpuId:'a'},nextBlock:1}
  const b={key:'b',candidate:{gpuId:'b'},nextBlock:0}
  const windows=[{durationSeconds:1},{durationSeconds:2}]
  const history=new Map()
  const options={price:action=>action.window.durationSeconds,coldPreparationMs:123,history}
  assert.deepEqual(planProgressiveReserve([a,a,b],windows,options),
    {status:'eligible-finalists',nomineeCount:2,blocks:3,pairs:0,reserveMs:5123})
  history.set('["a","b"]',[{elapsedMs:2500,predictedMaxMs:2000}])
  assert.equal(planProgressiveReserve([a,b],windows,options).reserveMs,3623)
  assert.equal(planProgressiveReserve([],windows,options).reserveMs,0)
  assert.equal(planProgressiveReserve([a],windows,{...options,price:()=>undefined}).status,'unpriced-finalist')
})

test('normal reserve hydration prices only the missing compatible audit block',async()=>{
  const candidate={encoder:'x265',preset:'medium',quality:20}
  const result={candidate,sample:{vmafScores:[90]}}
  const windows=Array.from({length:12},()=>({durationSeconds:1}))
  const reads=[],dispatches=[]
  const cache=createProgressiveAuditReceiptCache(async(row,index)=>{
    dispatches.push(index)
    return {candidate:row,sample:{vmafScores:[90]}}
  },async(_,index)=>{
    reads.push(index)
    return index<11?{result,elapsedMs:10}:undefined
  },blocks=>blocks.length?candidate:undefined)
  await cache.hydratePrefix(candidate,windows.length)
  const progress=cache.progress(candidate,windows.length,blocks=>blocks.length?candidate:undefined)
  assert.equal(progress.nextBlock,11)
  const reserve=planProgressiveReserve([{key:'candidate',candidate,nextBlock:progress.nextBlock}],windows,
    {price:action=>action.window.durationSeconds,coldPreparationMs:0})
  assert.deepEqual(reserve,{status:'eligible-finalists',nomineeCount:1,blocks:1,pairs:0,reserveMs:1_000})
  await cache.hydratePrefix(candidate,windows.length)
  assert.deepEqual(reads,Array.from({length:12},(_,index)=>index))
  const cold=await cache.measure(candidate,11)
  assert.equal(cold.reused,false)
  assert.deepEqual(dispatches,[11])
})

test('recycled reserve does not budget an omitted replacement until the actual audit selector needs it',()=>{
  const basis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',vmafMaximum:100}
  const point=(quality,vmafMean,outputBytes)=>({encoder:'x265',preset:'medium',quality,metricBasis:basis,
    vmafMean,vmafP5:vmafMean-1,outputBytes,sampledDurationSeconds:1,encodingDurationMs:100})
  const incumbent=point(20,99,60), challenger=point(21,98,65)
  const key=candidateEncodingKey(incumbent), challengerKey=candidateEncodingKey(challenger)
  const options={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:10,maximumVideoRate:90,
    candidateKey:candidateEncodingKey,comparable:()=>true}
  const tuningSet=measuredRecommendationSet([incumbent],options)
  const audit=new Map([[key,{complete:true,pooled:incumbent}]])
  const args={keys:[key],nominationCandidates:[incumbent,challenger],tuningSet,options,
    progressForKey:key=>audit.get(key)??{complete:false}}
  assert.equal(progressiveAuditHasPendingWork(args),false)
  assert.equal(progressiveAuditHasPendingWork({...args,keys:[key,challengerKey]}),true)
  audit.set(key,{complete:true,pooled:{...incumbent,outputBytes:105}})
  assert.equal(progressiveAuditHasPendingWork(args),true)
  audit.set(challengerKey,{complete:true,pooled:challenger})
  assert.equal(progressiveAuditHasPendingWork(args),false)
})

test('progressive reserve includes a late replacement catch-up without pricing speculative overlap',()=>{
  const roles=Array.from({length:6},(_,key)=>({key,candidate:{gpuId:'a'},nextBlock:0}))
  const replacement={key:6,candidate:{gpuId:'b'},nextBlock:0}
  const windows=Array.from({length:3},()=>({durationSeconds:1}))
  const options={price:action=>action.key===6?5:7,coldPreparationMs:1_000,history:new Map()}
  assert.equal(planProgressiveReserve(roles,windows,options).reserveMs,127_000)
  const plan=planProgressiveReserve(roles,windows,{...options,replacements:[replacement,replacement,roles[0]]})
  assert.deepEqual(plan,{status:'eligible-finalists',nomineeCount:6,blocks:21,pairs:0,
    replacementCount:1,replacementBlocks:3,reserveMs:142_000})
  assert.equal(planProgressiveReserve(roles,windows,{...options,replacements:[replacement],
    price:action=>action.key===6?undefined:7}).status,'unpriced-finalist')
})


test('prospective audit reserve admits no probe at recorded expansion deadline',()=>{
 const windows=Array.from({length:3},()=>({durationSeconds:1}))
 const roles=[0,1,2].map(i=>({key:'existing-'+i,candidate:{},nextBlock:0,probeMs:131804/3,tuningWindows:windows}))
 const next={key:'possible-new-finalist',candidate:{},nextBlock:0,probeMs:48703,tuningWindows:windows}
 const options={coldPreparationMs:0,price:a=>coldAuditBlockSeconds(a.probeMs,a.tuningWindows,a.window.durationSeconds)}
 const base={roles,prospective:[next],windows,remainingMs:211047,dispatchMs:48703,retainedMs:131804,options}
 const blocked=prospectiveFinalistReserveAdmission(base)
 assert.equal(blocked.status,'defer-to-finalists');assert.equal(blocked.reason,'prospective-audit-reserve-no-fit')
 assert.equal(blocked.plan.blocks,12);assert.ok(Math.abs(blocked.requiredMs-229210)<=1)
 const fits=prospectiveFinalistReserveAdmission({...base,remainingMs:230000})
 assert.equal(fits.status,'admitted');assert.equal(fits.reserveMs,blocked.reserveMs)
 const noExpansion=prospectiveFinalistReserveAdmission({...base,prospective:[roles[0]]})
 assert.equal(noExpansion.status,'admitted');assert.equal(noExpansion.plan.blocks,9)
 assert.equal(prospectiveFinalistReserveAdmission({...base,prospective:[{...next,probeMs:undefined}]}).reason,'unpriced-prospective-audit-or-dispatch')
 assert.equal(prospectiveFinalistReserveAdmission({...base,dispatchMs:undefined}).status,'defer-to-finalists')
 assert.equal(prospectiveFinalistReserveAdmission({...base,remainingMs:180000}).status,'defer-to-finalists')
})

test('prospective expansion preserves a fully cached panel and prices only the new finalist',()=>{
  const windows=Array.from({length:3},()=>({durationSeconds:1}))
  const cached={key:'cached',candidate:{},nextBlock:3,probeMs:1000,tuningWindows:windows}
  const fresh={key:'fresh',candidate:{},nextBlock:0,probeMs:1000,tuningWindows:windows}
  const options={coldPreparationMs:0,price:action=>coldAuditBlockSeconds(action.probeMs,action.tuningWindows,action.window.durationSeconds)}
  const plan=prospectiveFinalistReserveAdmission({roles:[cached],prospective:[fresh],windows,
    remainingMs:2_000,dispatchMs:1_000,retainedMs:0,options})
  assert.equal(plan.plan.status,'eligible-finalists')
  assert.equal(plan.plan.nomineeCount,2)
  assert.equal(plan.plan.blocks,3)
  assert.equal(plan.reserveMs,1_000)
  assert.equal(prospectiveFinalistReserveAdmission({roles:[cached],prospective:[fresh],windows,
    remainingMs:999,dispatchMs:1_000,retainedMs:0,options}).status,'defer-to-finalists')
})


test('ranks priced log survival tails without converting them to an underflowed zero',()=>{
  const lower={kind:'probe',costSeconds:1,logGainPerSecond:-1001}
  const higher={kind:'probe',costSeconds:2,logGainPerSecond:-1000}
  assert.equal(selectRecommendationAction({probe:lower,refinements:[higher]}),higher)
  assert.equal(selectRecommendationAction({probe:lower,refinements:[higher],remainingSeconds:1}),lower)
})

test('prepared space-saver draws exactly match complete anchored selection for winners, losers, ties and lower-only seeds',()=>{
  const high=p('high',.97,.95,.15,2),balanced=p('balanced',.955,.945,.35,.5)
  const tieSavings=-Math.expm1(Math.log1p(-.5)),tieEffort=Math.expm1(Math.log1p(.4))
  const saver={...p('m-saver',.93,.91,tieSavings,tieEffort),spaceSaverOnly:true}
  const other={...p('other-low',.92,.90,.3,.2),spaceSaverOnly:true}
  const bases=[[high,balanced,saver,other],[{...high,savings:tieSavings},balanced,other],[saver,other]]
  const cases=[
    {...p('loser',.94,.92,.4,.1),sd:0},
    {...p('winner',.94,.92,.6,.1),sd:0},
    {...p('tie-better-quality',.94,.92,tieSavings,.1),sd:0},
    {...p('tie-worse-quality',.92,.90,tieSavings,.1),sd:0},
    {...p('a-tie-key',saver.mean,saver.p5,tieSavings,tieEffort),sd:0},
    {...p('z-tie-key',saver.mean,saver.p5,tieSavings,tieEffort),sd:0},
    {...p('new-high',.98,.96,.3,.6),sd:0},
    {...p('mixed-draws',.94,.92,.5,.5),sd:.025},
  ]
  const primaryQualityGate={vmafMean:95,vmafP5:93}
  const spaceSaverAdmission={qualityGate:{vmafMean:90,vmafP5:89},maximumOutputBytes:80}
  for(const points of bases)for(const dimensions of [3,4]){
    const baselinePoints=dimensions===3?points.map(({effort,...point})=>point):points
    const effortReference=dimensions===4?3.5:undefined
    const baseline=selectAnchoredRecommendationSet(baselinePoints,{effortReference}).bounds.at(-1).lower
    for(const c of cases){
      const channels=[{mean:c.mean,sd:c.sd},{mean:c.p5,sd:c.sd},{mean:Math.log1p(-c.savings),sd:c.sd},
        ...(dimensions===4?[{mean:Math.log1p(c.effort),sd:c.sd}]:[])]
      const integration={channels,correlation: Array.from({length:dimensions},(_,i)=>Array.from({length:dimensions},(_,j)=>i===j?1:0)),
        integrationMethod:'monte-carlo',sampleCount:c.sd?257:8,randomSeed:'prepared-mixed-tier-parity'}
      const actual=evaluateJointPosteriorHypervolumePayoff({baselinePoints,candidateKey:c.key,effortReference,
        sourceBytes:100,primaryQualityGate,spaceSaverAdmission,axes:dimensions===4?['mean','p5','log-rate','log1p-effort']:['mean','p5','log-rate'],...integration})
      // Independently integrate the identical draws using the existing complete
      // measured-domain selector (the production reference, not new math).
      const expected=evaluateJointGaussianPayoff({...integration,trackMeaningful:true,payoff:([mean,p5,logRate,logEffort])=>{
        const savings=-Math.expm1(logRate),effort=dimensions===4?Math.expm1(logEffort):undefined
        if(![mean,p5].every(v=>Number.isFinite(v)&&v>=0&&v<=1)||!Number.isFinite(savings)||savings<=0||savings>1||
          dimensions===4&&!(Number.isFinite(effort)&&effort>0))return undefined
        const highTier=mean*100>=primaryQualityGate.vmafMean&&p5*100>=primaryQualityGate.vmafP5
        if(!highTier&&(mean*100<spaceSaverAdmission.qualityGate.vmafMean||p5*100<spaceSaverAdmission.qualityGate.vmafP5||
          (1-savings)*100>spaceSaverAdmission.maximumOutputBytes))return undefined
        const candidate={key:c.key,mean,p5,savings,...(!highTier?{spaceSaverOnly:true}:{}),...(dimensions===4?{effort}:{})}
        const signed=selectAnchoredRecommendationSet([...baselinePoints,candidate],{effortReference}).bounds.at(-1).lower-baseline
        return {gain:signed,meaningful:signed>0}
      }})
      const context=JSON.stringify({keys:points.map(p=>p.key),dimensions,candidate:c.key})
      assert.equal(actual?.baselineAnchoredHypervolume,baseline,context)
      assert.equal(actual?.feasibleProbability,expected?.feasibleProbability,context)
      assert.equal(actual?.expectedRawGain,expected?.expectedMeaningfulGain,context)
      assert.equal(actual?.expectedSignedRawGain,expected?.expectedRawGain,context)
      assert.equal(actual?.monteCarloStandardError.rawGain,expected?.monteCarloStandardError.meaningfulGain,context)
      assert.equal(actual?.monteCarloStandardError.signedRawGain,expected?.monteCarloStandardError.rawGain,context)
    }
  }
})
