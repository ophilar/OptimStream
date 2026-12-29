#!/usr/bin/env node
/** Reproducible artificial qualification, no FFmpeg, GPU, media or datastore.
 * The canonical replay evaluator alone owns the complete synthetic response
 * table; prior rows are independent declared synthetic sources. */
import { createHash } from 'node:crypto'
import { replayOptimStreamBenchmark } from './optimization-research.mjs'

const cap=1000
const basis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',qualityContract:'uncalibrated',
  vmafMaximum:100,colorEvidence:'embedded',rangeEvidence:'embedded'}
const lanes=[
  ['nvenc_h265','gpu-a',['p1','p2','p3','p4','p5']],
  ['nvenc_av1','gpu-a',['p1','p2','p3','p4','p5']],
  ['qsv_h265','gpu-b',['veryfast','faster','fast','medium','slow']],
  ['x265',undefined,['ultrafast','superfast','veryfast','faster','fast']],
  ['svt_av1',undefined,['4','5','6','7','8']],
]
const domain=lanes.flatMap(([encoder,gpuId,presets],d)=>presets.flatMap((preset,p)=>
  [8,10].flatMap(b=>Array.from({length:15},(_,i)=>({
    point:{encoder,...(gpuId?{gpuId}:{}),preset,quality:i+16,measuredBitDepth:b},d,p,b,q:i+16
  })))))
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')

function outcome({point,d,p,b,q},title,mode){
  const low=23+title,island=d===3&&p===3&&b===10&&q>=low&&q<=low+5,t=(q-16)/14
  const rate=mode==='rare'?(island?600+(q-low)*24+11*title:1120+90*Math.sin(q+p+title*.2)+30*d):
    1470-860*t-54*d-25*p+35*Math.sin(q*.7+d)+20*(b===10)
  const mean=mode==='rare'?(island?98-.2*(q-low)-.05*title:96-4*t):
    Math.min(100,99.2-5*t+.11*d+.13*p+.11*(b===10)-.28*Math.sin(q*.57+p))
  const p5=mode==='rare'?(island?96-.16*(q-low)-.03*title:92-5*t):mean-2.4-1.4*t-.2*Math.cos(p+q*.3)
  return {...point,metricBasis:basis,outputBytes:Math.round(rate),sampledDurationSeconds:1,
    encodingDurationMs:100*(1+.35*d+.12*p+.05*(b===10)+.1*t),probeWallMs:100,
    vmafMean:mean,vmafP5:p5,pooledStructuralVmaf:{frames:100,vmafMean:mean,vmafP5:p5},
    cambiMean:1,incompleteMeasurement:false,playbackBlockers:[]}
}
const [mode='rare',titleText='0',tier='none',capText='100',...solverKinds]=process.argv.slice(2)
const title=Number(titleText),probeLimit=Number(capText)
if(!['rare','smooth'].includes(mode)||![-2,0,2].includes(title)||
  !['none','cross-group','partial-same-group'].includes(tier)||
  !Number.isSafeInteger(probeLimit)||probeLimit<1||probeLimit>domain.length)
  throw new Error('Usage: node scripts/optimstream-synthetic-qualification.mjs <rare|smooth> <-2|0|2> <none|cross-group|partial-same-group> <probe-limit 1..750> [registered-solvers...]')

// Independent training titles and deterministic CQ24 observations; same
// evaluator reference in every exposure tier, never from target outcomes.
const target={sourceSha256:digest(['synthetic',mode,title]),group:'held-out-synthetic'}
// The partial tier tests same-group namespace exclusion, not a statistical group model.
// These artificial prior values are identical between warm tiers; a real partial
// transfer effect requires independently qualified same-series captures.
const trainingSources=[-1,1].map((t,i)=>({sourceSha256:digest(['synthetic',mode,t]),
  group:tier==='partial-same-group'&&i===0?target.group:'independent-'+t}))
const training=[-1,1].flatMap((t,i)=>domain.filter(p=>p.q===24).map(p=>{
  const r=outcome(p,t,mode)
  return {point:p.point,sourceSha256:trainingSources[i].sourceSha256,rateRatio:r.outputBytes/cap,sourceRateRatio:1,
    p5:r.vmafP5,mean:r.vmafMean,structuralMean:r.vmafMean,structuralP5:r.vmafP5,cambi:1,
    probeSecondsPerSampleSecond:.1,encodeSecondsPerSampleSecond:r.encodingDurationMs/1000}
}))
const efforts=training.map(r=>r.encodeSecondsPerSampleSecond),max=Math.max(...efforts),min=Math.min(...efforts)
const effortReference=max+(max-min)
const transfer={evidenceKind:'synthetic-fixture',tier,target,
  trainingSources:tier==='none'?[]:trainingSources,history:tier==='none'?[]:training}
const checkpoints=[...new Set([20,50,100,probeLimit].filter(n=>n<=probeLimit))]
const catalogue=domain.map(p=>p.point),measurements=domain.map(p=>outcome(p,title,mode))
const input={catalogue,measurements,qualityProfile:'transparent',maximumOutputBytesPerSecond:cap,
  probeLimit,encodeBudgetMs:100000,costBasis:'probe-wall',objectiveMode:'native-anchored',
  nativeObjective:{metricModel:basis.model,qualityBasis:'symmetric-filtered',sourceBytes:cap*100,sourceRate:cap,retainedRate:0,sourceDurationSeconds:100},
  qualification:{effortReference,referenceBasis:'training-only',checkpoints,transfer},
  solverKinds:solverKinds.length?solverKinds:['anchored-replacement-experimental','current-adaptive','lexicographic']}
const replay=await replayOptimStreamBenchmark(input)
const summarize=e=>({feasible:e.feasible,qualityHypervolume:e.qualityHypervolume,commonEvaluation:e.commonEvaluation,
  canonicalRecommendationKeys:e.recommendationSet.keys})
const oracle=summarize(replay.nativeOracle)
const measuredSummary=e=>{
  const summary=summarize(e)
  return {...summary,canonicalOracleUtilityGap:oracle.commonEvaluation.utility-summary.commonEvaluation.utility}
}
const report={scope:'artificial mixed-catalogue qualification, not real encoder evidence',fixture:'mixed-v1',mode,title,tier,
  catalogueDigest:digest(catalogue),oracleDigest:digest(measurements),trainingDigest:digest(training),
  catalogueCount:catalogue.length,probeLimit,qualification:replay.qualification,oracle,
  solvers:Object.fromEntries(Object.entries(replay.strategies).map(([kind,run])=>[kind,{
    probes:run.trace.length,firstFeasibleProbe:run.firstFeasibleProbe??null,stop:run.stop,
    probeMs:run.encodeMs,selectionMs:run.selectionMs,forecast:run.forecast,
    checkpoints:run.checkpoints.map(c=>({...c,evidence:measuredSummary(c.evidence)})),evidence:measuredSummary(run.nativeEvidence)}]))}
console.log(JSON.stringify(report,null,2))