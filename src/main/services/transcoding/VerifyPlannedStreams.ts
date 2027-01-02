import { createHash } from 'node:crypto'
import { FFMPEG_PROGRESS_ARGS } from './OptimStreamMediaProcess'
import type { FileAnalysisResult } from '../MediaFileAnalyzer'
import type { MeasurementProcessRunner, OutputQualityVerificationResult } from '../MeasuredOptimizationService'
import type { TranscodeOptions } from './types'
import { normalizeLanguage } from '../../constants/languages'
import { normalizeVideoCodec } from '../MediaNormalizer'
import { allowsMeasuredVideoConversion, isSameVideoCodec } from './OptimizationCodecPolicy'
import { buildStreamSelectionPlan, type StreamSelectionPlan } from './StreamSelectionPlan'
export { buildStreamSelectionPlan } from './StreamSelectionPlan'
import { validateTargetTranscodeBitrate } from './TargetTranscodePlan'
import type { OrderedRetainedPacketIdentity } from './StreamByteAccounting'
import type { FFprobeOutput } from '../utils/ffprobeParser'

type TranscodingParams = {
  encoder?: string
  sourceHdrFormat?: string
  expectedAudioCount?: number
  expectedSubtitleCount?: number
  audioTracks?: FileAnalysisResult['audioTracks']
  subtitleTracks?: FileAnalysisResult['subtitleTracks']
}

// Containers may omit an explicitly undetermined language tag. Preserve
// language identity, not the container-specific spelling of "untagged".
const retainedLanguageIdentity = (language?: string | null): string => normalizeLanguage(language) ?? 'und'

/** A demonstrated retained-stream mismatch is a rejected output, not a
 * quality/size training outcome or an unexpected process failure. */
type RetainedMismatch = { field:string; source:unknown; output:unknown }
export class RetainedStreamVerificationError extends Error {
  constructor(message:string,readonly mismatchEvidence?:{sourceIndex:number;outputIndex:number;differences:RetainedMismatch[]}){super(message)}
}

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
    ...(error.mismatchEvidence?{retainedStreamMismatch:error.mismatchEvidence}:{}),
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
      if (output.codec !== (conversion?.codec ?? source.codec) || output.channels !== (conversion?.channels ?? source.channels) || retainedLanguageIdentity(output.language) !== retainedLanguageIdentity(source.language) || output.title !== source.title || output.hasObjectAudio !== source.hasObjectAudio ||
          source.isCommentary !== undefined && output.isCommentary !== source.isCommentary ||
          source.isAudioDescription !== undefined && output.isAudioDescription !== source.isAudioDescription ||
          source.isAccessibility !== undefined && output.isAccessibility !== source.isAccessibility) {
        throw new RetainedStreamVerificationError(`Retained audio stream ${sourceIndex} changed unexpectedly: ${JSON.stringify({ expected: { ...source, codec: conversion?.codec ?? source.codec }, actual: output })}`)
      }
    }
    for (const [index, sourceIndex] of streamPlan.subtitleStreamIndexes.entries()) {
      const source = sourceAnalysis.subtitleTracks.find(track => track.index === sourceIndex)!, output = outputAnalysis.subtitleTracks[index]
      const expectedDefault = streamPlan.defaultSubtitle === 'preserve' ? source.isDefault : sourceIndex === streamPlan.defaultSubtitle
      if (output.isDefault !== expectedDefault) throw new RetainedStreamVerificationError(`Retained subtitle stream ${sourceIndex} default disposition does not match the approved plan`)
      if (output.codec !== source.codec || retainedLanguageIdentity(output.language) !== retainedLanguageIdentity(source.language) || output.title !== source.title || output.isForced !== source.isForced ||
          source.isHearingImpaired !== undefined && output.isHearingImpaired !== source.isHearingImpaired) {
        throw new RetainedStreamVerificationError(`Retained subtitle stream ${sourceIndex} changed unexpectedly: ${JSON.stringify({ expected: source, actual: output })}`)
      }
    }
    return streamPlan
  }

type RetainedPacketMetrics = {
  streamBytes: Record<number,number>
  orderedRetainedPacketIdentities?: Record<number,OrderedRetainedPacketIdentity>
}
type RetainedStream = FFprobeOutput['streams'][number]
const canonicalSideData = (stream:RetainedStream, omitService=false) => (stream.side_data_list??[])
  .filter(row=>!omitService||row.side_data_type!=='Audio Service Type')
  .map(row=>JSON.stringify(Object.fromEntries(Object.entries(row).sort(([a],[b])=>a.localeCompare(b))))).sort()

/** Verify mapped retained packet contents, not FFmpeg's container-dependent
 * streamhash textual headers. Metadata, timing and decode remain independent
 * gates. Unknown packet side data is not silently treated as equivalent. */
export async function verifyRetainedPacketPayloads(plan: StreamSelectionPlan,
  source: {metadata:FFprobeOutput;metrics:RetainedPacketMetrics},
  output: {metadata:FFprobeOutput;metrics:RetainedPacketMetrics},
  readAc3Proof?: (index:number,identity:OrderedRetainedPacketIdentity)=>Promise<OrderedRetainedPacketIdentity|undefined>,
  audioConversions: readonly {sourceIndex:number;codec:string;bitrateKbps:number;channels:number}[]=[]): Promise<void> {
  const attached=(stream:RetainedStream)=>stream.codec_type==='video'&&stream.disposition?.attached_pic===1
  if(output.metadata.streams.filter(stream=>stream.codec_type==='video'&&!attached(stream)).length!==1)
    throw new RetainedStreamVerificationError('Output playable video stream count changed')
  const pairs = (['audio','subtitle','artwork'] as const).flatMap(type=>{
    const matches=(stream:RetainedStream)=>type==='artwork'?attached(stream):stream.codec_type===type
    const indexes=type==='audio'?plan.audioStreamIndexes:type==='subtitle'?plan.subtitleStreamIndexes:
      source.metadata.streams.filter(matches).map(stream=>stream.index)
    const targets=output.metadata.streams.filter(matches)
    if(indexes.length!==targets.length)throw new RetainedStreamVerificationError('Retained packet stream count changed')
    return indexes.map((index,position)=>({input:source.metadata.streams.find(stream=>stream.index===index&&matches(stream)),target:targets[position],type}))
  })
  for(const {input,target,type} of pairs){
    if(!input)throw new Error('Retained packet verification lacks mapped source stream')
    const a=source.metrics.orderedRetainedPacketIdentities?.[input.index], b=output.metrics.orderedRetainedPacketIdentities?.[target.index]
    const valid=(identity:OrderedRetainedPacketIdentity|undefined,bytes:number|undefined)=>identity?.version===1&&
      Number.isSafeInteger(identity.packetCount)&&identity.packetCount>=0&&Number.isSafeInteger(identity.bytes)&&identity.bytes>=0&&
      identity.bytes===(bytes??0)&&/^[a-f0-9]{64}$/.test(identity.contentSha256)&&/^[a-f0-9]{64}$/.test(identity.sideDataSha256)&&
      (type==='subtitle'||identity.packetCount>0&&identity.bytes>0)
    if(!a||!b||!valid(a,source.metrics.streamBytes[input.index])||!valid(b,output.metrics.streamBytes[target.index]))
      throw new Error(`Retained stream ${input.index} lacks complete ordered packet identity`)
    if(a.unsupportedSideData.length||b.unsupportedSideData.length)
      throw new Error(`Retained stream ${input.index} has unsupported packet side data: ${[...new Set([...a.unsupportedSideData,...b.unsupportedSideData])].join(', ')}`)
    if(type==='audio'&&audioConversions.some(conversion=>conversion.sourceIndex===input.index))continue
    const differences:RetainedMismatch[]=[]
    const compare=(field:string,source:unknown,output:unknown)=>{
      if(source!==output)differences.push({field,source:source??null,output:output??null})
    }
    const reject=(reason:string)=>{throw new RetainedStreamVerificationError(
      `Retained ${type} stream ${input.index} ${reason}`,{sourceIndex:input.index,outputIndex:target.index,differences})}
    compare('packetCount',a.packetCount,b.packetCount)
    compare('bytes',a.bytes,b.bytes)
    compare('contentSha256',a.contentSha256,b.contentSha256)
    if(differences.length)reject('ordered packet payload changed')
    for(const field of ['codec_name','sample_rate','channel_layout','extradata_hash'] as const)
      compare(field,input[field],target[field])
    compare('packetSideDataSha256',a.sideDataSha256,b.sideDataSha256)
    if(type==='artwork'){
      compare('width',input.width,target.width)
      compare('height',input.height,target.height)
      const canonical=(value:object|undefined)=>JSON.stringify(Object.entries(value??{}).sort(([a],[b])=>a.localeCompare(b)))
      compare('artworkTags',canonical(input.tags),canonical(target.tags))
      const disposition=(stream:RetainedStream)=>JSON.stringify(Object.entries(stream.disposition??{}).filter(([,value])=>value===1).map(([key])=>key).sort())
      compare('artworkDisposition',disposition(input),disposition(target))
    }
    const ac3=type==='audio'&&input.codec_name==='ac3'&&target.codec_name==='ac3'
    const safeSide=(stream:RetainedStream,omit=false)=>{
      const rows=canonicalSideData(stream,omit)
      return {types:(stream.side_data_list??[]).filter(row=>!omit||row.side_data_type!=='Audio Service Type')
        .map(row=>row.side_data_type).sort(),sha256:createHash('sha256').update(JSON.stringify(rows)).digest('hex')}
    }
    const sideA=safeSide(input,ac3),sideB=safeSide(target,ac3)
    if(sideA.sha256!==sideB.sha256)differences.push({field:'streamSideData',source:sideA,output:sideB})
    if(differences.length)reject('codec or side-data semantics changed')
    if(ac3){
      const service=(stream:RetainedStream)=>{
        const rows=stream.side_data_list?.filter(row=>row.side_data_type==='Audio Service Type')??[]
        if(!rows.length)return null
        const val=rows[0].service_type
        return rows.length===1&&Object.keys(rows[0]).every(k=>k==='side_data_type'||k==='service_type')&&
          typeof val==='number'&&Number.isInteger(val)&&val>=0&&val<=8?val:undefined
      }
      const sa=service(input),sb=service(target)
      const pa=a.audioServiceType,pb=b.audioServiceType
      const packetValue=(entry:typeof pa)=>{
        if(!entry)return null
        const val=entry.fields.service_type
        return entry.packetIndex===0&&entry.fields.side_data_type==='Audio Service Type'&&
          Object.keys(entry.fields).every(k=>k==='side_data_type'||k==='service_type')&&
          typeof val==='string'&&/^[0-8]$/.test(val)?Number(val):undefined
      }
      const va=packetValue(pa),vb=packetValue(pb)
      const values=[sa,sb,va,vb].filter(value=>value!==null)
      const invalid=values.some(value=>value===undefined)||new Set(values).size>1
      const needsProof=values.length>0&&(sa===null||sb===null)
      let proof:OrderedRetainedPacketIdentity|undefined
      if(!invalid&&needsProof)proof=await readAc3Proof?.(input.index,a)
      const proven=proof?.packetCount===a.packetCount&&proof.bytes===a.bytes&&proof.contentSha256===a.contentSha256&&
        proof.intrinsicAc3ServiceType===values[0]
      if(invalid||needsProof&&!proven){
        differences.push({field:'ac3AudioServiceType',source:{stream:sa??null,packet:va??null,
          intrinsic:proof?.intrinsicAc3ServiceType??null},output:{stream:sb??null,packet:vb??null}})
        reject('codec or side-data semantics changed')
      }
    }else if(a.audioServiceType||b.audioServiceType){
      differences.push({field:'packetAudioServiceType',source:a.audioServiceType?'present':null,output:b.audioServiceType?'present':null})
      reject('lacks matching audio service type evidence')
    }
  }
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
}): Promise<{ sourceVideoDurationMs: number; streamPlan: StreamSelectionPlan }> {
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
  await request.runner.run(request.binary, [...FFMPEG_PROGRESS_ARGS, '-v', 'error', '-xerror', '-err_detect', 'explode', '-i', request.outputPath,
    '-map', '0:V:0', '-map', '0:a?', '-f', 'null', '-'], request.signal, undefined, undefined, 'ffmpeg')
  return { sourceVideoDurationMs: sourceVideo.durationMs, streamPlan }
}
