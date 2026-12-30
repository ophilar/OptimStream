import { createHash } from 'node:crypto'
import { boundJointRecommendationGap, matchedRecommendationPanelEvidence, measuredRecommendationSet, recommendationUtilityAxes, recommendationQuality, recommendationVideoRate, recommendationEncodeEffort } from '../src/main/services/OptimStreamRecommendationSet.mjs'
import { candidateEncodingKey } from '../src/main/services/transcoding/OptimStreamSourceIdentity.mjs'
import { sameOptimizationMetricContract, SDR_VMAF_V1_MODEL } from '../src/main/services/OptimizationMetricContract.mjs'

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const validHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const positive = value => Number.isFinite(value) && value > 0
const outputQualityAxes = ['primaryMean','primaryP5','denoisedMean','denoisedP5']
const fourVmaf = row=>[row?.vmafMean,row?.vmafP5,row?.pooledStructuralVmaf?.vmafMean,row?.pooledStructuralVmaf?.vmafP5]
const validFourVmaf = row=>Array.isArray(row)&&row.length===4&&row.every(x=>Number.isFinite(x)&&x>=0&&x<=100)
export function calibratedOutputQualityBinding(context,metricBasis){
  return digest(['calibrated-output-quality-policy-v1',context.measurementVersion,context.searchVersion,
    context.qualificationTimingMode,context.capabilityFingerprint,context.measurementFingerprint,context.grainPolicy,context.qualityProfile,
    context.outputContainer,context.samplePositions,context.sampleDurationSeconds,
    metricBasis?.model,metricBasis?.domain,metricBasis?.qualityContract])
}

function fitOutputQualityEnvelope(train,held,alpha){
  const scales=outputQualityAxes.map((_,i)=>{
    const values=train.map(row=>row[i]).sort((a,b)=>a-b)
    return (values[Math.floor((values.length-1)/2)]+values[Math.floor(values.length/2)])/2
  })
  if(!scales.every(positive))return {status:'unresolved-training-resolution'}
  const {rank,residual}=independentTitleUpperQuantile(held.map(row=>Math.max(...row.map((v,i)=>v/scales[i]))),alpha)
  if(residual===null)return {status:'insufficient-independent-titles',rank}
  const widths=scales.map(scale=>scale*residual)
  if(!validFourVmaf(widths))return {status:'quality-envelope-outside-score-domain'}
  return {status:'available',rank,scales,widths}
}

/** The fixed gate may be replaced only by a policy registered with the
 * independently qualified full-file corpus. Pilot-only scores cannot enter. */
export function prepareCalibratedOutputQuality(training, calibration, validation, alpha, policy) {
  if(!policy||policy.contract!=='calibrated-output-quality-v1'||!validHash(policy.binding)||!validFourVmaf(policy.floors)||
    !Number.isFinite(alpha)||alpha<=0||alpha>=1)
    throw new Error('Invalid frozen calibrated output quality policy')
  const scores=titles=>titles.map(t=>{
    if(t.outputQualityBinding!==policy.binding||!validFourVmaf(t.outputQualityOverstatement))
      throw new Error('Missing complete primary and denoised full-file quality evidence')
    return t.outputQualityOverstatement
  })
  const train=scores(training),held=scores(calibration),blind=scores(validation)
  const fit=fitOutputQualityEnvelope(train,held,alpha)
  if(fit.status!=='available')return fit
  const {widths}=fit
  const covered=blind.filter(row=>row.every((v,i)=>v<=widths[i])).length
  // For all successes, exact one-sided 95% binomial lower confidence bound.
  // Conservatively refuse any blind miss instead of tuning on the holdout.
  const lower95=blind.length&&covered===blind.length? .05**(1/blind.length):0
  if(lower95<1-alpha)return {status:'insufficient-blind-coverage',covered,validationTitles:blind.length,lower95}
  return {status:'available',contract:policy.contract,axes:outputQualityAxes,floors:[...policy.floors],widths,alpha,lower95}
}

export async function resolveSelectedOutputQuality(selection, sourceKey, store, metricBasis, contentSha256Provider){
  const certified=selection?.qualification==='calibrated-full-file-recommendation'
  if(!certified&&selection?.qualification!=='audited-staging-recommendation')return undefined
  if(selection.sourceKey!==sourceKey||!validHash(selection.qualificationScope)||
    certified&&!validHash(selection.calibrationFingerprint))
    throw new Error('Invalid calibrated selection binding')
  const binding=calibratedOutputQualityBinding(selection,metricBasis)
  const receipt=certified?await store.readActiveFullFileCalibrationByFingerprint(selection.calibrationFingerprint):
    await store.readActiveOutputQualityCalibration(binding)
  if(!receipt){
    if(certified)throw new Error('The selection’s full-file calibration is no longer active')
    return undefined
  }
  if(await store.trainingPriorFingerprint(receipt.priorEvidence?.sourceKeys??[])!==receipt.priorEvidence?.fingerprint)
    throw new Error('The selection’s frozen calibration prior is no longer compatible')
  const contentSha256=await contentSha256Provider?.()
  const resolved=resolveFullFileCalibration(receipt,{
    scope:certified?selection.qualificationScope:receipt.calibration?.scope,sourceKey,contentSha256})
  if(resolved.status!=='available'||certified&&resolved.fingerprint!==selection.calibrationFingerprint||
    receipt.outputQualityPolicy!==undefined&&receipt.outputQualityPolicy.binding!==binding)
    throw new Error('The selected full-file calibration evidence is incompatible')
  return resolved.outputQuality?{...resolved.outputQuality,fingerprint:resolved.fingerprint}:undefined
}


/** Match complete, already-scored tuning centers for one transition. Exact
 * panel identity is deliberately stronger than equal durations or counts.
 * The result is candidate research evidence, not an approval or a prior. */
export function pairTemporalContextTrial({parent,child,full,kind,cost},{
  trainingSources,heldOutSources,reservedAuditWindows
}){
  const training=new Set(canonicalPriorSourceKeys(trainingSources))
  const heldOut=canonicalPriorSourceKeys(heldOutSources)
  if(heldOut.some(key=>training.has(key)))throw new Error('Overlapping context training and held-out titles')
  const validWindow=w=>w&&Number.isFinite(w.startSeconds)&&w.startSeconds>=0&&
    positive(w.durationSeconds)&&Number.isFinite(w.startSeconds+w.durationSeconds)
  if(!Array.isArray(reservedAuditWindows)||!reservedAuditWindows.every(validWindow))
    throw new Error('Require frozen reserved audit windows')
  const sameSourceAndCommand=(a,b)=>b&&a.contentSha256===b.contentSha256&&
    a.candidateKey===b.candidateKey&&a.commandFingerprint===b.commandFingerprint
  if(!parent||!child||!full||!training.has(parent.contentSha256)||
     typeof parent.candidateKey!=='string'||!parent.candidateKey||!validHash(parent.commandFingerprint)||
     !sameSourceAndCommand(parent,child)||!sameSourceAndCommand(parent,full)||
     ![parent.scope,child.scope].every(validHash)||parent.scope===child.scope||
     !['context-extension','temporal-expansion'].includes(kind)||
     cost?.timingMode!=='isolated'||cost.reused!==false||!positive(cost.incrementalProbeWallMs))return undefined

  const overlaps=(a,b)=>a.startSeconds<b.startSeconds+b.durationSeconds&&b.startSeconds<a.startSeconds+a.durationSeconds
  const center=arm=>{
    const { metricFingerprint,scorerContextFingerprint,timeBase,windows,denoised }=arm
    if(!validHash(metricFingerprint)||!validHash(scorerContextFingerprint)||
      !Array.isArray(timeBase)||timeBase.length!==2||!timeBase.every(n=>Number.isSafeInteger(n)&&n>0)||
      !Array.isArray(windows)||!windows.length||
      ![denoised?.mean,denoised?.p5].every(score=>Number.isFinite(score)&&score>=0&&score<=100))return undefined
    if(!windows.every((w,i)=>validWindow(w)&&!reservedAuditWindows.some(a=>overlaps(a,w))&&
      !windows.slice(0,i).some(a=>overlaps(a,w))&&Array.isArray(w.frames)&&w.frames.length&&
      w.frames.every((frame,j)=>Array.isArray(frame)&&frame.length===2&&Number.isSafeInteger(frame[0])&&
        validHash(frame[1])&&(!j||frame[0]>w.frames[j-1][0]))))return undefined
    // A canonical scalar/array encoding avoids digest differences from
    // object property order and retains exact signed source-clock ticks.
    return digest(['tuning-center-v1',metricFingerprint,scorerContextFingerprint,timeBase,
      windows.map(w=>[w.startSeconds,w.durationSeconds,w.frames])])
  }
  const scoredPanelFingerprint=center(parent)
  if(!scoredPanelFingerprint||center(child)!==scoredPanelFingerprint||
     !Number.isSafeInteger(full.sourceBytes)||full.sourceBytes<=0)return undefined
  const receipt={
    evidenceKind:'matched-context-transition-v1',contentSha256:parent.contentSha256,
    candidateKey:parent.candidateKey,commandFingerprint:parent.commandFingerprint,kind,
    parentScope:parent.scope,childScope:child.scope,scoredPanelFingerprint,
    metricFingerprint:parent.metricFingerprint,scorerContextFingerprint:parent.scorerContextFingerprint,
    frames:parent.windows.reduce((n,w)=>n+w.frames.length,0),
    timingMode:cost.timingMode,incrementalProbeWallMs:cost.incrementalProbeWallMs,
    short:{mean:parent.denoised.mean,p5:parent.denoised.p5},
    refined:{mean:child.denoised.mean,p5:child.denoised.p5},
    sourceBytes:full.sourceBytes,publicationQualified:false
  }
  if(full.byteStatus==='size-censored'){
    if(full.outcome!=='rejected'||!Number.isSafeInteger(full.lowerBoundBytes)||full.lowerBoundBytes<full.sourceBytes||
       full.actualOutputBytes!==undefined||full.denoised!==undefined)return undefined
    return {...receipt,outcome:'rejected',byteStatus:full.byteStatus,lowerBoundBytes:full.lowerBoundBytes,fitEligible:false}
  }
  if(full.byteStatus!=='complete'||!['verified','rejected'].includes(full.outcome)||
     !Number.isSafeInteger(full.actualOutputBytes)||full.actualOutputBytes<=0||full.lowerBoundBytes!==undefined||
     (full.outcome==='verified'&&full.actualOutputBytes>=full.sourceBytes)||center(full)!==scoredPanelFingerprint)return undefined
  const truth={mean:full.denoised.mean,p5:full.denoised.p5}
  const error=score=>({mean:score.mean-truth.mean,p5:score.p5-truth.p5})
  return {...receipt,outcome:full.outcome,byteStatus:full.byteStatus,actualOutputBytes:full.actualOutputBytes,
    actualBytesSaved:full.sourceBytes-full.actualOutputBytes,continuous:truth,
    predictionError:{short:error(receipt.short),refined:error(receipt.refined)},fitEligible:true}
}



/** Descriptive empirical distribution: a title contributes one unit of mass,
 * divided equally across its distinct matched coordinates. No approval, tail
 * bound, or live action price follows from this summary. */
export function summarizeMatchedContextEvidence(receipts,{trainingSources,heldOutSources,scope}){
  const training=new Set(canonicalPriorSourceKeys(trainingSources))
  if(canonicalPriorSourceKeys(heldOutSources).some(key=>training.has(key)))
    throw new Error('Overlapping context training and held-out titles')
  if(!validHash(scope?.metricFingerprint)||!validHash(scope?.scorerContextFingerprint)||
    !['context-extension','temporal-expansion'].includes(scope?.kind)||
    !Array.isArray(scope.candidateKeys)||!scope.candidateKeys.length||
    !scope.candidateKeys.every(k=>typeof k==='string'&&k))throw new Error('Missing matched context scope')
  const candidates=new Set(scope.candidateKeys),coordinates=new Map(),conflicts=new Set()
  for(const r of receipts){
    if(r?.evidenceKind!=='matched-context-transition-v1'||r.trialRole==='research-smoke'||
      r.publicationQualified!==false||!training.has(r.contentSha256)||!candidates.has(r.candidateKey)||
      r.kind!==scope.kind||r.metricFingerprint!==scope.metricFingerprint||
      r.scorerContextFingerprint!==scope.scorerContextFingerprint||r.timingMode!=='isolated'||
      ![r.commandFingerprint,r.parentScope,r.childScope,r.scoredPanelFingerprint].every(validHash)||
      r.parentScope===r.childScope||!positive(r.incrementalProbeWallMs)||!Number.isSafeInteger(r.frames)||r.frames<1||
      !Number.isSafeInteger(r.sourceBytes)||r.sourceBytes<=0)continue
    const valid=q=>[q?.mean,q?.p5].every(x=>Number.isFinite(x)&&x>=0&&x<=100)
    if(!valid(r.short)||!valid(r.refined))continue
    const complete=r.byteStatus==='complete'&&r.fitEligible===true&&['verified','rejected'].includes(r.outcome)&&
      Number.isSafeInteger(r.actualOutputBytes)&&r.actualOutputBytes>0&&valid(r.continuous)
    const censored=r.byteStatus==='size-censored'&&r.fitEligible===false&&r.outcome==='rejected'&&
      Number.isSafeInteger(r.lowerBoundBytes)&&r.lowerBoundBytes>=r.sourceBytes&&r.continuous===undefined&&r.actualOutputBytes===undefined
    if(!(complete||censored))continue
    const k=JSON.stringify([r.contentSha256,r.candidateKey,r.commandFingerprint,r.parentScope,r.childScope,r.scoredPanelFingerprint])
    const vector=complete?[r.short.mean-r.continuous.mean,r.short.p5-r.continuous.p5,
      r.refined.mean-r.continuous.mean,r.refined.p5-r.continuous.p5]:null
    const full=positive(r.actualEncodeWallMs)?r.actualEncodeWallMs:null
    const check=positive(r.addedVerificationWallMs)?r.addedVerificationWallMs:null
    const row={title:r.contentSha256,vector,refinementMs:r.incrementalProbeWallMs,full,check,complete,censored,
      oversize:complete?r.actualOutputBytes>=r.sourceBytes:true}
    const prior=coordinates.get(k)
    if(prior&&JSON.stringify(prior)!==JSON.stringify(row))conflicts.add(k)
    else coordinates.set(k,row)
  }
  const rows=[...coordinates].filter(([k])=>!conflicts.has(k)).map(([,row])=>row)
  const byTitle=values=>{
    const groups=new Map()
    for(const row of values){
      if(!groups.has(row.title))groups.set(row.title,[])
      groups.get(row.title).push(row)
    }
    return [...groups.values()]
  }
  const average=(groups,fn)=>groups.length?groups.reduce((sum,g)=>sum+
    g.reduce((s,r)=>s+fn(r),0)/g.length,0)/groups.length:null
  const costs=(sample,fn)=>{
    const groups=byTitle(sample)
    return {titles:groups.length,coordinates:sample.length,meanMs:average(groups,fn)}
  }
  const complete=rows.filter(r=>r.complete),censored=rows.filter(r=>r.censored)
  const groups=byTitle(complete),indices=[0,1,2,3]
  const mean=groups.length?indices.map(i=>average(groups,r=>r.vector[i])):null
  const covariance=groups.length<2?null:indices.map(i=>indices.map(j=>
    average(groups,r=>(r.vector[i]-mean[i])*(r.vector[j]-mean[j]))))
  return {
    scope:{...scope,candidateKeys:[...candidates].sort()},publicationQualified:false,
    evidenceKind:'descriptive-title-weighted-context-v1', conflictingCoordinates:conflicts.size,
    residualOrder:['shortMean','shortP5','refinedMean','refinedP5'],
    quality:{titles:groups.length,coordinates:complete.length,mean,covariance},
    observedSize:{completeCoordinates:complete.length,censoredCoordinates:censored.length,
      knownOversizeCoordinates:rows.filter(r=>r.oversize).length},
    costs:{refinementDispatch:costs(rows,r=>r.refinementMs),
      fullEncode:costs(complete.filter(r=>r.full!==null),r=>r.full),
      fullEncodeAndVerification:costs(complete.filter(r=>r.full!==null&&r.check!==null),r=>r.full+r.check),
      sizeCensoredEncodeAttempt:costs(censored.filter(r=>r.full!==null),r=>r.full)}
  }
}


/** One report-only read of a scoped corpus. Filesystem source identities are
 * intentionally not compared against SHA-256 titles. For an ordinary local
 * source the summary is corpus-only and does not characterize this title. */
export async function observeMatchedContextCorpus({readCorpus,metricFingerprint,scorerContextFingerprint,candidateKeys,excludedContentSha256}){
  const base={shadowOnly:true,changesSearch:false,publicationQualified:false,
    binding:validHash(excludedContentSha256)?'content-excluded':'corpus-only-unbound-current-title'}
  let rows
  try { rows=await readCorpus(metricFingerprint,scorerContextFingerprint) }
  catch { return {...base,status:'unpriced',reason:'diagnostic-corpus-read-failed'} }
  if(!rows)return {...base,status:'unpriced',reason:'diagnostic-corpus-exceeds-bounded-read'}
  const heldOutSources=validHash(excludedContentSha256)?[excludedContentSha256]:[]
  const availableKeys=new Set(candidateKeys)
  const compatible=rows.filter(r=>validHash(r?.contentSha256)&&!heldOutSources.includes(r.contentSha256)&&availableKeys.has(r.candidateKey))
  const summaries=['context-extension','temporal-expansion'].flatMap(kind=>{
    const forKind=compatible.filter(r=>r.kind===kind)
    const trainingSources=[...new Set(forKind.map(r=>r.contentSha256))]
    const keys=[...new Set(forKind.map(r=>r.candidateKey))]
    // Different codec/device configurations are not a calibrated transfer
    // class. Each exact candidate stays separate until one is validated.
    return keys.sort().map(candidateKey=>summarizeMatchedContextEvidence(forKind,{trainingSources,heldOutSources,
      scope:{metricFingerprint,scorerContextFingerprint,kind,candidateKeys:[candidateKey]}}))
  })
  const informative=summaries.filter(x=>x.quality.coordinates||x.observedSize.censoredCoordinates)
  if(!informative.length)return {...base,status:'unpriced',reason:'no-qualified-matched-context-corpus'}
  return {...base,status:'observed',summaries:informative}
}

/** Strict native framehash parser for research crops. No inferred cadence or
 * generated timestamps are accepted as evidence. */
export function parseTemporalContextFrameHashes(text){
  const timeBase=/^#tb 0:\s*(\d+)\/(\d+)\s*$/m.exec(text)?.slice(1).map(Number)
  const sequence=text.split(/\r?\n/).filter(line=>line.trim()&&!line.startsWith('#')).map(line=>{
    const row=/^\s*0,\s*-?\d+,\s*(-?\d+),\s*\d+,\s*\d+,\s*([a-f0-9]{64})\s*$/i.exec(line)
    return row?[Number(row[1]),row[2].toLowerCase()]:undefined
  })
  if(!timeBase?.every(n=>Number.isSafeInteger(n)&&n>0)||sequence.length<2||
    sequence.some((row,i)=>!row||!Number.isSafeInteger(row[0])||(i>0&&row[0]<=sequence[i-1][0])))
    throw new Error('Context capture requires complete ordered native framehash evidence')
  return {timeBase,sequence}
}

export function sameTemporalContextFrames(a,b,comparePixels=true,matchAbsolutePts=false){
  return a.sequence.length===b.sequence.length&&a.sequence.every(([pts,hash],i)=>{
    const [otherPts,otherHash]=b.sequence[i]
    const elapsed=BigInt(pts)-(matchAbsolutePts?0n:BigInt(a.sequence[0][0]))
    const otherElapsed=BigInt(otherPts)-(matchAbsolutePts?0n:BigInt(b.sequence[0][0]))
    return (!comparePixels||hash===otherHash)&&
      elapsed*BigInt(a.timeBase[0])*BigInt(b.timeBase[1])===otherElapsed*BigInt(b.timeBase[0])*BigInt(a.timeBase[1])
  })
}


/** Freeze one nonpublishing cold pilot before any audit outcomes. Selection
 * depends on content, measured-command identities and transition geometries,
 * not on candidate scores, savings, or cost. Price only after freezing. */
export function planColdTemporalContextPilot({contentSha256,muxFingerprint,sourceDurationSeconds,ceilingMs,remainingMs,candidates}){
  const unresolved=(reason,panel={})=>({status:'unresolved',reason,...panel})
  if(!validHash(contentSha256)||!validHash(muxFingerprint)||!positive(sourceDurationSeconds))
    return unresolved('missing-source-or-mux-binding')
  if(!Number.isSafeInteger(ceilingMs)||ceilingMs<=0||!Number.isFinite(remainingMs))
    return unresolved('missing-explicit-research-ceiling')
  const geometry=windows=>Array.isArray(windows)&&windows.length&&windows.every(w=>
    Number.isFinite(w.startSeconds)&&w.startSeconds>=0&&positive(w.durationSeconds))
    ?windows.map(w=>[w.startSeconds,w.durationSeconds]):undefined
  const choices=new Map()
  for(const trial of candidates){
    const a=geometry(trial.parentWindows),b=geometry(trial.childWindows)
    if(trial.kind!=='context-extension'||typeof trial.key!=='string'||!trial.key||typeof trial.lane!=='string'||!trial.lane||
      ![trial.parentScope,trial.childScope,trial.commandFingerprint].every(validHash)||trial.parentScope===trial.childScope||
      !a||!b||a.length!==b.length||!a.every(([start,duration],i)=>
        b[i][0]<=start&&b[i][1]>duration&&b[i][0]+b[i][1]>=start+duration))continue
    const identity=digest(['cold-context-coordinate-v1',contentSha256,muxFingerprint,trial.key,trial.lane,
      trial.commandFingerprint,trial.parentScope,trial.childScope,a,b])
    if(choices.has(identity))throw new Error('Duplicate cold context coordinate')
    choices.set(identity,trial)
  }
  if(!choices.size)return {status:'empty',reason:'no-compatible-measured-context-transition'}
  const roster=[...choices.keys()].sort()
  const identity=roster[0],trial=choices.get(identity)
  const panel={nominationFingerprint:digest(['cold-context-pilot-v1',contentSha256,muxFingerprint,roster]),
    compatibleCoordinates:roster.length,candidateKey:trial.key,lane:trial.lane,ceilingMs}
  // One blended sample timing cannot price setup, full encoding, and scoring.
  return unresolved('selected-transition-unpriceable',{
    ...panel,
    ...(trial.timingMode==='isolated'&&positive(trial.probeWallMs)?{sampleTrial:trial}:{}),
    measuredParentProbeMs:trial.timingMode==='isolated'&&positive(trial.probeWallMs)?trial.probeWallMs:null,
    requiredCostEvidence:[
      'same-command isolated parent and child timings at two durations, with setup measured separately',
      'same-command isolated complete continuous encode timing or measured marginal encode cost at relevant durations',
      'matched-center verification wall time for the frozen scorer and geometry',
    ],
  })
}

/** Split-conformal upper order statistic. Insufficient independent titles
 * produce no finite bound, never an extrapolated empirical quantile. */
export function independentTitleUpperQuantile(values, alpha) {
  if (!positive(alpha) || alpha >= 1 || !Array.isArray(values) ||
      values.some(v => !Number.isFinite(v) || v < 0)) throw new Error('Invalid independent title scores')
  const rank = Math.ceil((values.length + 1) * (1 - alpha))
  return { rank, residual: [...values].sort((a,b)=>a-b)[rank-1] ?? null }
}

/** Fit a reusable timing reserve from the store's exact causal timing events.
 * The caller must pass the immutable registered cohort plus independently
 * established title-group provenance. This diagnostic never activates itself. */
export function tuningQualificationCohortIdentity(cohort){
  const plan=cohort?.plan
  return Number.isSafeInteger(cohort?.planId)&&validHash(plan?.policyScope)&&validHash(plan?.scope)&&
    validHash(plan?.priorEvidence?.fingerprint)&&validHash(plan?.independenceEvidenceIdentity)?
    digest(['tuning-qualification-cohort-v1',cohort.planId,plan]):undefined
}
export function qualifyTuningTimingEnvelope({ timingEvidence, cohort, currentSourceKey,
  timingEvidenceScope, compatibilityIdentity, predictionClass, maximumCqBracketDistance, alpha } = {}) {
  const unavailable=(reason,details={})=>({status:'unavailable',reason,...details})
  if(!cohort||!['collecting','installed'].includes(cohort.state)||!Number.isSafeInteger(cohort.planId)||
    !validHash(cohort.plan?.policyScope)||!validHash(cohort.plan?.scope)||
    ![cohort.plan.training,cohort.plan.calibration,cohort.plan.validation].every(Array.isArray)||
    !validHash(currentSourceKey)||!validHash(timingEvidenceScope)||!validHash(compatibilityIdentity)||
    !['bracket-supported','extrapolation-shadow'].includes(predictionClass)||
    !Number.isFinite(maximumCqBracketDistance)||maximumCqBracketDistance<0||alpha!==.05)
    return unavailable('invalid-or-unfrozen-qualification-contract')
  const plan=cohort.plan, roles=['training','calibration','validation']
  if(!plan.training.length||!plan.calibration.length||!plan.validation.length)
    return unavailable('missing-frozen-role-groups')
  const assigned=roles.flatMap(role=>plan[role])
  if(assigned.some(key=>!validHash(key))||new Set(assigned).size!==assigned.length||assigned.includes(currentSourceKey))
    return unavailable('missing-overlapping-or-current-title-role')
  // Distinct content hashes do not establish independent titles. The plan
  // roster must carry a separate, verified grouping attestation from its owner.
  const groups=plan.independentTitleGroups, independenceIdentity=plan.independenceEvidenceIdentity
  if(!validHash(independenceIdentity)||!groups||typeof groups!=='object'||
    assigned.some(key=>typeof groups[key]!=='string'||!groups[key].trim())||
    typeof groups[currentSourceKey]!=='string'||!groups[currentSourceKey].trim())
    return unavailable('independent-title-group-provenance-unavailable')
  const declaredPolicy=plan.timingPolicies?.find(policy=>policy.compatibilityIdentity===compatibilityIdentity&&
    policy.predictionClass===predictionClass&&policy.maximumCqBracketDistance===maximumCqBracketDistance)
  if(!declaredPolicy)return unavailable('timing-policy-not-in-frozen-cohort')
  const groupByRole=Object.fromEntries(roles.map(role=>[role,plan[role].map(key=>groups[key])]))
  if(new Set(roles.flatMap(role=>groupByRole[role])).size!==assigned.length)
    return unavailable('title-groups-overlap-across-frozen-roles')
  if(assigned.some(key=>groups[key]===groups[currentSourceKey]))return unavailable('current-title-group-overlaps-frozen-cohort')
  if(Math.ceil((plan.calibration.length+1)*(1-alpha))>plan.calibration.length)
    return unavailable('insufficient-independent-calibration-groups')
  if(!timingEvidence||timingEvidence.completeMatchedEvidence!==false||!Array.isArray(timingEvidence.events)||
    timingEvidence.timingScope!==timingEvidenceScope||timingEvidence.excludedSource!==currentSourceKey)
    return unavailable('timing-evidence-unavailable')
  const cohortIdentity=tuningQualificationCohortIdentity(cohort)
  if(!cohortIdentity)return unavailable('missing-frozen-cohort-identity')
  const eventSource=event=>event?.kind==='matched-window-timing'?event.residual?.dispatch?.sourceKey:event?.sourceKey
  const eventCohort=event=>event?.kind==='matched-window-timing'?event.residual?.dispatch?.cohortIdentity:event?.cohortIdentity
  const relevant=timingEvidence.events.filter(event=>assigned.includes(eventSource(event))&&eventCohort(event)===cohortIdentity)
  const unresolved=relevant.filter(event=>event.kind==='unresolved'&&
    (event.timingCompatibility===undefined||event.timingCompatibility===compatibilityIdentity)&&
    (event.predictionClass===undefined||event.predictionClass===predictionClass)&&
    (event.cqBracketDistance===undefined||event.cqBracketDistance<=maximumCqBracketDistance))
  if(unresolved.length)return unavailable('unresolved-or-censored-relevant-timing-evidence',{unresolved:unresolved.length})
  const residuals=new Map()
  for(const event of relevant){
    if(event.kind==='unresolved')continue
    if(event.kind!=='matched-window-timing')return unavailable('unknown-timing-event-kind')
    const r=event.residual, d=r?.dispatch, slot=r?.pricedSlot, settlement=r?.settlement, q=d?.timingQualification
    if(q?.availability!=='available'||q.compatibilityIdentity!==compatibilityIdentity||q.predictionClass!==predictionClass||
      !Number.isFinite(q.cqBracketDistance)||q.cqBracketDistance<0||q.cqBracketDistance>maximumCqBracketDistance||
      (predictionClass==='bracket-supported'?q.cqBracketDistance!==0:q.cqBracketDistance===0))continue
    if(!assigned.includes(d?.sourceKey)||!validHash(d?.sourceKey)||!validHash(d?.identity)||!validHash(d.scope)||
      !validHash(settlement?.identity)||settlement?.newlyObserved!==true||settlement.timingCompatibility!==compatibilityIdentity||
      !validHash(slot?.scope)||!Number.isSafeInteger(slot.slot)||!Number.isFinite(slot.expectedIncrementalMs)||slot.expectedIncrementalMs<=0||
      !Number.isFinite(settlement.actualPhysicalElapsedMs)||settlement.actualPhysicalElapsedMs<=0||
      !Number.isFinite(r.actualOverPredictedLogRatio)||
      Math.abs(r.actualOverPredictedLogRatio-(Math.log(settlement.actualPhysicalElapsedMs)-Math.log(slot.expectedIncrementalMs)))>1e-12)
      return unavailable('timing-evidence-compatibility-or-value-invalid')
    const source=d.sourceKey, identity=JSON.stringify([source,d.identity,settlement.identity,slot.scope,slot.slot])
    if(residuals.has(identity))return unavailable('reused-timing-evidence')
    residuals.set(identity,{source,group:groups[source],ratio:r.actualOverPredictedLogRatio,distance:q.cqBracketDistance,
      dispatchScope:d.scope,actualMs:settlement.actualPhysicalElapsedMs,predictedMs:slot.expectedIncrementalMs})
  }
  const calibrationGroups=new Set(groupByRole.calibration)
  const byGroup=new Map()
  for(const row of residuals.values())if(calibrationGroups.has(row.group)){
    const values=byGroup.get(row.group)??[];values.push(row.ratio);byGroup.set(row.group,values)
  }
  if([...calibrationGroups].some(group=>!byGroup.has(group)))return unavailable('missing-calibration-group-timing-evidence')
  const scores=[...calibrationGroups].map(group=>Math.max(0,...byGroup.get(group)))
  const {rank,residual}=independentTitleUpperQuantile(scores,alpha)
  if(residual===null)return unavailable('insufficient-independent-calibration-groups',{rank})
  const multiplier=Math.exp(residual)
  if(!Number.isFinite(multiplier)||multiplier<1)return unavailable('unrepresentable-timing-reserve')
  const validationGroups=new Set(groupByRole.validation)
  const validation=[...validationGroups].map(group=>{
    const rows=[...residuals.values()].filter(row=>row.group===group)
    return {group,covered:rows.length>0&&rows.every(row=>row.ratio<=residual),observations:rows.length}
  })
  if(validation.some(row=>!row.observations))return unavailable('missing-validation-group-timing-evidence')
  if(validation.some(row=>!row.covered))return unavailable('independent-validation-exceeded-learned-bound',{rank,multiplier,validation})
  // Do not extend the frozen envelope beyond the distance represented in
  // every independent calibration and validation group.
  const maximumObservedCqBracketDistance=Math.min(...[...calibrationGroups,...validationGroups].map(group=>
    Math.max(...[...residuals.values()].filter(row=>row.group===group).map(row=>row.distance))))
  const evidenceIdentity=digest(['qualified-tuning-timing-envelope-v1',cohort.planId,plan.scope,
    independenceIdentity,groups[currentSourceKey],timingEvidenceScope,compatibilityIdentity,predictionClass,maximumCqBracketDistance,alpha,
    [...residuals.entries()].sort(([a],[b])=>a.localeCompare(b)),rank,residual,validation])
  return {status:'available',qualification:'qualified-independent-timing-reserve',predictionClass,
    compatibilityIdentity,maximumCqBracketDistance,maximumObservedCqBracketDistance,alpha,rank,residualLogRatio:residual,multiplier,
    calibrationGroups:calibrationGroups.size,validationGroups:validation.length,validation,
    supportEvidenceIdentity:evidenceIdentity,liveQualification:false,publicationQualified:false}
}
const median=values=>{
  const v=[...values].sort((a,b)=>a-b)
  return v[Math.floor((v.length-1)/2)]/2+v[Math.floor(v.length/2)]/2
}
export const ADAPTIVE_CALIBRATION_REVISION = 65
export const adaptiveCatalogueDigest = catalogue => digest(catalogue.map(candidateEncodingKey))
export const adaptiveCalibrationScope = (source, timingMode, samplePositions, sampleDurationSeconds) =>
  digest(['optimstream-adaptive', ADAPTIVE_CALIBRATION_REVISION, source.compatibility, timingMode, samplePositions, sampleDurationSeconds])

function trainingHistory(training, cap) {
  return training.map(({ sourceCap, ...row }) => ({ ...row, sourceRateRatio: sourceCap / cap }))
}

/** Explicit opt-in with a frozen training set, complete catalogue and
 * independently qualified measurement route. No pinned benchmark receipt
 * can satisfy the production qualification scope. */
export function prepareAdaptiveCalibration(receipt, { scope, catalogue, sourceSha256, cap }) {
  if (!receipt || receipt.revision !== ADAPTIVE_CALIBRATION_REVISION || receipt.scope !== scope ||
      receipt.catalogueDigest !== adaptiveCatalogueDigest(catalogue) ||
      !validHash(sourceSha256) || !positive(cap) || !positive(receipt.alpha) || receipt.alpha >= 1 ||
      !Number.isFinite(receipt.toleranceParetoPercent) || receipt.toleranceParetoPercent < 0 || receipt.toleranceParetoPercent > 100 ||
      !Array.isArray(receipt.training) || !receipt.training.length || receipt.training.length > 512 ||
      !Array.isArray(receipt.scores)) throw new Error('Adaptive calibration receipt does not match this search contract')
  const keys = new Set(catalogue.map(candidateEncodingKey))
  const trainingSources = new Set(), trainingKeys = new Set(), calibrationSources = new Set()
  for (const row of receipt.training) {
    if (!row?.point || !keys.has(candidateEncodingKey(row.point)) || !validHash(row.sourceSha256) ||
      row.sourceSha256 === sourceSha256 || !positive(row.sourceCap) || !positive(row.rateRatio) ||
      row.censored !== undefined && row.censored !== true ||
      row.censored && (row.rateRatio <= 1 || row.p5 !== undefined || row.probeSecondsPerSampleSecond !== undefined) ||
      !row.censored && (!Number.isFinite(row.p5) || row.p5 < 0 || row.p5 > 100 || !positive(row.probeSecondsPerSampleSecond))) {
      throw new Error('Invalid frozen adaptive calibration training observation')
    }
    const key = JSON.stringify([row.sourceSha256, candidateEncodingKey(row.point)])
    if (trainingKeys.has(key)) throw new Error('Duplicate frozen calibration coordinate')
    trainingKeys.add(key); trainingSources.add(row.sourceSha256)
  }
  if (trainingSources.size < 2) throw new Error('Adaptive calibration requires two independent training titles')
  for (const row of receipt.scores) {
    if (!validHash(row?.sourceSha256) || row.sourceSha256 === sourceSha256 || trainingSources.has(row.sourceSha256) ||
      calibrationSources.has(row.sourceSha256) || !Number.isFinite(row.residual) || row.residual < 0)
      throw new Error('Invalid independent adaptive calibration title score')
    calibrationSources.add(row.sourceSha256)
  }
  const { rank, residual } = independentTitleUpperQuantile(receipt.scores.map(row=>row.residual),receipt.alpha)
  if (rank !== receipt.rank || !Number.isFinite(residual) || residual !== receipt.residual)
    throw new Error('Insufficient or inconsistent adaptive calibration envelope')
  return { history: trainingHistory(receipt.training, cap),
    calibration: { residual, toleranceParetoPercent: receipt.toleranceParetoPercent } }
}

function qualificationEvidence(capture) {
  const { report, start, sourceBinding, events } = capture
  const q = report.adaptiveQualification
  if (sourceBinding !== 'exact' || !q || report.searchVersion !== ADAPTIVE_CALIBRATION_REVISION ||
      report.executionMode !== 'isolated-search' || report.grainPolicy !== 'preserve' ||
      report.catalogueCoverage?.stopping?.reason !== 'catalogue-exhausted' ||
      report.searchBudgetMs !== null || !validHash(q.scope) || !validHash(report.sourceIdentity?.sha256) ||
      !Array.isArray(q.catalogue) || !q.catalogue.length ||
      q.catalogueDigest !== adaptiveCatalogueDigest(q.catalogue) ||
      start?.adaptiveQualification?.scope !== q.scope || start?.adaptiveQualification?.catalogueDigest !== q.catalogueDigest)
    throw new Error('Require complete, source-bound production-route adaptive qualification: ' + capture.title)
  const keys = new Set(q.catalogue.map(candidateEncodingKey))
  if (keys.size !== q.catalogue.length || report.catalogueCoverage.resolved !== keys.size ||
      report.probeFailures?.length) throw new Error('Incomplete qualification catalogue: ' + capture.title)
  const outcomes = new Map()
  for (const event of events.filter(row => row.event === 'probe-result' && row.phase === 'tuning')) {
    const key = candidateEncodingKey(event.point)
    if (!keys.has(key) || outcomes.has(key) || !positive(event.dispatchWallMs)) throw new Error('Invalid qualification probe')
    const [point] = event.scores ?? [], [bound] = event.savingsRejections ?? []
    if (event.scores?.length === 1 && !event.savingsRejections?.length && point &&
      candidateEncodingKey(point) === key && !point.incompleteMeasurement && !point.qualityRejectedReason &&
      !point.playbackBlockers?.length && !point.grainDiagnostics?.some(row => row.structural) &&
      positive(point.outputBytes) && positive(point.sampledDurationSeconds) &&
      Number.isFinite(point.vmafP5) && point.vmafP5 >= 0 && point.vmafP5 <= 100) {
      outcomes.set(key, { point, probeMs: event.dispatchWallMs,
        rateRatio: point.outputBytes / point.sampledDurationSeconds / capture.cap })
    } else if (event.savingsRejections?.length === 1 && !event.scores?.length && bound &&
      candidateEncodingKey(bound) === key && positive(bound.plannedSampleDurationSeconds) &&
      Number.isSafeInteger(bound.prefixOutputBytes) && bound.prefixOutputBytes / bound.plannedSampleDurationSeconds > capture.cap) {
      outcomes.set(key, { bound, rateRatio: bound.prefixOutputBytes / bound.plannedSampleDurationSeconds / capture.cap })
    } else throw new Error('Qualification requires exact scores or a proven censored size bound: ' + key)
  }
  if (outcomes.size !== keys.size) throw new Error('Qualification trace lacks full coordinate evidence: ' + capture.title)
  return { ...capture, scope: q.scope, catalogue: q.catalogue, catalogueDigest: q.catalogueDigest,
    sourceSha256: report.sourceIdentity.sha256, outcomes }
}

// The replay entry point supplies the shared solver. Receipt validation stays
// dependency-free so ordinary CLI startup does not import native TypeScript.
export function calibrateAdaptiveForecastBound(captures, { trainingTitles, alpha, toleranceParetoPercent, historyLimit },
  { solveOptimStreamProbe, createOptimStreamPosteriorCache }) {
  if (!Array.isArray(trainingTitles) || new Set(trainingTitles).size !== trainingTitles.length ||
      trainingTitles.length < 2 || !positive(alpha) || alpha >= 1 ||
      !Number.isFinite(toleranceParetoPercent) || toleranceParetoPercent < 0 || toleranceParetoPercent > 100 ||
      !Number.isSafeInteger(historyLimit) || historyLimit < trainingTitles.length || historyLimit > 512)
    throw new Error('Specify fixed trainingTitles, alpha, toleranceParetoPercent and historyLimit (at most 512)')
  const rows = captures.map(qualificationEvidence)
  const first = rows[0], titleSet = new Set(rows.map(row => row.title)), sources = new Set(rows.map(row => row.sourceSha256))
  if (!first || titleSet.size !== rows.length || sources.size !== rows.length ||
      trainingTitles.some(title => !titleSet.has(title)) || trainingTitles.length >= rows.length ||
      rows.some(row => row.scope !== first.scope || row.catalogueDigest !== first.catalogueDigest))
    throw new Error('Require one complete qualification per independent title under one exact scope')
  const trainingRows = rows.filter(row => trainingTitles.includes(row.title))
  // Fixed, deterministic round-robin selection by title; no holdout outcomes
  // enter the training set or hyperparameter fitting.
  const queues = trainingRows.map(row => row.catalogue.map(point => {
    const outcome = row.outcomes.get(candidateEncodingKey(point))
    return { point, sourceSha256: row.sourceSha256, sourceCap: row.cap, rateRatio: outcome.rateRatio,
      ...(outcome.bound ? { censored: true } :
        { p5: outcome.point.vmafP5, probeSecondsPerSampleSecond: outcome.probeMs / 1000 / outcome.point.sampledDurationSeconds }) }
  }))
  const training = []
  for (let i = 0; training.length < historyLimit && queues.some(queue => i < queue.length); i++) {
    for (const queue of queues) if (i < queue.length && training.length < historyLimit) training.push(queue[i])
  }
  const scores = []
  for (const row of rows.filter(row => !trainingTitles.includes(row.title))) {
    const attempted = [], measurements = [], bounds = [], seen = new Set(), cache = createOptimStreamPosteriorCache()
    let residual = 0
    // Evaluate every unresolved coordinate at every prefix of the exact
    // unbounded production policy. Stopping can only truncate this trajectory.
    while (seen.size < row.catalogue.length) {
      const pending = row.catalogue.filter(point => !seen.has(candidateEncodingKey(point)))
      let forecasts = 0
      const proposal = solveOptimStreamProbe(row.catalogue, pending, attempted, measurements, row.cap, undefined,
        attempted.length === 0, cache, bounds, { history: trainingHistory(training, row.cap),
          onForecast(forecast) {
            forecasts++
            if (![forecast.logRateLower, forecast.logRateUpper, forecast.qualityUpper].every(Number.isFinite))
              throw new Error('Nonfinite qualification forecast')
            const actual = row.outcomes.get(candidateEncodingKey(forecast.point))
            const logRate = Math.log(actual.rateRatio)
            // For a censored coordinate the actual rate is at least the
            // recorded bound. This is conservative for lower-rate exclusion
            // and sufficient to test the sign of upper-rate feasibility.
            residual = Math.max(residual, forecast.logRateLower - logRate, logRate - forecast.logRateUpper,
              actual.point ? actual.point.vmafP5 / 100 - forecast.qualityUpper : 0)
          } })
      if (forecasts !== pending.length) throw new Error('Adaptive replay failed to cover its full unresolved catalogue')
      if (!proposal) break
      const key = candidateEncodingKey(proposal.point), actual = row.outcomes.get(key)
      seen.add(key); attempted.push(proposal.point)
      if (actual.bound) bounds.push(actual.bound)
      else measurements.push({ point: actual.point, probeMs: actual.probeMs })
    }
    scores.push({ title: row.title, sourceSha256: row.sourceSha256, residual, replayedProbes: attempted.length })
  }
  const { rank, residual } = independentTitleUpperQuantile(scores.map(row=>row.residual),alpha)
  return { revision: ADAPTIVE_CALIBRATION_REVISION, scope: first.scope, catalogueDigest: first.catalogueDigest,
    training, scores, alpha, rank, residual, toleranceParetoPercent,
    status: residual === null ? 'insufficient-independent-titles' : 'finite-adaptive-envelope' }
}

/** Reduce independently supplied complete trajectory residual panels to a
 * simultaneous title-level envelope. Scales must be frozen from separate
 * training titles; the caller owns trace completeness and independence.
 * This is a numerical calibration primitive, not a qualified live receipt. */
export function jointTitleResidualEnvelope({scope, axes, scales, trainingSources, titles, alpha}) {
  const expected = ['mean','p5','savings',...(axes?.length===4?['encode-effort']:[])]
  if (!validHash(scope) || JSON.stringify(axes)!==JSON.stringify(expected) ||
      !Array.isArray(scales) || scales.length!==axes.length || !scales.every(positive) ||
      !Array.isArray(trainingSources) || trainingSources.length<2 ||
      trainingSources.some(id=>!validHash(id)) || new Set(trainingSources).size!==trainingSources.length ||
      !Array.isArray(titles)) throw new Error('Invalid joint calibration contract')
  const seen=new Set(trainingSources),scores=[]
  for(const title of titles){
    if(!validHash(title.sourceSha256)||seen.has(title.sourceSha256)||title.scope!==scope||
       title.complete!==true||!Array.isArray(title.residuals)||!title.residuals.length)
      throw new Error('Invalid or overlapping calibration title')
    seen.add(title.sourceSha256)
    let residual=0
    for(const row of title.residuals){
      if(!Array.isArray(row)||row.length!==axes.length||row.some(v=>!Number.isFinite(v)||v<0))
        throw new Error('Incomplete joint axis residual')
      for(let i=0;i<row.length;i++) residual=Math.max(residual,row[i]/scales[i])
    }
    scores.push({sourceSha256:title.sourceSha256,residual})
  }
  const {rank,residual}=independentTitleUpperQuantile(scores.map(row=>row.residual),alpha)
  return {scope,axes:[...axes],alpha,rank,scores,scales:[...scales],residual,
    widths:residual===null?undefined:scales.map(s=>s*residual),
    status:residual===null?'insufficient-independent-titles':'finite-title-residual-envelope',
    liveQualification:false}
}


/** Learn axis and utility scales on training titles; calibrate the maximum
 * over independent title trajectories, including matched panel differences,
 * forecast errors and all three cardinalities. Trace completeness and
 * independence remain capture-level obligations, not live qualification. */
export function calibrateJointDecisionResolution({scope, axes, training, calibration, alpha}) {
  const expected=['mean','p5','savings',...(axes?.length===4?['encode-effort']:[])]
  if(!validHash(scope)||JSON.stringify(axes)!==JSON.stringify(expected)||
    !Array.isArray(training)||training.length<2||!Array.isArray(calibration)||
    !positive(alpha)||alpha>=1)throw new Error('Invalid joint decision calibration contract')
  const auditPrefixes=training.some(t=>t.auditPrefixResiduals!==undefined)||calibration.some(t=>t.auditPrefixResiduals!==undefined)
  const seen=new Set()
  const maxRows=(rows,length)=>{
    if(!Array.isArray(rows)||!rows.length)throw new Error('Missing joint decision residuals')
    const result=Array(length).fill(0)
    for(const row of rows){
      if(!Array.isArray(row)||row.length!==length||row.some(v=>!Number.isFinite(v)||v<0))
        throw new Error('Incomplete joint decision residual')
      row.forEach((v,i)=>{result[i]=Math.max(result[i],v)})
    }
    return result
  }
  const maxima=title=>{
    if(!validHash(title?.sourceSha256)||seen.has(title.sourceSha256)||title.scope!==scope||title.complete!==true)
      throw new Error('Invalid or overlapping joint decision title')
    seen.add(title.sourceSha256)
    return {sourceSha256:title.sourceSha256,panel:maxRows(title.panelDifferences,axes.length),
      utility:Math.max(...maxRows(title.utilityDifferences,3)),
      forecast:maxRows(title.residuals,axes.length),
      ...(auditPrefixes?{audit:maxRows(title.auditPrefixResiduals,axes.length)}:{})}
  }
  const train=training.map(maxima), held=calibration.map(maxima)
  // One vote per title, irrespective of trajectory length.
  // Fit distinct scales before examining held-out titles. Large predictive
  // errors must not automatically enlarge the empirical quality tolerance.
  const panelScales=axes.map((_,i)=>median(train.map(t=>t.panel[i])))
  const forecastScales=axes.map((_,i)=>median(train.map(t=>t.forecast[i])))
  const utilityScale=median(train.map(t=>t.utility))
  const auditScales=auditPrefixes?axes.map((_,i)=>median(train.map(t=>t.audit[i]))):undefined
  const contract=auditPrefixes?'joint-decision-audit-prefix-scales-v3':'joint-decision-separate-scales-v2'
  // Zero empirical variation is not proof of an exactly deterministic axis.
  if(!panelScales.every(positive)||!forecastScales.every(positive)||!positive(utilityScale)||
    (auditScales&&!auditScales.every(positive)))
    return {contract,scope,axes:[...axes],alpha,panelScales,forecastScales,utilityScale,status:'unresolved-training-resolution',liveQualification:false}
  const scores=held.map(t=>({sourceSha256:t.sourceSha256,residual:Math.max(
    ...t.panel.map((v,i)=>v/panelScales[i]),...t.forecast.map((v,i)=>v/forecastScales[i]),t.utility/utilityScale,
    ...(auditScales?t.audit.map((v,i)=>v/auditScales[i]):[]))}))
  const {rank,residual}=independentTitleUpperQuantile(scores.map(t=>t.residual),alpha)
  const widths=residual===null?undefined:forecastScales.map(s=>s*residual)
  const panelWidths=residual===null?undefined:panelScales.map(s=>s*residual)
  const utilityResolution=residual===null?undefined:utilityScale*residual
  const auditWidths=residual===null?undefined:auditScales?.map(s=>s*residual)
  if(widths&&(![...widths,...panelWidths,...(auditWidths??[])].every(Number.isFinite)||!Number.isFinite(utilityResolution)))
    throw new Error('Unrepresentable joint decision resolution')
  return {contract,scope,axes:[...axes],alpha,trainingSources:train.map(t=>t.sourceSha256),panelScales,forecastScales,utilityScale,
    scores,rank,residual,widths,panelWidths,auditScales,auditWidths,qualityResolution:panelWidths?.slice(0,2),utilityResolution,
    status:residual===null?'insufficient-independent-titles':'finite-joint-decision-envelope',liveQualification:false}
}


/** Replay a frozen decision epoch using independent-title residuals.
 * Supplied evidence must cover the declared catalogue; selected candidates
 * require independent measurements. Research diagnostic, not live approval. */
export function replayJointDecision({calibration, decision}) {
  return evaluateJointDecisionEnvelope(calibrateJointDecisionResolution(calibration),decision,
    [...calibration.training,...calibration.calibration].map(t=>t.sourceSha256))
}

export function evaluateJointDecisionEnvelope(envelope, decision, excludedSources, {provisional=false}={}) {
  const incomplete=reason=>({evidenceKind:'joint-decision-replay',status:'insufficient-evidence',
    reason,envelope,liveQualification:false,replayComplete:false})
  if(!decision||decision.scope!==envelope.scope||!validHash(decision.sourceSha256)||
    excludedSources.includes(decision.sourceSha256))
    throw new Error('Joint decision scope or independent source mismatch')
  if(!envelope.widths)return incomplete(envelope.status)
  const {catalogueKeys,coordinates,selectedKeys,numericalError}=decision
  if(!Array.isArray(catalogueKeys)||!Array.isArray(coordinates)||!Array.isArray(selectedKeys)||
    !Number.isFinite(numericalError)||numericalError<0)
    throw new Error('Invalid frozen joint decision')
  const dims=envelope.axes.length
  if(coordinates.some(row=>row.auditPrefix===true)&&!envelope.auditWidths)return incomplete('missing-audit-prefix-envelope')
  const intervals=coordinates.map(row=>{
    if(!Array.isArray(row.center)||row.center.length!==dims||
      row.center.some((v,i)=>!Number.isFinite(v)||v>1||(i!==2&&v<0)))
      throw new Error('Invalid normalized joint decision coordinate')
    // Measured tuning centers use the matched-panel discrepancy envelope;
    // forecast centers use the separate prediction error envelope.
    const widths=row.auditPrefix===true?envelope.auditWidths:row.measured===true?envelope.panelWidths:envelope.widths
    return {key:row.key,measured:row.measured===true,
      qualified:row.measured===true&&(provisional||row.independentlyObserved===true),
      lower:row.center.map((v,i)=>i===2?v-widths[i]:Math.max(0,v-widths[i])),
      upper:row.center.map((v,i)=>Math.min(1,v+widths[i]))}
  })
  const qualityResolution=envelope.qualityResolution.map(v=>Math.min(1,v))
  // Keep uncertain nominees in the optimistic catalogue, but exclude them
  // from the feasible lower-bound set. A supported audited subset can
  // qualify if its loss against the full three-slot upper bound is small.
  const byKey=new Map(intervals.map(row=>[row.key,row]))
  if(selectedKeys.length>3||new Set(selectedKeys).size!==selectedKeys.length||
    selectedKeys.some(key=>!byKey.get(key)?.qualified))
    return incomplete('incomplete-catalogue-or-independent-selected-set')
  const feasibleSelectedKeys=selectedKeys.filter(key=>byKey.get(key).lower[2]>0)
  const bounds=boundJointRecommendationGap({catalogueKeys,intervals,selectedKeys:feasibleSelectedKeys,qualityResolution})
  if(!bounds)return incomplete('incomplete-catalogue-or-independent-selected-set')
  const feasibility={feasible:0,uncertain:0,infeasible:0,selected:[]}
  for(const row of intervals){
    const status=row.lower[2]>0?'feasible':row.upper[2]<=0?'infeasible':'uncertain'
    feasibility[status]++
    if(selectedKeys.includes(row.key))feasibility.selected.push({key:row.key,status,
      lowerSavings:row.lower[2],upperSavings:row.upper[2]})
  }
  // Discovery converges on the at-most-three-set utility (G3). Bounds
  // for smaller cardinalities remain available for the separate redundancy
  // decision; an unresolved two-slot optimum must not block a valid G3.
  const gapWithNumericalError=bounds.gap+numericalError
  const statisticallyAdequate=selectedKeys.length>0&&bounds.covered&&bounds.anchored&&
    gapWithNumericalError<=envelope.utilityResolution
  return {evidenceKind:'joint-decision-replay',status:statisticallyAdequate?'statistical-criteria-met':'statistical-criteria-unresolved',
    envelope,bounds,gapWithNumericalError,numericalError,statisticallyAdequate,
    coveredCoordinateKeys:intervals.map(row=>row.key),
    coveredRawJointQualityKeys:bounds.covered?intervals.map(row=>row.key):[],
    liveQualification:false,economicStoppingEvaluated:false,replayComplete:true,
    provisional,selectedKeys:[...selectedKeys],feasibleSelectedKeys,feasibility,shadowOnly:true}
}


/** Construct a frozen live epoch in the same normalized objective domain as
 * replay. Missing coordinates, mismatched effort projections and unknown
 * numerical error prevent even provisional adequacy. No live stop or export. */
export function evaluateLiveJointEpoch({envelope,excludedSources,scope,sourceSha256,catalogue,measured,forecasts,
  sourceBytes,durationSeconds,retainedBytesPerSecond,maximumVideoRate,numericalError,comparable,qualityBasis='symmetric-filtered',
  auditRows,auditSelectedKeys,effortReference}) {
  const incomplete=reason=>({status:'insufficient-evidence',reason,shadowOnly:true,liveQualification:false})
  if(!envelope.widths)return incomplete(envelope.status)
  if(scope!==envelope.scope||!validHash(sourceSha256)||excludedSources.includes(sourceSha256))
    throw new Error('Live joint calibration scope or source mismatch')
  if(!positive(sourceBytes)||!positive(durationSeconds)||!positive(maximumVideoRate)||
    !Number.isFinite(retainedBytesPerSecond)||retainedBytesPerSecond<0||
    !Number.isFinite(numericalError)||numericalError<0)return incomplete('unavailable-source-projection-or-numerical-bound')
  const utilityAxes=recommendationUtilityAxes(effortReference)
  const physicalAxes=['mean','p5','savings',...(effortReference===undefined?[]:['encode-effort'])]
  if(JSON.stringify(envelope.axes)!==JSON.stringify(physicalAxes))return incomplete('incompatible-physical-calibration-axes')
  const options={sourceBytes,durationSeconds,retainedBytesPerSecond,maximumVideoRate,candidateKey:candidateEncodingKey,
    comparable,qualityBasis,includeEffort:envelope.axes.length===4,effortReference}
  const byKey=new Map(measured.filter(comparable).map(row=>[candidateEncodingKey(row),row]))
  const audited=new Map()
  if(auditRows!==undefined){
    if(!envelope.auditWidths)return incomplete('missing-audit-prefix-envelope')
    if(!Array.isArray(auditRows)||!Array.isArray(auditSelectedKeys)||!auditSelectedKeys.length)
      return incomplete('missing-audited-selection')
    for(const row of auditRows){
      const key=candidateEncodingKey(row)
      if(!byKey.has(key)||audited.has(key)||!comparable(row))
        return incomplete('incompatible-audit-coordinate')
      audited.set(key,row)
    }
    if(auditSelectedKeys.some(key=>!audited.has(key)))return incomplete('missing-audited-selection')
  }
  // An independently observed feasible coordinate can rescue an oversized
  // base estimate. Keep base centers for unaudited coordinates.
  const compatibleSelection=set=>set?.keys.length&&JSON.stringify(set.axes)===JSON.stringify(physicalAxes)&&
    JSON.stringify(set.utilityAxes)===JSON.stringify(utilityAxes)
  const baseSelection=measuredRecommendationSet(measured,options)
  const selection=compatibleSelection(baseSelection)?baseSelection:auditRows&&measuredRecommendationSet(auditRows,options)
  if(!compatibleSelection(selection))return incomplete('unavailable-compatible-measured-set')
  const centers=[]
  for(const point of catalogue){
    const key=candidateEncodingKey(point), row=audited.get(key)??byKey.get(key), q=row&&recommendationQuality(row,qualityBasis)
    const g=forecasts.get(key)
    const center=jointCoordinateCenter(row,g,{...options,effortReference:selection.effortReference,
      includeEffort:envelope.axes.length===4},q)
    if(!center)return incomplete('missing-or-invalid-coordinate-center')
    centers.push({key,center,measured:Boolean(row),independentlyObserved:audited.has(key),auditPrefix:audited.has(key)})
  }
  const evaluation=evaluateJointDecisionEnvelope(envelope,{scope,sourceSha256,catalogueKeys:catalogue.map(candidateEncodingKey),
    coordinates:centers,selectedKeys:auditSelectedKeys??selection.keys,numericalError},excludedSources,{provisional:auditRows===undefined})
  return {...evaluation,axes:[...envelope.axes],utilityAxes:[...utilityAxes],effortReference:selection.effortReference}
}


/** Shared normalized center, including signed whole-container savings. */
function jointCoordinateCenter(row,g,options,q=row&&recommendationQuality(row,options.qualityBasis)){
  const {sourceBytes,durationSeconds,retainedBytesPerSecond,maximumVideoRate,includeEffort,effortReference}=options
  const effort=row?recommendationEncodeEffort(row):Math.expm1(g?.logEncodeEffort)
  const rate=row?recommendationVideoRate(row):Math.exp(g?.logRate)*maximumVideoRate
  const center=[row?q?.mean/100:g?.mean,row?q?.p5/100:g?.p5,
    1-(rate+retainedBytesPerSecond)*durationSeconds/sourceBytes,
    ...(includeEffort?[Math.max(0,1-effort/effortReference)]:[])]
  if(!positive(rate)||!center.every(Number.isFinite)||center.some((v,i)=>v>1||(i!==2&&v<0))||
    (includeEffort&&(!positive(effort)||!positive(effortReference))))return undefined
  return center
}

/** Observe the real adaptive policy without passing reference outcomes to it.
 * Truth is the terminal reserved measurement panel, NOT whole-file truth.
 * Retain maxima per title and projection, rather than an epoch x catalogue
 * tensor. A missed eligible epoch prevents a complete receipt. */
export function createJointReferenceObserver(report,{scope,sourceSha256,catalogue,tuningWindows,auditWindows,options,sameMetricContract}){
  const p=report?.jointCataloguePanels
  const keys=catalogue.map(candidateEncodingKey),domain=new Set(keys)
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
  if(!validHash(scope)||!validHash(sourceSha256)||report?.sourceIdentity?.sha256!==sourceSha256||
    report.jointDecisionScope!==scope||p?.status!=='catalogue-panels-observed'||
    report.executionMode!=='isolated-search'||report.grainPolicy!=='preserve'||
    !same(p.catalogue?.map(candidateEncodingKey),keys)||domain.size!==keys.length||!keys.length||
    !same(p.tuningWindows,tuningWindows)||!same(p.auditWindows,auditWindows)||
    !['sourceBytes','durationSeconds','retainedBytesPerSecond','maximumVideoRate'].every(k=>p[k]===options[k])||
    !Array.isArray(p.audit)||p.audit.length!==keys.length||!Array.isArray(report.measurements)||report.measurements.length!==keys.length)
    throw new Error('Joint reference panel scope, source or coordinate domain mismatch')
  const truth=new Map(p.audit.map(row=>[candidateEncodingKey(row),row]))
  const baseline=new Map(report.measurements.map(row=>[candidateEncodingKey(row),row]))
  if(truth.size!==keys.length||baseline.size!==keys.length||keys.some(k=>!truth.has(k)||!baseline.has(k)||
    !options.comparable(truth.get(k))||!options.comparable(baseline.get(k))||
    !sameMetricContract(truth.get(k).metricBasis,baseline.get(k).metricBasis)))
    throw new Error('Incomplete or incompatible joint reference coordinates')
  return createReferenceTrajectory({scope,sourceSha256,keys,truth,options,truthOptions:options,sameMetricContract})
}

function createReferenceTrajectory({scope,sourceSha256,keys,truth,options,truthOptions,sameMetricContract,fullFileEvidence,outputQualityBinding}){
  const domain=new Set(keys)
  const groups=new Map()
  let skipped=0
  const maximum=(target,row)=>row.forEach((v,i)=>{target[i]=Math.max(target[i],v)})
  return {
    observe({measured,forecasts,auditRows,effortReference,eligible=true}){
      if(!eligible){skipped++;return}
      const baseSet=measuredRecommendationSet(measured,{...options,effortReference})
      const set=baseSet?.keys.length?baseSet:auditRows&&measuredRecommendationSet(auditRows,{...options,effortReference})
      if(!set?.keys.length){skipped++;return}
      const axes=set.axes,dims=axes.length,key=axes.join(',')
      const group=groups.get(key)??{axes,epochs:0,missingEpochs:0,auditEpochs:0,
        panel:Array(dims).fill(0),forecast:Array(dims).fill(0),audit:Array(dims).fill(0),
        physicalPanelResolution:undefined,physicalEpochs:0,missingPhysicalEpochs:0,
        outputQuality:[0,0,0,0],outputQualityCount:0,
        utility:[0,0,0],counts:{panel:0,forecast:0,audit:0,utility:0}}
      groups.set(key,group);group.epochs++
      const projection={...options,includeEffort:dims===4,effortReference:set.effortReference}
      const actual=new Map(measured.filter(options.comparable).map(row=>[candidateEncodingKey(row),row]))
      const audited=new Map((auditRows??[]).map(row=>[candidateEncodingKey(row),row]))
      let missing=audited.size!==(auditRows??[]).length||[...actual.keys(),...audited.keys()].some(k=>!domain.has(k))
      if(auditRows!==undefined)group.auditEpochs++
      for(const k of keys){
        const row=audited.get(k)??actual.get(k), target=truth.get(k)
        const center=jointCoordinateCenter(row,forecasts?.get(k),projection)
        const expected=jointCoordinateCenter(target,undefined,{...truthOptions,includeEffort:dims===4,effortReference:set.effortReference})
        if(!center||!expected||(row&&(!options.comparable(row)||!sameMetricContract(row.metricBasis,target.metricBasis)))){
          missing=true;continue
        }
        const kind=audited.has(k)?'audit':row?'panel':'forecast'
        maximum(group[kind],center.map((v,i)=>Math.abs(v-expected[i])))
        group.counts[kind]++
        if(fullFileEvidence&&kind==='audit'){
          const prediction=fourVmaf(row), actualQuality=fourVmaf(target)
          if(validFourVmaf(prediction)&&validFourVmaf(actualQuality)){
            maximum(group.outputQuality,prediction.map((v,i)=>Math.max(0,v-actualQuality[i])))
            group.outputQualityCount++
          }
        }
      }
      // Compare utility on the matched revealed domain, with the same
      // frozen reference. The complete-domain panel residual is captured
      // separately and may not be substituted for missing trajectory epochs.
      const panelRows=[...actual.values()].map(row=>audited.get(candidateEncodingKey(row))??row)
      const truthRows=panelRows.map(row=>truth.get(candidateEncodingKey(row)))
      let differences
      if(fullFileEvidence){
        const a=measuredRecommendationSet(panelRows,projection)
        const b=measuredRecommendationSet(truthRows,{...truthOptions,includeEffort:dims===4,effortReference:set.effortReference})
        if(a&&b&&[a,b].every(s=>!s.keys.length||s.axes.length===dims)){
          const bound=(s,k)=>s.bounds.find(row=>row.k===k)??{lower:0,upper:0}
          differences=[1,2,3].map(k=>{
            const x=bound(a,k),y=bound(b,k)
            return Math.max(Math.abs(x.lower-y.upper),Math.abs(x.upper-y.lower))
          })
        }
      }else {
        const matched=matchedRecommendationPanelEvidence(panelRows,truthRows,projection)
        differences=matched?.utilityDifferenceUpperEstimates
        if(dims===4&&panelRows.length>1&&!audited.size){
          const physical=matched?.physicalPanelResolution
          if(!physical)group.missingPhysicalEpochs++
          else {
            group.physicalEpochs++
            if(!group.physicalPanelResolution)group.physicalPanelResolution={...physical.widths}
            else for(const k of Object.keys(physical.widths))
              group.physicalPanelResolution[k]=Math.max(group.physicalPanelResolution[k],physical.widths[k])
          }
        }
      }
      if(!differences)missing=true
      else {maximum(group.utility,differences);group.counts.utility++}
      if(missing)group.missingEpochs++
    },
    finish({auditCompleted,interrupted}){
      return {evidenceKind:'live-joint-reference-trajectory',scope,sourceSha256,
        target:fullFileEvidence?'complete-encoded-file':'terminal-reserved-panel',skipped,liveQualification:false,statisticalCoverage:false,
        titles:[...groups.values()].map(g=>({
          sourceSha256,scope,axes:g.axes,...(fullFileEvidence?{fullFileEvidence}:{}),complete:!interrupted&&auditCompleted===true&&g.missingEpochs===0&&
            g.auditEpochs>0&&Object.values(g.counts).every(n=>n>0),
          panelDifferences:[g.panel],residuals:[g.forecast],auditPrefixResiduals:[g.audit],utilityDifferences:[g.utility],
          ...(g.physicalEpochs>0&&g.missingPhysicalEpochs===0?{physicalPanelResolution:{
            contract:'matched-physical-panel-resolution-v1',widths:g.physicalPanelResolution,
            epochs:g.physicalEpochs,sourceBytes:options.sourceBytes,sourceDurationSeconds:options.durationSeconds}}:{}),
          ...(fullFileEvidence&&outputQualityBinding&&g.outputQualityCount>0&&g.outputQualityCount===g.counts.audit?
            {outputQualityBinding,outputQualityOverstatement:g.outputQuality}:{}),
          epochs:g.epochs,missingEpochs:g.missingEpochs,auditEpochs:g.auditEpochs,counts:g.counts
        })) }
    }
  }
}


/** Reference capture and the measured shadow policy must never seed their
 * decisions with cached outcomes from the hidden reference panel. The
 * ordinary production/research cache path is unchanged. */
export function usesIsolatedJointEvidence(options) {
  return Boolean(options.jointPanelCapture||options.jointReference||options.jointCalibrationShadow)
}

/** Assemble a shadow-only calibration receipt from explicitly assigned,
 * source-disjoint live trajectory reports. No automatic reassignment,
 * selection of favorable residuals, or fabricated missing evidence. */
export function assembleJointReferenceCalibration({training,calibration,axes,alpha,numericalError,titleGroups}) {
  if(numericalError!==undefined&&(!Number.isFinite(numericalError)||numericalError<0))throw new Error('Invalid supplied numerical error bound')
  if(!Array.isArray(training)||!Array.isArray(calibration)||
    !Array.isArray(axes)||training.length<2)throw new Error('Require explicit training and calibration reports')
  let scope
  const extract=report=>{
    const receipt=report?.jointReferenceTrajectory
    if(receipt?.evidenceKind!=='live-joint-reference-trajectory'||
      receipt.target!=='terminal-reserved-panel'||receipt.liveQualification!==false||
      receipt.statisticalCoverage!==false||!validHash(receipt.scope)||
      !validHash(receipt.sourceSha256)||report.sourceIdentity?.sha256!==receipt.sourceSha256||
      report.jointDecisionScope!==receipt.scope||!Array.isArray(receipt.titles))
      throw new Error('Require source-bound live reference trajectory evidence')
    if(scope===undefined)scope=receipt.scope
    if(scope!==receipt.scope)throw new Error('Incompatible reference trajectory scope')
    const matches=receipt.titles.filter(t=>JSON.stringify(t.axes)===JSON.stringify(axes))
    if(matches.length!==1)throw new Error('Missing or duplicate reference projection')
    const t=matches[0]
    if(t.complete!==true||t.sourceSha256!==receipt.sourceSha256||t.scope!==scope||
      t.missingEpochs!==0||!Number.isSafeInteger(t.epochs)||t.epochs<1||
      !Number.isSafeInteger(t.auditEpochs)||t.auditEpochs<1||
      !['panel','forecast','audit','utility'].every(k=>Number.isSafeInteger(t.counts?.[k])&&t.counts[k]>0))
      throw new Error('Incomplete live reference trajectory')
    return {sourceSha256:t.sourceSha256,scope,complete:true,panelDifferences:t.panelDifferences,
      residuals:t.residuals,auditPrefixResiduals:t.auditPrefixResiduals,utilityDifferences:t.utilityDifferences,
      ...(t.physicalPanelResolution?{physicalPanelResolution:t.physicalPanelResolution}:{})}
  }
  const trainingTitles=training.map(extract),calibrationTitles=calibration.map(extract)
  const input={scope,axes,alpha,training:trainingTitles,calibration:calibrationTitles}
  const envelope=calibrateJointDecisionResolution(input)
  const empiricalResolution=deriveEmpiricalPanelResolution(input,titleGroups)
  return {evidenceKind:'joint-reference-calibration',target:'terminal-reserved-panel',
    calibration:input,envelope,empiricalResolution,...(numericalError!==undefined?{numericalError,numericalErrorEvidence:'supplied-bound'}:{}),shadowOnly:true,liveQualification:false}
}

/** Read the physical paired-panel evidence already retained by the reference
 * observer. A caller must supply an explicit source-to-content-group roster;
 * unique file hashes alone are not independent. This is a shadow estimate,
 * not an authorized production preference or convergence certificate. */
function deriveEmpiricalPanelResolution({scope,alpha,training,calibration},titleGroups){
  const base={contract:'empirical-panel-resolution-shadow-v1',scope,alpha,liveQualification:false}
  const unavailable=reason=>({...base,status:'unavailable',reason})
  if(!Array.isArray(titleGroups))return unavailable('missing-declared-title-groups')
  const all=[...training,...calibration],sources=new Set(all.map(t=>t.sourceSha256))
  const bySource=new Map(),groups=new Set()
  for(const row of titleGroups){
    if(!sources.has(row?.sourceSha256)||bySource.has(row.sourceSha256)||
      typeof row.titleGroup!=='string'||!row.titleGroup.trim()||groups.has(row.titleGroup))
      return unavailable('invalid-or-overlapping-title-groups')
    bySource.set(row.sourceSha256,row.titleGroup);groups.add(row.titleGroup)
  }
  if(bySource.size!==sources.size)return unavailable('incomplete-title-group-roster')
  const keys=['qualityMean','qualityP5','savingsRelative','encodeEffortSecondsPerSourceSecond','encodeTimeRelative']
  const physical=title=>{
    const p=title.physicalPanelResolution
    if(p?.contract!=='matched-physical-panel-resolution-v1'||!Number.isSafeInteger(p.epochs)||p.epochs<1||
      !positive(p.sourceBytes)||!positive(p.sourceDurationSeconds)||!p.widths)return undefined
    const v=keys.map(k=>p.widths[k])
    return v.every(x=>Number.isFinite(x)&&x>=0)?v:undefined
  }
  const fit=training.map(physical),held=calibration.map(physical)
  if(fit.some(v=>!v)||held.some(v=>!v))return unavailable('missing-compatible-physical-panel-evidence')
  const scales=keys.map((_,i)=>median(fit.map(v=>v[i])))
  if(!scales.every(positive))return unavailable('unresolved-training-resolution')
  const scores=held.map(v=>Math.max(...v.map((x,i)=>x/scales[i])))
  const {rank,residual}=independentTitleUpperQuantile(scores,alpha)
  if(residual===null)return {...unavailable('insufficient-independent-titles'),rank}
  const widths=scales.map(s=>s*residual)
  if(!widths.every(positive))return unavailable('unrepresentable-or-degenerate-resolution')
  return {...base,status:'finite-shadow-resolution',independence:'declared-title-group-research-only',
    trainingGroups:training.map(t=>bySource.get(t.sourceSha256)),
    calibrationGroups:calibration.map(t=>bySource.get(t.sourceSha256)),rank,residual,
    widths:Object.fromEntries(keys.map((key,i)=>[key,widths[i]]))}
}


/** Collect a complete frozen coordinate domain, including oversized encodes.
 * A failed or unaligned coordinate cannot become an invented numeric target. */
export function resolveFullFileReferencePilot(plan, sourceKey, catalogue) {
  if (plan === true) return undefined
  const { sourceKey: expected, candidateKeys, timeoutSeconds } = plan ?? {}
  if (!validHash(sourceKey) || expected !== sourceKey || !Array.isArray(candidateKeys) ||
      !candidateKeys.length || candidateKeys.length > 64 || new Set(candidateKeys).size !== candidateKeys.length ||
      !Number.isInteger(timeoutSeconds) || timeoutSeconds < 1 || timeoutSeconds > 86400)
    throw new Error('Invalid bounded full-file reference pilot')
  const wanted=new Set(candidateKeys), legal=new Map()
  for(const point of catalogue){
    const key=candidateEncodingKey(point)
    if(wanted.has(key))legal.set(key,point)
    if(legal.size===wanted.size)break
  }
  const points = candidateKeys.map(key=>legal.get(key))
  if(points.some(point=>!point))throw new Error('Reference pilot contains a coordinate outside the capability catalogue')
  return { points, timeoutSeconds }
}

/** Offline sample-to-full quality audit. Title groups are declared by the
 * corpus owner; filesystem identity binds observations but cannot establish
 * independence across copies. Never return a live qualification receipt. */
export function evaluateSampleToFullQualityShadow({training, calibration, validation, alpha=.05, floors}={}) {
  const axes=outputQualityAxes
  const scoresValid=values=>values.every(x=>Number.isFinite(x)&&x>=0&&x<=100)
  if(!Array.isArray(training)||training.length<2||!Array.isArray(calibration)||!calibration.length||
    !Array.isArray(validation)||!validation.length||!positive(alpha)||alpha>=1||
    !floors||!scoresValid(axes.map(axis=>floors[axis])))
    throw new Error('Require frozen quality floors and separate training, calibration and validation titles')
  const usedTitles=new Set(), usedSources=new Set()
  let contract
  const extract=({titleGroup, discovery, capture})=>{
    const report=discovery?.report??discovery, reference=capture?.reference, sourceKey=report?.sourceIdentity?.key
    if (typeof titleGroup!=='string'||!titleGroup.trim()||usedTitles.has(titleGroup)||!validHash(sourceKey)||
      usedSources.has(sourceKey)||report.sourceIdentity.kind!=='filesystem-v1'||capture.sourceIdentity?.key!==sourceKey||
      reference?.sourceKey!==sourceKey||capture.evidenceKind!=='bounded-full-file-reference-pilot-v1'||
      reference.fullFileEvidence?.coverage!=='all-aligned-frames'||reference.fullFileEvidence.catalogueComplete!==false||
      !Number.isSafeInteger(reference.sourceFrames)||reference.sourceFrames<1||
      !Array.isArray(reference.rows)||!reference.rows.length||reference.fullFileEvidence.coordinateCount!==reference.rows.length||
      !validHash(capture.capabilityFingerprint)||!validHash(capture.measurementFingerprint))
      throw new Error('Invalid or overlapping bounded quality shadow title')
    usedTitles.add(titleGroup);usedSources.add(sourceKey)
    const keys=new Set()
    return reference.rows.map(output=>{
      const key=candidateEncodingKey(output)
      if(keys.has(key))throw new Error('Duplicate whole-file coordinate')
      keys.add(key)
      const receipts=report.selectionReceipts?.filter(row=>row.candidateKey===key&&
        row.commandFingerprint===output.commandFingerprint&&row.sourceKey===sourceKey&&
        row.capabilityFingerprint===capture.capabilityFingerprint&&row.measurementFingerprint===capture.measurementFingerprint)
      const receipt=receipts?.length===1?receipts[0]:undefined
      const sample=receipt&&report.recommendations?.find(row=>row.candidateKey===key&&
        row.sampleResponseFingerprint===receipt.auditResponseFingerprint)
      const sampleDenoised=sample?.pooledStructuralVmaf, fullDenoised=output.pooledStructuralVmaf
      const predicted=[sample?.vmafMean,sample?.vmafP5,sampleDenoised?.vmafMean,sampleDenoised?.vmafP5]
      const actual=[output.vmafMean,output.vmafP5,fullDenoised?.vmafMean,fullDenoised?.vmafP5]
      const windows=receipt?.auditPlan?.windows, sampleWindows=sample?.qualityWindows
      const aligned=Array.isArray(windows)&&windows.length>0&&Array.isArray(sampleWindows)&&
        sampleWindows.length===windows.length&&windows.every((w,i)=>w.startSeconds===sampleWindows[i].startSeconds&&
          w.durationSeconds===sampleWindows[i].durationSeconds&&Number.isSafeInteger(sampleWindows[i].frames)&&sampleWindows[i].frames>0)&&
        sampleWindows.reduce((n,w)=>n+w.frames,0)===sampleDenoised?.frames
      if (!receipt||!['audited-staging-recommendation','calibrated-full-file-recommendation'].includes(receipt.qualification)||
        !receipt.auditPlan?.independent||!aligned||receipt.grainPolicy!=='preserve'||
        !Number.isSafeInteger(receipt.measurementVersion)||!receipt.qualificationTimingMode||
        !positive(receipt.sampleDurationSeconds)||!Array.isArray(receipt.samplePositions)||!receipt.samplePositions.length||
        fullDenoised?.frames!==reference.sourceFrames||
        output.frameCount!==reference.sourceFrames||output.outputFrameCount!==reference.sourceFrames||
        output.streamsVerified!==true||!Number.isSafeInteger(output.actualOutputBytes)||output.actualOutputBytes<1||
        !positive(output.actualEncodeWallMs)||output.metricBasis?.model!==SDR_VMAF_V1_MODEL||
        !sameOptimizationMetricContract(sample?.metricBasis,output.metricBasis)||!scoresValid(predicted)||!scoresValid(actual))
        throw new Error('Missing comparable approved sample and complete full-file quality')
      // Individual plan keys can include source identity. Freeze the
      // declared window policy instead of demanding the same title key.
      const policy=JSON.stringify([receipt.measurementVersion,receipt.qualificationTimingMode,receipt.samplePositions,
        receipt.sampleDurationSeconds,receipt.capabilityFingerprint,receipt.grainPolicy,receipt.qualityProfile,
        receipt.outputContainer,output.metricBasis.model,output.metricBasis.qualityContract])
      if(contract!==undefined&&contract!==policy)throw new Error('Incompatible quality shadow measurement policy')
      contract=policy
      return {predicted, actual}
    })
  }
  const fit=training.map(extract), held=calibration.map(extract), blind=validation.map(extract)
  const evidenceKind='sample-to-full-quality-shadow-v1'
  const result={evidenceKind,axes,alpha,liveQualification:false,publicationQualified:false,
    independence:'declared-title-group-research-only',counts:{training:fit.length,calibration:held.length,validation:blind.length}}
  const titleLoss=rows=>axes.map((_,i)=>Math.max(0,...rows.map(row=>row.predicted[i]-row.actual[i])))
  const envelope=fitOutputQualityEnvelope(fit.map(titleLoss),held.map(titleLoss),alpha)
  if(envelope.status!=='available')return {...result,...envelope}
  const {rank,scales,widths}=envelope
  let coveredTitles=0, signals={supported:0,inconclusive:0,belowFloor:0,falseAccept:0,falseBelowFloorFlags:0}
  for(const rows of blind){
    if(titleLoss(rows).every((loss,i)=>loss<=widths[i]))coveredTitles++
    for(const {predicted, actual} of rows){
      const supports=axes.every((axis,i)=>predicted[i]-widths[i]>=floors[axis])
      const actuallyFeasible=axes.every((axis,i)=>actual[i]>=floors[axis])
      const belowFloor=axes.some((axis,i)=>predicted[i]<floors[axis])
      if(supports) {
        signals.supported++
        if(!actuallyFeasible)signals.falseAccept++
      } else if(belowFloor) {
        // Diagnostic only: a one-sided lower bound cannot prove rejection.
        signals.belowFloor++
        if(actuallyFeasible)signals.falseBelowFloorFlags++
      } else signals.inconclusive++
    }
  }
  const n=blind.length, observed=coveredTitles/n, z=1.6448536269514722
  const lower95=(observed+z*z/(2*n)-z*Math.sqrt((observed*(1-observed)+z*z/(4*n))/n))/(1+z*z/n)
  return {...result,status:'shadow-evaluated',rank,scales,widths,floors,signals,
    heldOutCoverage:{coveredTitles,titleCount:n,observed,lower95:Math.max(0,lower95),interval:'one-sided-wilson'}}
}

export async function captureFullFileReference({catalogue,sourceFrames,scope,sourceKey,contentSha256,sourceIdentityKind,measure,signal,readCoordinate,recordCoordinate,commandFingerprint,sameMetricContract,metricBasis}){
  if(!validHash(scope)||!validHash(sourceKey)||sourceIdentityKind!=='filesystem-v1'||!validHash(contentSha256)||
    !Number.isSafeInteger(sourceFrames)||sourceFrames<1||!Array.isArray(catalogue)||!catalogue.length)
    throw new Error('Invalid full-file reference domain')
  const keys=catalogue.map(candidateEncodingKey)
  if(new Set(keys).size!==keys.length)throw new Error('Duplicate full-file reference coordinate')
  if(Boolean(readCoordinate)!==Boolean(recordCoordinate))throw new Error('Require paired full-file checkpoint operations')
  if(readCoordinate&&(!commandFingerprint||!sameMetricContract||!metricBasis))throw new Error('Require exact full-file checkpoint binding')
  const rows=[]
  let reusedCoordinates=0
  for(const [index,point] of catalogue.entries()){
    signal?.throwIfAborted()
    const validate=row=>{
    const q=row?.pooledStructuralVmaf
    if(!row||candidateEncodingKey(row)!==keys[index]||!positive(row.actualOutputBytes)||
      !Number.isSafeInteger(row.actualOutputBytes)||!positive(row.actualEncodeWallMs)||
      row.frameCount!==sourceFrames||row.outputFrameCount!==sourceFrames||q?.frames!==sourceFrames||
      ![row.vmafMean,row.vmafP5,q?.vmafMean,q?.vmafP5].every(v=>Number.isFinite(v)&&v>=0&&v<=100)||
      !Number.isFinite(row.cambiMean)||row.cambiMean<0||row.streamsVerified!==true||
      !validHash(row.commandFingerprint)||!row.metricBasis||
      (commandFingerprint&&row.commandFingerprint!==commandFingerprint(point))||
      (sameMetricContract&&!sameMetricContract(metricBasis,row.metricBasis)))
      throw new Error('Incomplete full-file reference coordinate: '+keys[index])
      return row
    }
    const identity=digest(['full-file-dual-reference-coordinate-v1',scope,sourceKey,contentSha256,sourceFrames,
      keys[index],commandFingerprint?.(point),metricBasis])
    const cached=readCoordinate?await readCoordinate(identity):undefined
    let row
    if(cached!==undefined){
      row=validate(cached)
      reusedCoordinates++
    }else{
      row=validate(await measure(point))
      // Once verified, checkpoint even if cancellation arrived immediately
      // after verification completed.
      if(recordCoordinate)row=validate(await recordCoordinate(identity,row))
    }
    rows.push(row)
    signal?.throwIfAborted()
  }
  const referenceFingerprint=digest(['optimstream-full-file-dual-reference-v1',scope,sourceKey,contentSha256,sourceFrames,keys,rows])
  return {status:'catalogue-full-files-observed',scope,sourceKey,rows,sourceFrames,keys,reusedCoordinates,
    fullFileEvidence:{target:'complete-encoded-file',coverage:'all-aligned-frames',rateBasis:'actual-container-bytes',
      effortBasis:'actual-full-encode-wall-time',catalogueComplete:true,coordinateCount:rows.length,sourceIdentityKind,statisticalCoverage:false,contentSha256,referenceFingerprint},
    publicationQualified:false}
}

/** Whole-file references are hidden truth, not reusable sample observations.
 * Their actual container bytes and full-encode elapsed time are normalized
 * independently of the sample's retained-stream estimate. */
export function createFullFileReferenceObserver(report,{scope,sourceKey,contentSha256,catalogue,tuningWindows,auditWindows,
  options,sameMetricContract,metricBasis,commandFingerprint,measurementFingerprint,capabilityFingerprint,outputQualityBinding}){
  const r=report?.reference,p=r?.fullFileEvidence,keys=catalogue.map(candidateEncodingKey)
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
  const identityMatches=report?.evidenceKind==='full-file-dual-reference-capture-v1'&&
    validHash(contentSha256)&&p?.contentSha256===contentSha256&&p?.sourceIdentityKind==='filesystem-v1'&&
    p.statisticalCoverage===false&&report.statisticalCoverage===false&&report.publicationQualified===false&&
    validHash(measurementFingerprint)&&report.measurementFingerprint===measurementFingerprint&&
    validHash(capabilityFingerprint)&&report.capabilityFingerprint===capabilityFingerprint
  if(!validHash(scope)||!validHash(sourceKey)||!identityMatches||report?.sourceIdentity?.kind!=='filesystem-v1'||
    report.sourceIdentity.key!==sourceKey||report.fullFileQualificationScope!==scope||
    r?.status!=='catalogue-full-files-observed'||r.scope!==scope||r.sourceKey!==sourceKey||
    p?.target!=='complete-encoded-file'||p.coverage!=='all-aligned-frames'||p.rateBasis!=='actual-container-bytes'||
    p.effortBasis!=='actual-full-encode-wall-time'||p.catalogueComplete!==true||p.coordinateCount!==keys.length||
    !same(r.keys,keys)||!keys.length||new Set(keys).size!==keys.length||
    !Number.isSafeInteger(r.sourceFrames)||r.sourceFrames<1||!Array.isArray(r.rows)||r.rows.length!==keys.length||
    !same(report.tuningWindows,tuningWindows)||!same(report.auditWindows,auditWindows)||
    !['sourceBytes','durationSeconds','retainedBytesPerSecond','maximumVideoRate'].every(k=>report[k]===options[k])||
    p.referenceFingerprint!==digest(['optimstream-full-file-dual-reference-v1',
      scope,sourceKey,contentSha256,r.sourceFrames,keys,r.rows]))
    throw new Error('Incompatible whole-file reference trajectory')
  const truth=new Map()
  for(const [index,row] of r.rows.entries()){
    const q=row.pooledStructuralVmaf
    if(candidateEncodingKey(row)!==keys[index]||!Number.isSafeInteger(row.actualOutputBytes)||row.actualOutputBytes<=0||
      !positive(row.actualEncodeWallMs)||row.frameCount!==r.sourceFrames||row.outputFrameCount!==r.sourceFrames||
      q?.frames!==r.sourceFrames||row.streamsVerified!==true||
      ![row.vmafMean,row.vmafP5,q?.vmafMean,q?.vmafP5].every(v=>Number.isFinite(v)&&v>=0&&v<=100)||
      !Number.isFinite(row.cambiMean)||row.cambiMean<0||!sameMetricContract(metricBasis,row.metricBasis)||
      row.commandFingerprint!==commandFingerprint(catalogue[index]))
      throw new Error('Incomplete or incompatible whole-file reference coordinate')
    truth.set(keys[index],{...row,outputBytes:row.actualOutputBytes,sampledDurationSeconds:options.durationSeconds,
      encodingDurationMs:row.actualEncodeWallMs})
  }
  const truthOptions={...options,retainedBytesPerSecond:0,maximumVideoRate:options.sourceBytes/options.durationSeconds}
  return createReferenceTrajectory({scope,sourceSha256:sourceKey,keys,truth,options,truthOptions,sameMetricContract,fullFileEvidence:p,outputQualityBinding})
}

/** One frozen historical-prior corpus is shared by all reference titles
 * and live calibrated use. Empty corpus explicitly means target-only. */
export function canonicalPriorSourceKeys(keys){
  if(!Array.isArray(keys)||keys.some(key=>!validHash(key))||new Set(keys).size!==keys.length)
    throw new Error('Invalid or duplicate training prior source identity')
  return [...keys].sort()
}
export function validReferencePriorEvidence(evidence){
  return evidence?.contract==='training-prior-corpus-v1'&&validHash(evidence.fingerprint)&&
    JSON.stringify(canonicalPriorSourceKeys(evidence.sourceKeys))===JSON.stringify(evidence.sourceKeys)
}
export function assertReferenceTrainingContext(expected,actual){
  if(!validReferencePriorEvidence(expected?.referencePriorEvidence)||!validReferencePriorEvidence(actual?.referencePriorEvidence)||
    !['cold','cache'].includes(expected.referenceSeedPolicy)||expected.referenceSeedPolicy!==actual.referenceSeedPolicy||
    JSON.stringify(expected.referencePriorEvidence)!==JSON.stringify(actual.referencePriorEvidence)||
    !validHash(expected.referenceInitialEvidenceFingerprint)||
    expected.referenceInitialEvidenceFingerprint!==actual.referenceInitialEvidenceFingerprint)
    throw new Error('Reference prior corpus or exact initial evidence changed')
}

/** Fit once from explicitly assigned training/calibration titles, then check
 * the frozen envelope against independent validation titles. No automatic
 * selection of favorable residuals or promotion of a panel-only receipt. */
/** Resolve the source-independent policy before reading its frozen priors.
 * The qualification scope additionally binds the prior corpus and seed mode. */
export function fullFileCalibrationPolicyScope({jointDecisionScope,muxEvidence,encoderPolicy,targetCodec,qualityProfile,videoRateCeiling}){
  if(!validHash(jointDecisionScope))throw new Error('Invalid joint calibration policy scope')
  return digest(['full-file-calibration-policy-v1',jointDecisionScope,muxEvidence,encoderPolicy,targetCodec??null,qualityProfile,videoRateCeiling??null])
}

export function boundFullFileQualificationScope(policyScope,priorEvidence,seedPolicy){
  if(!validHash(policyScope)||!['cold','cache'].includes(seedPolicy))throw new Error('Invalid whole-file qualification scope')
  return digest(['full-file-qualification-v5-policy',policyScope,priorEvidence??'unrestricted-priors',seedPolicy])
}

export function assembleFullFileCalibration({training,calibration,validation,axes,alpha,numericalError,outputQualityPolicy,independentTitleGroups,independenceEvidenceIdentity}){
  if(!Array.isArray(training)||training.length<2||!Array.isArray(calibration)||!Array.isArray(validation)||!validation.length||
    !Array.isArray(axes)||!Number.isFinite(numericalError)||numericalError<0)
    throw new Error('Require separate full-file training, calibration, validation and numerical error evidence')
  let scope,priorEvidence,seedPolicy,policyScope,policyScopeInitialized=false
  const extract=report=>{
    if(!validReferencePriorEvidence(report?.referencePriorEvidence)||!['cold','cache'].includes(report.referenceSeedPolicy)||
      !validHash(report.referenceInitialEvidenceFingerprint))throw new Error('Missing frozen reference prior and initial evidence')
    priorEvidence??=report.referencePriorEvidence
    seedPolicy??=report.referenceSeedPolicy
    if(!policyScopeInitialized){policyScope=report.fullFilePolicyScope;policyScopeInitialized=true}
    if(report.fullFilePolicyScope!==policyScope||policyScope!==undefined&&
      (!validHash(policyScope)||boundFullFileQualificationScope(policyScope,priorEvidence,seedPolicy)!==report.fullFileQualificationScope))
      throw new Error('Incompatible full-file calibration policy scope')
    if(JSON.stringify(priorEvidence)!==JSON.stringify(report.referencePriorEvidence)||seedPolicy!==report.referenceSeedPolicy)
      throw new Error('Incompatible reference prior corpus or seed policy')
    const trajectory=report?.jointReferenceTrajectory
    if(trajectory?.evidenceKind!=='live-joint-reference-trajectory'||trajectory.target!=='complete-encoded-file'||
      trajectory.liveQualification!==false||trajectory.statisticalCoverage!==false||
      report.sourceIdentity?.kind!=='filesystem-v1'||report.sourceIdentity.key!==trajectory.sourceSha256||
      report.fullFileQualificationScope!==trajectory.scope||!validHash(trajectory.scope)||!Array.isArray(trajectory.titles))
      throw new Error('Require source-bound whole-file trajectory')
    scope??=trajectory.scope
    const matches=trajectory.titles.filter(t=>JSON.stringify(t.axes)===JSON.stringify(axes))
    if(scope!==trajectory.scope||matches.length!==1||matches[0].sourceSha256!==trajectory.sourceSha256||
      matches[0].scope!==scope||!['panel','forecast','audit','utility'].every(k=>Number.isSafeInteger(matches[0].counts?.[k])&&matches[0].counts[k]>0))
      throw new Error('Incompatible or incomplete whole-file projection')
    return matches[0]
  }
  const input={scope:undefined,axes,alpha,training:training.map(extract),calibration:calibration.map(extract)}
  const validationTitles=validation.map(extract)
  input.scope=scope
  const receipt={evidenceKind:'full-file-joint-calibration-v1',target:'complete-encoded-file',
    identityContract:'local-filesystem-source-v1',numericalErrorEvidence:'supplied-bound',numericalError,
    calibration:input,validation:validationTitles,priorEvidence,seedPolicy,...(policyScope!==undefined?{policyScope}:{}),
    ...(independentTitleGroups!==undefined?{independentTitleGroups,independenceEvidenceIdentity}:{}),
    ...(outputQualityPolicy!==undefined?{outputQualityPolicy}:{})}
  // Use a synthetic *exclusion-check key*, never a data row or source
  // observation. This key is only needed to invoke the shared validator.
  const reserved=new Set([...input.training,...input.calibration,...validationTitles].map(t=>t.sourceSha256))
  let key=digest(['full-file-calibration-assembly',scope])
  while(reserved.has(key))key=digest([key])
  const qualification=prepareFullFileQualification(receipt,{scope,sourceKey:key})
  return {...receipt,qualificationStatus:qualification.status,qualificationReason:qualification.reason,
    calibrationFingerprint:qualification.fingerprint}
}

const validIndependentFullFileProof=(proof,groupQualified=false)=>validHash(proof?.contentSha256)&&
  (proof.sourceIdentityKind===undefined||groupQualified&&proof.sourceIdentityKind==='filesystem-v1')&&
  proof.target==='complete-encoded-file'&&proof.coverage==='all-aligned-frames'&&
  proof.rateBasis==='actual-container-bytes'&&proof.effortBasis==='actual-full-encode-wall-time'&&
  proof.catalogueComplete===true&&validHash(proof.referenceFingerprint)&&
  Number.isSafeInteger(proof.coordinateCount)&&proof.coordinateCount>0

/** Validate a full-file-targeted calibration assembled from separate
 * training, calibration and validation title trajectories. The caller owns
 * reference collection and title independence; no panel-only receipt is
 * promoted here. Recompute the envelope instead of trusting supplied bounds. */
export function prepareFullFileQualification(receipt,{scope,sourceKey}){
  if(receipt?.evidenceKind!=='full-file-joint-calibration-v1'||receipt.target!=='complete-encoded-file'||
    receipt.identityContract!=='local-filesystem-source-v1'||receipt.numericalErrorEvidence!=='supplied-bound'||
    !Number.isFinite(receipt.numericalError)||receipt.numericalError<0||
    !validHash(scope)||!validHash(sourceKey)||receipt.calibration?.scope!==scope)
    throw new Error('Incompatible full-file qualification contract')
  if(receipt.policyScope!==undefined&&boundFullFileQualificationScope(receipt.policyScope,receipt.priorEvidence,receipt.seedPolicy)!==scope)
    throw new Error('Incompatible registered calibration scope')
  const input=receipt.calibration
  const all=[...input.training,...input.calibration,...(receipt.validation??[])]
  const titleGroups=receipt.independentTitleGroups
  const groupQualified=validHash(receipt.independenceEvidenceIdentity)&&titleGroups&&
    all.every(title=>typeof titleGroups[title.sourceSha256]==='string'&&titleGroups[title.sourceSha256].trim())&&
    new Set(all.map(title=>titleGroups[title.sourceSha256])).size===all.length
  if(titleGroups!==undefined&&!groupQualified)throw new Error('Incomplete or overlapping independent title groups')
  if(groupQualified&&titleGroups[sourceKey]!==undefined&&all.some(title=>titleGroups[title.sourceSha256]===titleGroups[sourceKey]))
    throw new Error('Evaluation title group overlaps calibration cohort')
  const seen=new Set(),contentSeen=new Set()
  if(!Array.isArray(receipt.validation)||!receipt.validation.length)throw new Error('Missing independent full-file validation titles')
  for(const title of all){
    const proof=title.fullFileEvidence
    if(title.scope!==scope||title.complete!==true||!validHash(title.sourceSha256)||seen.has(title.sourceSha256)||
      title.sourceSha256===sourceKey||!validIndependentFullFileProof(proof,groupQualified)||contentSeen.has(proof.contentSha256)||
      !Number.isSafeInteger(title.epochs)||title.epochs<1||title.missingEpochs!==0||
      !Number.isSafeInteger(title.auditEpochs)||title.auditEpochs<1)
      throw new Error('Incomplete, overlapping or incompatible full-file reference trajectory')
    seen.add(title.sourceSha256);contentSeen.add(proof.contentSha256)
  }
  if(receipt.priorEvidence!==undefined){
    if(!validReferencePriorEvidence(receipt.priorEvidence)||!['cold','cache'].includes(receipt.seedPolicy)||
      receipt.priorEvidence.sourceKeys.some(key=>seen.has(key)||key===sourceKey))
      throw new Error('Training prior corpus overlaps reference or evaluation titles')
  }
  const envelope=calibrateJointDecisionResolution(input)
  if(envelope.status!=='finite-joint-decision-envelope'||!envelope.auditWidths)
    return {status:'insufficient-calibration',reason:envelope.status}
  // Evaluate held-out residual coverage on the frozen fitted scales. The
  // validation titles cannot change the envelope or its declared risk.
  const covered=(rows,widths)=>Array.isArray(rows)&&rows.length>0&&rows.every(row=>
    Array.isArray(row)&&row.length===widths.length&&row.every((v,i)=>Number.isFinite(v)&&v>=0&&v<=widths[i]))
  const validation=receipt.validation.map(title=>({sourceKey:title.sourceSha256,covered:
    covered(title.panelDifferences,envelope.panelWidths)&&covered(title.residuals,envelope.widths)&&
    covered(title.auditPrefixResiduals,envelope.auditWidths)&&covered(title.utilityDifferences,Array(3).fill(envelope.utilityResolution))}))
  if(validation.some(row=>!row.covered))return {status:'insufficient-calibration',reason:'held-out-full-file-coverage-failed',validation}
  const outputQuality=receipt.outputQualityPolicy===undefined?undefined:prepareCalibratedOutputQuality(
    input.training,input.calibration,receipt.validation,input.alpha,receipt.outputQualityPolicy)
  if(outputQuality&&outputQuality.status!=='available')return {status:'insufficient-calibration',reason:outputQuality.status,validation}
  let empiricalResolution
  if(groupQualified){
    const declared=[...input.training,...input.calibration].map(title=>({sourceSha256:title.sourceSha256,titleGroup:titleGroups[title.sourceSha256]}))
    const fitted=deriveEmpiricalPanelResolution(input,declared)
    const keys=Object.keys(fitted.widths??{})
    const physicallyCovered=keys.length>0&&receipt.validation.every(title=>{
      const p=title.physicalPanelResolution
      return p?.contract==='matched-physical-panel-resolution-v1'&&Number.isSafeInteger(p.epochs)&&p.epochs>0&&
        positive(p.sourceBytes)&&positive(p.sourceDurationSeconds)&&keys.every(key=>Number.isFinite(p.widths?.[key])&&
          p.widths[key]>=0&&p.widths[key]<=fitted.widths[key])
    })
    empiricalResolution=fitted.status==='finite-shadow-resolution'&&physicallyCovered?
      {...fitted,status:'qualified-physical-resolution',independence:'frozen-title-group-held-out-validation'}:
      {status:'unavailable',reason:fitted.reason??'physical-margin-validation-failed'}
  }
  return {status:'available',target:receipt.target,envelope,excludedSources:[...seen],
    numericalError:receipt.numericalError,validation,...(outputQuality?{outputQuality}:{}),...(empiricalResolution?{empiricalResolution}:{}),
    fingerprint:digest([receipt.evidenceKind,receipt.identityContract,input,receipt.validation,receipt.numericalError,
      ...(groupQualified?[titleGroups,receipt.independenceEvidenceIdentity]:[]),
      ...(receipt.priorEvidence!==undefined?[receipt.priorEvidence,receipt.seedPolicy]:[]),
      ...(receipt.policyScope!==undefined?[receipt.policyScope]:[]),
      ...(receipt.outputQualityPolicy!==undefined?[receipt.outputQualityPolicy]:[])])}
}

/** The ordinary route may consume only an installed receipt from its exact
 * registered, disjoint title cohort. A historical/research envelope is not authority. */
export function prepareRegisteredSearchCalibration(receipt,registration,currentSourceKey){
  const unavailable=reason=>({status:'unavailable',reason})
  const plan=registration?.plan,groups=plan?.independentTitleGroups
  if(registration?.state!=='installed'||!plan||!validHash(currentSourceKey)||!validHash(plan.independenceEvidenceIdentity)||
    !groups||typeof groups[currentSourceKey]!=='string'||!groups[currentSourceKey].trim()||plan.alpha!==.05||
    JSON.stringify(plan.axes)!==JSON.stringify(['mean','p5','savings','encode-effort'])||
    receipt?.policyScope!==plan.policyScope||receipt?.calibration?.scope!==plan.scope||
    receipt.calibration.alpha!==plan.alpha||JSON.stringify(receipt.calibration.axes)!==JSON.stringify(plan.axes)||receipt.numericalError!==plan.numericalError||
    receipt.independenceEvidenceIdentity!==plan.independenceEvidenceIdentity||
    JSON.stringify(receipt.independentTitleGroups)!==JSON.stringify(groups)||
    JSON.stringify(receipt.priorEvidence)!==JSON.stringify(plan.priorEvidence)||receipt.seedPolicy!==plan.seedPolicy)
    return unavailable('no-compatible-installed-independent-cohort')
  const roles=['training','calibration','validation']
  if(roles.some(role=>JSON.stringify(plan[role])!==JSON.stringify((role==='validation'?receipt.validation:receipt.calibration[role])?.map(t=>t.sourceSha256))))
    return unavailable('installed-cohort-role-mismatch')
  const used=[...roles.flatMap(role=>plan[role]),...plan.priorEvidence.sourceKeys]
  if(used.includes(currentSourceKey)||used.some(source=>typeof groups[source]!=='string'||!groups[source].trim()||groups[source]===groups[currentSourceKey]))
    return unavailable('evaluation-title-independence-unavailable')
  const prepared=prepareFullFileQualification(receipt,{scope:plan.scope,sourceKey:currentSourceKey})
  if(prepared.status!=='available'||prepared.fingerprint!==receipt.calibrationFingerprint||
    prepared.empiricalResolution?.status!=='qualified-physical-resolution')return unavailable(prepared.reason??prepared.empiricalResolution?.reason??'unqualified-physical-margins')
  return {...prepared,group:groups[currentSourceKey],planId:registration.planId,priorEvidence:plan.priorEvidence,seedPolicy:plan.seedPolicy}
}

/** A configured calibration may be valid for another metric, container,
 * device or sampling policy. Keep discovery available with an explicit
 * incompatible-scope status rather than applying it or aborting the file. */
/** Installation is explicit and may only activate a validated receipt.
 * No candidate risk, title split or prior selection is inferred from outcomes. */
export async function installFullFileCalibration(receipt,observationStore,expectedActiveFingerprint,planId){
  if(!validHash(receipt?.policyScope)||!validReferencePriorEvidence(receipt.priorEvidence)||
    boundFullFileQualificationScope(receipt.policyScope,receipt.priorEvidence,receipt.seedPolicy)!==receipt.calibration?.scope)
    throw new Error('Require policy-bound whole-file calibration')
  const used=new Set([...receipt.calibration.training,...receipt.calibration.calibration,...receipt.validation].map(row=>row.sourceSha256))
  for(const key of receipt.priorEvidence.sourceKeys)used.add(key)
  let sourceKey=digest(['calibration-installation',receipt.policyScope])
  while(used.has(sourceKey))sourceKey=digest([sourceKey])
  const qualification=prepareFullFileQualification(receipt,{scope:receipt.calibration.scope,sourceKey})
  if(qualification.status!=='available'||receipt.calibrationFingerprint!==qualification.fingerprint||
    receipt.qualificationStatus!=='available')throw new Error('Only independently validated whole-file calibration can be installed')
  // Ensure the exact prior corpus still exists, not just an old file receipt.
  if(await observationStore.trainingPriorFingerprint(receipt.priorEvidence.sourceKeys)!==receipt.priorEvidence.fingerprint)
    throw new Error('Installed calibration prior corpus has changed')
  await observationStore.activateFullFileCalibration(receipt.policyScope,qualification.fingerprint,receipt,expectedActiveFingerprint,planId)
  return {status:'installed',policyScope:receipt.policyScope,scope:receipt.calibration.scope,
    calibrationFingerprint:qualification.fingerprint,seedPolicy:receipt.seedPolicy}
}

/** Assign a predeclared independent title roster before observing outcomes.
 * The declared risk determines the minimum finite calibration rank; the
 * caller owns training/validation counts, not individual title roles. */
export function assignFullFileCalibrationCohort({policyScope,sourceKeys,alpha,trainingCount,validationCount}={}){
  if(!validHash(policyScope)||!Array.isArray(sourceKeys)||sourceKeys.some(key=>!validHash(key))||
    new Set(sourceKeys).size!==sourceKeys.length||!positive(alpha)||alpha>=1||
    !Number.isSafeInteger(trainingCount)||trainingCount<2||!Number.isSafeInteger(validationCount)||validationCount<1)
    throw new Error('Invalid calibration cohort roster')
  const calibrationCount=sourceKeys.length-trainingCount-validationCount
  if(calibrationCount<1||Math.ceil((calibrationCount+1)*(1-alpha))>calibrationCount)
    throw new Error('Insufficient independent calibration titles')
  const ordered=[...sourceKeys].map(key=>({key,rank:digest(['calibration-cohort-assignment-v1',policyScope,key])}))
    .sort((a,b)=>a.rank.localeCompare(b.rank)||a.key.localeCompare(b.key)).map(row=>row.key)
  return {training:ordered.slice(0,trainingCount),calibration:ordered.slice(trainingCount,trainingCount+calibrationCount),
    validation:ordered.slice(trainingCount+calibrationCount)}
}

/** Freeze title roles, axes and risk before collecting the automatic update. */
export async function registerFullFileCalibrationPlan(input,store){
  if(input?.sourceKeys!==undefined){
    if(['training','calibration','validation'].some(role=>input[role]!==undefined))
      throw new Error('Choose a title roster or explicit role assignments, not both')
    input={...input,...assignFullFileCalibrationCohort(input)}
  }
  const {policyScope,priorEvidence,seedPolicy,axes,alpha,numericalError,training,calibration,validation,outputQualityPolicy,
    independentTitleGroups,independenceEvidenceIdentity,timingPolicies}=input??{}
  if(!validHash(policyScope)||!validReferencePriorEvidence(priorEvidence)||!['cold','cache'].includes(seedPolicy)||
    ![['mean','p5','savings'],['mean','p5','savings','encode-effort']].some(a=>JSON.stringify(a)===JSON.stringify(axes))||
    !positive(alpha)||alpha>=1||!Number.isFinite(numericalError)||numericalError<0||
    !Array.isArray(training)||training.length<2||!Array.isArray(calibration)||!calibration.length||
    Math.ceil((calibration.length+1)*(1-alpha))>calibration.length||
    !Array.isArray(validation)||!validation.length||
    outputQualityPolicy!==undefined&&(outputQualityPolicy?.contract!=='calibrated-output-quality-v1'||!validHash(outputQualityPolicy?.binding)||
      !validFourVmaf(outputQualityPolicy?.floors)||.05**(1/validation.length)<1-alpha))
    throw new Error('Invalid frozen full-file calibration plan')
  const keys=[...training,...calibration,...validation]
  if(keys.some(key=>!validHash(key)||priorEvidence.sourceKeys.includes(key))||new Set(keys).size!==keys.length)
    throw new Error('Overlapping calibration plan title assignments')
  if(independentTitleGroups!==undefined||independenceEvidenceIdentity!==undefined||timingPolicies!==undefined){
    if(!validHash(independenceEvidenceIdentity)||!independentTitleGroups||typeof independentTitleGroups!=='object'||
      keys.some(key=>typeof independentTitleGroups[key]!=='string'||!independentTitleGroups[key].trim())||
      new Set(Object.values(independentTitleGroups)).size!==Object.keys(independentTitleGroups).length||!Array.isArray(timingPolicies)||!timingPolicies.length||
      timingPolicies.some(policy=>!validHash(policy?.compatibilityIdentity)||
        !['bracket-supported','extrapolation-shadow'].includes(policy.predictionClass)||
        !Number.isFinite(policy.maximumCqBracketDistance)||policy.maximumCqBracketDistance<0)||
      new Set(timingPolicies.map(policy=>JSON.stringify([policy.compatibilityIdentity,policy.predictionClass,
        policy.maximumCqBracketDistance]))).size!==timingPolicies.length)
      throw new Error('Invalid frozen timing cohort provenance or policy')
  }
  if(await store.trainingPriorFingerprint(priorEvidence.sourceKeys)!==priorEvidence.fingerprint)
    throw new Error('Calibration plan prior corpus has changed')
  const plan={policyScope,scope:boundFullFileQualificationScope(policyScope,priorEvidence,seedPolicy),
    priorEvidence,seedPolicy,axes,alpha,numericalError,training:[...training],calibration:[...calibration],validation:[...validation],
    ...(independentTitleGroups!==undefined?{independentTitleGroups:{...independentTitleGroups},independenceEvidenceIdentity,
      timingPolicies:timingPolicies.map(policy=>({...policy}))}:{}),
    ...(outputQualityPolicy!==undefined?{outputQualityPolicy}:{})}
  const planId=await store.registerFullFileCalibrationPlan(policyScope,plan)
  return {status:'registered',planId,...plan}
}

/** The first complete trajectory per assigned title is immutable. A failed
 * complete holdout cannot be replaced by rerunning it. */
export async function collectFullFileCalibrationTrajectory(report,store){
  const policyScope=report?.fullFilePolicyScope
  const filesystemProof=report?.jointReferenceTrajectory?.titles?.some(row=>row.fullFileEvidence?.sourceIdentityKind==='filesystem-v1')
  if(filesystemProof&&(!validHash(policyScope)||typeof store?.readFullFileCalibrationPlan!=='function'))
    return {status:'research-only',reason:'independent-content-identity-unavailable'}
  if(!validHash(policyScope))return {status:'not-registered'}
  const registration=await store.readFullFileCalibrationPlan(policyScope)
  if(!registration)return filesystemProof?{status:'research-only',reason:'independent-content-identity-unavailable'}:{status:'not-registered'}
  const {plan,expectedActiveFingerprint,planId}=registration
  const key=report.sourceIdentity?.key,groups=['training','calibration','validation']
  const assigned=groups.flatMap(group=>plan[group])
  const groupQualified=validHash(plan.independenceEvidenceIdentity)&&plan.independentTitleGroups&&
    assigned.every(source=>typeof plan.independentTitleGroups[source]==='string'&&plan.independentTitleGroups[source].trim())&&
    new Set(assigned.map(source=>plan.independentTitleGroups[source])).size===assigned.length
  if(filesystemProof&&!groupQualified)return {status:'research-only',reason:'independent-content-identity-unavailable'}
  if(!assigned.includes(key))return {status:'not-assigned'}
  if(report.fullFileQualificationScope!==plan.scope||report.referenceSeedPolicy!==plan.seedPolicy||
    JSON.stringify(report.referencePriorEvidence)!==JSON.stringify(plan.priorEvidence))
    return {status:'incompatible-trajectory'}
  const trajectory=report.jointReferenceTrajectory
  const title=trajectory?.titles?.filter(row=>JSON.stringify(row.axes)===JSON.stringify(plan.axes))
  if(trajectory?.evidenceKind!=='live-joint-reference-trajectory'||trajectory.target!=='complete-encoded-file'||
    trajectory.sourceSha256!==key||trajectory.scope!==plan.scope||report.sourceIdentity.kind!=='filesystem-v1'||
    title?.length!==1||title[0].complete!==true||title[0].missingEpochs!==0)
    return {status:'incomplete-trajectory'}
  if(!validIndependentFullFileProof(title[0].fullFileEvidence,groupQualified))
    return {status:'research-only',reason:'independent-content-identity-unavailable'}
  const reports=await store.recordFullFileCalibrationTrajectory(policyScope,key,report,planId)
  const byKey=new Map(reports.map(row=>[row.sourceIdentity.key,row]))
  const missing=assigned.filter(key=>!byKey.has(key))
  if(missing.length)return {status:'collecting',remaining:missing.length,total:assigned.length}
  const receipt=assembleFullFileCalibration({axes:plan.axes,alpha:plan.alpha,numericalError:plan.numericalError,
    outputQualityPolicy:plan.outputQualityPolicy,
    ...(groupQualified?{independentTitleGroups:plan.independentTitleGroups,independenceEvidenceIdentity:plan.independenceEvidenceIdentity}:{}),
    ...Object.fromEntries(groups.map(group=>[group,plan[group].map(key=>byKey.get(key))]))})
  if(receipt.qualificationStatus!=='available'){
    await store.rejectFullFileCalibrationPlan(policyScope,planId)
    return {status:receipt.qualificationStatus,reason:receipt.qualificationReason}
  }
  const installed=await installFullFileCalibration(receipt,store,expectedActiveFingerprint,planId)
  return {...installed,automatic:true}
}

export function resolveFullFileCalibration(receipt,{scope,sourceKey,contentSha256}){
  if(receipt?.evidenceKind!=='full-file-joint-calibration-v1'||receipt.target!=='complete-encoded-file'||
    !validHash(receipt.calibration?.scope))throw new Error('Invalid configured full-file calibration')
  if(receipt.calibration.scope!==scope)return {status:'insufficient-calibration',reason:'incompatible-full-file-calibration-scope'}
  if(!receipt.priorEvidence||!validReferencePriorEvidence(receipt.priorEvidence)||!['cold','cache'].includes(receipt.seedPolicy))
    return {status:'insufficient-calibration',reason:'missing-frozen-training-prior-provenance'}
  if(receipt.priorEvidence.sourceKeys.includes(sourceKey))return {status:'insufficient-calibration',reason:'source-used-for-training-prior'}
  if([...receipt.calibration.training,...receipt.calibration.calibration,...(receipt.validation??[])].some(row=>row.sourceSha256===sourceKey))
    return {status:'insufficient-calibration',reason:'source-used-for-calibration'}
  const qualification=prepareFullFileQualification(receipt,{scope,sourceKey})
  if(contentSha256===undefined)return {status:'insufficient-calibration',reason:'independent-content-identity-unavailable'}
  if(!validHash(contentSha256))throw new Error('Invalid live content identity')
  if([...receipt.calibration.training,...receipt.calibration.calibration,...receipt.validation].some(row=>row.fullFileEvidence.contentSha256===contentSha256))
    return {status:'insufficient-calibration',reason:'source-content-used-for-calibration'}
  if(receipt.priorEvidence.sourceKeys.length)return {status:'insufficient-calibration',reason:'prior-content-independence-unavailable'}
  return qualification
}

/** Qualification is a different gate from estimated economic stopping.
 * Require actual audited selected rows and simultaneous full-file bounds,
 * including positive savings for every selected member. */
/** Select the smallest supported cardinality, not merely the cardinality
 * with the largest measured point estimate. The interval upper bound on
 * H3 minus the anchored subset's lower bound on Hk bounds the utility
 * lost by returning that subset. Include the declared numerical error.
 * This is conditional on the simultaneous calibration, not a deterministic
 * proof or proof that all smaller cardinalities are inadequate. */
export function resolveCalibratedCardinality(evaluation,utilityResolution){
  if(evaluation?.replayComplete!==true||evaluation.provisional!==false||
    evaluation.statisticallyAdequate!==true||evaluation.bounds?.covered!==true||evaluation.bounds?.anchored!==true||
    !Number.isFinite(utilityResolution)||utilityResolution<0)return undefined
  const bounds=evaluation.bounds.cardinalityBounds,selected=evaluation.selectedKeys
  if(!Array.isArray(bounds)||bounds.length!==3||!Array.isArray(selected)||!selected.length||selected.length>3||
    new Set(selected).size!==selected.length||bounds.some((b,i)=>b.k!==i+1||!Array.isArray(b.keys)||
      b.keys.length>b.k||new Set(b.keys).size!==b.keys.length||b.keys.some(key=>!selected.includes(key))||
      ![b.lower,b.upper].every(Number.isFinite)||b.lower<0||b.upper<b.lower||b.upper>1))return undefined
  const numericalError=evaluation.numericalError
  if(!Number.isFinite(numericalError)||numericalError<0)return undefined
  // A smaller bound cannot stand in for the full three-slot upper bound.
  const upper=bounds[2].upper
  const alternatives=bounds.map(b=>({k:b.k,keys:b.keys,lower:b.lower,
    lossUpper:Math.max(0,upper-b.lower)+numericalError}))
  const chosen=alternatives.find(b=>b.keys.length&&b.lossUpper<=utilityResolution)
  if(!chosen)return undefined
  return {keys:[...chosen.keys],cardinality:chosen.keys.length,slotLimit:chosen.k,
    threeSlotUpper:upper,lower:chosen.lower,lossUpper:chosen.lossUpper,
    utilityResolution,numericalError,considered:alternatives,
    evidence:'simultaneous-calibrated-cardinality-bound',deterministicCertificate:false}
}

/** Reduce only a fully qualified panel, using the original audited rows.
 * Keep its full measured-domain bounds and record the smaller returned set
 * separately; no unmeasured point or new audit can enter the selection. */
export function applyCalibratedCardinality(panel,approval,candidateKey){
  const choice=approval?.cardinalityDecision
  if(approval?.status!=='validated'||!choice)return panel
  if(!panel?.set||!Array.isArray(panel.recommendations)||
    JSON.stringify(approval.keys)!==JSON.stringify(choice.keys))
    throw new Error('Calibrated cardinality lost its audited panel')
  const byKey=new Map(panel.recommendations.map(row=>[candidateKey(row),row]))
  if(choice.keys.some(key=>!byKey.has(key)))throw new Error('Calibrated cardinality includes an unaudited coordinate')
  const {fastestObservedSampleKey,fastestEvidence,spaceSaverKey,balancedKey,...set}=panel.set
  return {...panel,set:{...set,keys:[...choice.keys],
    ...(choice.keys.includes(fastestObservedSampleKey)?{fastestObservedSampleKey,fastestEvidence}:{}),
    ...(choice.keys.includes(spaceSaverKey)?{spaceSaverKey}:{}),
    ...(choice.keys.includes(balancedKey)?{balancedKey}:{} )},
    recommendations:choice.keys.map(key=>byKey.get(key)),
    cardinalityDecision:choice,preReductionKeys:[...panel.set.keys]}
}

/** Admission to a reversible staged encode is not a statistical certificate. */
export function evaluateAuditedStagingApproval({scope,selectedKeys,auditComplete,outputPlanIndependent,eligible}){
  if(!validHash(scope)||auditComplete!==true||outputPlanIndependent!==true||eligible!==true||
    !Array.isArray(selectedKeys)||!selectedKeys.length||selectedKeys.length>3||new Set(selectedKeys).size!==selectedKeys.length||
    selectedKeys.some(key=>typeof key!=='string'||!key))
    return {status:'insufficient-validation',reason:'incomplete-independent-staging-evidence',liveQualification:false}
  return {status:'validated',qualification:'audited-staging-recommendation',scope,keys:[...selectedKeys],
    liveQualification:false,statisticalCoverage:false,publicationQualified:false}
}

export function evaluateFullFileApproval(calibration,evaluation,selectedKeys,{auditComplete,outputPlanIndependent}={}){
  const incomplete=reason=>({status:'insufficient-validation',reason,liveQualification:false})
  if(calibration?.status!=='available'||calibration.target!=='complete-encoded-file')
    return incomplete(calibration?.reason??'full-file-calibration-unavailable')
  if(auditComplete!==true||outputPlanIndependent!==true)return incomplete('incomplete-independent-output-evidence')
  if(evaluation?.replayComplete!==true||evaluation.provisional!==false||
    evaluation.statisticallyAdequate!==true||evaluation.bounds?.covered!==true||evaluation.bounds?.anchored!==true||
    !Number.isFinite(evaluation.gapWithNumericalError)||evaluation.gapWithNumericalError<0||
    evaluation.gapWithNumericalError>calibration.envelope.utilityResolution)
    return incomplete('full-file-simultaneous-bounds-unresolved')
  if(!Array.isArray(selectedKeys)||!selectedKeys.length||selectedKeys.length>3||new Set(selectedKeys).size!==selectedKeys.length||
    !Array.isArray(evaluation.selectedKeys)||JSON.stringify(evaluation.selectedKeys)!==JSON.stringify(selectedKeys))
    return incomplete('incompatible-audited-selection')
  const cardinalityDecision=resolveCalibratedCardinality(evaluation,calibration.envelope.utilityResolution)
  if(evaluation.feasibleSelectedKeys&&
    (cardinalityDecision?.keys??selectedKeys).some(key=>!evaluation.feasibleSelectedKeys.includes(key)))
    return incomplete('unsupported-selected-feasibility')
  return {status:'validated',qualification:'calibrated-full-file-recommendation',
    target:calibration.target,scope:calibration.envelope.scope,calibrationFingerprint:calibration.fingerprint,
    alpha:calibration.envelope.alpha,keys:cardinalityDecision?.keys??[...selectedKeys],bounds:evaluation.bounds,
    ...(cardinalityDecision?{cardinalityDecision}:{}),
    gapWithNumericalError:evaluation.gapWithNumericalError,liveQualification:true}
}

/** Final audit-phase decision only. The empirical cost estimate is not a
 * guaranteed time lower bound; adequate finite-panel uncertainty never
 * proves whole-file feasibility or global acquisition convergence. */
/** Only an explicitly activated, simultaneous audited-panel decision can
 * tighten research economics. The reference target is the terminal reserved
 * panel, not full-file feasibility or independently qualified output. */
export function calibratedPanelEconomicHeadroom(evaluation, activated) {
  if(activated!==true||evaluation?.replayComplete!==true||evaluation.provisional!==false||
    evaluation.statisticallyAdequate!==true||evaluation.bounds?.covered!==true||
    evaluation.bounds?.anchored!==true||!Number.isFinite(evaluation.gapWithNumericalError)||
    evaluation.gapWithNumericalError<0||evaluation.gapWithNumericalError>1)return undefined
  return {remainingUtility:evaluation.gapWithNumericalError,
    basis:'calibrated-terminal-reserved-panel',liveQualification:false}
}

/** Admit whole-file statistical headroom only from the same validated,
 * frozen calibration envelope and independently measured candidate set.
 * Economic cost is still an estimate; this is not export authorization. */
export function calibratedFullFileEconomicHeadroom(calibration,evaluation,projection) {
  if(calibration?.status!=='available'||calibration.target!=='complete-encoded-file'||
    evaluation?.envelope!==calibration.envelope||
    JSON.stringify(calibration.envelope.axes)!==JSON.stringify(projection?.axes)||
    evaluation.effortReference!==projection.effortReference||
    (projection.axes.length===4?!positive(projection.effortReference):projection.effortReference!==undefined))return undefined
  const headroom=calibratedPanelEconomicHeadroom(evaluation,true)
  const selectedKeys=evaluation.feasibleSelectedKeys??evaluation.selectedKeys
  if(!headroom||headroom.remainingUtility>calibration.envelope.utilityResolution||
    !Array.isArray(selectedKeys)||!selectedKeys.length||selectedKeys.length>3||
    new Set(selectedKeys).size!==selectedKeys.length||
    selectedKeys.some(key=>!evaluation.selectedKeys?.includes(key)))return undefined
  return {remainingUtility:headroom.remainingUtility,basis:'calibrated-full-file',
    scope:calibration.envelope.scope,calibrationFingerprint:calibration.fingerprint,
    alpha:calibration.envelope.alpha,axes:[...projection.axes],effortReference:projection.effortReference,
    selectedKeys:[...selectedKeys],utilityResolution:calibration.envelope.utilityResolution,
    qualityResolution:calibration.envelope.qualityResolution,statisticalCoverage:true,liveQualification:false}
}

export function evaluateResearchAuditStop({evaluation,valuation,pendingCosts}){
  const unresolved=reason=>({stop:false,reason,estimatedOnly:true,liveQualification:false})
  if(evaluation?.replayComplete!==true||evaluation.provisional!==false||
    evaluation.statisticallyAdequate!==true||!Number.isFinite(evaluation.gapWithNumericalError)||
    evaluation.gapWithNumericalError<0)return unresolved('unresolved-statistical-prefix')
  if(!Array.isArray(pendingCosts)||pendingCosts.some(v=>!positive(v)))return unresolved('unpriced-audit-action')
  if(!pendingCosts.length)return unresolved('audit-domain-exhausted')
  if(!positive(valuation))return unresolved('unknown-opportunity-rate')
  const minimumSeconds=pendingCosts.reduce((min,v)=>Math.min(min,v),Infinity)
  const minimumCost=valuation*minimumSeconds,gap=evaluation.gapWithNumericalError
  if(!positive(minimumCost))return unresolved('unrepresentable-audit-cost')
  const stop=gap+Number.EPSILON*16*(gap+minimumCost)<minimumCost
  return {stop,reason:stop?'estimated-audit-prefix-adequacy':'additional-audit-value-not-excluded',
    pendingActions:pendingCosts.length,minimumSeconds,minimumCost,gap,valuation,estimatedOnly:true,liveQualification:false}
}

/** Replay new-coordinate decisions against hidden audit measurements.
 * Missing forecasts (including cold starts and restricted seed stages) are
 * counted explicitly. Fixed-fidelity replay is not the full adaptive policy. */
export async function replayJointCatalogueTrajectory(report, {nextProbe,comparable}) {
  const p=report.jointCataloguePanels
  const incomplete=reason=>({evidenceKind:'joint-catalogue-trajectory',reason,replayComplete:false,completeCalibrationTrajectory:false})
  if(p?.status!=='catalogue-panels-observed'||!validHash(report.sourceIdentity?.sha256)||
    !Array.isArray(p.catalogue)||!Array.isArray(report.measurements)||!Array.isArray(p.audit)||
    !Array.isArray(p.probeWallMs)||!positive(p.sourceBytes)||!positive(p.durationSeconds)||
    !positive(p.maximumVideoRate)||!Number.isFinite(p.retainedBytesPerSecond)||p.retainedBytesPerSecond<0)
    return incomplete('missing-catalogue-panels')
  const keys=p.catalogue.map(candidateEncodingKey), domain=new Set(keys)
  const tuning=new Map(report.measurements.map(row=>[candidateEncodingKey(row),row]))
  const costs=new Map(p.probeWallMs)
  if(domain.size!==keys.length||tuning.size!==keys.length||tuning.size!==report.measurements.length||
    costs.size!==p.probeWallMs.length||keys.some(k=>!tuning.has(k)||!positive(costs.get(k))))
    return incomplete('incomplete-tuning-or-timing')
  const evidence=matchedRecommendationPanelEvidence(report.measurements,p.audit,{
    sourceBytes:p.sourceBytes,durationSeconds:p.durationSeconds,retainedBytesPerSecond:p.retainedBytesPerSecond,
    maximumVideoRate:p.maximumVideoRate,candidateKey:candidateEncodingKey,comparable,
    qualityBasis:'symmetric-filtered',includeEffort:p.evidence?.axes?.length===4,effortReference:p.evidence?.effortReference})
  if(!evidence)return incomplete('incompatible-audit-panel')
  const utilityAxes=recommendationUtilityAxes(evidence.effortReference)
  const truth=new Map(evidence.pairs.map(row=>[row.key,row.audit]))
  const observations=[],attempted=new Set(),probeWallMs=new Map(),liveObservationOrder=new Map()
  const maxima=Array(evidence.axes.length).fill(0),epochs=[]
  let missingForecasts=0,stop='catalogue-exhausted'
  while(attempted.size<keys.length){
    const predictions=new Map()
    const point=await nextProbe(p.catalogue,observations,attempted,{maximumOutputBytesPerSecond:p.maximumVideoRate,
      probeWallMs,feasibilityPolicy:{history:[],recommendationAcquisition:true,liveObservationOrder,
        metricModel:report.scoringEvidence?.model,recommendationQualityBasis:'symmetric-filtered',
        recommendationSource:{sourceRate:p.sourceBytes/p.durationSeconds,retainedRate:p.retainedBytesPerSecond},
        economics:{sourceDurationSeconds:p.durationSeconds},
        onForecast(forecast){predictions.set(candidateEncodingKey(forecast.point),forecast.jointCenter)}}})
    let missing=0
    for(const key of keys){
      if(attempted.has(key))continue
      const g=predictions.get(key)
      const center=g&&[g.mean,g.p5,1-(Math.exp(g.logRate)*p.maximumVideoRate+p.retainedBytesPerSecond)*p.durationSeconds/p.sourceBytes,
        ...(evidence.axes.length===4?[Math.max(0,1-Math.expm1(g.logEncodeEffort)/evidence.effortReference)]:[])]
      if(!center||!center.every(Number.isFinite)){missing++;continue}
      center.forEach((v,i)=>{maxima[i]=Math.max(maxima[i],Math.abs(v-truth.get(key)[i]))})
    }
    missingForecasts+=missing
    epochs.push({observed:attempted.size,missingForecasts:missing})
    if(!point){stop='solver-stopped';break}
    const key=candidateEncodingKey(point)
    if(!domain.has(key)||attempted.has(key))throw new Error('Replay proposed invalid coordinate')
    liveObservationOrder.set(key,attempted.size);attempted.add(key);observations.push(tuning.get(key));probeWallMs.set(key,costs.get(key))
  }
  return {evidenceKind:'joint-catalogue-trajectory',sourceSha256:report.sourceIdentity.sha256,axes:evidence.axes,utilityAxes,
    forecastResidualMaxima:maxima,missingForecasts,epochs,stop,observed:attempted.size,
    replayComplete:attempted.size===keys.length&&missingForecasts===0,completeCalibrationTrajectory:false,
    evidenceScope:'fixed-fidelity-current-title-replay; retrospective effort projection',statisticalCoverage:false}
}
