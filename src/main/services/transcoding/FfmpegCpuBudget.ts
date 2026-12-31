import { execFile, spawn, type SpawnOptionsWithStdioTuple, type ChildProcessByStdio } from 'node:child_process'
import type { Readable } from 'node:stream'
import { availableParallelism, constants, setPriority } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

export const OPTIMSTREAM_MAX_CPU_THREADS = 8

// The CLI imports this module natively before starting Vite. Its runtime
// adapters then load the same source through Vite's independent SSR module
// graph. Affinity belongs to the OS process, not either module instance.
const affinityKey = Symbol.for('optimstream.windows-affinity')
const affinityOwner = process as typeof process & { [affinityKey]?: { maximumThreads: number; promise: Promise<number> } }

export function windowsPowerShellPath(): string {
  const root = process.env.SystemRoot
  if (!root || !path.isAbsolute(root)) throw new Error('Missing Windows system directory for OptimStream')
  return path.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
}

export function spawnMediaProcess(binary: string, args: readonly string[],
  options: SpawnOptionsWithStdioTuple<'ignore', 'pipe', 'pipe'> = { stdio: ['ignore', 'pipe', 'pipe'] }, inheritedInputs: readonly number[] = []) {
  // The first three stdio slots remain fixed; only scoped readonly media
  // descriptors may follow them. Node duplicates these handles for the child.
  const child = spawn(binary, args, { ...options, stdio:['ignore','pipe','pipe',...inheritedInputs], windowsHide: true }) as ChildProcessByStdio<null,Readable,Readable>
  if (child.pid) {
    try { setPriority(child.pid, constants.priority.PRIORITY_BELOW_NORMAL) }
    catch (error) {
      child.kill('SIGKILL')
      process.nextTick(() => child.emit('error', error))
    }
  }
  return child
}

/** Limit this Windows optimizer host before spawning any of its media children. */
export function ensureOptimStreamWindowsAffinity(): Promise<number | undefined> {
  if (process.platform !== 'win32') return Promise.resolve(undefined)
  const existing = affinityOwner[affinityKey]
  if (existing) {
    if (existing.maximumThreads !== OPTIMSTREAM_MAX_CPU_THREADS)
      return Promise.reject(new Error('Conflicting OptimStream process affinity policy'))
    return existing.promise
  }
  const promise = (async () => {
    const shell = windowsPowerShellPath()
    const command = [
      "$ErrorActionPreference = 'Stop'",
      `$parent = [Diagnostics.Process]::GetProcessById(${process.pid})`,
      '$allowed = $parent.ProcessorAffinity.ToInt64()',
      '$mask = [long]0; $count = 0',
      `for ($i = 0; $i -lt 64 -and $count -lt ${OPTIMSTREAM_MAX_CPU_THREADS}; $i++) {
        $bit = [long]1 -shl $i
        if (($allowed -band $bit) -ne 0) { $mask = $mask -bor $bit; $count++ }
      }`,
      "if ($count -eq 0) { throw 'Windows did not expose an available logical CPU' }",
      '$parent.ProcessorAffinity = [IntPtr]$mask',
      "if ($parent.ProcessorAffinity.ToInt64() -ne $mask) { throw 'Windows refused the logical CPU limit' }",
      '[Console]::WriteLine($count)',
    ].join('; ')
    const { stdout } = await promisify(execFile)(shell, ['-NoProfile', '-NonInteractive', '-Command', command], {
      windowsHide: true, timeout: 10_000, maxBuffer: 64 * 1024,
    })
    const count = Number(stdout.trim())
    if (!Number.isInteger(count) || count <= 0 || count > OPTIMSTREAM_MAX_CPU_THREADS) {
      throw new Error('Windows did not report a valid OptimStream logical CPU limit')
    }
    return count
  })().catch(error => {
    if (affinityOwner[affinityKey]?.promise === promise) delete affinityOwner[affinityKey]
    throw new Error('Cannot verify the Windows CPU limit for OptimStream', { cause: error })
  })
  affinityOwner[affinityKey] = { maximumThreads: OPTIMSTREAM_MAX_CPU_THREADS, promise }
  return promise
}

/** Verify that the OS actually transfers the optimizer host's CPU mask to a child. */
export async function verifyOptimStreamWindowsAffinity(): Promise<number> {
  const count = await ensureOptimStreamWindowsAffinity()
  if (count === undefined) throw new Error('Affinity verification requires Windows')
  const shell = windowsPowerShellPath()
  const readMask = async (expression: string) => (await promisify(execFile)(shell,
    ['-NoProfile', '-NonInteractive', '-Command', expression],
    { encoding: 'utf8', windowsHide: true, timeout: 10_000 })).stdout.trim()
  const parent = await readMask(`[Diagnostics.Process]::GetProcessById(${process.pid}).ProcessorAffinity.ToInt64()`)
  const child = await readMask('[Diagnostics.Process]::GetCurrentProcess().ProcessorAffinity.ToInt64()')
  if (child !== parent) throw new Error('Child did not inherit the Windows CPU limit')
  return count
}

/** Bound codec/filter threading in addition to the Windows host limit. */
export function withOptimStreamCpuBudget(args: readonly string[], available = availableParallelism()): string[] {
  const budget = Math.max(1, Math.min(OPTIMSTREAM_MAX_CPU_THREADS, available))
  const result: string[] = ['-cpucount', String(budget)]
  const threadOptions = /^-(?:threads(?::[^ ]+)?|filter_threads|filter_complex_threads)$/
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '-cpucount') { i++; continue }
    if (threadOptions.test(arg)) {
      const requested = Number(args[++i])
      if (!Number.isInteger(requested) || requested < 0) throw new Error('Invalid FFmpeg thread count')
      result.push(arg, String(requested === 0 ? budget : Math.min(requested, budget)))
    } else {
      result.push(arg)
    }
  }
  if (args.includes('-i')) {
    for (const flag of ['-filter_threads', '-filter_complex_threads']) {
      if (!result.includes(flag)) result.splice(2, 0, flag, String(budget))
    }
  }
  return result
}

/** One x265 parameter argument. Do not overwrite colorimetry or other user evidence. */
export function withSingleThreadX265Pool(args: readonly string[]): string[] {
  const result = [...args]
  if (!result.includes('libx265')) return result
  const flag = result.lastIndexOf('-x265-params')
  if (flag < 0) {
    result.splice(-1, 0, '-x265-params', 'pools=1:frame-threads=1')
  } else {
    const current = result[flag + 1].split(':').filter(param => !/^(?:pools|frame-threads)=/.test(param))
    result[flag + 1] = [...current, 'pools=1', 'frame-threads=1'].join(':')
  }
  return result
}
