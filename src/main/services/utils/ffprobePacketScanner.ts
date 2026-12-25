import { access, realpath, stat } from 'node:fs/promises'
import { APP_CONFIG } from '@main/config'
import { constants } from 'node:fs'
import { PathUtils } from './PathUtils'
import path from 'node:path'
import { optimStreamMeasurementKey, resolveOptimStreamSourceIdentity } from '../transcoding/OptimStreamSourceIdentity.mjs'
import type { AnalyzedVideoStream, AnalyzedAudioStream, FileAnalysisResult } from '../MediaFileAnalyzer'
import { runOptimStreamMediaProcess } from '../transcoding/OptimStreamMediaProcess'
import { StreamByteAccumulator } from '../transcoding/StreamByteAccounting'

type PacketScanOptions = { videoStreamIndex?: number | 'first'; orderedVideoStreamIndex?: number; orderedRetainedStreamIndexes?: readonly number[]; ac3HeaderStreamIndex?: number; signal?: AbortSignal; inputArgs?: readonly string[] }

const packetArgs = (options: PacketScanOptions) => {
  if(options.ac3HeaderStreamIndex!==undefined){
    const index=options.ac3HeaderStreamIndex
    if(!Number.isSafeInteger(index)||index<0||options.orderedRetainedStreamIndexes?.length!==1||
        options.orderedRetainedStreamIndexes[0]!==index||options.videoStreamIndex!==undefined||options.orderedVideoStreamIndex!==undefined)
      throw new Error('AC3 header proof must scope exactly one retained stream')
    return ['-v','error',...options.inputArgs??[],'-select_streams',String(index),'-show_data','-show_data_hash','sha256',
      '-show_entries','packet=stream_index,size,data,data_hash','-of','compact=p=1:nk=0']
  }
  const hashes=options.orderedVideoStreamIndex!==undefined||Boolean(options.orderedRetainedStreamIndexes?.length)
  return ['-v', 'error', ...options.inputArgs ?? [],
    ...(options.videoStreamIndex === 'first' ? ['-select_streams', 'V:0'] : []),
    ...(hashes ? ['-show_data_hash','sha256'] : []),
    '-show_entries', 'packet=stream_index,size,pts,duration,duration_time'+
      (hashes ? ',dts,data_hash' : '')+
      (options.orderedRetainedStreamIndexes?.length?':packet_side_data':':packet_side_data='), '-of', 'compact=p=1:nk=0']
}

/** Packet evidence depends on the source, pinned probe and scanner, not on VMAF or an encoder. */
export function sourcePacketMetricsCacheKey(sourceKey: string, probe: { key: string; version: string }, options: PacketScanOptions = {}) {
  return optimStreamMeasurementKey(['source-packet-accounting-v3', sourceKey, probe.key, probe.version,
    packetArgs(options), options.videoStreamIndex ?? null, ...(options.orderedVideoStreamIndex === undefined ? [] : [options.orderedVideoStreamIndex]),
    ...(options.orderedRetainedStreamIndexes?.length?[['ordered-retained-payload-v1',options.orderedRetainedStreamIndexes]]:[]),
    ...(options.ac3HeaderStreamIndex===undefined?[]:[['intrinsic-ac3-service-v1',options.ac3HeaderStreamIndex]])])
}

async function resolvePacketProbe(executable: string, signal?: AbortSignal): Promise<string> {
  const requested = PathUtils.resolveExecutablePath(executable)
  if (!requested) throw new Error('Missing ffprobe packet executable')
  const direct = path.isAbsolute(requested)
  const names = process.platform === 'win32' && !path.extname(requested) ? [requested + '.exe'] : [requested]
  const roots = process.platform === 'win32' ? [process.cwd(), ...(process.env.PATH ?? '').split(path.delimiter)] :
    (process.env.PATH ?? '').split(path.delimiter)
  const candidates = direct ? names.map(name => path.resolve(name)) :
    roots.flatMap(root => names.map(name => path.resolve(root.replace(/^"(.*)"$/, '$1'), name)))
  for (const candidate of candidates) {
    signal?.throwIfAborted()
    try {
      await access(candidate, constants.X_OK)
      if ((await stat(candidate)).isFile()) return await realpath(candidate)
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
    }
  }
  throw new Error('Could not resolve the executable used for ffprobe packet accounting')
}

/** Pin precisely the executable that will scan the source. No full binary hash. */
export async function bindSourcePacketMetricsScan(executable: string, sourceKey: string, options: PacketScanOptions = {}) {
  const { signal } = options
  const pinned = await resolvePacketProbe(executable, signal)
  const identity = await resolveOptimStreamSourceIdentity(pinned, { signal })
  const { stdout } = await runOptimStreamMediaProcess(pinned, ['-version'], signal)
  const version = stdout.trim()
  if (!/^ffprobe version\b/m.test(version)) throw new Error('Could not verify the pinned ffprobe packet tool')
  const verifyTool = () => resolveOptimStreamSourceIdentity(pinned, { expectedSourceKey: identity.key, signal })
  await verifyTool()
  return { executable: pinned, key: sourcePacketMetricsCacheKey(sourceKey, { key: identity.key, version }, options), verifyTool }
}

/** Stream packet rows without buffering the movie's packet list. */
export async function scanFFprobePacketMetrics(executable: string, filePath: string,
  options: PacketScanOptions = {}): Promise<ReturnType<StreamByteAccumulator['finishWithBitrate']>> {
  const { videoStreamIndex, signal } = options
  signal?.throwIfAborted()
  const args = [...packetArgs(options), filePath]
  const accumulator = new StreamByteAccumulator(videoStreamIndex, options.orderedVideoStreamIndex, options.orderedRetainedStreamIndexes,options.ac3HeaderStreamIndex)
  const { stderr } = await runOptimStreamMediaProcess(executable, args, signal, undefined, {
    inactivityTimeoutMs: APP_CONFIG.transcoding.encodeProgressWatchdogMs,
    onStdout(chunk, heartbeat) {
      if (accumulator.write(chunk.toString()) > 0) heartbeat()
    },
  })
  if (stderr.trim()) throw new Error(stderr.trim())
  return accumulator.finishWithBitrate()
}


/** Shared packet presentation-span projection for complete media analysis. */
export function applyPacketMetricsToAnalysis(fileAnalysis: FileAnalysisResult,
  packetMetrics: Awaited<ReturnType<typeof scanFFprobePacketMetrics>>): FileAnalysisResult {
  // Packet presentation spans are measured in the stream's own time base.
  // Never substitute container duration for missing stream timestamps.
  const withDuration = <T extends AnalyzedVideoStream | AnalyzedAudioStream>(stream: T): T => {
    const ticks = packetMetrics.streamDurationTicks?.[stream.index]
    const precision = stream.timestampPrecisionMs
    return ticks !== undefined && precision !== undefined
      ? { ...stream, durationMs: ticks * precision }
      : stream
  }
  return {
    ...fileAnalysis,
    ...(fileAnalysis.video ? { video: withDuration(fileAnalysis.video) } : {}),
    audioTracks: fileAnalysis.audioTracks.map(withDuration),
    streamBytes: packetMetrics.streamBytes,
    deepAnalysis: packetMetrics.bitrate ? { ...packetMetrics.bitrate } : undefined,
  }
}
