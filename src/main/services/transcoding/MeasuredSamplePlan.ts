export interface SampleWindow {
  startSeconds: number
  durationSeconds: number
}

export interface SampleWindowPlanRequest {
  readonly inputPath: string
  readonly durationMs: number
  readonly positions: readonly number[]
  readonly windowSeconds: number
  /** Explicit next fidelity; preserve previous intervals and reserved evidence. */
  readonly refinement?: { readonly previous: readonly SampleWindow[]; readonly reserved: readonly SampleWindow[] }
  readonly signal?: AbortSignal
}

/** Select tuning windows only; the independent audit plan stays canonical.
 * A content-aware strategy can inspect inputPath and honor cancellation.
 * Matching count and length isolate scene selection from sample-budget changes. */
export interface TuningWindowPlanner {
  plan(request: SampleWindowPlanRequest): readonly SampleWindow[] | Promise<readonly SampleWindow[]>
}

export function planMeasuredSampleWindows(durationMs: number, positions: readonly number[], requestedWindowSeconds: number): SampleWindow[] {
  if (!Number.isFinite(durationMs) || durationMs <= 0 || !positions.length ||
      !Number.isFinite(requestedWindowSeconds) || requestedWindowSeconds <= 0 ||
      Array.from(positions).some(position => !Number.isFinite(position) || position < 0 || position > 1)) {
    throw new Error('Invalid measured sample window plan')
  }
  const durationSeconds = durationMs / 1000
  const duration = Math.min(requestedWindowSeconds, durationSeconds / positions.length)
  return positions.map(position => ({
    startSeconds: Math.max(0, Math.min(durationSeconds - duration, durationSeconds * position - duration / 2)),
    durationSeconds: duration,
  }))
}

/** Equal spacing of unsampled gaps, inspired by ab-av1's sample placement.
 * Retains OptimStream's exact decoded windows, sample count and duration;
 * does not copy or round stream-copy start times to keyframes. */
export class EqualGapTuningWindowPlanner implements TuningWindowPlanner {
  plan(request: SampleWindowPlanRequest): SampleWindow[] {
    request.signal?.throwIfAborted()
    const standard = planMeasuredSampleWindows(request.durationMs, request.positions, request.windowSeconds)
    const count = standard.length
    const durationSeconds = standard[0].durationSeconds
    const sourceSeconds = request.durationMs / 1000
    const gap = Math.max(0, sourceSeconds - count * durationSeconds) / (count + 1)
    return standard.map((_, index) => ({
      startSeconds: Math.min(sourceSeconds - durationSeconds, gap * (index + 1) + durationSeconds * index),
      durationSeconds,
    }))
  }
}

/** Resolve one explicit equal-budget plan; never silently clip or substitute
 * an invalid alternative. The caller passes the resolved windows to scoring. */
export function resolveMeasuredSampleWindows(durationMs: number, positions: readonly number[],
  requestedWindowSeconds: number, proposed?: readonly SampleWindow[]): SampleWindow[] {
  return resolvePlannedWindows(planMeasuredSampleWindows(durationMs, positions, requestedWindowSeconds),
    durationMs / 1000, proposed)
}

function resolvePlannedWindows(standard: SampleWindow[], sourceSeconds: number,
  proposed?: readonly SampleWindow[]): SampleWindow[] {
  if (proposed === undefined) return standard
  const duration = standard[0].durationSeconds
  if (proposed.length !== standard.length || Array.from(proposed).some(window =>
    !window || !Number.isFinite(window.startSeconds) || window.startSeconds < 0 ||
    window.startSeconds > sourceSeconds - duration || window.durationSeconds !== duration)) {
    throw new Error('Alternative tuning windows must stay within the source and match the declared sample count and duration')
  }
  return proposed.map(window => ({ startSeconds: window.startSeconds, durationSeconds: window.durationSeconds }))
}

class InfeasibleRefinement extends Error {}

/** Find a common longer window length around the prior windows, keeping
 * their entire time intervals and excluding reserved validation intervals.
 * Geometry only: containing a prior interval does not make its encoded
 * frames or previous score interchangeable with the longer encode.
 * Earliest feasible placement is complete for ordered equal-length windows. */
export function planRefinedTuningWindows(request: SampleWindowPlanRequest): SampleWindow[] {
  request.signal?.throwIfAborted()
  const { durationMs, positions, windowSeconds, refinement } = request
  const standard = planMeasuredSampleWindows(durationMs, positions, windowSeconds)
  if (!refinement || refinement.previous.length !== positions.length ||
      standard[0].durationSeconds !== windowSeconds)
    throw new Error('Refinement requires an explicit longer in-bounds sample budget')
  const sourceSeconds = durationMs / 1000
  const { previous, reserved } = refinement
  const valid = (w: SampleWindow) => Number.isFinite(w.startSeconds) && w.startSeconds >= 0 &&
    Number.isFinite(w.durationSeconds) && w.durationSeconds > 0 &&
    w.startSeconds + w.durationSeconds <= sourceSeconds
  if (![...previous, ...reserved].every(valid) ||
      previous.some(w => w.durationSeconds !== previous[0].durationSeconds || w.durationSeconds >= windowSeconds))
    throw new Error('Refinement requires valid equal-length shorter tuning windows')
  const ordered = previous.map((window, index) => ({ window, index }))
    .sort((a,b) => a.window.startSeconds - b.window.startSeconds)
  const result: SampleWindow[] = []
  let end = 0
  for (const { window, index } of ordered) {
    const priorEnd = window.startSeconds + window.durationSeconds
    let lower = end, upper = sourceSeconds
    for (const holdout of reserved) {
      const holdoutEnd = holdout.startSeconds + holdout.durationSeconds
      if (holdoutEnd <= window.startSeconds) lower = Math.max(lower, holdoutEnd)
      else if (holdout.startSeconds >= priorEnd) upper = Math.min(upper, holdout.startSeconds)
      else throw new Error('Previous tuning window overlaps reserved evidence')
    }
    const startSeconds = Math.max(lower, priorEnd - windowSeconds)
    const lastStart = Math.min(window.startSeconds, upper - windowSeconds)
    if (startSeconds > lastStart || startSeconds + windowSeconds < priorEnd)
      throw new InfeasibleRefinement('Requested refinement cannot preserve disjoint tuning and reserved windows')
    result[index] = { startSeconds, durationSeconds: windowSeconds }
    end = startSeconds + windowSeconds
    if (end > upper) throw new InfeasibleRefinement('Requested refinement crosses a reserved boundary')
  }
  return resolvePlannedWindows(standard, sourceSeconds, result)
}

/** Find the largest feasible frame-sized increment up to the requested
 * context extension. Failure of a doubled window is not proof that every
 * shorter extension is impossible. All admitted windows use the canonical
 * nested planner; no reserved frames are consumed. The frame period is
 * a planning resolution, not evidence of exact frame alignment. */
export function planNextRefinedTuningWindows(request: SampleWindowPlanRequest, minimumIncrementSeconds: number): SampleWindow[] | undefined {
  request.signal?.throwIfAborted()
  const previous = request.refinement?.previous
  if (!previous?.length || !Number.isFinite(minimumIncrementSeconds) || minimumIncrementSeconds <= 0)
    throw new Error('Refinement requires a previous panel and positive planning resolution')
  const base = previous[0].durationSeconds
  const ceiling = Math.min(request.windowSeconds, request.durationMs / 1000 / previous.length)
  const increments = Math.floor((ceiling - base) / minimumIncrementSeconds)
  if (!Number.isSafeInteger(increments)) throw new Error('Unrepresentable refinement resolution')
  if (increments < 1) return undefined
  let low = 1, high = increments
  let best: SampleWindow[] | undefined
  while (low <= high) {
    request.signal?.throwIfAborted()
    const middle = low + Math.floor((high - low) / 2)
    const windowSeconds = Math.min(ceiling, base + middle * minimumIncrementSeconds)
    try {
      best = planRefinedTuningWindows({ ...request, windowSeconds })
      low = middle + 1
    } catch (error) {
      if (!(error instanceof InfeasibleRefinement)) throw error
      high = middle - 1
    }
  }
  return best
}

/** Extend temporal coverage using the largest remaining unobserved gap.
 * This is deterministic targeted model evidence, not probability sampling.
 * Preserve the existing panel exactly, including order and sample length. */
export function planExpandedTuningWindows(request: SampleWindowPlanRequest): SampleWindow[] | undefined {
  request.signal?.throwIfAborted()
  const previous = request.refinement?.previous, reserved = request.refinement?.reserved
  const sourceSeconds = request.durationMs / 1000
  if (!previous?.length || !reserved || !Number.isFinite(sourceSeconds) || sourceSeconds <= 0)
    throw new Error('Temporal expansion requires an in-bounds previous panel')
  const length = previous[0].durationSeconds
  const valid = (w: SampleWindow) => Number.isFinite(w.startSeconds) && w.startSeconds >= 0 &&
    Number.isFinite(w.durationSeconds) && w.durationSeconds > 0 &&
    w.startSeconds + w.durationSeconds <= sourceSeconds
  if (![...previous,...reserved].every(valid) || previous.some(w => w.durationSeconds !== length))
    throw new Error('Temporal expansion requires valid equal-length tuning windows')
  const overlap = (a: SampleWindow,b: SampleWindow) =>
    a.startSeconds < b.startSeconds + b.durationSeconds && b.startSeconds < a.startSeconds + a.durationSeconds
  if (previous.some((w,i) => reserved.some(r => overlap(w,r)) || previous.slice(0,i).some(p => overlap(w,p))))
    return undefined
  if (length > sourceSeconds/(previous.length+1)) return undefined
  const occupied = [...previous,...reserved].sort((a,b) => a.startSeconds-b.startSeconds)
  let end=0,bestStart=0,bestLength=0
  for (const w of [...occupied,{startSeconds:sourceSeconds,durationSeconds:0}]) {
    const gap=w.startSeconds-end
    if (gap>bestLength) { bestStart=end;bestLength=gap }
    end=Math.max(end,w.startSeconds+w.durationSeconds)
  }
  if (bestLength<length) return undefined
  const startSeconds=bestStart+(bestLength-length)/2
  const windows=[...previous,{startSeconds,durationSeconds:length}]
  const positions=windows.map(w=>(w.startSeconds+w.durationSeconds/2)/sourceSeconds)
  return resolveMeasuredSampleWindows(request.durationMs,positions,length,windows)
}

export async function planTuningWindows(request: SampleWindowPlanRequest, planner?: TuningWindowPlanner) {
  request.signal?.throwIfAborted()
  // Validate and resolve the canonical budget once before a strategy analyzes source evidence.
  const standard = planMeasuredSampleWindows(request.durationMs, request.positions, request.windowSeconds)
  const proposed = request.refinement ? planRefinedTuningWindows(request) : planner ? await planner.plan(request) : undefined
  request.signal?.throwIfAborted()
  const windows = resolvePlannedWindows(standard, request.durationMs / 1000, proposed)
  if (planner && !request.refinement) {
    const disjoint = (rows: readonly SampleWindow[]) => {
      const ordered = [...rows].sort((a, b) => a.startSeconds - b.startSeconds)
      // Allow endpoint roundoff, not a repeated interval.
      const tolerance = Number.EPSILON * Math.max(1, request.durationMs / 1000) * 4
      return ordered.every((window, index) => !index || window.startSeconds + tolerance >=
        ordered[index - 1].startSeconds + ordered[index - 1].durationSeconds)
    }
    if (!disjoint(windows) || !disjoint(standard))
      throw new Error('Comparative tuning plans require disjoint windows in both native and alternative plans')
  }
  return Object.freeze(windows.map(window => Object.freeze(window)))
}

/** Bounded low-resolution source descriptors, not measured encoding quality.
 * YDIF excludes the first frame (no predecessor); all axes use 8-bit units. */
export function parseContentWindowFeatures(output: string): number[] | undefined {
  const rows: Record<string, number>[] = []
  for (const line of output.split(/\r?\n/)) {
    if (/^frame:\s*\d+\s+pts:/.test(line)) { rows.push({}); continue }
    const match = /^lavfi\.signalstats\.(YAVG|YLOW|YHIGH|YDIF)=(\S+)\s*$/.exec(line)
    if (!match) continue
    const row = rows.at(-1), value = Number(match[2])
    if (!row || !Number.isFinite(value) || value < 0 || value > 255 || Object.hasOwn(row, match[1])) return undefined
    row[match[1]] = value
  }
  if (rows.length < 2 || rows.some(row => !['YAVG','YLOW','YHIGH','YDIF'].every(key => Number.isFinite(row[key])) ||
      row.YHIGH < row.YLOW)) return undefined
  const mean = (values: number[]) => values.reduce((sum,v)=>sum+v,0)/values.length
  return [mean(rows.map(row=>row.YAVG))/255, mean(rows.map(row=>row.YHIGH-row.YLOW))/255,
    mean(rows.slice(1).map(row=>row.YDIF))/255]
}

/** Greedy discrete facility location: minimize feature-space distortion of
 * the probed temporal panel under the existing sample count. Equal temporal
 * grid slots have equal weight; no probabilistic inclusion claim. */
export function selectContentRepresentatives(features: readonly (readonly number[])[], count: number): number[] {
  return selectContentMedoids(features, count).medoids
}

function selectContentMedoids(features: readonly (readonly number[])[], count: number) {
  if (!Number.isSafeInteger(count) || count < 1 || count > features.length ||
      Array.from(features).some(row => !row || row.length !== 3 || Array.from(row).some(v=>!Number.isFinite(v)||v<0||v>1)))
    throw new Error('Invalid content representative panel')
  const n=features.length
  const scales=Array.from({length:3},(_,j)=>{
    const mean=features.reduce((sum,row)=>sum+row[j],0)/n
    return Math.sqrt(features.reduce((sum,row)=>sum+(row[j]-mean)**2,0)/n)
  })
  const distance=(a: number,b: number)=>features[a].reduce((sum,v,j)=>sum+(scales[j]>0?((v-features[b][j])/scales[j])**2:0),0)
  const nearest=Array(n).fill(Infinity), selected: number[]=[]
  for(let k=0;k<count;k++){
    let best=-1, loss=Infinity
    for(let i=0;i<n;i++){
      if(selected.includes(i))continue
      const candidate=nearest.reduce((sum,v,j)=>sum+Math.min(v,distance(i,j)),0)
      if(candidate<loss){best=i;loss=candidate}
    }
    selected.push(best)
    for(let j=0;j<n;j++)nearest[j]=Math.min(nearest[j],distance(best,j))
  }
  return { medoids: selected.sort((a,b)=>a-b), distance }
}

/** Partition a declared finite feature panel around existing medoids, then
 * draw one uniform member per stratum. Each candidate slot has positive
 * inclusion probability; the population is the declared panel, not the
 * entire video. Inject the uniform integer draw for deterministic replay. */
export function stratifyContentPanel(features: readonly (readonly number[])[], count: number, draw: (size: number) => number) {
  const { medoids, distance } = selectContentMedoids(features,count)
  const strata=medoids.map(medoid=>({medoid,members:[medoid]}))
  for(let i=0;i<features.length;i++){
    if(medoids.includes(i))continue
    let nearest=0, nearestDistance=distance(i,medoids[0])
    for(let k=1;k<medoids.length;k++){
      const candidateDistance=distance(i,medoids[k])
      if(candidateDistance<nearestDistance){nearest=k;nearestDistance=candidateDistance}
    }
    strata[nearest].members.push(i)
  }
  return strata.map(({medoid,members})=>{
    members.sort((a,b)=>a-b)
    const index=draw(members.length)
    if(!Number.isSafeInteger(index)||index<0||index>=members.length)throw new Error('Invalid uniform stratum draw')
    return {medoid,members,selected:members[index],inclusionProbability:1/members.length}
  }).sort((a,b)=>a.selected-b.selected)
}

type WeightedPanelSample = {
  sampledDurationSeconds: number; outputBytes: number; encodingDurationMs: number
  vmafScores: readonly number[]; cambiScores: readonly number[]
  structuralVmafScores?: readonly number[]; screeningOnly?: boolean
}

type FrozenFinitePanelGeometry = {
  candidateWindows: readonly SampleWindow[]; selected: readonly number[]; windows: readonly SampleWindow[]; complete: boolean
}

type QualityInterval = { mean: readonly [number, number]; p5: readonly [number, number] }
const finitePanelTarget = 'declared-finite-panel-planned-duration' as const
export type FinitePanelBounds =
  | { target: typeof finitePanelTarget; status: 'unavailable'; reason: 'incomplete-sample' | 'unverified-frozen-geometry' }
  | { target: typeof finitePanelTarget; status: 'bounded'; statisticalCoverage: false;
      populationSlots: number; observedSlots: number; populationSeconds: number; observedSeconds: number;
      primary: QualityInterval; structural?: QualityInterval;
      sampleBytesPerPlannedSecond: { lower: number; upper: number | null } }

/** One exact shape validator for durable observations and replay. */
export function isFinitePanelBounds(value: unknown): value is FinitePanelBounds {
  if (!value || typeof value !== 'object') return false
  const row = value as Partial<FinitePanelBounds>
  if (row.target !== finitePanelTarget) return false
  if (row.status === 'unavailable') return row.reason === 'incomplete-sample' || row.reason === 'unverified-frozen-geometry'
  if (row.status !== 'bounded' || row.statisticalCoverage !== false) return false
  const interval = (v: unknown) => Array.isArray(v) && v.length === 2 &&
    Array.from(v).every(x => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 100) && v[0] <= v[1]
  const quality = (v: unknown) => !!v && typeof v === 'object' && interval((v as QualityInterval).mean) && interval((v as QualityInterval).p5)
  const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
  const rate = row.sampleBytesPerPlannedSecond
  if (!positive(row.populationSlots) || !Number.isSafeInteger(row.populationSlots) ||
      !positive(row.observedSlots) || !Number.isSafeInteger(row.observedSlots) || row.observedSlots > row.populationSlots ||
      !positive(row.populationSeconds) || !positive(row.observedSeconds) || row.observedSeconds > row.populationSeconds ||
      !quality(row.primary) || (row.structural !== undefined && !quality(row.structural)) || !rate || !positive(rate.lower)) return false
  const complete = row.observedSlots === row.populationSlots
  const collapsed = (v: QualityInterval) => v.mean[0] === v.mean[1] && v.p5[0] === v.p5[1]
  return complete ? row.observedSeconds === row.populationSeconds && rate.upper === rate.lower && collapsed(row.primary!) &&
    (row.structural === undefined || collapsed(row.structural)) : row.observedSeconds < row.populationSeconds && rate.upper === null
}

const validPanelScores = (values: readonly number[], upper: number) => {
  if (!values.length) return false
  for (const v of values) if (!Number.isFinite(v) || v < 0 || v > upper) return false
  return true
}

/** The common duration-weighted frame distribution. P5 uses the ordinary
 * strict pooled order-statistic convention, including exact mass ties. */
function weightedPanelDistribution(rows: readonly (readonly number[])[], durations: readonly number[], total: number) {
  const mean = rows.reduce((sum, values, i) => sum + durations[i] / total * values.reduce((s,v) => s+v,0) / values.length, 0)
  const scores = rows.flatMap((values, i) => values.map(value => ({ value, weight: durations[i] / total / values.length })))
    .sort((a,b) => a.value-b.value)
  const percentile = (initialMass = 0, tail = scores.at(-1)!.value, conservativeLower = false) => {
    let cumulative = initialMass
    const crosses = (mass: number) => conservativeLower ? mass >= .05 - Number.EPSILON * 8 : mass > .05 + Number.EPSILON * 8
    if (initialMass > 0 && crosses(initialMass)) return 0
    for (const row of scores) { cumulative += row.weight; if (crosses(cumulative)) return row.value }
    return tail
  }
  return { mean, percentile }
}

/** Optimistic upper quality of the selected tuning panel, not the title.
 * Prepared source durations and frozen stratum inclusion probabilities define
 * its weights. Missing scores take their upper support solely for this bound. */
export function selectedPanelPrimaryUpperBound(samples: readonly (Pick<WeightedPanelSample, 'sampledDurationSeconds' | 'vmafScores' | 'screeningOnly'> & {sampleIndex: number})[],
  preparedDurations: readonly number[], inclusionProbabilities: readonly number[]) {
  if (!samples.length || samples.length > preparedDurations.length || preparedDurations.length !== inclusionProbabilities.length ||
    Array.from(preparedDurations).some(d => !Number.isFinite(d) || d <= 0) ||
    Array.from(inclusionProbabilities).some(p => !Number.isFinite(p) || p <= 0 || p > 1) ||
    Array.from(samples).some((sample,i) => !sample || sample.sampleIndex !== i || sample.screeningOnly ||
      sample.sampledDurationSeconds !== preparedDurations[i] || !validPanelScores(sample.vmafScores,100))) return undefined
  const weights = preparedDurations.map((d,i) => d / inclusionProbabilities[i])
  const total = weights.reduce((sum,w) => sum+w,0)
  if (!Number.isFinite(total) || total <= 0) return undefined
  const scores = weights.map((_,i) => i < samples.length ? samples[i].vmafScores : [100])
  const optimistic = weightedPanelDistribution(scores,weights,total)
  return { vmafMean: Math.min(100,optimistic.mean), vmafP5: optimistic.percentile() }
}

/** Shape carried only between validated window receipts and prefix reduction.
 * Raw vectors are not retained in the run's timing state after reduction. */
export type SelectedPanelPrefixSample = {
  sampleIndex:number; sampledDurationSeconds:number; vmafScores:readonly number[]; screeningOnly?:boolean
}
export type SelectedPanelPrefixSupport =
  {status:'qualified';observedSlots:number;upperMean:number;upperP5:number} |
  {status:'unavailable';reason:'missing-verified-prefix'|'noncontiguous-prefix'|'invalid-prefix-evidence'}

export function selectedPanelPrimaryPrefixSupport(slots:readonly number[],durations:readonly number[],
  inclusionProbabilities:readonly number[],rows:ReadonlyMap<number,{primaryPanelSample?:SelectedPanelPrefixSample}>):SelectedPanelPrefixSupport {
  if(!rows.size)return {status:'unavailable',reason:'missing-verified-prefix'}
  if(!slots.length||new Set(slots).size!==slots.length||[...rows.keys()].some(slot=>!slots.includes(slot)))
    return {status:'unavailable',reason:'invalid-prefix-evidence'}
  const prefix:SelectedPanelPrefixSample[]=[]
  for(const slot of slots){
    const row=rows.get(slot)
    if(!row)break
    if(!row.primaryPanelSample)return {status:'unavailable',reason:'missing-verified-prefix'}
    prefix.push(row.primaryPanelSample)
  }
  if(prefix.length!==rows.size)return {status:'unavailable',reason:'noncontiguous-prefix'}
  const upper=selectedPanelPrimaryUpperBound(prefix,durations,inclusionProbabilities)
  return upper?{status:'qualified',observedSlots:prefix.length,upperMean:upper.vmafMean,upperP5:upper.vmafP5}:
    {status:'unavailable',reason:'invalid-prefix-evidence'}
}

/** One exact primary-gate rejection contract for live and restored prefixes. */
export function selectedPanelPrimaryRejection(upper:{vmafMean:number;vmafP5:number}|undefined,
  gates:readonly {vmafMean:number;vmafP5:number}[]):string|undefined {
  if(upper&&gates.length&&gates.every(gate=>upper.vmafMean<gate.vmafMean||upper.vmafP5<gate.vmafP5))
    return 'Selected tuning panel cannot reach any configured primary quality gate even with perfect remaining scores'
}

/** Deterministic missing-mass envelope for the declared planned-duration
 * slot population. It does not bound a whole title or the unknown actual
 * duration-weighted population. Never assume the unobserved slots are IID. */
export function finitePanelBounds(samples: readonly WeightedPanelSample[], geometry: FrozenFinitePanelGeometry): FinitePanelBounds {
  const unavailable = (reason: 'incomplete-sample' | 'unverified-frozen-geometry'): FinitePanelBounds => ({ target: finitePanelTarget, status: 'unavailable', reason })
  if (!geometry.complete) return unavailable('incomplete-sample')
  const { candidateWindows, selected, windows } = geometry
  const validWindow = (w: SampleWindow) => w && Number.isFinite(w.startSeconds) && w.startSeconds >= 0 &&
    Number.isFinite(w.durationSeconds) && w.durationSeconds > 0 && Number.isFinite(w.startSeconds+w.durationSeconds)
  if (!candidateWindows.length || selected.length !== samples.length || windows.length !== samples.length ||
      !Array.from(candidateWindows).every(validWindow) || !Array.from(windows).every(validWindow) ||
      !Array.from(selected).every(i => Number.isSafeInteger(i) && i >= 0 && i < candidateWindows.length) ||
      new Set(selected).size !== selected.length) return unavailable('unverified-frozen-geometry')
  const ordered = [...candidateWindows].sort((a,b) => a.startSeconds-b.startSeconds)
  if (ordered.some((w,i) => i > 0 && w.startSeconds < ordered[i-1].startSeconds+ordered[i-1].durationSeconds) ||
      windows.some((w,i) => w.startSeconds !== candidateWindows[selected[i]].startSeconds || w.durationSeconds !== candidateWindows[selected[i]].durationSeconds))
    return unavailable('unverified-frozen-geometry')
  const selectedSet = new Set(selected)
  let populationSeconds = 0, observedSeconds = 0
  for (const [i,w] of candidateWindows.entries()) {
    populationSeconds += w.durationSeconds
    if (selectedSet.has(i)) observedSeconds += w.durationSeconds
  }
  const durations = selected.map(i => candidateWindows[i].durationSeconds)
  const unknownMass = (populationSeconds-observedSeconds)/populationSeconds
  const complete = selected.length === candidateWindows.length
  if (!(Number.isFinite(populationSeconds) && populationSeconds>0 && Number.isFinite(observedSeconds) && observedSeconds>0 &&
      (complete ? unknownMass===0 : unknownMass>0 && unknownMass<1))) return unavailable('unverified-frozen-geometry')
  const quality = (rows: readonly (readonly number[])[]): QualityInterval => {
    const observed = weightedPanelDistribution(rows,durations,populationSeconds)
    const clamp = (value: number) => Math.max(0,Math.min(100,value))
    if (complete) { const p5 = observed.percentile(); return { mean:[clamp(observed.mean),clamp(observed.mean)],p5:[p5,p5] } }
    return { mean:[clamp(observed.mean),clamp(observed.mean+100*unknownMass)],
      p5:[observed.percentile(unknownMass,100,true),observed.percentile(0,100)] }
  }
  const lower = samples.reduce((sum,row) => sum+row.outputBytes,0)/populationSeconds
  const structural = samples.every(row => row.structuralVmafScores && row.structuralVmafScores.length===row.vmafScores.length &&
    validPanelScores(row.structuralVmafScores,100)) ? quality(samples.map(row=>row.structuralVmafScores!)) : undefined
  const result: FinitePanelBounds = { target:finitePanelTarget,status:'bounded',statisticalCoverage:false,
    populationSlots:candidateWindows.length,observedSlots:selected.length,populationSeconds,observedSeconds,
    primary:quality(samples.map(row=>row.vmafScores)),...(structural?{structural}:{}),
    sampleBytesPerPlannedSecond:{lower,upper:complete?lower:null} }
  return isFinitePanelBounds(result) ? result : unavailable('unverified-frozen-geometry')
}

/** Duration-weighted inverse-probability ratio estimates on the declared
 * finite panel. Distribute each sampled interval's weight across its actual
 * frame scores; invert the weighted pooled CDF, never average window P5s.
 * Raw measured bytes and durations remain unchanged. No confidence bound
 * or extrapolation to unrepresented source intervals is implied. */
export function summarizeStratifiedPanel(samples: readonly WeightedPanelSample[], inclusionProbabilities: readonly number[], geometry?: FrozenFinitePanelGeometry) {
  if(!samples.length||samples.length!==inclusionProbabilities.length||
    Array.from(inclusionProbabilities).some(p=>!Number.isFinite(p)||p<=0||p>1))return undefined
  if(Array.from(samples).some(row=>!row||row.screeningOnly||!Number.isFinite(row.sampledDurationSeconds)||row.sampledDurationSeconds<=0||
    !Number.isFinite(row.outputBytes)||row.outputBytes<=0||!Number.isFinite(row.encodingDurationMs)||row.encodingDurationMs<=0||
    !validPanelScores(row.vmafScores,100)||row.cambiScores.length!==row.vmafScores.length||!validPanelScores(row.cambiScores,Infinity)))return undefined
  const durations=samples.map((row,i)=>row.sampledDurationSeconds/inclusionProbabilities[i])
  const total=durations.reduce((sum,v)=>sum+v,0)
  if(!Number.isFinite(total)||total<=0)return undefined
  const mean=(rows: readonly (readonly number[])[])=>rows.reduce((sum,values,i)=>
    sum+durations[i]/total*values.reduce((s,v)=>s+v,0)/values.length,0)
  const quality=(rows: readonly (readonly number[])[])=>{
    const distribution = weightedPanelDistribution(rows,durations,total)
    return {vmafMean:distribution.mean,vmafP5:distribution.percentile()}
  }
  const rate=samples.reduce((sum,row,i)=>sum+row.outputBytes/inclusionProbabilities[i],0)/total
  const effort=samples.reduce((sum,row,i)=>sum+row.encodingDurationMs/inclusionProbabilities[i],0)/1000/total
  if(!Number.isFinite(rate)||!Number.isFinite(effort))return undefined
  const structural=samples.every(row=>row.structuralVmafScores&&row.structuralVmafScores.length===row.vmafScores.length&&
    validPanelScores(row.structuralVmafScores,100))?quality(samples.map(row=>row.structuralVmafScores!)):undefined
  return {target:'declared-finite-panel' as const,estimatedPopulationSeconds:total,
    ...quality(samples.map(row=>row.vmafScores)),cambiMean:mean(samples.map(row=>row.cambiScores)),
    videoBytesPerSecond:rate,encodeSecondsPerSampleSecond:effort,
    ...(structural?{structural}:{}),statisticalCoverage:false as const,
    ...(geometry?{finitePanelBounds:finitePanelBounds(samples,geometry)}:{})}
}

/** Versioned summary of a fixed source-only probe panel. Different panel
 * contracts are not interchangeable content descriptors. */
export type SourceContentDescriptor = { version: 1; contract: string; values: number[] }

export function isSourceContentDescriptor(value: unknown): value is SourceContentDescriptor {
  if (!value || typeof value !== 'object') return false
  const row = value as Partial<SourceContentDescriptor>
  return row.version === 1 && typeof row.contract === 'string' && row.contract.length > 0 &&
    Array.isArray(row.values) && row.values.length === 6 &&
    Array.from(row.values).every(v => Number.isFinite(v) && v >= 0 && v <= 1)
}

export function summarizeSourceContent(features: readonly (readonly number[])[], contract: string): SourceContentDescriptor | undefined {
  if (!contract || !features.length || Array.from(features).some(row => !row || row.length !== 3 ||
      Array.from(row).some(v => !Number.isFinite(v) || v < 0 || v > 1))) return undefined
  const means = Array.from({length:3},(_,j)=>features.reduce((sum,row)=>sum+row[j],0)/features.length)
  const spreads = means.map((mean,j)=>Math.sqrt(features.reduce((sum,row)=>sum+(row[j]-mean)**2,0)/features.length))
  return {version:1,contract,values:[...means,...spreads]}
}
