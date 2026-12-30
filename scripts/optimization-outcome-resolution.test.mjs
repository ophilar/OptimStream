import assert from 'node:assert/strict'
import test from 'node:test'
import { withPolicy } from './optimization-replay.mjs'
import { optimizationQualityReviewPolicyFor } from '../src/main/config/OptimizationQualityReviewPolicy.mjs'
import { SDR_VMAF_V1_MODEL, HDR_VMAF_V1_MODEL } from '../src/main/services/OptimizationMetricContract.mjs'
import {
  createOptimizationOutcomeResolution,
  describeQualityOutcomeTopology,
  meaningfulSavingsDifference,
  meaningfulEncodeTimeDifference,
  meaningfulQualityDifference,
  materiallyImprovesOutcome,
} from '../src/main/services/OptimizationOutcomeResolution.mjs'
import { collapseEquivalentRecommendationPoints, compareOutcomeResolutionSensitivity, measuredRecommendationSet, measuredRecommendationPoints, selectRecommendationPointSet, selectAnchoredRecommendationSet } from '../src/main/services/OptimStreamRecommendationSet.mjs'

const resolution = createOptimizationOutcomeResolution({
  policy: {
    qualityMean: 1,
    qualityP5: 1,
    savingsAbsoluteBytes: 10,
    savingsRelative: .02,
    encodeTimeAbsoluteSeconds: 1,
    encodeTimeRelative: .1,
    policyId: 'tier-balanced-v1',
  },
  sourceBytes: 1000,
  sourceDurationSeconds: 10,
})

test('resolution requires an explicit topology policy and uses both size units', () => {
  assert.equal(meaningfulQualityDifference({ beforeMean: 95, afterMean: 95.5, beforeP5: 90, afterP5: 90.5, resolution }), false)
  assert.equal(meaningfulQualityDifference({ beforeMean: 95, afterMean: 96, beforeP5: 90, afterP5: 90, resolution }), true)
  assert.equal(meaningfulSavingsDifference({ beforeBytes: 1000, afterBytes: 985, sourceBytes: 1000, resolution }), false)
  assert.equal(meaningfulSavingsDifference({ beforeBytes: 1000, afterBytes: 970, sourceBytes: 1000, resolution }), true)
  assert.throws(() => createOptimizationOutcomeResolution({ qualityMean: 1, qualityP5: 1, sourceBytes: 1000, sourceDurationSeconds: 10 }), /policy id/i)
})

test('material improvement is directed, not merely a symmetric distance', () => {
  const incumbent = { mean: 95, p5: 90, outputBytes: 500, effortSeconds: 10 }
  assert.equal(materiallyImprovesOutcome(
    { mean: 95, p5: 90, outputBytes: 520, effortSeconds: 12 }, incumbent, resolution), false)
  assert.equal(materiallyImprovesOutcome(
    { mean: 96, p5: 90, outputBytes: 520, effortSeconds: 12 }, incumbent, resolution), true)
  assert.equal(materiallyImprovesOutcome(
    { mean: 95, p5: 90, outputBytes: 480, effortSeconds: 12 }, incumbent, resolution), true)
})

test('symmetric practical neighborhoods do not merge transitively', () => {
  const options = { sourceBytes: 1000, durationSeconds: 10, outcomeResolution: resolution }
  const points = [
    { key: 'a', mean: .95, p5: .90, savings: .20, effort: 1 },
    { key: 'b', mean: .957, p5: .907, savings: .201, effort: 1.01 },
    { key: 'c', mean: .964, p5: .914, savings: .202, effort: 1.02 },
  ]
  const result = collapseEquivalentRecommendationPoints(points, options)
  assert.deepEqual(result.map(row => row.key), ['a', 'c'])
})

test('unknown size or time does not imply neighborhood equality; known dominance outranks key order',()=>{
  const points=[
    {key:'a',mean:.95,p5:.90,savings:.2,effort:1.01},
    {key:'z',mean:.952,p5:.902,savings:.201,effort:1},
  ]
  const options={sourceBytes:1000,durationSeconds:10,outcomeResolution:resolution}
  const halfPolicy={...resolution,savingsRelative:undefined}
  assert.equal(collapseEquivalentRecommendationPoints(points,{...options,outcomeResolution:halfPolicy}),points)
  const missingEffort=[points[0],{...points[1],effort:undefined}]
  assert.equal(collapseEquivalentRecommendationPoints(missingEffort,options),missingEffort)
  assert.deepEqual(collapseEquivalentRecommendationPoints(points,options).map(row=>row.key),['z'])
  for(const [beforeSeconds,afterSeconds] of [[20,17.2],[17.2,20]]){
    assert.equal(meaningfulEncodeTimeDifference({beforeSeconds,afterSeconds,
      resolution:{...resolution,encodeTimeRelative:.15}}),true)
  }
})

test('observed and neighborhood hypervolumes share one frozen box',()=>{
  const rows=[
    {id:'a',vmafMean:95,vmafP5:90,outputBytes:80,encodingDurationMs:1000,sampledDurationSeconds:1},
    {id:'b',vmafMean:95,vmafP5:90,outputBytes:80,encodingDurationMs:1050,sampledDurationSeconds:1},
    {id:'c',vmafMean:90,vmafP5:89,outputBytes:50,encodingDurationMs:500,sampledDurationSeconds:1},
  ]
  const options={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:0,maximumVideoRate:100,
    comparable:()=>true,candidateKey:r=>r.id}
  const raw=measuredRecommendationSet(rows,options)
  const compact=measuredRecommendationSet(rows,{...options,outcomeResolution:resolution})
  const expected=selectAnchoredRecommendationSet([
    {key:'a',mean:.95,p5:.90,savings:.2,effort:1},
    {key:'c',mean:.90,p5:.89,savings:.5,effort:.5},
  ],{effortReference:raw.effortReference})
  assert.equal(raw.meaningfulAnchoredHypervolume,undefined)
  assert.equal(raw.neighborhoodRepresentativeCount,undefined)
  assert.equal(compact.effortReference,raw.effortReference)
  assert.equal(compact.rawAnchoredHypervolume,raw.rawAnchoredHypervolume)
  assert.ok(Math.abs(compact.meaningfulAnchoredHypervolume-expected.bounds.at(-1).lower)<=Number.EPSILON)
  assert.equal(compact.neighborhoodRepresentativeCount,2)
  const projected=measuredRecommendationPoints(rows,options)
  const original=structuredClone(projected)
  const preferredKeysByCardinality=compact.bounds.map(bound=>bound.keys)
  for(const selectionOptions of [options,{...options,outcomeResolution:resolution},
    {...options,outcomeResolution:resolution,effortReference:raw.effortReference,preferredKeysByCardinality}]){
    assert.deepEqual(selectRecommendationPointSet(projected,selectionOptions),measuredRecommendationSet(rows,selectionOptions))
  }
  assert.deepEqual(projected,original)
})

test('YAML near-quality neighbors are diagnostic while raw size and effort tradeoffs remain distinct', () => {
  const review = optimizationQualityReviewPolicyFor(SDR_VMAF_V1_MODEL)
  const rows = [
    {id:'a',vmafMean:95,vmafP5:90,outputBytes:80,encodingDurationMs:500,sampledDurationSeconds:1},
    {id:'b',vmafMean:94.8,vmafP5:90.1,outputBytes:50,encodingDurationMs:900,sampledDurationSeconds:1},
    {id:'c',vmafMean:97.5,vmafP5:91,outputBytes:92,encodingDurationMs:1300,sampledDurationSeconds:1},
  ]
  const options={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:0,maximumVideoRate:100,
    comparable:()=>true,candidateKey:r=>r.id}
  const raw=measuredRecommendationSet(rows,options)
  const report=describeQualityOutcomeTopology(rows.map(row=>({mean:row.vmafMean,p5:row.vmafP5})),review)
  assert.deepEqual(report.meanBands,{'low-priority':1,'inspect-scenes':2})
  assert.deepEqual(report.p5Bands,{'low-priority':1,inconclusive:2})
  assert.equal(report.nearPairs,1)
  assert.equal(report.changesRawFrontier,false)
  assert.equal(report.savingsMateriality,'unresolved')
  assert.equal(report.encodeTimeMateriality,'unresolved')
  assert.equal(describeQualityOutcomeTopology([],optimizationQualityReviewPolicyFor(HDR_VMAF_V1_MODEL)),undefined)
  const qualityOnly=createOptimizationOutcomeResolution({sourceBytes:1000,sourceDurationSeconds:10,policy:{
    policyId:'quality-only-diagnostic-fixture', qualityMean:review.bands.lowPriorityBelow,qualityP5:review.bands.lowPriorityBelow,
  }})
  assert.deepEqual(measuredRecommendationSet(rows,{...options,outcomeResolution:qualityOnly}),raw)
  assert.deepEqual(raw.axes,['mean','p5','savings','encode-effort'])
  assert.deepEqual([...raw.keys].sort(),['a','b','c'])
  assert.ok(raw.rawAnchoredHypervolume>0)
  assert.equal(raw.meaningfulAnchoredHypervolume,undefined)
})

test('resolution sensitivity reuses one raw archive and frozen geometry',()=>{
  const rows=[
    {id:'a',vmafMean:95,vmafP5:90,outputBytes:80,encodingDurationMs:1000,sampledDurationSeconds:1},
    {id:'b',vmafMean:94,vmafP5:89,outputBytes:70,encodingDurationMs:900,sampledDurationSeconds:1},
  ]
  const options={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:0,maximumVideoRate:100,
    comparable:()=>true,candidateKey:r=>r.id}
  const result=compareOutcomeResolutionSensitivity(rows,options,[resolution,{...resolution,policyId:'tier-balanced-v2',qualityMean:2,qualityP5:2}])
  assert.equal(result.length,2)
  assert.equal(result[0].rawAnchoredHypervolume,result[1].rawAnchoredHypervolume)
  assert.equal(result[0].effortReference,result[1].effortReference)
})

test('the same marginal forecasts can imply different joint material gains',()=>{
  // Neither case is an independence assumption: each list consists of two
  // equally likely joint outcomes, with the same separate marginals.
  const aligned=[{gain:.4,material:true},{gain:0,material:false}]
  const opposed=[{gain:.4,material:false},{gain:0,material:true}]
  const joint=rows=>rows.reduce((acc,row)=>acc+(row.material?row.gain:0),0)/rows.length
  const product=rows=>rows.reduce((acc,row)=>acc+row.gain,0)/rows.length*
    rows.filter(row=>row.material).length/rows.length
  assert.equal(product(aligned),.1)
  assert.equal(product(opposed),.1)
  assert.equal(joint(aligned),.2)
  assert.equal(joint(opposed),0)
})

test('native anchored decisions distinguish unpriced materiality, positive estimates, and exploration-only fallback',async()=>{
 await withPolicy(async(policy,_measurement,_encoder,_modules,solver)=>{
  const catalogue=Array.from({length:15},(_,i)=>({encoder:'x265',preset:'medium',quality:16+i,measuredBitDepth:10}))
  const measurements=[[16,102,99,98,500],[20,83,97,94,420],[24,64,94,90,250],[28,42,88,82,100]].map(
    ([quality,outputBytes,vmafMean,vmafP5,encodingDurationMs])=>({...catalogue.find(row=>row.quality===quality),
      outputBytes,vmafMean,vmafP5,encodingDurationMs,sampledDurationSeconds:1,cambiMean:0,incompleteMeasurement:false}))
  const attempted=new Set(measurements.map(policy.candidateEncodingKey))
  const get=async outcomeResolution=>{
   let decision
   const point=await solver.createOptimizationSolver('anchored-replacement-experimental').nextProbe(undefined,{
    catalogue,measurements,attempted,profile:'balanced',maximumOutputBytesPerSecond:90,probeOptions:{
     probeWallMs:new Map(measurements.map(row=>[policy.candidateEncodingKey(row),400])),
     feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
       recommendationSource:{sourceRate:100,retainedRate:10},
       economics:{sourceDurationSeconds:10,bytesPerComputeSecond:0},outcomeResolution,activateStopping:false},
     onDecision:value=>{decision=value}}})
   return {point,decision}
  }
  const baseline=await get()
  const partial=await get({...resolution,encodeTimeAbsoluteSeconds:undefined})
  assert.equal(baseline.decision.prediction.materialImprovementProbability,undefined)
  assert.ok(partial.decision.prediction.materialImprovementProbability>=0)
  assert.equal(partial.decision.prediction.materialGainBasis,'quality-topology-frechet-lower-bound')
  assert.equal(partial.decision.prediction.materialProbabilityRange,undefined)
  assert.equal(partial.decision.prediction.explorationOnly,undefined)
  assert.deepEqual(partial.point,baseline.point)
  assert.equal(partial.decision.priority,baseline.decision.priority)
  const permissive=await get({...resolution,qualityMean:.1,qualityP5:.1,savingsAbsoluteBytes:1,savingsRelative:.001,
    encodeTimeAbsoluteSeconds:.1,encodeTimeRelative:.01})
  assert.ok(permissive.decision.exploration.positiveGainFraction>=0)
  assert.equal(permissive.decision.prediction.materialGainBasis,'joint-hypervolume-frechet-lower-bound')
  assert.ok(permissive.decision.exploration.largestExpectedGainPerSecond>=0)
  const impossibleResourceTarget=await get({...resolution,qualityMean:.1,qualityP5:.1,savingsAbsoluteBytes:10000,
    savingsRelative:.001,encodeTimeAbsoluteSeconds:.1,encodeTimeRelative:.01})
  assert.equal(impossibleResourceTarget.decision.prediction.materialImprovementProbability,0)
  assert.deepEqual(impossibleResourceTarget.decision.prediction.materialProbabilityRange,[0,0])
  const strict=await get({...resolution,qualityMean:30,qualityP5:30,savingsAbsoluteBytes:500,savingsRelative:.5,
    encodeTimeAbsoluteSeconds:30,encodeTimeRelative:.9})
  assert.ok(Number.isFinite(strict.point.quality))
  assert.equal(strict.decision.prediction.materialImprovementProbability,0)
  assert.equal(strict.decision.prediction.explorationOnly,true)
  assert.ok(strict.decision.prediction.materialImprovementProbability>=0)
  assert.ok(strict.decision.priority>=0)
 })
})
