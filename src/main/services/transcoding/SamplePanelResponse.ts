import { createHash } from 'node:crypto'
import type { MeasuredCandidateSample } from '../MeasuredOptimizationPolicy'

/** Stable raw-score response identity, independent of temporary media paths. */
export function samplePanelResponseFingerprint(samples: readonly Pick<MeasuredCandidateSample, 'sampleIndex' | 'sampledDurationSeconds' | 'outputBytes' | 'screeningOnly' | 'vmafScores' | 'cambiScores'>[], model: string | undefined) {
  return createHash('sha256').update(JSON.stringify(samples.map(sample => [
    model, sample.sampleIndex, sample.sampledDurationSeconds, sample.outputBytes, sample.screeningOnly ?? false,
    sample.vmafScores, sample.cambiScores,
  ]))).digest('hex')
}
