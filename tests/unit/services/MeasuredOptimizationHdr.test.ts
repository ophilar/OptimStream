import { mkdir, mkdtemp, rm, rmdir, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { HDR_VMAF_MODEL_VERSION, MeasuredOptimizationService } from '@main/services/MeasuredOptimizationService'
import { runOptimStreamMediaProcess } from '@main/services/transcoding/OptimStreamMediaProcess'

function showinfo(transfer = 'smpte2084') {
  return [
    'showinfo config in time_base: 1/1000',
    'showinfo n: 0 pts: 0 pts_time:0 fmt:yuv420p10le s:320x180 duration_time:0.500',
    'showinfo n: 1 pts: 500 pts_time:0.500 fmt:yuv420p10le s:320x180 duration_time:0.500',
    'showinfo color_range:tv color_space:bt2020nc color_primaries:bt2020 color_trc:' + transfer,
  ].join('\n')
}

it.skipIf(process.env.TOTALITY_FFMPEG_SMOKE !== '1')('scores a generated tagged HDR pair natively with and without grain removal', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ttl-hdr-native-'))
  const reference = path.join(directory, 'reference.mkv')
  const distorted = path.join(directory, 'distorted.mkv')
  try {
    for (const output of [reference, distorted]) {
      await runOptimStreamMediaProcess('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i',
        'testsrc2=size=320x180:rate=2', '-t', '1', '-pix_fmt', 'yuv420p10le',
        '-color_range', 'tv', '-colorspace', 'bt2020nc', '-color_primaries', 'bt2020', '-color_trc', 'smpte2084',
        '-c:v', 'ffv1', output])
    }
    const service = new MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg' })
    for (const removeGrain of [false, true]) {
      const result = await service.measureHdrVmaf('ffmpeg', reference, distorted, directory, 0, undefined, removeGrain)
      expect(result).toMatchObject({ model: HDR_VMAF_MODEL_VERSION, frames: 2, acceptanceEvaluated: false,
        ...(removeGrain ? { grainPolicy: 'remove' } : {}) })
      expect(result.cambiMean).toBeGreaterThanOrEqual(0)
    }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}, 120_000)

it.runIf(process.platform === 'win32')('keeps HDR metric output below MAX_PATH without claiming a native score', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ttl-deep-metric-'))
  const directory = path.join(root, 'a'.repeat(110), 'b'.repeat(125))
  const deepLog = path.join(directory, HDR_VMAF_MODEL_VERSION + '.json')
  let privateDirectory: string | undefined
  let scorerArgs: string[] | undefined
  try {
    await mkdir(directory, { recursive: true })
    expect(deepLog.length).toBeGreaterThanOrEqual(260)
    const service = new MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg' }, {
      async run(_binary, args, _signal, cwd) {
        if (args.includes('-vf')) return showinfo()
        privateDirectory = cwd
        scorerArgs = args
        expect(cwd).not.toBe(directory)
        expect(path.join(cwd!, 'score.json').length).toBeLessThan(260)
        expect(args[args.indexOf('-filter_complex') + 1]).toContain("log_path='score.json'")
        throw new Error('Intentional scorer boundary stop; no score receipt produced')
      },
    })
    await expect(service.measureHdrVmaf('ffmpeg', path.resolve('reference.mkv'), path.resolve('sample.mkv'), directory, 0))
      .rejects.toThrow('Intentional scorer boundary stop; no score receipt produced')
    expect(scorerArgs?.[scorerArgs.indexOf('-filter_complex') + 1]).toContain(
      "libvmaf=model='version=" + HDR_VMAF_MODEL_VERSION)
    expect(privateDirectory).toBeDefined()
    await expect(stat(privateDirectory!)).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(stat(deepLog)).rejects.toMatchObject({ code: 'ENOENT' })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('unit guard refuses unsupported transfer before attempting an HDR score', async () => {
  const service = new MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg' }, {
    async run(_binary, args) {
      expect(args).toContain('-vf')
      return showinfo('arib-std-b67')
    },
  })
  await expect(service.measureHdrVmaf('ffmpeg', path.resolve('reference.mkv'), path.resolve('sample.mkv'), os.tmpdir(), 0))
    .rejects.toThrow('fully tagged HDR10')
})

it('unit guard reports scorer rejection of required frame tags without an SDR fallback', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ttl-hdrvmaf-'))
  try {
    const service = new MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg' }, {
      async run(_binary, args) {
        if (args.includes('-vf')) return showinfo()
        throw new Error('the model requires source colorimetry, but reference picture has unspecified')
      },
    })
    await expect(service.measureHdrVmaf('ffmpeg', path.resolve('reference.mkv'), path.resolve('sample.mkv'), directory, 0))
      .rejects.toThrow('no SDR fallback')
  } finally {
    await rmdir(directory)
  }
})

it('unit guard rejects HDR classification when later decoded frames change transfer', async () => {
  const output = [
    'showinfo config in time_base: 1/1000',
    'showinfo n: 0 pts: 0 pts_time:0 fmt:yuv420p10le s:320x180 duration_time:0.500',
    'showinfo color_range:tv color_space:bt2020nc color_primaries:bt2020 color_trc:smpte2084',
    'showinfo n: 1 pts: 500 pts_time:0.500 fmt:yuv420p10le s:320x180 duration_time:0.500',
    'showinfo color_range:tv color_space:bt2020nc color_primaries:bt2020 color_trc:arib-std-b67',
  ].join('\n')
  const service = new MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg' }, {
    async run(_binary, args) {
      if (!args.includes('-vf')) throw new Error('Metric was incorrectly started')
      return output
    },
  })
  await expect(service.measureHdrVmaf('ffmpeg', path.resolve('reference.mkv'), path.resolve('sample.mkv'), os.tmpdir(), 0))
    .rejects.toThrow('decoded colorimetry changes')
})
