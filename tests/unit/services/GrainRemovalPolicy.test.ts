import { describe, expect, it } from 'vitest'
import type { FileAnalysisResult } from '@main/services/MediaFileAnalyzer'
import type { TranscodeOptions } from '@main/services/transcoding/types'
import { TranscodeCommandFactory } from '@main/services/transcoding/TranscodeCommandFactory'
import { GRAIN_REMOVAL_FILTER, grainReferenceFilter, supportsGrainPolicyEncoder } from '@main/services/transcoding/GrainPolicy'
import { buildMeasuredCandidateArgs } from '@main/services/transcoding/MeasuredSampleEncoder'

const source: FileAnalysisResult = {
  success: true, filePath: 'source.mkv', durationMs: 1000, fileSizeBytes: 100000,
  video: { index: 0, codec: 'hevc', width: 256, height: 256, bitDepth: 10, pixelFormat: 'yuv420p10le', hdrFormat: 'SDR' },
  audioTracks: [], subtitleTracks: [],
}
const software: TranscodeOptions = {
  targetCodec: 'hevc', encoder: 'x265', preset: 'medium', crf: 24, measuredBitDepth: 10,
  optimizationMode: 'transcode', grainPolicy: 'remove',
}
const nvidia: TranscodeOptions = {
  ...software, encoder: 'nvenc_h265', preset: 'p4', useGpu: true, gpuId: 'win-d3d11-10de-2c05',
  gpuDeviceSelector: { kind: 'directx', vendorId: '10de', deviceId: '2c05', index: 0 },
}
const filter = (args: string[]) => args[args.indexOf('-vf') + 1]

describe('CPU wavelet grain removal', () => {
  it('uses the same filter for reference and candidate, preserves native depth and full range', () => {
    expect(grainReferenceFilter(software)).toBe(GRAIN_REMOVAL_FILTER)
    expect(grainReferenceFilter({ grainPolicy: 'preserve' })).toBeUndefined()
    const args = TranscodeCommandFactory.buildMeasuredCandidateTemplate(software, source, '.mkv')
    expect(filter(args)).toBe(GRAIN_REMOVAL_FILTER)
    expect(args[args.indexOf('-pix_fmt') + 1]).toBe('yuv420p10le')
    const sample = buildMeasuredCandidateArgs(args, 'C:/source.mkv', 'sample.mkv', { startSeconds: 0, durationSeconds: 1 })
    expect(filter(sample)).toBe('trim=duration=1,setpts=PTS-STARTPTS,' + GRAIN_REMOVAL_FILTER)
    const prepared = buildMeasuredCandidateArgs(args, 'ignored.mkv', 'prepared-sample.mkv', { startSeconds: 0, durationSeconds: 1 }, { path: 'C:/prepared/reference.mkv', appliedFilter: GRAIN_REMOVAL_FILTER })
    expect(prepared).not.toContain('-ss')
    expect(prepared[prepared.indexOf('-i') + 1]).toBe('C:\\prepared\\reference.mkv')
    expect(filter(prepared)).toBe('trim=duration=1,setpts=PTS-STARTPTS')
    expect(() => buildMeasuredCandidateArgs(args, 'ignored.mkv', 'sample.mkv', { startSeconds: 1, durationSeconds: 1 }, { path: 'reference.mkv', appliedFilter: GRAIN_REMOVAL_FILTER })).toThrow(/zero seek/)
    expect(() => buildMeasuredCandidateArgs(args.map(value => value === GRAIN_REMOVAL_FILTER ? 'format=yuv420p' : value), 'ignored.mkv', 'sample.mkv', { startSeconds: 0, durationSeconds: 1 }, { path: 'C:/prepared/reference.mkv', appliedFilter: GRAIN_REMOVAL_FILTER })).toThrow(/missing/)
    expect(() => buildMeasuredCandidateArgs(args.map(value => value === GRAIN_REMOVAL_FILTER ? GRAIN_REMOVAL_FILTER + ',' + GRAIN_REMOVAL_FILTER : value), 'ignored.mkv', 'sample.mkv', { startSeconds: 0, durationSeconds: 1 }, { path: 'C:/prepared/reference.mkv', appliedFilter: GRAIN_REMOVAL_FILTER })).toThrow(/repeated/)
    const fullRange = TranscodeCommandFactory.buildMeasuredCandidateTemplate(software, { ...source, video: { ...source.video!, colorRange: 'pc' } }, '.mkv')
    expect(fullRange[fullRange.indexOf('-color_range') + 1]).toBe('pc')
    const preserve = TranscodeCommandFactory.buildMeasuredCandidateTemplate({ ...software, grainPolicy: 'preserve' }, source, '.mkv')
    expect(preserve).not.toContain(GRAIN_REMOVAL_FILTER)
  })
  it.runIf(process.platform === 'win32')('keeps device-pinned NVENC and filters before uploading once', () => {
    const args = TranscodeCommandFactory.buildMeasuredCandidateTemplate(nvidia, source, '.mkv')
    expect(args.filter(arg => arg === '-filter_hw_device')).toHaveLength(1)
    expect(args.filter(arg => arg === '-init_hw_device')).toHaveLength(1)
    expect(args).toContain('d3d11va=selected,vendor_id=0x10de,device_id=0x2c05')
    expect(filter(args)).toBe(GRAIN_REMOVAL_FILTER + ',format=p010le,hwupload')
    expect(args[args.indexOf('-c:v') + 1]).toBe('hevc_nvenc')
    expect(TranscodeCommandFactory.buildMeasuredAdmissionTemplate(nvidia, source)).toEqual(args)
  })
  it('retains supported encoders and rejects unsupported source color domains', () => {
    for(const encoder of ['x265','nvenc_h265','qsv_h265']) expect(supportsGrainPolicyEncoder(encoder, 'remove')).toBe(true)
    expect(() => TranscodeCommandFactory.buildMeasuredCandidateTemplate(software, { ...source, video: { ...source.video!, hdrFormat: 'HDR10' } }, '.mkv')).toThrow(/SDR video/)
  })
})
