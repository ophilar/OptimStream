import type { GaussianUtilityAxis } from '@fluxcommon/optimization'

export interface RecommendationPoint {
  key: string
  mean: number
  p5: number
  savings: number
  effort?: number
}
export interface RecommendationSet {
  axes: string[]
  effortReference?: number
  keys: string[]
  qualityAnchorKeys: string[]
  bounds: { k: number; keys: string[]; lower: number; upper: number; gap: number }[]
  evidence: 'measured-domain-only'
  optimalityCertified: false
}
export function selectAnchoredRecommendationSet(points: readonly RecommendationPoint[], options?: { effortReference?: number }): RecommendationSet
export function prepareAnchoredReplacementGain(points: readonly RecommendationPoint[], options?: { effortReference?: number }): {
  keys: string[]
  baseline: number
  axes: string[]
  effortReference?: number
  expectedGain(axes: readonly GaussianUtilityAxis[]): number
} | undefined
export function measuredRecommendationSet<T>(measurements: readonly T[], options: {
  sourceBytes: number; durationSeconds: number; retainedBytesPerSecond?: number; maximumVideoRate?: number;
  candidateKey: (row: T) => string; comparable: (row: T) => boolean; effortReference?: number
}): RecommendationSet | undefined
