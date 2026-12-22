import { test } from 'node:test'
import assert from 'node:assert/strict'
import { replayConvergenceShadow, shadowConvergenceDecision } from './optimstream-convergence-shadow.mjs'
import { continuationEconomicsProgress, summarizeConvergenceDiagnostics } from './optimization-measure-synthetic.mjs'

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
    anchoredHypervolumeGain:null,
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
  assert.ok(Math.abs(summarizeConvergenceDiagnostics({recommendationSet:{bounds:[{lower:.31,upper:.47,gap:.16}]},previousAnchoredHypervolume:.2})
    .anchoredHypervolumeGain-.11)<Number.EPSILON*8)
