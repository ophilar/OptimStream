import { describe, expect, it } from 'vitest'
import { normalize } from 'node:path'
import type { FileAnalysisResult } from '@main/services/MediaFileAnalyzer'
import type { TranscodeOptions } from '@main/services/transcoding/types'
import { TranscodeCommandFactory } from '@main/services/transcoding/TranscodeCommandFactory'
import {
  GRAIN_REMOVAL_FILTER, grainReferenceFilter, grainRemovalInputArgs, grainRemovalVideoFilter,
  supportsGrainPolicyEncoder, type ResolvedGrainRemoval,
} from '@main/services/transcoding/GrainPolicy'
import { buildMeasuredCandidateArgs } from '@main/services/transcoding/MeasuredSampleEncoder'
import { resolveMeasuredSampleEncoding } from '@main/services/MeasuredOptimizationService'
import { candidateEncodingKey } from '@main/services/MeasuredOptimizationPolicy'

const source: FileAnalysisResult = {
  success: true, filePath: 'source.mkv', durationMs: 1000, fileSizeBytes: 100000,
  video: { index: 0, codec: 'hevc', width: 256, height: 256, bitDepth: 10, pixelFormat: 'yuv420p10le', hdrFormat: 'SDR' },
  audioTracks: [], subtitleTracks: [],
}
const transform: ResolvedGrainRemoval = {
  backend: 'vulkan-nlmeans', gpuId: 'win-d3d11-10de-2c05',
  strength: 1, patchSize: 7, researchSize: 15, parallelism: 8,
  deviceName: 'NVIDIA GeForce RTX 5070 Ti', vendorId: '10de', deviceId: '2c05',
  deviceUuid: '5c3cf2cc-aa8c-195c-2f32-6bf986534fd5', driverVersion: '621.47.0.0',
  pixelFormat: 'yuv420p10le', ffmpegFingerprint: 'a'.repeat(64),
}
const software: TranscodeOptions = {
  targetCodec: 'hevc', encoder: 'x265', preset: 'medium', crf: 24, measuredBitDepth: 10,
  optimizationMode: 'transcode', grainPolicy: 'remove', grainRemoval: transform,
}
const nvidia: TranscodeOptions = {
  ...software, encoder: 'nvenc_h265', preset: 'p4',
  useGpu: true, gpuId: transform.gpuId,
  gpuDeviceSelector: { kind: 'directx', vendorId: transform.vendorId, deviceId: transform.deviceId, index: 0 },
}
const filter = (args: string[]) => args[args.indexOf('-vf') + 1]

describe('explicit Vulkan creative grain removal', () => {
  it('keeps the native stock filter separate from the existing scorer wavelet transform', () => {
    expect(grainReferenceFilter(software)).toBeUndefined()
    expect(grainReferenceFilter({ grainPolicy: 'remove' })).toBe(GRAIN_REMOVAL_FILTER)
    expect(grainReferenceFilter({ grainPolicy: 'preserve' })).toBeUndefined()
    const args = TranscodeCommandFactory.buildMeasuredCandidateTemplate(software, source, '.mkv')
    expect(args.slice(args.indexOf('-i') - 4, args.indexOf('-i'))).toEqual(grainRemovalInputArgs(transform))
    expect(filter(args)).toBe(grainRemovalVideoFilter(transform))
    expect(filter(args)).not.toContain(GRAIN_REMOVAL_FILTER)
    expect(args[args.indexOf('-pix_fmt') + 1]).toBe('yuv420p10le')
    const sample = buildMeasuredCandidateArgs(args, 'C:/source.mkv', 'sample.mkv', { startSeconds: 0, durationSeconds: 1 })
    expect(filter(sample)).toBe('trim=duration=1,setpts=PTS-STARTPTS,' + filter(args))
    expect(sample.slice(sample.indexOf('-i') - 6, sample.indexOf('-i'))).toEqual([...grainRemovalInputArgs(transform), '-ss', '0'])
    const fullRange = TranscodeCommandFactory.buildMeasuredCandidateTemplate(software, { ...source, video: { ...source.video!, colorRange: 'pc' } }, '.mkv')
    expect(fullRange[fullRange.indexOf('-color_range') + 1]).toBe('pc')
  })
  it.runIf(process.platform === 'win32')('selects the verified same-device Vulkan to CUDA NVENC upload instead of conflicting D3D11 upload', () => {
    const args = TranscodeCommandFactory.buildMeasuredCandidateTemplate(nvidia, source, '.mkv')
    expect(args.filter(arg => arg === '-filter_hw_device')).toHaveLength(1)
    expect(args.filter(arg => arg === '-init_hw_device')).toHaveLength(1)
    expect(args).not.toContain('d3d11va=selected,vendor_id=0x10de,device_id=0x2c05')
    expect(args.slice(args.indexOf('-i') - 4, args.indexOf('-i'))).toEqual(grainRemovalInputArgs(transform))
    expect(filter(args)).toBe(grainRemovalVideoFilter(transform) + ',format=p010le,hwupload=derive_device=cuda')
    expect(args[args.indexOf('-c:v') + 1]).toBe('hevc_nvenc')
    expect(filter(buildMeasuredCandidateArgs(args, 'C:/source.mkv', 'sample.mkv', { startSeconds: 0, durationSeconds: 1 }))).toBe('trim=duration=1,setpts=PTS-STARTPTS,' + filter(args))
  })
  it('encodes explicit GPU removal from its verified reference without repeating the transform or changing preserve/CPU inputs', () => {
    const window = { startSeconds: 132, durationSeconds: 1 }
    const inputPath = 'C:/original.mkv', reference = 'C:/prepared.mkv'
    const candidate = { encoder: 'x265', preset: 'medium', quality: 24, measuredBitDepth: 10 as const,
      ffmpegArgs: TranscodeCommandFactory.buildMeasuredCandidateTemplate(software, source, '.mkv') }
    const prepared = TranscodeCommandFactory.buildMeasuredAdmissionTemplate(software, source, true)
    const request = { inputPath, grainRemoval: transform, preparedInputTemplates: new Map([[candidateEncodingKey(candidate), prepared]]) }
    const selected = resolveMeasuredSampleEncoding(request, candidate, window, reference)
    expect(selected.inputPath).toBe(reference)
    expect(selected.window).toEqual({ startSeconds: 0, durationSeconds: 1 })
    const args = buildMeasuredCandidateArgs(selected.template, selected.inputPath, 'sample.mkv', selected.window)
    expect(args[args.indexOf('-i') + 1]).toBe(normalize(reference))
    expect(args[args.indexOf('-ss') + 1]).toBe('0')
    expect(filter(args)).toBe('trim=duration=1,setpts=PTS-STARTPTS')
    expect(args.join(' ')).not.toContain('nlmeans_vulkan')
    expect(candidate.ffmpegArgs.join(' ').split('nlmeans_vulkan')).toHaveLength(2)
    expect(() => resolveMeasuredSampleEncoding(request, candidate, window)).toThrow(/verified prepared-input/)
    expect(() => resolveMeasuredSampleEncoding({ ...request, preparedInputTemplates: new Map() }, candidate, window, reference)).toThrow(/verified prepared-input/)
    for (const opts of [{ ...software, grainPolicy: 'preserve' as const, grainRemoval: undefined },
      { ...software, grainRemoval: undefined }]) {
      const unchanged = { ...candidate, ffmpegArgs: TranscodeCommandFactory.buildMeasuredCandidateTemplate(opts, source, '.mkv') }
      expect(resolveMeasuredSampleEncoding({ inputPath }, unchanged, window, reference)).toEqual({
        inputPath, window, template: unchanged.ffmpegArgs })
    }
  })
  it.runIf(process.platform === 'win32')('prepared NVENC input retains the full command device, format and encoder controls without repeating creative filtering', () => {
    const full = TranscodeCommandFactory.buildMeasuredAdmissionTemplate(nvidia, source)
    const prepared = TranscodeCommandFactory.buildMeasuredAdmissionTemplate(nvidia, source, true)
    expect(filter(prepared)).toBe('format=p010le,hwupload=derive_device=cuda')
    expect(prepared).toEqual(full.map((arg, index) => index === full.indexOf('-vf') + 1
      ? 'format=p010le,hwupload=derive_device=cuda' : arg))
  })
  it('does not implicitly change encoder or denoiser when the selected GPU route is unavailable', () => {
    expect(supportsGrainPolicyEncoder('qsv_h265', 'remove', transform, 'intel')).toBe(false)
    expect(supportsGrainPolicyEncoder('nvenc_h265', 'remove', transform, 'other')).toBe(false)
    expect(supportsGrainPolicyEncoder('nvenc_h265', 'remove', transform, transform.gpuId)).toBe(true)
    expect(supportsGrainPolicyEncoder('x265', 'remove', transform)).toBe(true)
    expect(() => TranscodeCommandFactory.buildMeasuredCandidateTemplate({ ...software, grainPolicy: 'preserve' }, source, '.mkv')).toThrow(/requires the remove grain policy/)
    expect(() => TranscodeCommandFactory.buildMeasuredCandidateTemplate(software, { ...source, video: { ...source.video!, pixelFormat: 'yuv420p' } }, '.mkv')).toThrow(/native pixel format/)
    const wavelet = TranscodeCommandFactory.buildMeasuredCandidateTemplate({ ...software, grainRemoval: undefined }, source, '.mkv')
    expect(filter(wavelet)).toBe(GRAIN_REMOVAL_FILTER)
    expect(wavelet).not.toContain('-filter_hw_device')
  })
})
