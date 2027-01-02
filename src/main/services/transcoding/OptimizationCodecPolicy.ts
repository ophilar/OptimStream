import { normalizeVideoCodec } from '../MediaNormalizer.ts'

/**
 * Supported *output* codecs for measured optimization.
 * A codec is not offered merely because FFmpeg can decode it: it needs a
 * verified encoder, quality-search domain, and output validation.
 * Keep UI labels and encoder selection in the same small registry.
 */
export const OPTIMIZATION_VIDEO_CODECS = [
  {
    value: 'hevc',
    label: 'HEVC (H.265)',
    shortLabel: 'H.265',
    description: 'Smaller files with broad device support.',
    softwareEncoder: 'x265',
    normalizedCodec: 'HEVC',
  },
  {
    value: 'av1',
    label: 'AV1',
    shortLabel: 'AV1',
    description: 'Smaller files; newer devices may be needed.',
    softwareEncoder: 'svt_av1',
    normalizedCodec: 'AV1',
  },
] as const

export type OptimizationVideoCodec = (typeof OPTIMIZATION_VIDEO_CODECS)[number]['value']
export function getOptimizationVideoCodec(codec: OptimizationVideoCodec) {
  const definition = OPTIMIZATION_VIDEO_CODECS.find(item => item.value === codec)
  if (!definition) throw new Error(`Unsupported optimization target codec: ${codec}`)
  return definition
}

/** Compare the actual bitstream codec independently of re-encoding policy. */
export function isSameVideoCodec(source: string | null | undefined, target: string | null | undefined): boolean {
  const normalized = normalizeVideoCodec(source)
  return Boolean(normalized && normalized === normalizeVideoCodec(target))
}

/** Consider conversions and same-codec recompression for registered targets.
 * Eligibility never establishes savings or permission to use unqualified output. */
export function allowsMeasuredVideoConversion(source: string | null | undefined, target: OptimizationVideoCodec): boolean {
  getOptimizationVideoCodec(target)
  return Boolean(normalizeVideoCodec(source))
}

export function measuredOptimizationTargetCodecs(
  source: string | null | undefined, requested?: OptimizationVideoCodec,
): OptimizationVideoCodec[] {
  return OPTIMIZATION_VIDEO_CODECS.map(codec => codec.value)
    .filter(codec => (!requested || codec === requested) && allowsMeasuredVideoConversion(source, codec))
}

export function assertVideoCodecConversion(source: string | null | undefined, target: OptimizationVideoCodec | undefined): void {
  if (!target) throw new Error('Target video codec must be explicitly selected.')
  if (!allowsMeasuredVideoConversion(source, target)) throw new Error('A verified source video codec is required for encoding')
}
