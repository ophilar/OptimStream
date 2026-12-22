import { test } from 'node:test'
import assert from 'node:assert/strict'
import { replayConvergenceShadow, shadowConvergenceDecision } from './optimstream-convergence-shadow.mjs'
import { acquisitionDecisionProgress, continuationEconomicsProgress, summarizeConvergenceDiagnostics } from './optimization-measure-synthetic.mjs'

const basis = () => ({phase:'acquisition-decision', acquisitionScope:'unrestricted',
  continuation:{frozenAxes:['mean','p5','savings','encode-effort'], effortReference:2, projectionMatches:true,
    utilityBasis:'model-estimated-utility', utilityUnits:'normalized-recommendation-set-utility',
    optimisticRemainingUtility:.01, opportunity:{ratePerSecond:.02},
    domains:['probe','fidelity','qualification','concurrent','model-refinement'].map((kind,i)=>({
      kind,complete:true,pending:i?0:1,priced:i?0:1,minimumCostSeconds:i?null:1})),
  }})
const fullAudit = {independent:true,plannedBlocks:3,completedBlocks:3}

test('shadow admits only fully priced fixed-anchor bound and distinguishes funded audit hand-off',()=>{
  const e=basis()
  assert.equal(shadowConvergenceDecision(e,1000).state,'unresolved')
  assert.equal(shadowConvergenceDecision({...e,shadowAuditState:fullAudit},1000).state,'would-stop')
  const reserve={...fullAudit,completedBlocks:2,reserveMs:50,remainingMs:50}
  assert.equal(shadowConvergenceDecision({...e,shadowAuditState:reserve},1000).state,'would-yield-to-funded-audit')
  assert.equal(shadowConvergenceDecision({...e,shadowAuditState:{...reserve,remainingMs:49}},1000).state,'unresolved')
  assert.equal(shadowConvergenceDecision({...e,shadowAuditState:{...fullAudit,adaptiveExposure:true}},1000).state,'unresolved')
})

test('a flat prefix cannot turn a covered-looking shortlist with later gains into a stop',()=>{
  for (const mutate of [
    e=>{e.acquisitionScope='control-contrast'},
    e=>{e.continuation.domains[0].priced=0},
    e=>{e.continuation.optimisticRemainingUtility=null},
    e=>{e.continuation.projectionMatches=false},
    e=>{e.continuation.effortReference=null},
    e=>{e.continuation.domains[2].complete=false},
  ]){
    const e=basis(); mutate(e)
    e.shadowAuditState=fullAudit
    e.marginalUtility=[0,0,0,.05]
    assert.equal(shadowConvergenceDecision(e,1000).state,'unresolved')
  }
})

test('a positive next forecast under the same projection cannot contradict a stop bound silently',()=>{
  const e=basis()
  e.shadowAuditState=fullAudit
  e.auditAcquisition={selected:{kind:'probe'},probe:{gainPerSecond:.03,costSeconds:1},opportunityRate:.02}
  const result=shadowConvergenceDecision(e,1000)
  assert.equal(result.state,'continue')
  assert(result.blockers.includes('probe-gain-exceeds-reported-upper-bound'))
})

test('continued exploration and terminal qualification are reported without hindsight',()=>{
  const e=basis()
  e.acquisitionScope='control-contrast'
  e.auditAcquisition={selected:{kind:'probe'},probe:{gainPerSecond:.003,costSeconds:10},opportunityRate:0}
  const result=replayConvergenceShadow({sourceBytes:1000,catalogueCoverage:{stop:'measurement-deadline'},
    finalistValidation:{...fullAudit,plan:{independent:true}},
    terminalAuditShadow:[
      {kind:'joint-audit-reveal',measurementPriced:false},
      {kind:'probe-audit-completion',continuation:{objective:'single-verified-output',actions:[{kind:'measurement',incrementalNet:.01}]}},
      {kind:'probe-audit-completion',continuation:{objective:'single-verified-output',actions:[{kind:'measurement',incrementalNet:-.01}]}},
      {kind:'probe-audit-completion',continuation:{objective:'single-verified-output'}},
    ]},[e])
  assert.equal(result.terminal.state,'deadline')
  assert.equal(result.terminal.audit,'complete-independent')
  assert.equal(result.lastDecision.state,'continue')
  assert.equal(result.lastDecision.auditAtDecision,'unknown-or-unfunded')
  assert.equal(result.latestUnrestricted,null)
  assert.deepEqual(result.probeToVerifiedOutput,{records:3,valuable:1,nonpositive:1,unpriced:1,unresolved:0})
  assert.deepEqual(result.auditOnlyEvidence,{records:1,unpriced:1})
  assert.equal(result.changesSearch,false)
})

test('live convergence diagnostics preserve anchored progress and unresolved coverage',()=>{
  const diagnostics=summarizeConvergenceDiagnostics({
    recommendationSet:{bounds:[{lower:.31,upper:.47,gap:.16}]},
    decision:{priority:.02,expectedProbeMs:5000,exploration:{positiveGainFraction:.25}},
    measuredCount:4,attemptedCount:7,unsupportedCount:1,unresolvedCount:2,
  })
  assert.deepEqual(diagnostics,{anchoredHypervolume:.31,rawAnchoredHypervolume:.31,meaningfulAnchoredHypervolume:null,
    anchoredHypervolumeProjection:null,anchoredHypervolumeGain:null,
    anchoredHypervolumeUpper:.47,anchoredHypervolumeGap:.16,
    predictedGainPerSecond:.02,predictedProbeCostSeconds:5,predictedGain:.1,meaningfulPredictedGainFraction:null,
    materialGainBasis:'unresolved-joint-outcome',heuristicMaterialPredictedPositiveFraction:null,
    largestPlausibleRemainingGain:null,measuredCount:4,attemptedCount:7,unsupportedCount:1,unresolvedCount:2,neighborhoodRepresentativeCount:null})
  const receipt=continuationEconomicsProgress({economics:null,domains:[],controlContrast:false,qualityDiscovery:false,
    projectionMatches:true,axes:['mean','p5'],effortReference:1,remainingUtility:.2,opportunityRate:.01,valuation:null,convergence:diagnostics})
  assert.deepEqual(receipt.convergence,diagnostics)
  const bound=summarizeConvergenceDiagnostics({decision:{
    prediction:{materialGainBasis:'joint-hypervolume-frechet-lower-bound'},exploration:{positiveGainFraction:.25},
  }})
  assert.equal(bound.materialGainBasis,'joint-hypervolume-frechet-lower-bound')
  assert.equal(bound.heuristicMaterialPredictedPositiveFraction,null)
  assert.equal(bound.meaningfulPredictedGainFraction,null)
})
test('hypervolume gain compares only the same measured projection',()=>{
  const recommendationSet = {axes:['mean','p5','savings'],bounds:[{lower:.2,upper:.4,gap:.2}]}
  const qualityBasis = 'symmetric-filtered'
  const first=summarizeConvergenceDiagnostics({recommendationSet,qualityBasis})
  const previousConvergence={value:first.anchoredHypervolume,projection:first.anchoredHypervolumeProjection}
  assert.deepEqual(first.anchoredHypervolumeProjection,{axes:['mean','p5','savings'],effortReference:null,
    qualityBasis,units:'normalized-anchored-recommendation-hypervolume',basis:'raw'})
  const next={...recommendationSet,bounds:[{lower:.31,upper:.47,gap:.16}]}
  const nextResult=summarizeConvergenceDiagnostics({recommendationSet:next,qualityBasis,previousConvergence})
  assert.ok(Math.abs(nextResult.anchoredHypervolumeGain-.11)<Number.EPSILON*8)
  const four={...next,axes:[...next.axes,'encode-effort'],effortReference:2}
  for(const input of [
    {recommendationSet:four,qualityBasis},
    {recommendationSet:next,qualityBasis:'primary-reference'},
    {recommendationSet:{...next,meaningfulAnchoredHypervolume:.31},qualityBasis},
    {recommendationSet:next},
  ])assert.equal(summarizeConvergenceDiagnostics({...input,previousConvergence}).anchoredHypervolumeGain,null)
  const fourth=summarizeConvergenceDiagnostics({recommendationSet:four,qualityBasis})
  const priorFour={value:fourth.anchoredHypervolume,projection:fourth.anchoredHypervolumeProjection}
  assert.equal(summarizeConvergenceDiagnostics({recommendationSet:{...four,effortReference:3},qualityBasis,previousConvergence:priorFour}).anchoredHypervolumeGain,null)
  assert.equal(summarizeConvergenceDiagnostics({recommendationSet:next,qualityBasis,previousConvergence:priorFour}).anchoredHypervolumeGain,null)
  assert.equal(summarizeConvergenceDiagnostics({recommendationSet:four,qualityBasis,previousConvergence:priorFour}).anchoredHypervolumeGain,0)
})

test('production acquisition event records partial decision-time plan evidence without inventing qualified audit coverage',()=>{
  const e=basis()
  const detail=acquisitionDecisionProgress({acquisitionScope:e.acquisitionScope,continuation:e.continuation,
    auditAcquisition:{selected:{kind:'none'}},auditPlan:{independent:true},plannedBlocksPerCandidate:3,
    reservePlan:{status:'eligible-finalists',blocks:6,reserveMs:50},retainedReserveMs:50,remainingMs:100})
  assert.deepEqual(detail.shadowAuditState,{planIndependent:true,plannedBlocksPerCandidate:3,
    priorReserveStatus:'eligible-finalists',priorReservePendingBlocks:6,priorEstimatedReserveMs:50,
    retainedReserveMs:50,remainingMs:100,unavailableReason:'decision-time-panel-binding-unavailable'})
  const event={phase:'acquisition-decision',...detail}
  const result=shadowConvergenceDecision(event,1000)
  assert.equal(result.state,'unresolved')
  assert.equal(result.reason,'decision-time-panel-binding-unavailable')
  assert.equal(result.auditAtDecision,'unknown-or-unfunded')
  const replay=replayConvergenceShadow({sourceBytes:1000,finalistValidation:{...fullAudit,plan:{independent:true}}},[event])
  assert.equal(replay.states.unresolved,1)
  assert.equal(replay.terminal.audit,'complete-independent')
  assert.equal(replay.lastDecision.state,'unresolved')
  const noPlan=acquisitionDecisionProgress({acquisitionScope:e.acquisitionScope,continuation:e.continuation,
    plannedBlocksPerCandidate:0})
  assert.equal(shadowConvergenceDecision(noPlan,1000).reason,'no-decision-time-independent-audit-plan')
})
