
import type { FileAnalysisResult } from '../MediaFileAnalyzer'
import type { TranscodeOptions } from './types'

// Main-tier bitrate limits in bits/s: ITU-T H.265 Annex A and AV1 Annex A.
const MAIN_TIER_BITRATE_LIMITS: Record<string, Record<number, number>> = {
  hevc: { 10: 128000, 20: 1500000, 21: 3000000, 30: 6000000, 31: 10000000, 40: 12000000, 41: 20000000, 50: 25000000, 51: 40000000, 52: 60000000, 60: 60000000, 61: 120000000, 62: 240000000 },
  av1: { 20: 1500000, 21: 3000000, 30: 6000000, 31: 10000000, 40: 12000000, 41: 20000000, 50: 30000000, 51: 40000000, 52: 60000000, 53: 60000000, 60: 60000000, 61: 100000000, 62: 160000000, 63: 160000000 },
}

export interface TargetTranscodePlan {
  container: 'mkv' | 'mp4'
  width: number
  height: number
  bitDepth: number
  profile: string
  level: number
  hdrFormat: string
  videoFilter: string
  inputArgs: string[]
  maximumVideoBitrate: number
  audio: Array<{ sourceIndex: number; codec: string; bitrateKbps?: number }>
  changes: string[]
}

export function validateTargetTranscodeBitrate(plan: TargetTranscodePlan, analysis: FileAnalysisResult): void {
  const peakBitrate = analysis.deepAnalysis?.peakBitrate
  if (peakBitrate === undefined) throw new Error('Measured peak video bitrate is required to verify the playback limit')
  if (peakBitrate * 1000 > plan.maximumVideoBitrate) throw new Error(`Measured peak video bitrate ${peakBitrate * 1000} bits/s exceeds the playback limit of ${plan.maximumVideoBitrate} bits/s`)
}

export function applyTargetTranscodePlan(args: string[], options: Pick<TranscodeOptions, 'targetConversion' | 'targetCodec' | 'encoder'>): void {
  const plan = options.targetConversion
  if (!plan) return
  // Target conversion uses software decoding before explicit filter/encoder transfers.
  for (const flag of ['-hwaccel', '-hwaccel_output_format', '-hwaccel_device', '-extra_hw_frames', ...(options.encoder?.startsWith('qsv') ? [] : ['-init_hw_device']), '-filter_hw_device', '-vf', '-maxrate', '-bufsize', '-pix_fmt']) {
    let index: number
    while ((index = args.indexOf(flag)) >= 0) args.splice(index, 2)
  }
  args.unshift(...plan.inputArgs)
  const levelRateLimit = MAIN_TIER_BITRATE_LIMITS[options.targetCodec!]?.[plan.level]
  if (!(Number.isFinite(plan.maximumVideoBitrate) && plan.maximumVideoBitrate > 0 &&
      Number.isFinite(levelRateLimit) && plan.maximumVideoBitrate <= levelRateLimit)) {
    throw new Error('Explicit playback conversion requires a valid video bitrate within the target level')
  }
  const bufferSize = Math.min(plan.maximumVideoBitrate * 2, levelRateLimit)
  // libaom constrained-quality requires the requested target bitrate and CRF.
  // Pure quality mode emits -b:v 0; only this explicit plan may replace it.
  if (options.encoder === 'libaom_av1') {
    const bitrate = args.indexOf('-b:v')
    if (bitrate < 0 || args[bitrate + 1] !== '0') throw new Error('Expected canonical libaom pure quality command')
    args[bitrate + 1] = String(plan.maximumVideoBitrate)
  }
  args.splice(args.length - 1, 0, '-vf', plan.videoFilter, '-pix_fmt', plan.bitDepth === 10 ? 'yuv420p10le' : 'yuv420p', ...(options.encoder?.startsWith('qsv') ? [] : ['-maxrate', String(plan.maximumVideoBitrate), '-bufsize', String(bufferSize)]))
  if (options.targetCodec === 'hevc') args.splice(args.length - 1, 0, '-profile:v', plan.profile === 'Main 10' ? 'main10' : 'main')
  const encoderLevel = options.targetCodec === 'av1' && options.encoder?.startsWith('nvenc') ? (Math.floor(plan.level / 10) - 2) * 4 + plan.level % 10 : options.encoder?.startsWith('qsv') || options.encoder === 'svt_av1' ? plan.level : plan.level / 10
  args.splice(args.length - 1, 0, '-level:v', String(encoderLevel))
  for (const [index, track] of plan.audio.entries()) {
    if (track.bitrateKbps !== undefined) args.splice(args.length - 1, 0, `-c:a:${index}`, track.codec, `-b:a:${index}`, `${track.bitrateKbps}k`)
  }
  if (plan.container === 'mp4') args.splice(args.length - 1, 0, '-movflags', '+faststart')
}

/** Finish a video encode command after encoder-specific options and stream mapping. */
export function finalizeVideoTranscodeArgs(args: string[], output: string, options: TranscodeOptions): string[] {
  if (!options.targetConversion && output.toLowerCase().endsWith('.mp4')) {
    args.push('-movflags', '+faststart')
  }
  args.push(output)
  applyTargetTranscodePlan(args, options)
  return args
}
