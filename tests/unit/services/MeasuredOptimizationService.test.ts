import { describe, expect, it, vi } from 'vitest'
import { copyFile, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { GRAIN_REMOVAL_FILTER } from '@main/services/transcoding/GrainPolicy'
import { resolve } from 'node:path'
import { MediaProcessExitError, OptimStreamTerminationError, createMediaProcessDeadlineSignal, createFfmpegProgressReader, runOptimStreamMediaProcess } from '@main/services/transcoding/OptimStreamMediaProcess'
import { createOptimizationDeviceScheduler, runOptimizationProbeBatch } from '@main/services/OptimizationEngine'
import { FfmpegMeasuredSampleEncoder } from '@main/services/transcoding/MeasuredSampleEncoder'
import { SoftwareCommandBuilder } from '@main/services/transcoding/SoftwareCommandBuilder'
import { FfmpegFrameMetricScorer, VmafxFrameMetricScorer } from '@main/services/transcoding/FrameMetricScorer'
import { SDR_VMAF_V1_MODEL } from '@main/services/OptimizationMetricBasis'
import { parseContentWindowFeatures, selectContentRepresentatives, stratifyContentPanel, summarizeStratifiedPanel, selectedPanelPrimaryUpperBound, isFinitePanelBounds, EqualGapTuningWindowPlanner, planMeasuredSampleWindows, planTuningWindows, planNextRefinedTuningWindows, planExpandedTuningWindows, resolveMeasuredSampleWindows } from '@main/services/transcoding/MeasuredSamplePlan'
import { ChildProcessMeasurementRunner, fullWindowScorer, createMeasurementReferenceCache, matchesMeasurementSourcePreparation, createShowinfoInspection, inspectGrainShowinfo, compareAv1DecodedGrain, FullOutputQualityRegressionError, MeasuredOptimizationService, assertLegacySdrQualityBasis, isSampledSavingsImpossible, buildMeasuredCandidateArgs, findReusableMeasuredSample, measuredSampleStem, poolSourceControlMetrics, runMeasuredSearchRounds, resolveOptimizationMetricBasis, verifyOptimStreamEncoderFrameProduction, verifyQsvQualityMode, verifySampleFrameAlignment, verifyReferenceBoundScoredOutput, type SampleTimingEvidence } from '@main/services/MeasuredOptimizationService'

const measuredVideo = { frames: 2, timestamps: [0, 0.5], timestampPrecisionSeconds: 0.001, durationSeconds: 1,
  width: 1920, height: 1080, pixelFormat: 'yuv420p', colorRange: 'tv', colorSpace: 'bt709',
  colorTransfer: 'bt709', colorPrimaries: 'bt709' }

it('binds a physical tuning window independently of local panel position and rejects changed prepared frames', async () => {
  const { physicalWindowPreparationIdentity, tuningWindowBinding } = await import('@main/services/MeasuredOptimizationService')
  const { sameTuningWindowBinding } = await import('@main/services/transcoding/SamplePanelResponse')
  const request={sourceSha256:'a'.repeat(64),measurement:'b'.repeat(64),durationMs:180000}
  const source={frames:2,frameChecksums:['DEADBEEF','1234ABCD'],timestamps:[0,.5],timestampPrecisionSeconds:.000001,durationSeconds:1}
  const window={startSeconds:20,durationSeconds:1}
  const selected=tuningWindowBinding(request,17,window,source,source)
  const physical=physicalWindowPreparationIdentity(request,window)
  expect(physicalWindowPreparationIdentity(request,{durationSeconds:1,startSeconds:20})).toBe(physical)
  expect(physicalWindowPreparationIdentity(request,{...window,durationSeconds:2})).not.toBe(physical)
  expect(physicalWindowPreparationIdentity(request,{...window,startSeconds:21})).not.toBe(physical)
  // The physical address never contains a local panel index or reveal order.
  expect(sameTuningWindowBinding(selected,tuningWindowBinding(request,17,{...window},structuredClone(source),structuredClone(source)))).toBe(true)
  expect(sameTuningWindowBinding(selected,tuningWindowBinding(request,18,window,source,source))).toBe(false)
  expect(sameTuningWindowBinding(selected,tuningWindowBinding(request,17,window,source,{...source,frameChecksums:['DEADBEEF','1234ABCE']}))).toBe(false)
  expect(() => tuningWindowBinding(request,17,window,source,{...source,frameChecksums:undefined})).toThrow(/frame identities/)
})
it.skipIf(process.env.TOTALITY_FFMPEG_SMOKE !== '1' || process.platform !== 'win32' ||
  !process.env.OPTIMSTREAM_VMAFX_FFMPEG || process.env.OPTIMSTREAM_VMAFX_BACKEND !== 'cuda')
  ('proves native FFV1 reference and reuses existing windows through configured CUDA VMAFx', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'optimstream-gpu-reference-'))
    try {
      const runner = new ChildProcessMeasurementRunner()
      const binary = 'ffmpeg'
      const source = resolve(directory,'source.mkv'), reference = resolve(directory,'reference.mkv')
      await runner.run(binary,['-v','error','-f','lavfi','-i',
        'testsrc2=size=256x192:rate=4:duration=1,format=yuv420p10le,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
        '-c:v','ffv1','-threads','1',source])
      const service = new MeasuredOptimizationService({getFFmpegPath:()=>binary},new ChildProcessMeasurementRunner(true),
        {frameMetricScorer:new VmafxFrameMetricScorer(runner,'cuda',process.env.OPTIMSTREAM_VMAFX_FFMPEG!)})
      const window={startSeconds:0,durationSeconds:1}
      const timing=await service['inspectWindow'](binary,source,window)
      expect(await service.prepareVerifiedReferenceClip(binary,source,reference,window,timing)).toMatchObject({ frames: timing.frames })
      const observed=await service['inspectWindow'](binary,reference,window)
      expect(observed).toMatchObject({frames:4,pixelFormat:'yuv420p10le',colorRange:'tv',colorSpace:'bt709'})
      expect(observed.frameChecksums).toEqual(timing.frameChecksums)
      const assessment=await service.assessOutputQuality({sourcePath:source,outputPath:reference,outputDirectory:directory,
        durationMs:1000,samplePositions:[.5],qualityProfile:'balanced'},1)
      expect(assessment).toMatchObject({frameCount:4,sampleCount:1,acceptanceEvaluated:false,publicationQualified:false,
        metricBasis:{model:'vmaf_v1.0.16_3d0h',domain:'sdr',qualityContract:'uncalibrated'},
        windows:[{startSeconds:0,durationSeconds:1,frames:4}]})
      expect(assessment.vmafMean).toBeCloseTo(100,5)
      expect(assessment.vmafP5).toBeCloseTo(100,5)
      expect(assessment.cambiMean).toBeCloseTo(0.41626425,7)
      expect(assessment).not.toHaveProperty('pooledStructuralVmaf')
      // The same service and verified physical reference cache serve an enlarged
      // panel; only the newly added window may inspect/prepare source evidence.
      const {resolveOptimStreamSourceIdentity}=await import('@main/services/transcoding/OptimStreamSourceIdentity.mjs')
      const sourceSha256=(await resolveOptimStreamSourceIdentity(source)).key
      const referenceClips=createMeasurementReferenceCache(directory)
      const progress:string[]=[]
      const first={samples:[]} as import('@main/services/MeasuredOptimizationService').MeasurementSourcePreparation
      const child={samples:[]} as import('@main/services/MeasuredOptimizationService').MeasurementSourcePreparation
      const request={inputPath:source,outputDirectory:directory,durationMs:1000,sourceSha256,referenceClips,
        candidates:[],prepareOnly:true as const,sampleDurationSeconds:.5,onProgress:(phase:string)=>{progress.push(phase)}}
      try {
        await service.measure({...request,sourcePreparation:first,samplePositions:[.25],
          sampleWindows:[{startSeconds:0,durationSeconds:.5}]})
        progress.length=0
        await service.measure({...request,sourcePreparation:child,samplePositions:[.25,.75],
          sampleWindows:[{startSeconds:0,durationSeconds:.5},{startSeconds:.5,durationSeconds:.5}]})
        expect(progress.filter(phase=>phase.startsWith('Inspecting source frames'))).toEqual(['Inspecting source frames 2 of 2'])
        expect(progress.filter(phase=>phase==='Verified reference clip native frame hashes')).toHaveLength(1)
        expect(child.samples).toHaveLength(2)
        expect(child.samples[0]).toEqual(first.samples[0])
        expect(child.samples[1].source.frameChecksums).not.toEqual(first.samples[0].source.frameChecksums)
        const wavelet = { ...request, referenceFilter: GRAIN_REMOVAL_FILTER, samplePositions: [.75],
          sampleWindows: [{ startSeconds: .5, durationSeconds: .5 }], sourcePreparation: first }
        await service.measure(wavelet)
        expect(first.samples[0].reference).toEqual(await service['inspectWindow'](binary, source, wavelet.sampleWindows[0], undefined, GRAIN_REMOVAL_FILTER))
        const { physicalWindowPreparationIdentity } = await import('@main/services/MeasuredOptimizationService')
        const physicalKey = physicalWindowPreparationIdentity({ sourceSha256, measurement: await service.getMeasurementFingerprint(),
          durationMs: request.durationMs, referenceFilter: GRAIN_REMOVAL_FILTER }, wavelet.sampleWindows[0])
        const cached = service['sourcePreparations'].get(physicalKey)
        expect(cached).toBeDefined()
        expect(cached!.samples[0]).toEqual(first.samples[0])
        expect(cached!.samples[0]).not.toBe(first.samples[0])
        progress.length = 0
        await service.measure(wavelet)
        expect(progress).not.toContain('Verified reference clip native frame hashes')
        expect(service['sourcePreparations'].get(physicalKey)).toBe(cached)
        expect(cached!.samples[0]).not.toBe(first.samples[0])
        first.samples[0].reference.frameChecksums!.reverse()
        await expect(service.measure(wavelet)).rejects.toThrow('Cached wavelet inspection differs')
      } finally { await referenceClips.dispose() }
    } finally { await rm(directory,{recursive:true,force:true}) }
  },60_000)
it.skipIf(process.env.TOTALITY_FFMPEG_SMOKE !== '1')('runs real sample encoding and admission through the injectable encoder boundary', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'optimstream-encoder-adapter-'))
  try {
    const source = resolve(directory, 'source.mkv'), output = resolve(directory, 'sample.mkv')
    const runner = new ChildProcessMeasurementRunner()
    await runner.run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=128x96:rate=12',
      '-t', '2', '-c:v', 'ffv1', '-threads', '1', source])
    const adapter = new FfmpegMeasuredSampleEncoder(runner)
    const environment = { getFFmpegPath: () => 'ffmpeg' }
    const standard = new MeasuredOptimizationService(environment, runner)
    const experimental = new MeasuredOptimizationService(environment, runner, { sampleEncoder: adapter })
    const candidate = { encoder: 'x265', preset: 'ultrafast', quality: 24 }
    const template = ['-v', 'error', '-i', '<input>', '-map', '0:v:0', '-c:v', 'libx265',
      '-preset', candidate.preset, '-crf', String(candidate.quality), '-threads', '1', '<output>']
    const window = { startSeconds: 0.25, durationSeconds: 1 }
    const signal = new AbortController().signal
    await experimental.verifyEncoderFrameProduction(candidate, template, source, window, signal)
    const encoded = await adapter.encode({ binary: 'ffmpeg', candidate, template, inputPath: source, outputPath: output, window, signal })
    expect(encoded.encodingDurationMs).toBeGreaterThan(0)
    expect((await stat(output)).size).toBeGreaterThan(0)
    await runner.run('ffmpeg', ['-v', 'error', '-xerror', '-i', output, '-map', '0:v:0', '-f', 'null', '-'])
    const fingerprint = await experimental.getMeasurementFingerprint(signal)
    expect(fingerprint).not.toBe(await standard.getMeasurementFingerprint(signal))
    expect(await experimental.getMeasurementFingerprint(signal)).toBe(fingerprint)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}, 60_000)

it.skipIf(process.env.TOTALITY_FFMPEG_SMOKE !== '1')('encodes video and converts audio in one shared planned FFmpeg command', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'optimstream-audio-conversion-'))
  try {
    const source=resolve(directory,'source.mkv'),output=resolve(directory,'output.mkv')
    const runner=new ChildProcessMeasurementRunner()
    await runner.run('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=96x64:rate=4:duration=1',
      '-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=1','-map','0:v:0','-map','1:a:0',
      '-c:v','ffv1','-c:a','pcm_s16le','-threads','1',source])
    const analysis={success:true,filePath:source,video:{index:0,codec:'h264',width:96,height:64,bitDepth:8},
      audioTracks:[{index:1,codec:'pcm_s16le',channels:2,isDefault:true,hasObjectAudio:false}],subtitleTracks:[]}
    const template=new SoftwareCommandBuilder().buildFFmpegArgs('<input>','<output>',{
      encoder:'x265',targetCodec:'hevc',crf:32,preset:'ultrafast',optimizationMode:'transcode',
      audioConversions:[{sourceIndex:1,codec:'aac',bitrateKbps:64,channels:1}],
    },analysis)
    await runner.run('ffmpeg',template.map(arg=>arg==='<input>'?source:arg==='<output>'?output:arg))
    const probe=await runner.run('ffprobe',['-v','error','-show_entries','stream=codec_type,codec_name,channels','-of','json',output])
    expect(JSON.parse(probe).streams).toEqual(expect.arrayContaining([
      expect.objectContaining({codec_type:'video',codec_name:'hevc'}),
      expect.objectContaining({codec_type:'audio',codec_name:'aac',channels:1}),
    ]))
    expect(template.filter(arg=>arg==='-c:v')).toHaveLength(1)
    expect(template).toContain('-ac:a:0')
  } finally { await rm(directory,{recursive:true,force:true}) }
},60_000)

it.skipIf(process.env.TOTALITY_FFMPEG_SMOKE !== '1')('keeps the metric contract and independent fingerprint when injecting a real frame scorer', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'optimstream-frame-scorer-'))
  try {
    const source = resolve(directory, 'source.mkv')
    const runner = new ChildProcessMeasurementRunner()
    await runner.run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i',
      'testsrc2=size=320x1080:rate=4,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
      '-t', '1', '-pix_fmt', 'yuv420p', '-c:v', 'ffv1', '-threads', '1', source])
    const environment = { getFFmpegPath: () => 'ffmpeg' }
    const standard = new MeasuredOptimizationService(environment, runner)
    const experimental = new MeasuredOptimizationService(environment, runner, { frameMetricScorer: new FfmpegFrameMetricScorer(runner) })
    const baseline = await standard.compareSdrVmafModels('ffmpeg', source, source, directory, 0)
    const replacement = await experimental.compareSdrVmafModels('ffmpeg', source, source, directory, 0)
    expect(replacement).toEqual(baseline)
    expect(replacement.frames).toBe(4)
    expect(replacement.acceptanceEvaluated).toBe(false)
    expect(await experimental.getMeasurementFingerprint()).not.toBe(await standard.getMeasurementFingerprint())
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}, 60_000)

it.skipIf(!process.env.OPTIMSTREAM_VMAFX_FFMPEG || !process.env.OPTIMSTREAM_VMAFX_GOLDEN)('scores the native VMAFx golden pair with strict CPU and CUDA receipts', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'optimstream-vmafx-golden-'))
  try {
    const input = process.env.OPTIMSTREAM_VMAFX_GOLDEN!
    const rawArgs = ['-f', 'rawvideo', '-pixel_format', 'yuv420p', '-video_size', '576x324', '-framerate', '24']
    const request = {
      binary: 'not-the-configured-scorer',
      distortedPath: resolve(input, 'src01_hrc01_576x324.yuv'), referencePath: resolve(input, 'src01_hrc00_576x324.yuv'),
      expectedFrames: 48, window: { startSeconds: 0, durationSeconds: 2 },
      distortedInputArgs: rawArgs, referenceInputArgs: rawArgs,
      metric: { model: SDR_VMAF_V1_MODEL, threads: 1 as const,cambiEncoding:{width:576,height:324,bitDepth:8 as const} },
    }
    const runner = new ChildProcessMeasurementRunner()
    const scorerPath = process.env.OPTIMSTREAM_VMAFX_FFMPEG!
    const cpuScorer = new VmafxFrameMetricScorer(runner, 'cpu', scorerPath)
    const cudaScorer = new VmafxFrameMetricScorer(runner, 'cuda', scorerPath)
    expect(await cpuScorer.fingerprint(request.binary)).not.toBe(await cudaScorer.fingerprint(request.binary))
    const cpu = await cpuScorer.score({ ...request, logPath: resolve(directory, 'cpu.json') })
    const cuda = await cudaScorer.score({ ...request, logPath: resolve(directory, 'cuda.json') })
    expect(cpu.vmafScores).toHaveLength(48)
    expect(cpu.cambiScores).toHaveLength(48)
    expect(cuda).toEqual(cpu)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)

it.skipIf(process.env.TOTALITY_FFMPEG_SMOKE !== '1')('matches independent primary and structural frame scores when decoding both inputs once', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'optimstream-shared-score-'))
  try {
    const runner = new ChildProcessMeasurementRunner()
    const source = resolve(directory, 'source.mkv'), distorted = resolve(directory, 'distorted.mkv')
    await runner.run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i',
      'testsrc2=size=320x1080:rate=4,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
      '-t', '1', '-pix_fmt', 'yuv420p', '-c:v', 'ffv1', '-threads', '1', source])
    await runner.run('ffmpeg', ['-v', 'error', '-i', source, '-c:v', 'libx264', '-crf', '32', '-threads', '1', distorted])
    const scorer = new FfmpegFrameMetricScorer(runner)
    const { SDR_VMAF_V1_MODEL } = await import('@main/services/OptimizationMetricBasis')
    const primary = { binary: 'ffmpeg', distortedPath: distorted, referencePath: source,
      logPath: resolve(directory, 'primary.json'), expectedFrames: 4, window: { startSeconds: 0, durationSeconds: 1 },
      distortedStartSeconds: 0, distortedInputArgs: [], referenceInputArgs: [],
      metric: { model: SDR_VMAF_V1_MODEL, preprocessing: 'format=yuv420p10le' as const, threads: 1 as const,cambiEncoding:{width:320,height:1080,bitDepth:8 as const} } }
    const structural = { ...primary, logPath: resolve(directory, 'structural.json'),
      distortedFilter: GRAIN_REMOVAL_FILTER, referenceFilter: GRAIN_REMOVAL_FILTER }
    const separate = [await scorer.score(primary), await scorer.score(structural)]
    const together = await scorer.scoreMany([
      { ...primary, logPath: resolve(directory, 'shared-primary.json') },
      { ...structural, logPath: resolve(directory, 'shared-structural.json') },
    ])
    expect(together).toEqual(separate)
    expect(together.every(scores => scores.vmafScores.length === 4 && scores.cambiScores.length === 4)).toBe(true)
    for (const [index, name] of ['shared-primary.json', 'shared-structural.json'].entries()) {
      const receipt = JSON.parse(await readFile(resolve(directory, name), 'utf8'))
      const cambiKeys = Object.keys(receipt.pooled_metrics).filter(key => key.startsWith('cambi'))
      expect(cambiKeys).toHaveLength(1)
      expect(together[index]).toEqual({ vmafScores: receipt.frames.map((row: { metrics: Record<string, number> }) => row.metrics.vmaf),
        cambiScores: receipt.frames.map((row: { metrics: Record<string, number> }) => row.metrics[cambiKeys[0]]) })
    }
    // Reuse the actual native score vector to test the ordinary service's frame-count gate.
    const service = new MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg' }, runner)
    const validator = service as unknown as {
      validateFrameScores: (scores: typeof together[number], expectedFrames: number) => typeof together[number]
    }
    expect(() => validator.validateFrameScores(together[0], 5)).toThrow('VMAF scored 4 of 5 source frames')
    await expect(scorer.scoreMany([primary, { ...structural, window: { startSeconds: .5, durationSeconds: 1 } }]))
      .rejects.toThrow('identical input scope')
  } finally { await rm(directory, { recursive: true, force: true }) }
}, 60_000)

it.skipIf(process.env.TOTALITY_FFMPEG_SMOKE !== '1')('reuses a native lossless reference with verified frame hashes and conventional range signaling', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'optimstream-reference-reuse-'))
  const cache = createMeasurementReferenceCache(directory)
  try {
    const source = resolve(directory, 'source.nut')
    const runner = new ChildProcessMeasurementRunner()
    await runner.run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=24',
      '-t', '2', '-c:v', 'ffv1', '-threads', '1', '-pix_fmt', 'yuv420p', source])
    const window = { startSeconds: .5, durationSeconds: 1 }
    const diagnostics = await runner.run('ffmpeg', ['-v', 'info', '-ss', '0.5', '-i', source,
      '-vf', 'trim=duration=1,setpts=PTS-STARTPTS,showinfo', '-fps_mode', 'passthrough', '-t', '1', '-f', 'null', '-'])
    const colorRange = diagnostics.match(/color_range:\s*(\S+)/)?.[1]
    const timeBase = diagnostics.match(/config in time_base:\s*(\d+)\/(\d+)/)!
    const expected = { frames: 24, timestamps: Array.from({ length: 24 }, (_, index) => index / 24),
      timestampPrecisionSeconds: Number(timeBase[1]) / Number(timeBase[2]),
      width: 320, height: 240, pixelFormat: 'yuv420p',
      colorRange: colorRange === 'unknown' ? undefined : colorRange }
    const commands: string[][] = []
    const service = new MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg' }, {
      run(binary, args, signal, cwd, diagnostic, progress) {
        commands.push(args)
        return runner.run(binary, args, signal, cwd, diagnostic, progress)
      },
    })
    const stages: string[] = []
    const first = await cache.get('window', file => service.prepareVerifiedReferenceClip('ffmpeg', source, file,
      window, expected, undefined, stage => { stages.push(stage) }))
    expect(first).toBeDefined()
    expect(commands).toHaveLength(3) // encode, combined clip verification, independent source hash
    expect(commands.filter(args => args.includes('framehash'))).toHaveLength(2)
    expect(commands.filter(args => args.includes('framehash') && args.some(arg => arg.endsWith(',showinfo')))).toHaveLength(1)
    expect(stages).toEqual(['Verified reference clip native frame hashes'])
    expect(await cache.get('window', () => { throw new Error('Verified clip must be reused') })).toEqual(first)
    expect(await service.prepareVerifiedReferenceClip('ffmpeg', source, resolve(directory, 'range-mismatch.mkv'),
      window, { ...expected, colorRange: 'pc' }, undefined, stage => { stages.push(stage) })).toBe(false)
    expect(stages.at(-1)).toContain('colorRange')
    // Both inputs are real lossless media; ordinary assessment must prove their native clips.
    const output = resolve(directory, 'completed-output.nut')
    await copyFile(source, output)
    const request = { sourcePath: source, outputPath: output, outputDirectory: directory,
      durationMs: 2000, samplePositions: [.25, .75], qualityProfile: 'balanced' as const }
    const combined = await service.assessOutputQuality(request, 1, true)
    expect(combined).toMatchObject({ windowCoverage: 'disjoint-samples', sampleCount: 2, frameCount: 48,
      acceptanceEvaluated: false, publicationQualified: false, pooledStructuralVmaf: { frames: 48 } })
    expect(combined.windows.map(({ startSeconds, durationSeconds, frames }) => ({ startSeconds, durationSeconds, frames })))
      .toEqual([{ startSeconds: 0, durationSeconds: 1, frames: 24 }, { startSeconds: 1, durationSeconds: 1, frames: 24 }])
    expect(combined.structuralWindows?.map(row => row.frames)).toEqual([24, 24])
    const structural = await service.assessStructuralOutputQuality({ ...request, samplePositions: [.1, .2] }, 1)
    expect(structural).toMatchObject({ windowCoverage: 'full-short-clip', sampleCount: 1, frameCount: 48,
      acceptanceEvaluated: false, publicationQualified: false, pooledStructuralVmaf: { frames: 48 } })
    expect(structural).not.toHaveProperty('vmafMean')
  } finally {
    await cache.dispose()
    await rm(directory, { recursive: true, force: true })
  }
}, 60_000)

it.skipIf(process.env.TOTALITY_FFMPEG_SMOKE !== '1')('proves a canonical wavelet reference without filtering the prepared artifact again', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'optimstream-wavelet-reference-'))
  try {
    const source = resolve(directory, 'source.mkv'), reference = resolve(directory, 'reference.mkv')
    const runner = new ChildProcessMeasurementRunner()
    await runner.run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i',
      'testsrc2=size=320x240:rate=24:duration=2,format=yuv420p10le,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
      '-c:v', 'ffv1', '-threads', '1', source])
    const service = new MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg' }, runner)
    const window = { startSeconds: .5, durationSeconds: 1 }
    const expected = await service['inspectWindow']('ffmpeg', source, window, undefined, GRAIN_REMOVAL_FILTER)
    expect(await service.prepareVerifiedReferenceClip('ffmpeg', source, reference, window, await service['inspectWindow']('ffmpeg', source, window), undefined, undefined, GRAIN_REMOVAL_FILTER)).toEqual(expected)
    const prepared = await service['inspectWindow']('ffmpeg', reference, { startSeconds: 0, durationSeconds: 1 })
    expect(prepared.frameChecksums).toEqual(expected.frameChecksums)
    verifyReferenceBoundScoredOutput(expected, prepared, resolveOptimizationMetricBasis(expected))
  } finally { await rm(directory, { recursive: true, force: true }) }
}, 60_000)

it.skipIf(process.env.TOTALITY_FFMPEG_SMOKE !== '1' || !process.env.OPTIMSTREAM_VMAFX_FFMPEG ||
  process.env.OPTIMSTREAM_VMAFX_BACKEND !== 'cuda').each(['yuv420p', 'yuv420p10le'])(
  'matches standalone wavelet bytes and CUDA frame scores for %s', async format => {
    const directory = await mkdtemp(resolve(tmpdir(), 'optimstream-wavelet-cuda-'))
    const cache = createMeasurementReferenceCache(directory)
    try {
      const runner = new ChildProcessMeasurementRunner()
      const source = resolve(directory, 'source.mkv'), baseline = resolve(directory, 'baseline.mkv')
      const candidate = resolve(directory, 'candidate.mkv')
      const window = { startSeconds: .5, durationSeconds: 1 }
      const local = { startSeconds: 0, durationSeconds: 1 }
      await runner.run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i',
        `testsrc2=size=320x240:rate=4:duration=2,format=${format},setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709`,
        '-c:v', 'ffv1', '-threads', '1', source])
      const commands: string[][] = []
      const service = new MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg' }, {
        run(binary, args, ...rest) {
          commands.push(args)
          return runner.run(binary, args, ...rest)
        },
      })
      const original = await service['inspectWindow']('ffmpeg', source, window)
      const expected = await service['inspectWindow']('ffmpeg', source, window, undefined, GRAIN_REMOVAL_FILTER)
      await runner.run('ffmpeg', buildMeasuredCandidateArgs([
        '-n', '-v', 'error', '-noauto_conversion_filters', '-i', '<input>', '-map', '0:V:0',
        '-fps_mode', 'passthrough', '-c:v', 'ffv1', '-threads', '1', '-pix_fmt', format,
        '-vf', GRAIN_REMOVAL_FILTER, '<output>',
      ], source, baseline, window))
      commands.length = 0
      const prepare = (file: string) => service.prepareVerifiedReferenceClip('ffmpeg', source, file, window,
        original, undefined, undefined, GRAIN_REMOVAL_FILTER)
      const clip = (await cache.get('window', prepare))!
      expect(clip.inspection).toEqual(expected)
      clip.inspection.timestamps[0] = -1
      expect(await cache.get('window', prepare)).toEqual({ file: clip.file, inspection: expected })
      expect(commands.map(args => [args.includes('framehash'), args.some(arg => arg.includes(GRAIN_REMOVAL_FILTER))]))
        .toEqual([[true, true], [false, true], [true, false]])
      const hashes = async (file: string) => (await runner.run('ffmpeg', ['-v', 'error', '-i', file,
        '-noauto_conversion_filters', '-map', '0:V:0', '-fps_mode', 'passthrough', '-c:v', 'rawvideo',
        '-threads', '1', '-pix_fmt', format, '-f', 'framehash', '-hash', 'sha256', '-'])).match(/^0,.*$/gm)
      const previous = await hashes(baseline)
      expect(previous).toHaveLength(4)
      expect(await hashes(clip.file)).toEqual(previous)
      expect(await service['inspectWindow']('ffmpeg', clip.file, local)).toEqual(await service['inspectWindow']('ffmpeg', baseline, local))
      await runner.run('ffmpeg', ['-v', 'error', '-i', baseline, '-c:v', 'libx264', '-threads', '1', '-crf', '26', candidate])
      const encoded = await service['inspectWindow']('ffmpeg', candidate, local)
      const scorer = new VmafxFrameMetricScorer(runner, 'cuda', process.env.OPTIMSTREAM_VMAFX_FFMPEG!)
      const score = (referencePath: string, reference: typeof expected, log: string) => scorer.score({
        binary: 'ffmpeg', distortedPath: candidate, referencePath, logPath: resolve(directory, log),
        expectedFrames: expected.frames, window: local, referenceInputArgs: [], distortedInputArgs: [],
        metric: fullWindowScorer(resolveOptimizationMetricBasis(reference), reference, encoded),
      })
      const before = await score(baseline, expected, 'before.json')
      expect(before.vmafScores).toHaveLength(4)
      expect(before.cambiScores).toHaveLength(4)
      expect(await score(clip.file, (await cache.get('window', prepare))!.inspection, 'after.json')).toEqual(before)
    } finally {
      await cache.dispose()
      await rm(directory, { recursive: true, force: true })
    }
  }, 60_000)

it.skipIf(process.env.TOTALITY_FFMPEG_SMOKE !== '1')('preserves decoded full-range samples in a native FFV1 reference', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'optimstream-full-range-'))
  try {
    const runner = new ChildProcessMeasurementRunner()
    const source = resolve(directory, 'full.mkv'), reference = resolve(directory, 'reference.mkv')
    await runner.run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=256x192:rate=24',
      '-t', '2', '-vf', 'scale=in_range=tv:out_range=pc', '-pix_fmt', 'yuvj420p', '-color_range', 'pc',
      '-c:v', 'libx264', '-threads', '1', source])
    const service = new MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg' }, runner)
    const window = { startSeconds: .5, durationSeconds: 1 }
    const sourceTiming = await service['inspectWindow']('ffmpeg', source, window)
    expect(sourceTiming).toMatchObject({ colorRange: 'pc', pixelFormat: 'yuv420p' })
    expect(await service.prepareVerifiedReferenceClip('ffmpeg', source, reference, window, sourceTiming)).toMatchObject({ frames: sourceTiming.frames })
    const result = await service['inspectWindow']('ffmpeg', reference, { startSeconds: 0, durationSeconds: 1 })
    verifyReferenceBoundScoredOutput(sourceTiming, result, resolveOptimizationMetricBasis(sourceTiming))
    expect(result.frameChecksums).toEqual(sourceTiming.frameChecksums)
    const residual = await service['measureNativeResidual']('ffmpeg', source, window, sourceTiming, [], [])
    expect(residual).toEqual({ frames: sourceTiming.frames, bitDepth: 8, normalizedRms: { y: 0, u: 0, v: 0 } })
    const scorer = new FfmpegFrameMetricScorer(runner)
    const metric = fullWindowScorer(resolveOptimizationMetricBasis(sourceTiming), sourceTiming,sourceTiming)
    const common = { binary: 'ffmpeg', distortedPath: source, distortedStartSeconds: window.startSeconds,
      distortedInputArgs: [], referenceInputArgs: [], expectedFrames: sourceTiming.frames, metric }
    const direct = await scorer.score({ ...common, referencePath: source, window, logPath: resolve(directory, 'direct.json') })
    const prepared = await scorer.score({ ...common, referencePath: reference,
      window: { ...window, startSeconds: 0 }, logPath: resolve(directory, 'prepared.json') })
    expect(prepared).toEqual(direct)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}, 60_000)

it.skipIf(process.env.TOTALITY_FFMPEG_SMOKE !== '1')('combines bounded inspection with strict decoding through a damaged trailing packet', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'optimstream-strict-inspection-'))
  try {
    const source = resolve(directory, 'sample.mp4'), damaged = resolve(directory, 'damaged.mp4')
    const runner = new ChildProcessMeasurementRunner()
    await runner.run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=128x96:rate=24',
      '-t', '2', '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '12', '-threads', '1', source])
    const service = new MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg' }, runner)
    const inspect = service as unknown as { inspectWindow: (binary: string, file: string,
      window: { startSeconds: number; durationSeconds: number }, signal?: AbortSignal, filter?: string,
      inputArgs?: string[], grain?: boolean, strict?: boolean) => Promise<SampleTimingEvidence> }
    const window = { startSeconds: 0, durationSeconds: 1 }
    const ordinary = await inspect.inspectWindow('ffmpeg', source, window)
    expect(ordinary.frames).toBe(24)
    expect(await inspect.inspectWindow('ffmpeg', source, window, undefined, undefined, [], false, true)).toEqual(ordinary)
    const { packets } = JSON.parse(await runner.run('ffprobe', ['-v', 'error', '-select_streams', 'v:0',
      '-show_packets', '-show_entries', 'packet=pos,size,pts_time', '-of', 'json', source])) as {
      packets: { pos: string; size: string; pts_time: string }[]
    }
    const packet = packets.at(-3)!
    expect(Number(packet.pts_time)).toBeGreaterThan(window.durationSeconds)
    const data = await readFile(source)
    const offset = Number(packet.pos)
    expect(data.readUInt32BE(offset)).toBeLessThan(Number(packet.size))
    data.writeUInt32BE(0x7fffffff, offset) // invalid AVCC NAL length after the inspected window
    await writeFile(damaged, data)
    expect(await inspect.inspectWindow('ffmpeg', damaged, window)).toEqual(ordinary)
    await expect(runner.run('ffmpeg', ['-v', 'error', '-xerror', '-threads', '1', '-i', damaged,
      '-map', '0:v:0', '-f', 'null', '-'])).rejects.toThrow(/Invalid data|invalid NAL/i)
    await expect(inspect.inspectWindow('ffmpeg', damaged, window, undefined, undefined, [], false, true))
      .rejects.toThrow(/Invalid data|invalid NAL/i)
  } finally { await rm(directory, { recursive: true, force: true }) }
}, 60_000)

it('reuses full scores only for the same artifact instances and scorer inputs', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'optimstream-score-reuse-'))
  const cache = createMeasurementReferenceCache(directory)
  const reference = resolve(directory, 'reference'), otherReference = resolve(directory, 'other-reference')
  const first = resolve(directory, 'first'), second = resolve(directory, 'second')
  try {
    await Promise.all([writeFile(reference, 'reference bytes'), writeFile(otherReference, 'reference bytes'),
      writeFile(first, 'sample bytes'), writeFile(second, 'sample bytes')])
    let calls = 0
    const measure = async () => { calls++; return { vmafScores: [95, 96], cambiScores: [1, 2] } }
    const original = await cache.score('window-a', reference, first, 'primary', measure)
    expect(original.reused).toBe(false)
    original.scores.vmafScores[0] = 0
    expect(await cache.score('window-a', reference, first, 'primary', measure)).toEqual({
      scores: { vmafScores: [95, 96], cambiScores: [1, 2] }, reused: true,
    })
    expect(calls).toBe(1)
    expect((await cache.score('window-a', reference, second, 'primary', measure)).reused).toBe(false)
    cache.releaseArtifactScores(first)
    expect((await cache.score('window-a', reference, first, 'primary', measure)).reused).toBe(false)
    expect((await cache.score('window-a', reference, second, 'primary', measure)).reused).toBe(true)
    expect((await cache.score('window-a', otherReference, first, 'primary', measure)).reused).toBe(false)
    expect((await cache.score('window-b', reference, first, 'primary', measure)).reused).toBe(false)
    expect((await cache.score('window-a', reference, first, 'structural', measure)).reused).toBe(false)
    await writeFile(first, 'different sample bytes')
    expect((await cache.score('window-a', reference, first, 'primary', measure)).reused).toBe(false)
    await writeFile(reference, 'different reference bytes')
    expect((await cache.score('window-a', reference, first, 'primary', measure)).reused).toBe(false)
    expect(calls).toBe(8)
    await cache.dispose()
    expect((await cache.score('window-a', reference, first, 'primary', measure)).reused).toBe(false)
  } finally {
    await cache.dispose()
    await rm(directory, { recursive: true, force: true })
  }
})

it('rejects encoded or reference artifacts changed during scoring', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'optimstream-score-guard-'))
  const cache = createMeasurementReferenceCache(directory)
  const reference = resolve(directory, 'reference'), artifact = resolve(directory, 'artifact')
  const scores = { vmafScores: [95], cambiScores: [1] }
  try {
    await Promise.all([writeFile(reference, 'reference'), writeFile(artifact, 'sample')])
    for (const file of [artifact, reference]) {
      await expect(cache.score('window', reference, artifact, 'primary', async () => {
        await writeFile(file, 'changed during measurement')
        return scores
      })).rejects.toThrow('Reference or encoded sample changed during scoring')
    }
    expect(await cache.score('window', reference, artifact, 'primary', async () => scores)).toEqual({ scores, reused: false })
  } finally {
    await cache.dispose()
    await rm(directory, { recursive: true, force: true })
  }
})


it('coalesces in-flight exact score requests and does not retain failed measurements', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'optimstream-score-concurrent-'))
  const cache = createMeasurementReferenceCache(directory)
  const reference = resolve(directory, 'reference'), artifact = resolve(directory, 'artifact'), other = resolve(directory, 'other')
  try {
    await Promise.all([writeFile(reference, 'reference'), writeFile(artifact, 'sample'), writeFile(other, 'other sample')])
    const scores = { vmafScores: [95, 96], cambiScores: [1, 2] }
    let calls = 0
    let release!: () => void, entered!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    const leader = new Promise<void>(resolve => { entered = resolve })
    const measure = async () => { calls++; entered(); await gate; return scores }
    const first = cache.score('window', reference, artifact, 'primary', measure)
    await leader
    const second = cache.score('window', reference, artifact, 'primary', measure)
    release()
    const [a, b] = await Promise.all([first, second])
    expect(calls).toBe(1)
    expect(a).toEqual({ scores, reused: false })
    expect(b).toEqual({ scores, reused: true })
    a.scores.vmafScores[0] = 0
    expect(b.scores).toEqual(scores)
    const fail = async () => { calls++; throw new Error('scoring failed') }
    await expect(cache.score('window', reference, other, 'primary', fail)).rejects.toThrow('scoring failed')
    expect(calls).toBe(2)
    expect(await cache.score('window', reference, other, 'primary', measure)).toEqual({ scores, reused: false })
    expect(calls).toBe(3)
  } finally {
    await cache.dispose()
    await rm(directory, { recursive: true, force: true })
  }
})


it('retries a failed shared reference preparation but memoizes a proven non-match', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'optimstream-reference-retry-'))
  const cache = createMeasurementReferenceCache(directory)
  try {
    let calls = 0
    const failed = async () => { calls++; throw new Error('reference preparation failed') }
    const results = await Promise.allSettled([cache.get('window', failed), cache.get('window', failed)])
    expect(results.map(result => result.status)).toEqual(['rejected', 'rejected'])
    expect(calls).toBe(1)

    const recovered = await cache.get('window', async file => {
      calls++
      await writeFile(file, 'reference')
      return { frames: 2, timestamps: [0, .5], timestampPrecisionSeconds: .001, durationSeconds: 1 }
    })
    expect(recovered).toBeDefined()
    expect(await cache.get('window', failed)).toEqual(recovered)
    expect(calls).toBe(2)

    expect(await cache.get('non-match', async () => { calls++; return false })).toBeUndefined()
    expect(await cache.get('non-match', failed)).toBeUndefined()
    expect(calls).toBe(3)
  } finally {
    await cache.dispose()
    await rm(directory, { recursive: true, force: true })
  }
})

it('shares both outputs of a combined scoring dispatch atomically', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'optimstream-score-pair-'))
  const cache = createMeasurementReferenceCache(directory)
  const reference = resolve(directory, 'reference'), artifact = resolve(directory, 'artifact'), other = resolve(directory, 'other')
  try {
    await Promise.all([writeFile(reference, 'reference'), writeFile(artifact, 'sample'), writeFile(other, 'other sample')])
    const pair = { primary: { vmafScores: [95], cambiScores: [1] },
      structural: { vmafScores: [97], cambiScores: [2] } }
    let calls = 0
    let release!: () => void, entered!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    const leader = new Promise<void>(resolve => { entered = resolve })
    const measure = async () => { calls++; entered(); await gate; return pair }
    const first = cache.score('window', reference, artifact, 'paired', measure)
    await leader
    const second = cache.score('window', reference, artifact, 'paired', measure)
    release()
    const [a, b] = await Promise.all([first, second])
    expect(calls).toBe(1)
    expect(a).toEqual({ scores: pair, reused: false })
    expect(b).toEqual({ scores: pair, reused: true })
    a.scores.structural.vmafScores[0] = 0
    expect((await cache.score('window', reference, artifact, 'paired', measure)).scores).toEqual(pair)
    const fail = async () => { calls++; throw new Error('structural validation failed') }
    await expect(cache.score('window', reference, other, 'paired', fail)).rejects.toThrow('structural validation failed')
    expect(calls).toBe(2)
    expect(await cache.score('window', reference, other, 'paired', measure)).toEqual({ scores: pair, reused: false })
    expect(calls).toBe(3)
  } finally {
    await cache.dispose()
    await rm(directory, { recursive: true, force: true })
  }
})

describe('replaceable tuning-window plans', () => {
  it('places equal-budget windows with equal gaps, including at the source boundaries', async () => {
    const request = { inputPath: 'source.mkv', durationMs: 10000, positions: [0.25, 0.75], windowSeconds: 2 }
    const planner = new EqualGapTuningWindowPlanner()
    const windows = await planTuningWindows(request, planner)
    expect(windows).toEqual([{ startSeconds: 2, durationSeconds: 2 }, { startSeconds: 6, durationSeconds: 2 }])
    const short = await planTuningWindows({ ...request, durationMs: 3000 }, planner)
    expect(short).toEqual([{ startSeconds: 0, durationSeconds: 1.5 }, { startSeconds: 1.5, durationSeconds: 1.5 }])
    const single = await planTuningWindows({ ...request, positions: [0.1] }, planner)
    expect(single).toEqual([{ startSeconds: 4, durationSeconds: 2 }])
  })

  const request = { inputPath: 'source.mkv', durationMs: 10000, positions: [0.25, 0.75], windowSeconds: 2 }

  it('preserves the standard sample windows and freezes the selected plan', async () => {
    const standard = await planTuningWindows(request)
    expect(standard).toEqual(planMeasuredSampleWindows(request.durationMs, request.positions, request.windowSeconds))
    expect(Object.isFrozen(standard)).toBe(true)
    expect(standard.every(Object.isFrozen)).toBe(true)
    const alternate = await planTuningWindows(request, { plan: () => [
      { startSeconds: 0, durationSeconds: 2 }, { startSeconds: 8, durationSeconds: 2 },
    ] })
    expect(alternate.map(window => window.startSeconds)).toEqual([0, 8])
    expect(resolveMeasuredSampleWindows(request.durationMs, request.positions, request.windowSeconds, alternate)).toEqual(alternate)
    const service = new MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg' }, undefined, {
      tuningWindowPlanner: { plan: () => alternate },
    })
    expect(await service.planTuningWindows(request)).toEqual(alternate)
  })

  it('extends the existing plan through the same service while protecting holdouts', async () => {
    const previous = [{ startSeconds: 2, durationSeconds: 1 }, { startSeconds: 7, durationSeconds: 1 }]
    const reserved = [{ startSeconds: 3, durationSeconds: 2 }]
    const refined = { ...request, refinement: { previous, reserved } }
    const planner = new EqualGapTuningWindowPlanner()
    const service = new MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg' }, undefined, {
      tuningWindowPlanner: planner,
    })
    const windows = await service.planTuningWindows(refined)
    expect(windows).toEqual([{ startSeconds: 1, durationSeconds: 2 }, { startSeconds: 6, durationSeconds: 2 }])
    expect(Object.isFrozen(windows)).toBe(true)
    await expect(service.planTuningWindows({ ...refined, windowSeconds: 4 })).rejects.toThrow('cannot preserve')
    await expect(service.planTuningWindows({ ...refined, windowSeconds: 1 })).rejects.toThrow('shorter tuning')
    await expect(service.planTuningWindows({ ...refined, refinement: { previous, reserved: [{ startSeconds: 2.5, durationSeconds: 1 }] } }))
      .rejects.toThrow('overlaps reserved')
    const adjacent = await planTuningWindows({ ...request, refinement: {
      previous: [{ startSeconds: 3, durationSeconds: 1 }, { startSeconds: 4, durationSeconds: 1 }], reserved: [],
    } })
    expect(adjacent).toEqual([{ startSeconds: 2, durationSeconds: 2 }, { startSeconds: 4, durationSeconds: 2 }])
  })

  it('rejects overlapping comparative tuning windows without changing native planning', async () => {
    await expect(planTuningWindows(request, { plan: () => [
      { startSeconds: 1, durationSeconds: 2 }, { startSeconds: 2, durationSeconds: 2 },
    ] })).rejects.toThrow('disjoint windows')
    const overlappingNative = { ...request, positions: [0.25, 0.25] }
    expect(await planTuningWindows(overlappingNative)).toEqual(planMeasuredSampleWindows(10000, overlappingNative.positions, 2))
    await expect(planTuningWindows(overlappingNative, new EqualGapTuningWindowPlanner())).rejects.toThrow('disjoint windows')
  })

  it('rejects a replacement that changes the fixed budget or leaves the source', async () => {
    for (const windows of [
      [{ startSeconds: 0, durationSeconds: 2 }],
      [{ startSeconds: 0, durationSeconds: 1 }, { startSeconds: 8, durationSeconds: 2 }],
      [{ startSeconds: 0, durationSeconds: 2 }, { startSeconds: 9, durationSeconds: 2 }],
    ]) {
      await expect(planTuningWindows(request, { plan: () => windows })).rejects.toThrow('match the declared sample count and duration')
    }
  })
})

describe('control preflight real input', () => {
  it('keeps hardware input and filter options on the bounded measured sample', async () => {
    const calls: string[][] = []
    const runner = { run: async (_binary: string, args: string[]) => { calls.push(args); return 'frame=3\r\nprogress=end\n' } }
    const input = resolve('fixture.mkv')
    const template = ['-hwaccel', 'd3d11va', '-i', '<input>', '-map', '0:v:0', '-vf', 'hwmap=derive_device=qsv', '-c:v', 'hevc_qsv', '<output>']
    const signal = new AbortController().signal
    await verifyOptimStreamEncoderFrameProduction(runner, 'ffmpeg', template, input, { startSeconds: 0.1, durationSeconds: 1 }, signal)
    expect(calls).toHaveLength(1)
    expect(calls[0]).toEqual(expect.arrayContaining(['-hwaccel', 'd3d11va', '-ss', '0.1', '-i', input,
      'trim=duration=1,setpts=PTS-STARTPTS,hwmap=derive_device=qsv', '-frames:v', '36', 'null']))
    expect(calls[0]).not.toContain('lavfi')
    await expect(verifyOptimStreamEncoderFrameProduction({ run: async () => 'frame=0\nprogress=end' }, 'ffmpeg',
      template, input, { startSeconds: 0.1, durationSeconds: 1 }, signal)).rejects.toThrow('did not produce a frame')
  })
})

describe('explicit encoder capability evidence', () => {
  it('distinguishes an NVENC weighted-prediction refusal from generic process failure', async () => {
    const { MediaProcessExitError } = await import('@main/services/transcoding/OptimStreamMediaProcess')
    const { CandidateMeasurementError, UnsupportedEncoderControlError } = await import('@main/services/transcoding/CandidateMeasurementError')
    const template = ['-i', '<input>', '-c:v', 'av1_nvenc', '-weighted_pred', '1', '<output>']
    const signal = new AbortController().signal
    const run = (message: string) => verifyOptimStreamEncoderFrameProduction({
      run: async () => { throw new MediaProcessExitError(1, null, '', message) },
    }, 'ffmpeg', template, resolve('fixture.mkv'), { startSeconds: 0, durationSeconds: 1 }, signal)
    await expect(run('[av1_nvenc @ 000001] Weighted Prediction not supported\n')).rejects.toBeInstanceOf(UnsupportedEncoderControlError)
    const generic = await run('[av1_nvenc @ 000001] Error initializing encoder').catch(error => error)
    expect(generic).toBeInstanceOf(CandidateMeasurementError)
    expect(generic).not.toBeInstanceOf(UnsupportedEncoderControlError)
  })
})

it('isolates the recorded QSV session initialization exits without swallowing infrastructure failures', async () => {
  const { MediaProcessExitError } = await import('@main/services/transcoding/OptimStreamMediaProcess')
  const { CandidateMeasurementError } = await import('@main/services/transcoding/CandidateMeasurementError')
  const request = { binary: 'ffmpeg', candidate: { encoder: 'qsv_h265', preset: 'medium', quality: 24 },
    template: ['-init_hw_device', 'd3d11va=intel:0', '-init_hw_device', 'qsv=selected@intel',
      '-i', '<input>', '-c:v', 'hevc_qsv', '<output>'],
    inputPath: resolve('fixture.mkv'), outputPath: resolve('sample.mkv'),
    window: { startSeconds: 0, durationSeconds: 1 } }
  const diagnostics = '[QSV @ 000001] Error creating a MFX session: -9.'
  for (const suffix of [
    "\nFailed to set value 'qsv=selected:hw,child_device=0,child_device_type=d3d11va' for option 'init_hw_device': Unknown error occurred",
    '\n[Parsed_hwmap_2 @ 000002] Failed to created derived device context: -1313558101.\nError reinitializing filters!',
  ]) {
    const exit = new MediaProcessExitError(1, null, '', diagnostics + suffix)
    const adapter = new FfmpegMeasuredSampleEncoder({ run: async () => { throw exit } })
    await expect(adapter.encode(request)).rejects.toBeInstanceOf(CandidateMeasurementError)
  }
  const infrastructure = new MediaProcessExitError(1, null, '', diagnostics + '\nNo space left on device')
  await expect(new FfmpegMeasuredSampleEncoder({ run: async () => { throw infrastructure } }).encode(request)).rejects.toBe(infrastructure)
  const terminated = new MediaProcessExitError(null, 'SIGKILL', '', diagnostics)
  await expect(new FfmpegMeasuredSampleEncoder({ run: async () => { throw terminated } }).encode(request)).rejects.toBe(terminated)
})

describe('findReusableMeasuredSample', () => {
  const candidate = { encoder: 'hevc_qsv', preset: 'medium', quality: 24 }
  const sample = {
    encoder: candidate.encoder,
    preset: candidate.preset,
    quality: candidate.quality,
    sampleIndex: 0,
    outputBytes: 100,
    sampledDurationSeconds: 2,
    encodingDurationMs: 10,
    vmafScores: [95],
    cambiScores: [0.1],
    sourceSelfVmaf: 100,
    sourceCambiMean: 0.1,
    samplePath: 'candidate.mkv',
  }

  it('reuses successful evidence while rejecting screening-only evidence for remeasurement', () => {
    const screeningOnly = { ...sample, screeningOnly: true }
    expect(findReusableMeasuredSample([screeningOnly], candidate, 0)).toBeUndefined()
    expect(findReusableMeasuredSample([screeningOnly, sample], candidate, 0)).toBe(sample)
  })

  it('does not reuse ordinary CQ sample evidence for the same numeric constant QP', () => {
    const cq = { ...candidate, encoder: 'nvenc_h265', preset: 'p6', gpuId: 'gpu', quality: 14 }
    const qp = { ...cq, measuredRateControlMode: 'nvenc-hevc-constqp' as const }
    const cqSample = { ...sample, ...cq }
    const qpSample = { ...sample, ...qp }
    expect(findReusableMeasuredSample([cqSample], qp, 0)).toBeUndefined()
    expect(findReusableMeasuredSample([qpSample, cqSample], cq, 0)).toBe(cqSample)
    expect(findReusableMeasuredSample([cqSample, qpSample], qp, 0)).toBe(qpSample)
    expect(measuredSampleStem(cq, 0)).not.toEqual(measuredSampleStem(qp, 0))
  })

  it('does not reuse a pure or different constrained target-rate sample', () => {
    const pure = { ...candidate, encoder: 'libaom_av1', gpuId: undefined, preset: '8', quality: 18 }
    const constrained = { ...pure, measuredRateControlMode: 'libaom-constrained-quality' as const, measuredTargetRateKbps: 1000 }
    const other = { ...constrained, measuredTargetRateKbps: 2000 }
    const pureSample = { ...sample, ...pure }, constrainedSample = { ...sample, ...constrained }
    expect(findReusableMeasuredSample([pureSample], constrained, 0)).toBeUndefined()
    expect(findReusableMeasuredSample([constrainedSample], other, 0)).toBeUndefined()
    expect(findReusableMeasuredSample([pureSample, constrainedSample], constrained, 0)).toBe(constrainedSample)
    expect(new Set([pure, constrained, other].map(point => measuredSampleStem(point, 0))).size).toBe(3)
  })
  it('does not reuse 8-bit evidence for an explicitly measured 10-bit candidate', () => {
    const original = { ...sample, measuredBitDepth: 8 as const }
    const ten = { ...candidate, measuredBitDepth: 10 as const }
    expect(findReusableMeasuredSample([original], ten, 0)).toBeUndefined()
    expect(measuredSampleStem(original, 0)).not.toBe(measuredSampleStem(ten, 0))
  })

  it('requires exact per-window counts and never reuses a screening prefix', () => {
    const complete = { ...sample, vmafScores: [98, 96], cambiScores: [.1, .2] }
    expect(findReusableMeasuredSample([complete], candidate, 0, 2)).toBe(complete)
    expect(findReusableMeasuredSample([{ ...complete, vmafScores: [98] }], candidate, 0, 2)).toBeUndefined()
    expect(findReusableMeasuredSample([{ ...complete, cambiScores: [.1, .2, .3] }], candidate, 0, 2)).toBeUndefined()
    expect(findReusableMeasuredSample([{ ...complete, screeningOnly: true }], candidate, 0, 2)).toBeUndefined()
  })

  it('does not reuse evidence from a different candidate or sample position', () => {
    expect(findReusableMeasuredSample([sample], candidate, 1)).toBeUndefined()
    expect(findReusableMeasuredSample([sample], { ...candidate, quality: 26 }, 0)).toBeUndefined()
  })
})

describe('buildMeasuredCandidateArgs', () => {
  it('seeks into the original source and trims before hardware filters', () => {
    const source = resolve('original.mkv')
    const args = buildMeasuredCandidateArgs(
      ['-y', '-i', '<input>', '-vf', 'vpp_qsv=format=nv12', '-c:v', 'hevc_qsv', '<output>'],
      source, 'candidate.mkv', { startSeconds: 12.25, durationSeconds: 3.5 },
    )
    expect(args).toEqual([
      '-y', '-ss', '12.25', '-i', source,
      '-vf', 'trim=duration=3.5,setpts=PTS-STARTPTS,vpp_qsv=format=nv12',
      '-c:v', 'hevc_qsv', '-an', '-sn', '-dn', '-enc_time_base:v:0', 'demux', 'candidate.mkv',
    ])
  })

  it('inserts the video filter when the encoder has no filter', () => {
    const args = buildMeasuredCandidateArgs(
      ['-i', '<input>', '-c:v', 'libx265', '<output>'],
      '/tmp/original.mkv', 'candidate.mkv', { startSeconds: 0, durationSeconds: 2 },
    )
    expect(args).toContain('trim=duration=2,setpts=PTS-STARTPTS')
    expect(args).not.toContain('ffv1')
    expect(args).not.toContain('-t')
  })
})

describe('verifyQsvQualityMode', () => {
  it.each(['ICQ', 'LA_ICQ'])('accepts %s when FFmpeg reports the configured quality', rateControl => {
    expect(() => verifyQsvQualityMode(`RateControlMethod: ${rateControl}\nICQQuality: 22`, 22)).not.toThrow()
  })

  it('rejects a different rate-control mode', () => {
    expect(() => verifyQsvQualityMode('RateControlMethod: CQP\nICQQuality: 22', 22)).toThrow('instead of the configured quality mode')
  })

  it('rejects a quality value different from the requested candidate', () => {
    expect(() => verifyQsvQualityMode('RateControlMethod: ICQ\nICQQuality: 24', 22)).toThrow('instead of 22')
  })
})

describe('verifySampleFrameAlignment', () => {
  const source: SampleTimingEvidence = {
    frames: 3,
    timestamps: [0, 1 / 24, 2 / 24],
    timestampPrecisionSeconds: 1 / 24000,
    width: 1920,
    height: 1080,
    pixelFormat: 'yuv420p10le',
    colorRange: 'tv',
    colorSpace: 'bt2020nc',
    colorTransfer: 'smpte2084',
    colorPrimaries: 'bt2020',
  }

  it('accepts matching frame windows within stream timestamp precision', () => {
    expect(() => verifySampleFrameAlignment(source, {
      ...source,
      timestampPrecisionSeconds: 1 / 24000,
      timestamps: [0, 1 / 24 + 1 / 24000, 2 / 24],
    })).not.toThrow()
  })

  it('treats equivalent planar and semiplanar pixel layouts as the same sample format', () => {
    expect(() => verifySampleFrameAlignment(source, { ...source, pixelFormat: 'p010le' })).not.toThrow()
  })

  it('rejects a deliberate one-frame alignment shift', () => {
    expect(() => verifySampleFrameAlignment(source, {
      ...source,
      timestamps: [1 / 24, 2 / 24, 3 / 24],
    })).toThrow('Encoded sample frame timing differs from its source')
  })

  it('rejects differing frame counts', () => {
    expect(() => verifySampleFrameAlignment(source, {
      ...source,
      frames: 2,
      timestamps: [0, 1 / 24],
    })).toThrow('Encoded sample frame count differs from its source')
  })

  it('rejects changed dimensions, pixel format, and color metadata', () => {
    expect(() => verifySampleFrameAlignment(source, { ...source, width: 1280 })).toThrow('Encoded sample width differs from its transformed reference')
    expect(() => verifySampleFrameAlignment(source, { ...source, pixelFormat: 'yuv420p' })).toThrow('Encoded sample pixelFormat differs from its transformed reference')
    expect(() => verifySampleFrameAlignment(source, { ...source, pixelFormat: 'yuv420p' }, true)).not.toThrow()
    expect(() => verifySampleFrameAlignment(source, { ...source, pixelFormat: 'yuv422p', colorTransfer: source.colorTransfer }, true)).toThrow(/pixelFormat/)
    expect(() => verifySampleFrameAlignment(source, { ...source, pixelFormat: 'yuv420p', colorTransfer: 'bt709' }, true)).toThrow(/colorTransfer/)
    expect(() => verifySampleFrameAlignment(source, { ...source, colorTransfer: 'bt709' })).toThrow('Encoded sample colorTransfer differs from its transformed reference')
  })
})

it('generates stable portable and device-specific filenames for video samples and logs', () => {
  const candidate = { encoder: 'qsv_h265', gpuId: 'linux-0000:00:02.0', preset: 'medium', quality: 22 }
  expect(measuredSampleStem(candidate, 0)).toMatch(/^[a-f0-9]{64}-0$/)
  expect(measuredSampleStem(candidate, 0)).toBe(measuredSampleStem({ ...candidate }, 0))
  expect(measuredSampleStem(candidate, 0)).not.toBe(measuredSampleStem({ ...candidate, gpuId: 'other/device' }, 0))
  expect(measuredSampleStem(candidate, 0)).not.toBe(measuredSampleStem(candidate, 1))
})

describe('poolSourceControlMetrics', () => {
  it('weights each control by its frame count for unequal windows', () => {
    expect(poolSourceControlMetrics([
      { frames: 2, sourceSelfVmaf: 100, sourceCambiMean: 0 },
      { frames: 6, sourceSelfVmaf: 80, sourceCambiMean: 4 },
    ])).toEqual({ sourceSelfVmaf: 85, sourceCambiMean: 3 })
  })

  it('preserves equal-window results and does not produce NaN on absent controls', () => {
    expect(poolSourceControlMetrics([
      { frames: 6, sourceSelfVmaf: 100, sourceCambiMean: 0 },
      { frames: 6, sourceSelfVmaf: 80, sourceCambiMean: 4 },
    ])).toEqual({ sourceSelfVmaf: 90, sourceCambiMean: 2 })
    expect(poolSourceControlMetrics([])).toEqual({})
  })
})

describe('runMeasuredSearchRounds', () => {
  it('resumes from caller evidence and exhausts only after measured results reach the proposer', async () => {
    const seen = [18]
    const persisted: number[][] = []
    await runMeasuredSearchRounds({
      nextRound: () => seen.includes(24) ? [] : [24],
      async measureRound(qualities) {
        seen.push(...qualities)
        persisted.push([...seen])
      },
      async onExhausted() { persisted.push([...seen, 0]) },
    })
    expect(persisted).toEqual([[18, 24], [18, 24, 0]])
  })

  it('does not mark cancelled measurement exhausted or schedule another round', async () => {
    const controller = new AbortController()
    const phases: string[] = []
    await expect(runMeasuredSearchRounds({
      signal: controller.signal,
      nextRound() { phases.push('propose'); return [22] },
      async measureRound() { phases.push('measure'); controller.abort(new Error('stop')) },
      async onExhausted() { phases.push('exhaust') },
    })).rejects.toThrow('stop')
    expect(phases).toEqual(['propose', 'measure'])
  })
})

describe('exact sampled-byte prefix bound', () => {
  it('uses the same strict bytes-per-second comparison as final selection', () => {
    const total = [0.5, 1.5, 2.001].reduce((a, b) => a + b, 0)
    const equality = 8 / total
    expect(isSampledSavingsImpossible(8, total, equality)).toBe(false)
    expect(isSampledSavingsImpossible(9, total, equality)).toBe(true)
    expect(isSampledSavingsImpossible(7, total, equality)).toBe(false)
    expect(isSampledSavingsImpossible(8, total, equality + 0.001)).toBe(false)
  })
  it('cannot prove a savings rejection from absent, negative or incomplete economics', () => {
    for (const bytes of [NaN, -1, -Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(isSampledSavingsImpossible(bytes, 4, 2)).toBe(false)
    }
    for (const duration of [NaN, Infinity, 0, -1]) {
      expect(isSampledSavingsImpossible(8, duration, 2)).toBe(false)
    }
    for (const cap of [undefined, NaN, Infinity, 0, -1]) {
      expect(isSampledSavingsImpossible(8, 4, cap)).toBe(false)
    }
  })
})

describe('legacy SDR quality basis', () => {
  it.each(['smpte2084', 'arib-std-b67'])('refuses %s before the SDR gate', colorTransfer => {
    const evidence = { frames: 1, timestamps: [0], timestampPrecisionSeconds: .001, colorTransfer }
    expect(() => assertLegacySdrQualityBasis(evidence)).toThrow('separately calibrated HDR quality gates')
  })

  it('preserves BT.709 and previously supported untagged SDR evidence', () => {
    const evidence = { frames: 1, timestamps: [0], timestampPrecisionSeconds: .001 }
    expect(() => assertLegacySdrQualityBasis(evidence, { ...evidence, colorTransfer: 'bt709' })).not.toThrow()
  })
})
describe('automatic decoded VMAF basis', () => {
  const sdr = { width: 1440, height: 1080, pixelFormat: 'yuv420p', colorTransfer: 'bt709',
    colorPrimaries: 'bt709', colorSpace: 'bt709', colorRange: 'tv' }
  const hdr = { ...sdr, pixelFormat: 'yuv420p10le', colorTransfer: 'smpte2084',
    colorPrimaries: 'bt2020', colorSpace: 'bt2020nc' }

  it('does not relabel an HDR reference/output mismatch as SDR', () => {
    const source = { frames: 2, timestamps: [0, .5], timestampPrecisionSeconds: .001,
      ...hdr, colorRange: 'tv' }
    const basis = resolveOptimizationMetricBasis(source)
    const sdrOutput = { ...source, pixelFormat: 'yuv420p', colorTransfer: 'bt709', colorPrimaries: 'bt709', colorSpace: 'bt709' }
    expect(basis.domain).toBe('hdr10')
    expect(() => verifyReferenceBoundScoredOutput(source, sdrOutput, basis)).toThrow(/color|metric|HDR|SDR|pixelFormat/i)
  })

  it('does not silently score unsupported/ambiguous material as SDR or HDR10', () => {
    expect(resolveOptimizationMetricBasis({ ...sdr, height: 720 })).toMatchObject({ domain: 'sdr', colorEvidence: 'embedded', qualityContract: 'uncalibrated' })
    expect(resolveOptimizationMetricBasis({ ...sdr, colorRange: undefined })).toMatchObject({ domain: 'sdr', colorEvidence: 'embedded', rangeEvidence: 'unknown' })
    expect(() => resolveOptimizationMetricBasis({ ...hdr, pixelFormat: 'yuv420p' })).toThrow('outside the SDR')
    expect(() => resolveOptimizationMetricBasis({ ...hdr, colorTransfer: 'arib-std-b67' })).toThrow()
    expect(() => resolveOptimizationMetricBasis({ ...hdr, unsupportedHdrMetadata: true })).toThrow('Dolby Vision')
  })

  it('accepts partial BT.709 metadata without changing decoded evidence', () => {
    const reference = { frames: 2, timestamps: [0, .5], timestampPrecisionSeconds: .001,
      width: 1920, height: 1080, pixelFormat: 'yuv420p', colorTransfer: 'bt709', colorSpace: 'bt709', colorRange: 'tv' }
    const basis = resolveOptimizationMetricBasis(reference)
    expect(basis.colorEvidence).toBe('inferred')
    expect(() => verifyReferenceBoundScoredOutput(reference, { ...reference, colorPrimaries: 'unspecified' }, basis)).not.toThrow()
    expect(() => verifyReferenceBoundScoredOutput(reference, { ...reference, colorPrimaries: 'bt709' }, basis)).toThrow(/colorPrimaries/)
    const unknownRange = { ...reference, colorRange: undefined }
    expect(resolveOptimizationMetricBasis(unknownRange).rangeEvidence).toBe('unknown')
    expect(() => verifyReferenceBoundScoredOutput(unknownRange, reference, resolveOptimizationMetricBasis(unknownRange))).not.toThrow()
    expect(() => verifyReferenceBoundScoredOutput(unknownRange, { ...reference, colorRange:'pc' }, resolveOptimizationMetricBasis(unknownRange))).toThrow(/colorRange/)
  })
})

describe('SDR classification evidence', () => {
  it('retains reference-bound SDR for unchanged untagged 8-to-10-bit output only', () => {
    const source = { frames: 2, timestamps: [0, .5], timestampPrecisionSeconds: .001,
      width: 1920, height: 1080, pixelFormat: 'yuv420p', colorRange: 'tv' }
    const output = { ...source, pixelFormat: 'yuv420p10le' }
    const basis = resolveOptimizationMetricBasis(source)
    expect(resolveOptimizationMetricBasis(output)).toMatchObject({
      domain: 'sdr', colorEvidence: 'inferred', rangeEvidence: 'embedded', qualityContract: 'uncalibrated' })
    expect(() => verifyReferenceBoundScoredOutput(source, output, basis, true)).not.toThrow()
    expect(() => verifyReferenceBoundScoredOutput(source, output, basis)).toThrow()
    for (const changed of [
      { colorRange: 'pc' }, { colorRange: undefined }, { colorSpace: 'bt709' }, { colorPrimaries: 'bt709' },
      { colorTransfer: 'smpte2084' }, { colorTransfer: 'arib-std-b67' }, { unsupportedHdrMetadata: true },
      { width: 1280 }, { pixelFormat: 'yuv422p10le' },
    ]) expect(() => verifyReferenceBoundScoredOutput(source, { ...output, ...changed }, basis, true)).toThrow()
    const unknownRange = { ...source, colorRange: undefined }
    expect(() => verifyReferenceBoundScoredOutput(unknownRange,
      { ...output, colorRange: undefined }, resolveOptimizationMetricBasis(unknownRange), true)).toThrow()
    expect(() => verifyReferenceBoundScoredOutput(source, { ...output, timestamps: [0, .75] }, basis, true)).toThrow(/timing/)
    const tagged = { ...source, colorSpace: 'bt709', colorPrimaries: 'bt709', colorTransfer: 'bt709' }
    expect(() => verifyReferenceBoundScoredOutput(source, tagged, basis, true)).toThrow(/color/)
    expect(() => verifyReferenceBoundScoredOutput(tagged, { ...tagged, pixelFormat: 'yuv420p10le' },
      resolveOptimizationMetricBasis(tagged), true)).not.toThrow()
  })

  it('accepts the Lower Decks unspecified-to-limited range case without inventing source evidence', () => {
    const reference = { frames: 2, timestamps: [0, .5], timestampPrecisionSeconds: .001,
      width: 1920, height: 1080, pixelFormat: 'yuv420p' }
    for (const colorRange of [undefined, 'unknown', 'unspecified']) {
      const source = { ...reference, colorRange }
      const basis = resolveOptimizationMetricBasis(source)
      const output = { ...source, colorRange: 'tv' }
      expect(basis.rangeEvidence).toBe('unknown')
      expect(() => verifyReferenceBoundScoredOutput(source, output, basis)).not.toThrow()
      expect(() => verifyReferenceBoundScoredOutput(source, { ...output, pixelFormat: 'yuv420p10le' }, basis, true)).not.toThrow()
      expect(() => verifyReferenceBoundScoredOutput(source, { ...output, pixelFormat: 'yuv420p10le' }, basis)).toThrow(/pixelFormat/)
      expect(() => verifyReferenceBoundScoredOutput(source, { ...output, colorRange: 'pc' }, basis, true)).toThrow(/colorRange/)
      expect(() => verifyReferenceBoundScoredOutput(source, { ...output, colorSpace: 'bt709' }, basis, true)).toThrow(/colorSpace/)
      expect(() => verifyReferenceBoundScoredOutput(source, { ...output, unsupportedHdrMetadata: true }, basis, true)).toThrow(/dynamic HDR/)
      expect(source.colorRange).toBe(colorRange)
      expect(basis.rangeEvidence).toBe('unknown')
    }
    for (const [from, to] of [['pc', 'tv'], ['tv', 'pc'], ['tv', undefined]]) {
      const source = { ...reference, colorRange: from }
      expect(() => verifyReferenceBoundScoredOutput(source, { ...source, colorRange: to },
        resolveOptimizationMetricBasis(source), true)).toThrow(/colorRange/)
    }
  })

  it('accepts the conventional limited-range output for metadata-free 10-bit SDR', () => {
    const reference = { frames: 2, timestamps: [0, .5], timestampPrecisionSeconds: .001,
      width: 1920, height: 1080, pixelFormat: 'yuv420p10le' }
    const basis = resolveOptimizationMetricBasis(reference)
    expect(basis.rangeEvidence).toBe('unknown')
    expect(() => verifyReferenceBoundScoredOutput(reference, { ...reference, colorRange: 'tv' }, basis)).not.toThrow()
  })

  it('uses FFmpeg full-range layout evidence without accepting limited or contradictory output', () => {
    const source = { frames: 2, timestamps: [0, .5], timestampPrecisionSeconds: .001,
      width: 640, height: 480, pixelFormat: 'yuvj420p', colorRange: 'pc' }
    const canonical = { ...source, pixelFormat: 'yuv420p' }
    const basis = resolveOptimizationMetricBasis(source)
    expect(basis).toEqual(resolveOptimizationMetricBasis(canonical))
    expect(basis.rangeEvidence).toBe('embedded')
    expect(resolveOptimizationMetricBasis({ ...source, colorRange: undefined })).toEqual(basis)
    expect(() => verifyReferenceBoundScoredOutput(source, canonical, basis)).not.toThrow()
    expect(() => verifyReferenceBoundScoredOutput(source, { ...canonical, colorRange: 'tv' }, basis)).toThrow(/colorRange/)
    expect(() => resolveOptimizationMetricBasis({ ...source, colorRange: 'tv' })).toThrow(/contradictory range/)
  })

})
it('refuses incomplete or non-finite timestamp evidence even when declared frame counts match', () => {
  const source = { frames: 2, timestamps: [0, .25], timestampPrecisionSeconds: .001 }
  expect(() => verifySampleFrameAlignment(source, { ...source, timestamps: [0] })).toThrow(/timestamp evidence/)
  expect(() => verifySampleFrameAlignment(source, { ...source, timestamps: [0, Number.NaN] })).toThrow(/timestamp evidence/)
  expect(() => verifySampleFrameAlignment(source, { ...source, timestampPrecisionSeconds: Number.NaN })).toThrow(/timestamp evidence/)
})

it('parses native AV1 grain side data receipts and requires decoded-frame checksums', () => {
  const first = '[Parsed_showinfo_0] n: 0 pts: 0 checksum:abcd1234'
  const second = '[Parsed_showinfo_0] n: 1 pts: 42 checksum:1234ABCD'
  const grain = '[Parsed_showinfo_0] side data - Film grain parameters: type av1; seed=123'
  expect(inspectGrainShowinfo([first, grain, second].join('\n'), [first, second])).toEqual({
    frameChecksums: ['ABCD1234', '1234ABCD'], observedAv1GrainSideDataRecords: 1,
  })
  expect(inspectGrainShowinfo([first, second].join('\n'), [first, second]).observedAv1GrainSideDataRecords).toBe(0)
  expect(() => inspectGrainShowinfo('n: 0', ['n: 0'])).toThrow('checksums')
  expect(() => inspectGrainShowinfo([grain, grain, grain].join('\n'), [first, second])).toThrow('ambiguous')
})

it('rejects truncated residual diagnostics instead of manufacturing plane evidence', async () => {
  const { parseNativeResidualMse } = await import('@main/services/MeasuredOptimizationService')
  expect(() => parseNativeResidualMse('frame:0 pts:0\nlavfi.psnr.mse.y=4', 2, 8)).toThrow('complete native')
})

it('rejects unavailable reference and overlapping windows before scoring or publication gates', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'optimstream-output-assessment-'))
  const video = { ...measuredVideo }
  const service = new MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg' }, { run: async () => '' })
  const internal = service as unknown as {
    getFilterListing: () => Promise<string>
    inspectWindow: (...args: unknown[]) => Promise<typeof video>
    measureFrameMetrics: (...args: unknown[]) => Promise<{ vmafScores: number[]; cambiScores: number[] }>
  }
  vi.spyOn(internal, 'getFilterListing').mockResolvedValue(' ... libvmaf VV->V\n T.. vaguedenoiser V->V')
  vi.spyOn(internal, 'inspectWindow').mockResolvedValue(video)
  const score = vi.spyOn(internal, 'measureFrameMetrics')
  const request = { sourcePath: resolve(directory, 'missing-source.mkv'), outputPath: resolve(directory, 'missing-output.mkv'),
    outputDirectory: directory, durationMs: 10000, samplePositions: [.2, .8], qualityProfile: 'balanced' as const,
    referenceFilter: GRAIN_REMOVAL_FILTER }
  try {
    await expect(service.assessOutputQuality(request, 1)).rejects.toThrow('Verified native scoring reference unavailable')
    await expect(service.assessOutputQuality({ ...request, samplePositions: [.1, .1] }, 1)).rejects.toThrow('overlap')
    await expect(service.verifyOutputQuality(request)).rejects.toThrow('refusing output activation')
    expect(score).not.toHaveBeenCalled()
  } finally { await rm(directory, { recursive: true, force: true }) }
})

it('binds reusable source preparation to exact measurement identity and window coverage', () => {
  const video = { ...measuredVideo }
  const preparation = { identity: 'reference-a', metricBasis: resolveOptimizationMetricBasis(video),
    samples: [{ source: video, reference: video, sourceSelfVmaf: 100, sourceCambiMean: 1 }] }
  expect(matchesMeasurementSourcePreparation(preparation, 'reference-a', 1, false)).toBe(true)
  expect(matchesMeasurementSourcePreparation(preparation, 'reference-b', 1, false)).toBe(false)
  expect(matchesMeasurementSourcePreparation(preparation, 'reference-a', 2, false)).toBe(false)
  expect(matchesMeasurementSourcePreparation(preparation, 'reference-a', 1, true)).toBe(false)
  expect(matchesMeasurementSourcePreparation(preparation, undefined, 1, false)).toBe(false)
  expect(matchesMeasurementSourcePreparation({ ...preparation, identity: undefined }, 'reference-a', 1, false)).toBe(false)
})

it('binds retained review samples to the exact prepared source control and frame domain', async()=>{
  const {assertCurrentMeasurementCacheEvidence}=await import('@main/services/transcoding/MeasuredCacheEvidence')
  const {MEASUREMENT_VERSION,OPTIMIZATION_SEARCH_VERSION}=await import('@main/services/MeasuredOptimizationPolicy')
  const video={frames:2,timestamps:[0,.5],timestampPrecisionSeconds:.001,durationSeconds:1,
    width:1920,height:1080,pixelFormat:'yuv420p',colorRange:'tv',colorSpace:'bt709',
    colorTransfer:'bt709',colorPrimaries:'bt709'}
  const basis=resolveOptimizationMetricBasis(video)
  const sourceWindow={source:video,reference:video,sourceSelfVmaf:99,sourceCambiMean:1}
  const preparation={identity:'reference-a',metricBasis:basis,samples:[sourceWindow]}
  const point={encoder:'x265',preset:'medium',quality:23}
  const directory=resolve(tmpdir(),'optimstream-cache-semantic-fixture')
  const partial={...point,metricBasis:basis,sampleIndex:0,outputBytes:100,sampledDurationSeconds:1,
    encodingDurationMs:50,vmafScores:[94,96],cambiScores:[1,2],sourceSelfVmaf:99,sourceCambiMean:1,
    samplePath:resolve(directory,measuredSampleStem(point,0)+'.mkv')}
  const cache={version:MEASUREMENT_VERSION,searchVersion:OPTIMIZATION_SEARCH_VERSION,cacheKey:'cache',sourceSha256:'a'.repeat(64),
    complete:false,candidates:[],sampleHashes:[],sourcePreparation:preparation,partialSamples:[partial],partialSampleHashes:['b'.repeat(64)]}
  const validate=(receipt:import('@main/services/MeasuredOptimizationPolicy').CachedMeasurement)=>assertCurrentMeasurementCacheEvidence(receipt,1,directory,cache.cacheKey,cache.sourceSha256)
  expect(()=>validate(cache)).not.toThrow()
  const completeCandidate={...point,metricBasis:basis,outputBytes:100,sampledDurationSeconds:1,
    encodingDurationMs:50,vmafMean:95,vmafP5:94,cambiMean:1.5,sourceSelfVmaf:99,sourceCambiMean:1,
    sampleResponseFingerprint:'c'.repeat(64),samplePaths:[partial.samplePath],incompleteMeasurement:false}
  const complete={...cache,complete:true,candidates:[completeCandidate],sampleHashes:[cache.partialSampleHashes],
    partialSamples:[],partialSampleHashes:[]}
  expect(()=>validate(complete)).not.toThrow()
  expect(()=>validate({...complete,candidates:[{...completeCandidate,sourceCambiMean:2}]})).toThrow(/candidate differs/)
  // Unequal frame counts make the full prefix's exact weighted controls
  // differ from the shorter prefix. Repeated candidates reuse one prefix.
  const secondVideo={...video,frames:4,timestamps:[0,.5,1,1.5],durationSeconds:2}
  const twoWindows={...preparation,samples:[sourceWindow,{source:secondVideo,reference:secondVideo,sourceSelfVmaf:96,sourceCambiMean:4}]}
  const prefixCandidate={...completeCandidate,incompleteMeasurement:true}
  const fullCandidate=(quality:number)=>({
    ...completeCandidate,quality,sourceSelfVmaf:97,sourceCambiMean:3,sampledDurationSeconds:3,
    samplePaths:[0,1].map(index=>resolve(directory,measuredSampleStem({...point,quality},index)+'.mkv')),
  })
  const mixed={...complete,complete:false,sourcePreparation:twoWindows,candidates:[prefixCandidate,fullCandidate(24),fullCandidate(25)],
    sampleHashes:[['b'.repeat(64)],['c'.repeat(64),'d'.repeat(64)],['e'.repeat(64),'f'.repeat(64)]]}
  const validateMixed=(receipt:import('@main/services/MeasuredOptimizationPolicy').CachedMeasurement)=>
    assertCurrentMeasurementCacheEvidence(receipt,2,directory,cache.cacheKey,cache.sourceSha256)
  expect(()=>validateMixed(mixed)).not.toThrow()
  expect(()=>validateMixed({...mixed,candidates:[...mixed.candidates.slice(0,2),{...mixed.candidates[2],sourceSelfVmaf:99}]})).toThrow(/candidate differs/)
  const short={...video,frames:1,timestamps:[0]}
  const mismatched={...cache,sourcePreparation:{...preparation,samples:[{...sourceWindow,source:short}]}}
  expect(()=>validate(mismatched)).toThrow(/source-window evidence/)
  expect(matchesMeasurementSourcePreparation(mismatched.sourcePreparation,'reference-a',1,false)).toBe(false)
  for(const changed of [{sourceSelfVmaf:100},{sourceCambiMean:2}]){
    expect(()=>validate({...cache,partialSamples:[{...partial,...changed}]})).toThrow(/partial sample differs/)
  }
})

it.skipIf(process.env.TOTALITY_FFMPEG_SMOKE !== '1')('scores generated media through native symmetric and AV1 grain diagnostic routes', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'optimstream-structural-vmaf-'))
  try {
    const runner = new ChildProcessMeasurementRunner()
    const source = resolve(directory, 'source.mkv'), distorted = resolve(directory, 'distorted.mkv'), shifted = resolve(directory, 'shifted.mkv')
    await runner.run('ffmpeg', ['-v','error','-f','lavfi','-i',
      'testsrc2=size=320x240:rate=4:duration=1,format=yuv420p,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
      '-c:v','ffv1','-threads','1',source])
    await runner.run('ffmpeg', ['-v','error','-i',source,'-c:v','libx264','-crf','30','-threads','1',distorted])
    const service = new MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg' }, runner,
      { frameMetricScorer: new FfmpegFrameMetricScorer(runner) })
    const result = await service.compareGrainVmaf('ffmpeg', source, distorted, directory, 0, undefined, false, 1)
    expect(result).toMatchObject({ evidenceKind:'grain-vmaf-diagnostic',frames:4,acceptanceEvaluated:false,
      metricBasis:{model:'vmaf_v1.0.16_3d0h',domain:'sdr',qualityContract:'uncalibrated',
        viewingGeometry:{sourceWidth:320,sourceHeight:240,width:1440,height:1080,displayWidth:1920,displayHeight:1080,
          sarNumerator:1,sarDenominator:1,transform:'active-picture-fit'}},
      scorer:{model:'vmaf_v1.0.16_3d0h',preprocessing:'format=yuv420p10le'},
      residualEnergy:{estimator:'ffmpeg-psnr-native-plane-mse'} })
    expect(result.scores.map(row => row.comparison)).toEqual([
      'displayed-vs-original','displayed-vs-denoised-reference','denoised-vs-denoised',
    ])
    expect(result.scores.every(row => Number.isFinite(row.vmafMean) && Number.isFinite(row.vmafP5) &&
      Number.isFinite(row.cambiMean))).toBe(true)
    expect(result.residualEnergy.synthesized).toBeUndefined()
    await runner.run('ffmpeg', ['-v','error','-i',source,'-frames:v','3','-c:v','ffv1','-threads','1',shifted])
    await expect(service.compareGrainVmaf('ffmpeg', source, shifted, directory, 0, undefined, false, 1))
      .rejects.toThrow('frame count')

    // Actual film grain is encoded from a generated noisy reference. The decoder's
    // base/displayed checksums and residual must differ; no injected receipts.
    const noisy = resolve(directory, 'noisy.mkv')
    await runner.run('ffmpeg', ['-v','error','-i',source,'-vf','noise=alls=12:allf=t+u:all_seed=11',
      '-c:v','ffv1','-threads','1',noisy])
    const av1 = resolve(directory, 'av1.mkv')
    await runner.run('ffmpeg', ['-v','error','-i',noisy,'-frames:v','4','-c:v','libsvtav1','-preset','11',
      '-threads','1','-crf','30','-svtav1-params','film-grain=20:film-grain-denoise=1:lp=1',av1])
    const av1Result = await service.compareGrainVmaf('ffmpeg', noisy, av1, directory, 0, undefined, true, 1)
    expect(av1Result).toMatchObject({ evidenceKind:'av1-grain-vmaf-diagnostic', decoder:'libdav1d', frames:4,
      acceptanceEvaluated:false, matchedGrain:false, grainSimilarityEvaluated:false })
    expect(av1Result.scores.map(row => row.comparison)).toEqual([
      'displayed-vs-original','displayed-vs-denoised-reference','grain-disabled-vs-denoised-reference','denoised-vs-denoised',
    ])
    expect(av1Result.grainEvidence).toMatchObject({ frames:4, observedAv1GrainSideDataRecords:4, differingDecodedFrameChecksums:4 })
    expect(av1Result.residualEnergy.synthesized?.normalizedRms.y).toBeGreaterThan(0)
    expect(av1Result.residualEnergy.synthesized).toMatchObject({ frames:4, bitDepth:8 })
    expect(av1Result.scores.every(row => Number.isFinite(row.vmafMean) && Number.isFinite(row.vmafP5) &&
      Number.isFinite(row.cambiMean))).toBe(true)
  } finally { await rm(directory, { recursive: true, force: true }) }
}, 60_000)

it('pools disjoint grain windows by frame count and retains the worst window percentile', async () => {
  const service = new MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg' }, { run: async () => '' })
  const result = (frames: number, vmafMean: number, vmafP5: number) => ({
    evidenceKind: 'grain-vmaf-diagnostic', model: 'vmaf_v1.0.16_3d0h', frames,
    scores: [{ comparison: 'denoised-vs-denoised', vmafMean, vmafP5, cambiMean: 1 }],
  }) as Awaited<ReturnType<typeof service.compareGrainVmaf>>
  const measure = vi.spyOn(service, 'compareGrainVmaf')
    .mockResolvedValueOnce(result(2, 90, 80)).mockResolvedValueOnce(result(4, 99, 98))
  const report = await service.assessGrainWindows('ffmpeg', 'source.mkv', 'output.mkv', 'scratch', 10000, undefined, false, [.2, .8])
  expect(report).toMatchObject({ frames: 6, sampleCount: 2, windowCoverage: 'disjoint-samples', acceptanceEvaluated: false })
  expect(report.scores).toEqual([{ comparison: 'denoised-vs-denoised', vmafMean: 96, worstWindowVmafP5: 80, cambiMean: 1 }])
  expect(measure.mock.calls.map(args => [args[4], args[7]])).toEqual([[1.5, 1], [7.5, 1]])
  measure.mockClear()
  await expect(service.assessGrainWindows('ffmpeg', 'source.mkv', 'output.mkv', 'scratch', 10000, undefined, false, [.2, .2])).rejects.toThrow('overlap')
  expect(measure).not.toHaveBeenCalled()
  measure.mockResolvedValueOnce(result(4, 99, 98))
  const short = await service.assessGrainWindows('ffmpeg', 'source.mkv', 'output.mkv', 'scratch', 1500, undefined, false, [.2, .2])
  expect(short.windowCoverage).toBe('full-short-clip')
  expect(measure.mock.calls[0].slice(4)).toEqual([0, undefined, false, 1.5])
})

it('uses one score aggregation rule for full, partial and diagnostic frame evidence', async () => {
  const { summarizeFrameScores } = await import('@main/services/MeasuredOptimizationService')
  const scores = [100, 80, 90, 98]
  expect(summarizeFrameScores(scores, [0, 2, 4, 6])).toEqual({ vmafMean: 92, vmafP5: 80, cambiMean: 3 })
  expect(scores).toEqual([100, 80, 90, 98])
  const frames = 172_800, lows = 8_641
  expect(summarizeFrameScores(Array.from({ length: frames }, (_, i) => i < lows ? 70 : 99),
    Array(frames).fill(2))).toEqual({ vmafMean: (70 * lows + 99 * (frames - lows)) / frames, vmafP5: 70, cambiMean: 2 })
  for (const [vmaf, cambi] of [[[], []], [[90], []], [[101], [0]], [[90], [-1]], [[NaN], [0]], [Array(1), [0]], [[90], Array(1)]]) {
    expect(() => summarizeFrameScores(vmaf, cambi)).toThrow('outside the model range')
  }
})

it('distinguishes observed AV1 synthesis from no observed pixel change and rejects incomplete evidence', () => {
  const video = { ...measuredVideo }
  const displayed = { ...video, grainObservation: { frameChecksums: ['AABBCCDD', '11223344'], observedAv1GrainSideDataRecords: 0 } }
  const base = { ...video, grainObservation: { frameChecksums: ['AABBCCDD', '44332211'], observedAv1GrainSideDataRecords: 2 } }
  expect(compareAv1DecodedGrain(displayed, base)).toEqual({ frames: 2, observedAv1GrainSideDataRecords: 2, differingDecodedFrameChecksums: 1 })
  expect(compareAv1DecodedGrain(displayed, displayed)).toEqual({ frames: 2, observedAv1GrainSideDataRecords: 0, differingDecodedFrameChecksums: 0 })
  expect(() => compareAv1DecodedGrain(displayed, { ...base, timestamps: [0, .75] })).toThrow('frame timing')
  expect(() => compareAv1DecodedGrain(displayed, video)).toThrow('complete decoded-frame evidence')
})


it('applies finalist review gates to injected output assessment receipts', async () => {
  const error = vi.fn()
  const log = { debug: vi.fn(), info: vi.fn(), error }
  const service = new MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg', log }, { run: async () => '' })
  const basis = { model: 'vmaf_v1.0.16_3d0h', domain: 'sdr', vmafMaximum: 100, qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' } as const
  const plan = { independent: true, overlaps: [], positions: [.25,.65,.75],
    windows: [{startSeconds:249.5,durationSeconds:1},{startSeconds:649.5,durationSeconds:1},{startSeconds:749.5,durationSeconds:1}] }
  const approvedWindow = { ...plan.windows[0], frames: 24, vmafMean: 90, vmafP5: 85, cambiMean: 2 }
  const measurement = { encoder:'x265',preset:'medium',quality:22,outputBytes:100,sampledDurationSeconds:3,
    vmafMean:90,vmafP5:85,cambiMean:2,metricBasis:basis,qualityWindows:[approvedWindow] }
  const request = { sourcePath:'source.mkv', outputPath:'output.mkv', outputDirectory:'unused',
    durationMs:1000000,qualityProfile:'balanced' as const,approvedFinalist:{plan,measurement} }
  const score = { evidenceKind:'completed-output-assessment' as const,metricBasis:basis,referenceFilter:undefined,
    vmafMean:91,vmafP5:86,cambiMean:1,sampleCount:3,frameCount:72,windows:[],
    measurementFingerprint:'fixture',acceptanceEvaluated:false as const,publicationQualified:false as const,windowCoverage:'disjoint-samples' as const }
  const assess = vi.spyOn(service,'assessOutputQuality').mockResolvedValue(score)
  await expect(service.verifyOutputQuality(request)).resolves.toMatchObject({comparison:'observed-output-quality-review'})
  expect(assess.mock.calls[0][0].samplePositions).toEqual(plan.positions)
  expect(assess.mock.calls[0][1]).toBe(1)
  assess.mockResolvedValue({ ...score, cambiMean: 4 })
  await expect(service.verifyOutputQuality(request)).resolves.toMatchObject({ comparison: 'observed-output-quality-review' })
  assess.mockClear()
  const outputWindow = { ...approvedWindow, vmafMean: 89.5, vmafP5: 86, cambiMean: 2.25 }
  const unmatchedWindow = { ...outputWindow, startSeconds: plan.windows[1].startSeconds }
  assess.mockResolvedValue({ ...score, ...outputWindow, windows: [outputWindow, unmatchedWindow] })
  const measuredReview = service.verifyOutputQuality(request)
  await expect(measuredReview).resolves.toMatchObject({ qualityReview: { policyVersion: 1, primary: { meanDelta: -0.5, meanBand: 'inconclusive' } } })
  expect(assess).toHaveBeenCalledTimes(2)
  expect(error).not.toHaveBeenCalledWith('[MeasuredOptimization]', 'Matched finalist quality rejected', expect.anything())
  expect(error).not.toHaveBeenCalledWith('[MeasuredOptimization]', 'Matched finalist quality requires scene review', expect.anything())

  const approvedWindows=plan.windows.map(window => ({ ...approvedWindow, ...window }))
  const outputWindows=plan.windows.map(window => ({ ...outputWindow, ...window }))
  assess.mockResolvedValue({ ...score, vmafMean: 89.5, windows: outputWindows })
  await expect(service.verifyOutputQuality({ ...request, approvedFinalist: { plan, measurement: { ...measurement, qualityWindows: approvedWindows } } }))
    .resolves.toMatchObject({ qualityReview: { primary: { meanDelta: -0.5 } }, matchedAuditEvidence: { windows:plan.windows.map(window=>({...window,frames:24})),
      primary: { frames: 72, approvedMean: 90, outputMean: 89.5 } } })

  assess.mockReset().mockResolvedValueOnce({ ...score, windows: outputWindows })
    .mockResolvedValueOnce({ ...score, vmafMean: 97, vmafP5: 95 })
  const success=await service.verifyOutputQuality({ ...request, approvedFinalist: { plan,
    measurement: { ...measurement, qualityWindows: approvedWindows } } })
  expect(success.vmafMean).toBe(97)
  expect(success.matchedAuditEvidence).toMatchObject({windows:plan.windows.map(window=>({...window,frames:24})),
    primary:{frames:72,approvedMean:90,outputMean:91,outputP5:86}})

  assess.mockResolvedValue({ ...score, vmafP5: 84, windows: [{ ...approvedWindow, frames: 23, vmafP5: 84 }] })
  await expect(service.verifyOutputQuality(request)).resolves.toMatchObject({ qualityReview: { primary: { p5Delta: -1 } } })
  expect(error).not.toHaveBeenCalledWith('[MeasuredOptimization]', 'Matched finalist quality rejected', expect.anything())
  expect(error).not.toHaveBeenCalledWith('[MeasuredOptimization]', 'Matched finalist quality requires scene review', expect.anything())

  assess.mockResolvedValue({ ...score, vmafP5: 82 })
  await expect(service.verifyOutputQuality(request)).resolves.toMatchObject({
    qualityReview: { policyVersion: 1, primary: { p5Delta: -3, p5Band: 'inspect-scenes' } },
  })

  const pooled = { frames: 72, vmafMean: 94, vmafP5: 90 }
  const pooledRequest = { ...request, approvedFinalist: { plan, measurement: { ...measurement, pooledStructuralVmaf: pooled } } }
  assess.mockResolvedValue({ ...score, vmafMean: 89.5, pooledStructuralVmaf: { ...pooled, vmafMean: 94.5 } })
  await expect(service.verifyOutputQuality(pooledRequest)).resolves.toMatchObject({ qualityReview: { primary: { meanDelta: -0.5 } } })
  assess.mockResolvedValue({ ...score, pooledStructuralVmaf: { ...pooled, vmafP5: 89.75 } })
  await expect(service.verifyOutputQuality(pooledRequest)).resolves.toMatchObject({ qualityReview: { primary: { meanDelta: 1 } } })
  assess.mockResolvedValue({ ...score, vmafMean: 89.5, pooledStructuralVmaf: { ...pooled, frames: 71 } })
  await expect(service.verifyOutputQuality(pooledRequest)).rejects.toThrow('Missing aligned pooled structural output quality evidence')

  const grainDiagnostics = plan.windows.map((_, sampleIndex) => ({
    sampleIndex, source: { status: 'measured' as const, sourceRemoved: { frames: 24, bitDepth: 8 as const, normalizedRms: { y: .01, u: .01, v: .01 } } },
    structural: { frames: 24, vmafMean: 95, vmafP5: 94, cambiMean: 1 }, acceptanceEvaluated: false as const,
  }))
  const grainRequest = { ...request, approvedFinalist: { plan, measurement: { ...measurement, grainDiagnostics } } }
  assess.mockResolvedValue({ ...score, structuralWindows: grainDiagnostics.map(window => ({ ...window.structural, vmafP5: 93 })) })
  await expect(service.verifyOutputQuality(grainRequest)).resolves.toMatchObject({ qualityReview: { primary: expect.anything() } })
  expect(assess).toHaveBeenLastCalledWith(expect.objectContaining({ samplePositions: [.2,.4,.8] }))
  assess.mockResolvedValue(score)
  await expect(service.verifyOutputQuality(grainRequest)).rejects.toThrow('Missing matched structural quality evidence')

  assess.mockResolvedValue({ ...score, metricBasis: { ...basis, qualityContract: 'calibrated' } })
  const contractFailure = service.verifyOutputQuality(request)
  await expect(contractFailure).rejects.not.toBeInstanceOf(FullOutputQualityRegressionError)
  await expect(contractFailure).rejects.toThrow('scoring contract mismatch')
})

it('applies calibrated comparison gates to injected assessment receipts', async () => {
  const service = new MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg' }, { run: async () => '' })
  const basis = { model:'vmaf_v1.0.16_3d0h',domain:'sdr',vmafMaximum:100,qualityContract:'uncalibrated',
    colorEvidence:'embedded',rangeEvidence:'embedded' } as const
  const geometry = [{startSeconds:44.5,durationSeconds:1}]
  const windows=geometry.map(w=>({...w,frames:24,vmafMean:90,vmafP5:85,cambiMean:1}))
  const pooled={frames:24,vmafMean:94,vmafP5:90}
  const measurement={encoder:'x265',preset:'medium',quality:22,outputBytes:100,sampledDurationSeconds:1,
    vmafMean:90,vmafP5:85,cambiMean:1,metricBasis:basis,qualityWindows:windows,pooledStructuralVmaf:pooled}
  const request={ sourcePath:'source.mkv',outputPath:'output.mkv',outputDirectory:'unused',durationMs:100000,
    qualityProfile:'balanced' as const,samplePositions:[.8],approvedFinalist:{plan:{independent:true,overlaps:[],positions:[.45],windows:geometry},measurement} }
  const matched={evidenceKind:'completed-output-assessment' as const,metricBasis:basis,referenceFilter:undefined,
    vmafMean:89.8,vmafP5:85,cambiMean:1,sampleCount:1,frameCount:24,windows,pooledStructuralVmaf:pooled,
    measurementFingerprint:'fixture',acceptanceEvaluated:false as const,publicationQualified:false as const,windowCoverage:'disjoint-samples' as const}
  const whole={...matched,vmafMean:89.4,frameCount:240,pooledStructuralVmaf:{...pooled,frames:240}}
  const policy={fingerprint:'a'.repeat(64),widths:[1,1,1,1],floors:[88,84,93,89],sourceFrames:240,outputFrames:240}
  const assess=vi.spyOn(service,'assessOutputQuality').mockResolvedValue(matched)
  const uncalibrated = await service.verifyOutputQuality(request)
  expect(uncalibrated.qualityReview?.primary.meanDelta).toBeCloseTo(-0.2)
  assess.mockReset().mockResolvedValueOnce(matched).mockResolvedValueOnce(whole)
  await expect(service.verifyOutputQuality({...request,calibratedOutput:policy})).resolves.toMatchObject({
    comparison:'calibrated-full-file-quality',calibratedComparison:{lowerBounds:[89,84,93,89],observed:[89.4,85,94,90]}
  })
  expect(assess.mock.calls[1][1]).toBe(100)
  assess.mockReset().mockResolvedValueOnce(matched).mockResolvedValueOnce({...whole,vmafMean:88.99})
  await expect(service.verifyOutputQuality({...request,calibratedOutput:policy})).rejects.toThrow(/below calibrated.*primaryMean/)
  assess.mockReset().mockResolvedValueOnce(matched).mockResolvedValueOnce({...whole,frameCount:239})
  await expect(service.verifyOutputQuality({...request,calibratedOutput:policy})).rejects.toThrow(/all aligned frames/)
  assess.mockReset().mockResolvedValueOnce(matched)
  await expect(service.verifyOutputQuality({...request,calibratedOutput:{...policy,floors:[89.1,84,93,89]}}))
    .rejects.toThrow(/sample cannot support/)
  expect(assess).toHaveBeenCalledTimes(1)
})

it('pools denoised frame scores rather than taking a percentile of window percentiles', async () => {
  const { poolMeasuredStructuralVmaf } = await import('@main/services/MeasuredOptimizationService')
  const sample = (sampleIndex: number, structuralVmafScores: number[]) =>
    ({ sampleIndex, structuralVmafScores } as import('@main/services/MeasuredOptimizationPolicy').MeasuredCandidateSample)
  const samples = [sample(0,[0,...Array(9).fill(100)]),sample(1,Array(90).fill(90))]
  expect(poolMeasuredStructuralVmaf(samples,[10,90])).toEqual({frames:100,vmafMean:90,vmafP5:90})
  const unsorted = sample(0, [91.3, 80.2, 99.1, 95.4])
  const { summarizePooledStructuralScores } = await import('@main/services/transcoding/SamplePanelResponse')
  expect(poolMeasuredStructuralVmaf([unsorted], [4])).toEqual(summarizePooledStructuralScores(unsorted.structuralVmafScores!))
  expect(unsorted.structuralVmafScores).toEqual([91.3, 80.2, 99.1, 95.4])
  for (const invalid of [[NaN], [-1], [101], Array(1)]) {
    expect(poolMeasuredStructuralVmaf([sample(0, invalid)], [1])).toBeUndefined()
    expect(summarizePooledStructuralScores(invalid)).toBeUndefined()
  }
  expect(poolMeasuredStructuralVmaf(samples,[10,91])).toBeUndefined()
  expect(poolMeasuredStructuralVmaf(samples.slice(0,1),[10,90])).toBeUndefined()
  const frames = 172_800, lows = 8_641
  const long = sample(0, Array.from({ length: frames }, (_, i) => i < lows ? 75 : 97))
  expect(poolMeasuredStructuralVmaf([long], [frames])).toEqual({ frames, vmafMean: (75 * lows + 97 * (frames - lows)) / frames, vmafP5: 75 })
})

it('parses bounded source content and chooses distinct representative clusters',()=>{
  const rows=[0,1].map(i=>`frame:${i} pts:${i} pts_time:${i}\nlavfi.signalstats.YAVG=100\nlavfi.signalstats.YLOW=20\nlavfi.signalstats.YHIGH=220\nlavfi.signalstats.YDIF=${i?40:0}`).join('\n')
  expect(parseContentWindowFeatures(rows)).toEqual([100/255,200/255,40/255])
  expect(parseContentWindowFeatures(rows.replace('YHIGH=220','YHIGH=10'))).toBeUndefined()
  expect(parseContentWindowFeatures(rows.split('frame:1')[0])).toBeUndefined()
  const points=[[0,0,0],[0,0,0],[1,1,1],[1,1,1]]
  expect(selectContentRepresentatives(points,2)).toEqual([0,2])
  expect(selectContentRepresentatives(points,1)).toEqual([0])
  expect(()=>selectContentRepresentatives(points,5)).toThrow('Invalid content representative panel')
})

describe('stage resource scheduler', () => {
  it('releases encode lanes during scoring, serializes shared host work and excludes CPU encoding', async () => {
    const scheduler = createOptimizationDeviceScheduler()
    const events: string[] = []
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    const score = scheduler.runStage('score', undefined, undefined, async () => {
      events.push('score'); await gate
    })
    await scheduler.runStage('encode', 'gpu-a', undefined, async () => { events.push('encode-a') })
    const decode = scheduler.runStage('decode', undefined, undefined, async () => { events.push('decode') })
    const cpu = scheduler.runStage('encode', undefined, undefined, async () => { events.push('cpu') })
    const other = scheduler.runStage('encode', 'gpu-b', undefined, async () => { events.push('encode-b') })
    expect(events).toEqual(['score', 'encode-a'])
    release()
    await Promise.all([score, decode, cpu, other])
    expect(events).toEqual(['score', 'encode-a', 'decode', 'cpu', 'encode-b'])
  })
  it('releases a failed stage and cancels a queued stage without executing it', async () => {
    const scheduler = createOptimizationDeviceScheduler()
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    const active = scheduler.runStage('encode', 'gpu-a', undefined, () => gate)
    const abort = new AbortController()
    const work = vi.fn(async () => {})
    const queued = scheduler.runStage('encode', 'gpu-a', abort.signal, work)
    abort.abort(new Error('cancelled'))
    await expect(queued).rejects.toThrow('cancelled')
    expect(work).not.toHaveBeenCalled()
    release()
    await active
    await expect(scheduler.runStage('score', undefined, undefined, async () => { throw new Error('failure') })).rejects.toThrow('failure')
    await scheduler.runStage('decode', undefined, undefined, work)
    expect(work).toHaveBeenCalledTimes(1)
  })
})

describe('bounded concurrent scoring', () => {

  it('allows two scores, queues the third and preserves exclusive host admission', async () => {
    const scheduler = createOptimizationDeviceScheduler(2)
    const events: string[] = []
    let first!: () => void, second!: () => void
    const g1 = new Promise<void>(resolve => { first = resolve })
    const g2 = new Promise<void>(resolve => { second = resolve })
    const a = scheduler.runStage('score', undefined, undefined, async () => { events.push('a'); await g1 })
    const b = scheduler.runStage('score', undefined, undefined, async () => { events.push('b'); await g2 })
    const c = scheduler.runStage('score', undefined, undefined, async () => { events.push('c') })
    const preparation = scheduler.runStage('preparation', undefined, undefined, async () => { events.push('prep') })
    const d = scheduler.runStage('score', undefined, undefined, async () => { events.push('d') })
    await Promise.resolve()
    expect(events).toEqual(['a','b'])
    first(); await a; await c
    expect(events).toEqual(['a','b','c'])
    second(); await Promise.all([b,preparation,d])
    expect(events).toEqual(['a','b','c','prep','d'])
    expect(() => createOptimizationDeviceScheduler(3)).toThrow(RangeError)
  })
})

it('drains concurrent probe actions before propagating a failure', async () => {
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const events: string[] = []
  const batch = runOptimizationProbeBatch(['a','b'], async key => {
    events.push(key)
    if (key === 'a') throw new Error('probe failure')
    await gate
    events.push('b-persisted')
  })
  const outcome = batch.catch(error => { events.push(error.message) })
  await Promise.resolve()
  expect(events).toEqual(['a','b'])
  release()
  await outcome
  expect(events).toEqual(['a','b','b-persisted','probe failure'])
})

it('records actual stage overlap and releases failed timed stages',async()=>{
  const scheduler=createOptimizationDeviceScheduler(2)
  const receipts: import('@main/services/OptimizationEngine').OptimizationStageTiming[]=[]
  let release!:()=>void
  const gate=new Promise<void>(resolve=>{release=resolve})
  const encode=scheduler.runStage('encode','gpu-a',undefined,()=>gate,receipt=>receipts.push(receipt))
  await scheduler.runStage('score',undefined,undefined,async()=>{},receipt=>receipts.push(receipt))
  release()
  await encode
  expect(receipts.map(r=>r.stage)).toEqual(['score','encode'])
  expect(receipts.every(r=>r.status==='completed'&&r.queueMs>=0&&r.serviceMs>=0)).toBe(true)
  expect(receipts.map(r=>r.peakStages)).toEqual([2,2])
  expect(receipts.map(r=>r.peakScores)).toEqual([1,1])
  await expect(scheduler.runStage('decode',undefined,undefined,async()=>{throw new Error('failure')},
    receipt=>receipts.push(receipt))).rejects.toThrow('failure')
  expect(receipts.at(-1)?.status).toBe('failed')
  await scheduler.runStage('decode',undefined,undefined,async()=>{},receipt=>receipts.push(receipt))
  expect(receipts.at(-1)?.status).toBe('completed')
})

it('preserves unconfirmed termination over an earlier ordinary batch failure',async()=>{
  const fatal=new OptimStreamTerminationError(new Error('still running'))
  await expect(runOptimizationProbeBatch(['first','second'],async key=>{
    throw key==='first'?new Error('ordinary failure'):fatal
  })).rejects.toBe(fatal)
})

it('changes score capacity only at idle boundaries',async()=>{
  const scheduler=createOptimizationDeviceScheduler(2)
  scheduler.setScoreCapacity(1)
  expect(scheduler.scoreCapacity).toBe(1)
  let release!:()=>void
  const gate=new Promise<void>(resolve=>{release=resolve})
  const a=scheduler.runStage('score',undefined,undefined,()=>gate)
  expect(()=>scheduler.setScoreCapacity(2)).toThrow('idle boundary')
  release();await a
  scheduler.setScoreCapacity(2)
  expect(scheduler.scoreCapacity).toBe(2)
  expect(()=>scheduler.setScoreCapacity(3)).toThrow(RangeError)
})


it('finds the largest feasible nested context step when doubling would cross reserved windows', () => {
  const previous=[{startSeconds:2,durationSeconds:1},{startSeconds:7,durationSeconds:1}]
  const reserved=[{startSeconds:1.5,durationSeconds:.5},{startSeconds:3.5,durationSeconds:3.5}]
  const request={inputPath:'source.mkv',durationMs:10000,positions:[.25,.75],windowSeconds:2,refinement:{previous,reserved}}
  const result=planNextRefinedTuningWindows(request,.25)
  expect(result).toEqual([{startSeconds:2,durationSeconds:1.5},{startSeconds:7,durationSeconds:1.5}])
  expect(planNextRefinedTuningWindows({...request,refinement:{previous:result!,reserved}},.25)).toBeUndefined()
  expect(planNextRefinedTuningWindows({...request,refinement:{previous,reserved:[]}},.25)?.[0].durationSeconds).toBe(2)
  expect(planNextRefinedTuningWindows({...request,windowSeconds:1.1},.25)).toBeUndefined()
  expect(()=>planNextRefinedTuningWindows(request,0)).toThrow('positive planning resolution')
  const controller=new AbortController();controller.abort()
  expect(()=>planNextRefinedTuningWindows({...request,signal:controller.signal},.25)).toThrow()
})


it('expands a common temporal panel into the largest unobserved gap without touching reservations',()=>{
  const previous=[{startSeconds:1,durationSeconds:1},{startSeconds:8,durationSeconds:1}]
  const reserved=[{startSeconds:4,durationSeconds:1}]
  const request={inputPath:'source.mkv',durationMs:10000,positions:[.15,.85],windowSeconds:2,refinement:{previous,reserved}}
  expect(planExpandedTuningWindows(request)).toEqual([...previous,{startSeconds:6,durationSeconds:1}])
  expect(planExpandedTuningWindows({...request,refinement:{previous,reserved:[{startSeconds:0,durationSeconds:1},{startSeconds:2,durationSeconds:6},{startSeconds:9,durationSeconds:1}]}})).toBeUndefined()
  expect(planExpandedTuningWindows({...request,refinement:{previous,reserved:[{startSeconds:1.5,durationSeconds:1}]}})).toBeUndefined()
})

it('stratifies every finite panel slot with known positive inclusion probabilities',()=>{
  const features=[[0,0,0],[0,0,0],[0,0,0],[1,1,1]]
  const strata=stratifyContentPanel(features,2,size=>size-1)
  expect(strata.map(row=>row.selected)).toEqual([2,3])
  expect(strata.map(row=>row.inclusionProbability)).toEqual([1/3,1])
  expect(strata.flatMap(row=>row.members).sort((a,b)=>a-b)).toEqual([0,1,2,3])
  expect(()=>stratifyContentPanel(features,2,size=>size)).toThrow('Invalid uniform stratum draw')
  const tied=stratifyContentPanel(Array.from({length:4},()=>[0.5,0.5,0.5]),2,size=>size-1)
  expect(tied).toEqual([
    {medoid:1,members:[1],selected:1,inclusionProbability:1},
    {medoid:0,members:[0,2,3],selected:3,inclusionProbability:1/3},
  ])
})
it('rejects sparse sample plans and content representative coordinates',()=>{
  expect(()=>planMeasuredSampleWindows(10000,Array(2),1)).toThrow('Invalid measured sample window plan')
  expect(()=>resolveMeasuredSampleWindows(10000,[.25,.75],1,Array(2))).toThrow('Alternative tuning windows')
  const sparse=Array<number>(3)
  sparse[0]=.5
  expect(()=>selectContentRepresentatives([sparse],1)).toThrow('Invalid content representative panel')
  expect(()=>selectContentRepresentatives(Array(2),1)).toThrow('Invalid content representative panel')
})

it('does not award weighted quality to missing frame scores',()=>{
  const complete={sampledDurationSeconds:1,outputBytes:100,encodingDurationMs:1000,vmafScores:[90,90],cambiScores:[1,1],structuralVmafScores:[80,80]}
  const sparse=Array<number>(2)
  sparse[0]=90
  expect(summarizeStratifiedPanel([{...complete,vmafScores:sparse}],[1])).toBeUndefined()
  expect(summarizeStratifiedPanel([{...complete,cambiScores:sparse}],[1])).toBeUndefined()
  expect(summarizeStratifiedPanel([{...complete,structuralVmafScores:sparse}],[1])?.structural).toBeUndefined()
})

it('weights pooled frame quality, rate and effort without changing raw receipts',()=>{
  const samples=[{sampledDurationSeconds:1,outputBytes:100,encodingDurationMs:1000,vmafScores:[80],cambiScores:[1],structuralVmafScores:[70]},
    {sampledDurationSeconds:1,outputBytes:200,encodingDurationMs:2000,vmafScores:Array(20).fill(100),cambiScores:Array(20).fill(3),structuralVmafScores:Array(20).fill(90)}]
  const result=summarizeStratifiedPanel(samples,[1/3,1])!
  expect(result.estimatedPopulationSeconds).toBe(4)
  expect(result.vmafMean).toBe(85)
  expect(result.vmafP5).toBe(80)
  expect(result.videoBytesPerSecond).toBe(125)
  expect(result.encodeSecondsPerSampleSecond).toBe(1.25)
  expect(result.cambiMean).toBe(1.5)
  expect(result.structural).toEqual({vmafMean:75,vmafP5:70})
  expect(result.statisticalCoverage).toBe(false)
  expect(samples[0].outputBytes).toBe(100)
  expect(summarizeStratifiedPanel(samples,[0,1])).toBeUndefined()
  expect(summarizeStratifiedPanel(new Array(2),[1,1])).toBeUndefined()
  expect(summarizeStratifiedPanel(samples,new Array(2))).toBeUndefined()
  expect(summarizeStratifiedPanel([{...samples[0],screeningOnly:true},samples[1]],[1,1])).toBeUndefined()
})


it('bounds selected weighted tuning quality using exact prepared durations and optimistic missing scores',()=>{
  const sample=(sampleIndex:number,seconds:number,values:number[])=>({sampleIndex,sampledDurationSeconds:seconds,
    outputBytes:100,encodingDurationMs:1000,vmafScores:values,cambiScores:values.map(()=>1)})
  const first=sample(0,1,[70,71,72,73,74,75,...Array(18).fill(95)])
  const durations=[1,1,1], probabilities=[1/2,1,1/6]
  expect(selectedPanelPrimaryUpperBound([first],durations,probabilities)?.vmafP5).toBe(75)
  const completed=[first,sample(1,1,[98]),sample(2,1,[99])]
  const aggregate=summarizeStratifiedPanel(completed,probabilities)!
  const bound=selectedPanelPrimaryUpperBound(completed,durations,probabilities)!
  expect(bound.vmafMean).toBeCloseTo(aggregate.vmafMean,12)
  expect(bound.vmafP5).toBe(aggregate.vmafP5)
  expect(selectedPanelPrimaryUpperBound([sample(0,1,[10])],[1,19],[1,1])?.vmafP5).toBe(100)
  expect(selectedPanelPrimaryUpperBound([sample(0,1,[10])],[1,20],[1,1])?.vmafP5).toBe(100)
  expect(selectedPanelPrimaryUpperBound([sample(0,2,[10])],[2,18],[1,1])?.vmafP5).toBe(10)
  expect(selectedPanelPrimaryUpperBound([first],[2,1,1],probabilities)).toBeUndefined()
  expect(selectedPanelPrimaryUpperBound([first],durations,[1,0,1])).toBeUndefined()
  expect(selectedPanelPrimaryUpperBound([{...first,vmafScores:[NaN]}],durations,probabilities)).toBeUndefined()
  expect(selectedPanelPrimaryUpperBound([{...first,sampleIndex:1}],durations,probabilities)).toBeUndefined()
})

it('bounds only the declared planned-duration finite panel at every observed prefix',()=>{
  const windows=[{startSeconds:0,durationSeconds:1},{startSeconds:2,durationSeconds:2},{startSeconds:5,durationSeconds:1}]
  const sample=(values:number[],bytes:number,seconds:number,structuralVmafScores=values)=>({sampledDurationSeconds:seconds,outputBytes:bytes,
    encodingDurationMs:1000,vmafScores:values,cambiScores:values.map(()=>1),structuralVmafScores})
  const rows=[sample([80,100],100,1.01),sample([90],200,2.02),sample([10,100],300,1.01)]
  const first=summarizeStratifiedPanel([rows[1]],[1/3],{candidateWindows:windows,selected:[1],windows:[windows[1]],complete:true})!
  const bounds=first.finitePanelBounds!
  expect(bounds).toMatchObject({target:'declared-finite-panel-planned-duration',status:'bounded',statisticalCoverage:false,
    populationSlots:3,observedSlots:1,populationSeconds:4,observedSeconds:2,primary:{mean:[45,95],p5:[0,90]},
    sampleBytesPerPlannedSecond:{lower:50,upper:null}})
  // Actual decoded durations and the existing weighted point estimate are not relabeled planned-slot evidence.
  expect(first.estimatedPopulationSeconds).toBeCloseTo(6.06)
  const second=summarizeStratifiedPanel([rows[1],rows[0]],[1,1],{candidateWindows:windows,selected:[1,0],windows:[windows[1],windows[0]],complete:true})!.finitePanelBounds!
  expect(second).toMatchObject({populationSlots:3,observedSlots:2,observedSeconds:3,primary:{mean:[67.5,92.5],p5:[0,80]},
    sampleBytesPerPlannedSecond:{lower:75,upper:null}})
  const census=summarizeStratifiedPanel(rows,[1,1,1],{candidateWindows:windows,selected:[0,1,2],windows,complete:true})!.finitePanelBounds!
  expect(census).toMatchObject({populationSlots:3,observedSlots:3,observedSeconds:4,primary:{mean:[81.25,81.25],p5:[10,10]},
    sampleBytesPerPlannedSecond:{lower:150,upper:150}})
  expect([bounds,second,census].every(isFinitePanelBounds)).toBe(true)
  expect(isFinitePanelBounds({...bounds,sampleBytesPerPlannedSecond:{lower:50,upper:100}})).toBe(false)
  expect(isFinitePanelBounds({...bounds,primary:{mean:[95,45],p5:[0,100]}})).toBe(false)
  expect(isFinitePanelBounds({...census,primary:{mean:[0,100],p5:[10,10]}})).toBe(false)
  expect(summarizeStratifiedPanel([rows[0]],[1/3],{candidateWindows:windows,selected:[0],windows:[windows[1]],complete:true})!.finitePanelBounds)
    .toMatchObject({status:'unavailable',reason:'unverified-frozen-geometry'})
  expect(summarizeStratifiedPanel([rows[0]],[1/3],{candidateWindows:windows,selected:[0],windows:[windows[0]],complete:false})!.finitePanelBounds)
    .toMatchObject({status:'unavailable',reason:'incomplete-sample'})
  expect(summarizeStratifiedPanel([rows[0]],[1/3])!.finitePanelBounds).toBeUndefined()
})

it('compares aligned pooled denoised output independently of window percentiles',async()=>{
  const {comparePooledStructuralOutput}=await import('@main/services/MeasuredOptimizationService')
  const approved={frames:100,vmafMean:95,vmafP5:91}
  expect(comparePooledStructuralOutput(approved,{...approved,vmafMean:96})).toBe('review')
  expect(comparePooledStructuralOutput(approved,{...approved,vmafP5:90})).toBe('review')
  expect(comparePooledStructuralOutput(approved,{...approved,vmafMean:94})).toBe('review')
  expect(comparePooledStructuralOutput(approved,{...approved,frames:99})).toBe('unavailable')
  expect(comparePooledStructuralOutput(approved,undefined)).toBe('unavailable')
  expect(comparePooledStructuralOutput(approved,{...approved,vmafP5:NaN})).toBe('unavailable')
})

it('pooled progressive evidence has an order-bound response identity and distinct grain window indices',async()=>{
  const {poolProgressiveAuditCandidate}=await import('@main/services/MeasuredOptimizationService')
  const metricBasis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',vmafMaximum:100,qualityContract:'uncalibrated',
    colorEvidence:'embedded',rangeEvidence:'embedded'} as const
  const make=(score:number)=>{
    const candidate={encoder:'x265',preset:'medium',quality:22,metricBasis,outputBytes:100,
      sampledDurationSeconds:1,encodingDurationMs:100,vmafMean:score,vmafP5:score,cambiMean:1,
      incompleteMeasurement:false,grainDiagnostics:[{sampleIndex:0,source:{status:'measured' as const,
        sourceRemoved:{frames:1,bitDepth:8 as const,normalizedRms:{y:.01,u:.01,v:.01}}},
        structural:{frames:1,vmafMean:score,vmafP5:score,cambiMean:1},acceptanceEvaluated:false as const}]}
    return {candidate,sample:{...candidate,sampleIndex:0,samplePath:'unused',vmafScores:[score],cambiScores:[1],
      structuralVmafScores:[score],sourceSelfVmaf:100,sourceCambiMean:1,
      grainDiagnostic:candidate.grainDiagnostics[0]}}
  }
  const a=make(90),b=make(92)
  const pooled=poolProgressiveAuditCandidate([a,b])
  expect(pooled?.sampleResponseFingerprint).toMatch(/^[a-f0-9]{64}$/)
  expect(pooled?.sampleResponseFingerprint).toBe(poolProgressiveAuditCandidate([a,b])?.sampleResponseFingerprint)
  expect(pooled?.sampleResponseFingerprint).not.toBe(poolProgressiveAuditCandidate([b,a])?.sampleResponseFingerprint)
  expect(pooled?.grainDiagnostics?.map(row=>row.sampleIndex)).toEqual([0,1])
  expect(a.candidate.grainDiagnostics[0].sampleIndex).toBe(0)
})

it('streams >4 MiB of frame diagnostics without changing timestamp, color, checksum and grain evidence', () => {
  const inspection = createShowinfoInspection('test',true)
  const prefix = '[Parsed_showinfo_0] '
  inspection.consume(prefix+'config in time_base: 1/24, frame_rate: 24/1\n')
  for(let n=0;n<1_152;n++){
    const row = prefix+`n: ${n} pts: ${n} pts_time: ${n/24} duration_time: ${1/24} fmt:yuv420p s:256x144 checksum:1234abcd\r\n` +
      prefix+'color_range:tv color_space:bt709 color_primaries:bt709 color_trc:bt709\r\n' +
      prefix+'side data - User Data Unregistered '+ 'a'.repeat(5_000)+'\r\n'
    inspection.consume(Buffer.from(row.slice(0,70)))
    inspection.consume(Buffer.from(row.slice(70)))
  }
  inspection.consume(prefix+'side data - film grain parameters: type av1')
  expect(inspection.finish()).toMatchObject({frames:1152,durationSeconds:48,timestampPrecisionSeconds:1/24,
    width:256,height:144,pixelFormat:'yuv420p',colorRange:'tv',colorSpace:'bt709',
    signalledGrainFrames:1,grainObservation:{observedAv1GrainSideDataRecords:1,frameChecksums:Array(1152).fill('1234ABCD')}})
  const oversized=createShowinfoInspection('test')
  expect(()=>{oversized.consume('a'.repeat(100*1024));oversized.consume('a'.repeat(40*1024))}).toThrow(/diagnostic line exceeded/)
})

it('honors one explicitly budgeted media lifetime without a hidden per-child cap', async () => {
  const timeout = vi.spyOn(AbortSignal, 'timeout')
  try {
    const signal = createMediaProcessDeadlineSignal(4000)
    const result = await runOptimStreamMediaProcess(process.execPath, ['-e', "setTimeout(()=>console.log('finished'), 50)"], signal)
    expect(result.stdout.trim()).toBe('finished')
    expect(timeout.mock.calls.map(([ms]) => ms)).toEqual([4000])
    const parent = new AbortController()
    const explicit = createMediaProcessDeadlineSignal(4000, parent.signal)
    const stopped = new Error('caller cancelled')
    const pending = runOptimStreamMediaProcess(process.execPath, ['-e', "setInterval(()=>{},100)"], explicit)
    setTimeout(() => parent.abort(stopped), 100)
    await expect(pending).rejects.toBe(stopped)
    expect(timeout.mock.calls.map(([ms]) => ms)).toEqual([4000, 4000])
    const cancellationOnly = new AbortController()
    await runOptimStreamMediaProcess(process.execPath, ['-e', "console.log('finished')"], cancellationOnly.signal)
    expect(timeout.mock.calls.map(([ms]) => ms)).toEqual([4000, 4000, 30 * 60 * 1000])
  } finally { timeout.mockRestore() }
})

it('an explicit deadline still bounds real progressing and stalled child processes', async () => {
  const signal = createMediaProcessDeadlineSignal(1200)
  const pending = runOptimStreamMediaProcess(process.execPath,
    ['-e', "let n=0;setInterval(()=>console.log('frame='+ ++n),40)"], signal, undefined,
    { inactivityTimeoutMs: 1000, onStdout: createFfmpegProgressReader() })
  await expect(pending).rejects.toBeInstanceOf(DOMException)
  expect(signal.aborted).toBe(true)
  const generous = createMediaProcessDeadlineSignal(4000)
  await expect(runOptimStreamMediaProcess(process.execPath,
    ['-e', "setInterval(()=>console.log('frame=1\\nprogress=continue'),40)"], generous, undefined,
    { inactivityTimeoutMs: 500, onStdout: createFfmpegProgressReader() })).rejects.toThrow(/stopped advancing/)
  expect(generous.aborted).toBe(false)
})
it('accepts advancing FFmpeg progress across chunks, not repeated status', async () => {
  let progress = 0
  const read = createFfmpegProgressReader(() => progress++)
  let heartbeats = 0
  const beat = () => heartbeats++
  read(Buffer.from('fra'), beat)
  expect(heartbeats).toBe(0)
  read(Buffer.from('me=1\r\nframe=1\nout_time_us=40000\nprogress=continue\n'), beat)
  expect(heartbeats).toBe(2)
  expect(progress).toBe(1)
  read(Buffer.from('frame=0\nout_time_us=40000\nframe=2.5\nprogress=continue\n'), beat)
  expect(heartbeats).toBe(2)
  expect(progress).toBe(2)
  await expect(runOptimStreamMediaProcess(process.execPath,
    ['-e', "let n=0;const t=setInterval(()=>{console.log('frame='+ ++n);if(n===15)clearInterval(t)},60)"],
    undefined, undefined, { inactivityTimeoutMs: 500, onStdout: createFfmpegProgressReader() })).resolves.toBeDefined()
})

it('monitors scoring and strict decode through the existing runner without changing evidence channels', async () => {
  const failure = new Error('process boundary reached; no media started')
  const calls: { args:string[]; progress?:'ffmpeg'; hasDiagnostics:boolean }[] = []
  const runner = { run: async (_binary:string,args:string[],_signal?:AbortSignal,_cwd?:string,
    diagnostics?: (chunk:Buffer)=>void,progress?:'ffmpeg'):Promise<string> => {
      calls.push({ args, progress, hasDiagnostics:diagnostics !== undefined })
      throw failure
    } }
  const service = new MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg' }, runner)
  const window = { startSeconds:0,durationSeconds:1 }
  await expect(service['inspectWindow']('ffmpeg','source.mkv',window,undefined,undefined,[],false,true)).rejects.toBe(failure)
  await expect(service['inspectWindow']('ffmpeg','source.mkv',window)).rejects.toBe(failure)
  for (const scorer of [new FfmpegFrameMetricScorer(runner),new VmafxFrameMetricScorer(runner,'cuda','configured-scorer')]) {
    await expect(scorer.score({ binary:'ffmpeg',distortedPath:'encoded.mkv',referencePath:'reference.mkv',
      logPath:'metric.json',expectedFrames:2,window,referenceInputArgs:[],distortedInputArgs:[],
      metric:{model:SDR_VMAF_V1_MODEL,cambiEncoding:{width:1920,height:1080,bitDepth:8}} })).rejects.toBe(failure)
  }
  expect(calls.map(({args,progress,hasDiagnostics})=>({ flags:args.slice(0,4),progress,hasDiagnostics }))).toEqual([
    {flags:['-nostdin','-nostats','-progress','pipe:1'],progress:'ffmpeg',hasDiagnostics:true},
    {flags:['-hide_banner','-nostats','-v','info'],progress:undefined,hasDiagnostics:true},
    {flags:['-nostdin','-nostats','-progress','pipe:1'],progress:'ffmpeg',hasDiagnostics:false},
    {flags:['-nostdin','-nostats','-progress','pipe:1'],progress:'ffmpeg',hasDiagnostics:false},
  ])
})

it('preserves the ordinary media cap and error tail when native diagnostics stream', async () => {
  const payload = '0123456789'.repeat(524289) + ' café final diagnostic'
  const child = ['-e', "process.stderr.write('0123456789'.repeat(524289) + ' café final diagnostic', () => { process.exitCode = 23 })"]
  await expect(runOptimStreamMediaProcess(process.execPath,child)).rejects.toThrow(/exceeded 4 MiB/)
  let chunks = 0
  const error = await runOptimStreamMediaProcess(process.execPath,child,undefined,undefined,
    {onStderr:chunk=>{chunks+=chunk.length},stderrTailBytes:64}).catch(error=>error)
  expect(error).toBeInstanceOf(MediaProcessExitError)
  expect(error).toMatchObject({code:23,stderr:expect.stringMatching(/final diagnostic$/)})
  expect(error.stderr).toBe(Buffer.from(payload).subarray(-64).toString())
  expect(chunks).toBe(Buffer.byteLength(payload))
  const partial = await runOptimStreamMediaProcess(process.execPath,
    ['-e', "process.stderr.write('café')"], undefined, undefined, {stderrTailBytes:64})
  expect(partial.stderr).toBe('café')
  const rotated = await runOptimStreamMediaProcess(process.execPath,
    ['-e', "const rows=['0123456789','abcdefghij','klmnopqrst']; let i=0; const t=setInterval(()=>{process.stderr.write(rows[i++]); if(i===rows.length)clearInterval(t)},20)"],
    undefined, undefined, {stderrTailBytes:16})
  expect(rotated.stderr).toBe('efghijklmnopqrst')
})

it('parses decoder listing fixtures without implying native decoder availability or bitstream qualification', async () => {
  const { parseFfmpegVideoDecoderCodecs, requireFfmpegVideoDecoders } = await import('@main/services/transcoding/FfmpegFilterCapabilities')
  const hevcOnly = 'Decoders:\n V..... hevc HEVC (High Efficiency Video Coding)\n A..... av1 Audio decoy\n'
  const mixed = hevcOnly + ' V....D libdav1d dav1d AV1 decoder (codec av1)\n'
  const { NATIVE_SCORING_REFERENCE_CODEC } = await import('@main/services/MeasuredOptimizationService')
  const bridge = ' V..... ffv1 FFV1 lossless reference decoder\n'
  expect(() => requireFfmpegVideoDecoders(hevcOnly + bridge, [NATIVE_SCORING_REFERENCE_CODEC, 'hevc'])).not.toThrow()
  expect(() => requireFfmpegVideoDecoders(hevcOnly, [NATIVE_SCORING_REFERENCE_CODEC, 'hevc'])).toThrow('ffv1')
  expect(() => requireFfmpegVideoDecoders(bridge, [NATIVE_SCORING_REFERENCE_CODEC, 'hevc'])).toThrow('hevc')
  expect(() => requireFfmpegVideoDecoders(hevcOnly + bridge, ['mpeg4'])).toThrow('mpeg4')

  expect([...parseFfmpegVideoDecoderCodecs(hevcOnly)]).toEqual(['hevc'])
  expect(() => requireFfmpegVideoDecoders(hevcOnly, ['hevc', 'av1'])).toThrow('av1')
  expect(() => requireFfmpegVideoDecoders(mixed, ['hevc', 'av1'])).not.toThrow()
  const misleading = hevcOnly + ' V..... other Decoder mentioning av1 but not declaring it\n'
  expect(() => requireFfmpegVideoDecoders(misleading, ['av1'])).toThrow('av1')
  const run = vi.fn().mockResolvedValueOnce(hevcOnly).mockResolvedValueOnce(mixed)
  const scorer = new VmafxFrameMetricScorer({ run }, 'cuda', 'configured-scorer')
  const signal = new AbortController().signal
  await expect(scorer.requireVideoDecoders('stock-encoder', ['hevc', 'av1'], signal)).rejects.toThrow('av1')
  await expect(scorer.requireVideoDecoders('stock-encoder', ['hevc', 'av1'], signal)).resolves.toBeUndefined()
  expect(run.mock.calls).toEqual([
    ['configured-scorer', ['-hide_banner', '-decoders'], signal],
    ['configured-scorer', ['-hide_banner', '-decoders'], signal],
  ])
})

it.skipIf(!process.env.OPTIMSTREAM_VMAFX_FFMPEG || process.env.OPTIMSTREAM_VMAFX_BACKEND !== 'cuda')
  ('checks decoder availability from the configured native VMAFx binary', async () => {
    const { NATIVE_SCORING_REFERENCE_CODEC } = await import('@main/services/MeasuredOptimizationService')
    const runner = new ChildProcessMeasurementRunner()
    const scorer = new VmafxFrameMetricScorer(runner, 'cuda', process.env.OPTIMSTREAM_VMAFX_FFMPEG!)
    await expect(scorer.requireVideoDecoders('ffmpeg', [NATIVE_SCORING_REFERENCE_CODEC, 'hevc', 'av1'],
      new AbortController().signal)).resolves.toBeUndefined()
  })


it('uses one no-padding SDR active geometry and leaves native HDR model conversion intact',()=>{
  const basic={frames:2,timestamps:[0,1],timestampPrecisionSeconds:0.01,width:640,height:480,pixelFormat:'yuv420p',sampleAspectRatio:'1/1'}
  const b=resolveOptimizationMetricBasis(basic)
  expect(fullWindowScorer(b,basic,basic).scaling).toBe('scale=1440:1080:flags=lanczos:reset_sar=1')
  const tagged={...basic,colorTransfer:'bt709',colorPrimaries:'bt709',colorSpace:'bt709',colorRange:'tv'}
  expect(fullWindowScorer(resolveOptimizationMetricBasis(tagged),tagged,tagged)).toEqual(fullWindowScorer(b,basic,basic))
  const native={...tagged,width:1920,height:1080}
  expect(fullWindowScorer(resolveOptimizationMetricBasis(native),native,native).scaling).toBeUndefined()
  const four={...native,width:3840,height:2160}
  expect(fullWindowScorer(resolveOptimizationMetricBasis(four),four,four)).toMatchObject({model:'vmaf_v1.0.16_1d5h_2160'})
  expect(fullWindowScorer(resolveOptimizationMetricBasis(four),four,four).scaling).toBeUndefined()
  const hdr={...four,pixelFormat:'yuv420p10le',colorTransfer:'smpte2084',colorPrimaries:'bt2020',colorSpace:'bt2020nc'}
  expect(fullWindowScorer(resolveOptimizationMetricBasis(hdr),hdr,hdr)).toEqual({model:'hdr_vmaf_v1.1.8_1d5h_2160',cambiEncoding:{width:3840,height:2160,bitDepth:10}})
  expect(()=>fullWindowScorer(b,native,native)).toThrow(/geometry differs/)
  expect(()=>verifySampleFrameAlignment(tagged,{...tagged,sampleAspectRatio:'4/3'})).toThrow(/aspect ratio/)
})


it('binds actual CAMBI source-self and candidate encode metadata before display scaling',()=>{
  const source={frames:2,timestamps:[0,.04],timestampPrecisionSeconds:.001,width:640,height:480,pixelFormat:'yuv420p',sampleAspectRatio:'1/1'}
  const basis=resolveOptimizationMetricBasis(source)
  const self=fullWindowScorer(basis,source,source)
  const candidate=fullWindowScorer(basis,source,{...source,pixelFormat:'yuv420p10le'})
  expect(self.scaling).toEqual(candidate.scaling)
  expect(self.cambiEncoding).toEqual({width:640,height:480,bitDepth:8})
  expect(candidate.cambiEncoding).toEqual({width:640,height:480,bitDepth:10})
  expect(()=>fullWindowScorer(basis,source,{...source,pixelFormat:undefined})).toThrow(/CAMBI/)
  expect(()=>fullWindowScorer(basis,source,{...source,width:0})).toThrow(/CAMBI/)
})

it('ordinary VMAFx score partition consumes one scheduler lease and preserves both results',async()=>{
  const scorer = new VmafxFrameMetricScorer({run:vi.fn()},'cuda')
  const raw={binary:'ffmpeg',distortedPath:'candidate',referencePath:'reference',logPath:'raw.json',expectedFrames:2,
    window:{startSeconds:0,durationSeconds:1},referenceInputArgs:[],distortedInputArgs:[],metric:{model:SDR_VMAF_V1_MODEL,cambiEncoding:{width:1920,height:1080,bitDepth:8 as const}}}
  const structural={...raw,logPath:'structural.json',referenceFilter:GRAIN_REMOVAL_FILTER,distortedFilter:GRAIN_REMOVAL_FILTER}
  const scores=[{vmafScores:[99,98],cambiScores:[1,2]},{vmafScores:[97,96],cambiScores:[3,4]}]
  const dispatch=vi.spyOn(scorer,'scoreMany').mockImplementation(async requests=>requests.map(r=>r.logPath==='raw.json'?scores[0]:scores[1]))
  const timings: import('@main/services/OptimizationEngine').OptimizationStageTiming[]=[]
  const identity='exact-measurement-workload',demand={identity,deviceId:'GPU-a',privateBytes:30,residentBytes:20,videoBytes:10}
  const admitted=createOptimizationDeviceScheduler(1,async()=>({status:'available',demand,headroom:{deviceId:'GPU-a',commitBytes:30,physicalBytes:20,videoBytes:10}}))
  const measure=(scheduler:ReturnType<typeof createOptimizationDeviceScheduler>)=>scheduler.runScoringBatch(identity,undefined,a=>scorer.scorePartitioned([raw,structural],a.capacity),t=>timings.push(t))
  expect(await measure(admitted)).toEqual(scores);expect(dispatch).toHaveBeenCalledExactlyOnceWith([raw,structural]);expect(timings[0].scoringBatch).toEqual({capacity:2,reason:'measured-headroom-admitted'})
  dispatch.mockClear();expect(await measure(createOptimizationDeviceScheduler())).toEqual(scores);expect(dispatch.mock.calls.map(c=>c[0])).toEqual([[raw],[structural]])
  expect(timings[1].scoringBatch).toEqual({capacity:1,reason:'resource-owner-unavailable'})
  const insufficient=createOptimizationDeviceScheduler(1,async()=>({status:'available',demand,headroom:{deviceId:'GPU-a',commitBytes:29,physicalBytes:20,videoBytes:10}}))
  dispatch.mockClear();expect(await measure(insufficient)).toEqual(scores);expect(dispatch).toHaveBeenCalledTimes(2);expect(timings[2].scoringBatch?.reason).toBe('insufficient-measured-headroom')
  const mismatched=createOptimizationDeviceScheduler(1,async()=>({status:'available',demand:{...demand,identity:'other'},headroom:{deviceId:'GPU-a',commitBytes:300,physicalBytes:200,videoBytes:100}}))
  dispatch.mockClear();expect(await measure(mismatched)).toEqual(scores);expect(dispatch).toHaveBeenCalledTimes(2);expect(timings[3].scoringBatch?.reason).toBe('unqualified-demand-or-headroom')
  dispatch.mockRejectedValueOnce(new Error('metric failure'));await expect(measure(admitted)).rejects.toThrow('metric failure')
  expect(await admitted.runStage('decode',undefined,undefined,async()=>42)).toBe(42)
})
