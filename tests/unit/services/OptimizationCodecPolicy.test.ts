import { describe, expect, it } from 'vitest'
import { SETTING_KEYS } from '@shared/settingKeys'
import type { FileAnalysisResult } from '@main/services/MediaFileAnalyzer'
import { parseFFprobeOutput, type FFprobeOutput } from '@main/services/utils/ffprobeParser'
import { buildMeasuredCandidateArgs } from '@main/services/transcoding/MeasuredSampleEncoder'
import { assertVideoCodecConversion, measuredOptimizationTargetCodecs } from '@main/services/transcoding/OptimizationCodecPolicy'
import { TranscodeCommandFactory } from '@main/services/transcoding/TranscodeCommandFactory'
import { buildStreamSelectionPlan } from '@main/services/transcoding/StreamSelectionPlan'
import { describeRetainedStreamRejection, RetainedStreamVerificationError, verifyCompletedOutputStreams, verifyPlannedStreams } from '@main/services/transcoding/VerifyPlannedStreams'
import { buildTranscodingCapabilities, encoderDeviceInitializationArgs } from '@main/services/TranscodingCapabilities'
import { declaredPresetDomain, hasDeclaredPresetDomains, verifiedOptimizationDevices } from '@main/services/transcoding/OptimizationEncoderPolicy'
import { EncoderCapabilityService } from '@main/services/transcoding/EncoderCapabilityService'
import { optimStreamCommandFingerprint, optimStreamMeasurementScope } from '@main/services/transcoding/OptimStreamSourceIdentity.mjs'
import { MEASUREMENT_VERSION } from '@main/services/MeasuredOptimizationPolicy'

const analysis = (codec: string): FileAnalysisResult => ({
  success: true, filePath: 'test.mkv', durationMs: 100_000, fileSizeBytes: 2_000_000,
  video: { index: 0, codec, width: 1920, height: 1080, bitDepth: 10, hdrFormat: 'SDR' },
  audioTracks: [], subtitleTracks: [],
})
const streamCounts = { expectedAudioCount: 0, expectedSubtitleCount: 0 }

it('keeps every attached picture distinct from playable video and rejects unqualified artwork mapping', () => {
  const attached = { default: 0, dub: 0, original: 0, comment: 0, lyrics: 0, karaoke: 0, forced: 0,
    hearing_impaired: 0, visual_impaired: 0, clean_effects: 0, attached_pic: 1, timed_thumbnails: 0 }
  const probe: FFprobeOutput = {
    streams: [
      { index: 0, codec_type: 'video', codec_name: 'png', width: 32, height: 32, disposition: attached },
      { index: 1, codec_type: 'video', codec_name: 'h264', width: 160, height: 120, pix_fmt: 'yuv420p', avg_frame_rate: '4/1' },
      { index: 2, codec_type: 'video', codec_name: 'unrecognized', width: 24, height: 24, disposition: attached },
    ],
    format: { filename: 'artwork.mp4', nb_streams: 3, nb_programs: 0, format_name: 'mov,mp4,m4a,3gp,3g2,mj2',
      format_long_name: 'QuickTime / MOV', duration: '2', size: '30000', probe_score: 100 },
  }
  const actual = parseFFprobeOutput('artwork.mp4', probe)
  expect(actual.video).toMatchObject({ index: 1, codec: 'h264', width: 160, height: 120 })
  expect(actual.embeddedArtwork).toEqual([{ streamIndex: 0, mimeType: 'image/png' }, { streamIndex: 2, mimeType: undefined }])
  const options = TranscodeCommandFactory.resolveMeasuredCandidateOptions({ encoder: 'x265', preset: 'medium', quality: 24, measuredBitDepth: 8 }, [], { optimizationMode: 'transcode', targetCodec: 'hevc' })
  expect(() => TranscodeCommandFactory.buildMeasuredCandidateTemplate(options, actual, '.mp4')).toThrow(/artwork retention is not yet qualified/)
  expect(() => TranscodeCommandFactory.buildMeasuredCandidateTemplate(options, actual, '.mkv')).toThrow(/artwork retention is not yet qualified/)
  const png = parseFFprobeOutput('artwork.mp4', { ...probe, streams: probe.streams.slice(0,2) })
  const retained = TranscodeCommandFactory.buildMeasuredCandidateTemplate(options, png, '.mp4')
  expect(retained).toContain('0:disp:attached_pic')
  expect(retained[retained.indexOf('-c:v:1')+1]).toBe('copy')
  expect(retained[retained.indexOf('-disposition:v:1')+1]).toBe('+attached_pic')
  expect(retained[retained.indexOf('-pix_fmt:v:0')+1]).toBe('yuv420p')
  expect(retained[retained.indexOf('-map')+1]).toBe('0:1')
  const sample=buildMeasuredCandidateArgs(retained,'C:/fixture.mp4','sample.mp4',{startSeconds:0,durationSeconds:1})
  expect(sample).not.toContain('0:disp:attached_pic')
  expect(sample).not.toContain('-c:v:1')
  expect(sample).not.toContain('-disposition:v:1')
  expect(sample[sample.indexOf('-map')+1]).toBe('0:1')
  expect(()=>TranscodeCommandFactory.buildMeasuredCandidateTemplate(options,png,'.mkv')).toThrow(/artwork retention is not yet qualified/)
  expect(()=>TranscodeCommandFactory.buildMeasuredCandidateTemplate(options,{...png,embeddedArtwork:[...png.embeddedArtwork!,{streamIndex:2,mimeType:'image/png'}]},'.mp4')).toThrow(/artwork retention is not yet qualified/)

  const withoutArtwork = parseFFprobeOutput('plain.mp4', { ...probe, streams: [probe.streams[1]] })
  const args = TranscodeCommandFactory.buildMeasuredCandidateTemplate(options, withoutArtwork, '.mp4')
  expect(args[args.indexOf('-map') + 1]).toBe('0:1')
})
it('preserves raw stream codec evidence, explicit object audio and the persisted GPU key', () => {
  const probe: FFprobeOutput = {
    streams: [
      { index: 0, codec_type: 'video', codec_name: 'hevc', width: 160, height: 120, pix_fmt: 'yuv420p', avg_frame_rate: '4/1' },
      { index: 1, codec_type: 'audio', codec_name: 'truehd', channels: 8, profile: 'TrueHD + Atmos', bit_rate: '800000' },
      { index: 2, codec_type: 'audio', codec_name: 'dts', channels: 6, profile: 'DTS Express', bit_rate: '400000' },
      { index: 3, codec_type: 'audio', codec_name: 'dts', channels: 8, profile: 'DTS-HD MA', tags: { title: 'DTS:X' }, bit_rate: '800000' },
      { index: 4, codec_type: 'audio', codec_name: 'eac3', channels: 8, bit_rate: '400000' },
    ],
    format: { filename: 'streams.mkv', nb_streams: 5, nb_programs: 0, format_name: 'matroska,webm',
      format_long_name: 'Matroska / WebM', duration: '2', size: '1000000', probe_score: 100 },
  }
  const parsed = parseFFprobeOutput('streams.mkv', probe)
  expect(parsed.video?.codec).toBe('hevc')
  expect(measuredOptimizationTargetCodecs(parsed.video?.codec)).toEqual(['hevc', 'av1'])
  expect(parsed.audioTracks.map(({ codec, hasObjectAudio }) => ({ codec, hasObjectAudio }))).toEqual([
    { codec: 'truehd', hasObjectAudio: true },
    { codec: 'dts', hasObjectAudio: false },
    { codec: 'dts', hasObjectAudio: true },
    { codec: 'eac3', hasObjectAudio: false },
  ])
  expect(SETTING_KEYS.selected_transcoding_gpu_id).toBe('selected_transcoding_gpu_id')
})

describe('measured same-codec recompression route', () => {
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
  it.runIf(process.platform === 'win32')('uses the verified adapter-pinned QSV upload for ordinary 8-bit AVI and 10-bit input', () => {
    // The 8-bit geometry/codec and requested adapter/preset match the retained
    // BSG failed admission; this checks the actual command path, not hardware.
    const source = { ...analysis('mpeg4'), filePath: 'fixture.avi', durationMs: 245200,
      video: { ...analysis('mpeg4').video!, width: 704, height: 396, bitDepth: 8, pixelFormat: 'yuv420p' } }
    const options = { optimizationMode: 'transcode' as const, targetCodec: 'hevc' as const,
      useGpu: true, gpuId: 'win-d3d11-8086-4680', encoder: 'qsv_h265',
      gpuDeviceSelector: { kind: 'directx' as const, index: 0, vendorId: '8086', deviceId: '4680' },
      preset: 'veryfast', crf: 16, measuredBitDepth: 8 as const, grainPolicy: 'preserve' as const }
    const get = (args: string[], flag: string) => args[args.indexOf(flag) + 1]
    const ordinary = TranscodeCommandFactory.buildMeasuredCandidateTemplate(options, source, '.mkv')
    const admission = TranscodeCommandFactory.buildMeasuredAdmissionTemplate(options, source)
    expect(admission).toEqual(ordinary)
    expect(ordinary.slice(1,7)).toEqual(encoderDeviceInitializationArgs('Intel', options.gpuDeviceSelector, 'win32'))
    expect(ordinary).not.toContain('-hwaccel')
    expect(get(ordinary,'-vf')).toBe('format=nv12,hwupload')
    expect(get(ordinary,'-c:v')).toBe('hevc_qsv')
    expect(get(ordinary,'-global_quality')).toBe('16')
    const sample = buildMeasuredCandidateArgs(admission,'C:/fixture.avi','-',{startSeconds:1,durationSeconds:1})
    expect(get(sample,'-vf')).toBe('trim=duration=1,setpts=PTS-STARTPTS,format=nv12,hwupload')
    expect(sample.join(' ')).not.toContain('hwmap=')
    const ten = TranscodeCommandFactory.buildMeasuredCandidateTemplate({...options,measuredBitDepth:10},analysis('hevc'),'.mkv')
    expect(get(ten,'-vf')).toBe('format=p010le,hwupload')
    expect(get(ten,'-c:v')).toBe('hevc_qsv')
    expect(optimStreamCommandFingerprint(ten)).not.toBe(optimStreamCommandFingerprint(ordinary))
    // The explicit, isolated diagnostic still compares different decode
    // routes; it never chooses another route after a production failure.
    const softwareDiagnostic = TranscodeCommandFactory.buildMeasuredCandidateTemplate({...options,qsvDiagnosticSoftwareDecode:true},source,'.mkv')
    const hardwareDiagnostic = TranscodeCommandFactory.buildMeasuredCandidateTemplate({...options,qsvDiagnosticSoftwareDecode:false},source,'.mkv')
    expect(softwareDiagnostic).toEqual(ordinary)
    expect(get(hardwareDiagnostic,'-hwaccel')).toBe('qsv')
    expect(get(hardwareDiagnostic,'-hwaccel_device')).toBe('selected')
    expect(get(hardwareDiagnostic,'-vf')).toBe('vpp_qsv=format=nv12')
    expect(optimStreamCommandFingerprint(hardwareDiagnostic)).not.toBe(optimStreamCommandFingerprint(ordinary))
    const nvidia = TranscodeCommandFactory.buildMeasuredCandidateTemplate({...options,encoder:'nvenc_h265',preset:'p1',
      gpuId:'win-d3d11-10de-2c05',gpuDeviceSelector:{kind:'directx',index:1,vendorId:'10de',deviceId:'2c05'}},source,'.mkv')
    expect(get(nvidia,'-init_hw_device')).toBe('d3d11va=selected,vendor_id=0x10de,device_id=0x2c05')
    expect(get(nvidia,'-vf')).toBe('format=nv12,hwupload')
    expect(get(nvidia,'-c:v')).toBe('hevc_nvenc')
    expect(encoderDeviceInitializationArgs('Intel',{kind:'drm',path:'/dev/dri/renderD128'},'linux')).toEqual([
      '-init_hw_device','qsv=selected:hw,child_device=/dev/dri/renderD128','-filter_hw_device','selected',
    ])
  })
  it('offers both registered target codecs, including same-codec HEVC and AV1, preserving explicit targets', () => {
    for (const source of ['H.265', 'hevc', 'HEVC', 'AV1', 'av1', 'av01']) {
      expect(measuredOptimizationTargetCodecs(source)).toEqual(['hevc', 'av1'])
      expect(measuredOptimizationTargetCodecs(source, 'hevc')).toEqual(['hevc'])
      expect(measuredOptimizationTargetCodecs(source, 'av1')).toEqual(['av1'])
    }
    expect(measuredOptimizationTargetCodecs('H.264')).toEqual(['hevc', 'av1'])
    expect(measuredOptimizationTargetCodecs(undefined)).toEqual([])
    expect(() => assertVideoCodecConversion('AV1', 'av1')).not.toThrow()
    expect(() => assertVideoCodecConversion(undefined, 'av1')).toThrow(/verified source/)
  })

  it('resolves approved same-codec coordinates to actual encoders rather than stream copy', () => {
    const source = analysis('HEVC')
    const options = TranscodeCommandFactory.resolveMeasuredCandidateOptions({
      encoder: 'x265', preset: 'medium', quality: 24, measuredBitDepth: 10,
    }, [], { optimizationMode: 'transcode', targetCodec: 'hevc' })
    const args = TranscodeCommandFactory.buildMeasuredCandidateTemplate(options, source, '.mkv')
    expect(args[args.indexOf('-c:v') + 1]).toBe('libx265')
    expect(args[args.indexOf('-crf') + 1]).toBe('24')
    const av1Options = TranscodeCommandFactory.resolveMeasuredCandidateOptions({
      encoder: 'svt_av1', preset: '8', quality: 24, measuredBitDepth: 10,
    }, [], { optimizationMode: 'transcode', targetCodec: 'av1' })
    const av1Args = TranscodeCommandFactory.buildMeasuredCandidateTemplate(av1Options, analysis('AV1'), '.mkv')
    expect(av1Args[av1Args.indexOf('-c:v') + 1]).toBe('libsvtav1')
    expect(av1Args[av1Args.indexOf('-crf') + 1]).toBe('24')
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
    expect(MEASUREMENT_VERSION).toBe(39)
    for (const obsoleteVersion of [33, 38]) {
      expect(optimStreamMeasurementScope({ ...scope, measurementVersion: MEASUREMENT_VERSION })).not.toBe(
        optimStreamMeasurementScope({ ...scope, measurementVersion: obsoleteVersion }))
    }
  })

  it('verifies only planned same-codec recompression and preserves codec and stream-copy assertions', () => {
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
    }, { ...streamCounts, encoder: 'svt_av1' })).not.toThrow()
    expect(() => verifyPlannedStreams(analysis('AV1'), analysis('AV1'), {
      optimizationMode: 'transcode',
    }, { ...streamCounts, encoder: 'svt_av1' })).toThrow(/supported approved recompression/)
    expect(() => verifyPlannedStreams(analysis('AV1'), analysis('hevc'), {
      ...approved, targetCodec: 'av1',
    }, { ...streamCounts, encoder: 'svt_av1' })).toThrow(/approved video codec/)
    expect(() => verifyPlannedStreams(source, output, { optimizationMode: 'remux_only' }, {
      ...streamCounts, encoder: 'copy',
    })).not.toThrow()
    expect(() => verifyPlannedStreams(source, analysis('AV1'), { optimizationMode: 'remux_only' }, {
      ...streamCounts, encoder: 'copy',
    })).toThrow(/Stream-copy output changed/)
  })
})


it('executes a declared libaom constrained target separately from pure and rejects malformed active coordinates', () => {
  const source = analysis('hevc')
  const pure = { encoder: 'libaom_av1', preset: '8', quality: 18, measuredBitDepth: 10 as const }
  const constrained = { ...pure, measuredRateControlMode: 'libaom-constrained-quality' as const, measuredTargetRateKbps: 1000 }
  const command = (point: typeof constrained | typeof pure) => TranscodeCommandFactory.buildMeasuredCandidateTemplate(
    TranscodeCommandFactory.resolveMeasuredCandidateOptions(point, [], { optimizationMode: 'transcode' }), source, '.mkv')
  const args = command(constrained), other = command({ ...constrained, measuredTargetRateKbps: 2000 })
  expect(args[args.indexOf('-b:v') + 1]).toBe('1000000')
  expect(other[other.indexOf('-b:v') + 1]).toBe('2000000')
  expect(args[args.indexOf('-crf') + 1]).toBe('18')
  expect(args).not.toContain('-maxrate')
  expect(args).not.toContain('-bufsize')
  expect(command(pure)).not.toEqual(args)
  expect(optimStreamCommandFingerprint(args)).not.toBe(optimStreamCommandFingerprint(other))
  for (const point of [{ ...constrained, measuredTargetRateKbps: 0 }, { ...constrained, measuredTargetRateKbps: 1.5 },
    { ...constrained, measuredTargetRateKbps: 2000001 }, { ...pure, measuredTargetRateKbps: 1000 },
    { ...constrained, encoder: 'svt_av1' }, { ...constrained, quality: 1.5 }]) {
    expect(() => command(point)).toThrow(/rate-control coordinate/)
  }
})

it('rejects extra output streams against the approved selection even when declared counts agree with the extra tracks',()=>{
  const source=analysis('HEVC')
  const audio={index:1,codec:'aac',channels:2,language:'eng',isDefault:true,hasObjectAudio:false}
  const subtitle={index:2,codec:'subrip',language:'eng',isDefault:false,isForced:false}
  const options={optimizationMode:'remux_only' as const}
  const output={...analysis('HEVC'),audioTracks:[audio],subtitleTracks:[subtitle]}
  expect(()=>verifyPlannedStreams(source,output,options,{encoder:'copy'})).toThrow(/expected 0 audio/)
  expect(()=>verifyPlannedStreams(source,output,options,{encoder:'copy',expectedAudioCount:1,expectedSubtitleCount:1})).toThrow()
  expect(()=>verifyPlannedStreams(source,{...output,audioTracks:[]},options,{encoder:'copy'})).toThrow(/expected 0 subtitle/)
  const original={...source,audioTracks:[audio,{...audio,index:3,language:'heb'}],subtitleTracks:[subtitle]}
  const selection={...options,streamSelection:{audio:'explicit' as const,audioIndexes:[3],subtitle:'all' as const}}
  expect(verifyPlannedStreams(original,{...output,audioTracks:[original.audioTracks[1]]},selection,{encoder:'copy'}).audioStreamIndexes).toEqual([3])
  expect(()=>verifyPlannedStreams(original,{...output,audioTracks:original.audioTracks},selection,{encoder:'copy'})).toThrow(/expected 1 audio/)
})

it('preserves unspecified retained audio and subtitle language across containers without accepting a different language',()=>{
  const source=analysis('H.264'),output=analysis('AV1')
  const audio={index:1,codec:'ac3',channels:2,channelLayout:'stereo',bitrateKbps:224,sampleRate:48000,
    isDefault:true,hasObjectAudio:false,timestampPrecisionMs:1/48}
  const subtitle={index:2,codec:'subrip',isDefault:false,isForced:false}
  const options={optimizationMode:'transcode' as const,targetCodec:'av1' as const}
  const params={encoder:'svt_av1',expectedAudioCount:1,expectedSubtitleCount:1}
  const tagged=(audioLanguage?:string,subtitleLanguage?:string)=>({...source,audioTracks:[{...audio,language:audioLanguage}],
    subtitleTracks:[{...subtitle,language:subtitleLanguage}]})
  const encoded=(audioLanguage?:string,subtitleLanguage?:string)=>({...output,
    audioTracks:[{...audio,language:audioLanguage,timestampPrecisionMs:1,durationMs:157248}],
    subtitleTracks:[{...subtitle,language:subtitleLanguage}]})
  expect(()=>verifyPlannedStreams(tagged('und','und'),encoded(),options,params)).not.toThrow()
  expect(()=>verifyPlannedStreams(tagged(),encoded('und','und'),options,params)).not.toThrow()
  expect(()=>verifyPlannedStreams(tagged('eng','heb'),encoded('en','he'),options,params)).not.toThrow()
  for(const [from,to] of [['eng','heb'],['und','eng'],['eng',undefined],['und','mul'],['und','zxx']]){
    expect(()=>verifyPlannedStreams(tagged(from,'und'),encoded(to),options,params)).toThrow(/Retained audio/)
    expect(()=>verifyPlannedStreams(tagged('und',from),encoded(undefined,to),options,params)).toThrow(/Retained subtitle/)
  }
  const changedTitle={...encoded(),audioTracks:[{...audio,title:'Different title'}]}
  expect(()=>verifyPlannedStreams(tagged('und','und'),changedTitle,options,params)).toThrow(/Retained audio/)
})

it('retains completed quality and size evidence only for demonstrated retained-stream rejection',()=>{
  const audio={index:1,codec:'ac3',channels:2,language:'eng',isDefault:true,hasObjectAudio:false}
  const source={...analysis('H.264'),audioTracks:[audio]},output={...analysis('AV1'),audioTracks:[{...audio,language:'heb'}]}
  let failure:unknown
  try {
    verifyPlannedStreams(source,output,{optimizationMode:'transcode',targetCodec:'av1'},{encoder:'svt_av1'})
  } catch (error) { failure=error }
  expect(failure).toBeInstanceOf(RetainedStreamVerificationError)
  const completedQuality={outputQuality:{vmafModel:'vmaf_v1.0.16_3d0h' as const,vmafMaximum:100 as const,
    vmafMean:97.3,vmafP5:96.5,cambiMean:0.2,sampleCount:3,frameCount:90},
    outputQualityPlan:{heldOut:true as const,windows:[{startSeconds:10,durationSeconds:1}]}}
  const stageTimesMs={encoding:14650,'quality-verification':104359,'stream-and-decode-verification':3}
  const signal=new AbortController()
  const evidence={stagedBytes:25117219,completedQuality,stage:'stream-and-decode-verification',stageTimesMs,signal:signal.signal}
  expect(describeRetainedStreamRejection(failure,evidence)).toEqual({
    status:'no-verified-output',reason:(failure as Error).message,rejectedStage:evidence.stage,
    stagedBytes:evidence.stagedBytes,...completedQuality,stageTimesMs})
  const mismatch={sourceIndex:1,outputIndex:1,differences:[{field:'ac3AudioServiceType',source:{stream:0,intrinsic:0},output:{stream:1}}]}
  expect(describeRetainedStreamRejection(new RetainedStreamVerificationError('AC3 contradiction',mismatch),evidence))
    .toMatchObject({status:'no-verified-output',retainedStreamMismatch:mismatch,...completedQuality})
  // Unknown process/IO errors, missing completed measurements and cancellation
  // must not be reclassified as a measured retained-stream rejection.
  expect(describeRetainedStreamRejection(new Error((failure as Error).message),evidence)).toBeUndefined()
  expect(describeRetainedStreamRejection(failure,{...evidence,completedQuality:undefined})).toBeUndefined()
  signal.abort()
  expect(describeRetainedStreamRejection(failure,evidence)).toBeUndefined()
})

it('rejects invalid duration evidence before invoking the full-file decode boundary',async()=>{
  const source=analysis('HEVC')
  source.video={...source.video!,durationMs:100_000,timestampPrecisionMs:1}
  const output={...source,video:{...source.video,durationMs:90_000}}
  let decodeRuns=0
  let invocation: { args: string[]; progress?: 'ffmpeg' } | undefined
  const request={sourceAnalysis:source,timingAnalysis:source,outputAnalysis:output,
    options:{optimizationMode:'remux_only' as const},params:{encoder:'copy'},binary:'ffmpeg',outputPath:'unused.mkv',
    runner:{run:async(_binary:string,args:string[],_signal?:AbortSignal,_cwd?:string,_diag?:(chunk:Buffer)=>void,progress?:'ffmpeg')=>{decodeRuns++;invocation={args,progress};return ''}}}
  await expect(verifyCompletedOutputStreams(request)).rejects.toThrow(/duration/)
  expect(decodeRuns).toBe(0)
  await expect(verifyCompletedOutputStreams({...request,outputAnalysis:{...output,video:{...output.video,durationMs:NaN}}})).rejects.toThrow(/timestamp/)
  expect(decodeRuns).toBe(0)
  await expect(verifyCompletedOutputStreams({...request,outputAnalysis:source})).resolves.toEqual({sourceVideoDurationMs:100_000,streamPlan:{audioStreamIndexes:[],subtitleStreamIndexes:[],defaultSubtitle:'preserve'}})
  expect(decodeRuns).toBe(1)
  expect(invocation).toEqual({ args: ['-nostdin','-nostats','-progress','pipe:1','-v','error','-xerror','-err_detect','explode','-i','unused.mkv','-map','0:V:0','-map','0:a?','-f','null','-'], progress:'ffmpeg' })
  const audio={index:1,codec:'aac',channels:2,language:'eng',isDefault:true,hasObjectAudio:false,durationMs:100_000,timestampPrecisionMs:1}
  const withAudio={...source,audioTracks:[audio]}
  await expect(verifyCompletedOutputStreams({...request,sourceAnalysis:withAudio,timingAnalysis:withAudio,
    outputAnalysis:{...withAudio,audioTracks:[{...audio,durationMs:90_000}]}})).rejects.toThrow(/Audio stream 1 duration/)
  expect(decodeRuns).toBe(1)
})


it('normalizes binary-declared explicit presets without claiming device admission', () => {
  // Relevant lines from the installed FFmpeg 9.1 encoder help.
  const nvenc = `-preset <int> E..V....... Set the encoding preset (from 0 to 9) (default p4)
     slow 0 E..V....... hq 2 passes
     medium 1 E..V....... hq 1 pass
     fast 2 E..V....... hp 1 pass
     p1 3 E..V....... fastest
     p2 4 E..V....... faster
     p3 5 E..V....... fast
     p4 6 E..V....... medium
     p5 7 E..V....... slow
     p6 8 E..V....... slower
     p7 9 E..V....... slowest
  -cq <float> E..V....... (from 0 to 51) (default 0)`
  const qsv = `-preset <int> E..V....... (from 0 to 7) (default 0)
     veryfast 7 E..V.......
     faster 6 E..V.......
     fast 5 E..V.......
     medium 4 E..V.......
     slow 3 E..V.......
     slower 2 E..V.......
     veryslow 1 E..V....... `
  expect(declaredPresetDomain('nvenc_h265', nvenc)).toEqual(['p1','p2','p3','p4','p5','p6','p7'])
  expect(declaredPresetDomain('qsv_h265', qsv)).toEqual(['veryfast','faster','fast','medium','slow','slower','veryslow'])
  expect(declaredPresetDomain('svt_av1', '-preset <int> E..V....... (from -2 to 13) (default -2)'))
    .toEqual(Array.from({ length: 15 }, (_, i) => String(i - 1)))
  const aom = '-cpu-used <int> E..V.....T. Quality/Speed ratio modifier (from 0 to 8) (default 1)'
  const amf = `-preset <int> E..V....... Set the encoding quality preset (from -1 to 15) (default -1)
    quality 0 E..V.......
    balanced 5 E..V.......
    speed 10 E..V.......
    high_quality 15 E..V.......`
  const av1Amf = `-preset <int> E..V....... Set the encoding quality preset (from -1 to 100) (default -1)
    high_quality 0 E..V.......
    quality 30 E..V.......
    balanced 70 E..V.......
    speed 100 E..V.......`
  expect(declaredPresetDomain('libaom_av1', aom)).toEqual(Array.from({length:9},(_,i)=>String(i)))
  expect(declaredPresetDomain('libaom_av1', aom.replace('-cpu-used','-preset'))).toEqual([])
  expect(declaredPresetDomain('hevc_amf', amf)).toEqual(['quality','balanced','speed','high_quality'])
  expect(declaredPresetDomain('av1_amf', av1Amf)).toEqual(['high_quality','quality','balanced','speed'])
  expect(declaredPresetDomain('nvenc_av1', 'Encoder help unavailable')).toEqual([])
  const input = { gpus: [{ id: 'gpu', vendor: 'NVIDIA' as const }], deviceEncoders: { gpu: ['nvenc_h265'] } }
  const current = { gpus:[],deviceEncoders:{software:['libaom_av1']},
    declaredPresetDomains:{libaom_av1:declaredPresetDomain('libaom_av1',aom)} }
  expect(hasDeclaredPresetDomains(current.deviceEncoders,{})).toBe(false)
  expect(hasDeclaredPresetDomains(current.deviceEncoders,{libaom_av1:['-1']})).toBe(false)
  expect(hasDeclaredPresetDomains(current.deviceEncoders,current.declaredPresetDomains)).toBe(true)
  expect(verifiedOptimizationDevices('av1',current)).toEqual([{encoder:'libaom_av1',declaredPresets:current.declaredPresetDomains.libaom_av1}])
  // Binary declaration alone never admits an AMD adapter absent from the verified device list.
  expect(verifiedOptimizationDevices('hevc',{...current,declaredPresetDomains:{...current.declaredPresetDomains,hevc_amf:declaredPresetDomain('hevc_amf',amf)}})).toEqual([])
  expect(hasDeclaredPresetDomains(input.deviceEncoders, undefined)).toBe(false)
  expect(hasDeclaredPresetDomains(input.deviceEncoders, { nvenc_h265: [] })).toBe(true)
  expect(verifiedOptimizationDevices('hevc', { ...input, declaredPresetDomains: { nvenc_h265: [] } })).toEqual([])
  expect(verifiedOptimizationDevices('hevc', { ...input, deviceEncoders: {},
    declaredPresetDomains: { nvenc_h265: ['p1'] } })).toEqual([])
  expect(verifiedOptimizationDevices('hevc', { ...input, declaredPresetDomains: { nvenc_h265: ['p1','p2'] } }))
    .toEqual([{ encoder:'nvenc_h265', gpuId:'gpu', declaredPresets:['p1','p2'] }])
})

it('binds exact declared presets into the same capability snapshot identity', () => {
  const base = { ...buildTranscodingCapabilities({ ffmpeg: true }, [], null,
    { software: ['svt_av1'] }, { svt_av1: ['0','1'] }), snapshotFingerprint: 'current-binary' }
  const fingerprint = (snapshot: typeof base) => EncoderCapabilityService.prototype.getCapabilitySnapshotFingerprint(snapshot)
  expect(fingerprint(base)).not.toBe(fingerprint({ ...base, declaredPresetDomains: { svt_av1: ['0','1','2'] } }))
  expect(fingerprint(base)).not.toBe(fingerprint({ ...base, declaredPresetDomains: undefined }))
})

it('preserves known accessibility dispositions through analysis, policy selection, and retained-output verification', () => {
  const sourceProbe: FFprobeOutput = {
    streams: [
      { index: 0, codec_type: 'video', codec_name: 'h264', width: 160, height: 120, pix_fmt: 'yuv420p', avg_frame_rate: '4/1' },
      { index: 1, codec_type: 'audio', codec_name: 'aac', channels: 2, tags: { language: 'eng' }, disposition: { default: 1, comment: 0, visual_impaired: 0, hearing_impaired: 0 } },
      { index: 2, codec_type: 'audio', codec_name: 'aac', channels: 2, tags: { language: 'fra' }, disposition: { default: 0, comment: 1, visual_impaired: 0, hearing_impaired: 0 } },
      { index: 3, codec_type: 'audio', codec_name: 'aac', channels: 2, disposition: { default: 0, comment: 0, visual_impaired: 1, hearing_impaired: 1 } },
      { index: 4, codec_type: 'subtitle', codec_name: 'subrip', tags: { language: 'eng', title: 'CC' }, disposition: { default: 0, forced: 0, hearing_impaired: 1 } },
      { index: 5, codec_type: 'subtitle', codec_name: 'subrip', tags: { language: 'eng' }, disposition: { default: 0, forced: 0, hearing_impaired: 0 } },
    ],
    format: { filename: 'accessibility.mkv', nb_streams: 6, nb_programs: 0, format_name: 'matroska,webm', format_long_name: 'Matroska / WebM', duration: '2', size: '30000', probe_score: 100 },
  }
  const source = parseFFprobeOutput('accessibility.mkv', sourceProbe)
  expect(source.metadataProbeVersion).toBe(3)
  expect(source.audioTracks.map(({ isCommentary, isAudioDescription, isAccessibility }) => [isCommentary, isAudioDescription, isAccessibility]))
    .toEqual([[false, false, false], [true, false, false], [false, true, true]])
  expect(source.subtitleTracks.map(({ isHearingImpaired }) => isHearingImpaired)).toEqual([true, false])
  const options = { optimizationMode: 'remux_only' as const, streamSelection: {
    audio: 'original-and-protected' as const, originalLanguage: 'eng', subtitle: 'all' as const,
    defaultSubtitle: { language: 'eng', hearingImpaired: true },
  } }
  const plan = buildStreamSelectionPlan(source, options)
  expect(plan.audioStreamIndexes).toEqual([1, 2, 3])
  expect(plan.defaultSubtitle).toBe(4)
  const command = TranscodeCommandFactory.buildCommandTemplate(undefined, options, source, '.mkv')
  const mapIndexes = command.flatMap((arg, index) => arg === '-map' ? [index] : [])
  expect(mapIndexes.map(index => command[index + 1])).toEqual(['0:0', '0:1', '0:2', '0:3', '0:4', '0:5', '0:t?'])
  const output = parseFFprobeOutput('accessibility-output.mkv', { ...sourceProbe,
    streams: sourceProbe.streams.map(stream => stream.index === 4
      ? { ...stream, disposition: { ...stream.disposition, default: 1 } } : stream),
  })
  expect(() => verifyPlannedStreams(source, output, options, { encoder: 'copy' })).not.toThrow()
  const changed = parseFFprobeOutput('accessibility-output.mkv', {
    ...sourceProbe,
    streams: sourceProbe.streams.map(stream => stream.index === 2 ? { ...stream, disposition: { ...stream.disposition, comment: 0 } } : stream),
  })
  expect(() => verifyPlannedStreams(source, changed, options, { encoder: 'copy' })).toThrow(/Retained audio stream 2 changed unexpectedly/)
  const changedSubtitle = parseFFprobeOutput('accessibility-output.mkv', {
    ...sourceProbe,
    streams: sourceProbe.streams.map(stream => stream.index === 4 ? { ...stream, disposition: { ...stream.disposition, default: 1, hearing_impaired: 0 } } : stream),
  })
  expect(() => verifyPlannedStreams(source, changedSubtitle, options, { encoder: 'copy' })).toThrow(/Retained subtitle stream 4 changed unexpectedly/)
  const unknownSubtitle = parseFFprobeOutput('unknown.mkv', {
    ...sourceProbe,
    streams: sourceProbe.streams.map(stream => stream.index === 4 ? { ...stream, disposition: { default: 0, forced: 0 } } : stream),
  })
  expect(() => buildStreamSelectionPlan(unknownSubtitle, options)).toThrow(/requires known hearing-impaired disposition/)
})
