import { createHash } from 'node:crypto'
import { candidateEncodingKey, VMAF_LOW_PERCENTILE, type MeasuredCandidate, type MeasuredCandidateSample } from '../MeasuredOptimizationPolicy'
import { VMAF_SCORE_MAXIMUM, sameOptimizationMetricContract } from '../OptimizationMetricBasis'
import { finitePanelBounds } from './MeasuredSamplePlan'
import { sameCambiEncoding } from '../OptimizationMetricContract.mjs'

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

// Receives an exclusively owned, already validated dense vector; preserve the
// exact summation order and percentile definition before sorting in place.
function summarizeOwnedVmaf(scores: number[]) {
  const vmafMean = scores.reduce((sum, score) => sum + score, 0) / scores.length
  scores.sort((a, b) => a - b)
  return { vmafMean, vmafP5: scores[Math.floor(scores.length * VMAF_LOW_PERCENTILE)] }
}

export function summarizeFrameScores(vmafScores: readonly number[], cambiScores: readonly number[]) {
  if (!vmafScores.length || vmafScores.length !== cambiScores.length ||
      !isValidFrameScoreVector(vmafScores, VMAF_SCORE_MAXIMUM) ||
      !isValidFrameScoreVector(cambiScores)) {
    throw new Error('Measured frame scores are incomplete or outside the model range')
  }
  return { ...summarizeOwnedVmaf([...vmafScores]),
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
  if (!isValidFrameScoreVector(scores, VMAF_SCORE_MAXIMUM)) return undefined
  return { frames: scores.length, ...summarizeOwnedVmaf([...scores]) }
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
        values.length !== expectedFrames[index]) return undefined
    for (const value of values) {
      if (!Number.isFinite(value) || value < 0 || value > VMAF_SCORE_MAXIMUM) return undefined
      scores.push(value)
    }
  }
  return { frames: scores.length, ...summarizeOwnedVmaf(scores) }
}

/** Pool source diagnostics in the same frame domain as measured candidate scores.
 * A screening prefix does not shorten the separately measured source control.
 */
export function poolSourceControlMetrics(windows: readonly {
  frames: number
  sourceSelfVmaf: number
  sourceCambiMean: number
}[]): Pick<MeasuredCandidate, 'sourceSelfVmaf' | 'sourceCambiMean'> {
  let frames = 0, vmafSum = 0, cambiSum = 0
  for (const window of windows) {
    frames += window.frames
    vmafSum += window.frames * window.sourceSelfVmaf
    cambiSum += window.frames * window.sourceCambiMean
  }
  return frames === 0 ? {} : { sourceSelfVmaf: vmafSum / frames, sourceCambiMean: cambiSum / frames }
}

/** Pool completed single-window audit receipts with the existing frame scorer.
 * Individual sample paths and response fingerprints do not identify the prefix. */
/** Same raw-score identity for native and pooled progressive panels. */


export function poolProgressiveAuditCandidate(blocks: readonly { candidate: MeasuredCandidate; sample: MeasuredCandidateSample }[]): MeasuredCandidate | undefined {
  if (!blocks.length) return undefined
  const first=blocks[0].candidate
  const key=candidateEncodingKey(first)
  if (blocks.some(({candidate:row,sample})=>candidateEncodingKey(row)!==key ||
      candidateEncodingKey(sample)!==key || !sameOptimizationMetricContract(first.metricBasis,row.metricBasis) ||
      !sameOptimizationMetricContract(row.metricBasis,sample.metricBasis) ||
      !sameCambiEncoding(first.cambiEncoding,row.cambiEncoding)||!sameCambiEncoding(row.cambiEncoding,sample.cambiEncoding) ||
      row.incompleteMeasurement || row.qualityRejectedReason || row.playbackBlockers?.length || sample.screeningOnly ||
      row.outputBytes!==sample.outputBytes || row.sampledDurationSeconds!==sample.sampledDurationSeconds ||
      row.encodingDurationMs!==sample.encodingDurationMs || !sample.vmafScores.length)) return undefined
  const samples=blocks.map(({sample},sampleIndex)=>({...sample,sampleIndex}))
  const scores=summarizeFrameScores(samples.flatMap(row=>row.vmafScores),samples.flatMap(row=>row.cambiScores))
  const structural=poolMeasuredStructuralVmaf(samples,samples.map(row=>row.vmafScores.length))
  const {samplePaths:_paths,sampleResponseFingerprint:_fingerprint,pooledStructuralVmaf:_structural,
    qualityWindows:_windows,grainDiagnostics:_grain,...base}=first
  return {...base,...scores,sampleResponseFingerprint:samplePanelResponseFingerprint(samples,first.metricBasis?.model),
    ...(structural?{pooledStructuralVmaf:structural}:{}),
    outputBytes:samples.reduce((sum,row)=>sum+row.outputBytes,0),
    sampledDurationSeconds:samples.reduce((sum,row)=>sum+row.sampledDurationSeconds,0),
    encodingDurationMs:samples.reduce((sum,row)=>sum+row.encodingDurationMs,0),
    grainDiagnostics:blocks.flatMap(({candidate},sampleIndex)=>(candidate.grainDiagnostics??[]).map(window=>({...window,sampleIndex}))),
    qualityWindows:blocks.flatMap(({candidate})=>candidate.qualityWindows??[]),
    ...poolSourceControlMetrics(samples.map(row=>({frames:row.vmafScores.length,
      sourceSelfVmaf:row.sourceSelfVmaf,sourceCambiMean:row.sourceCambiMean}))),
    incompleteMeasurement:false}
}
