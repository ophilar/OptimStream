import type { OptimizationQualityReviewPolicy } from '../config/OptimizationQualityReviewPolicy.mjs'

export function describeQualityOutcomeTopology(qualities: readonly { mean: number; p5: number }[],
  reviewPolicy?: OptimizationQualityReviewPolicy): {
  policyVersion: number
  model: string
  intent: 'review-only'
  candidates: number
  pairCount: number
  nearPairs: number
  meanBands: Record<string, number>
  p5Bands: Record<string, number>
  savingsMateriality: 'unresolved'
  encodeTimeMateriality: 'unresolved'
  changesRawFrontier: false
} | undefined

export interface OptimizationOutcomeResolution {
  readonly version: 1
  readonly qualityMean: number
  readonly qualityP5: number
  readonly savingsAbsoluteBytes?: number
  readonly savingsRelative?: number
  readonly encodeTimeAbsoluteSeconds?: number
  readonly encodeTimeRelative?: number
  readonly sourceBytes: number
  readonly sourceDurationSeconds: number
  readonly policyId: string
}
export function createOptimizationOutcomeResolution(options: {
  policy?: {
    qualityMean: number
    qualityP5: number
    savingsAbsoluteBytes?: number
    savingsRelative?: number
    encodeTimeAbsoluteSeconds?: number
    encodeTimeRelative?: number
    policyId: string
  }
  qualityMean?: number
  qualityP5?: number
  savingsAbsoluteBytes?: number
  savingsRelative?: number
  encodeTimeAbsoluteSeconds?: number
  encodeTimeRelative?: number
  sourceBytes: number
  sourceDurationSeconds: number
  policyId?: string
}): OptimizationOutcomeResolution
export function outcomeResolutionKey(resolution: OptimizationOutcomeResolution | undefined): string | undefined
export function minimumMeaningfulSavingsBytes(sourceBytes: number, resolution: OptimizationOutcomeResolution | undefined): number | undefined
export function minimumMeaningfulEncodeSeconds(referenceSeconds: number, resolution: OptimizationOutcomeResolution | undefined): number | undefined
export function meaningfulDifference(a: number, b: number, epsilon: number): boolean | undefined
export function meaningfulSavingsDifference(options: { beforeBytes: number; afterBytes: number; sourceBytes: number; resolution: OptimizationOutcomeResolution }): boolean | undefined
export function meaningfulEncodeTimeDifference(options: { beforeSeconds: number; afterSeconds: number; resolution: OptimizationOutcomeResolution }): boolean | undefined
export function meaningfulQualityDifference(options: { beforeMean: number; afterMean: number; beforeP5: number; afterP5: number; resolution: OptimizationOutcomeResolution }): boolean | undefined
export function outcomeVector(options: { mean: number; p5: number; outputBytes: number; sourceBytes: number; effortSeconds?: number; sourceDurationSeconds?: number }): number[] | undefined
export function materiallyImprovesOutcome(candidate: unknown, incumbent: unknown, resolution: OptimizationOutcomeResolution): boolean | undefined
