export const LEGACY_VMAF_MODEL = 'vmaf_v0.6.1'
export const SDR_VMAF_V1_MODEL = 'vmaf_v1.0.16_3d0h'
export const HDR_VMAF_V1_MODEL = 'hdr_vmaf_v1.1.8_3d0h'
export const VMAF_SCORE_MAXIMUM = 100

/** Shared numeric contract for aggregate candidate evidence, independent of approval and cache ownership. */
export function hasValidMeasuredCandidateMetrics(candidate) {
  const positive = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0
  const nonnegative = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0
  const vmaf = (value) => nonnegative(value) && value <= VMAF_SCORE_MAXIMUM
  return positive(candidate.outputBytes) && positive(candidate.sampledDurationSeconds) &&
    vmaf(candidate.vmafMean) && vmaf(candidate.vmafP5) && nonnegative(candidate.cambiMean)
}

/** Exact scored evidence is comparable independently of size or final quality tier. */
export function isComparableOptimStreamObservation(row) {
  return row.incompleteMeasurement !== true && !row.qualityRejectedReason && !row.playbackBlockers?.length &&
    hasValidMeasuredCandidateMetrics(row)
}

/** Only these named model versions integrate CAMBI into VMAF. */
export function vmafIncludesCambi(model) {
  return model === SDR_VMAF_V1_MODEL || model === HDR_VMAF_V1_MODEL
}

/** Validate the metric identity at persisted and replay evidence boundaries. */
export function isOptimizationMetricBasis(value) {
  if (!value || typeof value !== 'object') return false
  const m = value
  return m.vmafMaximum === VMAF_SCORE_MAXIMUM && (
    (m.model === LEGACY_VMAF_MODEL && m.domain === 'sdr' && m.qualityContract === 'legacy-audit') ||
    (m.model === SDR_VMAF_V1_MODEL && m.domain === 'sdr' && ['uncalibrated', 'calibrated'].includes(m.qualityContract)) ||
    (m.model === HDR_VMAF_V1_MODEL && m.domain === 'hdr10' && ['uncalibrated','calibrated'].includes(m.qualityContract) &&
      m.colorEvidence==='embedded' && m.rangeEvidence==='embedded')) &&
    ['embedded', 'inferred', 'ambiguous'].includes(m.colorEvidence) &&
    ['embedded', 'measured', 'unknown'].includes(m.rangeEvidence)
}

/** Classify an observed difference for review, not for admission or rejection. */
export function uncalibratedQualityReviewBand(delta, bands) {
  if (!Number.isFinite(delta) || !bands) return 'unresolved'
  const { lowPriorityBelow, inspectScenesAt } = bands
  if (!Number.isFinite(lowPriorityBelow) || !Number.isFinite(inspectScenesAt) ||
      lowPriorityBelow <= 0 || inspectScenesAt <= lowPriorityBelow) return 'unresolved'
  const magnitude = Math.abs(delta)
  if (magnitude < lowPriorityBelow) return 'low-priority'
  return magnitude < inspectScenesAt ? 'inconclusive' : 'inspect-scenes'
}

/** Compare the scoring contract, not the route by which color tags were established. */
export function sameOptimizationMetricContract(expected, observed) {
  return isOptimizationMetricBasis(expected) && isOptimizationMetricBasis(observed) &&
    expected.model === observed.model && expected.domain === observed.domain &&
    expected.vmafMaximum === observed.vmafMaximum && expected.qualityContract === observed.qualityContract
}
