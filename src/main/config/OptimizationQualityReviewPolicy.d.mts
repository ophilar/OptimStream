import type { UncalibratedQualityReviewBands } from '../services/OptimizationMetricContract.mjs'

export interface OptimizationQualityReviewPolicy {
  readonly version: 1
  readonly intent: 'review-only'
  readonly model: 'vmaf_v1.0.16_3d0h'
  readonly bands: UncalibratedQualityReviewBands
}

export function parseOptimizationQualityReviewPolicy(text: string): OptimizationQualityReviewPolicy
export function optimizationQualityReviewPolicyFor(model: unknown): OptimizationQualityReviewPolicy | undefined
