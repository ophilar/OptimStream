import type { FileAnalysisResult } from '../MediaFileAnalyzer'
import type { TranscodeOptions } from './types'
import { encoderDeviceInitializationArgs, getHardwareEncoder } from '../TranscodingCapabilities'
import { isMeasuredSoftwareEncoder, isNativeGrainControl, optimStreamUsesNvenc } from './OptimizationEncoderPolicy'

export const GRAIN_POLICIES = ['preserve', 'remove'] as const
export type GrainPolicy = typeof GRAIN_POLICIES[number]

export interface GrainRemovalRequest {
  backend: 'vulkan-nlmeans'
  gpuId: string
  strength: number
  patchSize: number
  researchSize: number
  parallelism: number
}

/** Resolved once against the stock FFmpeg and uniquely matched physical GPU. */
export interface ResolvedGrainRemoval extends GrainRemovalRequest {
  deviceName: string
  deviceUuid: string
  vendorId: string
  deviceId: string
  driverVersion: string
  pixelFormat: 'yuv420p' | 'yuv420p10le'
  ffmpegFingerprint: string
}

export function grainRemovalInputArgs(transform: ResolvedGrainRemoval): string[] {
  return ['-init_hw_device', `vulkan=grain:${transform.deviceName}`, '-filter_hw_device', 'grain']
}

export function grainRemovalVideoFilter(transform: ResolvedGrainRemoval): string {
  const { strength, patchSize, researchSize, parallelism, pixelFormat } = transform
  return `format=${pixelFormat},hwupload,nlmeans_vulkan=s=${strength}:p=${patchSize}:r=${researchSize}:t=${parallelism},hwdownload,format=${pixelFormat}`
}

/** Spatial-only upstream wavelet soft-threshold denoiser. The strength is explicit,
 * fixed across candidate and reference, and independent of seek history.
 * It is a creative transform, not an estimate of source noise or a guarantee
 * that every grain particle has been removed. */
export const GRAIN_REMOVAL_FILTER_NAME = 'vaguedenoiser'
export const GRAIN_REMOVAL_FILTER = `${GRAIN_REMOVAL_FILTER_NAME}=threshold=4:method=soft:nsteps=4`

export function grainPolicy(options: Pick<TranscodeOptions, 'grainPolicy'>): GrainPolicy {
  return options.grainPolicy ?? 'preserve'
}

export function grainReferenceFilter(options: Pick<TranscodeOptions, 'grainPolicy' | 'grainRemoval' | 'targetConversion'>): string | undefined {
  const filters = [grainPolicy(options) === 'remove' && !options.grainRemoval ? GRAIN_REMOVAL_FILTER : undefined, options.targetConversion?.videoFilter].filter(Boolean)
  return filters.length ? filters.join(',') : undefined
}

export function supportsGrainPolicyEncoder(encoder: string, policy: GrainPolicy, removal?: ResolvedGrainRemoval, candidateGpuId?: string): boolean {
  if (removal) {
    // The stock Vulkan -> CUDA derivation has been exercised on the same
    // physical NVIDIA device. D3D11/QSV upload cannot share its filter device.
    return policy === 'remove' && (isMeasuredSoftwareEncoder(encoder) ||
      (optimStreamUsesNvenc(encoder) && candidateGpuId === removal.gpuId))
  }
  // Explicit removal runs on software frames before upload. The actual
  // sample encode remains the per-source/device qualification boundary.
  return policy === 'preserve' || isMeasuredSoftwareEncoder(encoder) || optimStreamUsesNvenc(encoder) ||
    encoder === getHardwareEncoder('Intel', 'hevc') || encoder === getHardwareEncoder('Intel', 'av1')
}

export function assertGrainPolicySource(options: TranscodeOptions, video: FileAnalysisResult['video']): void {
  if (options.grainRemoval && grainPolicy(options) !== 'remove') throw new Error('GPU grain removal requires the remove grain policy')
  if (grainPolicy(options) !== 'remove') return
  if (options.grainRemoval && video?.pixelFormat !== options.grainRemoval.pixelFormat)
    throw new Error('GPU grain removal differs from the source native pixel format')
  if (options.optimizationMode === 'remux_only' || ['copy', 'remux'].includes(options.encoder ?? '')) {
    throw new Error('Grain removal requires video transcoding')
  }
  if (!video || !['yuv420p', 'yuv420p10le'].includes(video.pixelFormat ?? '') ||
      (video.hdrFormat && !['sdr', 'none'].includes(video.hdrFormat.toLowerCase())) ||
      ['smpte2084', 'arib-std-b67'].includes(video.colorTransfer ?? '') ||
      video.dolbyVisionProfile !== undefined) {
    throw new Error('Grain removal currently requires native 8-bit or 10-bit SDR video')
  }
  if (options.targetConversion) throw new Error('Grain removal with a playback video transformation requires separate verification')
  if (options.measuredEncoderControl && isNativeGrainControl(options.measuredEncoderControl)) {
    throw new Error('Grain removal cannot enable grain synthesis')
  }
}

/** Apply once before any existing format conversion or hardware upload. */
export function applyGrainPolicy(args: string[], options: TranscodeOptions, video: FileAnalysisResult['video'], preparedInput = false): void {
  assertGrainPolicySource(options, video)
  if (grainPolicy(options) !== 'remove') return
  if (!options.encoder || !supportsGrainPolicyEncoder(options.encoder, 'remove', options.grainRemoval, options.gpuId)) {
    throw new Error('The selected encoder does not support verified grain removal')
  }
  const removal = options.grainRemoval
  if (preparedInput && !removal) throw new Error('Prepared grain input requires explicit GPU removal')
  if (removal && optimStreamUsesNvenc(options.encoder)) {
    // FFmpeg has one global filter device. Retire the D3D11 upload only for
    // this explicit, independently verified same-device Vulkan/CUDA route.
    const initialization = encoderDeviceInitializationArgs('NVIDIA', options.gpuDeviceSelector)
    const index = args.indexOf('-init_hw_device')
    if (!initialization?.length || index < 0 ||
        !initialization.every((arg, position) => args[index + position] === arg))
      throw new Error('GPU grain removal requires the exact adapter-pinned NVENC command')
    args.splice(index, initialization.length)
    const filter = args.indexOf('-vf')
    if (filter < 0 || !/^format=(p010le|nv12),hwupload$/.test(args[filter + 1]))
      throw new Error('GPU grain removal requires the verified NVENC software-frame upload route')
    args[filter + 1] += '=derive_device=cuda'
  }
  if (preparedInput) {
    if (removal && optimStreamUsesNvenc(options.encoder)) args.splice(args.indexOf('-i'), 0, ...grainRemovalInputArgs(removal))
    return
  }
  const filter = args.indexOf('-vf')
  const creativeFilter = removal ? grainRemovalVideoFilter(removal) : GRAIN_REMOVAL_FILTER
  if (filter >= 0) args[filter + 1] = creativeFilter + ',' + args[filter + 1]
  else args.splice(args.length - 1, 0, '-vf', creativeFilter)
  if (removal) args.splice(args.indexOf('-i'), 0, ...grainRemovalInputArgs(removal))
}
