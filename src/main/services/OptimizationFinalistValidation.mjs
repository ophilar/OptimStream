import { measuredRecommendationSet, isFeasibleAnchoredRecommendation, recommendationQuality, recommendationEncodeEffort, recommendationUtilityAxes, matchedRecommendationPanelEvidence, nominateAuditReplacementPool, estimateConcurrentBatchCost } from './OptimStreamRecommendationSet.mjs'
import { candidateEncodingKey, optimStreamMeasurementKey } from './transcoding/OptimStreamSourceIdentity.mjs'
import { sameOptimizationMetricContract } from './OptimizationMetricContract.mjs'

/** Held-out panel and budget are identical in both live entry points. */
export const FINALIST_VALIDATION_POSITIONS = Object.freeze([0.25, 0.65, 0.75])
export const FINALIST_VALIDATION_WINDOW_SECONDS = 1
export const COMPLETED_OUTPUT_VALIDATION_POSITIONS = Object.freeze([0.20, 0.40, 0.80])
export function finalistValidationReserveMs(searchBudgetMs) {
  return searchBudgetMs >= 30_000 ? Math.floor(searchBudgetMs * 0.2) : 0
}

/** A finalist panel may start only while the total operational deadline is
 * still live. An expired run must return incomplete evidence, not begin new
 * qualification work. */
export function finalistPanelMayStart({ validationAborted, totalDeadline, now = performance.now() }) {
  return validationAborted !== true && now < totalDeadline
}

/** Empirical planning estimate, not a runtime guarantee. Only completed,
 * full-window timings are eligible; the holdout's cold preparation is
 * estimated once rather than charged to each finalist. */
export function estimateFinalistPanelMs({ completeProbeMs, coldPreparationMs, finalistCount, tuningWindowSeconds, auditWindowSeconds }) {
  if (!Number.isSafeInteger(finalistCount) || finalistCount < 1 || !completeProbeMs.length ||
      completeProbeMs.some(ms => !Number.isFinite(ms) || ms <= 0) ||
      !Number.isFinite(coldPreparationMs) || coldPreparationMs < 0 ||
      !Number.isFinite(tuningWindowSeconds) || tuningWindowSeconds <= 0 ||
      !Number.isFinite(auditWindowSeconds) || auditWindowSeconds <= 0) return undefined
  // Preserve per-window process overhead for shorter audits. Do not assume
  // throughput scales down linearly merely because clips are shorter.
  const scale = Math.max(1, auditWindowSeconds / tuningWindowSeconds)
  return Math.ceil((coldPreparationMs + finalistCount * Math.max(...completeProbeMs)) * scale)
}

// A coordinate shared by several roles is one physical validation action.
// Its best verified cost is preferred; other observed matching probe costs
// can price a still-untimed role conservatively. No invented cold-start cost.
export function planActionableFinalistReserve(roles, options) {
  const unique = [...new Map(roles.map(role => [role.key, role])).values()]
  const priced = unique.map(role => role.probeMs).filter(ms => Number.isFinite(ms) && ms > 0)
  const fallback = [...priced, ...options.completeProbeMs].filter(ms => Number.isFinite(ms) && ms > 0)
  if (!unique.length) return { status: 'no-eligible-finalist', nomineeCount: 0, reserveMs: 0 }
  if (!fallback.length) return { status: 'unpriced-finalist', nomineeCount: unique.length }
  const reserveMs = estimateFinalistPanelMs({ ...options, completeProbeMs: priced.length === unique.length ? priced : fallback,
    finalistCount: unique.length })
  return { status: reserveMs === undefined ? 'unpriced-finalist' : 'eligible-finalists', nomineeCount: unique.length, reserveMs }
}

/** An explicit operational deadline splits tuning and held-out validation. Default search is cancellable and unbounded. */
export function createOptimizationTimeBudget(totalMs, { reserveFinalist = true, parentSignal, enforceTuning = true, evidenceDrivenReserve = false } = {}) {
  if (totalMs === undefined) {
    const signal = parentSignal ?? new AbortController().signal
    return { reserveMs: 0, tuningDeadline: Infinity, totalDeadline: Infinity, tuningTimeout: undefined,
      searchSignal: signal, validationSignal: signal, reserveForFinalists: () => false, reconcileFinalistReserve: () => false,
      resumeTuningAfterAudit: allowSettledZeroReserve => evidenceDrivenReserve&&allowSettledZeroReserve&&!signal.aborted }
  }
  if (!Number.isSafeInteger(totalMs) || totalMs < 1) throw new RangeError('Optimization time budget must be positive integer milliseconds')
  const startedAt = performance.now()
  let reserveMs = reserveFinalist && !evidenceDrivenReserve ? finalistValidationReserveMs(totalMs) : 0
  const totalTimeout = AbortSignal.timeout(totalMs)
  const validationSignal = parentSignal ? AbortSignal.any([parentSignal, totalTimeout]) : totalTimeout
  // Capture and unbounded paths retain their existing single deadline.
  let tuningController = enforceTuning && reserveFinalist ? new AbortController() : undefined
  let tuningTimeout = enforceTuning ? tuningController?.signal ?? totalTimeout : undefined
  // With zero reserve both deadlines coincide. Clearing the tuning timer
  // when validation aborts must not let in-flight tuning survive the job.
  let searchSignal = tuningController ? AbortSignal.any([validationSignal, tuningController.signal])
    : enforceTuning ? validationSignal : parentSignal
  let timer
  const clear = () => clearTimeout(timer)
  const arm = () => {
    if (!tuningController || searchSignal.aborted) return
    clear()
    const remaining = startedAt + totalMs - reserveMs - performance.now()
    const expire = () => tuningController.abort(new DOMException('Tuning time budget exhausted', 'TimeoutError'))
    if (remaining <= 0) expire()
    else {
      timer = setTimeout(expire, Math.ceil(remaining))
      timer.unref()
    }
  }
  if (tuningController) {
    searchSignal.addEventListener('abort', clear, { once: true })
    arm()
  }
  return {
    get reserveMs() { return reserveMs },
    get tuningDeadline() { return startedAt + totalMs - reserveMs },
    totalDeadline: startedAt + totalMs, get tuningTimeout() { return tuningTimeout },
    get searchSignal() { return searchSignal }, validationSignal,
    // The caller must have settled its held-out panel. Only the tuning
    // deadline is reopened; both passes share the original total deadline.
    resumeTuningAfterAudit(allowSettledZeroReserve=false) {
      if (!evidenceDrivenReserve || !tuningController || validationSignal.aborted ||
          performance.now() >= startedAt + totalMs) return false
      if(!reserveMs)return allowSettledZeroReserve&&!searchSignal.aborted
      clear()
      reserveMs = 0
      tuningController = new AbortController()
      tuningTimeout = tuningController.signal
      searchSignal = AbortSignal.any([validationSignal, tuningTimeout])
      searchSignal.addEventListener('abort', clear, { once: true })
      arm()
      return !searchSignal.aborted
    },
    reconcileFinalistReserve(estimatedMs) {
      if (!reserveFinalist || !evidenceDrivenReserve || !Number.isFinite(estimatedMs) || estimatedMs < 0 ||
          searchSignal?.aborted || validationSignal.aborted) return false
      const next = Math.min(totalMs, Math.ceil(estimatedMs))
      if (next === reserveMs) return false
      reserveMs = next
      arm()
      return true
    },
    reserveForFinalists(estimatedMs) {
      if (!reserveFinalist || !Number.isFinite(estimatedMs) || estimatedMs <= reserveMs || searchSignal?.aborted || validationSignal.aborted) return false
      reserveMs = Math.min(totalMs, Math.ceil(estimatedMs))
      arm()
      return true
    },
  }
}

/** Reopen the same tuning budget only after a complete panel. Further
 * cycles require a strictly larger set of exact settled audit receipts;
 * cache-only reranking or unproductive work cannot repeat the handoff.
 * A validated staging panel can only reopen after its exact selection
 * receipts were durably sealed by the producer. The existing acquisition
 * and reserve admission policies price each optional action in runCycle. */
export async function recycleProgressiveAuditReserve(budget,state,runCycle){
  while(state.blockedByReserve&&state.panel?.status==='panel-observed'&&
      (state.stagingApproval?.status!=='validated'||hasSealedFinalistPanel(state))){
    const releasedReserveMs=budget.reserveMs
    // A completely settled rejected panel may be fully cached. The loop's
    // completion/approval checks and strictly new audit evidence guard apply
    // equally when no physical reserve was needed.
    if(!budget.resumeTuningAfterAudit(true))break
    let next
    try {
      next=await runCycle(state,{releasedReserveMs,remainingMs:Math.max(0,budget.tuningDeadline-performance.now())})
    } catch (error) {
      const internalTimeout=budget.tuningTimeout?.aborted&&error===budget.tuningTimeout.reason
      if(!internalTimeout)throw error
      // The local tuning deadline is an operational boundary, not a failed
      // request. Keep the last durable panel and expose the incomplete state
      // so the caller can report a timeout without discarding approval.
      return {...state,operationalTimeout:true}
    }
    const newAuditEvidence=next.settledAudits>state.settledAudits
    state=next
    if(!newAuditEvidence)break
  }
  return state
}

/** Check only producer bindings here; never trust caller-supplied quality
 * values. The caller must retrieve both exact rows from the canonical store
 * and apply the existing finalist policy before invoking the encoder. */
export function validateSelectionBindings(receipt, actual) {
  const fields=['sourceKey','measurementScope','auditScope','measurementVersion','searchVersion',
    'capabilityFingerprint','measurementFingerprint','candidateKey','commandFingerprint',
    'qualityProfile','grainPolicy','outputContainer','encoderPolicy','gpuId','targetCodec','sampleDurationSeconds','qualification','qualificationScope','calibrationFingerprint','qualificationObservationFingerprint','samplingPlanKey','qualificationTimingMode','recommendationTier','minimumSavingsFraction']
  if(receipt?.version!==1||!['independently-measured-relative-recommendation','calibrated-full-file-recommendation','audited-staging-recommendation'].includes(receipt.qualification))
    throw new Error('Unsupported selection receipt')
  if(Object.hasOwn(receipt,'grainRemoval')||Object.hasOwn(actual,'grainRemoval'))
    throw new Error('Retired GPU grain transform is not supported')
  for(const field of fields)if(receipt[field]!==actual[field])throw new Error('Stale selection binding: '+field)
  const plan=r=>[r?.independent,r?.positions,r?.windows?.map(w=>[w.startSeconds,w.durationSeconds]),r?.overlaps?.length]
  if(!actual.auditPlan?.independent||JSON.stringify(plan(receipt.auditPlan))!==JSON.stringify(plan(actual.auditPlan))||
      JSON.stringify(receipt.samplePositions)!==JSON.stringify(actual.samplePositions))
    throw new Error('Stale selection sampling or audit plan')
  for(const field of ['tuningResponseFingerprint','auditResponseFingerprint'])
    if(!/^[a-f0-9]{64}$/.test(receipt[field]??'')||receipt[field]!==actual[field])
      throw new Error('Missing or changed authoritative selection observation: '+field)
  return true
}

/** Canonical ordering is independent of JSON property insertion order.
 * The local producer stores the digest, not a duplicate measurement. */
/** Match the durable observation's stable decision and verification fields,
 * excluding run-local source-grain diagnostics compacted by the store. */
export function qualifiedObservationBinding(row){
  return [row.sampleResponseFingerprint,row.metricBasis,row.outputBytes,row.sampledDurationSeconds,
    row.encodingDurationMs,row.vmafMean,row.vmafP5,row.cambiMean,row.pooledStructuralVmaf,row.qualityWindows,
    row.grainDiagnostics?.map(w=>[w.sampleIndex,w.source.status,w.structural,w.source.sourceRemoved,w.source.signalledFrames]),
    ...(row.stratifiedPanelEvidence!==undefined?[row.stratifiedPanelEvidence]:[])]
}

export function qualifiedObservationFingerprint(audit,tuning){
  return optimStreamMeasurementKey(['qualified-observations-v1',...[audit,tuning].map(qualifiedObservationBinding)])
}

// A new timing replicate must never replace the observation behind an approval.
export function approvedAuditScope(panelScope,observationFingerprint,pinsTuning=false){
  return observationFingerprint===undefined?panelScope:
    optimStreamMeasurementKey([pinsTuning?'approved-audit-v2':'approved-audit-v1',panelScope,observationFingerprint])
}

export function approvedTuningScope(measurementScope,auditScope){
  return optimStreamMeasurementKey(['approved-tuning-v1',measurementScope,auditScope])
}

export function selectionApprovalBinding(receipt,{executionOnly=false}={}){
  if(Object.hasOwn(receipt,'grainRemoval'))throw new Error('Retired GPU grain transform is not supported')
  const streamSelection=receipt.streamSelection===undefined?undefined:{
    audio:receipt.streamSelection.audio,
    ...(receipt.streamSelection.originalLanguage!==undefined?{originalLanguage:receipt.streamSelection.originalLanguage}:{}),
    ...(receipt.streamSelection.audioIndexes!==undefined?{audioIndexes:receipt.streamSelection.audioIndexes}:{}),
    subtitle:receipt.streamSelection.subtitle,
    ...(receipt.streamSelection.subtitleLanguageWhitelist!==undefined?
      {subtitleLanguageWhitelist:receipt.streamSelection.subtitleLanguageWhitelist}:{}),
    ...(receipt.streamSelection.defaultSubtitle!==undefined?{defaultSubtitle:typeof receipt.streamSelection.defaultSubtitle==='object'?
      {language:receipt.streamSelection.defaultSubtitle.language,forced:receipt.streamSelection.defaultSubtitle.forced,
        hearingImpaired:receipt.streamSelection.defaultSubtitle.hearingImpaired,title:receipt.streamSelection.defaultSubtitle.title}:
      receipt.streamSelection.defaultSubtitle}:{}),
  }
  const audioConversions=receipt.audioConversions?.length?receipt.audioConversions.map(({sourceIndex,codec,bitrateKbps,channels})=>({sourceIndex,codec,bitrateKbps,channels})):undefined
  return ['optimstream-selected-approval-v1',...['version','sourceKey','measurementScope','auditScope',
    'measurementVersion','searchVersion','capabilityFingerprint','measurementFingerprint','commandFingerprint',
    'candidateKey','tuningResponseFingerprint','auditResponseFingerprint','qualityProfile','grainPolicy','outputContainer',
    'targetCodec','encoderPolicy','gpuId','sampleDurationSeconds','qualification','qualificationScope','calibrationFingerprint','qualificationObservationFingerprint']
    .map(k=>executionOnly&&(k==='searchVersion'||k==='qualificationScope')?null:receipt[k]??null),
    receipt.samplePositions,receipt.auditPlan.positions,receipt.auditPlan.windows.map(w=>[w.startSeconds,w.durationSeconds]),
    receipt.auditPlan.independent,receipt.auditPlan.overlaps,
    ...(receipt.samplingPlanKey!==undefined?[receipt.samplingPlanKey]:[]),
    ...(receipt.qualificationTimingMode!==undefined?[receipt.qualificationTimingMode]:[]),
    ...(receipt.recommendationTier!==undefined?[receipt.recommendationTier,receipt.minimumSavingsFraction]:[]),
    ...(streamSelection!==undefined||audioConversions!==undefined?[streamSelection??null,audioConversions??null]:[])]
}

/** Translate measured evidence using the same acceptance policy as search. */
export function evaluateFinalistMeasurement(policy, profile, maximumOutputBytesPerSecond, result) {
  if (!result) return { status: 'insufficient', reason: 'finalist-could-not-be-measured' }
  if (result.sampledSavingsRejections?.length) return { status: 'rejected', reason: 'sampled-projection-proven-no-savings',
    sampledSavingsRejection: result.sampledSavingsRejections[0] }
  const row = result.candidates[0]
  if (!row || row.incompleteMeasurement && !row.qualityRejectedReason && !row.playbackBlockers?.length) {
    return { status: 'insufficient', reason: 'no-comparable-audit-measurement' }
  }
  // Admission precedes relative ranking. A single low-quality finalist must
  // not become its own quality reference merely because no better row is in
  // the panel. Use the same authoritative measured recommendation policy as
  // discovery, replay, and engine nomination.
  if (!policy.createOptimStreamRecommendationAdmission(profile, maximumOutputBytesPerSecond)(row)) {
    return { status: 'rejected', reason: 'quality_threshold_unmet', measurement: row }
  }
  try {
    policy.selectMeasuredCandidate(profile, [row], maximumOutputBytesPerSecond)
    return { status: 'passed', measurement: row }
  } catch (error) {
    if (!(error instanceof policy.MeasuredQualityError)) throw error
    return { status: 'rejected', reason: error.decisionStatus, measurement: row }
  }
}

/** Predeclared evidence windows must not overlap tuning, previous audits, or each other. */
export function independentValidationPlan(measurement, durationMs, positions, windowSeconds, excluded) {
  const windows = measurement.planMeasuredSampleWindows(durationMs, positions, windowSeconds)
  const overlaps = []
  for (const [index, window] of windows.entries()) {
    for (const other of [...excluded, ...windows.slice(0, index).map((value, i) => ({ ...value, label: `validation-${i + 1}` }))]) {
      if (window.startSeconds < other.startSeconds + other.durationSeconds &&
          other.startSeconds < window.startSeconds + window.durationSeconds) overlaps.push({ windowIndex: index, with: other.label })
    }
  }
  return { positions, windows, overlaps, independent: overlaps.length === 0 }
}

/** Choose one holdout before any comparison arm is scored. If the preferred
 * panel overlaps either tuning scheme, allocate equal-length windows in the
 * remaining gaps using only temporal geometry, never measured quality. */
export function independentComparisonPlan(measurement, durationMs, positions, windowSeconds, excluded) {
  const preferred = independentValidationPlan(measurement, durationMs, positions, windowSeconds, excluded)
  if (preferred.independent) return preferred
  const duration = durationMs / 1000
  const length = preferred.windows[0].durationSeconds
  const margin = Number.EPSILON * Math.max(1, duration) * 8
  const slot = length + 2 * margin
  const gaps = []
  let end = 0
  for (const window of [...excluded].sort((a, b) => a.startSeconds - b.startSeconds)) {
    if (window.startSeconds > end) gaps.push({ start: end, end: window.startSeconds })
    end = Math.max(end, window.startSeconds + window.durationSeconds)
  }
  if (end < duration) gaps.push({ start: end, end: duration })
  const selected = []
  for (let i = 0; i < positions.length; i++) {
    gaps.sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start)
    const gap = gaps.shift()
    if (!gap || gap.end - gap.start < slot) return preferred
    // Place a centered grid slot, retaining the maximum remaining capacity.
    const count = Math.floor((gap.end - gap.start) / slot)
    const start = gap.start + ((gap.end - gap.start) - count * slot) / 2 + Math.floor((count - 1) / 2) * slot
    selected.push((start + slot / 2) / duration)
    if (start > gap.start) gaps.push({ start: gap.start, end: start })
    if (start + slot < gap.end) gaps.push({ start: start + slot, end: gap.end })
  }
  const plan = independentValidationPlan(measurement, durationMs, selected.sort((a, b) => a - b), windowSeconds, excluded)
  return plan.independent ? plan : preferred
}

/** Current discoveries use the next frozen plan identity. A selected receipt
 * may address only its exact prior or current identity, never a new draw. */
export function resolveFrozenSamplingPlanIdentity({sourceKey,measurementFingerprint,measurementVersion,durationMs,samplePositions,sampleDurationSeconds,outputWindows},selectionKey){
  const keyFor=version=>optimStreamMeasurementKey([`frozen-stratified-content-panel-v${version}`,sourceKey,measurementFingerprint,
    measurementVersion,durationMs,samplePositions,sampleDurationSeconds,outputWindows])
  const key=keyFor(2),legacyKey=keyFor(1)
  if(selectionKey===undefined)return {key,version:2,legacyKey}
  if(selectionKey===key)return {key,version:2}
  if(selectionKey===legacyKey)return {key:legacyKey,version:1}
  throw new Error('Stale selection sampling plan identity')
}

/** The unrevealed order does not change already observed initial windows or
 * their weights. Preserve the existing initial measurement scope exactly. */
export function weightedTuningMeasurementScope(nativeMeasurementScope,contentSampling){
  const initialStrata=contentSampling.strata.map(({revealOrder,...stratum})=>stratum)
  return optimStreamMeasurementKey([nativeMeasurementScope,'stratified-tuning-v1',contentSampling.candidateWindows,initialStrata])
}

/** Validate the frozen randomized sampling design before using cached
 * measurements or permitting selected execution. The finite population
 * and its initial inclusion probabilities are part of the measurement identity. */
export function validateFrozenSamplingPlan(plan,{version,durationSeconds,count,poolCount,auditCount,reservedOutputWindows}){
  const fail=()=>{throw new Error('Invalid frozen content sampling plan')}
  const validWindow=w=>w&&Number.isFinite(w.startSeconds)&&w.startSeconds>=0&&
    Number.isFinite(w.durationSeconds)&&w.durationSeconds>0&&w.startSeconds+w.durationSeconds<=durationSeconds
  const sameWindow=(a,b)=>a?.startSeconds===b?.startSeconds&&a?.durationSeconds===b?.durationSeconds
  const panel=plan?.contentSampling,audit=plan?.auditPlan,pool=panel?.candidateWindows,strata=panel?.strata
  if(![1,2].includes(version)||plan?.version!==version||!Array.isArray(plan.windows)||plan.windows.length!==count||
    (version===1?!!panel&&Object.hasOwn(panel,'revealOrderOrigin'):!['before-initial-scoring','historical-plan-upgrade'].includes(panel?.revealOrderOrigin))||
    panel?.probabilitySampling!==true||panel.featureVersion!==1||panel.inferenceTarget!=='declared-finite-panel'||
    !Array.isArray(pool)||pool.length!==poolCount||!Array.isArray(strata)||strata.length!==count||
    audit?.independent!==true||audit.overlaps?.length!==0||
    !Array.isArray(audit.windows)||audit.windows.length!==auditCount||!Array.isArray(audit.positions)||audit.positions.length!==auditCount||
    !Array.from(audit.positions).every(p=>Number.isFinite(p)&&p>=0&&p<=1))fail()
  const windows=[...pool,...audit.windows,...reservedOutputWindows].sort((a,b)=>a.startSeconds-b.startSeconds)
  if(!windows.every(validWindow)||windows.some((w,i)=>i>0&&w.startSeconds<windows[i-1].startSeconds+windows[i-1].durationSeconds))fail()
  const members=new Set()
  for(const [i,s] of strata.entries()){
    if(!Array.isArray(s.members)||!s.members.length||!s.members.includes(s.selected)||!s.members.includes(s.medoid)||
      s.inclusionProbability!==1/s.members.length||!sameWindow(plan.windows[i],pool[s.selected]))fail()
    for(const index of s.members){
      if(!Number.isSafeInteger(index)||index<0||index>=pool.length||members.has(index))fail()
      members.add(index)
    }
    if(version===1?Object.hasOwn(s,'revealOrder'):
      !Array.isArray(s.revealOrder)||s.revealOrder.length!==s.members.length||s.revealOrder[0]!==s.selected||
      new Set(s.revealOrder).size!==s.members.length||!Array.from(s.revealOrder).every(index=>s.members.includes(index)))fail()
  }
  if(members.size!==pool.length)fail()
  const descriptor=plan.sourceContent
  if(descriptor?.version!==1||typeof descriptor.contract!=='string'||!descriptor.contract||
    !Array.isArray(descriptor.values)||descriptor.values.length!==6||
    !Array.from(descriptor.values).every(v=>Number.isFinite(v)&&v>=0&&v<=1))fail()
  return plan
}

function shuffleFrozenOrder(entries,draw,error){
  for(let i=entries.length-1;i>0;i--){
    const j=draw(i+1)
    if(!Number.isSafeInteger(j)||j<0||j>i)throw new Error(error)
    ;[entries[i],entries[j]]=[entries[j],entries[i]]
  }
  return entries
}

/** Keep the already uniformly selected first member. Randomize only unseen
 * members, without candidate outcomes; the old plan remains unchanged. */
export function freezeSamplingRevealOrder(plan,contract,draw,origin){
  validateFrozenSamplingPlan(plan,{...contract,version:1})
  const strata=plan.contentSampling.strata.map(s=>({...s,revealOrder:[s.selected,
    ...shuffleFrozenOrder(s.members.filter(index=>index!==s.selected),draw,'Invalid stratum random draw')]}))
  return validateFrozenSamplingPlan({...plan,version:2,
    contentSampling:{...plan.contentSampling,strata,revealOrderOrigin:origin}},{...contract,version:2})
}

/** Freeze a uniformly randomized order of the already reserved blocks.
 * Replay may supply the original ordered windows but cannot change the
 * declared panel membership, positions, or qualification scope. */
export function orderIndependentAuditPlan(plan,draw,replayWindows){
  if(!plan?.independent)return plan
  if(!Array.isArray(plan.windows)||!plan.windows.length||plan.positions?.length!==plan.windows.length)
    throw new Error('Invalid independent audit plan')
  const entries=plan.windows.map((window,index)=>({window,position:plan.positions[index]}))
  if(replayWindows!==undefined){
    if(!Array.isArray(replayWindows)||replayWindows.length!==entries.length)
      throw new Error('Replay audit order differs from reserved panel')
    const unused=[...entries]
    const ordered=replayWindows.map(window=>{
      const index=unused.findIndex(row=>row.window.startSeconds===window.startSeconds&&row.window.durationSeconds===window.durationSeconds)
      if(index<0)throw new Error('Replay audit order differs from reserved panel')
      return unused.splice(index,1)[0]
    })
    return {...plan,windows:ordered.map(row=>row.window),positions:ordered.map(row=>row.position)}
  }
  shuffleFrozenOrder(entries,draw,'Invalid audit random draw')
  return {...plan,windows:entries.map(row=>row.window),positions:entries.map(row=>row.position)}
}

export function isAbortFrom(error, signal) {
  return signal.aborted && (error === signal.reason || error?.name === 'AbortError' || error?.name === 'TimeoutError')
}

function auditCoordinate(candidate) {
  const { encoder, preset, quality, gpuId, measuredRateControlMode, measuredTargetRateKbps, measuredBitDepth, measuredEncoderControl } = candidate
  return { encoder, preset, quality, gpuId, measuredRateControlMode, ...(measuredTargetRateKbps === undefined ? {} : { measuredTargetRateKbps }), measuredBitDepth, measuredEncoderControl }
}

/** Fixed audit panel, canonical order; insufficient evidence never promotes a lower rank. */
export async function auditRankedFinalists(ranked, signal, measureOne) {
  const observations = []
  for (const candidate of ranked) {
    if (signal.aborted) return { status: 'insufficient-validation', reason: 'search-deadline', observations }
    let result
    try {
      result = await measureOne(candidate)
    } catch (error) {
      if (!isAbortFrom(error, signal)) throw error
      return { status: 'insufficient-validation', reason: 'search-deadline', observations }
    }
    if (signal.aborted) return { status: 'insufficient-validation', reason: 'search-deadline', observations }
    observations.push({ candidate: auditCoordinate(candidate), ...result })
    if (result.status === 'passed') return { status: 'validated', winner: result.measurement, observations }
    if (result.status !== 'rejected') return { status: 'insufficient-validation', reason: result.reason, observations }
  }
  return { status: 'no-audited-qualifier', observations }
}

/** One held-out measurement panel per input. Identical encoding coordinates
 * share measured evidence across roles and subsequent publication audits.
 * Diagnostic scores are not publication approval. */
export function createIndependentFinalistPanel(signal, measureOne) {
  const cache = new Map()
  const measure = candidate => {
    const key = candidateEncodingKey(candidate)
    if (!cache.has(key)) {
      signal.throwIfAborted()
      cache.set(key, Promise.resolve(measureOne(candidate)))
    }
    return cache.get(key)
  }
  const auditChoices = async (choices, tuningCandidates) => {
    const byKey = new Map(tuningCandidates.map(row => [candidateEncodingKey(row), row]))
    const observations = []
    for (const choice of choices) {
      if (signal.aborted) break
      const candidate = byKey.get(candidateEncodingKey(choice.candidate))
      if (!candidate) throw new Error('Profile finalist lacks tuning evidence')
      let result
      try {
        result = await measure(candidate)
      } catch (error) {
        if (!isAbortFrom(error, signal)) throw error
        break
      }
      if (signal.aborted) break
      const row = result?.candidates[0]
      if (result?.sampledSavingsRejections?.length) {
        observations.push({ ...choice, status: 'rejected', reason: 'sampled-projection-proven-no-savings' })
      } else if (!row || row.incompleteMeasurement) {
        observations.push({ ...choice, status: 'insufficient', reason: row?.qualityRejectedReason ?? 'no-comparable-audit-measurement' })
      } else if (row.qualityRejectedReason || row.playbackBlockers?.length) {
        observations.push({ ...choice, status: 'rejected', reason: row.qualityRejectedReason ?? row.playbackBlockers.join('; '), measurement: row })
      } else {
        if (candidateEncodingKey(row) !== candidateEncodingKey(candidate)) throw new Error('Finalist observation coordinate mismatch')
        if (!sameOptimizationMetricContract(candidate.metricBasis, row.metricBasis))
          throw new Error('Finalist observation metric contract mismatch')
        observations.push({ ...choice, status: 'observed', measurement: row })
      }
    }
    return { status: observations.length === choices.length && observations.every(row => row.status !== 'insufficient')
      ? 'panel-observed' : 'panel-incomplete', observations }
  }
  // An incomplete comparison is authoritative: only a completed panel with no
  // qualifier permits a ranked audit. Reuse the same coordinate measurements.
  const qualify = async (policy, profile, cap, economics, diagnostics, ranked) => {
    const outcome = diagnostics ? selectIndependentPanelFinalist(policy, profile, cap, economics, diagnostics) : undefined
    if (outcome && outcome.status !== 'no-audited-qualifier') return outcome
    const candidates = ranked()
    if (candidates === undefined) return undefined
    return auditRankedFinalists(candidates, signal, async candidate =>
      evaluateFinalistMeasurement(policy, profile, cap, await measure(candidate)))
  }
  const auditProfiles = async (policy, cap, economics, tuningCandidates, choices) => {
    const panel = await auditChoices(choices, tuningCandidates)
    const heldOutChoices = policy.inBudgetOptimStreamChoices(panel.observations.flatMap(row =>
      row.status === 'observed' ? [row.measurement] : []), cap, economics)
    return { panel, heldOutChoices }
  }
  /** Reuse the existing panel; only utility-selected coordinates are audited.
   * Complete panel evidence is not yet sequential qualification. */
  const auditRecommendationSet = async (tuningCandidates, tuningSet, options) => {
    if (!tuningSet?.keys.length) return { status: 'no-observed-recommendations', observations: [], recommendations: [] }
    const byKey = new Map(tuningCandidates.map(row => [candidateEncodingKey(row), row]))
    const choices = tuningSet.keys.map(key => {
      const candidate = byKey.get(key)
      if (!candidate) throw new Error('Recommendation finalist lacks tuning evidence')
      return { candidate }
    })
    const panel = await auditChoices(choices, tuningCandidates)
    if (panel.status !== 'panel-observed') return { ...panel, recommendations: [] }
    const rows = panel.observations.flatMap(row => row.status === 'observed' ? [row.measurement] : [])
    const set = measuredRecommendationSet(rows, { ...options,
      effortReference: tuningSet.effortReference, includeEffort: tuningSet.axes.includes('encode-effort') })
    if (!set) return { ...panel, status: 'panel-incomplete', recommendations: [] }
    const audited = new Map(rows.map(row => [candidateEncodingKey(row), row]))
    return { ...panel, set, recommendations: set.keys.map(key => audited.get(key)),
      qualification: 'independent-panel-measured' }
  }
  return { measure, auditChoices, auditProfiles, auditRecommendationSet, qualify }
}


/** Select from the common held-out panel, not from tuning order. An
 * incomplete panel cannot establish a relative winner among its finalists.
 * Definitive rejections may be excluded; no unmeasured row is promoted. */
export function selectIndependentPanelFinalist(policy, profile, cap, economics, panel) {
  const observations = panel.observations.map(row => {
    const result = row.status === 'observed'
      ? evaluateFinalistMeasurement(policy, profile, cap, { candidates: [row.measurement] })
      : { status: row.status, reason: row.reason, ...(row.measurement ? { measurement: row.measurement } : {}) }
    return { candidate: auditCoordinate(row.candidate), ...result }
  })
  if (panel.status !== 'panel-observed' || observations.some(row => row.status === 'insufficient')) {
    return { status: 'insufficient-validation', reason: 'independent-profile-panel-incomplete', observations }
  }
  const eligible = observations.filter(row => row.status === 'passed').map(row => row.measurement)
  if (!eligible.length) return { status: 'no-audited-qualifier', observations }
  try {
    // Independent evidence is authoritative for finalist choice. Practical
    // equivalence belongs to the calibrated recommendation projection and is
    // never an implicit release gate here.
    const winner = policy.selectMeasuredCandidate(profile, eligible, cap, economics)
    return { status: 'validated', winner, observations }
  } catch (error) {
    if (!(error instanceof policy.MeasuredQualityError)) throw error
    return { status: 'no-audited-qualifier', observations }
  }
}

/** Visit frozen finalists on common, predeclared, disjoint temporal blocks.
 * Only completed common prefixes are comparable. Temporal disjointness is
 * not statistical independence; these diagnostics cannot authorize export. */

/** One run-local receipt owner for reserved audit blocks. Retain complete
 * frame vectors for exact pooling; no disk-cache summary can replace them.
 * Incomplete or unpoolable attempts must not poison later retries. */
export function createProgressiveAuditReceiptCache(measureBlock, readBlock, poolBlocks) {
  const receipts=new Map(),prefixes=new Map(),cacheMisses=new Set()
  const rejected=row=>Boolean(row?.qualityRejectedReason||row?.playbackBlockers?.length)
  const usable=(result,candidate)=>{
    const row=result?.candidate
    return Boolean(row&&candidateEncodingKey(row)===candidateEncodingKey(candidate)&&
      (rejected(row)||(!row.incompleteMeasurement&&result.sample&&!result.sample.screeningOnly&&
        (!poolBlocks||poolBlocks([result])))))
  }
  const readPersisted=async(candidate,index,signal,key)=>{
    if(cacheMisses.has(key)||!readBlock)return undefined
    signal?.throwIfAborted?.()
    const previous=await readBlock(candidate,index,signal)
    if(previous&&usable(previous.result,candidate)&&!rejected(previous.result.candidate))
      return {...previous,reused:true,persisted:true}
    cacheMisses.add(key)
  }
  return {
    async hydratePrefix(candidate,blockCount,signal){
      if(!readBlock)return
      const coordinate=candidateEncodingKey(candidate)
      for(let index=0;index<blockCount;index++){
        const key=JSON.stringify([coordinate,index]),existing=receipts.get(key)
        if(!existing&&cacheMisses.has(key))break
        const entry=existing??{index,pending:readPersisted(candidate,index,signal,key)}
        if(!existing)receipts.set(key,entry)
        try{
          const receipt=await entry.pending
          // Newly restored receipts and already settled entries have passed
          // the canonical admission check. Only an in-flight existing entry
          // may still need validation; do not repeatedly pool accepted frames.
          if(!receipt?.result||rejected(receipt.result.candidate)||
              (existing&&!entry.receipt&&!usable(receipt.result,candidate))){
            if(!existing&&receipts.get(key)===entry)receipts.delete(key)
            break
          }
          if(!existing){
            entry.receipt=receipt
            prefixes.delete(coordinate)
          }
        }catch(error){
          if(!existing&&receipts.get(key)===entry)receipts.delete(key)
          throw error
        }
      }
    },
    hasPersistedExposure(){
      for(const entry of receipts.values())if(entry.receipt?.persisted)return true
      return false
    },
    async measure(candidate,index,signal){
      const coordinate=candidateEncodingKey(candidate),key=JSON.stringify([coordinate,index])
      if(receipts.has(key)){
        const entry=receipts.get(key)
        const receipt=await entry.pending
        if(receipt)return {...receipt,reused:true}
        if(receipts.get(key)===entry)receipts.delete(key)
        return this.measure(candidate,index,signal)
      }
      const pending=(async()=>{
        signal?.throwIfAborted?.()
        const previous=await readPersisted(candidate,index,signal,key)
        if(previous)return previous
        const started=performance.now()
        const result=await measureBlock(candidate,index,signal)
        return {result,elapsedMs:performance.now()-started,reused:false}
      })()
      const entry={index,pending}
      receipts.set(key,entry)
      try{
        const receipt=await pending
        if(!usable(receipt.result,candidate))receipts.delete(key)
        else {
          entry.receipt=receipt
          prefixes.delete(coordinate)
        }
        return receipt
      }catch(error){receipts.delete(key);throw error}
    },
    settledCount(){
      let count=0
      for(const entry of receipts.values())if(entry.receipt)count++
      return count
    },
    completedTimings(){
      const timings=[]
      for(const entry of receipts.values()){
        const receipt=entry.receipt,row=receipt?.result?.candidate
        if(!receipt?.result?.sample||!row||row.qualityRejectedReason||row.playbackBlockers?.length||row.incompleteMeasurement||
          !Number.isFinite(receipt.elapsedMs)||receipt.elapsedMs<=0)continue
        timings.push({candidate:row,block:entry.index,elapsedMs:receipt.elapsedMs})
      }
      return timings
    },
    /** The cache owns frame receipts and derives only contiguous pooled
     * prefixes. A missing block cannot be replaced by a later block. */
    progress(candidate,blockCount,poolBlocks){
      if(!Number.isSafeInteger(blockCount)||blockCount<0)throw new Error('Invalid audit block count')
      const coordinate=candidateEncodingKey(candidate),cached=prefixes.get(coordinate)
      if(cached?.blockCount===blockCount&&cached.poolBlocks===poolBlocks)return {...cached.progress}
      const blocks=[]
      let elapsedMs=0,paidElapsedMs=0,persistedBlocks=0,rejected=false
      for(let index=0;index<blockCount;index++){
        const receipt=receipts.get(JSON.stringify([coordinate,index]))?.receipt
        if(!receipt)break
        const row=receipt.result.candidate
        if(row.qualityRejectedReason||row.playbackBlockers?.length){rejected=true;break}
        blocks.push(receipt.result)
        elapsedMs+=receipt.elapsedMs
        if(receipt.persisted)persistedBlocks++
        else paidElapsedMs+=receipt.elapsedMs
      }
      const pooled=blocks.length?poolBlocks(blocks):undefined
      const progress={nextBlock:blocks.length,pooled,elapsedMs,paidElapsedMs,persistedBlocks,rejected,complete:!rejected&&blocks.length===blockCount&&(blocks.length===0||Boolean(pooled)),
        usable:blocks.length===0||Boolean(pooled)}
      if(blocks.length||rejected)prefixes.set(coordinate,{blockCount,poolBlocks,progress})
      return {...progress}
    },
  }
}

/** All actions in this matched prefix are required. Choose a pair only
 * when compatible timing evidence (or an explicit cold GPU-overlap trial)
 * predicts less elapsed time than serial execution. The shared stage
 * scheduler, not this estimate, owns resource admission. */
export function chooseProgressiveAuditBatch(pending,{price,history,remainingSeconds=Infinity,pipelinedPairs=false}){
  const first=pending[0]
  if(!first)return []
  const a=price(first)
  if(!Number.isFinite(a)||a<=0)return [first]
  let best
  for(const other of pending.slice(1)){
    const b=price(other)
    if(!Number.isFinite(b)||b<=0)continue
    const devices=[first.candidate.gpuId??null,other.candidate.gpuId??null].sort()
    if(devices.every(d=>d===null)||(!pipelinedPairs&&(devices.includes(null)||devices[0]===devices[1])))continue
    const key=JSON.stringify(devices),samples=history.get(key)??[]
    if(!samples.length&&devices.includes(null))continue
    const estimate=estimateConcurrentBatchCost(a,b,samples)
    if(!estimate||!(estimate.costSeconds<a+b)||estimate.costSeconds>remainingSeconds)continue
    // A speculative overlap trial must fit even if serialized.
    if(!samples.length&&a+b>remainingSeconds)continue
    const gain=a+b-estimate.costSeconds
    if(!best||gain>best.gain)best={other,gain,key,...estimate,predictedMaxMs:Math.max(a,b)*1000}
  }
  return best?[first,best.other]:[first]
}

/** A cold audit block launches its own encode/scoring pipeline. Charge at
 * least one measured tuning window's time until a compatible audit block
 * supplies a direct timing; shorter media does not remove launch overhead. */
export function coldAuditBlockSeconds(probeMs, tuningWindows, auditWindowSeconds) {
  if (!Number.isFinite(probeMs) || probeMs <= 0 || !tuningWindows.length ||
      tuningWindows.some(window => !Number.isFinite(window.durationSeconds) || window.durationSeconds <= 0) ||
      !Number.isFinite(auditWindowSeconds) || auditWindowSeconds <= 0) return undefined
  const tuningSeconds = tuningWindows.reduce((sum, window) => sum + window.durationSeconds, 0)
  return probeMs / 1000 * Math.max(1 / tuningWindows.length, auditWindowSeconds / tuningSeconds)
}

// A block must close across the entire pool before the next one can start.
// Charge serial cost for speculative overlap until a matching batch was timed.
export function planProgressiveReserve(roles,windows,{price,history,pipelinedPairs,coldPreparationMs,replacements=[]}){
  const unique=[...new Map(roles.map(role=>[role.key,role])).values()]
  const nomineeCount=unique.length
  const nominated=new Set(unique.map(role=>role.key))
  const recourse=[...new Map(replacements.filter(role=>!nominated.has(role.key)).map(role=>[role.key,role])).values()]
  let elapsed=0,blocks=0,pairs=0
  for(const [block,window] of windows.entries()){
    let pending=unique.filter(role=>role.nextBlock<=block).map(role=>({...role,block,window}))
    blocks+=pending.length
    for(const action of pending){
      action.seconds=price(action)
      if(!Number.isFinite(action.seconds)||action.seconds<=0)return {status:'unpriced-finalist',nomineeCount}
    }
    while(pending.length){
      const batch=history?chooseProgressiveAuditBatch(pending,{price:a=>a.seconds,history,pipelinedPairs}):[pending[0]]
      const [a,b]=batch
      const estimate=b&&estimateConcurrentBatchCost(a.seconds,b.seconds,
        history.get(JSON.stringify(batch.map(x=>x.candidate.gpuId??null).sort()))??[])
      if(estimate?.samples){elapsed+=estimate.costSeconds;pairs++}
      else elapsed+=a.seconds+(b?.seconds??0)
      pending=pending.filter(action=>!batch.includes(action))
    }
  }
  // Audit feedback may admit a replacement at the final prefix. Reserve
  // its entire catch-up before tuning can consume that time. Unlike a frozen
  // prefix batch, the order of those replacements is not known, so do not
  // assume overlap. Reserve work only; this does not nominate or score them.
  let replacementBlocks=0
  for(const role of recourse) for(const [block,window] of windows.entries()){
    if(role.nextBlock>block)continue
    const seconds=price({...role,block,window})
    if(!Number.isFinite(seconds)||seconds<=0)return {status:'unpriced-finalist',nomineeCount,replacementCount:recourse.length}
    replacementBlocks++
    elapsed+=seconds
  }
  blocks+=replacementBlocks
  return {status:blocks?'eligible-finalists':'no-eligible-finalist',nomineeCount,blocks,pairs,
    ...(recourse.length?{replacementCount:recourse.length,replacementBlocks}:{}),
    reserveMs:blocks?Math.ceil(coldPreparationMs+elapsed*1000):0}
}

/** The first ordinary independent panel is actionable evidence, not a
 * convergence claim. A priced committed panel with pending blocks takes
 * precedence over another speculative coordinate. Subsequent acquisition
 * uses the existing completed-panel reentry authority. */
export function initialIndependentPanelHandoff({stagingDiscovery,evidenceDrivenReserve,reenteringAfterPanel,
  panel,auditPlan,remainingMs,validationAborted}) {
  if(!stagingDiscovery||!evidenceDrivenReserve||validationAborted||auditPlan?.independent!==true||
    !auditPlan.windows?.length||!panel?.tuningSet?.keys?.length||!(remainingMs>0))return false
  // Without a deadline, eligibility is independent of prospective cost.
  // Only a genuinely pending canonical audit may trigger a repeated handoff.
  if(remainingMs===Infinity&&panel.pendingWork)return true
  if(reenteringAfterPanel||!panel.roles?.length)return false
  const fullyCached=panel.plan?.status==='no-eligible-finalist'&&panel.plan.blocks===0&&panel.plan.reserveMs===0&&
    panel.roles.every(role=>role.nextBlock===auditPlan.windows.length)
  return fullyCached||Boolean(panel.plan?.status==='eligible-finalists'&&panel.plan.blocks>0&&
    Number.isFinite(panel.plan.reserveMs)&&panel.plan.reserveMs>0&&panel.plan.reserveMs<=remainingMs)
}

/** Commit the existing immutable selection approval identities atomically.
 * The caller has already verified all exact observation pins. Do not admit
 * partial receipt sets or trust a write without readback. */
export async function persistQualifiedSelectionApprovals(store,approval,receipts,onSealed=undefined){
  const keys=approval?.keys
  if(approval?.status!=='validated'||!Array.isArray(keys)||!keys.length||
      receipts.length!==keys.length||new Set(receipts.map(row=>row.candidateKey)).size!==keys.length||
      !keys.every(key=>receipts.some(row=>row.candidateKey===key)))return []
  const identities=await store.recordSelectionApprovals(receipts)
  for(const [index,identity] of identities.entries()){
    const persisted=await store.readSelectionApproval(identity)
    if(!persisted||JSON.stringify(selectionApprovalBinding(persisted))!==JSON.stringify(selectionApprovalBinding(receipts[index])))
      throw new Error('Selected approval persistence could not be verified')
  }
  await onSealed?.(receipts)
  return receipts
}
/** The producer must already have persisted and read back these receipts.
 * Check correspondence here; this does not itself create authorization. */
export function hasSealedFinalistPanel(state) {
  const keys=state?.stagingApproval?.keys
  const receipts=state?.sealedReceipts
  return state?.stagingApproval?.status==='validated'&&Array.isArray(keys)&&keys.length>0&&
    Array.isArray(state.panel?.set?.keys)&&state.panel.set.keys.length===keys.length&&keys.every(key=>state.panel.set.keys.includes(key))&&
    Array.isArray(receipts)&&receipts.length===keys.length&&new Set(keys).size===keys.length&&
    new Set(receipts.map(receipt=>receipt.candidateKey)).size===keys.length&&
    keys.every(key=>receipts.some(receipt=>receipt.candidateKey===key))
}

/** Re-select from the union of already independently qualified candidates.
 * Every selected row retains its exact producer receipt; a changed quality
 * anchor or speed role is decided by the existing selector, not a signed
 * hypervolume comparison across different anchors. No new sample is implied. */
export function selectSealedFinalistUnion(previous,next,options) {
  if(!hasSealedFinalistPanel(previous)||!hasSealedFinalistPanel(next))return undefined
  const old=previous.panel?.set, replacement=next.panel?.set
  if(!old||!replacement||!Array.isArray(old.axes)||!Array.isArray(replacement.axes)||
      previous.stagingApproval.scope!==next.stagingApproval.scope)return undefined
  const threeAxes=set=>JSON.stringify(set.axes)===JSON.stringify(['mean','p5','savings'])&&
    JSON.stringify(set.utilityAxes)===JSON.stringify(recommendationUtilityAxes())&&set.effortReference===undefined
  const fourAxes=set=>JSON.stringify(set.axes)===JSON.stringify(['mean','p5','savings','encode-effort'])&&
    Number.isFinite(set.effortReference)&&set.effortReference>0&&
    JSON.stringify(set.utilityAxes)===JSON.stringify(recommendationUtilityAxes(set.effortReference))
  // Reproject measured coordinates under the retained reference. Bounds
  // computed with a different observed extent are never compared.
  const sameProjection=threeAxes(old)&&threeAxes(replacement)||fourAxes(old)&&fourAxes(replacement)
  // A first panel can lack an observed effort projection. A fully qualified
  // successor may add that axis only while retaining every prior coordinate.
  // This is not a comparison of the old and new hypervolume magnitudes.
  const addsEffort=threeAxes(old)&&fourAxes(replacement)
  const effortMatured=addsEffort&&replacement.keys.length>old.keys.length&&old.keys.every(key=>replacement.keys.includes(key))
  const roleMatured=previous.sealedReceipts.length===1&&previous.sealedReceipts[0].recommendationTier==='space-saver'&&
    next.sealedReceipts.some(receipt=>receipt.recommendationTier===undefined)
  if(!sameProjection&&!effortMatured&&!(roleMatured&&addsEffort))return undefined
  // Audit scope itself is a per-coordinate observation pin. The other
  // producer fields below define the shared comparison contract.
  const common=['sourceKey','measurementScope','measurementVersion','searchVersion','capabilityFingerprint',
    'measurementFingerprint','qualityProfile','grainPolicy','outputContainer','encoderPolicy','gpuId',
    'targetCodec','sampleDurationSeconds','qualification','qualificationScope','calibrationFingerprint',
    'samplingPlanKey','qualificationTimingMode','samplePositions','auditPlan']
  const contract=receipt=>JSON.stringify(common.map(field=>receipt[field]))
  const expected=contract(previous.sealedReceipts[0])
  const basis=previous.panel.recommendations?.[0]?.metricBasis
  const rows=new Map(),receipts=new Map()
  for(const state of [previous,next]){
    const rowKeys=new Set()
    for(const row of state.panel.recommendations??[]){
      const key=candidateEncodingKey(row)
      const receipt=state.sealedReceipts.find(value=>value.candidateKey===key)
      if(!receipt||contract(receipt)!==expected||
          ((basis||row.metricBasis)&&!sameOptimizationMetricContract(basis,row.metricBasis))||
          row.sampleResponseFingerprint!==receipt.auditResponseFingerprint)return undefined
      const existing=receipts.get(key)
      if(existing&&JSON.stringify(existing)!==JSON.stringify(receipt))return undefined
      if(existing&&
          JSON.stringify(qualifiedObservationBinding(rows.get(key)))!==JSON.stringify(qualifiedObservationBinding(row)))return undefined
      if(rowKeys.has(key))return undefined
      rowKeys.add(key)
      rows.set(key,row)
      receipts.set(key,existing??receipt)
    }
    if(state.sealedReceipts.some(receipt=>!rowKeys.has(receipt.candidateKey)))return undefined
  }
  // The exact producer receipt, not a later dynamic tuning projection, owns the role.
  const sealedTier=row=>{
    const receipt=receipts.get(candidateEncodingKey(row))
    return receipt?receipt.recommendationTier==='space-saver'?'space-saver':'high':undefined
  }
  if(effortMatured&&!roleMatured){
    // The successor is already selected by the canonical measured selector.
    // Require its materiality/role contract and real comparable effort, not a
    // second selector or threshold over small timing differences.
    if(replacement.evidence!=='measured-domain-only'||replacement.optimalityCertified!==false||
        !replacement.qualityAnchorKeys?.includes(replacement.keys[0])||
        !replacement.axes?.includes('encode-effort')||
        (replacement.fastestObservedSampleKey!==undefined&&(!replacement.keys.includes(replacement.fastestObservedSampleKey)||replacement.fastestEvidence!=='comparable-measured-sample-effort'))||
        (replacement.balancedKey!==undefined&&!replacement.keys.includes(replacement.balancedKey))||
        (replacement.spaceSaverKey!==undefined&&!replacement.keys.includes(replacement.spaceSaverKey))||
        replacement.keys.some(key=>{
          const row=rows.get(key)
          if(!row||!receipts.has(key)||!sameOptimizationMetricContract(basis,row.metricBasis)||
             !isFeasibleAnchoredRecommendation(row,{...options,recommendationTier:sealedTier}))return true
          const effort=recommendationEncodeEffort(row)
          return !Number.isFinite(effort)||effort<=0
        }))return undefined
    return {set:replacement,recommendations:replacement.keys.map(key=>rows.get(key)),sealedReceipts:replacement.keys.map(key=>receipts.get(key))}
  }
  const {effortReference}=addsEffort?replacement:old
  const set=measuredRecommendationSet([...rows.values()],{...options,recommendationTier:sealedTier,
    effortReference,includeEffort:fourAxes(replacement),
    // Existing feasible cardinality subsets remain candidates of the same
    // canonical selector when protected roles and axes still permit them.
    preferredKeysByCardinality:old.bounds?.map(bound=>bound.keys)})
  if(!set?.keys.length||JSON.stringify(set.axes)!==JSON.stringify(replacement.axes)||
      JSON.stringify(set.utilityAxes)!==JSON.stringify(recommendationUtilityAxes(effortReference))||
      JSON.stringify(replacement.utilityAxes)!==JSON.stringify(recommendationUtilityAxes(effortReference))||set.effortReference!==effortReference||
      roleMatured&&!set.qualityAnchorKeys.length||set.keys.some(key=>!receipts.has(key)))return undefined
  return {set,recommendations:set.keys.map(key=>rows.get(key)),sealedReceipts:set.keys.map(key=>receipts.get(key))}
}
/** A later incomplete optional panel does not overwrite the last sealed,
 * complete and independently admitted panel or its frozen denominator. */
export function retainCompletedFinalistPanel(previous,next,plannedBlocks) {
  const complete=result=>result?.panel?.status==='panel-observed'&&
    result.panel.prefixes?.at(-1)?.blocks===plannedBlocks
  // A sealed prior is only replaceable by a canonical union selected by the caller.
  if(complete(previous)&&hasSealedFinalistPanel(previous))
    return {...previous,retainedCompletedPanel:true}
  if(complete(previous)&&previous.panel.recommendations?.length&&!complete(next))
    return {...previous,retainedCompletedPanel:true}
  return next
}

/** Admit the already selected next physical action without repricing its value.
 * An unidentified cost can use the engine's own bounded dispatch only after
 * a completed reentry released its reserve; pending audit funds stay protected. */
export function nextActionFitsRetainedReserve(nomination,remainingMs,retainedMs,releasedAudit){
  if(nomination.points.length!==1||nomination.dispatchEstimates.length!==1||
      !Number.isFinite(remainingMs)||remainingMs<=0||!Number.isFinite(retainedMs)||retainedMs<0)return false
  const estimate=nomination.dispatchEstimates[0]
  return estimate===undefined?releasedAudit&&retainedMs===0:
    Number.isFinite(estimate)&&estimate>0&&estimate<=Math.max(0,remainingMs-retainedMs)
}

/** Price possible expansion of an already committed audit pool before dispatch.
 * This does not nominate, reject or resolve the speculative coordinates. */
export function prospectiveFinalistReserveAdmission({roles,prospective,windows,remainingMs,dispatchMs,retainedMs,options}) {
  const committed = new Set(roles.map(role=>role.key))
  const additions = prospective.filter(role=>!committed.has(role.key))
  const plan=planProgressiveReserve([...roles,...additions],windows,options)
  if(!Number.isFinite(dispatchMs)||dispatchMs<=0||!Number.isFinite(remainingMs)||remainingMs<0||
    !Number.isFinite(retainedMs)||retainedMs<0||plan.status==='unpriced-finalist'||!Number.isFinite(plan.reserveMs))
    return {status:'defer-to-finalists',reason:'unpriced-prospective-audit-or-dispatch',plan}
  const reserveMs=Math.max(retainedMs,plan.reserveMs)
  const requiredMs=reserveMs+dispatchMs
  return {status:requiredMs<=remainingMs?'admitted':'defer-to-finalists',
    reason:requiredMs<=remainingMs?'prospective-audit-fits':'prospective-audit-reserve-no-fit',plan,reserveMs,dispatchMs,requiredMs,remainingMs}
}

function auditReplacementKeys(nominationCandidates,projection,axes,excluded,admitted,nominationAdmission=()=>true){
  if(!excluded.size)return []
  const alternative=measuredRecommendationSet(nominationCandidates.filter(row=>nominationAdmission(row)&&!excluded.has(candidateEncodingKey(row))),projection)
  return alternative?.keys.length&&JSON.stringify(alternative.axes)===JSON.stringify(axes)
    ?alternative.keys.filter(key=>!admitted.has(key)):[]
}

/** Check the settled final-prefix nominations before restoring speculative
 * reserve. A failed/incomplete prefix may still need earlier catch-up;
 * when all blocks are present, use the actual final replacement selector. */
export function progressiveAuditHasPendingWork({keys,nominationCandidates,tuningSet,options,progressForKey,nominationAdmission=()=>true,auditAdmission=nominationAdmission}){
  const projection={...options,effortReference:tuningSet.effortReference,includeEffort:tuningSet.axes.includes('encode-effort')}
  const admitted=new Set(keys),excluded=new Set()
  const pending=key=>{
    const progress=progressForKey(key)
    if(progress.rejected){excluded.add(key);return false}
    if(!progress.complete)return true
    if(!isFeasibleAnchoredRecommendation(progress.pooled,projection)||!auditAdmission(progress.pooled))excluded.add(key)
    return false
  }
  for(const key of admitted)if(pending(key))return true
  for(;;){
    const replacements=auditReplacementKeys(nominationCandidates,projection,tuningSet.axes,excluded,admitted,nominationAdmission)
    if(!replacements.length)return false
    for(const key of replacements){
      if(pending(key))return true
      admitted.add(key)
    }
  }
}

export async function auditProgressiveRecommendationSet({tuningCandidates,nominationCandidates=tuningCandidates,tuningSet,options,
  windows,signal,measureBlock,poolBlocks,includeReplacements=false,onPrefix,allowAdaptiveStop=false,selectBatch,measureBatch,
  nominationAdmission=()=>true,auditAdmission=nominationAdmission,auditTier=options.recommendationTier}) {
  const observations=[],prefixes=[],replacementEvents=[]
  let replacementPool
  let lastRows=[]
  const admittedResult=result=>{
    if(!result?.set)return result
    // Preserve raw matched-panel evidence and reselect from every measured
    // admissible candidate, not only the raw three-slot shortlist.
    const rows=lastRows.filter(auditAdmission)
    const set=measuredRecommendationSet(rows,{...projection,recommendationTier:auditTier})
    if(!set||(set.keys.length&&(JSON.stringify(set.axes)!==JSON.stringify(tuningSet.axes)||
        JSON.stringify(set.utilityAxes)!==JSON.stringify(tuningSet.utilityAxes))))
      return incomplete('incompatible-admitted-objective-projection')
    const audited=new Map(rows.map(row=>[candidateEncodingKey(row),row]))
    return {...result,set,
      recommendations:set.keys.map(key=>audited.get(key))}
  }
  const incomplete=(reason,status='panel-incomplete')=>({status,reason,observations,prefixes,
    recommendations:[],qualification:'insufficient-validation',statisticalCoverage:false,replacementPool,replacementEvents})
  if(!tuningSet?.keys.length)return incomplete('no-tuning-set','no-observed-recommendations')
  if(!windows?.length||windows.some(w=>!Number.isFinite(w.startSeconds)||w.startSeconds<0||
    !Number.isFinite(w.durationSeconds)||w.durationSeconds<=0)||
    windows.some((w,i)=>windows.slice(0,i).some(p=>w.startSeconds<p.startSeconds+p.durationSeconds&&
      p.startSeconds<w.startSeconds+w.durationSeconds)))throw new Error('Invalid progressive audit block plan')
  const byKey=new Map(tuningCandidates.map(row=>[candidateEncodingKey(row),row]))
  if(nominationCandidates!==tuningCandidates&&
    (nominationCandidates.length!==byKey.size||new Set(nominationCandidates.map(candidateEncodingKey)).size!==byKey.size||
    nominationCandidates.some(row=>!byKey.has(candidateEncodingKey(row))||
      !sameOptimizationMetricContract(byKey.get(candidateEncodingKey(row)).metricBasis,row.metricBasis))))
    throw new Error('Invalid fidelity nomination domain')
  replacementPool=includeReplacements?nominateAuditReplacementPool(nominationCandidates.filter(nominationAdmission),tuningSet,options):undefined
  if(includeReplacements&&!replacementPool)return incomplete('unavailable-replacement-projection')
  const frozen=(replacementPool?.keys??tuningSet.keys).map(key=>{
    const candidate=byKey.get(key)
    if(!candidate)throw new Error('Recommendation finalist lacks tuning evidence')
    return {key,candidate,blocks:[],rejected:false}
  })
  const projection={...options,effortReference:tuningSet.effortReference,includeEffort:tuningSet.axes.includes('encode-effort')}
  let last
  const admitted=new Set(frozen.map(entry=>entry.key))
  // New nominees must catch up on the same prefix before competing.
  // Adaptive selection is not independent-title calibration.
  for(const [index,window] of windows.entries()){
    for(;;){
    for(;;){
      const pending=frozen.filter(entry=>!entry.rejected&&entry.blocks.length<=index)
        .map(entry=>({entry,candidate:entry.candidate,block:entry.blocks.length,window:windows[entry.blocks.length]}))
      if(!pending.length)break
      if(signal.aborted)return incomplete('search-deadline')
      const batch=selectBatch?selectBatch(pending):pending.slice(0,1)
      if(!Array.isArray(batch)||!batch.length||new Set(batch).size!==batch.length||batch.some(action=>!pending.includes(action))||
        (batch.length>1&&!measureBatch))throw new Error('Invalid progressive audit action batch')
      let results
      try{
        results=batch.length>1?await measureBatch(batch):
          [await measureBlock(batch[0].candidate,batch[0].block,batch[0].window)]
      }catch(error){if(!isAbortFrom(error,signal))throw error;return incomplete('search-deadline')}
      if(!Array.isArray(results)||results.length!==batch.length)throw new Error('Incomplete progressive audit batch receipt')
      let unresolved=false
      for(const [i,{entry,block}] of batch.entries()){
        const result=results[i],row=result?.candidate
        if(row&&(candidateEncodingKey(row)!==entry.key||!sameOptimizationMetricContract(entry.candidate.metricBasis,row.metricBasis)))
          throw new Error('Progressive finalist coordinate or metric contract mismatch')
        if(row&&(row.qualityRejectedReason||row.playbackBlockers?.length)){
          entry.rejected=true
          observations.push({candidate:auditCoordinate(entry.candidate),block,status:'rejected',
            reason:row.qualityRejectedReason??row.playbackBlockers.join('; ')})
          continue
        }
        if(!row||!options.comparable(row)||!result.sample||!recommendationQuality(row,options.qualityBasis)){
          observations.push({candidate:auditCoordinate(entry.candidate),block,status:'insufficient'})
          unresolved=true
          continue
        }
        entry.blocks.push(result)
        observations.push({candidate:auditCoordinate(entry.candidate),block,status:'observed',measurement:row})
      }
      if(signal.aborted)return incomplete('search-deadline')
      if(unresolved)return incomplete('incomplete-audit-block')
    }
    const rows=[]
    for(const entry of frozen.filter(e=>!e.rejected)){
      const pooled=poolBlocks(entry.blocks)
      if(!pooled||candidateEncodingKey(pooled)!==entry.key||!options.comparable(pooled)||
        !recommendationQuality(pooled,options.qualityBasis))return incomplete('incomplete-pooled-prefix')
      rows.push(pooled)
    }
    const set=measuredRecommendationSet(rows,projection)
    if(!set||(set.keys.length&&(JSON.stringify(set.axes)!==JSON.stringify(tuningSet.axes)||
        JSON.stringify(set.utilityAxes)!==JSON.stringify(tuningSet.utilityAxes))))
      return incomplete('incompatible-objective-projection')
    const audited=new Map(rows.map(row=>[candidateEncodingKey(row),row]))
    last={set,recommendations:set.keys.map(key=>audited.get(key))}
    lastRows=rows
    if(includeReplacements){
      // A partial prefix's size or quality estimate cannot reject the full panel.
      const excluded=new Set(frozen.filter(entry=>entry.rejected).map(entry=>entry.key))
      if(index===windows.length-1) for(const row of rows){
        if(!isFeasibleAnchoredRecommendation(row,projection)||!auditAdmission(row))excluded.add(candidateEncodingKey(row))
      }
      const additions=auditReplacementKeys(nominationCandidates,projection,tuningSet.axes,excluded,admitted,nominationAdmission)
      if(additions.length){
        for(const key of additions){
          admitted.add(key)
          frozen.push({key,candidate:byKey.get(key),blocks:[],rejected:false})
        }
        replacementEvents.push({blocks:index+1,excluded:[...excluded],nominated:additions,
          evidence:'audit-feedback-tuning-counterfactual',statisticalCoverage:false})
        continue
      }
    }
    // Only a complete matched domain can contribute panel residuals. A
    // rejected finalist is evidence of rejection, not a numeric residual.
    const matchedPanel=rows.length===frozen.length
      ? matchedRecommendationPanelEvidence(frozen.map(entry=>entry.candidate),rows,projection) : undefined
    const prefix={blocks:index+1,keys:set.keys,axes:set.axes,bounds:set.bounds,
      matchedPanel,matchedPanelStatus:matchedPanel?'observed':'incomplete-matched-domain',
      status:'provisional',statisticalCoverage:false}
    if(onPrefix)prefix.calibratedDecision=await onPrefix({blocks:index+1,rows,set,rejectedKeys:frozen.filter(e=>e.rejected).map(e=>e.key)})
    prefixes.push(prefix)
    if(allowAdaptiveStop&&index+1<windows.length&&set.keys.length&&prefix.calibratedDecision?.auditStop?.stop===true){
      return admittedResult({status:'panel-prefix-observed',observations,prefixes,...last,replacementPool,replacementEvents,
        qualification:'research-prefix-adequate',auditStop:prefix.calibratedDecision.auditStop,statisticalCoverage:false}
      )
    }
    break
    }
    if(frozen.every(e=>e.rejected))break
  }
  return admittedResult({status:'panel-observed',observations,prefixes,...last,replacementPool,replacementEvents,
    qualification:'independent-panel-measured',statisticalCoverage:false})
}


/** Capture measured truth for offline replay, not a complete adaptive trajectory. */
export async function captureMatchedCataloguePanels({catalogue,tuning,options,plan,tuningWindows,signal,measureAudit,measureAuditBlock,poolBlocks}) {
  const audit=[]
  const prefixRows=measureAuditBlock?plan?.windows?.map(()=>[]):undefined
  if(measureAuditBlock&&typeof poolBlocks!=='function')throw new Error('Audit prefix capture requires exact frame pooling')
  const incomplete=reason=>({status:'incomplete',reason,audit,
    completeCalibrationTrajectory:false,statisticalCoverage:false})
  if(!plan?.independent||!plan.windows?.length||!tuningWindows?.length||
    [...plan.windows,...tuningWindows].some(w=>!Number.isFinite(w.startSeconds)||w.startSeconds<0||
      !Number.isFinite(w.durationSeconds)||w.durationSeconds<=0)||
    plan.windows.some((w,i)=>[...tuningWindows,...plan.windows.slice(0,i)].some(p=>
      w.startSeconds<p.startSeconds+p.durationSeconds&&p.startSeconds<w.startSeconds+w.durationSeconds)))
    return incomplete('missing-disjoint-audit-plan')
  const keys=new Set(catalogue.map(candidateEncodingKey))
  const rows=new Map(tuning.map(row=>[candidateEncodingKey(row),row]))
  if(!keys.size||keys.size!==catalogue.length||rows.size!==tuning.length||
    rows.size!==keys.size||[...keys].some(key=>!rows.has(key))||
    tuning.some(row=>!options.comparable(row)||!recommendationQuality(row,options.qualityBasis)))
    return incomplete('incomplete-tuning-catalogue')
  for(const point of catalogue){
    if(signal.aborted)return incomplete('audit-deadline')
    const key=candidateEncodingKey(point),baseline=rows.get(key)
    let row
    try{
      if(measureAuditBlock){
        const blocks=[]
        for(const [index,window] of plan.windows.entries()){
          if(signal.aborted)return incomplete('audit-deadline')
          const receipt=await measureAuditBlock(baseline,index,window)
          if(signal.aborted)return incomplete('audit-deadline')
          if(!receipt?.sample||!receipt.candidate||candidateEncodingKey(receipt.candidate)!==key||
            !options.comparable(receipt.candidate)||!sameOptimizationMetricContract(baseline.metricBasis,receipt.candidate.metricBasis))
            return incomplete('incomplete-audit-prefix-block')
          blocks.push(receipt)
          const pooled=poolBlocks(blocks)
          if(!pooled||candidateEncodingKey(pooled)!==key||!options.comparable(pooled)||
            !recommendationQuality(pooled,options.qualityBasis)||!sameOptimizationMetricContract(baseline.metricBasis,pooled.metricBasis))
            return incomplete('incomplete-audit-prefix-pool')
          prefixRows[index].push(pooled)
          row=pooled
        }
      }else row=await measureAudit(baseline)
    }catch(error){if(!isAbortFrom(error,signal))throw error;return incomplete('audit-deadline')}
    if(signal.aborted)return incomplete('audit-deadline')
    if(!row||!options.comparable(row)||!recommendationQuality(row,options.qualityBasis)||
      candidateEncodingKey(row)!==key||!sameOptimizationMetricContract(baseline.metricBasis,row.metricBasis))
      return incomplete('incomplete-audit-coordinate')
    audit.push(row)
  }
  const set=measuredRecommendationSet(tuning,options)
  if(!set)return incomplete('unavailable-frozen-projection')
  const projection={...options,effortReference:set.effortReference,includeEffort:set.axes.includes('encode-effort')}
  const evidence=matchedRecommendationPanelEvidence(tuning,audit,projection)
  if(!evidence)return incomplete('incompatible-matched-domain')
  let auditPrefixEvidence
  if(prefixRows){
    const maxima=Array(evidence.axes.length).fill(0)
    const prefixes=[]
    // Only proper prefixes are compared against the terminal pooled panel.
    // This is retrospective finite-panel evidence, NOT independent full-file truth.
    for(let index=0;index<prefixRows.length-1;index++){
      const comparison=matchedRecommendationPanelEvidence(prefixRows[index],audit,projection)
      if(!comparison)return incomplete('incompatible-audit-prefix-domain')
      const residual=Array(evidence.axes.length).fill(0)
      for(const row of comparison.panelDifferences)row.forEach((v,k)=>{residual[k]=Math.max(residual[k],v)})
      residual.forEach((v,k)=>{maxima[k]=Math.max(maxima[k],v)})
      prefixes.push({blocks:index+1,residualMaxima:residual,utilityDifferenceUpperEstimates:comparison.utilityDifferenceUpperEstimates})
    }
    auditPrefixEvidence={target:'terminal-reserved-panel',axes:evidence.axes,effortReference:evidence.effortReference,
      prefixes,residualMaxima:prefixes.length?maxima:undefined,completeCalibrationTrajectory:false,statisticalCoverage:false}
  }
  return {status:'catalogue-panels-observed',audit,evidence,...(auditPrefixEvidence?{auditPrefixEvidence}:{}),
    completeCalibrationTrajectory:false,statisticalCoverage:false}
}
