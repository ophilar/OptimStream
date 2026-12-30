import { addAbortListener } from 'node:events'
import { spawnMediaProcess } from './FfmpegCpuBudget'
import { lstat, open, type FileHandle } from 'node:fs/promises'
import path from 'node:path'
import { sameOptimStreamSourceStat } from './OptimStreamSourceIdentity.mjs'

const MAX_DIAGNOSTIC_BYTES = 4 * 1024 * 1024
const PROCESS_TIME_LIMIT_MS = 30 * 60 * 1_000
// Provenance only: the caller owns the aggregate remaining allowance. A
// cancellation-only signal must not disable opaque-child supervision.
const callerDeadlineSignals = new WeakSet<AbortSignal>()

export function createMediaProcessDeadlineSignal(remainingMs: number, parent?: AbortSignal): AbortSignal {
  if (!Number.isSafeInteger(remainingMs) || remainingMs <= 0)
    throw new Error('Media process deadline requires a positive remaining allowance')
  const timeout = AbortSignal.timeout(remainingMs)
  const signal = parent ? AbortSignal.any([parent, timeout]) : timeout
  callerDeadlineSignals.add(signal)
  return signal
}
const TERMINATION_TIME_LIMIT_MS = 5_000
let terminationFailure: OptimStreamTerminationError | undefined

export class OptimStreamTerminationError extends Error {
  constructor(cause: unknown) {
    super('Media process termination could not be confirmed; do not continue this run', { cause })
    this.name = 'OptimStreamTerminationError'
  }
}

export class MediaProcessExitError extends Error {
  constructor(readonly code: number | null, readonly signal: NodeJS.Signals | null, readonly stdout: string, readonly stderr: string,
    readonly invocation?: { binary: string; args: readonly string[]; cwd?: string; wallMs: number }) {
    super('Media process exited with ' + (signal ?? code) + (stderr ? ': ' + stderr : ''))
    this.name = 'MediaProcessExitError'
  }
}

/** Diagnostics indicating infrastructure failure, never candidate-local rejection evidence. */
export function hasMediaInfrastructureFailure(diagnostics: string): boolean {
  return /no space left|disk quota|permission denied|input\/output error|failed to allocate|out of memory/i.test(diagnostics)
}

export function isMediaDecodeFailure(error: unknown): error is MediaProcessExitError {
  return error instanceof MediaProcessExitError && error.code !== null &&
    !hasMediaInfrastructureFailure(error.stderr) &&
    /invalid data found|error while decoding|error submitting a packet|corrupt(?:ed)? (?:frame|packet)|invalid nal unit|invalid frame/i.test(error.stderr)
}

export const FFMPEG_PROGRESS_ARGS = ['-nostdin', '-nostats', '-progress', 'pipe:1'] as const

/** Canonical FFmpeg stdout parser. Only increasing timeline/frame counters
 * refresh process liveness; repeated status, diagnostics and partial rows do not. */
export function createFfmpegProgressReader(onProgress?: (progress: {
  outputTimeUs: number; fps?: number; speed?: string
}) => void): (chunk: Buffer, heartbeat: () => void) => void {
  let pending = ''
  let outputTimeUs = -Infinity
  let frame = -1
  let fps: number | undefined
  let speed: string | undefined
  return (chunk, heartbeat) => {
    const lines = (pending + chunk.toString()).split(/\r?\n/)
    pending = lines.pop()!
    if (pending.length > 8192) throw new Error('Malformed FFmpeg progress stream')
    for (const line of lines) {
      const [key, value] = line.split('=', 2)
      if (key === 'out_time_us' && value?.trim() && Number.isFinite(Number(value)) && Number(value) > outputTimeUs) {
        outputTimeUs = Number(value)
        heartbeat()
      }
      if (key === 'frame' && value?.trim() && Number.isSafeInteger(Number(value)) && Number(value) > frame) {
        frame = Number(value)
        heartbeat()
      }
      if (key === 'fps' && Number.isFinite(Number(value))) fps = Number(value)
      if (key === 'speed' && value?.endsWith('x')) speed = value.trim()
      if (key === 'progress') onProgress?.({ outputTimeUs, fps, speed })
    }
  }
}

type MediaProcessMonitoring = {
  onStdout?: (chunk: Buffer, heartbeat: () => void) => void
  onStderr?: (chunk: Buffer) => void
  inactivityTimeoutMs?: number
  stderrTailBytes?: number
  /** External tools that spawn ordinary children need a dedicated Unix process group. */
  processGroup?: boolean
}

/** Scope stock decoder/encoder file input operands. The separate pinned
 * scorer receives only engine-produced, verified scoring artifacts. */
export function scopeLocalMediaInputs(args: readonly string[]): string[] {
  const result:string[]=[]
  for(let i=0;i<args.length;i++){
    const arg=args[i]
    if(arg==='-protocol_whitelist'){
      if(!['file','fd'].includes(args[++i]))throw new Error('Nonlocal media input protocol is not admitted')
      continue
    }
    if(arg==='-format_whitelist') { i++; continue }
    if(arg==='-i')result.push('-protocol_whitelist','fd')
    result.push(arg)
  }
  return result
}

/** Bind marked local media operands to seekable readonly descriptors. The
 * native fd protocol cannot open a playlist's named files or network URLs.
 * FFprobe uses a final positional operand; FFmpeg uses its scoped -i operand.
 * No filename/format inference, no shell and no fallback to pathname input. */
async function bindLocalMediaDescriptors(args: readonly string[], signal?: AbortSignal) {
  const markers=args.flatMap((arg,index)=>arg==='-protocol_whitelist'&&args[index+1]==='fd'?[index]:[])
  const handles: FileHandle[]=[]
  const close=async()=>{await Promise.all(handles.map(handle=>handle.close()))}
  if(!markers.length)return {args:[...args],handles,close}
  if(args.includes('-fd'))throw new Error('Caller-supplied media descriptors are not admitted')
  const operands=new Map<number,number>(), descriptorOptions=new Map<number,number>()
  try {
    for(const [index,marker] of markers.entries()){
      signal?.throwIfAborted()
      const end=markers[index+1]??args.length
      const input=args.indexOf('-i',marker+2)
      const operand=input>=0&&input<end?input+1:index===markers.length-1?args.length-1:-1
      const file=args[operand]
      if(operand<=marker+1||operand>=end||!file||!path.isAbsolute(file)||/^[/\\]{2}/.test(file)||operands.has(operand))
        throw new Error('Scoped media input requires one absolute local regular file operand')
      const expected=await lstat(file,{bigint:true})
      if(!expected.isFile())throw new Error('Scoped media input must be a regular file, not a link')
      const handle=await open(file,'r');handles.push(handle)
      if(!sameOptimStreamSourceStat(expected,await handle.stat({bigint:true})))throw new Error('Scoped media input changed during descriptor binding')
      operands.set(operand,handles.length+2);descriptorOptions.set(marker+1,handles.length+2)
    }
    const declaredInputs=args.flatMap((arg,i)=>arg==='-i'?[i+1]:[])
    if(declaredInputs.length&&declaredInputs.some(i=>!operands.has(i)))throw new Error('Mixed scoped and unscoped media inputs are not admitted')
    signal?.throwIfAborted()
    return {args:args.flatMap((arg,i)=>operands.has(i)?['fd:']:descriptorOptions.has(i)?[arg,'-fd',String(descriptorOptions.get(i))]:[arg]),handles,close}
  }catch(error){await close();throw error}
}

/** Run a media child without a shell. For opted-in Unix groups, require both leader close and group disappearance. */
export async function runOptimStreamMediaProcess(binary: string, args: readonly string[], signal?: AbortSignal, cwd?: string, monitoring: MediaProcessMonitoring = {}): Promise<{ stdout: string; stderr: string }> {
  if (terminationFailure) throw terminationFailure
  const { inactivityTimeoutMs, onStdout, onStderr, stderrTailBytes, processGroup } = monitoring
  if (processGroup && process.platform === 'win32') throw new Error('External process-group supervision requires Unix; Windows Job Object qualification is pending')
  if (inactivityTimeoutMs !== undefined && (!onStdout || !Number.isSafeInteger(inactivityTimeoutMs) || inactivityTimeoutMs <= 0)) {
    throw new Error('A media progress watchdog requires a positive interval and a progress reader')
  }
  if ((onStderr || stderrTailBytes !== undefined) && !(Number.isSafeInteger(stderrTailBytes) && stderrTailBytes! > 0 && stderrTailBytes! <= MAX_DIAGNOSTIC_BYTES)) {
    throw new Error('Streamed media diagnostics require a bounded error tail')
  }
  const deadline = inactivityTimeoutMs === undefined && !(signal && callerDeadlineSignals.has(signal)) ? AbortSignal.timeout(PROCESS_TIME_LIMIT_MS) : undefined
  const lifetime = signal && deadline ? AbortSignal.any([signal, deadline]) : signal ?? deadline
  lifetime?.throwIfAborted()
  const startedAt = performance.now()
  const bound=await bindLocalMediaDescriptors(args,lifetime)
  try { return await new Promise<{stdout:string;stderr:string}>((resolve, reject) => {
    const child = spawnMediaProcess(binary, bound.args, { stdio: ['ignore', 'pipe', 'pipe'], cwd, detached: processGroup === true },bound.handles.map(handle=>handle.fd))
    const stdout: Buffer[] = [], stderr: Buffer[] = []
    let bytes = 0
    let failure: { reason: unknown } | undefined
    let stopTimer: ReturnType<typeof setTimeout> | undefined
    let idleTimer: ReturnType<typeof setTimeout> | undefined
    let stderrTail: Buffer | undefined
    let tailLength = 0
    let tailEnd = 0
    let escalationTimer: ReturnType<typeof setTimeout> | undefined
    let groupPoll: ReturnType<typeof setInterval> | undefined
    let settled = false

    const cleanup = () => {
      clearTimeout(stopTimer)
      clearTimeout(idleTimer)
      clearTimeout(escalationTimer)
      clearInterval(groupPoll)
      abortListener?.[Symbol.dispose]()
    }
    const unconfirmed = (reason: unknown) => {
      if (settled) return
      settled = true
      cleanup()
      child.stdout.destroy()
      child.stderr.destroy()
      child.unref()
      terminationFailure = new OptimStreamTerminationError(reason)
      reject(terminationFailure)
    }
    // Negative PID addresses the isolated process group, not every process
    // on the host. ESRCH is the only affirmative absence receipt.
    const signalGroup = (signal: NodeJS.Signals | 0) => {
      if (!child.pid) return false
      try { process.kill(-child.pid, signal); return true }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ESRCH') return false
        unconfirmed(error)
        return true
      }
    }
    const stop = (reason: unknown) => {
      if (settled || stopTimer) return
      failure ??= { reason }
      clearTimeout(idleTimer)
      // The OS may not confirm process termination, e.g. a driver stall.
      // Never start another measurement or release scratch in that case.
      stopTimer = setTimeout(() => unconfirmed(reason), TERMINATION_TIME_LIMIT_MS)
      if (processGroup) {
        // Allow the launcher to reap descendants before hard escalation.
        escalationTimer = setTimeout(() => signalGroup('SIGKILL'), TERMINATION_TIME_LIMIT_MS / 2)
        signalGroup('SIGTERM')
      } else child.kill('SIGKILL')
    }
    const abortListener = lifetime && addAbortListener(lifetime, () => stop(lifetime.reason === deadline?.reason
      ? new DOMException('Media process exceeded its 30-minute hard limit', 'TimeoutError') : lifetime.reason))
    const heartbeat = () => {
      if (failure || inactivityTimeoutMs === undefined) return
      if (idleTimer) idleTimer.refresh()
      else idleTimer = setTimeout(() => stop(new Error('Media process stopped advancing')), inactivityTimeoutMs)
    }
    heartbeat()
    const collect = (stream: Buffer[]) => (chunk: Buffer) => {
      if (failure) return
      bytes += chunk.length
      if (bytes > MAX_DIAGNOSTIC_BYTES) stop(new Error('Media process diagnostics exceeded 4 MiB'))
      else stream.push(chunk)
    }
    child.stdout.on('data', onStdout ? (chunk: Buffer) => {
      if (failure) return
      try { onStdout(chunk, heartbeat) }
      catch (error) { stop(error) }
    } : collect(stdout))
    child.stderr.on('data', stderrTailBytes === undefined ? collect(stderr) : (chunk: Buffer) => {
      if (failure) return
      // Copy only newly received bytes into the bounded diagnostic ring.
      // Decode once in chronological order on exit, including split UTF-8.
      stderrTail ??= Buffer.allocUnsafe(stderrTailBytes)
      const retained = chunk.subarray(Math.max(0, chunk.length - stderrTailBytes))
      const first = Math.min(retained.length, stderrTailBytes - tailEnd)
      retained.copy(stderrTail, tailEnd, 0, first)
      retained.copy(stderrTail, 0, first)
      tailEnd = (tailEnd + retained.length) % stderrTailBytes
      tailLength = Math.min(stderrTailBytes, tailLength + retained.length)
      try { onStderr?.(chunk) }
      catch (error) { stop(error) }
    })
    child.once('error', error => {
      // On failed spawn there is no live process. After kill, keep waiting for close.
      failure ??= { reason: error }
    })
    child.once('close', (code, exitSignal) => {
      if (settled) return
      const finish = () => {
        if (settled) return
        settled = true
        cleanup()
        if (failure) { reject(failure.reason); return }
        const diagnostic = stderrTailBytes === undefined ? Buffer.concat(stderr) :
          !stderrTail ? Buffer.alloc(0) :
          tailLength < stderrTailBytes ? stderrTail.subarray(0, tailLength) :
          Buffer.concat([stderrTail.subarray(tailEnd), stderrTail.subarray(0, tailEnd)])
        const output = { stdout: Buffer.concat(stdout).toString(), stderr: diagnostic.toString() }
        if (code === 0) resolve(output)
        else reject(new MediaProcessExitError(code, exitSignal, output.stdout, output.stderr,
          { binary, args: [...args], cwd, wallMs: performance.now() - startedAt }))
      }
      if (!processGroup || !signalGroup(0)) { finish(); return }
      if (settled) return
      // A leader that exits while its group remains is not successful.
      stop(new Error('External media launcher exited with descendants still running'))
      if (!settled) groupPoll = setInterval(() => {
        if (!signalGroup(0)) finish()
      }, 25)
    })
  }) } finally { await bound.close() }
}
