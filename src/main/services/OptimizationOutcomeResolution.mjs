import { uncalibratedQualityReviewBand } from './OptimizationMetricContract.mjs'

/** Descriptive pairwise quality topology. Review bands are not a product
 * threshold, an equivalence relation, or a reason to discard raw outcomes. */
export function describeQualityOutcomeTopology(qualities, reviewPolicy) {
  if (!reviewPolicy) return undefined
  const points = qualities.filter(row => Number.isFinite(row.mean) && Number.isFinite(row.p5))
  const meanBands = {}, p5Bands = {}
  let nearPairs = 0
  for (let i = 0; i < points.length; i++) for (let j = 0; j < i; j++) {
    const mean = uncalibratedQualityReviewBand(points[i].mean - points[j].mean, reviewPolicy.bands)
    const p5 = uncalibratedQualityReviewBand(points[i].p5 - points[j].p5, reviewPolicy.bands)
    meanBands[mean] = (meanBands[mean] ?? 0) + 1
    p5Bands[p5] = (p5Bands[p5] ?? 0) + 1
    if (mean === 'low-priority' && p5 === 'low-priority') nearPairs++
  }
  return { policyVersion: reviewPolicy.version, model: reviewPolicy.model, intent: reviewPolicy.intent,
    candidates: points.length, pairCount: points.length * (points.length - 1) / 2, nearPairs, meanBands, p5Bands,
    savingsMateriality: 'unresolved', encodeTimeMateriality: 'unresolved', changesRawFrontier: false }
}

/**
 * An explicitly supplied historical research resolution for practical outcome comparisons.
 *
 * This module deliberately has no product defaults. Resolution is supplied
 * by a caller's explicit research policy, not the output review YAML. It is never
 * learned, inferred, or created from calibration data. Raw observations remain
 * available when a policy is absent, while materiality-dependent decisions
 * report that they are unresolved.
 */
export function createOptimizationOutcomeResolution({
  policy,
  qualityMean,
  qualityP5,
  savingsAbsoluteBytes,
  savingsRelative,
  encodeTimeAbsoluteSeconds,
  encodeTimeRelative,
  sourceBytes,
  sourceDurationSeconds,
  policyId,
} = {}) {
  const sourcePolicy = policy && typeof policy === 'object' ? policy : {
    qualityMean, qualityP5, savingsAbsoluteBytes, savingsRelative,
    encodeTimeAbsoluteSeconds, encodeTimeRelative, policyId,
  }
  const resolvedQualityMean = sourcePolicy.qualityMean
  const resolvedQualityP5 = sourcePolicy.qualityP5
  const resolvedSavingsAbsoluteBytes = sourcePolicy.savingsAbsoluteBytes
  const resolvedSavingsRelative = sourcePolicy.savingsRelative
  const resolvedEncodeTimeAbsoluteSeconds = sourcePolicy.encodeTimeAbsoluteSeconds
  const resolvedEncodeTimeRelative = sourcePolicy.encodeTimeRelative
  const resolvedPolicyId = sourcePolicy.policyId
  const positive = value => Number.isFinite(value) && value > 0
  if (!positive(resolvedQualityMean) || !positive(resolvedQualityP5) ||
      resolvedSavingsAbsoluteBytes !== undefined && !positive(resolvedSavingsAbsoluteBytes) ||
      resolvedSavingsRelative !== undefined && !positive(resolvedSavingsRelative) ||
      resolvedEncodeTimeAbsoluteSeconds !== undefined && !positive(resolvedEncodeTimeAbsoluteSeconds) ||
      resolvedEncodeTimeRelative !== undefined && !positive(resolvedEncodeTimeRelative) ||
      !positive(sourceBytes) || !positive(sourceDurationSeconds) ||
      typeof resolvedPolicyId !== 'string' || !resolvedPolicyId)
    throw new Error('An outcome topology policy requires positive values, source identity and a policy id')
  return Object.freeze({
    version: 1,
    qualityMean: resolvedQualityMean,
    qualityP5: resolvedQualityP5,
    ...(resolvedSavingsAbsoluteBytes === undefined ? {} : { savingsAbsoluteBytes: resolvedSavingsAbsoluteBytes }),
    ...(resolvedSavingsRelative === undefined ? {} : { savingsRelative: resolvedSavingsRelative }),
    ...(resolvedEncodeTimeAbsoluteSeconds === undefined ? {} : { encodeTimeAbsoluteSeconds: resolvedEncodeTimeAbsoluteSeconds }),
    ...(resolvedEncodeTimeRelative === undefined ? {} : { encodeTimeRelative: resolvedEncodeTimeRelative }),
    sourceBytes,
    sourceDurationSeconds,
    policyId: resolvedPolicyId,
  })
}

export function outcomeResolutionKey(resolution) {
  if (!resolution || resolution.version !== 1) return undefined
  return JSON.stringify([
    resolution.qualityMean, resolution.qualityP5,
    resolution.savingsAbsoluteBytes, resolution.savingsRelative,
    resolution.encodeTimeAbsoluteSeconds, resolution.encodeTimeRelative,
    resolution.sourceBytes, resolution.sourceDurationSeconds,
    resolution.policyId,
  ])
}

export function meaningfulDifference(a, b, epsilon) {
  if (![a, b, epsilon].every(Number.isFinite) || epsilon <= 0) return undefined
  return Math.abs(a - b) >= epsilon
}

export function minimumMeaningfulSavingsBytes(sourceBytes, resolution) {
  if (!resolution || !Number.isFinite(resolution.savingsAbsoluteBytes) || !Number.isFinite(resolution.savingsRelative) ||
      !Number.isFinite(sourceBytes) || sourceBytes <= 0) return undefined
  return Math.max(resolution.savingsAbsoluteBytes, resolution.savingsRelative * sourceBytes)
}

export function minimumMeaningfulEncodeSeconds(referenceSeconds, resolution) {
  if (!resolution || !Number.isFinite(resolution.encodeTimeAbsoluteSeconds) || !Number.isFinite(resolution.encodeTimeRelative) ||
      !Number.isFinite(referenceSeconds) || referenceSeconds <= 0) return undefined
  return Math.max(resolution.encodeTimeAbsoluteSeconds, resolution.encodeTimeRelative * referenceSeconds)
}

export function meaningfulSavingsDifference({ beforeBytes, afterBytes, sourceBytes, resolution }) {
  if (![beforeBytes, afterBytes].every(Number.isFinite)) return undefined
  const minimum=minimumMeaningfulSavingsBytes(sourceBytes,resolution)
  return minimum===undefined?undefined:Math.abs(beforeBytes-afterBytes)>=minimum
}

export function meaningfulEncodeTimeDifference({ beforeSeconds, afterSeconds, resolution }) {
  if (![beforeSeconds, afterSeconds].every(Number.isFinite) || beforeSeconds<=0 || afterSeconds<=0) return undefined
  // Comparing a neighborhood, unlike pricing a directed improvement,
  // must not depend on which observed candidate happened to arrive first.
  const minimum=minimumMeaningfulEncodeSeconds(Math.min(beforeSeconds,afterSeconds),resolution)
  return minimum===undefined?undefined:Math.abs(beforeSeconds-afterSeconds)>=minimum
}

export function meaningfulQualityDifference({ beforeMean, afterMean, beforeP5, afterP5, resolution }) {
  if (!resolution || ![beforeMean, afterMean, beforeP5, afterP5].every(Number.isFinite)) return undefined
  return Math.abs(afterMean - beforeMean) >= resolution.qualityMean ||
    Math.abs(afterP5 - beforeP5) >= resolution.qualityP5
}

/**
 * Convert an outcome into a maximize-oriented vector. Quality is normalized to
 * the VMAF range, savings is a fraction, and effort is a maximize-oriented
 * ratio against the source duration.
 */
export function outcomeVector({ mean, p5, outputBytes, sourceBytes, effortSeconds, sourceDurationSeconds }) {
  if (![mean, p5, outputBytes, sourceBytes].every(Number.isFinite) || sourceBytes <= 0 ||
      mean < 0 || mean > 100 || p5 < 0 || p5 > 100 || outputBytes <= 0)
    return undefined
  const vector = [mean / 100, p5 / 100, 1 - outputBytes / sourceBytes]
  if (effortSeconds !== undefined) {
    if (!Number.isFinite(effortSeconds) || effortSeconds <= 0 ||
        !Number.isFinite(sourceDurationSeconds) || sourceDurationSeconds <= 0) return undefined
    vector.push(1 - effortSeconds / sourceDurationSeconds)
  }
  return vector
}

/** A candidate contributes only when it crosses the supplied resolution. */
export function materiallyImprovesOutcome(candidate, incumbent, resolution) {
  if (!resolution || !candidate || !incumbent) return undefined
  // Neighborhood distance is symmetric; improvement is directed.  Do not
  // reuse absolute-difference helpers here, because a larger file or slower
  // encode is materially different but not materially better.
  const quality = [incumbent.mean, candidate.mean, incumbent.p5, candidate.p5].every(Number.isFinite)
    ? candidate.mean - incumbent.mean >= resolution.qualityMean ||
      candidate.p5 - incumbent.p5 >= resolution.qualityP5
    : undefined
  const savingsMinimum = minimumMeaningfulSavingsBytes(resolution.sourceBytes, resolution)
  const savings = [incumbent.outputBytes, candidate.outputBytes].every(Number.isFinite) && savingsMinimum !== undefined
    ? incumbent.outputBytes - candidate.outputBytes >= savingsMinimum : undefined
  const effort = incumbent.effortSeconds === undefined || candidate.effortSeconds === undefined
    ? undefined
    : (() => {
      const minimum = minimumMeaningfulEncodeSeconds(Math.min(incumbent.effortSeconds, candidate.effortSeconds), resolution)
      return minimum === undefined ? undefined : incumbent.effortSeconds - candidate.effortSeconds >= minimum
    })()
  const improvements=[quality,savings,effort]
  return improvements.includes(true) ? true : improvements.includes(undefined) ? undefined : false
}
