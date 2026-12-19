export const LEGACY_VMAF_MODEL = 'vmaf_v0.6.1'
export const SDR_VMAF_V1_MODEL = 'vmaf_v1.0.16_3d0h'
export const HDR_VMAF_V1_MODEL = 'hdr_vmaf_v1.1.8_3d0h'
export const VMAF_SCORE_MAXIMUM = 100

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

/** Decision margins used when independent finalist evidence compares nearby
 * quality-size points. Display precision remains separate from these margins. */
export const OPTIMIZATION_DECISION_MARGINS = Object.freeze({
  vmafMean: 0.05,
  vmafP5: 0.05,
  cambiMean: 0.05,
  outputMb: 0.01,
})

/** Practical review bands for an observed uncalibrated point difference.
 * These bands describe follow-up priority. They are not acceptance gates. */
export function uncalibratedQualityReviewBand(delta) {
  const magnitude = Math.abs(delta)
  return magnitude < 0.5 ? 'low-priority' : magnitude < 2 ? 'inconclusive' : 'inspect-scenes'
}

/** Compare the scoring contract, not the route by which color tags were established. */
export function sameOptimizationMetricContract(expected, observed) {
  return isOptimizationMetricBasis(expected) && isOptimizationMetricBasis(observed) &&
    expected.model === observed.model && expected.domain === observed.domain &&
    expected.vmafMaximum === observed.vmafMaximum && expected.qualityContract === observed.qualityContract
}
