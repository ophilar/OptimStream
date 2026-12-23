import { describe, expect, it } from 'vitest'
import type { FileAnalysisResult } from '@main/services/MediaFileAnalyzer'
import { assertVideoCodecConversion, measuredOptimizationTargetCodecs } from '@main/services/transcoding/OptimizationCodecPolicy'
import { TranscodeCommandFactory } from '@main/services/transcoding/TranscodeCommandFactory'
import { verifyPlannedStreams } from '@main/services/transcoding/VerifyPlannedStreams'
import { encoderDeviceInitializationArgs } from '@main/services/TranscodingCapabilities'
import { optimStreamCommandFingerprint, optimStreamMeasurementScope } from '@main/services/transcoding/OptimStreamSourceIdentity.mjs'
import { MEASUREMENT_VERSION } from '@main/services/MeasuredOptimizationPolicy'

const analysis = (codec: string): FileAnalysisResult => ({
  success: true, filePath: 'test.mkv', durationMs: 100_000, fileSizeBytes: 2_000_000,
  video: { index: 0, codec, width: 1920, height: 1080, bitDepth: 10, hdrFormat: 'SDR' },
  audioTracks: [], subtitleTracks: [],
})
const streamCounts = { expectedAudioCount: 0, expectedSubtitleCount: 0 }

describe('measured HEVC recompression route', () => {
  it('pins Windows hardware commands to stable PCI identity instead of adapter order', () => {
    expect(encoderDeviceInitializationArgs('NVIDIA', {
      kind: 'directx', index: 0, vendorId: '10de', deviceId: '2c05',
    }, 'win32')).toEqual([
      '-init_hw_device', 'd3d11va=selected,vendor_id=0x10de,device_id=0x2c05',
      '-filter_hw_device', 'selected',
    ])
    expect(encoderDeviceInitializationArgs('Intel', {
      kind: 'directx', index: 1, vendorId: '8086', deviceId: '4680',
    }, 'win32')).toEqual([
      '-init_hw_device', 'd3d11va=intel,vendor_id=0x8086,device_id=0x4680',
      '-init_hw_device', 'qsv=selected@intel', '-filter_hw_device', 'selected',
    ])
    expect(() => encoderDeviceInitializationArgs('NVIDIA', { kind: 'directx', index: 0 } as never, 'win32'))
      .toThrow()
  })
  it('offers HEVC and AV1 for ordinary HEVC sources, preserving explicit targets and excluding AV1-to-AV1', () => {
    for (const source of ['H.265', 'hevc', 'HEVC']) {
      expect(measuredOptimizationTargetCodecs(source)).toEqual(['hevc', 'av1'])
      expect(measuredOptimizationTargetCodecs(source, 'hevc')).toEqual(['hevc'])
      expect(measuredOptimizationTargetCodecs(source, 'av1')).toEqual(['av1'])
    }
    expect(measuredOptimizationTargetCodecs('AV1', 'av1')).toEqual([])
    expect(measuredOptimizationTargetCodecs('H.264')).toEqual(['hevc', 'av1'])
    expect(measuredOptimizationTargetCodecs(undefined)).toEqual([])
    expect(() => assertVideoCodecConversion('AV1', 'av1')).toThrow(/Same-codec/)
  })

  it('resolves an approved HEVC coordinate to an actual encoder rather than stream copy', () => {
    const source = analysis('HEVC')
    const options = TranscodeCommandFactory.resolveMeasuredCandidateOptions({
      encoder: 'x265', preset: 'medium', quality: 24, measuredBitDepth: 10,
    }, [], { optimizationMode: 'transcode', targetCodec: 'hevc' })
    const args = TranscodeCommandFactory.buildMeasuredCandidateTemplate(options, source, '.mkv')
    expect(args[args.indexOf('-c:v') + 1]).toBe('libx265')
    expect(args[args.indexOf('-crf') + 1]).toBe('24')
    expect(() => TranscodeCommandFactory.resolveMeasuredCandidateOptions({
      encoder: 'x265', preset: 'medium', quality: 24,
    }, [], { optimizationMode: 'transcode', targetCodec: 'av1' })).toThrow(/matching target encoder/)
  })


  it('uses pure software quality independently of source rate metadata and the external size objective', () => {
    const source = analysis('hevc')
    source.video!.bitrateKbps = 1716
    const candidates = [
      { encoder: 'libaom_av1', preset: '8', quality: 18, measuredBitDepth: 10 as const },
      { encoder: 'svt_av1', preset: '8', quality: 24, measuredBitDepth: 10 as const },
      { encoder: 'x265', preset: 'medium', quality: 24, measuredBitDepth: 10 as const },
    ]
    for (const candidate of candidates) {
      const options = TranscodeCommandFactory.resolveMeasuredCandidateOptions(candidate, [], { optimizationMode: 'transcode', maxOutputBytes: 1000000 })
      const first = TranscodeCommandFactory.buildMeasuredCandidateTemplate(options, source, '.mkv')
      const changed = TranscodeCommandFactory.buildMeasuredCandidateTemplate(options,
        { ...source, video: { ...source.video!, bitrateKbps: 9000 }, fileSizeBytes: 6000000 }, '.mkv')
      expect(first).toEqual(changed)
      expect(first).not.toContain('-maxrate')
      expect(first).not.toContain('-bufsize')
      expect(first[first.indexOf('-crf') + 1]).toBe(String(candidate.quality))
      if (candidate.encoder === 'libaom_av1') expect(first[first.indexOf('-b:v') + 1]).toBe('0')
      else expect(first).not.toContain('-b:v')
      expect(options.maxOutputBytes).toBe(1000000)
    }
  })

  it('binds explicitly planned constrained libaom quality to the target rate, not the source rate', () => {
    const source = analysis('hevc')
    source.video!.bitrateKbps = 1716
    const candidate = { encoder: 'libaom_av1', preset: '8', quality: 18, measuredBitDepth: 10 as const }
    const options = TranscodeCommandFactory.resolveMeasuredCandidateOptions(candidate, [], { optimizationMode: 'transcode' })
    const targetConversion = { container: 'mkv' as const, width: 1920, height: 1080, bitDepth: 10 as const,
      profile: 'Main', level: 40, hdrFormat: 'SDR', videoFilter: 'scale=1920:1080,format=yuv420p10le',
      inputArgs: [], maximumVideoBitrate: 2500000, audio: [], changes: [] }
    const pure = TranscodeCommandFactory.buildMeasuredCandidateTemplate(options, source, '.mkv')
    const constrained = TranscodeCommandFactory.buildMeasuredCandidateTemplate({ ...options, targetConversion }, source, '.mkv')
    const get = (args: string[], flag: string) => args[args.indexOf(flag) + 1]
    expect(get(constrained, '-crf')).toBe('18')
    expect(get(constrained, '-b:v')).toBe('2500000')
    expect(get(constrained, '-maxrate')).toBe('2500000')
    expect(get(constrained, '-bufsize')).toBe('5000000')
    expect(constrained.filter(arg => arg === '-b:v')).toHaveLength(1)
    expect(optimStreamCommandFingerprint(pure)).not.toBe(optimStreamCommandFingerprint(constrained))
    expect(optimStreamCommandFingerprint(constrained)).not.toBe(optimStreamCommandFingerprint(
      TranscodeCommandFactory.buildMeasuredCandidateTemplate({ ...options, targetConversion: { ...targetConversion, maximumVideoBitrate: 3000000 } }, source, '.mkv')))
    expect(() => TranscodeCommandFactory.buildMeasuredCandidateTemplate({ ...options, targetConversion: { ...targetConversion, maximumVideoBitrate: 0 } }, source, '.mkv')).toThrow(/valid video bitrate/)
  })

  it('prevents legacy source-capped measurement reuse under the pure-quality scope', () => {
    const scope = { sourceSha256: 'a'.repeat(64), capabilityFingerprint: 'b'.repeat(64), measurementFingerprint: 'c'.repeat(64),
      metricBasis: { model: 'vmaf_v1.0.16_3d0h' }, windows: [{ startSeconds: 0, durationSeconds: 1 }], outputExtension: '.mkv', grainPolicy: 'preserve' }
    expect(MEASUREMENT_VERSION).toBe(34)
    expect(optimStreamMeasurementScope({ ...scope, measurementVersion: MEASUREMENT_VERSION })).not.toBe(
      optimStreamMeasurementScope({ ...scope, measurementVersion: 33 }))
  })

  it('verifies only planned HEVC recompression and preserves codec and stream-copy assertions', () => {
    const source = analysis('H.265')
    const output = analysis('hevc')
    const approved = { optimizationMode: 'transcode', targetCodec: 'hevc' } as const
    const encoding = { ...streamCounts, encoder: 'x265' }
    expect(() => verifyPlannedStreams(source, output, approved, encoding)).not.toThrow()
    expect(() => verifyPlannedStreams(source, output, { optimizationMode: 'transcode' }, encoding)).toThrow(/supported approved recompression/)
    expect(() => verifyPlannedStreams(source, analysis('AV1'), approved, encoding)).toThrow(/approved video codec/)
    expect(() => verifyPlannedStreams(source, output, approved, {
      ...encoding, expectedAudioCount: 1,
    })).toThrow(/expected 1 audio/)
    expect(() => verifyPlannedStreams(analysis('AV1'), analysis('AV1'), {
      ...approved, targetCodec: 'av1',
    }, { ...streamCounts, encoder: 'svt_av1' })).toThrow(/supported approved recompression/)
    expect(() => verifyPlannedStreams(source, output, { optimizationMode: 'remux_only' }, {
      ...streamCounts, encoder: 'copy',
    })).not.toThrow()
    expect(() => verifyPlannedStreams(source, analysis('AV1'), { optimizationMode: 'remux_only' }, {
      ...streamCounts, encoder: 'copy',
    })).toThrow(/Stream-copy output changed/)
  })
})
