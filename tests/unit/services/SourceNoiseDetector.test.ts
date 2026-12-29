import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { detectSourceNoise, parseSourceNoiseMetadata, parseLibaomNoiseUpdates } from '@main/services/SourceNoiseDetector'
import { MediaProcessExitError, runOptimStreamMediaProcess } from '@main/services/transcoding/OptimStreamMediaProcess'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

type FixtureSet = { directory: string; clips: Map<string, string>; native8BitReceipt: string }
let fixtures: FixtureSet

function processRunner(observe?: (args: string[]) => void) {
  return { async run(binary: string, args: string[], signal?: AbortSignal) {
    observe?.(args)
    const { stdout, stderr } = await runOptimStreamMediaProcess(binary, args, signal)
    return stdout + stderr
  } }
}

async function encode(file: string, source: string, pixelFormat: string, duration: number) {
  await runOptimStreamMediaProcess('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', source,
    '-t', String(duration), '-pix_fmt', pixelFormat, '-c:v', 'ffv1', file])
}

beforeAll(async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'optimstream-noise-native-'))
  const clips = new Map<string, string>()
  for (const depth of [8, 10] as const) {
    const pixelFormat = depth === 8 ? 'yuv420p' : 'yuv420p10le'
    for (const noisy of [false, true]) {
      const name = `${depth}-${noisy ? 'noisy' : 'clean'}`
      const file = path.join(directory, `${name}.mkv`)
      await encode(file, `testsrc2=size=128x128:rate=24${noisy ? ',noise=alls=12:allf=t+u' : ''}`, pixelFormat, 3)
      clips.set(name, file)
    }
  }
  const short = path.join(directory, 'short.mkv')
  await encode(short, 'testsrc2=size=128x128:rate=24', 'yuv420p', 1)
  clips.set('short', short)
  const primary = path.join(directory, 'primary.mkv')
  await encode(primary, 'testsrc2=size=128x128:rate=24', 'yuv420p', 10)
  clips.set('primary', primary)

  const multi = path.join(directory, 'multi.mkv')
  await runOptimStreamMediaProcess('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:size=128x128:rate=24',
    '-f', 'lavfi', '-i', 'testsrc2=size=128x128:rate=24', '-f', 'lavfi', '-i', 'testsrc=size=128x128:rate=24',
    '-map', '0:v:0', '-map', '1:v:0', '-map', '2:v:0', '-t', '3', '-c:v', 'ffv1',
    '-pix_fmt:v:0', 'yuv420p', '-pix_fmt:v:1', 'yuv420p', '-pix_fmt:v:2', 'yuv420p10le', multi])
  clips.set('multi', multi)

  let native8BitReceipt = ''
  await detectSourceNoise({ async run(binary, args, signal) {
    const { stdout, stderr } = await runOptimStreamMediaProcess(binary, args, signal)
    native8BitReceipt += stdout + stderr
    return stdout + stderr
  } }, 'ffmpeg', clips.get('8-clean')!, { width: 128, height: 128, durationMs: 3000, pixelFormat: 'yuv420p', index: 0 },
  undefined, undefined, { startsMs: [734], primaryVideo: true })
  fixtures = { directory, clips, native8BitReceipt }
}, 120_000)

afterAll(async () => {
  if (fixtures) await rm(fixtures.directory, { recursive: true, force: true })
})

describe('FFmpeg source noise parser and native adapter', () => {
  it('preserves every native 8-bit luma and chroma score from a captured FFmpeg receipt', () => {
    const frames = parseSourceNoiseMetadata(fixtures.native8BitReceipt, 8)
    expect(frames).toHaveLength(4)
    expect(frames?.[0].frame).toBe(0)
    expect(frames?.[0].y).toHaveLength(8)
    expect(frames?.[0].u).toHaveLength(8)
    expect(frames?.[0].v).toHaveLength(8)
  })

  it('rejects missing, duplicate, out-of-range, malformed and excess native records', () => {
    const valid = fixtures.native8BitReceipt
    const firstScore = /lavfi\.bitplanenoise\.0\.1=[^\r\n]+/
    const score = valid.match(firstScore)?.[0]
    expect(score).toBeDefined()
    expect(parseSourceNoiseMetadata('', 8)).toBeUndefined()
    expect(parseSourceNoiseMetadata(valid.replace(firstScore, ''), 8)).toBeUndefined()
    expect(parseSourceNoiseMetadata(valid + '\n' + score, 8)).toBeUndefined()
    expect(parseSourceNoiseMetadata(valid.replace(firstScore, 'lavfi.bitplanenoise.0.1=1.75'), 8)).toBeUndefined()
    expect(parseSourceNoiseMetadata(valid.replace(firstScore, 'lavfi.bitplanenoise.0.1=NaN'), 8)).toBeUndefined()
    expect(parseSourceNoiseMetadata(valid + '\nframe:4 pts:4 pts_time:0.166', 8)).toBeUndefined()
  })

  const video10 = { width: 128, height: 128, durationMs: 3000, pixelFormat: 'yuv420p10le', index: 2 }
  it('measures real frames from the requested native stream and retains observed windows on an injected process failure', async () => {
    const calls: string[][] = []
    const runner = processRunner(args => calls.push(args))
    const measured = await detectSourceNoise(runner, 'ffmpeg', fixtures.clips.get('multi')!, video10)
    expect(measured).toMatchObject({ estimator: 'ffmpeg-bitplanenoise', bitDepth: 10, status: 'complete' })
    expect(measured.windows.map(window => window.startMs)).toEqual([300, 1500, 2700])
    expect(measured.windows.map(window => window.frames.length)).toEqual([4, 4, 4])
    expect(calls).toHaveLength(3)
    expect(calls.every(args => args[args.indexOf('-map') + 1] === '0:2')).toBe(true)
    expect(calls.every(args => args[args.indexOf('-vf') + 1].includes('format=pix_fmts=yuv420p10le'))).toBe(true)
    expect(calls.every(args => args.includes('-noauto_conversion_filters') && args.slice(-3).join(' ') === '-f null -')).toBe(true)

    let invocation = 0
    let nativeInvocations = 0
    const failureRunner = processRunner(() => { nativeInvocations++ })
    const faultRunner = { async run(binary: string, args: string[], signal?: AbortSignal) {
      if (++invocation === 2) throw new MediaProcessExitError(1, null, '', "No such filter: 'bitplanenoise'")
      return failureRunner.run(binary, args, signal)
    } }
    const partial = await detectSourceNoise(faultRunner, 'ffmpeg', fixtures.clips.get('8-clean')!, {
      width: 128, height: 128, durationMs: 3000, pixelFormat: 'yuv420p', index: 0,
    })
    expect(invocation).toBe(2)
    expect(nativeInvocations).toBe(1)
    expect(partial.status).toBe('partial')
    expect(partial.reason).toBe('ffmpeg-bitplanenoise-unavailable')
    expect(partial.windows.map(window => window.startMs)).toEqual([300])
    expect(partial.windows[0].frames).toHaveLength(4)
    expect(partial.failure).toMatchObject({ startMs: 1500, exitCode: 1 })
  })

  it('uses the primary video stream for explicit windows and rejects invalid plans before process launch', async () => {
    const calls: string[][] = []
    const runner = processRunner(args => calls.push(args))
    const video = { width: 128, height: 128, durationMs: 10000, pixelFormat: 'yuv420p' }
    const result = await detectSourceNoise(runner, 'ffmpeg', fixtures.clips.get('primary')!, video,
      undefined, undefined, { startsMs: [734, 5125], primaryVideo: true })
    expect(result.status).toBe('complete')
    expect(result.windows.map(window => window.startMs)).toEqual([734, 5125])
    expect(result.windows.map(window => window.frames.length)).toEqual([4, 4])
    expect(calls.map(args => args[args.indexOf('-ss') + 1])).toEqual(['0.734', '5.125'])
    expect(calls.every(args => args[args.indexOf('-map') + 1] === '0:v:0')).toBe(true)
    const priorCalls = calls.length
    await expect(detectSourceNoise(runner, 'ffmpeg', fixtures.clips.get('8-clean')!, video,
      undefined, undefined, { startsMs: [10000], primaryVideo: true })).rejects.toThrow('Invalid source noise sampling plan')
    expect(calls).toHaveLength(priorCalls)
  })

  it('propagates cancellation and reports unsupported native formats without launching FFmpeg', async () => {
    const calls: string[][] = []
    const runner = processRunner(args => calls.push(args))
    const controller = new AbortController()
    controller.abort()
    await expect(detectSourceNoise(runner, 'ffmpeg', fixtures.clips.get('8-clean')!, {
      width: 128, height: 128, durationMs: 3000, pixelFormat: 'yuv420p', index: 0,
    }, controller.signal)).rejects.toThrow()
    expect(await detectSourceNoise(runner, 'ffmpeg', fixtures.clips.get('8-clean')!, {
      width: 128, height: 128, durationMs: 3000, pixelFormat: 'rgb24', index: 0,
    })).toMatchObject({ status: 'unavailable', reason: 'unsupported-native-pixel-format' })
    expect(calls).toHaveLength(0)
  })

  it('distinguishes a real short native window from complete sampling', async () => {
    const result = await detectSourceNoise(processRunner(), 'ffmpeg', fixtures.clips.get('short')!, {
      width: 128, height: 128, durationMs: 1000, pixelFormat: 'yuv420p', index: 0,
    })
    expect(result.status).toBe('partial')
    expect(result.reason).toBe('short-native-noise-window')
    expect(result.windows).toHaveLength(3)
    expect(result.windows.reduce((count, window) => count + window.frames.length, 0)).toBeLessThan(12)
  })

  it('detects stronger native noise in generated clean/noisy FFV1 clips at both depths', async () => {
    for (const depth of [8, 10] as const) {
      const pixelFormat = depth === 8 ? 'yuv420p' : 'yuv420p10le'
      const scores: number[] = []
      for (const noisy of [false, true]) {
        const result = await detectSourceNoise(processRunner(), 'ffmpeg',
          fixtures.clips.get(`${depth}-${noisy ? 'noisy' : 'clean'}`)!,
          { width: 128, height: 128, durationMs: 3000, pixelFormat, index: 0 })
        expect(result.status, JSON.stringify(result)).toBe('complete')
        expect(result.windows.flatMap(window => window.frames)).toHaveLength(12)
        scores.push(result.windows.flatMap(window => window.frames)
          .reduce((sum, frame) => sum + frame.y[depth - 8], 0) / 12)
      }
      expect(scores[1]).toBeGreaterThan(scores[0])
    }
  }, 120_000)
})

it('requires complete upstream update evidence, including flat-block counts, not just a table', () => {
  const output = (statuses: number[]) => statuses.map(status =>
    'Num flat blocks 12\nUpdating noise model...\nDone noise model update, status = ' + status).join('\n')
  expect(parseLibaomNoiseUpdates(output([0, 3, 0, 0]), 4)).toEqual({
    complete: true, updateStatuses: [0, 3, 0, 0], flatBlocks: [12, 12, 12, 12],
  })
  for (const statuses of [[0], [0, 2, 0, 0], [0, 4, 0, 0]]) expect(parseLibaomNoiseUpdates(output(statuses), 4).complete).toBe(false)
  expect(parseLibaomNoiseUpdates('', 4).complete).toBe(false)
})
