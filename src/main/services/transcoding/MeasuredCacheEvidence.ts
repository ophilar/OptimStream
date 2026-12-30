import path from 'node:path'
import { measuredSampleStem, sourceReferenceFrameCountsMatch, poolSourceControlMetrics, type MeasurementSourcePreparation } from '../MeasuredOptimizationService'
import { candidateEncodingKey, matchesCurrentMeasurementCacheScope, type CachedMeasurement, type CandidateEncodingParameters } from '../MeasuredOptimizationPolicy'
import { hasValidMeasuredCandidateMetrics, resolveOptimizationMetricBasis, sameOptimizationMetricContract } from '../OptimizationMetricBasis'

const sameBasis = (left: unknown, right: Parameters<typeof sameOptimizationMetricContract>[0]) =>
  sameOptimizationMetricContract(right, left)
const bounded = (value: number, maximum: number) => Number.isFinite(value) && value >= 0 && value <= maximum
const nonnegative = (value: number) => Number.isFinite(value) && value >= 0
const isDigest = (value: unknown) => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
const matchesSampleFilename = (file: string, candidate: CandidateEncodingParameters, index: number) =>
  path.basename(file, path.extname(file)) === measuredSampleStem(candidate, index)

/** Semantic receipt check for the current desktop automatic model only.
 * Includes record shape, scope, path containment and metric semantics. The reader separately verifies current file contents.
 */
export function assertCurrentMeasurementCacheEvidence(
  cached: CachedMeasurement, plannedWindows: number, sampleDirectory: string, cacheKey: string, sourceSha256: string,
): void {
  const hasValidTimingEvidence = (evidence: MeasurementSourcePreparation['samples'][number]['source']) =>
    Number.isInteger(evidence.frames) && evidence.frames > 0 && Array.isArray(evidence.timestamps) && evidence.timestamps.length === evidence.frames &&
    evidence.timestamps.every((timestamp, index) => Number.isFinite(timestamp) && (index === 0 || timestamp > evidence.timestamps[index - 1])) && Number.isFinite(evidence.timestampPrecisionSeconds) && evidence.timestampPrecisionSeconds > 0 &&
    Number.isFinite(evidence.durationSeconds) && evidence.durationSeconds > 0 &&
    ['width', 'height'].every(key => evidence[key as 'width' | 'height'] === undefined || Number.isFinite(evidence[key as 'width' | 'height'])) &&
    ['pixelFormat', 'colorRange', 'colorSpace', 'colorTransfer', 'colorPrimaries'].every(key => evidence[key as 'pixelFormat' | 'colorRange' | 'colorSpace' | 'colorTransfer' | 'colorPrimaries'] === undefined || typeof evidence[key as 'pixelFormat' | 'colorRange' | 'colorSpace' | 'colorTransfer' | 'colorPrimaries'] === 'string')
  const sampleRoot = path.resolve(sampleDirectory)
  const isWithinSampleDirectory = (samplePath: string) => {
    const relative = path.relative(sampleRoot, path.resolve(samplePath))
    return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
  }
  const validSourcePreparation = cached.sourcePreparation === undefined ||
    Array.isArray(cached.sourcePreparation.samples) && cached.sourcePreparation.samples.length === plannedWindows && cached.sourcePreparation.samples.every(sample =>
      hasValidTimingEvidence(sample.source) && hasValidTimingEvidence(sample.reference))
  const valid = matchesCurrentMeasurementCacheScope(cached, cacheKey, sourceSha256) &&
    Array.isArray(cached.sampleHashes) && Array.isArray(cached.partialSamples) && Array.isArray(cached.partialSampleHashes) &&
    validSourcePreparation &&
    cached.candidates.every(candidate => Number.isFinite(candidate.encodingDurationMs) && candidate.encodingDurationMs! >= 0 &&
      Array.isArray(candidate.samplePaths)) &&
    cached.partialSamples.every(sample => typeof sample.encoder === 'string' && typeof sample.preset === 'string' && Number.isFinite(sample.quality) && Number.isInteger(sample.sampleIndex) && sample.sampleIndex >= 0 &&
      (sample.screeningOnly === undefined || typeof sample.screeningOnly === 'boolean') &&
      Number.isFinite(sample.outputBytes) && sample.outputBytes > 0 && Number.isFinite(sample.sampledDurationSeconds) && sample.sampledDurationSeconds > 0 &&
      Number.isFinite(sample.encodingDurationMs) && sample.encodingDurationMs >= 0 && Array.isArray(sample.vmafScores) && Array.isArray(sample.cambiScores) &&
      typeof sample.samplePath === 'string') &&
    (cached.candidates.length > 0 || cached.partialSamples.length > 0 || (cached.sourcePreparation?.samples.length ?? 0) > 0) && cached.candidates.every((candidate, candidateIndex) => {
      const paths = candidate.samplePaths ?? []
      return cached.sampleHashes[candidateIndex]?.length === paths.length && paths.every(isWithinSampleDirectory)
    }) && cached.sampleHashes.length === cached.candidates.length &&
    cached.partialSamples.length === cached.partialSampleHashes.length && cached.partialSamples.every(sample => {
      return isWithinSampleDirectory(sample.samplePath)
    })
  if (!valid) throw new Error('Cached measurement record does not match its source or cache directory')
  const preparation = cached.sourcePreparation
  const basis = preparation?.metricBasis
  if (!preparation || !basis || preparation.samples.length !== plannedWindows) {
    throw new Error('Measured cache is missing current model source-window evidence')
  }
  const windows = preparation.samples
  for (const window of windows) {
    if (!sourceReferenceFrameCountsMatch(window.source, window.reference) || !sameBasis(basis, resolveOptimizationMetricBasis(window.source)) ||
        !sameBasis(basis, resolveOptimizationMetricBasis(window.reference)) ||
        !bounded(window.sourceSelfVmaf, basis.vmafMaximum) || !nonnegative(window.sourceCambiMean)) {
      throw new Error('Measured cache source-window evidence differs from its model')
    }
  }
  // All candidates with the same prefix length use the same immutable
  // prepared windows. Pool their exact source controls only once per prefix.
  const prefixEvidence = new Map<number, { sourceControl: ReturnType<typeof poolSourceControlMetrics>; duration: number }>()
  const evidenceFor = (count: number) => {
    let evidence = prefixEvidence.get(count)
    if (!evidence) {
      const usedWindows = windows.slice(0, count)
      evidence = {
        sourceControl: poolSourceControlMetrics(usedWindows.map(window => ({
          frames: window.source.frames, sourceSelfVmaf: window.sourceSelfVmaf, sourceCambiMean: window.sourceCambiMean,
        }))),
        duration: usedWindows.reduce((total, window) => total + window.source.durationSeconds, 0),
      }
      prefixEvidence.set(count, evidence)
    }
    return evidence
  }
  const seen = new Set<string>()
  for (const [candidateIndex, candidate] of cached.candidates.entries()) {
    const paths = candidate.samplePaths!
    const key = candidateEncodingKey(candidate)
    const count = paths.length
    const { sourceControl, duration } = evidenceFor(count)
    if (seen.has(key) || !sameBasis(candidate.metricBasis, basis) ||
        !hasValidMeasuredCandidateMetrics(candidate) ||
        (candidate.sourceSelfVmaf !== undefined && candidate.sourceSelfVmaf !== sourceControl.sourceSelfVmaf) ||
        (candidate.sourceCambiMean !== undefined && candidate.sourceCambiMean !== sourceControl.sourceCambiMean) ||
        count < 1 || count > plannedWindows || (candidate.incompleteMeasurement !== true && count !== plannedWindows) ||
        candidate.sampledDurationSeconds !== duration ||
        !isDigest(candidate.sampleResponseFingerprint) || !cached.sampleHashes[candidateIndex].every(isDigest) ||
        !paths.every((file, index) => matchesSampleFilename(file, candidate, index))) {
      throw new Error('Measured cache candidate differs from its model or planned sample receipt')
    }
    seen.add(key)
  }
  const seenPartial = new Set<string>()
  for (const [index, sample] of cached.partialSamples.entries()) {
    const window = windows[sample.sampleIndex]
    const key = JSON.stringify([candidateEncodingKey(sample), sample.sampleIndex])
    if (!window || seenPartial.has(key) || !sameBasis(sample.metricBasis, basis) ||
        sample.screeningOnly === true || sample.sampledDurationSeconds !== window.source.durationSeconds ||
        sample.vmafScores.length !== window.reference.frames || sample.cambiScores.length !== window.reference.frames ||
        !sample.vmafScores.every(score => bounded(score, basis.vmafMaximum)) || !sample.cambiScores.every(nonnegative) ||
        sample.sourceSelfVmaf !== window.sourceSelfVmaf || sample.sourceCambiMean !== window.sourceCambiMean ||
        !isDigest(cached.partialSampleHashes[index]) || !matchesSampleFilename(sample.samplePath, sample, sample.sampleIndex)) {
      throw new Error('Measured cache partial sample differs from its planned window')
    }
    seenPartial.add(key)
  }
}
