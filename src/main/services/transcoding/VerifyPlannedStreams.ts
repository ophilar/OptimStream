import type { FileAnalysisResult } from '../MediaFileAnalyzer'
import type { TranscodingParams } from '../TranscodingService'
import type { MeasurementProcessRunner, OutputQualityVerificationResult } from '../MeasuredOptimizationService'
import type { TranscodeOptions } from './types'
import { normalizeLanguage } from '../../constants/languages'
import { normalizeVideoCodec } from '../MediaNormalizer'
import { allowsMeasuredVideoConversion, isSameVideoCodec } from './OptimizationCodecPolicy'
import { buildStreamSelectionPlan, type StreamSelectionPlan } from './StreamSelectionPlan'
import { validateTargetTranscodeBitrate } from './TargetTranscodePlan'

// Containers may omit an explicitly undetermined language tag. Preserve
// language identity, not the container-specific spelling of "untagged".
const retainedLanguageIdentity = (language?: string | null): string => normalizeLanguage(language) ?? 'und'

/** A demonstrated retained-stream mismatch is a rejected output, not a
 * quality/size training outcome or an unexpected process failure. */
export class RetainedStreamVerificationError extends Error {}

type CompletedOutputQualityPlan =
  | { heldOut: true; windows: readonly { startSeconds: number; durationSeconds: number }[] }
  | { heldOut: false; coverage: 'all-aligned-frames'; frames: number }

export function describeRetainedStreamRejection(error: unknown, evidence: {
  stagedBytes?: number
  completedQuality?: { outputQuality: OutputQualityVerificationResult; outputQualityPlan: CompletedOutputQualityPlan }
  stage: string
  stageTimesMs: Record<string, number>
  signal: AbortSignal
}) {
  if (!(error instanceof RetainedStreamVerificationError) || evidence.signal.aborted ||
      !Number.isSafeInteger(evidence.stagedBytes) || evidence.stagedBytes! <= 0 || !evidence.completedQuality) return undefined
  return { status: 'no-verified-output' as const, reason: error.message, rejectedStage: evidence.stage,
    stagedBytes: evidence.stagedBytes!, ...evidence.completedQuality, stageTimesMs: { ...evidence.stageTimesMs } }
}

export function verifyPlannedVideo(outputAnalysis: FileAnalysisResult, options: TranscodeOptions): void {
    if (!outputAnalysis.success || !outputAnalysis.video) throw new Error(outputAnalysis.error || 'Verified output has no video stream')
    const conversion = options.targetConversion
    if (conversion) validateTargetTranscodeBitrate(conversion, outputAnalysis)
    if (conversion && (outputAnalysis.video.codec !== options.targetCodec || outputAnalysis.video.width !== conversion.width || outputAnalysis.video.height !== conversion.height || outputAnalysis.video.bitDepth !== conversion.bitDepth || outputAnalysis.video.hdrFormat !== conversion.hdrFormat)) throw new Error('Verified output does not match the approved video conversion')
    if (!conversion && options.optimizationMode === 'transcode' && options.targetCodec && normalizeVideoCodec(outputAnalysis.video.codec) !== normalizeVideoCodec(options.targetCodec)) throw new Error('Verified output codec does not match the approved video codec')
  }

export function verifyPlannedStreams(sourceAnalysis: FileAnalysisResult, outputAnalysis: FileAnalysisResult, options: TranscodeOptions, params: Pick<TranscodingParams, 'encoder' | 'expectedAudioCount' | 'expectedSubtitleCount' | 'audioTracks' | 'subtitleTracks'>): StreamSelectionPlan {
    if (!outputAnalysis.success || !outputAnalysis.video) throw new Error(outputAnalysis.error || 'Verified output has no video stream')
    const streamPlan = buildStreamSelectionPlan(sourceAnalysis, options)
    const expectedAudioCount = streamPlan.audioStreamIndexes.length
    const expectedSubtitleCount = streamPlan.subtitleStreamIndexes.length
    const declaredAudioCount = params.expectedAudioCount ?? params.audioTracks?.length
    const declaredSubtitleCount = params.expectedSubtitleCount ?? params.subtitleTracks?.length
    if (declaredAudioCount !== undefined && declaredAudioCount !== expectedAudioCount) {
      throw new Error(`Transcoded output verification failed: caller expected ${declaredAudioCount} audio streams, approved plan requires ${expectedAudioCount}`)
    }
    if (declaredSubtitleCount !== undefined && declaredSubtitleCount !== expectedSubtitleCount) {
      throw new Error(`Transcoded output verification failed: caller expected ${declaredSubtitleCount} subtitle streams, approved plan requires ${expectedSubtitleCount}`)
    }
    if (outputAnalysis.audioTracks.length !== expectedAudioCount) {
      throw new RetainedStreamVerificationError(`Transcoded output verification failed: expected ${expectedAudioCount} audio streams, found ${outputAnalysis.audioTracks.length}`)
    }
    if (outputAnalysis.subtitleTracks.length !== expectedSubtitleCount) {
      throw new RetainedStreamVerificationError(`Transcoded output verification failed: expected ${expectedSubtitleCount} subtitle streams, found ${outputAnalysis.subtitleTracks.length}`)
    }
    verifyPlannedVideo(outputAnalysis, options)
    if (params.encoder === 'copy' && !isSameVideoCodec(sourceAnalysis.video?.codec, outputAnalysis.video.codec)) throw new Error('Stream-copy output changed the video codec')
    if (params.encoder !== 'copy' && isSameVideoCodec(sourceAnalysis.video?.codec, outputAnalysis.video.codec) &&
      (!options.targetCodec || !isSameVideoCodec(options.targetCodec, outputAnalysis.video.codec) ||
        !allowsMeasuredVideoConversion(sourceAnalysis.video?.codec, options.targetCodec))) {
      throw new Error('Same-codec output does not match a supported approved recompression')
    }
    for (const [index, sourceIndex] of streamPlan.audioStreamIndexes.entries()) {
      const source = sourceAnalysis.audioTracks.find(track => track.index === sourceIndex)!
      const output = outputAnalysis.audioTracks[index]
      const conversion = options.targetConversion?.audio.find(track => track.sourceIndex === sourceIndex) ?? options.audioConversions?.find(track => track.sourceIndex === sourceIndex)
      if (output.codec !== (conversion?.codec ?? source.codec) || output.channels !== source.channels || retainedLanguageIdentity(output.language) !== retainedLanguageIdentity(source.language) || output.title !== source.title || output.hasObjectAudio !== source.hasObjectAudio) {
        throw new RetainedStreamVerificationError(`Retained audio stream ${sourceIndex} changed unexpectedly: ${JSON.stringify({ expected: { ...source, codec: conversion?.codec ?? source.codec }, actual: output })}`)
      }
    }
    for (const [index, sourceIndex] of streamPlan.subtitleStreamIndexes.entries()) {
      const source = sourceAnalysis.subtitleTracks.find(track => track.index === sourceIndex)!, output = outputAnalysis.subtitleTracks[index]
      const expectedDefault = streamPlan.defaultSubtitle === 'preserve' ? source.isDefault : sourceIndex === streamPlan.defaultSubtitle
      if (output.isDefault !== expectedDefault) throw new RetainedStreamVerificationError(`Retained subtitle stream ${sourceIndex} default disposition does not match the approved plan`)
      if (output.codec !== source.codec || retainedLanguageIdentity(output.language) !== retainedLanguageIdentity(source.language) || output.title !== source.title || output.isForced !== source.isForced) {
        throw new RetainedStreamVerificationError(`Retained subtitle stream ${sourceIndex} changed unexpectedly: ${JSON.stringify({ expected: source, actual: output })}`)
      }
    }
    return streamPlan
  }

function hasCompleteStreamTiming<T extends { durationMs?: number; timestampPrecisionMs?: number }>(
  stream: T | undefined,
): stream is T & { durationMs: number; timestampPrecisionMs: number } {
  return stream !== undefined && typeof stream.durationMs === 'number' &&
    Number.isFinite(stream.durationMs) && stream.durationMs > 0 &&
    typeof stream.timestampPrecisionMs === 'number' &&
    Number.isFinite(stream.timestampPrecisionMs) && stream.timestampPrecisionMs > 0
}

/** The complete-stream qualification gate shared by CLI and desktop. Extra
 * reviewed playback checks, exact copy receipts and publication stay with the caller. */
export async function verifyCompletedOutputStreams(request: {
  sourceAnalysis: FileAnalysisResult
  timingAnalysis: FileAnalysisResult
  outputAnalysis: FileAnalysisResult
  options: TranscodeOptions
  params: Pick<TranscodingParams, 'encoder' | 'expectedAudioCount' | 'expectedSubtitleCount' | 'audioTracks' | 'subtitleTracks' | 'sourceHdrFormat'>
  runner: MeasurementProcessRunner
  binary: string
  outputPath: string
  signal?: AbortSignal
}): Promise<{ sourceVideoDurationMs: number }> {
  const { sourceAnalysis, timingAnalysis, outputAnalysis, options, params } = request
  const streamPlan = verifyPlannedStreams(sourceAnalysis, outputAnalysis, options, params)
  if (!options.targetConversion && (params.sourceHdrFormat ?? sourceAnalysis.video?.hdrFormat)?.toLowerCase() === 'hdr10' &&
      outputAnalysis.video?.hdrFormat?.toLowerCase() !== 'hdr10') {
    throw new Error('Transcoded output verification failed: HDR10 metadata was not preserved')
  }
  const sourceVideo = timingAnalysis.video, outputVideo = outputAnalysis.video!
  if (!hasCompleteStreamTiming(sourceVideo) || !hasCompleteStreamTiming(outputVideo)) throw new Error('Complete video stream timestamps are required before activation')
  const precisionMs = Math.max(sourceVideo.timestampPrecisionMs, outputVideo.timestampPrecisionMs)
  if (Math.abs(sourceVideo.durationMs - outputVideo.durationMs) > precisionMs) throw new Error('Output video duration does not match the source within stream timestamp precision')
  for (const [index, sourceIndex] of streamPlan.audioStreamIndexes.entries()) {
    const source = timingAnalysis.audioTracks.find(track => track.index === sourceIndex), output = outputAnalysis.audioTracks[index]
    if (!hasCompleteStreamTiming(source) || !hasCompleteStreamTiming(output)) throw new Error(`Audio stream ${sourceIndex} has no complete duration evidence`)
    const converted = (options.targetConversion?.audio.find(track => track.sourceIndex === sourceIndex)?.bitrateKbps ?? options.audioConversions?.find(track => track.sourceIndex === sourceIndex)?.bitrateKbps) !== undefined
    if (converted && (!Number.isFinite(output.sampleRate) || output.sampleRate! <= 0)) throw new Error(`Converted audio stream ${sourceIndex} has no sample-rate evidence`)
    const toleranceMs = converted ? 2 * (output.codec === 'aac' ? 1024 : 1536) * 1000 / output.sampleRate! : Math.max(source.timestampPrecisionMs, output.timestampPrecisionMs)
    if (Math.abs(source.durationMs - output.durationMs) > toleranceMs) throw new RetainedStreamVerificationError(`Audio stream ${sourceIndex} duration changed beyond its timestamp or coded sample precision`)
  }
  await request.runner.run(request.binary, ['-v', 'error', '-xerror', '-err_detect', 'explode', '-i', request.outputPath,
    '-map', '0:v:0', '-map', '0:a?', '-f', 'null', '-'], request.signal)
  return { sourceVideoDurationMs: sourceVideo.durationMs }
}
