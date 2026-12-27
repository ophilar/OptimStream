import type { BigIntStats } from 'node:fs'

export function sameOptimStreamSourceStat(a: BigIntStats, b: BigIntStats): boolean
export { sha256File } from '../utils/FileHash.mjs'
export function hashOptimStreamSourceIdentity(sourcePath: string, expected?: BigIntStats, signal?: AbortSignal): Promise<{ sha256: string; bytes: string }>
export type OptimStreamFilesystemIdentity = { kind: 'filesystem-v1'; key: string; bytes: string; filesystem: Record<'dev' | 'ino' | 'size' | 'mtimeNs' | 'ctimeNs', string> }
export type OptimStreamSourceIdentity = OptimStreamFilesystemIdentity | { sha256: string; bytes: string }
export function resolveOptimStreamSourceIdentity(sourcePath: string, options?: {
  expectedStat?: BigIntStats; expectedSourceKey?: string; sessionIdentity?: OptimStreamFilesystemIdentity; signal?: AbortSignal
}): Promise<OptimStreamFilesystemIdentity>
export function optimStreamSourceKey(identity: OptimStreamSourceIdentity): string
export function optimStreamMeasurementKey(scope: readonly unknown[]): string
export function optimStreamMeasurementScope(scope: {
  sourceSha256: string; measurementVersion: number; capabilityFingerprint: string; measurementFingerprint: string
  metricBasis?: import('../OptimizationMetricBasis').OptimizationMetricBasis
  windows: readonly import('../MeasuredOptimizationService').SampleWindow[]; outputExtension: string
  grainPolicy: import('./GrainPolicy').GrainPolicy; referenceFilter?: string; grainRemoval?: import('./GrainPolicy').ResolvedGrainRemoval
  purpose?: 'tuning' | 'refinement' | 'finalist-audit'
}): string
export function optimStreamCommandFingerprint(command: readonly string[]): string
export function optimStreamObservationMatches(fingerprint: unknown, command: readonly string[]): boolean

import type { CandidateEncodingParameters } from '../MeasuredOptimizationPolicy'
export const LIBAOM_CONSTRAINED_RATE_MAX_KBPS: number
export type ValidMeasuredRateControl =
  | { measuredRateControlMode?: undefined; measuredTargetRateKbps?: never }
  | { encoder: 'nvenc_h265'; measuredRateControlMode: 'nvenc-hevc-constqp'; measuredTargetRateKbps?: never }
  | { encoder: 'libaom_av1'; gpuId?: undefined; measuredRateControlMode: 'libaom-constrained-quality'; measuredTargetRateKbps: number; measuredEncoderControl?: undefined }
export function validMeasuredRateControl(point: { encoder?: unknown; gpuId?: unknown; quality?: unknown; measuredRateControlMode?: unknown; measuredTargetRateKbps?: unknown; measuredEncoderControl?: unknown }): point is ValidMeasuredRateControl
export function candidateDeviceKey(candidate: Pick<CandidateEncodingParameters, 'encoder' | 'gpuId'>): string
export function candidateFamilyKey(candidate: Omit<CandidateEncodingParameters, 'quality'>): string
export function candidateEncodingKey(candidate: CandidateEncodingParameters): string

export function grainRemovalIdentity(transform?: import('./GrainPolicy').ResolvedGrainRemoval): readonly unknown[] | undefined
