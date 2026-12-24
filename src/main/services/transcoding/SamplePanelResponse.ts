import { createHash } from 'node:crypto'
import { VMAF_LOW_PERCENTILE, type MeasuredCandidateSample } from '../MeasuredOptimizationPolicy'
import { VMAF_SCORE_MAXIMUM } from '../OptimizationMetricBasis'

/** Stable raw-score response identity, independent of temporary media paths. */
export function samplePanelResponseFingerprint(samples: readonly Pick<MeasuredCandidateSample, 'sampleIndex' | 'sampledDurationSeconds' | 'outputBytes' | 'screeningOnly' | 'vmafScores' | 'cambiScores' | 'cambiEncoding'>[], model: string | undefined) {
  return createHash('sha256').update(JSON.stringify(samples.map(sample => [
    model, sample.sampleIndex, sample.sampledDurationSeconds, sample.outputBytes, sample.screeningOnly ?? false,
    sample.vmafScores, sample.cambiScores, ...(sample.cambiEncoding?[sample.cambiEncoding.width,sample.cambiEncoding.height,sample.cambiEncoding.bitDepth]:[]),
  ]))).digest('hex')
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
