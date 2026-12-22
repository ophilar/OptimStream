import type { OptimizationMetricBasis } from './OptimizationMetricBasis'

export const LEGACY_VMAF_MODEL: 'vmaf_v0.6.1'
export const SDR_VMAF_V1_MODEL: 'vmaf_v1.0.16_3d0h'
export const HDR_VMAF_V1_MODEL: 'hdr_vmaf_v1.1.8_3d0h'
export const VMAF_SCORE_MAXIMUM: 100
export function vmafIncludesCambi(model: unknown): boolean
export function isOptimizationMetricBasis(value: unknown): value is OptimizationMetricBasis
export function sameOptimizationMetricContract(expected: unknown, observed: unknown): boolean

export interface UncalibratedQualityReviewBands {
  readonly lowPriorityBelow: number
  readonly inspectScenesAt: number
}

export function uncalibratedQualityReviewBand(delta: number, bands?: UncalibratedQualityReviewBands):
  'unresolved' | 'low-priority' | 'inconclusive' | 'inspect-scenes'

export function hasValidMeasuredCandidateMetrics(candidate: {
  outputBytes?: unknown; sampledDurationSeconds?: unknown; vmafMean?: unknown; vmafP5?: unknown; cambiMean?: unknown
}): boolean
export function isComparableOptimStreamObservation(row: Parameters<typeof hasValidMeasuredCandidateMetrics>[0] & {
  incompleteMeasurement?: boolean; qualityRejectedReason?: string; playbackBlockers?: readonly string[]
}): boolean
