import type { OptimizationMetricBasis } from './OptimizationMetricBasis'

export const LEGACY_VMAF_MODEL: 'vmaf_v0.6.1'
export const SDR_VMAF_V1_MODEL: 'vmaf_v1.0.16_3d0h'
export const SDR_VMAF_V1_4K_MODEL: 'vmaf_v1.0.16_1d5h_2160'
export const HDR_VMAF_V1_4K_MODEL: 'hdr_vmaf_v1.1.8_1d5h_2160'
export const HDR_VMAF_V1_MODEL: 'hdr_vmaf_v1.1.8_3d0h'
export const VMAF_SCORE_MAXIMUM: 100
export interface ViewingGeometry { version:1; displayWidth:number;displayHeight:number;width:number;height:number;sourceWidth:number;sourceHeight:number;sarNumerator:number;sarDenominator:number;transform:'active-picture-fit'|'model-conversion-target' }
export const CAMBI_ENCODING_CONTRACT: 'encoded-side-v1'
export interface CambiEncoding {width:number;height:number;bitDepth:8|10|12|16}
export function isCambiEncoding(value:unknown):value is CambiEncoding
export function integratedCambiReceiptKey(keys:unknown,encoded:unknown):string|undefined
export function sameCambiEncoding(a:unknown,b:unknown):boolean
export function normalizeScoringSar(sar?:string):[number,number]
export function scoringViewingGeometry(width:number,height:number,sar:string|undefined,domain:'sdr'): {model:typeof SDR_VMAF_V1_MODEL|typeof SDR_VMAF_V1_4K_MODEL;geometry:ViewingGeometry}
export function scoringViewingGeometry(width:number,height:number,sar:string|undefined,domain:'hdr10'): {model:typeof HDR_VMAF_V1_MODEL|typeof HDR_VMAF_V1_4K_MODEL;geometry:ViewingGeometry}
export function isNativeVmafModel(model:unknown):boolean
export function isSdrVmafV1Model(model:unknown):boolean
export function isHdrVmafV1Model(model:unknown):boolean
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
