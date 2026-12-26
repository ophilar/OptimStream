import { createHash } from 'node:crypto'
import { VMAF_LOW_PERCENTILE, type MeasuredCandidate, type MeasuredCandidateSample } from '../MeasuredOptimizationPolicy'
import { VMAF_SCORE_MAXIMUM } from '../OptimizationMetricBasis'
import { finitePanelBounds } from './MeasuredSamplePlan'

/** Stable raw-score response identity, independent of temporary media paths. */
export function samplePanelResponseFingerprint(samples: readonly Pick<MeasuredCandidateSample, 'sampleIndex' | 'sampledDurationSeconds' | 'outputBytes' | 'screeningOnly' | 'vmafScores' | 'cambiScores' | 'cambiEncoding'>[], model: string | undefined) {
  return createHash('sha256').update(JSON.stringify(samples.map(sample => [
    model, sample.sampleIndex, sample.sampledDurationSeconds, sample.outputBytes, sample.screeningOnly ?? false,
    sample.vmafScores, sample.cambiScores, ...(sample.cambiEncoding?[sample.cambiEncoding.width,sample.cambiEncoding.height,sample.cambiEncoding.bitDepth]:[]),
  ]))).digest('hex')
}

/** Verify raw strict window response against the ordinary frozen base aggregate. */
export function sameFrozenPanelBase(row: MeasuredCandidate, samples: readonly MeasuredCandidateSample[], geometry: Parameters<typeof finitePanelBounds>[1]) {
  return samplePanelResponseFingerprint(samples.map((sample,index)=>reindexMeasuredWindowSample(sample,index)),row.metricBasis?.model)===row.sampleResponseFingerprint&&
    JSON.stringify(finitePanelBounds(samples,geometry))===JSON.stringify(row.stratifiedPanelEvidence?.finitePanelBounds)
}

/** Dense finite frame evidence, shared by aggregation and cache admission. */
export function isValidFrameScoreVector(rows: unknown, maximum: number = Infinity): rows is number[] {
  if (!Array.isArray(rows) || !rows.length) return false
  for (const value of rows) if (!Number.isFinite(value) || value < 0 || value > maximum) return false
  return true
}

export function summarizeFrameScores(vmafScores: readonly number[], cambiScores: readonly number[]) {
  if (!vmafScores.length || vmafScores.length !== cambiScores.length ||
      !isValidFrameScoreVector(vmafScores, VMAF_SCORE_MAXIMUM) ||
      !isValidFrameScoreVector(cambiScores)) {
    throw new Error('Measured frame scores are incomplete or outside the model range')
  }
  return { vmafMean: vmafScores.reduce((sum, score) => sum + score, 0) / vmafScores.length,
    vmafP5: [...vmafScores].sort((a, b) => a - b)[Math.floor(vmafScores.length * VMAF_LOW_PERCENTILE)],
    cambiMean: cambiScores.reduce((sum, score) => sum + score, 0) / cambiScores.length }
}

/** Binding of one strictly decoded window to its immutable source preparation. */
export interface TuningWindowBinding {
  sourceKey: string
  preparationIdentity: string
  slot: number
  startSeconds: number
  durationSeconds: number
  referenceFrames: number
  sampledDurationSeconds: number
}
export interface TuningWindowReceipt {
  binding: TuningWindowBinding
  sample: MeasuredCandidateSample
  elapsedMs: number
  decodeStatus: 'passed'
  decodeWallMs: number
  stageTimings: import('../OptimizationEngine').OptimizationStageTiming[]
}

export function validTuningWindowBinding(b: TuningWindowBinding): boolean {
  return Boolean(b && /^[a-f0-9]{64}$/.test(b.sourceKey) && /^[a-f0-9]{64}$/.test(b.preparationIdentity) &&
    Number.isSafeInteger(b.slot) && b.slot >= 0 && Number.isFinite(b.startSeconds) && b.startSeconds >= 0 &&
    Number.isFinite(b.durationSeconds) && b.durationSeconds > 0 && Number.isFinite(b.sampledDurationSeconds) && b.sampledDurationSeconds > 0 &&
    Number.isSafeInteger(b.referenceFrames) && b.referenceFrames > 0)
}
export function sameTuningWindowBinding(a: TuningWindowBinding, b: TuningWindowBinding): boolean {
  return validTuningWindowBinding(a) && validTuningWindowBinding(b) && a.sourceKey === b.sourceKey &&
    a.preparationIdentity === b.preparationIdentity && a.slot === b.slot && a.startSeconds === b.startSeconds &&
    a.durationSeconds === b.durationSeconds && a.referenceFrames === b.referenceFrames &&
    a.sampledDurationSeconds === b.sampledDurationSeconds
}
/** Rebind only ordinal metadata when a physical receipt enters another panel. */
export function reindexMeasuredWindowSample(sample: MeasuredCandidateSample, sampleIndex: number): MeasuredCandidateSample {
  return { ...sample, sampleIndex, ...(sample.grainDiagnostic ? { grainDiagnostic: { ...sample.grainDiagnostic, sampleIndex } } : {}) }
}

/** Exact pooled structural order statistic; frame vectors are ephemeral. */
export function summarizePooledStructuralScores(scores: readonly number[]) {
  if(!scores.length||scores.some(v=>!Number.isFinite(v)||v<0||v>VMAF_SCORE_MAXIMUM))return undefined
  const vmafMean=scores.reduce((sum,v)=>sum+v,0)/scores.length
  const sorted=[...scores].sort((a,b)=>a-b)
  return {frames:scores.length,vmafMean,vmafP5:sorted[Math.floor(scores.length*VMAF_LOW_PERCENTILE)]}
}

/** Pool actual structural frame scores, not per-window percentiles.
 * Older partial sample receipts without these scores remain usable for their
 * original diagnostics, but cannot establish pooled structural evidence. */
export function poolMeasuredStructuralVmaf(samples: readonly MeasuredCandidateSample[], expectedFrames: readonly number[]) {
  if (!expectedFrames.length || samples.length !== expectedFrames.length) return undefined
  const scores: number[] = []
  for (const [index, sample] of samples.entries()) {
    const values = sample.structuralVmafScores
    if (sample.sampleIndex !== index || sample.screeningOnly || !values ||
        !Number.isSafeInteger(expectedFrames[index]) || expectedFrames[index] <= 0 ||
        values.length !== expectedFrames[index] ||
        values.some(value => !Number.isFinite(value) || value < 0 || value > VMAF_SCORE_MAXIMUM)) return undefined
    for (const value of values) scores.push(value)
  }
  return summarizePooledStructuralScores(scores)
}
