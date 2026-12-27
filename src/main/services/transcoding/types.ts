
import type { OptimizationEncoderPolicy } from '../../../shared/optimizationEncoderPolicies'
import type { FileAnalysisResult } from '../MediaFileAnalyzer'
import type { GpuEncoderDeviceSelector } from '../utils/GpuDetector'

import type { StreamSelectionPolicy } from './StreamSelectionPlan'
import type { TargetTranscodePlan } from './TargetTranscodePlan'
import type { OptimizationVideoCodec } from './OptimizationCodecPolicy'

/** Shared resolved and request-time options for planning, command builders and execution. */
export interface TranscodeOptions {
  targetCodec?: OptimizationVideoCodec
  grainPolicy?: import('./GrainPolicy').GrainPolicy
  grainRemoval?: import('./GrainPolicy').ResolvedGrainRemoval
  streamSelection?: StreamSelectionPolicy
  useGpu?: boolean
  encoder?: string
  crf?: number
  measuredRateControlMode?: import('./OptimizationEncoderPolicy').MeasuredRateControlMode
  measuredTargetRateKbps?: number
  measuredEncoderControl?: import('./OptimizationEncoderPolicy').MeasuredEncoderControl
  measuredBitDepth?: 8 | 10
  preset?: string
  customArgs?: string
  gpuId?: string
  gpuDeviceSelector?: GpuEncoderDeviceSelector
  maxOutputBytes?: number
  optimizationMode?: 'smart' | 'remux_only' | 'transcode'
  qualityProfile?: 'transparent' | 'balanced' | 'maximum_savings'
  encoderPolicy?: OptimizationEncoderPolicy
  targetContainer?: 'mkv' | 'mp4'
  audioConversions?: Array<{ sourceIndex: number; codec: string; bitrateKbps: number }>
  /** Internal: the measurement candidate decodes an FFV1 lossless reference. */
  measurementReferenceInput?: boolean
  /** Internal isolated QSV diagnosis: true selects stock decode/QSV upload; false selects direct QSV hardware decode. Never an automatic production fallback. */
  qsvDiagnosticSoftwareDecode?: boolean
  targetHdrFormat?: 'SDR' | 'HDR10'
  targetConversion?: TargetTranscodePlan
  /** Internal calibration control; normal optimization uses the configured sample duration. */
  measurementSampleDurationSeconds?: number
  /** Internal calibration control; normal optimization uses the configured search budget. */
  measurementCandidateBudget?: number
  measurementSamplePositions?: readonly number[]
}

export interface ITranscodeCommandBuilder {
  buildFFmpegArgs(input: string, output: string, options: TranscodeOptions, analysis: FileAnalysisResult): string[]
}
