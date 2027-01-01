import { paretoEnvelope, uncoveredParetoBoxes, prepareParetoGain, normalCdf, estimateJointOutcomeCovariance,
  covarianceToCorrelation, prepareJointGaussianPayoff, paretoHypervolume, marginalHypervolume as marginal,
  prepareMarginalHypervolume } from '@fluxcommon/optimization'
import { meaningfulSavingsDifference, meaningfulEncodeTimeDifference, meaningfulQualityDifference,
  minimumMeaningfulSavingsBytes, minimumMeaningfulEncodeSeconds, materiallyImprovesOutcome } from './OptimizationOutcomeResolution.mjs'

const volume = point => point.reduce((product, axis) => product * axis, 1)
export const recommendationUtilityAxes = effortReference => ['quality','savings',...(effortReference===undefined?[]:['encode-effort'])]
const keyOrder = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0

/** Experimental measured-domain selector. Coordinates are normalized quality
 * and whole-file savings; optional effort is actual encode seconds/media second.
 * A frozen effort reference is derived from observed extent, not a nonlinear
 * speed preference. Equal or incomplete timings use an explicit 3-axis projection.
 * This is not independent qualification or a statistical convergence certificate. */
export function selectAnchoredRecommendationSet(points, options = {}) {
  return selectMeasuredRecommendationSet(points, options)
}

// Posterior payoff needs only the attained utility, not the diagnostic upper
// bounds. Keep one selection loop for both paths.
function validateMeasuredRecommendationPoints(points) {
  const seen = new Set()
  for (const point of points) {
    if (typeof point.key !== 'string' || !point.key || seen.has(point.key) ||
        ![point.mean, point.p5, point.savings].every(v => Number.isFinite(v) && v >= 0 && v <= 1) ||
        point.savings === 0 || (point.effort !== undefined && !(Number.isFinite(point.effort) && point.effort > 0)))
      throw new Error('Invalid or duplicate measured recommendation coordinate')
    seen.add(point.key)
  }
}

function projectMeasuredRecommendationPoint(point, reference) {
  const values = [Math.sqrt(point.mean*point.p5), point.savings,
    ...(reference === undefined ? [] : [Math.max(0, 1 - point.effort / reference)])]
  return { ...point, values, singleton: volume(values) }
}
const singletonOrder = (a, b) => b.singleton - a.singleton || keyOrder(a, b)
const qualityOrder = (a, b) => b.p5 - a.p5 || b.mean - a.mean || singletonOrder(a, b)

/** Canonical stage-1 protected quality anchor. H is admission, then P5 and
 * mean are ordered quality coordinates; this is a tuple, never a scalar. */
export function qualityAnchorValue(points, { primaryQualityGate, separatePrimary = false } = {}) {
  if (!Array.isArray(points)) return undefined
  const eligible=points.filter(point => {
    if (point.spaceSaverOnly || !(Number.isFinite(point.savings)&&point.savings>0&&point.savings<=1)) return false
    const mean=separatePrimary ? point.primaryMean : point.mean
    const p5=separatePrimary ? point.primaryP5 : point.p5
    return [mean,p5,point.mean,point.p5].every(value => Number.isFinite(value)&&value>=0&&value<=1) &&
      (!primaryQualityGate || meetsPrimaryQualityValues(mean*100,p5*100,primaryQualityGate))
  })
  if (!eligible.length) return [0,0,0]
  const anchor=[...eligible].sort(qualityOrder)[0]
  return [1,anchor.p5,anchor.mean]
}

/** Compare supported ordered quality tuples lexicographically. */
export function compareQualityAnchorValues(left, right) {
  if (!Array.isArray(left)||left.length!==3||!Array.isArray(right)||right.length!==3||
      [...left,...right].some(value => !Number.isFinite(value))) return undefined
  return left[0]-right[0] || left[1]-right[1] || left[2]-right[2]
}
const gainOrder = (a, b) => b.gain - a.gain || keyOrder(a.row, b.row)
// Among equal minimum effort, prefer a nondominated quality/savings point.
const speedOrder = (a,b) => a.effort-b.effort || b.p5-a.p5 || b.mean-a.mean || b.savings-a.savings || keyOrder(a,b)
const fastestMeasuredPoint=(rows,reference)=>reference===undefined?undefined:
  rows.reduce((best,row)=>!best||speedOrder(row,best)<0?row:best,undefined)
const requiredRecommendationKeys=(seed,saver,k)=>[seed,...(k>=2&&saver&&saver!==seed?[saver]:[])].filter(Boolean)
const orderProtectedKeys=(keys,required)=>[...required,...keys.filter(key=>!required.includes(key))]


function selectMeasuredRecommendationSet(points, { effortReference, preferredKeysByCardinality }) {
  validateMeasuredRecommendationPoints(points)
  if (effortReference !== undefined && !(Number.isFinite(effortReference) && effortReference > 0))
    throw new Error('Invalid frozen effort reference')
  let minEffort = Infinity, maxEffort = -Infinity
  const completeEffort = points.length > 0 && points.every(point => point.effort !== undefined)
  if (completeEffort) for (const point of points) {
    minEffort = Math.min(minEffort, point.effort)
    maxEffort = Math.max(maxEffort, point.effort)
  }
  const reference = points.length===0 ? effortReference : completeEffort
    ? effortReference ?? (maxEffort > minEffort ? maxEffort + (maxEffort - minEffort) : undefined)
    : undefined
  if (reference !== undefined && !Number.isFinite(reference)) throw new Error('Unrepresentable effort reference')
  const axes = ['mean','p5','savings',...(reference===undefined?[]:['encode-effort'])]
  const utilityAxes = recommendationUtilityAxes(reference)
  const rows = points.map(point => projectMeasuredRecommendationPoint(point, reference))
  // Pareto envelope identifies joint quality anchors, including all ties at
  // the same quality pair. Stable configuration keys break equal gains.
  const highRows=rows.filter(row=>!row.spaceSaverOnly)
  const qualityRows=highRows.length?highRows:rows
  const qualityPairs = new Set(paretoEnvelope(qualityRows.map(row => ({ x: row.mean, y: row.p5 })))
    .map(row => JSON.stringify([row.x, row.y])))
  const anchors = qualityRows.filter(row => qualityPairs.has(JSON.stringify([row.mean, row.p5])))
  // The first retained point is the quality reference for every tier. Pick it
  // lexicographically on the two authoritative quality axes before applying
  // savings or effort. The remaining slots still use anchored hypervolume.
  const seed = highRows.length?anchors.sort(qualityOrder)[0]:[...rows].sort((a,b)=>b.savings-a.savings||qualityOrder(a,b))[0]
  const fastest=fastestMeasuredPoint(highRows,reference)
  return selectProjectedRecommendationSet(rows, { axes:utilityAxes, physicalAxes:axes, reference, seed, fastest, anchors:highRows.length?anchors:seed?[seed]:[], preferredKeysByCardinality }, true)
}

/** One greedy selector for public diagnostics and a prepared posterior draw.
 * A cached prefix is reusable only while the actual selected rows are
 * identical to the baseline prefix; then existing candidates' marginal
 * gains are unchanged and only the new candidate needs evaluation. */
function selectProjectedRecommendationSet(rows, { axes, physicalAxes=axes, reference, seed, fastest, anchors, preferredKeysByCardinality }, includeBounds, prepared) {
  const dimensions = axes.length
  if (!seed) return includeBounds ? { axes:physicalAxes, utilityAxes:axes, effortReference: reference, keys: [], selectedSet: [],
    roles: {}, value: null, qualityAnchorKeys: [], bounds: [], evidence: 'measured-domain-only',
    optimalityCertified: false } : 0
  // A linear number of candidate gain evaluations per slot, even when
  // many anchors exist. The singleton bound covers every omitted anchor.
  const ranked = includeBounds ? [...rows].sort(singletonOrder) : undefined
  const selected = [seed], selectedKeys = new Set([seed.key])
  const saver = rows.reduce((winner,row)=>!winner||row.savings>winner.savings||row.savings===winner.savings&&qualityOrder(row,winner)<0?row:winner,undefined)
  const allowed=row=>!row.spaceSaverOnly||row.key===saver.key
  let utility = seed.singleton
  const bounds = []
  for (let k = 1; k <= 3; k++) {
    if (!includeBounds && k === 3) return utility
    const step = prepared?.steps[k - 1]
    const reuse = step && step.selected.length === selected.length &&
      selected.every((row, i) => row === step.selected[i])
    const boxes = reuse ? step.boxes : uncoveredParetoBoxes(selected.map(row => row.values), dimensions)
    const gains = includeBounds ? [] : undefined
    let best = reuse ? step.best : undefined
    const pending = (reuse ? [prepared.candidate] : rows).filter(row => !selectedKeys.has(row.key))
    const evaluate = reuse ? step.evaluate : prepareMarginalHypervolume(boxes, dimensions)
    const batch = evaluate(pending.map(row => row.values))
    for (let i = 0; i < pending.length; i++) {
      const entry = { row: pending[i], gain: batch[i] }
      if (gains) gains.push(entry)
      else if (allowed(entry.row)&&(!best || !allowed(best.row) || gainOrder(entry, best) < 0)) best = entry
    }
    if (includeBounds) {
      gains.sort(gainOrder)
      best = gains.find(entry=>allowed(entry.row))
      // For any <=k set A, submodularity implies U(A) <= U(R) +
      // sum of its k largest marginal gains relative to R. The independent
      // anchor+singleton bound covers even anchors not evaluated as seeds.
      const residualBound = utility + gains.slice(0, k).reduce((sum, row) => sum + row.gain, 0)
      // The quality-priority seed is not necessarily the largest-volume anchor.
      // Keep the upper bound valid for every omitted anchor by maximizing the
      // singleton anchor term before adding the remaining k-1 volumes.
      const top = ranked.slice(0, k)
      const singletonBound = anchors.reduce((bound,anchor) => Math.max(bound,
        anchor.singleton + top.filter(row => row !== anchor).slice(0, k - 1)
          .reduce((sum, row) => sum + row.singleton, 0)), 0)
      const upper = Math.max(utility, Math.min(1, residualBound, singletonBound))
      bounds.push({ k, keys: selected.map(row => row.key), lower: utility,
        upper, gap: upper - utility })
    }
    const requiredSaver = k===1 && saver && !selectedKeys.has(saver.key) ? saver : undefined
    if (k < 3 && (requiredSaver || best?.gain > 0)) {
      const {row,gain}=requiredSaver ? {row:requiredSaver,gain:marginal(requiredSaver.values,boxes)} : best
      selected.push(row); selectedKeys.add(row.key); utility = Math.min(1, utility + gain)
    } else if (!includeBounds) return utility
  }
  // A numerical refinement may supply better measured-domain subsets.
  // Validate each against the same coordinates, frozen axes and anchor.
  if(preferredKeysByCardinality){
    const byKey=new Map(rows.map(row=>[row.key,row])), anchorKeys=new Set(anchors.map(row=>row.key))
    for(const bound of bounds){
      const keys=preferredKeysByCardinality[bound.k-1]
      if(!Array.isArray(keys)||!keys.length||keys.length>bound.k||new Set(keys).size!==keys.length||
        keys.some(key=>!byKey.has(key)||!allowed(byKey.get(key)))||!requiredRecommendationKeys(seed.key,saver.key,bound.k).every(key=>keys.includes(key))||!keys.some(key=>anchorKeys.has(key)))continue
      const vectors=keys.map(key=>byKey.get(key).values)
      const lower=vectors.reduce((sum,v,i)=>sum+marginal(v,uncoveredParetoBoxes(vectors.slice(0,i),dimensions)),0)
      if(lower>bound.lower){
        bound.keys=orderProtectedKeys(keys,requiredRecommendationKeys(seed.key,saver.key,bound.k));bound.lower=lower;bound.upper=Math.max(lower,bound.upper);bound.gap=bound.upper-lower
      }
    }
  }
  // Real-arithmetic bounds on the observed domain only; floating-point
  // error is not outward-rounded. Do not claim a certified gap or use it
  // as a stopping condition. No empirical utility resolution is assumed.
  const terminalKeys = [...bounds.at(-1).keys]
  const selectedRows = terminalKeys.map(key => rows.find(row => row.key === key)).filter(Boolean)
  const saverKey = saver && terminalKeys.includes(saver.key) ? saver.key : undefined
  const balancedRow = selectedRows.filter(row => row.key !== seed.key && row.key !== saverKey)
    .map(row => ({ row, contribution: marginal(row.values,
      uncoveredParetoBoxes(selectedRows.filter(other => other !== row).map(other => other.values), dimensions)) }))
    .sort((a, b) => b.contribution - a.contribution || qualityOrder(a.row, b.row))[0]?.row
  const roles = { ...(seed.spaceSaverOnly ? {'space-saver': seed.key} : { quality: seed.key }),
    ...(saverKey && saverKey !== seed.key ? {'space-saver': saverKey} : {}),
    ...(balancedRow ? { balanced: balancedRow.key } : {}) }
  return { axes:physicalAxes, utilityAxes:axes, effortReference: reference, keys: terminalKeys, selectedSet: terminalKeys,
    roles, value: [seed.spaceSaverOnly ? 0 : 1, seed.p5, seed.mean, bounds.at(-1)?.lower ?? 0],
    qualityAnchorKeys: seed.spaceSaverOnly?[]:anchors.map(row => row.key).sort(),
    ...(bounds.at(-1).keys.includes(saver?.key)?{spaceSaverKey:saver.key}:{}),
    ...(fastest&&bounds.at(-1).keys.includes(fastest.key)?{fastestObservedSampleKey:fastest.key,fastestEvidence:'comparable-measured-sample-effort'}:{}),
    ...(balancedRow ? { balancedKey: balancedRow.key } : {}), bounds,
    evidence: 'measured-domain-only', optimalityCertified: false }
}


/** Incremental measured-domain cardinality refinement. One unit visits one
 * unordered pair and its admissible third coordinates, so the coordinator
 * can price another unit without allocating a cubic candidate tensor.
 * The exact-domain result is still ordinary floating-point arithmetic. */
export function createMeasuredSubsetRefinement(points,{effortReference}={}){
  const initial=selectAnchoredRecommendationSet(points,{effortReference})
  const anchors=new Set(initial.qualityAnchorKeys)
  const protectedAnchor=initial.bounds[0]?.keys[0]
  const saver=initial.spaceSaverKey
  const rows=[...points].sort(keyOrder).map(row=>({...row,values:[Math.sqrt(row.mean*row.p5),row.savings,
    ...(initial.effortReference===undefined?[]:[Math.max(0,1-row.effort/initial.effortReference)])]}))
  const dims=initial.utilityAxes.length
  const best=initial.bounds.map(b=>({...b,keys:[...b.keys]}))
  let i=0,j=1,units=0
  const done=()=>rows.length<2||i>=rows.length-1||best.every(b=>b.gap===0)
  const update=(set,value)=>{
    const keys=set.map(row=>row.key)
    if(protectedAnchor===undefined||!keys.includes(protectedAnchor)||set.some(row=>row.spaceSaverOnly&&row.key!==saver))return
    for(let k=set.length;k<=3;k++){
      if(!requiredRecommendationKeys(protectedAnchor,saver,k).every(key=>keys.includes(key)))continue
      const b=best[k-1]
      if(value>b.lower||(value===b.lower&&keys.length<b.keys.length)){
        b.keys=orderProtectedKeys(keys,requiredRecommendationKeys(protectedAnchor,saver,k));b.lower=value;b.upper=Math.max(value,b.upper);b.gap=b.upper-value
      }
    }
  }
  // The incremental units already enumerate every admissible pair and triple.
  // A terminal powerset sweep would defeat the work budget and break 32-bit masks.
  const snapshot=()=>({axes:initial.axes,utilityAxes:initial.utilityAxes,effortReference:initial.effortReference,
    bounds:best.map(b=>({...b,keys:[...b.keys],...(done()?{upper:b.lower,gap:0}:{})})),
    keysByCardinality:best.map(b=>[...b.keys]),complete:done(),units,
    optimalityCertified:false,evidence:'measured-subset-enumeration'})
  return {snapshot,step(){
    if(done())return snapshot()
    // Include singleton improvements in the first unit's measured gain.
    if(units===0)for(const row of rows)if(anchors.has(row.key))update([row],volume(row.values))
    const a=rows[i],b=rows[j], pair=[a,b]
    const anchored=protectedAnchor===a.key||protectedAnchor===b.key
    const pairUtility=volume(a.values)+marginal(b.values,uncoveredParetoBoxes([a.values],dims))
    if(anchored)update(pair,pairUtility)
    const boxes=uncoveredParetoBoxes(pair.map(row=>row.values),dims)
    for(let k=j+1;k<rows.length;k++){
      const c=rows[k]
      if(!anchored&&protectedAnchor!==c.key)continue
      const gain=marginal(c.values,boxes)
      update([...pair,c],Math.min(1,pairUtility+gain))
    }
    units++
    j++
    if(j>=rows.length){i++;j=i+1}
    return snapshot()
  }}
}

/** Only reuse numerical refinement when its exact measured coordinates and
 * frozen projection agree. The objective's video-rate savings are a common
 * positive rescaling of the whole-container savings axis. */
export function compatibleRefinedKeys(points,receipt,selection){
  if(!receipt||receipt.effortReference!==selection.effortReference||
    JSON.stringify(receipt.axes)!==JSON.stringify(selection.axes)||
    JSON.stringify(receipt.utilityAxes)!==JSON.stringify(selection.utilityAxes)||
    points.length!==receipt.coordinateKeys.length)return undefined
  const keys=new Set(points.map(row=>row.key))
  if(keys.size!==points.length||receipt.coordinateKeys.some(key=>!keys.has(key)))return undefined
  return receipt.keysByCardinality
}

/** One quality basis per decision. Never substitute a raw reference score
 * or a worst-window percentile for missing pooled denoised evidence. */
/** The decision projection may use weighted finite-panel estimates.
 * Measured byte counts, durations and output verification stay physical.
 * A missing weighted receipt is unresolved, not an unweighted observation. */
function weightedPanel(row) {
  const p=row.stratifiedPanelEvidence
  return p?.target==='declared-finite-panel'&&p.statisticalCoverage===false&&
    Number.isFinite(p.estimatedPopulationSeconds)&&p.estimatedPopulationSeconds>0&&
    Number.isFinite(p.videoBytesPerSecond)&&p.videoBytesPerSecond>0&&
    Number.isFinite(p.encodeSecondsPerSampleSecond)&&p.encodeSecondsPerSampleSecond>0?p:undefined
}
export function recommendationVideoRate(row) {
  return row.stratifiedPanelEvidence===undefined?row.outputBytes/row.sampledDurationSeconds:weightedPanel(row)?.videoBytesPerSecond??NaN
}
export function recommendationEncodeEffort(row) {
  // readExact removes raw encode timing when resource contexts differ.
  // Retain weighted quality/rate, but do not resurrect incompatible effort.
  if(row.encodingDurationMs===undefined)return NaN
  return row.stratifiedPanelEvidence===undefined?row.encodingDurationMs/1000/row.sampledDurationSeconds:weightedPanel(row)?.encodeSecondsPerSampleSecond??NaN
}
export function recommendationQuality(row, basis = 'primary-reference') {
  const weighted=row.stratifiedPanelEvidence!==undefined
  const p=weighted?weightedPanel(row):row
  const score=basis==='symmetric-filtered'?(weighted?p?.structural:p?.pooledStructuralVmaf):p
  if (!score || (!weighted&&basis==='symmetric-filtered' && !(Number.isSafeInteger(score.frames) && score.frames > 0)) ||
      ![score.vmafMean,score.vmafP5].every(v => Number.isFinite(v) && v >= 0 && v <= 100)) return undefined
  return { mean: score.vmafMean, p5: score.vmafP5 }
}

/** The numeric primary quality portion of the configured measured gate. */
export function meetsPrimaryQualityGate(quality, gate) {
  return !!quality && meetsPrimaryQualityValues(quality.mean,quality.p5,gate)
}
function meetsPrimaryQualityValues(mean,p5,gate) {
  return Number.isFinite(mean)&&Number.isFinite(p5)&&Number.isFinite(gate?.vmafMean)&&Number.isFinite(gate?.vmafP5)&&
    mean>=gate.vmafMean&&p5>=gate.vmafP5
}

/** Adapt existing measured observations without changing approval or cache
 * ownership. Use source container bytes, retained rate and video-rate cap
 * separately; the cap itself is not the normalization denominator. */
export const projectedContainerBytes=(videoRate,retainedRate,durationSeconds)=>(videoRate+retainedRate)*durationSeconds
const validProjectedBytes=bytes=>Number.isFinite(bytes)&&bytes>0
export const projectedSavingsPossible=(bytes,sourceBytes)=>validProjectedBytes(bytes)&&Math.round(bytes)<sourceBytes

export function measuredRecommendationPoints(measurements, { sourceBytes, durationSeconds, retainedBytesPerSecond,
  maximumVideoRate, candidateKey, comparable, effortReference, includeEffort = true, qualityBasis = 'primary-reference',
  includeInfeasible = false, recommendationTier }) {
  if (!(Number.isFinite(sourceBytes) && sourceBytes > 0 && Number.isFinite(durationSeconds) && durationSeconds > 0 &&
      Number.isFinite(retainedBytesPerSecond) && retainedBytesPerSecond >= 0 && Number.isFinite(maximumVideoRate) && maximumVideoRate > 0))
    return undefined
  const eligible = measurements.filter(row => comparable(row) &&
    (includeInfeasible || recommendationVideoRate(row) < maximumVideoRate))
  if (new Set(eligible.map(row => row.metricBasis?.model)).size > 1) throw new Error('Mixed recommendation metric models')
  const points = eligible.flatMap(row => {
    const tier=recommendationTier?.(row)
    if(recommendationTier&&tier===undefined)return []
    const outputBytes = projectedContainerBytes(recommendationVideoRate(row),retainedBytesPerSecond,durationSeconds)
    if (!validProjectedBytes(outputBytes) || (!includeInfeasible && !projectedSavingsPossible(outputBytes,sourceBytes))) return []
    const quality = recommendationQuality(row, qualityBasis)
    if (!quality) return []
    const effort = recommendationEncodeEffort(row)
    return [{ key: candidateKey(row), mean: quality.mean / 100, p5: quality.p5 / 100,
      savings: 1 - outputBytes / sourceBytes, ...(tier==='space-saver'?{spaceSaverOnly:true}:{}), effort: includeEffort && Number.isFinite(effort) && effort > 0 ? effort : undefined }]
  })
  return points
}

/** Calibrated selected execution admits the same measured feasible
 * coordinate as the anchored recommendation selector. Statistical and
 * authoritative receipt checks are separate requirements. */
export function isFeasibleAnchoredRecommendation(row, options) {
  const point=measuredRecommendationPoints([row],{...options,includeInfeasible:false})?.[0]
  return Boolean(point&&point.savings>0)
}

export function measuredRecommendationSet(measurements, options) {
  return selectRecommendationPointSet(measuredRecommendationPoints(measurements, options), options)
}

export function selectRecommendationPointSet(raw, options) {
  if (!raw) return undefined
  const rawSet = selectAnchoredRecommendationSet(raw, { effortReference: options.effortReference,
    preferredKeysByCardinality:options.preferredKeysByCardinality })
  const rawAnchoredHypervolume=rawSet.bounds.at(-1)?.lower??0
  const points=collapseEquivalentRecommendationPoints(raw,options)
  if (points === raw) return { ...rawSet, rawAnchoredHypervolume }
  const set=points.length===raw.length?rawSet:selectAnchoredRecommendationSet(points,{
    effortReference:rawSet.effortReference,preferredKeysByCardinality:options.preferredKeysByCardinality})
  return {...set,rawAnchoredHypervolume,
    meaningfulAnchoredHypervolume:set.bounds.at(-1)?.lower??0,
    equivalenceClassCount:points.length,neighborhoodRepresentativeCount:points.length}

}

/**
 * Greedy representatives of symmetric practical neighborhoods, not an
 * equivalence relation. Keep unknown axes unresolved. Order the known
 * objective vectors so a nearby dominating point cannot be discarded in
 * favor of the dominated point's key. Raw measurements stay untouched.
 */
export function collapseEquivalentRecommendationPoints(points, options = {}) {
  const resolution = options.outcomeResolution
  if (!resolution||!points.length||minimumMeaningfulSavingsBytes(options.sourceBytes,resolution)===undefined||
      minimumMeaningfulEncodeSeconds(options.durationSeconds,resolution)===undefined||
      points.some(point=>!Number.isFinite(point.effort)||point.effort<=0)) return points
  const retained = []
  for (const point of [...points].sort((a,b)=>b.mean-a.mean||b.p5-a.p5||b.savings-a.savings||a.effort-b.effort||keyOrder(a,b))) {
    const equivalent = retained.some(existing => {
      if(!!existing.spaceSaverOnly!==!!point.spaceSaverOnly)return false
      const quality = meaningfulQualityDifference({
        beforeMean: existing.mean * 100, afterMean: point.mean * 100,
        beforeP5: existing.p5 * 100, afterP5: point.p5 * 100, resolution,
      })
      const savings = meaningfulSavingsDifference({
        beforeBytes: (1 - existing.savings) * options.sourceBytes,
        afterBytes: (1 - point.savings) * options.sourceBytes,
        sourceBytes: options.sourceBytes, resolution,
      })
      const effort = existing.effort === undefined || point.effort === undefined ? undefined :
        meaningfulEncodeTimeDifference({
          beforeSeconds: existing.effort * options.durationSeconds,
          afterSeconds: point.effort * options.durationSeconds, resolution,
        })
      return quality===false&&savings===false&&effort===false
    })
    if (!equivalent) retained.push(point)
  }
  return retained.sort(keyOrder)
}

/** Evaluate the same measured frontier at caller-supplied practical
 * resolutions. This is a sensitivity report, not a source of policy values.
 * The raw archive and frozen effort geometry are shared across every row. */
export function compareOutcomeResolutionSensitivity(measurements, options, resolutions) {
  if (!Array.isArray(resolutions) || !resolutions.length) return []
  const raw = measuredRecommendationSet(measurements, { ...options, outcomeResolution: undefined })
  return resolutions.map(resolution => {
    const set = measuredRecommendationSet(measurements, {
      ...options, effortReference: raw?.effortReference, outcomeResolution: resolution,
    })
    return {
      policyId: resolution?.policyId,
      rawAnchoredHypervolume: raw?.rawAnchoredHypervolume ?? raw?.bounds.at(-1)?.lower ?? 0,
      meaningfulAnchoredHypervolume: set?.meaningfulAnchoredHypervolume,
      equivalenceClassCount: set?.equivalenceClassCount,
      effortReference: set?.effortReference,
    }
  })
}


/** Preserve measured provisional findings without promoting an interrupted
 * qualification or reviving an explicitly rejected finalist. Never substitute
 * tuning evidence for a completed audit which found no feasible candidates. */
export function provisionalRecommendationSet(measurements, tuningSet, panel, options) {
  if (!tuningSet?.keys.length || ['panel-observed', 'panel-prefix-observed'].includes(panel?.status)) return undefined
  const rejected = new Set((panel?.observations ?? []).filter(row => row.status === 'rejected')
    .map(row => options.candidateKey(row.candidate)))
  // A completed oversized audit prefix can invalidate a nominee without a
  // per-block quality rejection. Keep that exclusion scoped to this run.
  for(const event of panel?.replacementEvents??[])for(const key of event.excluded??[])rejected.add(key)
  for(const key of panel?.excludedKeys??[])rejected.add(key)
  const eligible = measurements.filter(row => !rejected.has(options.candidateKey(row)))
  const set = rejected.size ? measuredRecommendationSet(eligible, {
    ...options, effortReference: tuningSet.effortReference, includeEffort: tuningSet.axes.includes('encode-effort'),
  }) : tuningSet
  if (!set?.keys.length) return undefined
  const byKey = new Map(eligible.map(row => [options.candidateKey(row), row]))
  const recommendations = set.keys.map(key => byKey.get(key))
  if (recommendations.some(row => !row)) throw new Error('Provisional recommendation lacks measured evidence')
  return { set, recommendations, reason: panel?.reason ?? 'independent-panel-unavailable' }
}

/** Exact-command completed output timing from the caller's existing
 * compatible feedback scope. Never extrapolate short-window startup or
 * treat censored work as throughput. Quality rejection still contains a
 * completed encode, but supplies no additional publication authority. */
function completedEncodeTiming(binding, candidateKey, sourceBytes, durationSeconds, auditResponseFingerprint) {
  if (!binding || ![binding.sourceKey,binding.commandFingerprint,binding.lane,candidateKey]
    .every(key=>typeof key==='string'&&key.length)) return undefined
  const positive = value => Number.isFinite(value)&&value>0
  const attempts = new Map(), conflicts = new Set()
  const add = (row, wallMs, outcome) => {
    if (!row || typeof row.identity!=='string'||!row.identity ||
      row.sourceKey!==binding.sourceKey||row.candidateKey!==candidateKey||
      row.commandFingerprint!==binding.commandFingerprint||row.lane!==binding.lane||
      row.sourceBytes!==sourceBytes||row.durationSeconds!==durationSeconds||
      !positive(row.actualOutputBytes)||row.actualOutputBytes>=sourceBytes||!positive(wallMs)) return
    const seconds=wallMs/1000
    const prior=attempts.get(row.identity)
    if(prior&&(prior.seconds!==seconds||prior.outcome!==outcome))conflicts.add(row.identity)
    else attempts.set(row.identity,{seconds,outcome,row})
  }
  for(const row of binding.verified??[])add(row,row?.actualEncodeWallMs,'verified')
  for(const row of binding.rejected??[]){
    if(row?.outcome==='rejected'&&row.completeness==='matched-quality-only'&&
      ['primary','structural','pooled'].includes(row.stage))
      add(row,row.stageTimesMs?.encoding,'quality-rejected')
  }
  const observed=[...attempts].flatMap(([id,attempt])=>conflicts.has(id)?[]:[attempt])
  if(!observed.length)return undefined
  const seconds=observed.map(attempt=>attempt.seconds)
  const matched=observed.filter(attempt=>attempt.outcome==='verified'&&
    typeof auditResponseFingerprint==='string'&&attempt.row.auditResponseFingerprint===auditResponseFingerprint&&
    positive(attempt.row.auditVideoRate)&&Number.isFinite(attempt.row.retainedRate)&&attempt.row.retainedRate>=0)
  const discrepancies=matched.map(({row,seconds})=>({
    projectedBytes:Math.round((row.auditVideoRate+row.retainedRate)*durationSeconds),
    actualBytes:row.actualOutputBytes,
    ...(positive(row.auditEffort)?{sampleEffortExtrapolationSeconds:row.auditEffort*durationSeconds}:{}),
    actualEncodeSeconds:seconds
  }))
  return { estimatedEncodingSeconds:median(seconds),
    ...(discrepancies.length?{matchedProjectionEvidence:{kind:'exact-source-candidate-audit-completed-output',
      observations:discrepancies,statisticalCoverage:false}}:{}),encodingTimeEvidence:{
    kind:'compatible-completed-output-encode-wall-time', attempts:observed.length,
    verifiedAttempts:observed.filter(attempt=>attempt.outcome==='verified').length,
    minimumSeconds:Math.min(...seconds),maximumSeconds:Math.max(...seconds),statisticalCoverage:false,
  }}
}

/** Project weighted quality and container size from the selection evidence.
 * Keep short-window encode effort distinct from a whole-file ETA. */
export function summarizeRecommendationProjection(row, options) {
  const point = measuredRecommendationPoints([row], options)?.[0]
  if (!point) throw new Error('Recommendation lacks feasible comparable projection')
  const estimatedOutputBytes = Math.round(projectedContainerBytes(recommendationVideoRate(row),options.retainedBytesPerSecond,options.durationSeconds))
  const estimatedSavingsBytes = options.sourceBytes - estimatedOutputBytes
  const effort = recommendationEncodeEffort(row)
  const quality = recommendationQuality(row, options.qualityBasis)
  const timing = completedEncodeTiming(options.completedOutputTiming,point.key,options.sourceBytes,options.durationSeconds,row.sampleResponseFingerprint)
  return { estimatedOutputBytes, estimatedSavingsBytes, estimatedSavingsPercent: 100 * estimatedSavingsBytes / options.sourceBytes,
    ...(timing ?? { estimatedEncodingSecondsUnavailableReason:'compatible-completed-output-timing-unavailable' }),
    ...(Number.isFinite(effort)&&effort>0?{sampleEncodingWallSecondsPerMediaSecond:effort}:{}),
    recommendationQuality: { ...quality, basis: options.qualityBasis ?? 'primary-reference' },
    projectionBasis: options.projectionBasis ?? 'sample video rate plus retained stream metadata; final mux not measured' }
}

/** Capture comparable observations on the same frozen coordinate domain.
 * Signed savings retain oversized outputs; missing/rejected measurements
 * are not imputed. Bounds on H_k include the measured selector's subset gap
 * and are real-arithmetic estimates, not outward-rounded certificates. */
export function matchedRecommendationPanelEvidence(tuning, audit, options) {
  const dims=options.includeEffort ? 4 : 3
  const reference=options.effortReference
  if(dims===4&&!(Number.isFinite(reference)&&reference>0))return undefined
  const project=rows=>measuredRecommendationPoints(rows,{...options,includeInfeasible:true,recommendationTier:undefined})
  const a=project(tuning),b=project(audit)
  if(!a?.length||!b||a.length!==tuning.length||b.length!==audit.length||a.length!==b.length)return undefined
  const keys=a.map(row=>row.key), lookup=new Map(b.map(row=>[row.key,row]))
  if(new Set(keys).size!==keys.length||lookup.size!==b.length||keys.some(key=>!lookup.has(key)))return undefined
  const vector=row=>[row.mean,row.p5,row.savings,
    ...(dims===4?[row.effort===undefined?NaN:Math.max(0,1-row.effort/reference)]:[])]
  const pairs=a.map(row=>({key:row.key,tuning:vector(row),audit:vector(lookup.get(row.key))}))
  if(pairs.some(row=>[...row.tuning,...row.audit].some(v=>!Number.isFinite(v))))return undefined
  const panelDifferences=pairs.map(row=>row.tuning.map((v,i)=>Math.abs(v-row.audit[i])))
  // Maximum absolute paired contrast equals the range of signed discrepancies.
  const low=[Infinity,Infinity],high=[-Infinity,-Infinity]
  for(const row of pairs)for(let k=0;k<2;k++){
    const delta=row.tuning[k]-row.audit[k]
    low[k]=Math.min(low[k],delta);high[k]=Math.max(high[k],delta)
  }
  const qualityContrastDifferences=pairs.length>1?[high.map((v,k)=>v-low[k])]:[]
  // The clipped utility effort coordinate is not a physical time margin.
  // Preserve directly matched, un-clipped raw contrasts in source-normalized
  // units. A single coordinate cannot establish paired comparison resolution.
  let physicalPanelResolution
  if(dims===4&&pairs.length>1&&a.every(row=>Number.isFinite(row.effort)&&row.effort>0)&&
      b.every(row=>Number.isFinite(row.effort)&&row.effort>0)){
    const differences=a.map(row=>{
      const other=lookup.get(row.key)
      return [100*(row.mean-other.mean),100*(row.p5-other.p5),
        row.savings-other.savings,row.effort-other.effort,
        (row.effort-other.effort)/Math.min(row.effort,other.effort)]
    })
    const minima=[Infinity,Infinity,Infinity,Infinity,Infinity]
    const maxima=[-Infinity,-Infinity,-Infinity,-Infinity,-Infinity]
    for(const row of differences)row.forEach((v,i)=>{
      minima[i]=Math.min(minima[i],v);maxima[i]=Math.max(maxima[i],v)
    })
    const widths=maxima.map((v,i)=>Math.max(Math.abs(v),Math.abs(minima[i]),...(i<2?[v-minima[i]]:[])))
    if(widths.every(Number.isFinite))
      physicalPanelResolution={contract:'matched-physical-panel-resolution-v1',count:pairs.length,
        widths:{qualityMean:widths[0],qualityP5:widths[1],savingsRelative:widths[2],
          encodeEffortSecondsPerSourceSecond:widths[3],encodeTimeRelative:widths[4]}}
  }
  const tuningSet=measuredRecommendationSet(tuning,options),auditSet=measuredRecommendationSet(audit,options)
  const utilityAxes=recommendationUtilityAxes(reference)
  if(!tuningSet||!auditSet||[tuningSet,auditSet].some(s=>s.keys.length&&JSON.stringify(s.utilityAxes)!==JSON.stringify(utilityAxes)))return undefined
  const bounds=(set,k)=>set.bounds.find(row=>row.k===k)??{lower:0,upper:0}
  const utilityDifferenceUpperEstimates=[1,2,3].map(k=>{
    const x=bounds(tuningSet,k),y=bounds(auditSet,k)
    return Math.max(Math.abs(x.lower-y.upper),Math.abs(x.upper-y.lower))
  })
  return {axes:['mean','p5','savings',...(dims===4?['encode-effort']:[])],utilityAxes,effortReference:reference,
    pairs,panelDifferences,qualityContrastDifferences,utilityDifferenceUpperEstimates,
    ...(physicalPanelResolution?{physicalPanelResolution}:{}),
    evidence:'matched-candidate-panel-prefix',completeCalibrationTrajectory:false,statisticalCoverage:false}
}


/** Freeze measured counterfactual replacements before revealing audit evidence.
 * This is a restricted measured-domain nomination, not a coverage certificate. */
export function nominateAuditReplacementPool(measurements, tuningSet, options, { includeOmittedKeys = false } = {}) {
  const projection={...options,effortReference:tuningSet.effortReference,includeEffort:tuningSet.axes.includes('encode-effort')}
  const points=measuredRecommendationPoints(measurements,projection)
  if(!points||!tuningSet.keys.every(key=>points.some(row=>row.key===key)))return undefined
  const keys=new Set(tuningSet.keys)
  for(const excluded of tuningSet.keys){
    const alternative=selectAnchoredRecommendationSet(points.filter(p=>p.key!==excluded),{effortReference:tuningSet.effortReference})
    if(alternative.keys.length&&(JSON.stringify(alternative.axes)!==JSON.stringify(tuningSet.axes)||
        JSON.stringify(alternative.utilityAxes)!==JSON.stringify(tuningSet.utilityAxes)))continue
    for(const key of alternative.keys)keys.add(key)
  }
  return {keys:[...keys],initialKeys:[...tuningSet.keys],measuredDomainSize:points.length,
    omitted:points.length-keys.size,evidence:'frozen-single-exclusion-counterfactuals',statisticalCoverage:false,
    ...(includeOmittedKeys?{omittedKeys:points.filter(point=>!keys.has(point.key)).map(point=>point.key)}:{})}
}

/** Joint quality discovery on the feasible measured frontier. Mean and P5
 * both maximize; no scalar quality ordering or savings reward. Predictions
 * are independent Gaussian marginals under the existing surrogate. */
export { estimateJointOutcomeCovariance }

/** Estimate same-scope dependence between normalized quality and rate outcomes.
 * This is a posterior covariance input, not a calibration or acceptance rule. */
export function estimateJointOutcomeCorrelation(points) {
  if (!Array.isArray(points) || points.length < 2) return undefined
  const fit=estimateJointOutcomeCovariance(points.map(point=>[point.mean,point.p5,Math.log1p(-point.savings)]),
    ['mean','p5','log-rate'])
  if (!fit) return undefined
  return covarianceToCorrelation(fit.covariance)
}

/** The baseline already validated all measured points and fixed the axes.
 * Lexicographic quality maximization always chooses a quality-Pareto anchor:
 * any strictly dominating point would have won that same ordering. Thus
 * adding a candidate can change the seed only if that candidate beats the
 * original seed. The unchanged greedy prefix geometries need no rebuilding. */
function prepareMeasuredRecommendationUtility(points, baseline) {
  if (!baseline.bounds.length) return point => selectAnchoredRecommendationSet([point], {
    effortReference: baseline.effortReference,
  }).bounds.at(-1)?.lower ?? 0
  const { utilityAxes:axes, effortReference: reference } = baseline
  const rows = points.map(point => projectMeasuredRecommendationPoint(point, reference))
  const byKey = new Map(rows.map(row => [row.key, row]))
  const originalSeed = byKey.get(baseline.bounds[0].keys[0])
  const steps = baseline.bounds.slice(0, 2).map((bound, i) => {
    const selected = bound.keys.map(key => byKey.get(key))
    const boxes = uncoveredParetoBoxes(selected.map(row => row.values), axes.length)
    const next = baseline.bounds[i + 1].keys[bound.keys.length]
    const row = next === undefined ? undefined : byKey.get(next)
    return { selected, boxes, evaluate: prepareMarginalHypervolume(boxes, axes.length),
      best: row ? { row, gain: marginal(row.values, boxes) } : undefined }
  })
  return point => {
    // An all-lower-tier baseline selects its seed by savings, not quality.
    if (originalSeed?.spaceSaverOnly)
      return selectAnchoredRecommendationSet([...points, point], { effortReference: reference }).bounds.at(-1)?.lower ?? 0
    const candidate = projectMeasuredRecommendationPoint(point, reference)
    // A lower-tier draw cannot displace a high quality anchor. The shared
    // selector still chooses the actual mandatory saver; cached prefixes
    // are used only when their selected row identities remain unchanged.
    const seed = !point.spaceSaverOnly && qualityOrder(candidate, originalSeed) < 0 ? candidate : originalSeed
    rows.push(candidate)
    try {
      return selectProjectedRecommendationSet(rows, { axes, reference, seed }, false, { steps, candidate })
    } finally {
      rows.pop()
    }
  }
}

function prepareJointOutcomeScoring(baselinePoints, dimensions, { objective, effortReference, outcomeResolution, sourceBytes, sourceDurationSeconds, primaryQualityGate, spaceSaverAdmission, separatePrimary }) {
  // The dimension is part of the acquisition geometry, not something to
  // infer again after adding a posterior draw without an effort coordinate.
  if (objective==='quality-discovery' && dimensions!==3) return undefined
  if (dimensions===4 && (!(Number.isFinite(effortReference)&&effortReference>0) ||
      baselinePoints.some(point=>!(Number.isFinite(point.effort)&&point.effort>0)))) return undefined
  if (dimensions===3 && effortReference!==undefined) return undefined
  if (spaceSaverAdmission && (!primaryQualityGate || !Number.isSafeInteger(sourceBytes) || sourceBytes<=0 ||
      !Number.isSafeInteger(spaceSaverAdmission.maximumOutputBytes) || spaceSaverAdmission.maximumOutputBytes<=0 ||
      spaceSaverAdmission.maximumOutputBytes>=sourceBytes ||
      ![spaceSaverAdmission.qualityGate?.vmafMean,spaceSaverAdmission.qualityGate?.vmafP5].every(v=>Number.isFinite(v)&&v>=0&&v<=100))) return undefined
  if (outcomeResolution && (!(Number.isFinite(sourceBytes)&&sourceBytes>0) ||
      !(Number.isFinite(sourceDurationSeconds)&&sourceDurationSeconds>0))) return undefined
  const points=dimensions===3?baselinePoints.map(({effort,...point})=>point):baselinePoints
  if(objective==='quality-discovery')validateMeasuredRecommendationPoints(points)
  const discovery=objective==='quality-discovery'?prepareJointQualityDiscovery(points):undefined
  const baseline=discovery?undefined:selectAnchoredRecommendationSet(points,{effortReference})
  const baselineUtility=discovery?discovery.baseline:baseline.bounds.at(-1)?.lower??0
  const replacementUtility=discovery?undefined:prepareMeasuredRecommendationUtility(points,baseline)
  const physical=point=>({mean:point.mean*100,p5:point.p5*100,outputBytes:(1-point.savings)*sourceBytes,
    effortSeconds:point.effort===undefined?undefined:point.effort*sourceDurationSeconds})
  const selectedPhysical=outcomeResolution?(discovery?discovery.frontier.map(row=>({mean:row.x*100,p5:row.y*100})):
    baseline.keys.map(key=>physical(points.find(point=>point.key===key)))):[]
  const infeasible={feasible:false,gain:0,signedGain:0,meaningful:outcomeResolution&&!selectedPhysical.length?undefined:false}
  return {
    baselineUtility,
    score(key,mean,p5,savings,effort,primaryMean,primaryP5) {
      // An invalid measurement is not evidence of zero utility. Valid but
      // non-saving measurements are infeasible. The effort reference only
      // normalizes the fourth axis, and is not a physical time deadline.
      if (!Number.isFinite(mean)||mean<0||mean>1||!Number.isFinite(p5)||p5<0||p5>1||
          !Number.isFinite(savings) || savings>1 ||
          dimensions===4&&!(Number.isFinite(effort)&&effort>0)) return undefined
      let highTier=true
      if(primaryQualityGate){
        const rawMean=(separatePrimary?primaryMean:mean)*100,rawP5=(separatePrimary?primaryP5:p5)*100
        if(!Number.isFinite(rawMean)||rawMean<0||rawMean>100||!Number.isFinite(rawP5)||rawP5<0||rawP5>100)return undefined
        highTier=meetsPrimaryQualityValues(rawMean,rawP5,primaryQualityGate)
        if(!highTier){
          const admission=spaceSaverAdmission
          const validBytes=Number.isSafeInteger(sourceBytes)&&sourceBytes>0&&Number.isSafeInteger(admission?.maximumOutputBytes)&&
            admission.maximumOutputBytes>0&&admission.maximumOutputBytes<sourceBytes
          const projectedBytes=(1-savings)*sourceBytes
          if(!validBytes||!meetsPrimaryQualityValues(rawMean,rawP5,admission.qualityGate)||
             !(savings>0&&Number.isFinite(projectedBytes)&&projectedBytes<=admission.maximumOutputBytes))return infeasible
        } else if (Number.isSafeInteger(sourceBytes) && Math.round((1-savings)*sourceBytes)>=sourceBytes) return infeasible
        }
      if(savings<=0)return infeasible
      // Quality discovery maximizes only the two quality coordinates. Size
      // is a strict feasibility constraint; it is not a quality reward.
      // A mandatory new speed/quality anchor can reduce the constrained HV.
      // Preserve that signed displacement; EI prices only its positive part.
      const point=discovery?undefined:{key,mean,p5,savings,...(!highTier?{spaceSaverOnly:true}:{}),
        ...(separatePrimary?{primaryMean,primaryP5}:{}),...(effort===undefined?{}:{effort})}
      const signedGain=discovery?discovery.expectedGain({mean,sd:0},{mean:p5,sd:0},{mean:-1,sd:0}):
        replacementUtility(point)-baselineUtility
      const gain=Math.max(0,signedGain)
      const materialPoint=outcomeResolution?(discovery?{mean:mean*100,p5:p5*100}:physical(point)):undefined
      const meaningful=outcomeResolution ? (selectedPhysical.length?selectedPhysical.some(incumbent=>
        materiallyImprovesOutcome(materialPoint,incumbent,outcomeResolution)===true):undefined) : true
      return {feasible:true,highTier,gain,signedGain,meaningful}
    },
  }
}

function integrateJointRecommendationPayoff(integrate, replicateCount, sampleCount, seed, trackMeaningful) {
  if (replicateCount===undefined) return integrate(seed)
  const replicates=Array.from({length:replicateCount},(_,index)=>integrate(`${seed}#${index}`))
  if (replicates.some(result=>!result)) return undefined
  const mean=key=>replicates.reduce((sum,result)=>sum+result[key],0)/replicates.length
  const qualityGain=replicates[0].qualityGain?.map((_,i)=>replicates.reduce((sum,result)=>sum+result.qualityGain[i],0)/replicates.length)
  const standardError=key=>Math.sqrt(Math.max(0,replicates.reduce((sum,result)=>sum+
    (result[key]-mean(key))**2,0)/(replicates.length-1))/replicates.length)
  return {
    expectedRawGain:mean('expectedRawGain'),feasibleProbability:mean('feasibleProbability'),...(qualityGain?{qualityGain}:{}),
    ...(!trackMeaningful?{expectedSignedRawGain:mean('expectedSignedRawGain')}:
      {expectedSignedRawGainUnavailableReason:'materiality-uses-second-joint-aggregate'}),
    ...(trackMeaningful?{expectedMeaningfulGain:mean('expectedMeaningfulGain'),
      meaningfulProbability:mean('meaningfulProbability')}:{}),
    scenarios:sampleCount*replicateCount,replicateCount,
    monteCarloStandardError:{rawGain:standardError('expectedRawGain'),
      ...(trackMeaningful?{meaningfulGain:standardError('expectedMeaningfulGain')}:
        {signedRawGain:standardError('expectedSignedRawGain')})},
  }
}

/**
 * Evaluate one candidate's posterior payoff with one joint draw shared by
 * every outcome axis. This is an explicit replay/shadow primitive: it never
 * supplies acceptance, production acquisition, or stopping authority.
 *
 * `channels` are Gaussian marginal channels in the order mean, p5, log-rate,
 * and optional log1p-effort. `correlation` or `covariance` binds their joint
 * dependence. `outcomeResolution` is caller-supplied; absent means raw payoff
 * only and no invented materiality policy.
 */
function jointPayoffLayout(channelCount, axes, primaryQualityGate) {
  if(primaryQualityGate&&(!axes||![primaryQualityGate.vmafMean,primaryQualityGate.vmafP5].every(value=>Number.isFinite(value)&&value>=0&&value<=100)))return undefined
  const names=axes??(channelCount===4?['mean','p5','log-rate','log1p-effort']:['mean','p5','log-rate'])
  if(!Array.isArray(names))return undefined
  const separatePrimary=names.includes('primary-mean')
  const effort=names.includes('log1p-effort')
  const expected=['mean','p5','log-rate',...(separatePrimary?['primary-mean','primary-p5']:[]),...(effort?['log1p-effort']:[])]
  if(names.length!==channelCount||expected.length!==names.length||expected.some((name,i)=>name!==names[i])||separatePrimary&&!primaryQualityGate)return undefined
  return {names,dimensions:effort?4:3,separatePrimary}
}

export function evaluateJointPosteriorHypervolumePayoff({candidateKey,channels,costSeconds,randomSeed,...scope}={}) {
  if(!Array.isArray(channels))return undefined
  return prepareJointPosteriorHypervolumePayoff({...scope,channelCount:channels.length})?.({candidateKey,channels,costSeconds,randomSeed})
}

/** Prepare one comparable decision scope. The caller must not mutate baseline,
 * covariance, axis layout, gate or resolution during this evaluator's lifetime. */
export function prepareJointPosteriorHypervolumePayoff({
  baselinePoints, channelCount, axes, utilityAxes, primaryQualityGate, spaceSaverAdmission, correlation, covariance, effortReference, objective='anchored-replacement',
  sourceBytes, sourceDurationSeconds, outcomeResolution, rateScale = 1, quadratureOrder = 3,
  integrationMethod = 'gauss-hermite', sampleCount, replicateCount,
} = {}) {
  if(!Array.isArray(baselinePoints)||
    !Number.isInteger(channelCount)||channelCount<1||
    baselinePoints.some(point=>typeof point?.key!=='string'))return undefined
  // Explicit axis order for gated current receipts; missing axes denotes the older ungated replay contract.
  const layout=jointPayoffLayout(channelCount,axes,primaryQualityGate)
  if(!layout)return undefined
  const {dimensions,separatePrimary,names}=layout
  if(!['quality-discovery','anchored-replacement'].includes(objective))return undefined
  const expectedUtilityAxes=objective==='anchored-replacement'?recommendationUtilityAxes(effortReference):['mean','p5']
  if(utilityAxes!==undefined&&JSON.stringify(utilityAxes)!==JSON.stringify(expectedUtilityAxes))return undefined
  if(integrationMethod!=='gauss-hermite'&&integrationMethod!=='monte-carlo')return undefined
  if(integrationMethod==='gauss-hermite'&&![2,3,5].includes(quadratureOrder))return undefined
  if(integrationMethod==='monte-carlo'&&(!Number.isInteger(sampleCount)||sampleCount<1))return undefined
  if (integrationMethod==='monte-carlo'&&replicateCount!==undefined&&(!Number.isInteger(replicateCount)||replicateCount<2))return undefined
  if (!(Number.isFinite(rateScale)&&rateScale>0&&rateScale<=1) || baselinePoints.some(point=>point.savings>rateScale))return undefined
  // A pairwise resolution has no comparator before the first feasible point.
  const trackMeaningful=Boolean(outcomeResolution&&baselinePoints.length)
  const scorer=prepareJointOutcomeScoring(baselinePoints,dimensions,
    {objective,effortReference,outcomeResolution,sourceBytes,sourceDurationSeconds,primaryQualityGate,spaceSaverAdmission,separatePrimary})
  if (!scorer) return undefined
  const evaluate=prepareJointGaussianPayoff({dimensions:channelCount,correlation,covariance,
    quadratureOrder,integrationMethod,sampleCount})
  if(!evaluate)return undefined
  const baselineKeys=new Set(baselinePoints.map(point=>point.key))
  const baselineQuality=objective==='quality-discovery'&&primaryQualityGate
    ? qualityAnchorValue(baselinePoints,{primaryQualityGate,separatePrimary}) : undefined
  return ({candidateKey,channels,costSeconds,randomSeed}={})=>{
    if(typeof candidateKey!=='string'||!candidateKey||baselineKeys.has(candidateKey))return undefined
    const integrate=seed=>{
      const qualityGain=baselineQuality?[0,0,0]:undefined
      // One shared integration. The existing generic integrator exposes a raw
      // and a conditionally masked aggregate. With no active materiality policy,
      // use the latter for EI, the former for signed displacement. With
      // materiality both aggregates already have their explicit EI semantics;
      // no third aggregate, duplicate integration or fabricated signed result.
      const value=evaluate({
        channels, randomSeed:seed,trackMeaningful:true,
        payoffPacked:(draws,offset,weight)=>{
          const mean=draws[offset],p5=draws[offset+1],logRate=draws[offset+2]
          const savings=rateScale * -Math.expm1(logRate)
          const result=scorer.score(candidateKey,mean,p5,savings,
            dimensions===4?Math.expm1(draws[offset+channelCount-1]):undefined,
            separatePrimary?draws[offset+3]:undefined,separatePrimary?draws[offset+4]:undefined)
          if(!result?.feasible)return undefined
          if(qualityGain && result.highTier) {
            if(!Number.isFinite(weight)) throw new Error('Missing joint scenario weight')
            const candidate=[1,p5,mean]
            const improves=compareQualityAnchorValues(candidate,baselineQuality)>0
            const meaningful=!baselineQuality[0]||!outcomeResolution||
              (p5-baselineQuality[1])*100>=outcomeResolution.qualityP5||
              (p5>=baselineQuality[1]&&(mean-baselineQuality[2])*100>=outcomeResolution.qualityMean)
            if(improves&&meaningful) for(let i=0;i<3;i++) qualityGain[i]+=weight*(candidate[i]-baselineQuality[i])
          }
          return trackMeaningful?result:{gain:result.signedGain,meaningful:result.signedGain>0}
        },
      })
      if(!value)return undefined
      if(trackMeaningful)return {...value,...(qualityGain?{qualityGain}:{}),expectedSignedRawGainUnavailableReason:'materiality-uses-second-joint-aggregate'}
      return {expectedRawGain:value.expectedMeaningfulGain,expectedSignedRawGain:value.expectedRawGain,...(qualityGain?{qualityGain}:{}),
        feasibleProbability:value.feasibleProbability,scenarios:value.scenarios,
        ...(value.monteCarloStandardError?{monteCarloStandardError:{
          rawGain:value.monteCarloStandardError.meaningfulGain,signedRawGain:value.monteCarloStandardError.rawGain}}:{})}
    }
    const scored=integrateJointRecommendationPayoff(integrate,
      integrationMethod==='monte-carlo'?replicateCount:undefined,sampleCount,randomSeed??candidateKey,trackMeaningful)
    if(!scored)return undefined
    const priced=Number.isFinite(costSeconds)&&costSeconds>0
    return {objective,payoffKind:'expected-positive-part-hypervolume-improvement',...(objective==='quality-discovery'?{baselineQualityHypervolume:scorer.baselineUtility}:
      {baselineAnchoredHypervolume:scorer.baselineUtility}),...scored,
      ...(scored.qualityGain?{baselineQualityAnchor:baselineQuality,...(priced?{qualityGainPerSecond:scored.qualityGain.map(value=>value/costSeconds)}:{})}:{}),
      ...(priced?{expectedRawGainPerSecond:scored.expectedRawGain/costSeconds,...(trackMeaningful?{expectedMeaningfulGainPerSecond:scored.expectedMeaningfulGain/costSeconds}:{}),costSeconds}:{}),
      quadratureOrder,integrationMethod,...(integrationMethod==='monte-carlo'?{sampleCount}:{}),
      axes:names,utilityAxes:expectedUtilityAxes,
      evidence:'joint-posterior-hypervolume-payoff-replay',statisticalCoverage:false,optimalityCertified:false}
  }
}

function replayOutcomePoint(outcome, key, dimensions, rateScale, separatePrimary) {
  if (!outcome) return undefined
  const mean=outcome.mean, p5=outcome.p5
  const savings=Number.isFinite(outcome.savings) ? outcome.savings :
    Number.isFinite(outcome.logRate) ? rateScale * -Math.expm1(outcome.logRate) : undefined
  if (savings > rateScale) return undefined
  const effort=dimensions===4?(Number.isFinite(outcome.effort) ? outcome.effort :
    Number.isFinite(outcome.log1pEffort) ? Math.expm1(outcome.log1pEffort) : undefined):undefined
  return { key, mean, p5, savings, ...(separatePrimary?{primaryMean:outcome.primaryMean,primaryP5:outcome.primaryP5}:{}), ...(effort===undefined?{}:{effort}) }
}

/** Compare the mathematically joint payoff with the active approximation on
 * retained decision checkpoints. This is replay evidence only: it requires
 * observed outcomes for regret, never fabricates a counterfactual result, and
 * cannot authorize acquisition, qualification, or stopping. */
export function compareJointPosteriorPayoffReplay(checkpoints, {
  outcomeResolution, sourceBytes, sourceDurationSeconds, rateScale, quadratureOrder,
  integrationMethod, sampleCount, randomSeed, replicateCount,
} = {}) {
  if (!Array.isArray(checkpoints) || !checkpoints.length || rateScale !== undefined && !(Number.isFinite(rateScale)&&rateScale>0&&rateScale<=1)) return undefined
  const rows=[]
  for (const checkpoint of checkpoints) {
    if (!checkpoint || !Number.isFinite(checkpoint.approximationExpectedGain)) return undefined
    if(checkpoint.objective!=='quality-discovery'&&JSON.stringify(checkpoint.utilityAxes)!==JSON.stringify(recommendationUtilityAxes(checkpoint.effortReference)))return undefined
    const checkpointRateScale=rateScale ?? checkpoint.rateScale ?? 1
    if (sourceBytes!==undefined && checkpoint.sourceBytes!==undefined && sourceBytes!==checkpoint.sourceBytes) return undefined
    const effectiveSourceBytes=sourceBytes ?? checkpoint.sourceBytes
    if (!(Number.isFinite(checkpointRateScale)&&checkpointRateScale>0&&checkpointRateScale<=1)) return undefined
    // Pre-fix non-unit scales used an incompatible baseline and payoff. Do
    // not silently relabel those historical diagnostic values as physical.
    if ((checkpoint.rateScale ?? 1) !== 1 || checkpointRateScale !== 1) {
      if (checkpoint.rateProjection !== 'container-savings-v2') return undefined
    }
    const joint=evaluateJointPosteriorHypervolumePayoff({ ...checkpoint,
      sourceBytes:effectiveSourceBytes, sourceDurationSeconds, outcomeResolution, rateScale: checkpointRateScale,
      quadratureOrder: quadratureOrder ?? checkpoint.quadratureOrder,
      integrationMethod: integrationMethod ?? checkpoint.integrationMethod,
      sampleCount: sampleCount ?? checkpoint.sampleCount,
      randomSeed: randomSeed ?? checkpoint.randomSeed,
      replicateCount: replicateCount ?? checkpoint.replicateCount })
    if (!joint) return undefined
    const {dimensions,separatePrimary}=jointPayoffLayout(checkpoint.channels.length,checkpoint.axes,checkpoint.primaryQualityGate)
    const scorer=prepareJointOutcomeScoring(checkpoint.baselinePoints,dimensions,{
      objective:joint.objective,effortReference:checkpoint.effortReference,outcomeResolution,sourceBytes:effectiveSourceBytes,sourceDurationSeconds,
      primaryQualityGate:checkpoint.primaryQualityGate,spaceSaverAdmission:checkpoint.spaceSaverAdmission,separatePrimary,
    })
    const realizedGain=outcome=>{
      const point=replayOutcomePoint(outcome,checkpoint.candidateKey,dimensions,checkpointRateScale,separatePrimary)
      const result=point&&scorer.score(point.key,point.mean,point.p5,point.savings,point.effort,point.primaryMean,point.primaryP5)
      return result?{feasible:result.feasible,raw:result.gain,signedRaw:result.signedGain,meaningful:result.meaningful===undefined?undefined:result.meaningful?result.gain:0}:undefined
    }
    const chosen=checkpoint.observedOutcome===undefined?undefined:realizedGain(checkpoint.observedOutcome)
    const alternatives=(checkpoint.observedAlternatives??[]).map((outcome,index)=>({index,...(realizedGain(outcome)??{})}))
      .filter(row=>Number.isFinite(row.raw))
    const oracleRaw=alternatives.length?Math.max(...alternatives.map(row=>row.raw)):undefined
    const meaningfulAlternatives=alternatives.map(row=>row.meaningful).filter(Number.isFinite)
    const oracleMeaningful=meaningfulAlternatives.length?Math.max(...meaningfulAlternatives):undefined
    const payoffBasis=checkpoint.payoffBasis==='raw'||joint.expectedMeaningfulGain===undefined?'raw':'meaningful'
    const expectedJointGain=payoffBasis==='raw'?joint.expectedRawGain:joint.expectedMeaningfulGain
    rows.push({ checkpointId:checkpoint.checkpointId??rows.length, candidateKey:checkpoint.candidateKey,objective:joint.objective,
      expectedJointGain,payoffBasis,
      expectedRawJointGain:joint.expectedRawGain, payoffKind:joint.payoffKind,
      ...(Number.isFinite(joint.expectedSignedRawGain)?{expectedSignedRawJointGain:joint.expectedSignedRawGain}:
        {expectedSignedRawGainUnavailableReason:joint.expectedSignedRawGainUnavailableReason}),
      approximationExpectedGain:checkpoint.approximationExpectedGain,
      expectedGainGap:expectedJointGain-checkpoint.approximationExpectedGain,
      ...(joint.expectedRawGainPerSecond!==undefined?{expectedRawGainPerSecond:joint.expectedRawGainPerSecond}:{}),
      ...(joint.expectedMeaningfulGainPerSecond!==undefined?{expectedMeaningfulGainPerSecond:joint.expectedMeaningfulGainPerSecond}:{}),
      meaningfulProbability:joint.meaningfulProbability, feasibleProbability:joint.feasibleProbability,
      scenarios:joint.scenarios, integrationMethod:joint.integrationMethod,
      ...(joint.integrationMethod==='monte-carlo'?{sampleCount:joint.sampleCount}:{quadratureOrder:joint.quadratureOrder}),
      ...(joint.replicateCount!==undefined?{replicateCount:joint.replicateCount}:{}),
      ...(joint.monteCarloStandardError?{monteCarloStandardError:joint.monteCarloStandardError}:{}),
      ...(checkpoint.observedOutcome===undefined ? { observedOutcomeStatus:'missing' } :
        { observedOutcomeStatus:chosen?.feasible?'feasible':'invalid-or-infeasible',
          ...(chosen?{realizedRawGain:chosen.raw,realizedSignedRawGain:chosen.signedRaw,...(chosen.meaningful===undefined?{}:{realizedMeaningfulGain:chosen.meaningful})}:{}) }),
      ...(oracleRaw!==undefined?{oracleRawGain:oracleRaw,...(chosen?{rawRegret:Math.max(0,oracleRaw-chosen.raw)}:{})}:{}),
      ...(oracleMeaningful!==undefined?{oracleMeaningfulGain:oracleMeaningful,...(chosen?.meaningful!==undefined?{meaningfulRegret:Math.max(0,oracleMeaningful-chosen.meaningful)}:{})}:{}),
    })
  }
  const summarize=group=>{
    const mean=key=>{const values=group.map(row=>row[key]).filter(Number.isFinite);return values.length?values.reduce((sum,value)=>sum+value,0)/values.length:undefined}
    return {count:group.length,meanExpectedJointGain:mean('expectedJointGain'),
      meanApproximationGain:mean('approximationExpectedGain'),meanExpectedGainGap:mean('expectedGainGap'),
      meanRawRegret:mean('rawRegret'),meanMeaningfulRegret:mean('meaningfulRegret')}
  }
  const summarizeComparable=group=>{
    const bases=[...new Set(group.map(row=>row.payoffBasis))]
    return bases.length===1?summarize(group):{count:group.length,
      byPayoffBasis:Object.fromEntries(bases.map(basis=>[basis,summarize(group.filter(row=>row.payoffBasis===basis))]))}
  }
  const objectives=[...new Set(rows.map(row=>row.objective))]
  // Do not average across different hypervolume spaces, or across first
  // discovery's raw payoff and later pairwise materiality-based payoffs.
  return {checkpoints:rows,summary:{...(objectives.length===1?summarizeComparable(rows):{count:rows.length}),
    byObjective:Object.fromEntries(objectives.map(objective=>[objective,summarizeComparable(rows.filter(row=>row.objective===objective))]))},
    evidence:'matched-joint-payoff-replay',statisticalCoverage:false,optimalityCertified:false}
}

function correlatedQualityGain(gain, mean, p5, logRate, evaluate) {
  return evaluate?.({channels:[mean,p5,logRate],payoffPacked:(draws,offset)=>{
    const q1=draws[offset],q2=draws[offset+1],rate=draws[offset+2]
    if(q1<0 || q2<0 || rate>=0)return undefined
    return {gain:gain([
      {mean:q1,sd:0,transform:'identity'},
      {mean:q2,sd:0,transform:'identity'},
    ])}
  }})?.expectedRawGain
}

export function prepareJointQualityDiscovery(points, { correlation } = {}) {
  // With no feasible observation, the empty frontier has zero utility.
  // Its full uncovered box prices the first feasible quality discovery.
  const frontier = paretoEnvelope(points.map(point => {
    if (![point.mean, point.p5].every(v => Number.isFinite(v) && v >= 0 && v <= 1))
      throw new Error('Invalid joint quality evidence')
    return { x: point.mean, y: point.p5 }
  }))
  const boxes = uncoveredParetoBoxes(frontier.map(row => [row.x, row.y]), 2)
  const gain = prepareParetoGain(boxes, 2)
  const evaluate=correlation===undefined?undefined:prepareJointGaussianPayoff({dimensions:3,correlation})
  return {
    frontier,
    baseline: paretoHypervolume(frontier),
    covers(meanUpper, p5Upper) {
      if (![meanUpper,p5Upper].every(v => Number.isFinite(v) && v >= 0 && v <= 1)) return false
      // Envelope has descending P5 and strictly increasing mean.
      let lo = 0, hi = frontier.length
      while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (frontier[mid].y >= p5Upper) lo = mid + 1
        else hi = mid
      }
      return lo > 0 && frontier[lo-1].x >= meanUpper
    },
    expectedGain(mean, p5, logRate) {
      if (![mean,p5,logRate].every(g => Number.isFinite(g.mean) && Number.isFinite(g.sd) && g.sd >= 0))
        return undefined
      if(correlation!==undefined)return correlatedQualityGain(gain,mean,p5,logRate,evaluate)
      const feasible = logRate.sd === 0 ? Number(logRate.mean < 0) : normalCdf(-logRate.mean / logRate.sd)
      return feasible * gain([{ ...mean, transform: 'identity' }, { ...p5, transform: 'identity' }])
    },
  }
}

/** Deterministic raw-outcome helper. Nondegenerate posterior values require
 * joint draw scoring so geometric quality is formed within each realization. */
export function prepareAnchoredReplacementGain(points, options = {}) {
  const baselineSelection=selectAnchoredRecommendationSet(points,options)
  const preferredKeysByCardinality=compatibleRefinedKeys(points,options.refinement,baselineSelection)
  const selection=preferredKeysByCardinality?selectAnchoredRecommendationSet(points,{...options,preferredKeysByCardinality}):baselineSelection
  if (!selection.keys.length) return undefined
  const { effortReference, axes } = selection
  const baseline = selection.bounds.at(-1).lower
  const existingKeys=new Set(points.map(point=>point.key))
  let candidateKey='posterior-candidate',suffix=0
  while(existingKeys.has(candidateKey))candidateKey=`posterior-candidate-${++suffix}`
  return {
    keys: selection.keys, baseline, axes, utilityAxes:recommendationUtilityAxes(effortReference), effortReference,
    expectedGain(channels) {
      if (channels.length !== (effortReference===undefined?3:4) || channels.some(channel=>channel.sd!==0)) return undefined
      const [mean,p5,logRate,effect] = channels.map(channel=>channel.mean)
      const savings=1-Math.exp(logRate)
      if(![mean,p5,savings].every(value=>Number.isFinite(value)&&value>=0&&value<=1)||savings===0)return undefined
      const candidate={key:candidateKey,mean,p5,savings:1-Math.exp(logRate),
        ...(effortReference===undefined?{}:{effort:Math.max(Number.MIN_VALUE,Math.expm1(effect))})}
      const realized=selectAnchoredRecommendationSet([...points,candidate],{effortReference})
      return Math.max(0,realized.bounds.at(-1).lower-baseline)
    },
  }
}

/** Realized marginal utility under a frozen objective projection. Retain
 * signed and zero gains, including changes in the measured quality anchor.
 * This estimates the experimental greedy selector, not optimal H3. */
export function measureMarginalUtility(before, after, { phase, effortReference, costSeconds }) {
  if (!(Number.isFinite(costSeconds) && costSeconds > 0))
    return undefined
  let oldUtility, newUtility
  if (phase === 'quality-discovery') {
    oldUtility = prepareJointQualityDiscovery(before)?.baseline
    newUtility = prepareJointQualityDiscovery(after)?.baseline
    effortReference = undefined
  } else if (phase === 'recommendation-search') {
    // A frozen recommendation projection is learned only after an incumbent.
    if (!before.length) return undefined
    if (effortReference !== undefined && [...before,...after].some(row => row.effort === undefined))
      return undefined
    const project = rows => effortReference === undefined ? rows.map(({ effort, ...row }) => row) : rows
    oldUtility = selectAnchoredRecommendationSet(project(before), { effortReference }).bounds.at(-1)?.lower
    // A measured replacement can lose the last feasible coordinate. Its
    // realized utility is keep-original (zero), not a missing observation.
    newUtility = after.length ? selectAnchoredRecommendationSet(project(after), { effortReference }).bounds.at(-1)?.lower : 0
  } else return undefined
  if (!Number.isFinite(oldUtility) || !Number.isFinite(newUtility)) return undefined
  return { phase, effortReference, before: oldUtility, after: newUtility, costSeconds,
    gain: newUtility - oldUtility, gainPerSecond: (newUtility - oldUtility) / costSeconds }
}


/** One observed batch gain per elapsed second; never sum overlapping
 * individual gains or infer zero gain from unresolved coordinates. */
export function measureBatchMarginalUtility(before, after, actions, elapsedMs) {
  if(!Array.isArray(actions)||!actions.length||actions.some(a=>!a.resolved)||
    !(Number.isFinite(elapsedMs)&&elapsedMs>0))return undefined
  const {phase,effortReference}=actions[0]
  if(actions.some(a=>a.phase!==phase||a.effortReference!==effortReference||
    !Number.isFinite(a.selectionMs)||a.selectionMs<0))return undefined
  const costSeconds=(elapsedMs+actions.reduce((sum,a)=>sum+a.selectionMs,0))/1000
  return measureMarginalUtility(before,after,{phase,effortReference,costSeconds})
}

// Keep signed per-title medians separate from the final nonnegative
// opportunity price. The callers retain their own objective and scope.
const median=values=>{
  const sorted=[...values].sort((a,b)=>a-b)
  return sorted[Math.floor((sorted.length-1)/2)]/2+sorted[Math.floor(sorted.length/2)]/2
}

/** Experimental current-title opportunity-cost proxy. Compare only matching
 * phase and frozen effort reference. The first positive quality frontier
 * from zero is startup acquisition, not the price of a later marginal
 * improvement. Retain its receipt but do not price continuation with it.
 * Missing observations are not zero. */
export function estimateMarginalUtilityRate(receipts, phase, effortReference) {
  const values = receipts.filter(row => row.phase === phase && row.effortReference === effortReference &&
    !(phase === 'quality-discovery' && row.before === 0 && row.after > 0) &&
    Number.isFinite(row.gainPerSecond)).map(row => row.gainPerSecond)
  if (!values.length) return undefined
  return { samples: values.length, rate: Math.max(0, median(values)) }
}


/** Equal weight per compatible source, irrespective of probe count.
 * Partial trajectories contribute observed prefixes, with censoring disclosed.
 * This is an estimated opportunity cost, not a calibrated stopping bound. */
export function estimateTitleMarginalUtilityRate(current, history, phase, effortReference) {
  const rates=[], seen=new Set()
  let incompleteTitles=0, samples=0
  for(const title of history){
    if(seen.has(title.sourceKey))throw new Error('Duplicate marginal utility title')
    seen.add(title.sourceKey)
    const estimate=estimateMarginalUtilityRate(title.receipts,phase,effortReference)
    if(!estimate)continue
    rates.push(estimate.rate)
    samples+=estimate.samples
    if(!title.complete)incompleteTitles++
  }
  const historicalTitles=rates.length
  const local=estimateMarginalUtilityRate(current,phase,effortReference)
  if(local){rates.push(local.rate);samples+=local.samples}
  if(!rates.length)return undefined
  return {rate:median(rates),
    samples,historicalTitles,incompleteTitles,currentTitle:local!==undefined,evidence:'observed-title-prefixes'}
}

/** Frozen-box ceiling on all possible utility gains, including replacements
 * and continuation. Cost is the cheapest MODEL-predicted probe cost, not a
 * verified lower bound on actual compute. No stopping from acquisition's
 * lower gain estimate, partial coverage, zero valuation or missing costs. */
export function estimatedEconomicBound({ baseline, maximumUtility, minimumProbeSeconds, valuation, complete }) {
  if (!complete || ![baseline,maximumUtility,minimumProbeSeconds,valuation].every(Number.isFinite) ||
      baseline < 0 || maximumUtility < baseline || maximumUtility > 1 ||
      minimumProbeSeconds <= 0 || valuation <= 0) return undefined
  const remainingUtility = maximumUtility - baseline
  const minimumCost = minimumProbeSeconds * valuation
  if (!Number.isFinite(minimumCost) || minimumCost <= 0) return undefined
  const numericalMargin = Number.EPSILON * (maximumUtility + minimumCost) * 16
  return { remainingUtility, minimumCost, stop: remainingUtility + numericalMargin < minimumCost }
}

/** A paired aggregate discrepancy is model evidence, not a matched-interior
 * residual, a full-file estimate, or a calibrated confidence interval.
 * Both measurements must use the same coordinate and quality contract. */

const fidelityPanelKey=(scope,windows)=>JSON.stringify([scope,windows.map(w=>[w.startSeconds,w.durationSeconds])])

/** Read-only candidate projections, with planned and failed actions keyed by
 * the exact scoped parent and child panels, not by the number of refinements. */
export function createNestedFidelityProgression({candidateKey,baseWindows,baseScope,planNext,frozenPanel}){
  const states=new Map(),plans=new Map(),unavailable=new Set(),failed=new Map(),frozenPairs=new Map()
  const read=(origin,wallMs)=>states.get(candidateKey(origin))??
    {origin,row:origin,windows:baseWindows,scope:baseScope,wallMs,level:0,terminal:false}
  const parentKey=state=>fidelityPanelKey(state.scope,state.windows)
  const baseSlots=frozenPanel?.strata.map(stratum=>stratum.selected)
  function recordFrozenPrefix(origin, summary, wallMs, samples){
    if(!frozenPanel||!summary||summary.recordedSlots!==baseSlots.length||summary.plannedSlots!==baseSlots.length||
      !Array.isArray(summary.bindings)||summary.bindings.length!==baseSlots.length)return false
    const bounds=origin.stratifiedPanelEvidence?.finitePanelBounds
    if(!frozenPanel.validBounds(bounds)||bounds.status!=='bounded'||bounds.observedSlots!==baseSlots.length||
      bounds.populationSlots!==frozenPanel.candidateWindows.length)return false
    const bindings=summary.bindings
    if(bindings.some((binding,i)=>{
      const window=frozenPanel.candidateWindows[baseSlots[i]]
      const expected=frozenPanel.bindings?.[baseSlots[i]]
      return expected!==undefined&&!frozenPanel.sameBinding(binding,expected)||binding.sourceKey!==frozenPanel.sourceKey||binding.slot!==baseSlots[i]||
        binding.startSeconds!==window.startSeconds||binding.durationSeconds!==window.durationSeconds||
        window.startSeconds!==baseWindows[i]?.startSeconds||window.durationSeconds!==baseWindows[i]?.durationSeconds
    }))return false
    const key=candidateKey(origin),prior=states.get(key)
    if(prior&&(prior.level!==0||prior.row.sampleResponseFingerprint!==origin.sampleResponseFingerprint))return false
    if(samples!==undefined&&(!Array.isArray(samples)||samples.length!==baseSlots.length||!frozenPanel.sameBase(origin,samples)))return false
    const verified=!!samples||prior?.verifiedFrozenBase===true&&bindings.every((binding,i)=>frozenPanel.sameBinding(binding,prior.frozenPrefix[i]))
    states.set(key,{...read(origin,wallMs),frozenPrefix:bindings.map(binding=>({...binding})),verifiedFrozenBase:verified})
    return true
  }
  const matchedFrozenPrefix=(a,b)=>!!a.frozenPrefix&&!!b.frozenPrefix&&a.frozenPrefix.length===b.frozenPrefix.length&&
    a.frozenPrefix.every((binding,i)=>frozenPanel.sameBinding(binding,b.frozenPrefix[i]))
  /** Actual adjacent size-boundary coverage, never a monotonicity or feasibility certificate. */
  function adjacentMeasuredBoundaryBrackets(rows,options,candidateFamilyKey){
    if(!frozenPanel)return []
    const result=[]
    const cap=options.maximumVideoRate
    const minimum=minimumMeaningfulSavingsBytes(options.sourceBytes,options.resolution)
    const minimumRate=minimum===undefined?undefined:minimum/options.durationSeconds
    for(const [family,bucket] of comparableRowsByFamily(rows,options,candidateFamilyKey)){
      const ordered=[...bucket].sort((a,b)=>a.quality-b.quality)
      for(let i=1;i<ordered.length;i++){
        const a=ordered[i-1],b=ordered[i],sa=read(a),sb=read(b)
        if(!sa.verifiedFrozenBase||!sb.verifiedFrozenBase||a.quality>=b.quality||sa.level!==0||sb.level!==0||sa.terminal||sb.terminal||
          sa.row.sampleResponseFingerprint!==a.sampleResponseFingerprint||sb.row.sampleResponseFingerprint!==b.sampleResponseFingerprint||
          !options.sameMetricContract(a.metricBasis,b.metricBasis)||!matchedFrozenPrefix(sa,sb))continue
        const ar=recommendationVideoRate(a),br=recommendationVideoRate(b)
        if(!(Number.isFinite(ar)&&ar>0&&Number.isFinite(br)&&br>0&&Number.isFinite(cap)&&cap>0)||(ar<cap)===(br<cap))continue
        const fit=ar<cap?a:b,over=ar<cap?b:a,fitRate=Math.min(ar,br),overRate=Math.max(ar,br)
        if(minimumRate!==undefined&&(cap-fitRate<minimumRate||overRate-cap<minimumRate))continue
        const fq=recommendationQuality(fit,'primary-reference'),oq=recommendationQuality(over,'primary-reference')
        if(!fq||!oq||oq.mean<=fq.mean||oq.p5<=fq.p5||
          options.resolution&&meaningfulQualityDifference({beforeMean:fq.mean,beforeP5:fq.p5,afterMean:oq.mean,afterP5:oq.p5,resolution:options.resolution})!==true)continue
        result.push({family,lo:a.quality,hi:b.quality,slots:sa.frozenPrefix.map(binding=>binding.slot),
          fit:{key:candidateKey(fit),quality:fit.quality,rate:fitRate,...fq},over:{key:candidateKey(over),quality:over.quality,rate:overRate,...oq},
          empiricalCross:over.quality+(fit.quality-over.quality)*Math.log(cap/overRate)/Math.log(fitRate/overRate)})
      }
    }
    return result
  }
  function pairedFrozenSlots(rows,options,candidateFamilyKey){
    if(!frozenPanel)return []
    const actions=[]
    for(const {below,above} of boundaryFidelityBrackets(rows,options,candidateFamilyKey)){
      // Existing nearest observed boundary endpoints; stable key breaks only exact ties.
      const a=read([...below].sort((x,y)=>keyOrder({key:candidateKey(x)},{key:candidateKey(y)}))[0])
      const b=read([...above].sort((x,y)=>keyOrder({key:candidateKey(x)},{key:candidateKey(y)}))[0])
      if(a.level!==0||b.level!==0||a.terminal||b.terminal)continue
      const matched=matchedFrozenPrefix(a,b)
      const reason=matched?'missing-compatible-frozen-slot-value-and-cost':
        a.frozenPrefix&&b.frozenPrefix?'incompatible-frozen-slot-prefix':'unverified-frozen-slot-prefix'
      const candidates=[candidateKey(a.origin),candidateKey(b.origin)]
      const progress=frozenPairs.get(JSON.stringify(candidates))
      const [aBounds,bBounds]=progress?.bounds??[a.origin.stratifiedPanelEvidence?.finitePanelBounds,b.origin.stratifiedPanelEvidence?.finitePanelBounds]
      const interval=(x,y)=>[y[0]-x[1],y[1]-x[0]]
      const difference=(x,y)=>({mean:interval(x.mean,y.mean),p5:interval(x.p5,y.p5)})
      const pairedBounds=matched?{target:aBounds.target,statisticalCoverage:false,
        primary:difference(aBounds.primary,bBounds.primary),
        ...(aBounds.structural&&bBounds.structural?{structural:difference(aBounds.structural,bBounds.structural)}:{})}:undefined
      const observed=new Set(matched?progress?.slots??a.frozenPrefix.map(binding=>binding.slot):baseSlots)
      for(const [stratum,plan] of frozenPanel.strata.entries()){
        const slot=plan.revealOrder.find(slot=>!observed.has(slot))
        if(slot===undefined)continue
        actions.push({kind:'refine',status:'unresolved',key:JSON.stringify(['frozen-slot-pair',frozenPanel.identity,candidates,slot]),
          candidates,stratum,slot,window:frozenPanel.candidateWindows[slot],panelIdentity:frozenPanel.identity,
          plannedPrefixSlots:[...baseSlots],reason:progress?.failedSlots?.has(slot)?'failed-frozen-slot-receipt':reason,...(matched?{observedSlots:[...observed]}:{}),...(pairedBounds?{pairedBounds}:{})})
      }
    }
    return actions
  }
  // The only durable evidence is the strict physical window receipt. The
  // progression keeps a compact matched-prefix projection, never raw scores.
  async function advanceFrozenPair(action,readReceipt){
    const pairKey=JSON.stringify(action.candidates),prior=frozenPairs.get(pairKey)
    const prefix=prior?.slots??baseSlots
    if(!frozenPanel||action.panelIdentity!==frozenPanel.identity||!action.observedSlots||
      JSON.stringify(action.observedSlots)!==JSON.stringify(prefix)||
      frozenPanel.strata[action.stratum]?.revealOrder.find(slot=>!prefix.includes(slot))!==action.slot)
      throw new Error('Frozen-slot pair lost its matched prefix')
    const slots=[...prefix,action.slot],windows=slots.map(slot=>frozenPanel.candidateWindows[slot])
    const sides=[[],[]]
    for(const [index,slot] of slots.entries()){
      const receipts=await Promise.all(action.candidates.map(key=>readReceipt(key,slot)))
      if(receipts.some(row=>!row))return false
      const [a,b]=receipts
      if(!frozenPanel.sameBinding(a.binding,b.binding)||a.binding.sourceKey!==frozenPanel.sourceKey||
        a.binding.slot!==slot||a.binding.startSeconds!==windows[index].startSeconds||a.binding.durationSeconds!==windows[index].durationSeconds)
        throw new Error('Incompatible frozen-slot receipts')
      for(const [side,receipt] of receipts.entries())sides[side].push(receipt.sample)
    }
    const bounds=sides.map(samples=>frozenPanel.bounds(samples,{candidateWindows:frozenPanel.candidateWindows,selected:slots,windows,complete:true}))
    if(bounds.some(bound=>!frozenPanel.validBounds(bound)||bound.status!=='bounded'||bound.observedSlots!==slots.length))
      throw new Error('Invalid observed frozen-slot bounds')
    frozenPairs.set(pairKey,{...prior,slots,bounds})
    return true
  }
  // Existing cold selector prices only a missing physical side, not its
  // unknown utility. A completed side is never dispatched again.
  async function priceFrozenPair(action,readReceipt,priceSide){
    if(!action.observedSlots||action.reason==='failed-frozen-slot-receipt')return action
    const pairKey=JSON.stringify(action.candidates),prior=frozenPairs.get(pairKey)
    if(!prior?.verifiedBase){
      for(const key of action.candidates){
        const state=states.get(key),samples=[]
        for(const [index,slot] of baseSlots.entries()){
          const receipt=await readReceipt(key,slot)
          if(!receipt||!frozenPanel.sameBinding(state.frozenPrefix[index],receipt.binding))
            throw new Error('Frozen-slot anchor lost its strict base receipt')
          samples.push(receipt.sample)
        }
        if(!frozenPanel.sameBase(state.origin,samples))throw new Error('Frozen-slot anchor differs from its ordinary base response')
        states.set(key,{...state,verifiedFrozenBase:true})
      }
      frozenPairs.set(pairKey,{...prior,verifiedBase:true})
    }
    const missing=[]
    for(const key of action.candidates)if(!await readReceipt(key,action.slot)){
      const costSeconds=priceSide(key)
      if(!(Number.isFinite(costSeconds)&&costSeconds>0))return action
      missing.push({key,costSeconds})
    }
    if(!missing.length)return {...action,missing}
    return {...action,kind:'frozen-slot-pair',missing,costSeconds:missing.reduce((sum,side)=>sum+side.costSeconds,0),
      pairSupport:action.candidates.length-missing.length,reason:'unpriced-frozen-slot-value'}
  }
  async function executeFrozenPair(action,readReceipt,measureReceipt,remainingSeconds){
    for(const side of action.missing){
      if(await readReceipt(side.key,action.slot))continue
      if(side.costSeconds>remainingSeconds())return false
      if(!await measureReceipt(side.key,action.slot)){
        const key=JSON.stringify(action.candidates),prior=frozenPairs.get(key)
        const failedSlots=new Set(prior?.failedSlots);failedSlots.add(action.slot)
        frozenPairs.set(key,{...prior,failedSlots})
        return false
      }
    }
    return advanceFrozenPair(action,readReceipt)
  }
  const failedFor=state=>failed.get(candidateKey(state.origin))
  const available=state=>!state.terminal&&!unavailable.has(parentKey(state))
  const failedAction=(state,plan)=>failedFor(state)?.has(plan.transitionKey)??false
  function alternatives(state){
    if(!available(state))return Promise.resolve([])
    const parent=parentKey(state)
    if(!plans.has(parent))plans.set(parent,Promise.resolve().then(async()=>{
      const next=await planNext(state.windows),unique=new Map()
      for(const plan of next?(Array.isArray(next)?next:[next]):[]){
        const expanded=plan.kind==='temporal-expansion'
        const samePanel=Array.isArray(plan.windows)&&plan.windows.length===state.windows.length+1&&
          state.windows.every((w,i)=>w.startSeconds===plan.windows[i].startSeconds&&w.durationSeconds===plan.windows[i].durationSeconds)
        const admissibleWindows=Array.isArray(plan.windows)&&plan.windows.every((w,i)=>
          Number.isFinite(w.startSeconds)&&w.startSeconds>=0&&Number.isFinite(w.durationSeconds)&&w.durationSeconds>0&&
          !plan.windows.slice(0,i).some(p=>p.startSeconds<w.startSeconds+w.durationSeconds&&w.startSeconds<p.startSeconds+p.durationSeconds))
        const validExpansion=expanded&&samePanel&&plan.windows.every(w=>w.durationSeconds===state.windows[0].durationSeconds)
        const validContext=!expanded&&plan.windows?.length===state.windows.length&&
          plan.windows.every((w,i)=>w.durationSeconds>state.windows[i].durationSeconds&&
            w.startSeconds<=state.windows[i].startSeconds&&
            w.startSeconds+w.durationSeconds>=state.windows[i].startSeconds+state.windows[i].durationSeconds)
        if(!plan.scope||plan.scope===state.scope||!admissibleWindows||!(validExpansion||validContext))
          throw new Error('Non-nested fidelity plan')
        const transitionKey=JSON.stringify([parent,plan.kind??'context-extension',fidelityPanelKey(plan.scope,plan.windows)])
        unique.set(transitionKey,{...plan,transitionKey})
      }
      if(!unique.size)unavailable.add(parent)
      return [...unique.values()]
    }).catch(error=>{plans.delete(parent);throw error}))
    return plans.get(parent)
  }
  const status=state=>state.terminal?'unresolved':unavailable.has(parentKey(state))?'excluded':'pending'
  async function inventory(rows,wallMsFor,signal){
    const actions=[]
    for(const row of rows){
      signal?.throwIfAborted()
      const state=read(row,wallMsFor(candidateKey(row)))
      const next=await alternatives(state)
      const key=plan=>JSON.stringify([candidateKey(state.origin),plan?.transitionKey])
      if(next.length){
        for(const plan of next)actions.push({state,plan,key:key(plan),status:failedAction(state,plan)?'unresolved':'pending'})
      }else actions.push({state,key:key(),status:status(state)})
    }
    return actions
  }
  return {
    read,recordFrozenPrefix,adjacentMeasuredBoundaryBrackets,pairedFrozenSlots,priceFrozenPair,executeFrozenPair,advanceFrozenPair,inventory,
    project(rows,{nominationEvidence=false}={}){
      const coordinates=nominationEvidence?[]:undefined
      const projected=states.size?rows.map(row=>{
        const state=states.get(candidateKey(row))
        if(coordinates&&state?.level>0)coordinates.push({key:candidateKey(state.row),scope:state.scope,level:state.level})
        return state?.row??row
      }):rows
      return nominationEvidence?{rows:projected,
        refinedNominationEvidence:coordinates.length?{basis:'paired-mixed-fidelity-nomination',
          coordinates,statisticalCoverage:false}:undefined}:projected
    },
    eligible:available,
    status,
    alternatives,
    failedAction,
    async plan(state){return (await alternatives(state))[0]},
    settle(state,{row,plan,wallMs,paired}){
      const key=candidateKey(state.origin),current=states.get(key)
      if(current?current!==state:state.level!==0)throw new Error('Stale fidelity action')
      if(state.terminal)throw new Error('Fidelity coordinate is terminal')
      if(paired!==true){
        if(plan){
          const failures=failedFor(state)??new Set()
          failures.add(plan.transitionKey)
          failed.set(key,failures)
        }else states.set(key,{...state,terminal:true})
        return
      }
      if(!plan||!row||candidateKey(row)!==key||!(row.sampledDurationSeconds>state.row.sampledDurationSeconds))
        throw new Error('Invalid refined fidelity receipt')
      states.set(key,{origin:state.origin,row,windows:plan.windows,scope:plan.scope,wallMs,
        level:state.level+1,terminal:false})
    }
  }
}

export function measuredFidelityPair(before, after, options) {
  if(!(after.sampledDurationSeconds>before.sampledDurationSeconds))return undefined
  return measuredEvidencePair(before,after,options,'paired-panel-aggregate')
}

/** Disjoint audit blocks may be shorter than the tuning panel. Keep the
 * paired discrepancy separate from nested fidelity learning. */
export function measuredAuditPair(before,after,options){
  return measuredEvidencePair(before,after,options,'paired-audit-block')
}
function measuredEvidencePair(before, after, options,evidence) {
  const { candidateKey, comparable, sameMetricContract, qualityBasis, baselineScope, refinedScope,
    baselineWallMs, refinedWallMs } = options
  if (!baselineScope || !refinedScope || baselineScope === refinedScope ||
      !comparable(before) || !comparable(after) || candidateKey(before) !== candidateKey(after) ||
      !sameMetricContract(before.metricBasis, after.metricBasis) ||
      !(after.sampledDurationSeconds > 0 && before.sampledDurationSeconds > 0)) return undefined
  const primaryBefore = recommendationQuality(before, 'primary-reference')
  const primaryAfter = recommendationQuality(after, 'primary-reference')
  const selectedBefore = recommendationQuality(before, qualityBasis)
  const selectedAfter = recommendationQuality(after, qualityBasis)
  const rate = recommendationVideoRate
  const effort = recommendationEncodeEffort
  if (!selectedBefore || !selectedAfter || ![rate(before), rate(after)].every(v => Number.isFinite(v) && v > 0)) return undefined
  const timed = v => Number.isFinite(v) && v > 0
  return { key: candidateKey(before), baselineScope, refinedScope, qualityBasis,
    baselineSeconds: before.sampledDurationSeconds, refinedSeconds: after.sampledDurationSeconds,
    baselineWallMs: timed(baselineWallMs) ? baselineWallMs : undefined,
    refinedWallMs: timed(refinedWallMs) ? refinedWallMs : undefined,
    deltaMean: selectedAfter.mean - selectedBefore.mean, deltaP5: selectedAfter.p5 - selectedBefore.p5,
    ...(qualityBasis==='symmetric-filtered'&&primaryBefore&&primaryAfter?{primaryDeltaMean:primaryAfter.mean-primaryBefore.mean,
      primaryDeltaP5:primaryAfter.p5-primaryBefore.p5}:{}),
    logRateRatio: Math.log(rate(after) / rate(before)),
    ...(timed(effort(before)) && timed(effort(after)) ? { logEffortRatio: Math.log(effort(after) / effort(before)) } : {}),
    evidence, matchedInterior: false, optimalityCertified: false }
}

/** Compare exactly the same reference frame sequence across nested windows.
 * FFmpeg decoded checksums plus relative timing are diagnostic identity
 * evidence (not cryptographic proof). Ambiguous repeated sequences or
 * incomplete frame scores are explicitly unresolved. Do not infer rate
 * differences on the matching subsegment from whole-window output bytes. */
export function matchedFidelityFrameEvidence(baseline, refined, diagnose) {
  const unresolved=(reason,details={})=>{diagnose?.({reason,...details});return undefined}
  if (!baseline?.length || baseline.length !== refined?.length)
    return unresolved('incomplete-window-panel',{parentWindows:baseline?.length??0,childWindows:refined?.length??0})
  const before = [], after = [], matches = []
  const valid = row => row && row.checksums?.length > 0 &&
    row.checksums.length === row.timestamps?.length && row.checksums.length === row.scores?.length &&
    Number.isFinite(row.precision) && row.precision > 0 &&
    row.checksums.every(v => typeof v === 'string' && /^[0-9A-F]{8}$/i.test(v)) &&
    row.timestamps.every((v,i) => Number.isFinite(v) && (!i || v > row.timestamps[i-1])) &&
    row.scores.every(v => Number.isFinite(v) && v >= 0 && v <= 100)
  for (let i=0;i<baseline.length;i++) {
    const a = baseline[i], b = refined[i]
    if (!valid(a) || !valid(b)) {
      const lengths=row=>({checksums:row?.checksums?.length??0,timestamps:row?.timestamps?.length??0,scores:row?.scores?.length??0})
      return unresolved('missing-or-invalid-frames',{sampleIndex:i,parent:lengths(a),child:lengths(b)})
    }
    if (b.checksums.length <= a.checksums.length)
      return unresolved('child-not-longer-in-decoded-frames',{sampleIndex:i,parentFrames:a.checksums.length,childFrames:b.checksums.length})
    if (
        !Number.isFinite(a.startSeconds) || !Number.isFinite(b.startSeconds) ||
        !Number.isFinite(a.durationSeconds) || !Number.isFinite(b.durationSeconds) ||
        !(a.durationSeconds > 0 && b.durationSeconds > a.durationSeconds) ||
        b.startSeconds > a.startSeconds || b.startSeconds + b.durationSeconds < a.startSeconds + a.durationSeconds)
      return unresolved('parent-outside-child-window',{sampleIndex:i,parentStart:a.startSeconds,parentDuration:a.durationSeconds,
        childStart:b.startSeconds,childDuration:b.durationSeconds})
    let offset = -1, pixelMatches = 0
    const tolerance = a.precision + b.precision
    for (let j=0;j<=b.checksums.length-a.checksums.length;j++) {
      if (a.checksums[0] !== b.checksums[j]) continue
      if (!a.checksums.every((checksum,k) => checksum === b.checksums[j+k])) continue
      pixelMatches++
      if (!a.timestamps.every((time,k) =>
          Math.abs((time-a.timestamps[0])-(b.timestamps[j+k]-b.timestamps[j])) <= tolerance)) continue
      if (offset !== -1) return unresolved('repeated-content-and-relative-timestamps',{sampleIndex:i,matchedOffsets:[offset,j]})
      offset = j
    }
    if (offset < 0) return unresolved(pixelMatches?'matching-content-timestamp-drift':'no-matching-decoded-content',
      {sampleIndex:i,parentFrames:a.checksums.length,childFrames:b.checksums.length,pixelMatches})
    for (let k=0;k<a.scores.length;k++) { before.push(a.scores[k]); after.push(b.scores[offset+k]) }
    matches.push({ sampleIndex:i, frames:a.scores.length, leadingFrames:offset, trailingFrames:b.scores.length-offset-a.scores.length })
  }
  const boundary=matches.find(row=>row.leadingFrames===0||row.trailingFrames===0)
  if(boundary)diagnose?.({reason:'match-touches-child-boundary',...boundary})
  const summarize = values => ({ mean:values.reduce((sum,v)=>sum+v,0)/values.length,
    p5:[...values].sort((a,b)=>a-b)[Math.floor(values.length*.05)] })
  const a=summarize(before), b=summarize(after)
  return { frames:before.length, matches, baseline:a, refined:b, deltaMean:b.mean-a.mean, deltaP5:b.p5-a.p5,
    matchedInterior:matches.every(row=>row.leadingFrames>0&&row.trailingFrames>0),
    evidence:'decoded-checksum-and-relative-timing', optimalityCertified:false }
}

/** Restricted empirical one-action value of information. Each compatible
 * paired panel is an equally weighted discrepancy scenario. Compare the
 * best scenario-dependent set with the best fixed set in the SAME decision
 * family, using signed expected utility before maximizing. This estimates
 * the value of revealing one coordinate's longer-panel outcome, not a
 * confidence bound, or the value of upgrading an entire common panel.
 * Never treat a singleton scenario as evidence of zero uncertainty. */
/** Transfer only matching relative panel geometry; absolute timestamps and
 * source-bound scopes remain in the original receipts. No rounding can
 * silently turn different window arrangements into the same transition. */
export function fidelityTransferGeometry(state,plan){
  if(!state?.windows?.length||!plan?.windows?.length||
    !['context-extension','temporal-expansion'].includes(plan.kind))return undefined
  const start=state.windows[0].startSeconds
  const normalize=windows=>windows.map(w=>[w.startSeconds-start,w.durationSeconds])
  const parent=normalize(state.windows),child=normalize(plan.windows)
  if(![...parent,...child].every(w=>w.every(Number.isFinite)&&w[1]>0))return undefined
  return JSON.stringify([plan.kind,parent,child,Boolean(state.row?.stratifiedPanelEvidence)])
}

function eligibleFidelityPair(p,qualityBasis,primaryAdmission){
  const finiteDelta=v=>Number.isFinite(v)&&v>=-100&&v<=100
  return (qualityBasis===undefined||p.qualityBasis===qualityBasis)&&finiteDelta(p.deltaMean)&&finiteDelta(p.deltaP5)&&
    Number.isFinite(p.logRateRatio)&&
    (p.baselineWallMs===undefined||p.baselineWallMs>0)&&(p.refinedWallMs===undefined||p.refinedWallMs>0)&&
    (!(p.qualityBasis==='symmetric-filtered'&&primaryAdmission)||[p.primaryDeltaMean,p.primaryDeltaP5].every(finiteDelta))
}
export function fidelityPairSupport(pairs,{qualityBasis,primaryAdmission=false}={}){
  return new Set(pairs.filter(p=>eligibleFidelityPair(p,qualityBasis,primaryAdmission)).map(p=>JSON.stringify([p.supportSource??null,p.key]))).size
}

/** Historical exact-coordinate pairs are weighted by source, not probe
 * count. Use existing within-run evidence preferentially when sufficient. */
export function historicalFidelityPairs(history,{sourceKey,candidateKey,geometry}){
  if(!geometry)return []
  const groups=new Map(),seen=new Set()
  for(const receipt of history){
    const identity=receipt.pairIdentity??receipt.continuation?.pairIdentity??receipt.identity
    if(receipt.sourceKey===sourceKey||receipt.candidateKey!==candidateKey||receipt.geometry!==geometry||
      !receipt.pair||seen.has(identity))continue
    seen.add(identity)
    const rows=groups.get(receipt.sourceKey)??[]
    rows.push(receipt.pair)
    groups.set(receipt.sourceKey,rows)
  }
  if(groups.size<2)return []
  return [...groups].flatMap(([supportSource,rows])=>rows.map(pair=>({...pair,supportSource,scenarioWeight:1/rows.length})))
}

/** Scope the incremental wall-time evidence to the same physical reuse pattern.
 * Quality scenarios may remain valid even when no comparable cost exists. */
export function estimateIncrementalFidelitySeconds(pairs,windowCount,reusedSlots){
  if(!reusedSlots.length||reusedSlots.length>=windowCount)return undefined
  const same=pairs.filter(p=>p.incrementalTiming?.windowCount===windowCount&&
    JSON.stringify(p.incrementalTiming.reusedSlots)===JSON.stringify(reusedSlots)&&
    Number.isFinite(p.incrementalTiming.elapsedMs)&&p.incrementalTiming.elapsedMs>0)
  if(!same.length)return undefined
  const weight=p=>Number.isFinite(p.scenarioWeight)&&p.scenarioWeight>0?p.scenarioWeight:1
  return same.reduce((sum,p)=>sum+weight(p)*p.incrementalTiming.elapsedMs,0)/same.reduce((sum,p)=>sum+weight(p),0)/1000
}

export function estimateFidelityAction(measurements,target,pairs,options){
  const result=estimateJointFidelityAction(measurements,[{target,pairs,baselineWallMs:options.baselineWallMs,incrementalCostSeconds:options.incrementalCostSeconds}],options)
  return result&&{...result,key:options.candidateKey(target),evidence:result.evidence}
}

/** Joint empirical information value on one frozen utility projection.
 * Independent product resampling is a model assumption, not calibration.
 * Stop numerical evaluation when its caller's economic work budget expires. */
export function estimateJointFidelityAction(measurements,actions,options){
  const reject=(reason,details)=>{ options.onUnpriced?.(reason,details); return undefined }
  const probe=options.newProbe
  // Projected Gaussian coordinates have no complete measured admission evidence.
  if(probe&&typeof options.recommendationTier==='function')return reject("probe-admission-recourse-unmodeled")
  if(!Array.isArray(actions)||!actions.length&&!probe||actions.length+(probe?1:0)>2)return reject("invalid-action-set")
  const basis=options.qualityBasis??'primary-reference',canContinue=options.canContinue??(()=>true)
  const base=measuredRecommendationPoints(measurements,{...options,includeInfeasible:false,
    includeEffort:options.expectedAxes===undefined||options.expectedAxes.includes('encode-effort')})
  const coldQuality=options.coldQualityDiscovery===true
  const qualityProjection=options.qualityDiscoveryProjection
  const terminalReplacement=typeof options.recommendationTier==='function'&&Array.isArray(options.expectedAxes)&&
    !coldQuality&&!qualityProjection&&!options.outcomeResolution
  if(terminalReplacement&&Math.abs((options.maximumVideoRate+options.retainedBytesPerSecond)*options.durationSeconds/options.sourceBytes-1)>1e-12)
    return reject("incompatible-terminal-container-projection")
  if(!base||(!base.length&&!coldQuality&&!qualityProjection&&!terminalReplacement)||coldQuality&&(base.length||probe||actions.length!==1)||
    qualityProjection&&(coldQuality||probe||actions.length!==1))return reject("incompatible-measurement-panel")
  const qualityFrontier=qualityProjection&&prepareJointQualityDiscovery(base)
  if(qualityProjection&&JSON.stringify(qualityFrontier.frontier)!==qualityProjection.frontierKey)return reject("quality-frontier-mismatch")
  if(qualityProjection?.baselineQualityAnchor&&compareQualityAnchorValues(
      qualityProjection.baselineQualityAnchor,qualityAnchorValue(base))!==0)return reject("quality-anchor-mismatch")
  const selection=qualityProjection?undefined:selectAnchoredRecommendationSet(base,{effortReference:options.effortReference})
  const reference=selection?.effortReference
  if(options.expectedAxes&&selection&&JSON.stringify(selection.utilityAxes)!==JSON.stringify(options.expectedAxes))return reject("objective-axes-mismatch")
  const projection={...options,effortReference:reference,includeEffort:reference!==undefined,includeInfeasible:false}
  const keys=new Set(),models=[]
  const clamp=q=>Math.max(0,Math.min(100,q))
  for(const {target,pairs,baselineWallMs,incrementalCostSeconds} of actions){
    const key=options.candidateKey(target)
    if(keys.has(key)||!measurements.some(row=>options.candidateKey(row)===key))return reject("missing-or-duplicate-target")
    if(!Array.isArray(pairs))return reject("invalid-pair-evidence")
    const targetPoint=measuredRecommendationPoints([target],{...options,includeInfeasible:true,recommendationTier:undefined})?.[0]
    const primaryAdmission=typeof options.recommendationTier==='function'||options.primaryAdmission===true
    const usable=pairs.filter(p=>eligibleFidelityPair(p,basis,primaryAdmission))
    if(!targetPoint)return reject("target-metrics-unavailable")
    if(fidelityPairSupport(usable,{qualityBasis:basis,primaryAdmission})<2)
      return reject("insufficient-compatible-pair-support")
    if(reference!==undefined&&(targetPoint.effort===undefined||usable.some(p=>!Number.isFinite(p.logEffortRatio))))
      return reject("encode-effort-evidence-unavailable")
    keys.add(key)
    const weight=p=>Number.isFinite(p.scenarioWeight)&&p.scenarioWeight>0?p.scenarioWeight:1
    const timed=usable.filter(p=>Number.isFinite(p.baselineWallMs)&&p.baselineWallMs>0&&Number.isFinite(p.refinedWallMs)&&p.refinedWallMs>0)
    const timingWeight=timed.reduce((sum,p)=>sum+weight(p),0)
    const qualityWeight=usable.reduce((sum,p)=>sum+weight(p),0)
    if(incrementalCostSeconds!==undefined&&!(Number.isFinite(incrementalCostSeconds)&&incrementalCostSeconds>0))return reject("invalid-estimated-cost")
    if(incrementalCostSeconds===undefined&&(!Number.isFinite(baselineWallMs)||baselineWallMs<=0))return reject("missing-baseline-timing")
    const costSeconds=incrementalCostSeconds!==undefined
      ? incrementalCostSeconds
      : Number.isFinite(baselineWallMs)&&baselineWallMs>0&&timed.length
      ? baselineWallMs*timed.reduce((sum,p)=>sum+weight(p)*p.refinedWallMs/p.baselineWallMs,0)/timingWeight/1000
      : undefined
    if(costSeconds!==undefined&&(!Number.isFinite(costSeconds)||costSeconds<=0))return reject("invalid-estimated-cost")
    const outcomes=[]
    for(const p of usable){
      if(!canContinue())return reject("valuation-budget-exhausted")
    const quality = recommendationQuality(target,basis)
    const updated = {...target, outputBytes:target.outputBytes*Math.exp(p.logRateRatio),
      ...(reference===undefined ? {} : {encodingDurationMs:target.encodingDurationMs*Math.exp(p.logEffortRatio)})}
    const primaryBase=primaryAdmission&&basis==='symmetric-filtered'?recommendationQuality(target,'primary-reference'):undefined
    if(primaryAdmission&&basis==='symmetric-filtered'&&!primaryBase)return reject('primary-admission-evidence-unavailable')
    const primaryQ=basis==='primary-reference'?{vmafMean:clamp(quality.mean+p.deltaMean),vmafP5:clamp(quality.p5+p.deltaP5)}:
      primaryBase?{vmafMean:clamp(primaryBase.mean+p.primaryDeltaMean),vmafP5:clamp(primaryBase.p5+p.primaryDeltaP5)}:undefined
    const structuralQ=basis==='symmetric-filtered'?{vmafMean:clamp(quality.mean+p.deltaMean),vmafP5:clamp(quality.p5+p.deltaP5)}:undefined
    if(target.stratifiedPanelEvidence!==undefined){
      // Scenario-only projected metrics; the original receipt is untouched.
      const panel=weightedPanel(target)
      updated.stratifiedPanelEvidence={...panel,
        videoBytesPerSecond:panel.videoBytesPerSecond*Math.exp(p.logRateRatio),
        encodeSecondsPerSampleSecond:reference===undefined?panel.encodeSecondsPerSampleSecond:
          panel.encodeSecondsPerSampleSecond*Math.exp(p.logEffortRatio),
        ...(primaryQ??{}),
        ...(panel.structural&&structuralQ?{structural:{...panel.structural,...structuralQ}}:{})}
    }else {
      if(primaryQ)Object.assign(updated,primaryQ)
      if(target.pooledStructuralVmaf&&structuralQ)updated.pooledStructuralVmaf={...target.pooledStructuralVmaf,...structuralQ}
    }
      outcomes.push({row:updated,weight:weight(p)/qualityWeight})
    }
    models.push({key,costSeconds,outcomes})
  }
  if(coldQuality){
    // Same empty quality frontier as a new probe. Estimate the expected
    // feasible joint-quality area from paired fidelity outcomes. These are
    // model scenarios, not measurements or full-file approval.
    const model=models[0]
    const gains=model.outcomes.map(({row,weight})=>{
      const points=measuredRecommendationPoints([row],projection)
      return points&&prepareJointQualityDiscovery(points).baseline*weight
    })
    if(gains.some(g=>!Number.isFinite(g)))return reject("scenario-metrics-unavailable")
    const gain=gains.reduce((sum,g)=>sum+g,0)
    return {keys:[model.key],gain,costSeconds:model.costSeconds,gainPerSecond:gain/model.costSeconds,
      scenarios:gains.length,axes:['mean','p5'],evidence:'empty-frontier-paired-quality-discovery',
      statisticalCoverage:false,optimalityCertified:false}
  }
  if(qualityProjection){
    // Same feasible joint mean/P5 area as the new-coordinate objective.
    // Replace the incumbent measurement in each outcome; do not count both,
    // and keep losses signed before averaging the paired reveal scenarios.
    const model=models[0]
    let signedGain=0,gain=0
    const qualityGain=typeof options.recommendationTier==='function'?[0,0,0]:undefined, baselineAnchor=qualityGain&&qualityAnchorValue(base)
    for(const {row,weight} of model.outcomes){
      if(!canContinue())return reject("valuation-budget-exhausted")
      const actual=measuredRecommendationPoints([row],projection)
      if(!actual)return reject("scenario-metrics-unavailable")
      const peers=base.filter(point=>point.key!==model.key)
      const displacement=prepareJointQualityDiscovery([...peers,...actual]).baseline-qualityFrontier.baseline
      signedGain+=weight*displacement
      gain+=weight*Math.max(0,displacement)
      if(qualityGain){
        const afterAnchor=qualityAnchorValue([...peers,...actual])
        for(let i=0;i<3;i++)qualityGain[i]+=weight*(afterAnchor[i]-baselineAnchor[i])
      }
    }
    // Observed point displacement does not tell us which decisions become
    // admissible after qualification. Without that conditional decision
    // model, neither a nonpositive nor a positive shift prices this action.
    const costSeconds=options.batchCostSeconds??model.costSeconds
    if(!Number.isFinite(costSeconds)||costSeconds<=0)return reject('invalid-estimated-cost')
    if(options.actionKind==='qualify')return reject('qualification-recourse-unmodeled',{
      signedPointFrontierGain:signedGain,costSeconds,scenarios:model.outcomes.length})
    return {keys:[model.key],gain,signedGain,...(qualityGain?{qualityGain,qualityGainPerSecond:qualityGain.map(value=>value/costSeconds)}:{}),costSeconds,gainPerSecond:gain/costSeconds,
      payoffKind:'expected-positive-part-hypervolume-improvement',
      scenarios:model.outcomes.length,axes:['mean','p5'],evidence:'paired-quality-frontier-acquisition',
      statisticalCoverage:false,optimalityCertified:false}
  }
  const probeOutcomes=probe?gaussianRecommendationOutcomes(probe,{effortReference:reference,
    savingsScale:options.maximumVideoRate*options.durationSeconds/options.sourceBytes}):[{rows:[],weight:1}]
  if(!probeOutcomes||probe&&(measurements.some(row=>options.candidateKey(row)===probe.key)||
    !Number.isFinite(probe.costSeconds)||probe.costSeconds<=0||
    Math.abs((options.maximumVideoRate+options.retainedBytesPerSecond)*options.durationSeconds/options.sourceBytes-1)>1e-12))return reject("incompatible-probe-projection")
  if(probe)keys.add(probe.key)
  const scenarios=[],decisions=new Map([[JSON.stringify([...selection.keys].sort()),selection.keys],['[]',[]]])
  const replacements=new Map()
  function visit(index,weight=1){
    if(!canContinue())return reject("valuation-budget-exhausted")
    if(index<models.length){
      const model=models[index]
      for(const outcome of model.outcomes){replacements.set(model.key,outcome.row);if(!visit(index+1,weight*outcome.weight))return false}
      replacements.delete(model.key);return true
    }
    const rows=measuredRecommendationPoints(measurements.map(row=>replacements.get(options.candidateKey(row))??row),projection)
    if(!rows)return reject("scenario-metrics-unavailable")
    // Newly measured coordinates are unavailable to the pre-dispatch
    // decision, but may enter the post-dispatch anchored set.
    const existing=selectAnchoredRecommendationSet(rows,{effortReference:reference})
    if(existing.keys.length&&JSON.stringify(existing.utilityAxes)!==JSON.stringify(selection.utilityAxes))return reject("scenario-axes-mismatch")
    if(!terminalReplacement)decisions.set(JSON.stringify([...existing.keys].sort()),existing.keys)
    for(const outcome of probeOutcomes){
      if(!canContinue())return reject("valuation-budget-exhausted")
      const realized=[...rows,...outcome.rows]
      const set=probe?selectAnchoredRecommendationSet(realized,{effortReference:reference}):existing
      if(set.keys.length&&JSON.stringify(set.utilityAxes)!==JSON.stringify(selection.utilityAxes))return reject("scenario-axes-mismatch")
      scenarios.push({rows:realized,set,weight:weight*outcome.weight})
    }
    return true
  }
  if(!visit(0))return undefined
  if(terminalReplacement){
    let mass=0,signedGain=0,gain=0
    const baseline=selection.bounds?.at(-1)?.lower??0
    for(const scenario of scenarios){
      if(!canContinue())return reject("valuation-budget-exhausted")
      const utility=scenario.set.bounds?.at(-1)?.lower??0
      mass+=scenario.weight
      signedGain+=scenario.weight*(utility-baseline)
      gain+=scenario.weight*Math.max(0,utility-baseline)
    }
    if(!(mass>0)||!Number.isFinite(mass))return reject('invalid-scenario-mass')
    const costSeconds=options.batchCostSeconds??models.reduce((sum,row)=>sum+row.costSeconds,0)
    if(!Number.isFinite(costSeconds)||costSeconds<=0)return reject('invalid-estimated-cost')
    if(options.actionKind==='qualify')return reject('qualification-recourse-unmodeled',{signedGain,costSeconds,scenarios:scenarios.length})
    return {keys:[...keys],gain:gain/mass,signedGain:signedGain/mass,costSeconds,gainPerSecond:gain/mass/costSeconds,
      payoffKind:'expected-positive-part-hypervolume-improvement',scenarios:scenarios.length,axes:selection.axes,utilityAxes:selection.utilityAxes,
      effortReference:reference,evidence:'paired-anchored-replacement-acquisition',statisticalCoverage:false,optimalityCertified:false}
  }
  const choices=[...decisions.values()],totals=Array(choices.length).fill(0)
  let informed=0,mass=0
  for(const {rows,set,weight} of scenarios){
    mass+=weight
    if(!canContinue())return reject("valuation-budget-exhausted")
    let best=0
    for(const [i,choice] of choices.entries()){
      if(!canContinue())return reject("valuation-budget-exhausted")
      // Same policy as singleton information value: abstain from
      // infeasible coordinates, retaining a feasible quality anchor.
      const selected=rows.filter(row=>choice.includes(row.key))
      if(!requiredRecommendationKeys(set.bounds[0]?.keys[0],set.spaceSaverKey,3).every(key=>selected.some(row=>row.key===key)))continue
      const values=selected.map(row=>[Math.sqrt(row.mean*row.p5),row.savings,...(reference===undefined?[]:[Math.max(0,1-row.effort/reference)])])
      const utility=values.reduce((sum,row,j)=>sum+marginal(row,uncoveredParetoBoxes(values.slice(0,j),reference===undefined?2:3)),0)
      totals[i]+=utility*weight;best=Math.max(best,utility)
    }
    // A fixed pre-dispatch decision cannot contain the new coordinate.
    // In the revealed state, the candidate may improve the anchored set.
    if(probe)best=Math.max(best,set.bounds.at(-1)?.lower??0)
    informed+=best*weight
  }
  const gain=Math.max(0,(informed-Math.max(...totals))/mass)
  const costSeconds=options.batchCostSeconds??models.reduce((sum,row)=>sum+row.costSeconds,probe?.costSeconds??0)
  if(!Number.isFinite(costSeconds)||costSeconds<=0)return reject("invalid-estimated-cost")
  return {keys:[...keys],gain,costSeconds,gainPerSecond:gain/costSeconds,scenarios:scenarios.length,axes:selection.axes,
    effortReference:reference,evidence:probe?'gaussian-empirical-product-information-value':'restricted-empirical-product-information-value',statisticalCoverage:false,optimalityCertified:false}
}

/** Shortlist by physical lane; evaluate joint value separately. */
export function nominateConcurrentRefinement(actions,{candidateKey,history,pipelinedPairs,scoreCapacity,remainingSeconds=Infinity,mixedKinds=false}){
  const ranked=actions.filter(a=>Number.isFinite(a.costSeconds)&&a.costSeconds>0&&Number.isFinite(a.gainPerSecond)&&a.gainPerSecond>=0)
    .sort((a,b)=>b.gainPerSecond-a.gainPerSecond)
  const lanes=new Map()
  for(const action of ranked){
    const lane=mixedKinds?JSON.stringify([action.kind,action.row.gpuId??null]):action.row.gpuId??null,list=lanes.get(lane)??[]
    if(list.length<2&&!list.some(row=>candidateKey(row.row)===candidateKey(action.row))){list.push(action);lanes.set(lane,list)}
  }
  const shortlist=[...lanes.values()].flat().sort((a,b)=>b.gainPerSecond-a.gainPerSecond)
  let best
  for(const [i,a] of shortlist.entries())for(const b of shortlist.slice(i+1)){
    if(candidateKey(a.row)===candidateKey(b.row)||mixedKinds&&a.kind===b.kind)continue
    const devices=[a.row.gpuId??null,b.row.gpuId??null].sort()
    if(devices.every(d=>d===null)||(!pipelinedPairs&&(devices.includes(null)||devices[0]===devices[1])))continue
    const key=JSON.stringify(devices),cost=estimateConcurrentBatchCost(a.costSeconds,b.costSeconds,(history.get(key)??[]).filter(r=>r.scoreCapacity===scoreCapacity))
    if(!cost||(!cost.samples&&(devices.includes(null)||a.costSeconds+b.costSeconds>remainingSeconds))||
      cost.costSeconds>=a.costSeconds+b.costSeconds||cost.costSeconds>=remainingSeconds)continue
    const priority=(a.gainPerSecond*a.costSeconds+b.gainPerSecond*b.costSeconds)/cost.costSeconds
    if(!best||priority>best.priority)best={actions:[a,b],key,priority,...cost,scoreCapacity,predictedMaxMs:1000*Math.max(a.costSeconds,b.costSeconds)}
  }
  return best
}

/** The same immutable panel for both refinement and qualification
 * fantasies. A target must be the actual baseline on that panel; never
 * apply an audit-prefix residual to a nested refinement observation (or
 * vice versa). Newer independent audit evidence takes precedence, then
 * nested fidelity, then the original tuning receipt. */
export function buildMixedMeasuredActionPanel(measured,fidelityRows,auditRows,candidateKey){
  const base=new Map(measured.map(row=>[candidateKey(row),row]))
  if(base.size!==measured.length)throw new Error('Duplicate mixed action coordinate')
  for(const rows of [fidelityRows,auditRows]){
    const seen=new Set()
    for(const row of rows){
      const key=candidateKey(row)
      if(!base.has(key)||seen.has(key))throw new Error('Invalid mixed action panel coordinate')
      seen.add(key);base.set(key,row)
    }
  }
  return [...base.values()]
}

/** Whole mixed-stage cost census by physical lane. Remove only pairs
 * sharing the same coordinate or disallowed by resource admission.
 * Unpriced alternatives remain unresolved; a shortlist never establishes
 * the absence of a more valuable action. */
export function summarizeMixedConcurrentDomain(first,second,history,maxCapacity,enabled,pipelinedPairs=false){
  const result={kind:'concurrent',complete:true,pending:0,priced:0}
  if(!enabled)return result
  if(!Array.isArray(first)||!Array.isArray(second)||![1,2].includes(maxCapacity))return {...result,complete:false}
  function group(rows){
    const lanes=new Map(),seen=new Set()
    for(const row of rows){
      if(typeof row.key!=='string'||seen.has(row.key)||!(typeof row.gpuId==='string'||row.gpuId===null))return undefined
      seen.add(row.key)
      if(row.gpuId===null&&!pipelinedPairs)continue
      const lane=lanes.get(row.gpuId)??{keys:new Set(),priced:0,minimum:Infinity}
      lane.keys.add(row.key)
      if(Number.isFinite(row.costSeconds)&&row.costSeconds>0){lane.priced++;lane.minimum=Math.min(lane.minimum,row.costSeconds)}
      lanes.set(row.gpuId,lane)
    }
    return lanes
  }
  const left=group(first),right=group(second)
  if(!left||!right)return {...result,complete:false}
  let minimumCostSeconds=Infinity
  const unresolved=[]
  for(const [a,x] of left)for(const [b,y] of right){
    if(a===null&&b===null||!pipelinedPairs&&a===b)continue
    const shared=[...x.keys].filter(key=>y.keys.has(key)).length
    const count=x.keys.size*y.keys.size-shared
    if(!count)continue
    if(!Number.isSafeInteger(result.pending+count*maxCapacity))return {...result,complete:false}
    const key=JSON.stringify([a,b].sort())
    for(let scoreCapacity=1;scoreCapacity<=maxCapacity;scoreCapacity++){
      result.pending+=count
      const cost=x.priced===x.keys.size&&y.priced===y.keys.size?
        estimateConcurrentBatchCost(x.minimum,y.minimum,(history.get(key)??[]).filter(r=>r.scoreCapacity===scoreCapacity)):undefined
      if(!cost?.samples){unresolved.push({devices:[a,b],scoreCapacity,reason:'missing-compatible-mixed-batch-price'});continue}
      result.priced+=count;minimumCostSeconds=Math.min(minimumCostSeconds,cost.costSeconds)
    }
  }
  return {...result,complete:result.pending===result.priced,
    ...(Number.isFinite(minimumCostSeconds)?{minimumCostSeconds}:{}),unresolved}
}

/** Probe pricing is already grouped by physical lane. Measured and
 * unattempted coordinate domains are disjoint. Cross-stage prices use
 * only timings of the matching action kind, not isolated proxy costs. */
export function summarizeProbeMeasuredConcurrentDomain(probes,measured,history,maxCapacity,enabled,pairPayoffAvailable,pipelinedPairs=false){
  const result={kind:'concurrent',complete:true,pending:0,priced:0}
  if(!enabled||!measured.length)return result
  if(!Array.isArray(probes)||![1,2].includes(maxCapacity))return {...result,complete:false}
  const lanes=new Map(),seen=new Set()
  for(const row of measured){
    if(seen.has(row.key))return {...result,complete:false}
    seen.add(row.key)
    const d=lanes.get(row.gpuId)??{pending:0,priced:0,minimum:Infinity}
    d.pending++
    if(Number.isFinite(row.costSeconds)&&row.costSeconds>0){d.priced++;d.minimum=Math.min(d.minimum,row.costSeconds)}
    lanes.set(row.gpuId,d)
  }
  let minimum=Infinity
  const unresolved=[]
  for(const a of probes)for(const [b,d] of lanes){
    if(a.gpuId===null&&b===null||!pipelinedPairs&&(a.gpuId===null||b===null||a.gpuId===b))continue
    const count=a.pending*d.pending
    if(!Number.isSafeInteger(count)||count<0||!Number.isSafeInteger(result.pending+count*maxCapacity))return {...result,complete:false}
    if(!count)continue
    for(let scoreCapacity=1;scoreCapacity<=maxCapacity;scoreCapacity++){
      result.pending+=count
      if(pairPayoffAvailable!==true){
        unresolved.push({devices:[a.gpuId,b],scoreCapacity,reason:'missing-compatible-joint-posterior'})
        continue
      }
      const key=JSON.stringify([a.gpuId,b].sort())
      const cost=a.priced===a.pending&&d.priced===d.pending?estimateConcurrentBatchCost(a.minimumCostSeconds,d.minimum,
        (history.get(key)??[]).filter(r=>r.scoreCapacity===scoreCapacity)):undefined
      if(!cost?.samples){unresolved.push({devices:[a.gpuId,b],scoreCapacity,reason:'missing-probe-measured-batch-price'});continue}
      result.priced+=count;minimum=Math.min(minimum,cost.costSeconds)
    }
  }
  return {...result,complete:result.pending===result.priced,
    ...(Number.isFinite(minimum)?{minimumCostSeconds:minimum}:{}),unresolved}
}

export function combineConcurrentActionDomains(domains){
  const pending=domains.reduce((sum,row)=>sum+(row?.pending??0),0),priced=domains.reduce((sum,row)=>sum+(row?.priced??0),0)
  const minimumCostSeconds=Math.min(...domains.filter(row=>row?.pending>0&&row?.minimumCostSeconds>0).map(row=>row.minimumCostSeconds))
  return {kind:'concurrent',pending,priced,complete:domains.every(row=>row?.complete===true)&&pending===priced,
    ...(Number.isFinite(minimumCostSeconds)?{minimumCostSeconds}:{}),components:domains}
}

function gaussianRecommendationOutcomes(action,{effortReference,savingsScale,quadratureOrder=2}){
  const dims=effortReference===undefined?3:4
  if(![2,3].includes(quadratureOrder)||!Number.isFinite(savingsScale)||savingsScale<=0||savingsScale>1||
    !action?.channels||action.channels.length!==dims||!action.channels.every(g=>Number.isFinite(g.mean)&&Number.isFinite(g.sd)&&g.sd>=0))return undefined
  const clip=x=>Math.max(0,Math.min(1,x))
  const nodes=quadratureOrder===2?[[-1,.5],[1,.5]]:[[-Math.sqrt(3),1/6],[0,2/3],[Math.sqrt(3),1/6]]
  const unique=new Map()
  const visit=(values,weight)=>{
    if(values.length<dims){const g=action.channels[values.length];for(const [node,w] of g.sd===0?[[0,1]]:nodes)visit([...values,g.mean+g.sd*node],weight*w);return}
    const savings=savingsScale*(1-Math.exp(values[2])), effort=dims===4?Math.expm1(values[3]):undefined
    const rows=savings>0&&(dims!==4||effort<=effortReference)?[{key:action.key,mean:clip(values[0]),p5:clip(values[1]),savings,...(dims===4?{effort:Math.max(Number.MIN_VALUE,effort)}:{})}]:[]
    const key=JSON.stringify(rows), previous=unique.get(key)
    if(previous)previous.weight+=weight; else unique.set(key,{rows,weight})
  }
  visit([],1); return [...unique.values()]
}


/** Learn elapsed batch cost from compatible completed batches. The cold
 * overlap estimate is explicitly hypothetical and cannot certify speedup. */
export function estimateConcurrentBatchCost(firstSeconds,secondSeconds,history) {
  if(![firstSeconds,secondSeconds].every(v=>Number.isFinite(v)&&v>0))return undefined
  const ratios=history.flatMap(row=>Number.isFinite(row.elapsedMs)&&row.elapsedMs>0&&
    Number.isFinite(row.predictedMaxMs)&&row.predictedMaxMs>0?[row.elapsedMs/row.predictedMaxMs]:[]).sort((a,b)=>a-b)
  const factor=ratios.length?ratios[Math.floor((ratios.length-1)/2)]/2+ratios[Math.floor(ratios.length/2)]/2:1
  return {costSeconds:Math.max(firstSeconds,secondSeconds)*factor,samples:ratios.length,
    evidence:ratios.length?'observed-batch-cost-ratio':'hypothetical-full-overlap'}
}


/** Compare capacity policies using completed batch receipts, separately
 * within one device-pair and measurement scope. A cold trial uses the
 * incumbent estimate, not an assumed acceleration. */
export function chooseConcurrentScoreCapacity(firstSeconds,secondSeconds,history,maxCapacity=2) {
  if(![1,2].includes(maxCapacity))throw new RangeError('Invalid score capacity limit')
  const estimates=Array.from({length:maxCapacity},(_,i)=>{
    const scoreCapacity=i+1
    const cost=estimateConcurrentBatchCost(firstSeconds,secondSeconds,history.filter(r=>r.scoreCapacity===scoreCapacity))
    return cost&&{...cost,scoreCapacity}
  })
  if(estimates.some(row=>!row))return undefined
  const observed=estimates.filter(row=>row.samples>0)
  if(!observed.length)return {...estimates[0],trial:true}
  const incumbent=observed.reduce((a,b)=>a.costSeconds<=b.costSeconds?a:b)
  const cold=estimates.find(row=>row.samples===0)
  if(cold)return {...cold,costSeconds:incumbent.costSeconds,evidence:'incumbent-priced-capacity-trial',trial:true}
  return {...incumbent,trial:false}
}

/** Cover all admissible distinct-device pairs and score capacities by
 * grouping coordinates by device, rather than enumerating O(n^2) pairs.
 * The common remaining-utility ceiling covers every pair's gain. Cost
 * prices use only observed compatible batch ratios; cold pairs/capacities
 * remain unresolved. This is estimated coverage, never a runtime bound. */
export function summarizeConcurrentActionDomain(devices, history, maxCapacity, enabled, pairPayoffAvailable, pipelinedPairs=false) {
  const result={kind:'concurrent',complete:true,pending:0,priced:0}
  if(!enabled)return result
  if(!Array.isArray(devices)||![1,2].includes(maxCapacity))return {...result,complete:false}
  const seen=new Set()
  for(const d of devices){
    if((typeof d.gpuId!=='string'&&!(pipelinedPairs&&d.gpuId===null))||seen.has(d.gpuId)||!Number.isSafeInteger(d.pending)||d.pending<0||
      !Number.isSafeInteger(d.priced)||d.priced<0||d.priced>d.pending)return {...result,complete:false}
    seen.add(d.gpuId)
  }
  let minimumCostSeconds=Infinity
  const unresolved=[]
  for(let i=0;i<devices.length;i++)for(let j=pipelinedPairs?i:i+1;j<devices.length;j++){
    const a=devices[i],b=devices[j]
    if(a.gpuId===null&&b.gpuId===null)continue
    const count=i===j?a.pending*(a.pending-1)/2:a.pending*b.pending
    if(!count)continue
    if(!Number.isSafeInteger(result.pending+count*maxCapacity))return {...result,complete:false}
    const key=JSON.stringify([a.gpuId,b.gpuId].sort())
    for(let capacity=1;capacity<=maxCapacity;capacity++){
      result.pending+=count
      if(pairPayoffAvailable!==true){
        unresolved.push({devices:[a.gpuId,b.gpuId],scoreCapacity:capacity,reason:'missing-compatible-joint-posterior'})
        continue
      }
      const cost=a.priced===a.pending&&b.priced===b.pending?
        estimateConcurrentBatchCost(a.minimumCostSeconds,b.minimumCostSeconds,
          (history.get(key)??[]).filter(row=>row.scoreCapacity===capacity)):undefined
      if(!cost?.samples){
        unresolved.push({devices:[a.gpuId,b.gpuId],scoreCapacity:capacity,reason:'missing-compatible-batch-price'})
        continue
      }
      result.priced+=count
      minimumCostSeconds=Math.min(minimumCostSeconds,cost.costSeconds)
    }
  }
  return {...result,complete:result.pending===result.priced,
    ...(Number.isFinite(minimumCostSeconds)?{minimumCostSeconds}:{}),unresolved}
}

/** Empirical paired discrepancies in the predictor's units. Distinct
 * measurement scopes remain separate; these maxima are observations, not
 * independently calibrated uncertainty bounds. */
export function accumulatePairedDiscrepancy(previous,pair) {
  if(!pair||!['paired-panel-aggregate','paired-audit-block'].includes(pair.evidence)||
    ![pair.deltaMean,pair.deltaP5,pair.logRateRatio].every(Number.isFinite))return previous
  const max=(old,value)=>Math.max(old??0,Math.abs(value))
  return {samples:(previous?.samples??0)+1,
    mean:max(previous?.mean,pair.deltaMean/100),p5:max(previous?.p5,pair.deltaP5/100),
    logRate:max(previous?.logRate,pair.logRateRatio),
    logEncodeEffort:Number.isFinite(pair.logEffortRatio)?max(previous?.logEncodeEffort,pair.logEffortRatio):previous?.logEncodeEffort}
}

/** Observed discrepancies from verified staged outputs only. Additional
 * quality windows are sample evidence, not all-frame truth; size is actual
 * container bytes. Retained-rate subtraction is a model projection.
 * Selected successful outputs do not form an exchangeable calibration set. */
/** Build auditable signed-error trials, not approvals or calibration labels.
 * The caller freezes source assignments before collection and supplies the
 * exact target panel geometry. Legacy extra-window summaries and byte-only
 * rejections do not estimate the matched denoised residual. */
export function matchedOutputContextPairs(verified,rejected,{trainingSources,excludedSources,lane,metricBasis,windows,sameMetricContract}){
  const allowed=new Set(trainingSources),excluded=new Set(excludedSources),seen=new Set(),pairs=[]
  const geometry=panel=>Array.isArray(panel)&&panel.length>0&&panel.every(w=>
    Number.isFinite(w.startSeconds)&&w.startSeconds>=0&&Number.isFinite(w.durationSeconds)&&w.durationSeconds>0&&
    Number.isSafeInteger(w.frames)&&w.frames>0)?JSON.stringify(panel.map(w=>[w.startSeconds,w.durationSeconds,w.frames])):undefined
  const expected=geometry(windows)
  if(!expected||!lane||!metricBasis)return pairs
  const scoresValid=values=>values.every(v=>Number.isFinite(v)&&v>=0&&v<=100)
  const add=(row,quality,auditScope,stageTimesMs,outcome)=>{
    if(!allowed.has(row.sourceKey)||excluded.has(row.sourceKey)||!row.identity||seen.has(row.identity)||
      !row.commandFingerprint||!row.auditResponseFingerprint||!auditScope||row.lane!==lane||
      !quality?.pooledDenoised||!sameMetricContract(quality.metricBasis,metricBasis)||geometry(quality.windows)!==expected||
      !Number.isFinite(stageTimesMs?.encoding)||stageTimesMs.encoding<=0)return
    const {frames,approvedMean,approvedP5,outputMean,outputP5}=quality.pooledDenoised
    if(frames!==windows.reduce((sum,w)=>sum+w.frames,0)||!scoresValid([approvedMean,approvedP5,outputMean,outputP5]))return
    seen.add(row.identity)
    pairs.push({identity:row.identity,sourceKey:row.sourceKey,commandFingerprint:row.commandFingerprint,
      auditResponseFingerprint:row.auditResponseFingerprint,auditScope,lane,outcome,frames,
      approvedMean,approvedP5,outputMean,outputP5,deltaMean:outputMean-approvedMean,deltaP5:outputP5-approvedP5,
      encodeWallMs:stageTimesMs.encoding,actualOutputBytes:row.actualOutputBytes})
  }
  for(const row of verified)if(row.matchedAudit)
    add(row,row.matchedAudit.quality,row.matchedAudit.scope,row.matchedAudit.stageTimesMs,'verified')
  for(const row of rejected)if(row.outcome==='rejected'&&row.completeness==='matched-quality-only')
    add(row,row.quality,row.auditScope,row.stageTimesMs,'rejected')
  return pairs
}

/** Signed, joint full-output quality residuals from ordinary matched audits.
 * Timing, metric, mux and hardware compatibility are scoped by the caller's
 * canonical output-feedback key. Audit duration geometry is checked here;
 * scene location may differ across titles (empirical transfer, not coverage).
 * Repeated attempts are not extra independent sources. Conflicting repeats
 * are excluded. Do not admit center-only research or unmatched quality. */
export function modelMatchedOutputErrors(verified,rejected,{excludedSource,metricBasis,windows,sameMetricContract}){
  const models=new Map(),coordinates=new Map(),conflicts=new Set()
  const shape=panel=>Array.isArray(panel)&&panel.length&&panel.every(w=>Number.isFinite(w.durationSeconds)&&w.durationSeconds>0)
    ?JSON.stringify(panel.map(w=>w.durationSeconds).sort((a,b)=>a-b)):undefined
  const expected=shape(windows)
  if(!expected||!metricBasis)return models
  const add=(row,quality,auditScope,stageTimes,outcome)=>{
    if(!row?.sourceKey||row.sourceKey===excludedSource||!row.candidateKey||!row.lane||
      !row.commandFingerprint||!row.auditResponseFingerprint||!auditScope||shape(quality?.windows)!==expected)return
    const pair=matchedOutputContextPairs(outcome==='verified'?[row]:[],outcome==='rejected'?[row]:[],{
      trainingSources:[row.sourceKey],excludedSources:[excludedSource],lane:row.lane,metricBasis,
      windows:quality.windows,sameMetricContract})[0]
    if(!pair)return
    const key=JSON.stringify([row.sourceKey,row.candidateKey,row.commandFingerprint,row.auditResponseFingerprint,auditScope])
    const residual={sourceKey:row.sourceKey,candidateKey:row.candidateKey,
      mean:pair.deltaMean/100,p5:pair.deltaP5/100,encodeWallMs:pair.encodeWallMs}
    const old=coordinates.get(key)
    if(old){
      if(old.mean!==residual.mean||old.p5!==residual.p5)conflicts.add(key)
      // Same scored evidence is one coordinate; do not let repeated attempts
      // or an arbitrary success/rejection ordering change its weight.
      else old.encodeWallMs=Math.min(old.encodeWallMs,residual.encodeWallMs)
    }else coordinates.set(key,residual)
  }
  for(const row of verified)if(row.matchedAudit)
    add(row,row.matchedAudit.quality,row.matchedAudit.scope,row.matchedAudit.stageTimesMs,'verified')
  for(const row of rejected)if(row.outcome==='rejected'&&row.completeness==='matched-quality-only')
    add(row,row.quality,row.auditScope,row.stageTimesMs,'rejected')
  const groups=new Map()
  for(const [key,row] of coordinates)if(!conflicts.has(key)){
    if(!groups.has(row.candidateKey))groups.set(row.candidateKey,new Map())
    const bySource=groups.get(row.candidateKey)
    if(!bySource.has(row.sourceKey))bySource.set(row.sourceKey,[])
    bySource.get(row.sourceKey).push(row)
  }
  for(const [key,bySource] of groups){
    // One source cannot identify cross-source covariance. This is a
    // minimum identifiability condition, not a validated sample-size claim.
    if(bySource.size<2)continue
    const scenarios=[...bySource.values()].flatMap(rows=>rows.map(row=>({
      mean:row.mean,p5:row.p5,weight:1/bySource.size/rows.length})))
    const mean=[0,1].map(i=>scenarios.reduce((sum,r)=>sum+r.weight*(i?r.p5:r.mean),0))
    const covariance=[0,1].map(i=>[0,1].map(j=>scenarios.reduce((sum,r)=>
      sum+r.weight*((i?r.p5:r.mean)-mean[i])*((j?r.p5:r.mean)-mean[j]),0)))
    models.set(key,{scenarios,mean,covariance,sources:bySource.size,
      evidence:'matched-audit-empirical-transfer',statisticalCoverage:false})
  }
  return models
}

/** Integrate paired mean/P5 shifts together, not independent marginal
 * draws. The underlying probe posterior is unchanged; the resulting
 * price is an empirical full-output transfer heuristic. */
export function expectedGainWithMatchedOutputErrors(model,channels,evaluate){
  if(!model?.scenarios?.length)return evaluate(channels)
  let gain=0
  for(const {mean,p5,weight} of model.scenarios){
    const shifted=[{...channels[0],mean:channels[0].mean+mean},{...channels[1],mean:channels[1].mean+p5},...channels.slice(2)]
    const value=evaluate(shifted)
    if(!Number.isFinite(value))return undefined
    gain+=weight*value
  }
  return gain
}

/** Model the outcome and incremental cost of an authorized full encode
 * using actual matched audit feedback, not center-only research. A rejected
 * attempt supplies a rejection and its measured cost, never fake quality or
 * a fabricated completed size. These are terminal-attempt scenarios, not
 * whole-file all-frame quality or a coverage certificate. */
export function stagedOutputScenarios(verified,rejected,{sourceKey,candidateKey,lane,metricBasis,windows,sameMetricContract,durationSeconds,sourceBytes,projectedBytes,quality}){
  const positive=x=>Number.isFinite(x)&&x>0
  const shape=ws=>Array.isArray(ws)&&ws.length&&ws.every(w=>positive(w.durationSeconds))
    ?JSON.stringify(ws.map(w=>w.durationSeconds).sort((a,b)=>a-b)):undefined
  const expected=shape(windows)
  if(!expected||!metricBasis||!candidateKey||!lane||![durationSeconds,sourceBytes,projectedBytes].every(positive)||
    ![quality?.mean,quality?.p5].every(x=>Number.isFinite(x)&&x>=0&&x<=100))return undefined
  const coordinates=new Map(),conflicts=new Set()
  const add=(row,outcome)=>{
    if(!row?.sourceKey||row.sourceKey===sourceKey||row.candidateKey!==candidateKey||row.lane!==lane||
      !row.commandFingerprint||!row.auditResponseFingerprint||!positive(row.durationSeconds))return
    const matched=outcome==='verified'?row.matchedAudit?.quality:row.quality
    const auditScope=outcome==='verified'?row.matchedAudit?.scope:row.auditScope
    const times=outcome==='verified'?row.matchedAudit?.stageTimesMs:row.stageTimesMs
    if(!auditScope||!positive(times?.encoding)||
      !Object.values(times).every(x=>Number.isFinite(x)&&x>=0))return
    // Cost transfer: observed encode seconds/media second, plus measured
    // verification service for the compatible audit. A censored encode
    // supplies attempt cost only, not a completed-throughput estimate.
    const encodingSeconds=times.encoding/1000/row.durationSeconds*durationSeconds
    const verificationSeconds=Object.entries(times).reduce((sum,[name,ms])=>sum+(name==='encoding'?0:ms/1000),0)
    const costSeconds=encodingSeconds+verificationSeconds
    if(!positive(costSeconds))return
    let point=null
    if(outcome==='verified'){
      if(shape(matched?.windows)!==expected||!positive(times['quality-verification']))return
      const pair=matchedOutputContextPairs([row],[],{trainingSources:[row.sourceKey],excludedSources:[sourceKey],lane,
        metricBasis,windows:matched.windows,sameMetricContract})[0]
      const predicted=projectedContainerBytes(row.auditVideoRate,row.retainedRate,row.durationSeconds)
      if(!pair||!positive(predicted)||!positive(row.actualOutputBytes)||row.actualOutputBytes>=row.sourceBytes)return
      const bytes=projectedBytes*row.actualOutputBytes/predicted
      const mean=quality.mean+pair.deltaMean,p5=quality.p5+pair.deltaP5
      if(!positive(bytes)||![mean,p5].every(x=>Number.isFinite(x)&&x>=0&&x<=100))return
      // Preserve the measured discrepancy in the economic model. Release
      // quality eligibility is evaluated by finalist validation and output
      // verification, not by this acquisition-price projection.
      if(bytes<sourceBytes)
        point={key:candidateKey,mean:mean/100,p5:p5/100,savings:1-bytes/sourceBytes,effort:encodingSeconds/durationSeconds}
    }else{
      if(row.outcome!=='rejected')return
      if(row.stage==='size'){
        // A size-capped attempt is retained as a failed attempt, without
        // interpreting its lower bound as completed bytes or its duration
        // as completed encode throughput.
        if(!['completed-container-bytes','censored-container-bytes'].includes(row.completeness)||
          !positive(row.sourceBytes)||
          !(row.completeness==='censored-container-bytes'?row.lowerBoundBytes>=row.sourceBytes:row.actualOutputBytes>=row.sourceBytes))return
      }else{
        if(shape(matched?.windows)!==expected||!sameMetricContract(matched.metricBasis,metricBasis)||
          row.completeness!=='matched-quality-only'||!positive(times['quality-verification']))return
      }
    }
    const key=JSON.stringify([row.sourceKey,row.commandFingerprint,row.auditResponseFingerprint,auditScope])
    const scenario={sourceKey:row.sourceKey,point,costSeconds,encodingSeconds,verificationSeconds,
      censored:row.completeness==='censored-container-bytes'}
    const old=coordinates.get(key)
    if(old){
      if(JSON.stringify(old.point)!==JSON.stringify(point)||old.censored!==scenario.censored)conflicts.add(key)
      // Repeated attempts do not add independent mass. Use the first
      // observed cost; deterministic read ordering is not a speed claim.
    }else coordinates.set(key,scenario)
  }
  for(const row of verified)add(row,'verified')
  for(const row of rejected)add(row,'rejected')
  const groups=new Map()
  for(const [key,row] of coordinates)if(!conflicts.has(key)){
    const list=groups.get(row.sourceKey)??[];list.push(row);groups.set(row.sourceKey,list)
  }
  if(groups.size<2)return undefined
  const scenarios=[...groups.values()].flatMap(rows=>rows.map(({sourceKey:unused,...row})=>({...row,weight:1/groups.size/rows.length})))
  return {sources:groups.size,scenarios,conflictingCoordinates:conflicts.size,statisticalCoverage:false}
}

/** Exact common-anchor association, not a causal decision trajectory.
 * A refinement and a selected output may share an anchor without the
 * refinement having caused that selection. Never admit such a link as
 * a conditional terminal scenario or independent calibration evidence. */
export function linkedFidelityOutputEvidence(transitions,verified,rejected,{sourceKey}){
  const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
  const binding=(row,scope,response,command)=>JSON.stringify([row.sourceKey,row.candidateKey,scope,response,command])
  const outputs=new Map()
  const add=(row,outcome)=>{
    const a=row?.tuningAnchor
    if(!row?.sourceKey||row.sourceKey===sourceKey||!row.candidateKey||
      ![row.identity,row.auditResponseFingerprint,row.commandFingerprint,a?.scope,a?.responseFingerprint,a?.selectionApprovalIdentity].every(digest))return
    const key=binding(row,a.scope,a.responseFingerprint,row.commandFingerprint)
    const rows=outputs.get(key)??new Map()
    rows.set(JSON.stringify([outcome,row.identity]),{identity:row.identity,outcome})
    outputs.set(key,rows)
  }
  for(const row of verified)add(row,'verified')
  for(const row of rejected)if(row.outcome==='rejected')add(row,'rejected')
  const links=new Map()
  for(const row of transitions){
    const l=row?.lineage
    if(!row?.sourceKey||row.sourceKey===sourceKey||!row.candidateKey||!row.geometry||!row.pair||
      ![row.identity,l?.anchorScope,l?.anchorResponseFingerprint,l?.baselineResponseFingerprint,l?.refinedResponseFingerprint,l?.commandFingerprint].every(digest))continue
    const matches=outputs.get(binding(row,l.anchorScope,l.anchorResponseFingerprint,l.commandFingerprint))
    if(!matches?.size)continue
    const identity=row.pairIdentity??row.continuation?.pairIdentity??row.identity
    if(!digest(identity))continue
    links.set(identity,{sourceKey:row.sourceKey,transitionIdentity:identity,geometry:row.geometry,
      outputs:[...matches.values()]})
  }
  const rows=[...links.values()]
  return {sources:new Set(rows.map(row=>row.sourceKey)).size,transitions:rows.length,
    verifiedOutputs:new Set(rows.flatMap(row=>row.outputs.filter(o=>o.outcome==='verified').map(o=>o.identity))).size,
    rejectedOutputs:new Set(rows.flatMap(row=>row.outputs.filter(o=>o.outcome==='rejected').map(o=>o.identity))).size,
    evidence:'exact-common-tuning-anchor',causalTrajectory:false,changesSearch:false,statisticalCoverage:false}
}

/** Expected terminal attempt utility relative to keeping the original,
 * on the same normalized axes as the recommendation objective. This is
 * not pre-dispatch sample information gain; don't compare the rates as
 * though they had the same continuation baseline. */
export function priceStagedOutputAction(model,effortReference){
  if(!model?.scenarios?.length)return undefined
  if(effortReference!==undefined&&!(Number.isFinite(effortReference)&&effortReference>0))return undefined
  const average=fn=>model.scenarios.reduce((sum,row)=>sum+row.weight*fn(row),0)
  const costSeconds=average(r=>r.costSeconds)
  if(!(Number.isFinite(costSeconds)&&costSeconds>0))return undefined
  const utility=average(({point:p})=>p?Math.sqrt(p.mean*p.p5)*p.savings*
    (effortReference===undefined?1:Math.max(0,1-p.effort/effortReference)):0)
  return {sources:model.sources,scenarios:model.scenarios.length,conflictingCoordinates:model.conflictingCoordinates,
    estimatedAttemptCostSeconds:costSeconds,estimatedEncodingSeconds:average(r=>r.encodingSeconds),
    estimatedVerificationSeconds:average(r=>r.verificationSeconds),
    estimatedAdmissibleFraction:average(r=>Number(r.point!==null)),censoredAttemptFraction:average(r=>Number(r.censored)),
    expectedTerminalUtility:utility,terminalUtilityPerSecond:utility/costSeconds,
    axes:recommendationUtilityAxes(effortReference),utilityAxes:recommendationUtilityAxes(effortReference),
    evidence:'empirical-staged-output-attempt',statisticalCoverage:false,changesSearch:false,publicationQualified:false}
}

/** Single-output opportunity-rate proxy from actual, fully priced reveals.
 * Per-title median first, then equal title weight. This is not a stopping bound. */
export function estimateOutputOpportunityRate(history,{sourceKey,axes,effortReference}){
  const groups=new Map()
  for(const row of history){
    const v=row?.valuation
    if(!row?.sourceKey||row.sourceKey===sourceKey||!v||JSON.stringify(v.axes)!==JSON.stringify(axes)||
      v.effortReference!==effortReference||![v.before,v.after].every(x=>Number.isFinite(x)&&x>=0&&x<=1)||
      !Number.isFinite(row.costSeconds)||row.costSeconds<=0)continue
    const rows=groups.get(row.sourceKey)??new Map()
    rows.set(row.identity,(v.after-v.before)/row.costSeconds)
    groups.set(row.sourceKey,rows)
  }
  if(groups.size<2)return undefined
  return {rate:Math.max(0,median([...groups.values()].map(rows=>median(rows.values())))),
    sources:groups.size,samples:[...groups.values()].reduce((n,rows)=>n+rows.size,0),
    evidence:'observed-single-output-audit-reveal',statisticalCoverage:false}
}

/** Expected utility of the best currently priced terminal action before
 * charging the learned opportunity cost. Unpriced candidates invalidate
 * the observation; an explicitly empty eligible set means keep-original. */
export function outputRevealUtility(terminal,axes){
  if(!Array.isArray(terminal)||terminal.some(p=>p.status!=='priced'||
    JSON.stringify(p.axes)!==JSON.stringify(axes)||!Number.isFinite(p.expectedTerminalUtility)||
    p.expectedTerminalUtility<0||p.expectedTerminalUtility>1))return undefined
  return Math.max(0,...terminal.map(p=>p.expectedTerminalUtility))
}

const auditRevealGeometry=value=>{
  try{
    const v=JSON.parse(value)
    return Array.isArray(v)&&Array.isArray(v[0])&&Array.isArray(v[1])&&
      Number.isSafeInteger(v[3])&&v[3]>=0&&v[3]<v[1].length?v:undefined
  }catch{return undefined}
}
const sameRevealPoint=(a,b)=>Boolean(a?.responseFingerprint&&a.responseFingerprint===b?.responseFingerprint&&
  a.mean===b.mean&&a.p5===b.p5&&a.videoRate===b.videoRate)

// A serial reveal is a one-member dispatch. Both timing regimes use the
// same suffix traversal, but their histories remain separately scoped.
const serialAuditDispatch=row=>({...row,members:[{...row,key:row.candidateKey}]})
function observedAuditSuffix(rows,row,remainingBlocks){
  const suffix=observedJointAuditSuffix(rows.map(serialAuditDispatch),serialAuditDispatch(row),remainingBlocks)
  return suffix&&{...row,costSeconds:suffix.costSeconds,outcome:suffix.members[0].outcome,after:suffix.members[0].after}
}

function linkedAuditRoot(audits,row,geometry,anchor,nomination){
  const roots=audits.filter(a=>{
    const g=auditRevealGeometry(a.geometry)
    return a.sourceKey===row.sourceKey&&a.runIdentity===row.runIdentity&&a.auditScope===row.auditScope&&
      a.commandFingerprint===row.commandFingerprint&&a.before?.responseFingerprint===anchor&&
      a.nominationResponseFingerprint===nomination&&g?.[3]===0&&
      JSON.stringify([g[0],g[1],...(g[4]??[])])===geometry
  })
  return roots.length===1?roots[0]:undefined
}

// One source-weighted terminal scenario builder for serial, cold and
// joint trajectories. The caller supplies only the matched observed path
// and its quality/rate transfer; a joint path pays its elapsed cost once.
const validContinuationPoint=p=>p&&[p.mean,p.p5].every(x=>Number.isFinite(x)&&x>=0&&x<=100)&&Number.isFinite(p.videoRate)&&p.videoRate>0
function priceObservedCompletion(paths,{key,evidence,remainingBlocks,terminal,sourceBytes,durationSeconds,retainedRate,terminalPrice}){
  const groups=new Map()
  for(const path of paths){
    if(!Number.isFinite(path.costSeconds)||path.costSeconds<=0)return undefined
    const rows=groups.get(path.sourceKey)??[];rows.push(path);groups.set(path.sourceKey,rows)
  }
  if(groups.size<2)return undefined
  let costSeconds=0
  const scenarios=[]
  for(const [supportSource,rows] of groups)for(const row of rows){
    const weight=1/groups.size/rows.length
    costSeconds+=weight*row.costSeconds
    const next=[...terminal]
    for(const point of row.points){
      if(!validContinuationPoint(point))return undefined
      const {mean,p5,videoRate,key:coordinate}=point
      const projectedBytes=projectedContainerBytes(videoRate,retainedRate,durationSeconds)
      if(!validProjectedBytes(projectedBytes))return undefined
      if(projectedSavingsPossible(projectedBytes,sourceBytes)){
        const price=terminalPrice({key:coordinate,quality:{mean,p5},projectedBytes,excludedSource:supportSource})
        if(!price||price.status!=='priced'||price.key!==coordinate)return undefined
        next.push(price)
      }
    }
    scenarios.push({weight,terminal:next,...(row.measurements?{measurements:row.measurements}:{})})
  }
  return {key,costSeconds,scenarios,sources:groups.size,remainingBlocks,evidence,statisticalCoverage:false}
}
const transferContinuationPoint=(key,prefix,before,after)=>({
  key,mean:prefix.mean+after.mean-before.mean,p5:prefix.p5+after.p5-before.p5,
  videoRate:prefix.videoRate*after.videoRate/before.videoRate})

/** Complete an ordered audit suffix as one serial action. Join only actual
 * contiguous historical reveals with the same source, command, scope and
 * pooled response. No independent-product assumption or oracle for an
 * intermediate decision: committing to the suffix is a restricted action.
 * Price terminal expectations on OTHER titles' output attempts. */
export function priceAuditCompletion(history,{sourceKey,candidateKey,lane,geometry,prefix,terminal,sourceBytes,
  durationSeconds,retainedRate,terminalPrice,remainingBlocks=1}){
  const validPoint=validContinuationPoint
  if(!validPoint(prefix)||!geometry||!Array.isArray(terminal)||terminal.some(p=>p.key===candidateKey)||
    ![sourceBytes,durationSeconds].every(x=>Number.isFinite(x)&&x>0)||!Number.isFinite(retainedRate)||retainedRate<0)return undefined
  if(!Number.isSafeInteger(remainingBlocks)||remainingBlocks<1)return undefined
  const eligible=row=>row?.sourceKey&&row.sourceKey!==sourceKey&&row.candidateKey===candidateKey&&row.lane===lane
  const compatible=history.filter(eligible)
  const unique=new Map(compatible.map(row=>[row.identity,row]))
  const paths=[]
  for(const row of unique.values()){
    if(row.geometry!==geometry)continue
    const suffix=observedAuditSuffix([...unique.values()],row,remainingBlocks)
    if(!suffix)return undefined
    paths.push({sourceKey:row.sourceKey,costSeconds:suffix.costSeconds,
      points:suffix.outcome==='completed'?[transferContinuationPoint(candidateKey,prefix,row.before,suffix.after)]:[]})
  }
  return priceObservedCompletion(paths,{key:JSON.stringify(['audit-completion',candidateKey,geometry]),
    evidence:remainingBlocks===1?'paired-final-audit-reveal':'linked-serial-audit-suffix',remainingBlocks,
    terminal,sourceBytes,durationSeconds,retainedRate,terminalPrice:({key,...scenario})=>terminalPrice(scenario)})
}

/** Restricted cold probe + complete audit action. A same-run tuning
 * response must have an observed audit suffix. An unaudited probe is
 * unresolved, not a zero utility outcome or a sample to discard.
 * Absolute historical quality and source-relative video rate are an
 * empirical cold-start prior, not a calibrated source prediction. */
export function priceProbeAuditCompletion(probes,audits,{sourceKey,candidateKey,lane,geometry,remainingBlocks,
  terminal,sourceBytes,durationSeconds,retainedRate,terminalPrice}){
  if(!Array.isArray(terminal)||terminal.some(p=>p.key===candidateKey)||
    !Number.isSafeInteger(remainingBlocks)||remainingBlocks<1||
    ![sourceBytes,durationSeconds].every(x=>Number.isFinite(x)&&x>0)||
    !Number.isFinite(retainedRate)||retainedRate<0||!(sourceBytes/durationSeconds>retainedRate))return undefined
  const paths=[],unique=new Map(probes.filter(row=>row.sourceKey!==sourceKey&&row.candidateKey===candidateKey&&
    row.lane===lane&&row.geometry===geometry).map(row=>[row.identity,row]))
  const auditRows=[...new Map(audits.filter(row=>row.sourceKey!==sourceKey&&row.candidateKey===candidateKey&&row.lane===lane)
    .map(row=>[row.identity,row])).values()]
  for(const row of unique.values()){
    if(!row.runIdentity||!row.responseFingerprint||!row.auditScope||!row.commandFingerprint||
      !Number.isFinite(row.costSeconds)||row.costSeconds<=0||
      !Number.isFinite(row.maximumVideoRate)||row.maximumVideoRate<=0)return undefined
    const root=linkedAuditRoot(auditRows,row,geometry,row.responseFingerprint,row.responseFingerprint)
    if(!root)return undefined
    const suffix=observedAuditSuffix(auditRows,root,remainingBlocks)
    if(!suffix)return undefined
    if(!['completed','rejected'].includes(suffix.outcome))return undefined
    const maximumVideoRate=sourceBytes/durationSeconds-retainedRate
    paths.push({sourceKey:row.sourceKey,costSeconds:row.costSeconds+suffix.costSeconds,
      points:suffix.outcome==='completed'?[{key:candidateKey,mean:suffix.after.mean,p5:suffix.after.p5,
        videoRate:suffix.after.videoRate/row.maximumVideoRate*maximumVideoRate}]:[]})
  }
  return priceObservedCompletion(paths,{key:JSON.stringify(['probe-audit-completion',candidateKey,geometry]),
    evidence:'same-run-probe-and-audit-suffix',remainingBlocks,terminal,sourceBytes,durationSeconds,retainedRate,
    terminalPrice:({key,...scenario})=>terminalPrice(scenario)})
}

/** Project the existing successful fidelity receipt into the terminal
 * continuation model. Standalone unresolved attempts still have no pair. */
export function refinementContinuationHistory(paired,unpaired){
  return [...paired.flatMap(row=>{
    const c=row.continuation,l=row.lineage
    if(!c||!l||!row.pair||c.before?.responseFingerprint!==l.baselineResponseFingerprint||
      c.after?.responseFingerprint!==l.refinedResponseFingerprint)return []
    if(!(Number.isFinite(row.pair.refinedWallMs)&&row.pair.refinedWallMs>0))return []
    return [{identity:row.identity,sourceKey:row.sourceKey,candidateKey:row.candidateKey,
      runIdentity:c.runIdentity,lane:c.lane,auditScope:c.auditScope,geometry:c.geometry,
      commandFingerprint:l.commandFingerprint,anchorResponseFingerprint:l.anchorResponseFingerprint,
      before:c.before,after:c.after,outcome:'completed',costSeconds:row.pair.refinedWallMs/1000}]
  }),...unpaired]
}

/** Restricted refinement + audit completion. An original tuning anchor
 * is not sufficient: the first fresh audit must have used this exact
 * refined nomination in the same run. Earlier failed or unaudited
 * refinements remain unresolved, never favorable missing observations.
 * This prices a commitment to the complete suffix, not the causal value
 * of observing refinement alone or an adaptive post-reveal policy. */
export function priceRefinementAuditCompletion(refinements,audits,{sourceKey,candidateKey,lane,geometry,
  auditGeometry,remainingBlocks,prefix,terminal,sourceBytes,durationSeconds,retainedRate,terminalPrice}){
  const attempts=[...new Map(refinements.filter(row=>row.sourceKey!==sourceKey&&row.candidateKey===candidateKey&&
    row.lane===lane&&row.geometry===geometry).map(row=>[row.identity,row])).values()]
  const auditRows=[...new Map(audits.filter(row=>row.sourceKey!==sourceKey&&row.candidateKey===candidateKey&&
    row.lane===lane).map(row=>[row.identity,row])).values()]
  const linked=[]
  for(const row of attempts){
    if(row.outcome!=='completed'||!row.runIdentity||!row.anchorResponseFingerprint||!row.after?.responseFingerprint||
      !row.auditScope||!row.commandFingerprint||!Number.isFinite(row.costSeconds)||row.costSeconds<=0)return undefined
    const root=linkedAuditRoot(auditRows,row,auditGeometry,row.anchorResponseFingerprint,row.after.responseFingerprint)
    if(!root)return undefined
    const suffix=observedAuditSuffix(auditRows,root,remainingBlocks)
    if(!suffix)return undefined
    linked.push({...row,outcome:suffix.outcome,after:suffix.after,costSeconds:row.costSeconds+suffix.costSeconds})
  }
  const action=priceAuditCompletion(linked,{sourceKey,candidateKey,lane,geometry,prefix,terminal,sourceBytes,
    durationSeconds,retainedRate,terminalPrice,remainingBlocks:1})
  return action&&{...action,key:JSON.stringify(['refinement-audit-completion',candidateKey,geometry]),
    remainingBlocks,evidence:'same-run-refinement-and-audit-suffix'}
}

/** Follow actual joint prefixes in the same run, never combine independently
 * sampled marginal transitions. A partially rejected batch may continue
 * only if an observed suffix for its surviving members is available. */
function observedJointAuditSuffix(rows,root,remainingBlocks){
  if(!Number.isSafeInteger(remainingBlocks)||remainingBlocks<1)return undefined
  let costSeconds=root.costSeconds
  const members=root.members.map(m=>({...m}))
  if(!Number.isFinite(costSeconds)||costSeconds<=0)return undefined
  const validOutcome=m=>['completed','rejected'].includes(m.outcome)&&validContinuationPoint(m.before)&&
    (m.outcome==='rejected'||validContinuationPoint(m.after))
  if(!members.every(validOutcome))return undefined
  if(remainingBlocks===1)return root
  const geometry=auditRevealGeometry(root.geometry)
  if(!root.runIdentity||!root.auditScope||!geometry||geometry[1].length-geometry[3]!==remainingBlocks||
    members.some(m=>!m.commandFingerprint))return undefined
  for(let step=1;step<remainingBlocks;step++){
    const active=members.filter(m=>m.outcome==='completed')
    if(!active.length)break
    const next=rows.filter(row=>{
      if(row.sourceKey!==root.sourceKey||row.runIdentity!==root.runIdentity||row.auditScope!==root.auditScope||
        row.members.length!==active.length)return false
      const g=auditRevealGeometry(row.geometry)
      return g?.[3]===geometry[3]+step&&JSON.stringify(g.slice(0,2))===JSON.stringify(geometry.slice(0,2))&&
        active.every((m,i)=>{const n=row.members[i];return n.key===m.key&&n.lane===m.lane&&
          n.commandFingerprint===m.commandFingerprint&&sameRevealPoint(m.after,n.before)})
    })
    if(next.length!==1)return undefined
    const current=next[0]
    if(!Number.isFinite(current.costSeconds)||current.costSeconds<=0||!current.members.every(validOutcome))return undefined
    costSeconds+=current.costSeconds
    for(const [i,m] of active.entries()){
      const n=current.members[i]
      m.outcome=n.outcome;m.after=n.after
    }
  }
  return {...root,members,costSeconds}
}

/** Joint audit completion. Transfer both outcomes from the same
 * observed batch, never form independent products or sum individual times.
 * Missing or unresolved members invalidate the compatible scenario set. */
export function priceJointAuditReveal(history,{sourceKey,members,geometry,terminal,sourceBytes,
  durationSeconds,retainedRate,terminalPrice,remainingBlocks=1}){
  const validPoint=validContinuationPoint
  if(!Array.isArray(members)||!members.length||new Set(members.map(m=>m.key)).size!==members.length||
    members.some(m=>!validPoint(m.prefix)||!m.key||!m.lane)||!Array.isArray(terminal)||
    terminal.some(p=>members.some(m=>m.key===p.key))||![sourceBytes,durationSeconds].every(x=>Number.isFinite(x)&&x>0)||
    !Number.isFinite(retainedRate)||retainedRate<0)return undefined
  const match=rows=>JSON.stringify(rows.map(m=>[m.key,m.lane]))
  const signature=match(members),paths=[]
  const historyRows=[...new Map(history.filter(r=>r.sourceKey!==sourceKey&&Array.isArray(r.members))
    .map(r=>[r.identity,r])).values()]
  for(const root of historyRows){
    if(root.geometry!==geometry||match(root.members)!==signature)continue
    const row=observedJointAuditSuffix(historyRows,root,remainingBlocks)
    if(!row)return undefined
    paths.push({sourceKey:row.sourceKey,costSeconds:row.costSeconds,points:row.members.flatMap((m,i)=>
      m.outcome==='completed'?[transferContinuationPoint(m.key,members[i].prefix,m.before,m.after)]:[])})
  }
  return priceObservedCompletion(paths,{key:JSON.stringify(['joint-audit-reveal',signature,geometry]),
    evidence:remainingBlocks===1?'observed-joint-final-audit-reveal':'observed-joint-audit-suffix',
    remainingBlocks,terminal,sourceBytes,durationSeconds,retainedRate,terminalPrice})
}

/** A heterogeneous acquisition batch is one paid observation, followed by
 * exact observed audit dispatches. Only use suffixes whose entire dispatch
 * belongs to the active coordinates; never attribute unrelated overlap. */
export function priceJointAcquisitionCompletion(history,{sourceKey,members,geometry,terminal,sourceBytes,
  durationSeconds,retainedRate,terminalPrice,remainingBlocks}){
  if(!Array.isArray(members)||members.length<2||new Set(members.map(m=>m.key)).size!==members.length||
    members.some(m=>!m.key||!m.lane||!['probe','refine','qualify'].includes(m.kind)||
      m.kind!=='probe'&&!validContinuationPoint(m.prefix))||
    !Array.isArray(terminal)||terminal.some(p=>members.some(m=>m.key===p.key))||
    !Number.isSafeInteger(remainingBlocks)||remainingBlocks<1||
    ![sourceBytes,durationSeconds].every(x=>Number.isFinite(x)&&x>0)||
    !Number.isFinite(retainedRate)||retainedRate<0||sourceBytes/durationSeconds<=retainedRate)return undefined
  const signature=rows=>JSON.stringify(rows.map(m=>[m.key,m.lane,m.kind,m.block]))
  const rows=[...new Map(history.filter(r=>r.sourceKey!==sourceKey&&Array.isArray(r.members))
    .map(r=>[r.identity,r])).values()]
  const paths=[]
  let plan
  try{plan=JSON.parse(geometry)}catch{return undefined}
  if(!Array.isArray(plan?.[0])||!Array.isArray(plan?.[1])||plan[1].length!==remainingBlocks)return undefined
  for(const root of rows.filter(r=>r.acquisition&&r.geometry===geometry&&signature(r.members)===signature(members))){
    if(!root.runIdentity||!root.auditScope||!Number.isFinite(root.costSeconds)||root.costSeconds<=0||
      !Number.isFinite(root.maximumVideoRate)||root.maximumVideoRate<=0)return undefined
    let costSeconds=root.costSeconds
    const states=root.members.map((m,i)=>({member:m,target:members[i],after:m.after,
      next:m.kind==='qualify'?m.block+1:0,rejected:m.outcome==='rejected'}))
    if(states.some(({member:m,after,next,rejected})=>!m.commandFingerprint||
      !Number.isSafeInteger(next)||next<0||next>remainingBlocks||
      m.kind!=='probe'&&!validContinuationPoint(m.before)))return undefined
    if(states.some(({member:m,after,rejected})=>m.outcome==='unresolved'||
      !['completed','rejected'].includes(m.outcome)||rejected&&m.kind!=='qualify'||
      !rejected&&(!validContinuationPoint(after)||!after.responseFingerprint)||
      m.kind!=='qualify'&&!m.anchorResponseFingerprint))return undefined
    const used=new Set()
    while(states.some(s=>!s.rejected&&s.next<remainingBlocks)){
      const pending=states.filter(s=>!s.rejected&&s.next<remainingBlocks)
      const match=(s,m,block)=>{
        const a=s.member
        return s.next===block&&a.key===m.key&&a.lane===m.lane&&a.commandFingerprint===m.commandFingerprint&&
          (block===0&&a.kind!=='qualify'?
            m.before?.responseFingerprint===a.anchorResponseFingerprint&&m.nominationResponseFingerprint===s.after.responseFingerprint:
            sameRevealPoint(s.after,m.before))
      }
      const first=pending[0],matches=rows.filter(row=>{
        if(row.acquisition||row.sourceKey!==root.sourceKey||row.runIdentity!==root.runIdentity||
          row.auditScope!==root.auditScope||used.has(row.identity))return false
        const g=auditRevealGeometry(row.geometry)
        return g&&JSON.stringify(g.slice(0,2))===JSON.stringify(plan.slice(0,2))&&
          row.members.some(m=>match(first,m,g[3]))
      })
      if(matches.length!==1)return undefined
      const row=matches[0],block=auditRevealGeometry(row.geometry)[3]
      if(!Number.isFinite(row.costSeconds)||row.costSeconds<=0||
        row.members.some(m=>!pending.some(s=>match(s,m,block))||
          !['completed','rejected'].includes(m.outcome)||m.outcome==='completed'&&!validContinuationPoint(m.after)))return undefined
      used.add(row.identity);costSeconds+=row.costSeconds
      for(const m of row.members){
        const state=pending.find(s=>match(s,m,block))
        state.rejected=m.outcome==='rejected';state.after=m.after;state.next++
      }
    }
    const points=states.flatMap(({member:m,target,after,rejected})=>rejected?[]:[
      m.kind==='probe'?{key:m.key,mean:after.mean,p5:after.p5,
        videoRate:after.videoRate/root.maximumVideoRate*(sourceBytes/durationSeconds-retainedRate)}:
        transferContinuationPoint(m.key,target.prefix,m.before,after)])
    paths.push({sourceKey:root.sourceKey,costSeconds,points})
  }
  return priceObservedCompletion(paths,{key:JSON.stringify(['joint-acquisition-completion',geometry]),
    evidence:'observed-joint-acquisition-and-audit-suffix',remainingBlocks,terminal,sourceBytes,durationSeconds,retainedRate,terminalPrice})
}

/** Reveal one audit dispatch, then decide whether to pay for the remaining
 * observed suffix. Downstream expectations use different support titles,
 * never the first reveal's realized future outcome. Geometry describes
 * the actual post-reveal prefix and is recorded before a later dispatch. */
export function priceAdaptiveAuditReveal(history,{sourceKey,members,geometry,remainingBlocks,
  terminal,sourceBytes,durationSeconds,retainedRate,terminalPrice}){
  const g=auditRevealGeometry(geometry)
  if(!Number.isSafeInteger(remainingBlocks)||remainingBlocks<2||!g||g[1].length-g[3]!==remainingBlocks||
    !Array.isArray(members)||!members.length||new Set(members.map(m=>m.key)).size!==members.length||
    members.some(m=>!m.key||!m.lane||!validContinuationPoint(m.prefix))||
    !Array.isArray(terminal)||terminal.some(t=>members.some(m=>m.key===t.key)))return undefined
  const signature=rows=>JSON.stringify(rows.map(m=>[m.key,m.lane]))
  const rows=[...new Map(history.filter(r=>r.sourceKey!==sourceKey&&!r.acquisition)
    .map(r=>[r.identity,Array.isArray(r.members)?r:serialAuditDispatch(r)])).values()]
  const paths=[]
  for(const root of rows){
    if(root.geometry!==geometry||signature(root.members)!==signature(members))continue
    if(!observedJointAuditSuffix(rows,root,1))return undefined
    const survivors=root.members.flatMap((m,i)=>m.outcome==='completed'?[{
      key:m.key,lane:m.lane,prefix:transferContinuationPoint(m.key,members[i].prefix,m.before,m.after)}]:[])
    let measurements=[]
    if(survivors.length){
      const next=auditRevealGeometry(root.nextGeometry)
      if(!next||next[3]!==g[3]+1||JSON.stringify(next.slice(0,2))!==JSON.stringify(g.slice(0,2)))return undefined
      const follow=priceJointAuditReveal(rows.filter(row=>row.sourceKey!==root.sourceKey),{
        sourceKey,members:survivors,geometry:root.nextGeometry,remainingBlocks:remainingBlocks-1,
        terminal,sourceBytes,durationSeconds,retainedRate,
        terminalPrice:scenario=>terminalPrice({...scenario,excludedSources:[root.sourceKey,scenario.excludedSource]})})
      if(!follow)return undefined
      measurements=[follow]
    }
    paths.push({sourceKey:root.sourceKey,costSeconds:root.costSeconds,points:[],measurements})
  }
  return priceObservedCompletion(paths,{key:JSON.stringify(['adaptive-audit-reveal',members.map(m=>[m.key,m.lane]),geometry]),
    evidence:'cross-title-audit-reveal-with-conditional-suffix',remainingBlocks,terminal,sourceBytes,durationSeconds,retainedRate,terminalPrice})
}

/** Single-output continuation economics. All choices use the same terminal
 * objective, keep-original baseline and frozen axes. An information action
 * reveals a distribution of terminal decision states, not an oracle for
 * the outcome of a future encode. Charge the latter once in each branch.
 * Incomplete actions remain explicitly unpriced; no optimality claim. */
export function evaluateOutputContinuation({terminal,measurements=[],axes,opportunityRate,
  remainingSeconds=Infinity}){
  if(!Array.isArray(terminal)||!Array.isArray(measurements)||!Array.isArray(axes)||
    !['quality,savings','quality,savings,encode-effort'].includes(axes.join(','))||
    !(remainingSeconds>=0))return undefined
  const priced=p=>p&&p.status==='priced'&&
    JSON.stringify(p.axes)===JSON.stringify(axes)&&Number.isFinite(p.expectedTerminalUtility)&&
    p.expectedTerminalUtility>=0&&p.expectedTerminalUtility<=1&&
    Number.isFinite(p.estimatedAttemptCostSeconds)&&p.estimatedAttemptCostSeconds>0
  const sameKey=p=>typeof p?.key==='string'&&p.key.length>0
  const validSet=rows=>Array.isArray(rows)&&rows.every(sameKey)&&new Set(rows.map(p=>p.key)).size===rows.length
  if(!validSet(terminal)||!validSet(measurements))return undefined
  const unresolved=terminal.filter(p=>!priced(p)).map(p=>({kind:'terminal',key:p.key}))
  const eligible=terminal.filter(p=>priced(p)&&p.estimatedAttemptCostSeconds<=remainingSeconds)
  // A frontier is useful even on cold starts without a compatible lambda.
  // Do not use a recommendation-set productivity rate for this objective.
  const frontier=eligible.filter(p=>!eligible.some(q=>q!==p&&
    q.expectedTerminalUtility>=p.expectedTerminalUtility&&q.estimatedAttemptCostSeconds<=p.estimatedAttemptCostSeconds&&
    (q.expectedTerminalUtility>p.expectedTerminalUtility||q.estimatedAttemptCostSeconds<p.estimatedAttemptCostSeconds)))
    .map(p=>({key:p.key,utility:p.expectedTerminalUtility,costSeconds:p.estimatedAttemptCostSeconds,
      breakEvenRate:p.expectedTerminalUtility/p.estimatedAttemptCostSeconds}))
  const base={objective:'single-verified-output',axes,frontier,unresolved,
    statisticalCoverage:false,optimalityCertified:false,publicationQualified:false}
  if(!Number.isFinite(opportunityRate)||opportunityRate<0)
    return {...base,status:'unpriced-opportunity-rate',unresolved:[...unresolved,...measurements.map(p=>({kind:'measurement',key:p.key}))]}
  const bestTerminal=(rows,available)=>{
    let best={kind:'keep-original',utility:0,costSeconds:0,net:0}
    for(const p of rows){
      if(!priced(p)||p.estimatedAttemptCostSeconds>available)continue
      const net=p.expectedTerminalUtility-opportunityRate*p.estimatedAttemptCostSeconds
      if(net>best.net)best={kind:'terminal',key:p.key,utility:p.expectedTerminalUtility,costSeconds:p.estimatedAttemptCostSeconds,net}
    }
    return best
  }
  const baseline=bestTerminal(terminal,remainingSeconds)
  const actions=[]
  for(const action of measurements){
    if(!Number.isFinite(action.costSeconds)||action.costSeconds<=0||!Array.isArray(action.scenarios)||!action.scenarios.length||
      action.scenarios.some(s=>!Number.isFinite(s.weight)||s.weight<=0||!validSet(s.terminal)||s.terminal.some(p=>!priced(p)))){
      unresolved.push({kind:'measurement',key:action.key});continue
    }
    if(action.costSeconds>remainingSeconds)continue
    const mass=action.scenarios.reduce((sum,s)=>sum+s.weight,0)
    if(!Number.isFinite(mass)||mass<=0){unresolved.push({kind:'measurement',key:action.key});continue}
    let utility=0,continuationCost=0,complete=true
    for(const s of action.scenarios){
      // A conditional branch can choose another priced information action.
      // The branch model must be available before its future reveal.
      const available=remainingSeconds-action.costSeconds
      const recourse=s.measurements===undefined?undefined:evaluateOutputContinuation({
        terminal:s.terminal,measurements:s.measurements,axes,opportunityRate,remainingSeconds:available})
      if(s.measurements!==undefined&&recourse?.status!=='estimated'){complete=false;break}
      const choice=recourse?.best??bestTerminal(s.terminal,available)
      utility+=choice.utility*s.weight/mass
      continuationCost+=choice.costSeconds*s.weight/mass
    }
    if(!complete){unresolved.push({kind:'measurement',key:action.key});continue}
    const costSeconds=action.costSeconds+continuationCost
    const net=utility-opportunityRate*costSeconds
    actions.push({kind:'measurement',key:action.key,utility,costSeconds,measurementCostSeconds:action.costSeconds,
      continuationCostSeconds:continuationCost,net,incrementalNet:net-baseline.net})
  }
  const best=actions.reduce((a,b)=>b.net>a.net?b:a,baseline)
  return {...base,status:unresolved.length?'incomplete':'estimated',opportunityRate,baseline,actions,best,
    changesSearch:false}
}

/** Compare only actions nominated at one frozen evidence state.
 * Future encode and suffix costs are priced by the common evaluator once.
 * A known-subset preference is not permission to stop or execute. */
export function shadowQualificationChoice({terminal,measurements,axes,opportunityRate,remainingSeconds,scope='nominated-serial-subset'}){
  const value=evaluateOutputContinuation({terminal,measurements,axes,opportunityRate,remainingSeconds})
  if(!value)return undefined
  const byKey=new Map(measurements.map(row=>[row.key,row.kind]))
  const priced=(value.actions??[]).map(({key,incrementalNet,measurementCostSeconds,continuationCostSeconds})=>({
    key,kind:byKey.get(key),incrementalNet,measurementCostSeconds,continuationCostSeconds,
    gainPerSecond:incrementalNet/measurementCostSeconds}))
  const best=priced.reduce((a,b)=>b.gainPerSecond>0&&(!a||b.gainPerSecond>a.gainPerSecond)?b:a,undefined)
  // This diagnostic always omits live alternatives (other coordinates,
  // fidelity and/or concurrent pairs). Do not summarize their value as zero.
  return {objective:value.objective,axes,status:value.status,opportunityRate:value.opportunityRate,
    decision:best?.kind??'insufficient-evidence',...(best?{preferredKey:best.key}:{}),
    baseline:value.baseline,priced,unpriced:value.unresolved,scope,
    changesSearch:false,statisticalCoverage:false,optimalityCertified:false,publicationQualified:false}
}

export function completedOutputDiscrepancies(receipts,excludedSource){
  const lanes=new Map(),seen=new Set()
  for(const row of receipts){
    if(row.sourceKey===excludedSource||seen.has(row.identity))continue
    seen.add(row.identity)
    const {sourceBytes,actualOutputBytes,durationSeconds,retainedRate,auditVideoRate,auditMean,auditP5,
      outputMean,outputP5,auditEffort,actualEncodeWallMs,lane}=row
    if(![sourceBytes,actualOutputBytes,durationSeconds,auditVideoRate,actualEncodeWallMs].every(v=>Number.isFinite(v)&&v>0)||
      actualOutputBytes>=sourceBytes||!Number.isFinite(retainedRate)||retainedRate<0||
      ![auditMean,auditP5,outputMean,outputP5].every(v=>Number.isFinite(v)&&v>=0&&v<=100)||typeof lane!=='string'||!lane)continue
    const actualVideoRate=actualOutputBytes/durationSeconds-retainedRate
    if(!(actualVideoRate>0))continue
    const previous=lanes.get(lane),max=(key,value)=>Math.max(previous?.[key]??0,Math.abs(value))
    lanes.set(lane,{samples:(previous?.samples??0)+1,
      mean:max('mean',(outputMean-auditMean)/100),p5:max('p5',(outputP5-auditP5)/100),
      logRate:max('logRate',Math.log(actualVideoRate/auditVideoRate)),
      logEncodeEffort:Number.isFinite(auditEffort)&&auditEffort>0?
        max('logEncodeEffort',Math.log1p(actualEncodeWallMs/1000/durationSeconds)-Math.log1p(auditEffort)):previous?.logEncodeEffort})
  }
  return lanes
}

/** Prediction error and measured fidelity discrepancy are different error
 * sources. Add their empirical maxima; use the larger of the two alternate
 * measurement scopes rather than double-counting overlapping discrepancy.
 * This widening is a model heuristic, never a coverage certificate. */
export function widenWithPairedDiscrepancy(residual,fidelity,audit,completedOutput) {
  if(!fidelity&&!audit&&!completedOutput)return residual
  const add=key=>(residual?.[key]??0)+Math.max(fidelity?.[key]??0,audit?.[key]??0)+(completedOutput?.[key]??0)
  return {mean:add('mean'),p5:add('p5'),logRate:add('logRate'),
    logEncodeEffort:add('logEncodeEffort'),logCambi:residual?.logCambi??0}
}


/** Census an explicitly enumerated action domain. Failed and omitted actions
 * are unresolved, never geometry exclusions or completed evidence. A cold
 * cost estimate alone does not constitute a priced decision. */
export function summarizeMeasuredActionDomain(kind,coordinates,actions){
  const keys=new Set(coordinates)
  if(keys.size!==coordinates.length)throw new Error('Duplicate action domain coordinate')
  const byKey=new Map()
  for(const action of actions){
    if(!keys.has(action.key)||byKey.has(action.key))throw new Error('Invalid action domain receipt')
    byKey.set(action.key,action)
  }
  let pending=0,priced=0,minimumCostSeconds=Infinity
  const unresolved=[],excluded=[]
  for(const key of keys){
    const action=byKey.get(key)
    if(action?.status==='resolved'||action?.status==='excluded'){
      if(action.status==='excluded')excluded.push(key)
      continue
    }
    pending++
    if(action?.status==='pending'&&Number.isFinite(action.costSeconds)&&action.costSeconds>0&&
      Number.isFinite(action.gainPerSecond)&&action.gainPerSecond>=0){
      priced++;minimumCostSeconds=Math.min(minimumCostSeconds,action.costSeconds)
    }else unresolved.push({key,reason:action?.reason??'unpriced-or-omitted'})
  }
  return {kind,complete:unresolved.length===0,pending,priced,
    ...(Number.isFinite(minimumCostSeconds)?{minimumCostSeconds}:{}),unresolved,excluded}
}

/** A new-coordinate-only bound cannot establish economic convergence of
 * refinement, qualification, concurrent acquisition and model refinement.
 * Every required domain must be accounted for before applying a global
 * economic stopping estimate. */
export function evaluateJointActionEconomics({remainingUtility,valuation,domains}) {
  const required=['probe','fidelity','qualification','concurrent','model-refinement']
  const byKind=new Map((domains??[]).map(row=>[row.kind,row]))
  if(byKind.size!==required.length||domains.length!==required.length||
     required.some(kind=>!byKind.has(kind)))return {complete:false,reason:'missing-action-domain',adequate:false}
  const unresolved=required.filter(kind=>{
    const row=byKind.get(kind)
    return row.complete!==true||!Number.isSafeInteger(row.pending)||row.pending<0||
      !Number.isSafeInteger(row.priced)||row.priced!==row.pending||
      (row.pending>0&&!(Number.isFinite(row.minimumCostSeconds)&&row.minimumCostSeconds>0))
  })
  if(unresolved.length)return {complete:false,reason:'unpriced-action-domain',unresolved,adequate:false}
  const pending=domains.reduce((sum,row)=>sum+row.pending,0)
  // An actually empty action set has no remaining utility to forecast.
  // All five domain receipts have already been validated above.
  if(!pending)return {complete:true,adequate:true,reason:'declared-action-domain-exhausted',estimatedOnly:true}
  if(!Number.isFinite(remainingUtility)||remainingUtility<0||remainingUtility>1)
    return {complete:false,reason:'unknown-remaining-utility',adequate:false}
  if(!(Number.isFinite(valuation)&&valuation>0))return {complete:false,reason:'unknown-opportunity-rate',adequate:false}
  const minimumCostSeconds=Math.min(...domains.filter(row=>row.pending>0).map(row=>row.minimumCostSeconds))
  const minimumCost=valuation*minimumCostSeconds
  const adequate=Number.isFinite(minimumCost)&&remainingUtility+Number.EPSILON*16*(remainingUtility+minimumCost)<minimumCost
  return {complete:true,adequate,remainingUtility,minimumCostSeconds,minimumCost,
    reason:adequate?'estimated-global-economic-bound':'additional-utility-not-excluded',estimatedOnly:true}
}

/** Translate a whole-domain estimated economic bound into the existing
 * byte-equivalent stopping receipt. Exhaustion is handled independently. */
export function jointEconomicStopReceipt(economics, sourceBytes) {
  if(economics?.complete!==true||economics.adequate!==true||
    economics.reason!=='estimated-global-economic-bound'||economics.estimatedOnly!==true||
    !Number.isFinite(sourceBytes)||sourceBytes<=0)return undefined
  const optimisticAdditionalBytes=economics.remainingUtility*sourceBytes
  const minimumEstimatedProbeCostBytes=economics.minimumCost*sourceBytes
  if(!Number.isFinite(optimisticAdditionalBytes)||optimisticAdditionalBytes<0||
    !Number.isFinite(minimumEstimatedProbeCostBytes)||optimisticAdditionalBytes>=minimumEstimatedProbeCostBytes)return undefined
  return {optimisticAdditionalBytes,minimumEstimatedProbeCostBytes}
}

/** Whole-action search status is separate from coordinate exhaustion and
 * export qualification. A supplied panel calibration is diagnostic until
 * independently qualified against the actual adaptive policy. */
export function jointSearchCompletion({economics, catalogueExhausted, interrupted, economicStop, statisticalStop, blockedReason}) {
  const coordinateStatus=catalogueExhausted?'exhausted':'not-exhausted'
  if(blockedReason)return {status:'incomplete',reason:blockedReason,coordinateStatus,optimalityCertified:false}
  if(interrupted)return {status:'incomplete',reason:'operational-boundary',coordinateStatus,optimalityCertified:false}
  if(statisticalStop?.reason==='low-innovation-bound'&&statisticalStop.shouldStop===true&&
     statisticalStop.certification==='statistical-evidence-only'&&statisticalStop.optimalityCertified===false){
    const evidence=statisticalStop.statisticalEvidence
    if(evidence?.alpha===0.05&&Number.isFinite(evidence.gapIncludingNumericalError)&&evidence.gapIncludingNumericalError>=0&&
      Number.isFinite(evidence.utilityResolution)&&evidence.gapIncludingNumericalError<=evidence.utilityResolution)
      return {status:'calibrated-convergence',reason:'qualified-low-innovation-bound',coordinateStatus,
        statisticalEvidence:evidence,economicEstimate:false,optimalityCertified:false}
  }
  if(economics?.complete===true&&economics.adequate===true){
    if(economics.reason==='declared-action-domain-exhausted'&&catalogueExhausted)
      return {status:'catalogue-exhausted',reason:economics.reason,coordinateStatus,optimalityCertified:false}
    if(economics.reason==='estimated-global-economic-bound'&&economicStop===true){
      const statistical=economics.statisticalEvidence
      if(economics.utilityBasis==='calibrated-full-file'&&statistical?.basis==='calibrated-full-file'&&
        statistical.statisticalCoverage===true&&statistical.remainingUtility===economics.remainingUtility&&
        Number.isFinite(statistical.utilityResolution)&&statistical.remainingUtility<=statistical.utilityResolution)
        return {status:'calibrated-convergence',reason:'joint-statistical-and-economic-adequacy',coordinateStatus,
          statisticalEvidence:statistical,economicEstimate:true,optimalityCertified:false}
      return {status:'estimated-convergence',reason:economics.reason,coordinateStatus,optimalityCertified:false}
    }
  }
  return {status:'incomplete',reason:economics?.reason??'joint-domain-not-evaluated',coordinateStatus,optimalityCertified:false}
}

/** The scheduler's admitted concurrent proposal is one acquisition action,
 * not two independent improvements. Use its frozen elapsed-time value
 * when comparing against fidelity, qualification and numerical work. */
export function preferredProbeAcquisition(single, pair) {
  if(!single||!pair||!Number.isFinite(pair.costSeconds)||pair.costSeconds<=0||
    !Number.isFinite(pair.gainPerSecond)||pair.gainPerSecond<=0)return single
  return {...single,costSeconds:pair.costSeconds,gainPerSecond:pair.gainPerSecond,concurrent:true}
}

/** Nominate missing paired evidence only at an observed same-stratum size
 * bracket. Hypothetical feasible quality is relevance, not a predicted
 * feasible result or an expected payoff. Existing pair support is the stop.
 */
function comparableRowsByFamily(rows,options,candidateFamilyKey){
  const groups=new Map()
  for(const row of rows){
    if(!options.comparable(row))continue
    const family=candidateFamilyKey(row),bucket=groups.get(family)??[]
    bucket.push(row);groups.set(family,bucket)
  }
  return groups
}
function boundaryFidelityBrackets(rows, options, candidateFamilyKey) {
  const feasible=measuredRecommendationPoints(rows,options)
  if(!feasible?.length)return []
  const frontier=prepareJointQualityDiscovery(feasible)
  const fitting=new Set(feasible.map(point=>point.key)),groups=comparableRowsByFamily(rows,options,candidateFamilyKey),brackets=[]
  for(const bucket of groups.values()){
    const fits=bucket.filter(row=>fitting.has(options.candidateKey(row)))
    if(!fits.length)continue
    const boundary=bucket.filter(row=>{
      const q=recommendationQuality(row,options.qualityBasis),rate=recommendationVideoRate(row)
      return q&&Number.isFinite(rate)&&rate>=options.maximumVideoRate&&!frontier.covers(q.mean/100,q.p5/100)
    })
    if(!boundary.length)continue
    // Observed nearest rate endpoints, not a global monotonicity assumption.
    const below=Math.max(...fits.map(recommendationVideoRate)),above=Math.min(...boundary.map(recommendationVideoRate))
    brackets.push({below:fits.filter(r=>recommendationVideoRate(r)===below),above:boundary.filter(r=>recommendationVideoRate(r)===above)})
  }
  return brackets
}

/** Select only comparable positive-value discretionary actions. Initial
 * solver/coverage probes are unresolved observations, not a substitute for
 * a priced action. Historical opportunity rates remain diagnostic only. */
export function selectRecommendationAction({probe, refinements=[], qualification=[], modelRefinement=[], cold=[], unresolvedTiming,
  allowUnpricedObservation=false, remainingSeconds=Infinity, phase}) {
  const reservation=a=>a?.dispatchReservationSeconds??a?.costSeconds
  const fits=a=>a&&Number.isFinite(a.costSeconds)&&a.costSeconds>0&&Number.isFinite(reservation(a))&&
    reservation(a)>=a.costSeconds&&reservation(a)<=remainingSeconds
  const logRate=a=>Number.isFinite(a?.logGainPerSecond)?a.logGainPerSecond:
    Number.isFinite(a?.gainPerSecond)&&a.gainPerSecond>0?Math.log(a.gainPerSecond):undefined
  const qualityDiscovery=phase==='quality-discovery'
  const priced=a=>fits(a)&&(qualityDiscovery
    ? compareQualityAnchorValues(a.qualityGainPerSecond,[0,0,0])>0
    : logRate(a)!==undefined)
  const best=[probe,...refinements,...qualification,...modelRefinement].filter(priced)
    .sort((a,b)=>qualityDiscovery?compareQualityAnchorValues(b.qualityGainPerSecond,a.qualityGainPerSecond):
      a.logGainPerSecond!==undefined||b.logGainPerSecond!==undefined?logRate(b)-logRate(a):b.gainPerSecond-a.gainPerSecond)[0]
  if(best){
    if(allowUnpricedObservation&&unresolvedTiming?.kind==='unresolved-timing'&&
      unresolvedTiming.candidateKey&&unresolvedTiming.candidateKey!==best.candidateKey&&
      reservation(best)<remainingSeconds)
      return {...unresolvedTiming,protectedAction:best}
    return best
  }
  // An exact observed size bracket defines missing constraint evidence,
  // but cannot displace a priced action. Ordinary uncovered lanes do not
  // override the solver's actual initial nomination on cost alone.
  const boundary=cold.filter(a=>a.kind==='boundary-probe'&&fits(a)&&!Number.isFinite(a.gainPerSecond))
    .sort((a,b)=>a.costSeconds-b.costSeconds)[0]
  if(boundary)return boundary
  // Keep the actual initial solver nomination when its value has not yet
  // been identified; cost-only incomplete coverage cannot override it.
  if(probe?.kind==='probe'&&(qualityDiscovery?probe.qualityGainPerSecond===undefined:!Number.isFinite(probe.gainPerSecond))&&
    (fits(probe)||probe.costSeconds===undefined))return probe
  const coverage=cold.filter(a=>a.kind==='coverage-probe'&&fits(a)&&!Number.isFinite(a.gainPerSecond))
    .sort((a,b)=>a.costSeconds-b.costSeconds)
  if(coverage.length)return coverage[0]
  return undefined
}

/** Evaluate a supplied simultaneous full-catalogue interval panel in the
 * frozen normalized utility coordinates (mean, P5, whole-file savings,
 * optional encode-effort utility). The caller owns interval validity and
 * scope; this arithmetic alone never authorizes statistical stopping.
 * Savings intervals may be negative to represent oversized outputs. */
export function boundJointRecommendationGap({catalogueKeys, intervals, selectedKeys, qualityResolution}) {
  const n=qualityResolution?.length
  if(n!==2||qualityResolution.some(v=>!Number.isFinite(v)||v<0||v>1)||
     !Array.isArray(catalogueKeys)||!catalogueKeys.length||new Set(catalogueKeys).size!==catalogueKeys.length||
     !Array.isArray(intervals)||intervals.length!==catalogueKeys.length||
     !Array.isArray(selectedKeys)||selectedKeys.length>3||new Set(selectedKeys).size!==selectedKeys.length)
    return undefined
  const dims=intervals[0]?.lower?.length
  if(dims!==3&&dims!==4)return undefined
  const domain=new Set(catalogueKeys), rows=new Map()
  for(const row of intervals){
    if(!domain.has(row.key)||rows.has(row.key)||!Array.isArray(row.lower)||!Array.isArray(row.upper)||
       row.lower.length!==dims||row.upper.length!==dims||
       row.lower.some((v,i)=>!Number.isFinite(v)||!Number.isFinite(row.upper[i])||
         v>row.upper[i]||(i<2&&(v<0||row.upper[i]>1))||
         (i===2&&(row.upper[i]>1))||
         (i===3&&(row.lower[i]<0||row.upper[i]>1))))return undefined
    rows.set(row.key,row)
  }
  const possible=intervals.filter(row=>row.upper[2]>0)
  const measured=intervals.filter(row=>row.measured===true&&row.lower[2]>0)
  const selected=selectedKeys.map(key=>rows.get(key))
  if(selected.some(row=>!row||row.qualified!==true||row.measured!==true||row.lower[2]<=0))return undefined
  // A proven-feasible measured coordinate covers itself exactly: its
  // unknown true quality is identical on both sides of that comparison.
  // Distinct coordinates still require simultaneous interval dominance.
  const feasibleKeys=new Set(measured.map(row=>row.key))
  const lowerFrontier=paretoEnvelope(measured.map(row=>({x:row.lower[0],y:row.lower[1]})))
  // The shared skyline is increasing in x and decreasing in y.
  const coveredByLower=(x,y,strictX=false,strictY=false)=>{
    let lo=0,hi=lowerFrontier.length
    while(lo<hi){
      const mid=Math.floor((lo+hi)/2)
      const p=lowerFrontier[mid]
      if(strictX?p.x>x:p.x>=x)hi=mid
      else lo=mid+1
    }
    const p=lowerFrontier[lo]
    return Boolean(p&&(strictY?p.y>y:p.y>=y))
  }
  const covered=possible.every(row=>feasibleKeys.has(row.key)||
    coveredByLower(row.upper[0]-qualityResolution[0],row.upper[1]-qualityResolution[1]))
  // An admitted lower-bound set must contain an anchor that cannot be
  // dominated beyond the declared joint resolution by any possible point.
  // This is deliberately sufficient, not necessary.
  const anchorKeys=new Set(selected.filter(p=>possible.every(row=>row.key===p.key||
    row.upper[0]<p.lower[0]||row.upper[1]<p.lower[1]||
    (row.upper[0]<=p.lower[0]+qualityResolution[0]&&row.upper[1]<=p.lower[1]+qualityResolution[1]))).map(p=>p.key))
  const anchored=anchorKeys.size>0
  const project=v=>[Math.sqrt(v[0]*v[1]),...(dims===3?[v[2]]:[v[2],v[3]])]
  const utility=vectors=>vectors.reduce((sum,v,i)=>sum+marginal(v,uncoveredParetoBoxes(vectors.slice(0,i),v.length)),0)
  const optimistic=possible.map(row=>project(row.upper))
  // An anchor may be equivalent to ANY feasible quality-frontier point.
  // Exclude it only if a proven-feasible lower point dominates the entire
  // upper corner of its joint equivalence region. Dominance on one axis
  // beyond resolution alone cannot exclude equivalence to a different
  // frontier point. The relaxed test is conservative for interval bounds.
  const optimisticAnchors=possible.filter(row=>{
    const x=row.upper[0]+qualityResolution[0],y=row.upper[1]+qualityResolution[1]
    return !coveredByLower(x,y,false,true)&&!coveredByLower(x,y,true,false)
  }).map(row=>project(row.upper))
  // Enumerate only subsets of the <=3 returned coordinates. For each k,
  // the lower utility must have its own supported quality anchor.
  const subsets=[{keys:[],vectors:[],lower:0}]
  for(let mask=1;mask<2**selected.length;mask++){
    const rows=selected.filter((_,i)=>mask&(1<<i))
    if(!rows.some(row=>anchorKeys.has(row.key)))continue
    const vectors=rows.map(row=>project(row.lower))
    subsets.push({keys:rows.map(row=>row.key),vectors,lower:utility(vectors)})
  }
  const top=(values,k)=>values.sort((a,b)=>b-a).slice(0,k).reduce((sum,v)=>sum+v,0)
  const singletonVolumes=optimistic.map(volume)
  const largest=values=>values.reduce((best,v)=>Math.max(best,v),0)
  const anchorSingleton=largest(optimisticAnchors.map(volume))
  const cardinalityBounds=[1,2,3].map(k=>{
    const chosen=subsets.filter(s=>s.keys.length<=k).reduce((best,row)=>row.lower>best.lower?row:best)
    const boxes=uncoveredParetoBoxes(chosen.vectors,chosen.vectors[0]?.length??(dims===4?3:2))
    // At least one slot must be an eligible quality anchor. Reusing
    // that anchor in unrestricted contributions only enlarges the bound.
    const residualGains=optimistic.map(v=>marginal(v,boxes))
    const anchorGain=largest(optimisticAnchors.map(v=>marginal(v,boxes)))
    const upper=Math.max(chosen.lower,Math.min(1,top([...singletonVolumes],k),
      anchorSingleton+top([...singletonVolumes],k-1),
      chosen.lower+top([...residualGains],k),
      chosen.lower+anchorGain+top([...residualGains],k-1)))
    return {k,keys:chosen.keys,lower:chosen.lower,upper,gap:Math.max(0,upper-chosen.lower)}
  })
  const {lower,upper,gap}=cardinalityBounds[2]
  return {dimensions:dims,covered,anchored,lower,upper,gap,cardinalityBounds,
    maximumCardinalityGap:Math.max(...cardinalityBounds.map(row=>row.gap)),
    feasibleMeasured:measured.length,possiblyFeasible:possible.length,possibleQualityAnchors:optimisticAnchors.length,
    evidence:'supplied-simultaneous-intervals',optimalityCertified:false}
}
