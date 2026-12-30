import * as fs from 'node:fs/promises'
import { APP_CONFIG } from '@main/config'
import { PathUtils } from '../utils/PathUtils'
import { ensureOptimStreamWindowsAffinity, withOptimStreamCpuBudget } from './FfmpegCpuBudget'
import { createFfmpegProgressReader, FFMPEG_PROGRESS_ARGS, MediaProcessExitError, runOptimStreamMediaProcess } from './OptimStreamMediaProcess'

export class TranscodeError extends Error {
  constructor(message: string, public readonly exitCode?: number, public readonly stderr?: string) {
    super(message)
    this.name = 'TranscodeError'
  }
}

export interface FullFileEncodingProgress {
  percent: number
  fps?: number
  eta?: string
  speed?: string
  status: 'encoding'
}

export interface FullFileEncodingRequest {
  binary: string
  inputPath: string
  outputPath: string
  template: readonly string[]
  /** The caller exclusively owns the stage or reserves a new path. */
  outputMode: 'reserved' | 'new'
  inputArgs?: readonly string[]
  maxOutputBytes?: number
  onOutputSizeLimit?: (observedBytes: number, reason: TranscodeError) => void
  durationMs?: number
  signal?: AbortSignal
  onProgress?: (progress: FullFileEncodingProgress) => void
}

/** Executes the reviewed plan into a caller-owned staging path. Publication,
 * source protection and independent output qualification stay with the caller.
 * Implementations must honor cancellation and return only after process exit. */
export interface FullFileEncoder {
  encode(request: FullFileEncodingRequest): Promise<boolean>
}

export class FfmpegFullFileEncoder implements FullFileEncoder {
  async encode(request: FullFileEncodingRequest): Promise<boolean> {
    const { inputPath, outputPath, signal, onProgress, durationMs } = request
    signal?.throwIfAborted()
    await ensureOptimStreamWindowsAffinity()
    signal?.throwIfAborted()
    const binary = PathUtils.resolveExecutablePath(request.binary)
    if (!request.template.length) throw new TranscodeError('Execution requires the planned FFmpeg command')
    const args = request.template.flatMap(arg => arg === '-i' ? [...(request.inputArgs ?? []), arg] :
      [arg === '<input>' ? inputPath : arg === '<output>' ? outputPath :
        request.outputMode === 'new' && arg === '-y' ? '-n' : arg])
    if (request.outputMode === 'new' && !args.includes('-n')) args.unshift('-n')
    const outputLimit = request.maxOutputBytes
    const fileGuard = new AbortController()
    const lifetime = signal ? AbortSignal.any([signal, fileGuard.signal]) : fileGuard.signal
    let poll: ReturnType<typeof setTimeout> | undefined
    let encoding = true
    const checkOutput = async () => {
      try {
        // A new CLI output may not exist until the muxer opens it.
        const size = await fs.stat(outputPath).then(stat => stat.size, error => {
          if (request.outputMode === 'new' && error.code === 'ENOENT') return 0
          throw error
        })
        if (!encoding || lifetime.aborted) return
        if (outputLimit !== undefined && size > outputLimit) {
          const reason = new TranscodeError(`FFmpeg output exceeded the configured maximum of ${outputLimit} bytes`)
          request.onOutputSizeLimit?.(size, reason)
          fileGuard.abort(reason)
        } else poll = setTimeout(checkOutput, 1000)
      } catch (error) {
        if (encoding) fileGuard.abort(error)
      }
    }
    if (outputLimit !== undefined) poll = setTimeout(checkOutput, 1000)

    const durationSeconds = durationMs === undefined ? 0 : durationMs / 1000
    try {
      await runOptimStreamMediaProcess(binary, withOptimStreamCpuBudget([
        ...FFMPEG_PROGRESS_ARGS, ...args,
      ]), lifetime, undefined, {
        inactivityTimeoutMs: APP_CONFIG.transcoding.encodeProgressWatchdogMs,
        stderrTailBytes: 256 * 1024,
        onStdout: createFfmpegProgressReader(onProgress && (({ outputTimeUs, fps, speed }) => {
          const elapsedSeconds = Math.max(0, outputTimeUs / 1_000_000)
          const rate = Number.parseFloat(speed ?? '')
          const secondsLeft = rate > 0 && durationSeconds > elapsedSeconds ? (durationSeconds - elapsedSeconds) / rate : undefined
          const eta = secondsLeft === undefined ? undefined : `${Math.floor(secondsLeft / 60)}m ${Math.floor(secondsLeft % 60)}s`
          onProgress({ percent: durationSeconds ? Math.min(99.9, elapsedSeconds * 100 / durationSeconds) : 0,
            fps, speed, eta, status: 'encoding' })
        })),
      })
      return true
    } catch (error) {
      if (signal?.aborted && error === signal.reason) return false
      if (error instanceof MediaProcessExitError) throw new TranscodeError(
        `FFmpeg process failed with ${error.signal ?? `exit code ${error.code}`}`, error.code ?? undefined, error.stderr,
      )
      throw error
    } finally {
      encoding = false
      clearTimeout(poll)
    }
  }
}
