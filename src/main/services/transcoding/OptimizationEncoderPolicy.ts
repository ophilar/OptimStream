import type { OptimizationEncoderPolicy } from '../../../shared/optimizationEncoderPolicies'
import type { APP_CONFIG } from '@main/config'
import type { GpuInfo } from '../utils/GpuDetector'
import { ENCODER_PROBES, getHardwareEncoder, type DeclaredPresetDomains, type DeclaredCqDomains } from '../TranscodingCapabilities'
import { OPTIMIZATION_VIDEO_CODECS, getOptimizationVideoCodec, playbackProfileSupportsOptimizationCodec, type OptimizationVideoCodec } from './OptimizationCodecPolicy'

export const OPTIMSTREAM_ENCODER_CONTROLS = {
  'lookahead-off': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-rc-lookahead', value: '0', conflictGroup: undefined },
  'temporal-aq-off': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-temporal-aq', value: '0', conflictGroup: undefined },
  'spatial-aq-on': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-spatial-aq', value: '1', conflictGroup: undefined },
  'b-refs-off': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-b_ref_mode', value: 'disabled', conflictGroup: undefined },
  'multipass-qres': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-multipass', value: 'qres', conflictGroup: 'multipass' },
  'multipass-fullres': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-multipass', value: 'fullres', conflictGroup: 'multipass' },
  'aq-4': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-aq-strength', value: '4', conflictGroup: undefined, probeOnDemand: true, paired: ['-spatial-aq', '1'] },
  'aq-12': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-aq-strength', value: '12', conflictGroup: undefined, probeOnDemand: true, paired: ['-spatial-aq', '1'] },
  'lookahead-16': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-rc-lookahead', value: '16', conflictGroup: undefined, probeOnDemand: true },
  'lookahead-32': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-rc-lookahead', value: '32', conflictGroup: undefined, probeOnDemand: true },
  'lookahead-level-0': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-lookahead_level', value: '0', conflictGroup: undefined, probeOnDemand: true, paired: ['-rc-lookahead', '32'] },
  'lookahead-level-3': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-lookahead_level', value: '3', conflictGroup: undefined, probeOnDemand: true, paired: ['-rc-lookahead', '32'] },
  'gop-120': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-g', value: '120', conflictGroup: undefined, probeOnDemand: true },
  'gop-240': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-g', value: '240', conflictGroup: undefined, probeOnDemand: true },
  'b-frames-0': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-bf', value: '0', conflictGroup: undefined, probeOnDemand: true, paired: ['-b_ref_mode', 'disabled'] },
  'b-frames-3': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-bf', value: '3', conflictGroup: undefined, probeOnDemand: true },
  'b-refs-middle': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-b_ref_mode', value: 'middle', conflictGroup: undefined, probeOnDemand: true, paired: ['-bf', '3'] },
  'weighted-prediction-on': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-weighted_pred', value: '1', conflictGroup: undefined, probeOnDemand: true, paired: ['-bf', '0'] },
  'temporal-filter-off': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-tf_level', value: '0', conflictGroup: undefined, probeOnDemand: true },
  'temporal-filter-4': { encoders: ['nvenc_h265', 'nvenc_av1'], flag: '-tf_level', value: '4', conflictGroup: undefined, probeOnDemand: true, paired: ['-bf', '4'] },
  'qsv-lookahead-16': { encoders: ['qsv_h265', 'qsv_av1'], flag: '-look_ahead_depth', value: '16', conflictGroup: 'qsv-lookahead', probeOnDemand: true, paired: ['-extbrc', '1'] },
  'qsv-lookahead-32': { encoders: ['qsv_h265', 'qsv_av1'], flag: '-look_ahead_depth', value: '32', conflictGroup: 'qsv-lookahead', probeOnDemand: true, paired: ['-extbrc', '1'] },
  'qsv-adaptive-b-on': { encoders: ['qsv_h265', 'qsv_av1'], flag: '-adaptive_b', value: '1', conflictGroup: undefined, probeOnDemand: true },
  'qsv-rdo-on': { encoders: ['qsv_h265'], flag: '-rdo', value: '1', conflictGroup: undefined, probeOnDemand: true },
  'svt-grain-8': { encoders: ['svt_av1'], flag: '-svtav1-params', value: 'tune=0:film-grain=8:film-grain-denoise=1', conflictGroup: 'svt-grain', probeOnDemand: true },
  'svt-grain-4-denoise': { encoders: ['svt_av1'], flag: '-svtav1-params', value: 'tune=0:film-grain=4:film-grain-denoise=1', conflictGroup: 'svt-grain', probeOnDemand: true },
  'svt-grain-8-no-denoise': { encoders: ['svt_av1'], flag: '-svtav1-params', value: 'tune=0:film-grain=8:film-grain-denoise=0', conflictGroup: 'svt-grain', probeOnDemand: true },
  'aom-grain-4': { encoders: ['libaom_av1'], flag: '-denoise-noise-level', value: '4', conflictGroup: 'aom-grain', probeOnDemand: true },
  'aom-grain-8': { encoders: ['libaom_av1'], flag: '-denoise-noise-level', value: '8', conflictGroup: 'aom-grain', probeOnDemand: true },
  'aom-grain-8-no-denoise': { encoders: ['libaom_av1'], flag: '-denoise-noise-level', value: '8', conflictGroup: 'aom-grain', probeOnDemand: true, paired: ['-aom-params', 'enable-dnl-denoising=0'] },
} as const
export type SingleMeasuredEncoderControl = keyof typeof OPTIMSTREAM_ENCODER_CONTROLS
export type MeasuredEncoderControl = SingleMeasuredEncoderControl | `${SingleMeasuredEncoderControl}+${string}`
const MEASURED_CONTROL_ORDER = Object.keys(OPTIMSTREAM_ENCODER_CONTROLS) as SingleMeasuredEncoderControl[]
const MEASURED_CONTROL_ORDER_INDEX = new Map(MEASURED_CONTROL_ORDER.map((control, index) => [control, index]))

function measuredControlSpec(control: string): (typeof OPTIMSTREAM_ENCODER_CONTROLS)[SingleMeasuredEncoderControl] {
  if (!Object.prototype.hasOwnProperty.call(OPTIMSTREAM_ENCODER_CONTROLS, control)) throw new Error(`Unsupported measured encoder control: ${control}`)
  return OPTIMSTREAM_ENCODER_CONTROLS[control as SingleMeasuredEncoderControl]
}

function measuredControlArguments(spec: ReturnType<typeof measuredControlSpec>): readonly (readonly [string, string])[] {
  const primary = [spec.flag, spec.value] as const
  return 'paired' in spec ? [primary, spec.paired] : [primary]
}

export function measuredEncoderControlNeedsProbe(control: string): boolean {
  return control.includes('+') || parseMeasuredEncoderControl(control).some(part => 'probeOnDemand' in measuredControlSpec(part))
}

export function parseMeasuredEncoderControl(control: string, encoder?: string): SingleMeasuredEncoderControl[] {
  if (typeof control !== 'string' || control.length === 0) throw new Error('Measured encoder control is empty')
  const parts = control.split('+')
  if (parts.some(part => part.length === 0 || part.trim() !== part)) throw new Error(`Invalid measured encoder control: ${control}`)
  const seen = new Set<string>()
  for (const part of parts) {
    measuredControlSpec(part)
    if (seen.has(part)) throw new Error(`Duplicate measured encoder control: ${part}`)
    seen.add(part)
  }
  const sorted = [...parts].sort((a, b) => MEASURED_CONTROL_ORDER_INDEX.get(a as SingleMeasuredEncoderControl)! - MEASURED_CONTROL_ORDER_INDEX.get(b as SingleMeasuredEncoderControl)!) as SingleMeasuredEncoderControl[]
  if (parts.length > 1 && sorted.join('+') !== control) throw new Error(`Non-canonical measured encoder control: ${control}`)
  const flags = new Map<string, string>()
  const groups = new Map<string, string>()
  for (const part of sorted) {
    const spec = measuredControlSpec(part)
    if (encoder && !(spec.encoders as readonly string[]).includes(encoder)) throw new Error('Measured encoder control is incompatible with the selected encoder')
    for (const [flag, value] of measuredControlArguments(spec)) {
      const previous = flags.get(flag)
      if (previous !== undefined && previous !== value) throw new Error(`Conflicting measured encoder controls for ${flag}`)
      if (previous === value) throw new Error(`Redundant measured encoder controls for ${flag}`)
      flags.set(flag, value)
    }
    if (spec.conflictGroup) {
      const previousGroup = groups.get(spec.conflictGroup)
      if (previousGroup !== undefined && previousGroup !== spec.value) throw new Error(`Conflicting measured encoder controls in ${spec.conflictGroup}`)
      groups.set(spec.conflictGroup, spec.value)
    }
  }
  return sorted
}

/** Registry-derived classification; do not infer grain behavior from quality or filenames. */
export function isNativeGrainControl(control: string): boolean {
  return parseMeasuredEncoderControl(control).some(part => ['aom-grain', 'svt-grain'].includes(measuredControlSpec(part).conflictGroup ?? ''))
}

export function candidateControlApplies(encoder: string): SingleMeasuredEncoderControl[]
export function candidateControlApplies(encoder: string, control: string): boolean
export function candidateControlApplies(encoder: string, control?: string): SingleMeasuredEncoderControl[] | boolean {
  if (control === undefined) return MEASURED_CONTROL_ORDER.filter(name =>
    (measuredControlSpec(name).encoders as readonly string[]).includes(encoder))
  try { return parseMeasuredEncoderControl(control, encoder).length > 0 }
  catch { return false }
}

export function canonicalMeasuredEncoderControl(controls: readonly string[], encoder?: string): MeasuredEncoderControl | undefined {
  if (controls.length === 0) return undefined
  const singles = controls.flatMap(control => parseMeasuredEncoderControl(control, encoder))
  const ordered = [...new Set(singles)].sort((a, b) => MEASURED_CONTROL_ORDER_INDEX.get(a)! - MEASURED_CONTROL_ORDER_INDEX.get(b)!)
  return parseMeasuredEncoderControl(ordered.join('+'), encoder).join('+') as MeasuredEncoderControl
}

export function enumerateMeasuredEncoderControlCombinations(encoder: string, verifiedControls: readonly string[], maxControls = 2): MeasuredEncoderControl[] {
  if (!Number.isInteger(maxControls) || maxControls < 1) throw new Error('maxControls must be a positive integer')
  const singles = verifiedControls.map(control => parseMeasuredEncoderControl(control, encoder)).flat()
  const unique = [...new Set(singles)].sort((a, b) => MEASURED_CONTROL_ORDER_INDEX.get(a)! - MEASURED_CONTROL_ORDER_INDEX.get(b)!)
  const result: MeasuredEncoderControl[] = []
  const choose = (start: number, selected: SingleMeasuredEncoderControl[]): void => {
    if (selected.length > 0) {
      const candidate = selected.join('+') as MeasuredEncoderControl
      try {
        parseMeasuredEncoderControl(candidate, encoder)
        result.push(candidate)
      } catch {
        // A conflicting subset is not a candidate, but its extensions may
        // still be valid when a future catalogue adds another axis.
      }
    }
    if (selected.length >= maxControls) return
    for (let index = start; index < unique.length; index += 1) {
      const next = [...selected, unique[index]]
      // Extend the axes without multiplying the entire pre-existing cross-product.
      if (next.length > 2 && next.some(part => 'probeOnDemand' in measuredControlSpec(part))) continue
      choose(index + 1, next)
    }
  }
  choose(0, [])
  return result
}

export function applyMeasuredEncoderControl(args: string[], encoder: string | undefined, control?: MeasuredEncoderControl): void {
  if (!control) return
  if (!encoder) throw new Error('Measured encoder control requires a selected encoder')
  for (const single of parseMeasuredEncoderControl(control, encoder)) {
    for (const [flag, value] of measuredControlArguments(measuredControlSpec(single))) {
      const old = args.indexOf(flag)
      if (old >= 0) {
        if (old + 1 >= args.length) throw new Error(`Missing value for ${flag}`)
        args[old + 1] = value
      } else args.splice(args.length - 1, 0, flag, value)
    }
  }
}

export type MeasuredRateControlMode = 'nvenc-hevc-constqp' | 'libaom-constrained-quality'
export { validMeasuredRateControl, LIBAOM_CONSTRAINED_RATE_MAX_KBPS } from './OptimStreamSourceIdentity.mjs'

// Only native positive QPs actually exercised by the measurement host NVENC p6 controls.
export const NVENC_HEVC_CONSTQP = { preset: 'p6', qualities: [14, 18, 20, 22] } as const

/** Declared OptimStream resolution, not an encoder precision claim. The FFmpeg
 * options for x265 CRF and NVENC VBR CQ accept fractions; the rest remain discrete. */
export function optimStreamUsesNvenc(encoder: string): boolean {
  return encoder === getHardwareEncoder('NVIDIA', 'hevc') || encoder === getHardwareEncoder('NVIDIA', 'av1')
}

export function optimStreamQualityStep(encoder: string, mode?: MeasuredRateControlMode): number {
  if (mode === 'nvenc-hevc-constqp') return 1
  return encoder === getOptimizationVideoCodec('hevc').softwareEncoder || optimStreamUsesNvenc(encoder) ? 0.5 : 1
}

/** Only these hardware families have a validated measured-quality search domain.
 * Encoder names live exclusively in TranscodingCapabilities; software encoder
 * names live exclusively in OptimizationCodecPolicy.
 */
const MEASURED_HARDWARE = {
  NVIDIA: {
    hevc: { qualityDomain: 'nvenc_hevc', presets: ['p5', 'p6', 'p7'] },
    av1: { qualityDomain: 'nvenc_av1', presets: ['p5', 'p6', 'p7'] },
  },
  Intel: {
    hevc: { qualityDomain: 'qsv_hevc', presets: ['medium', 'slow', 'veryslow'] },
    av1: { qualityDomain: 'qsv_av1', presets: ['medium', 'slow', 'veryslow'] },
  },
  AMD: {
    hevc: { qualityDomain: 'amf_hevc', presets: ['speed', 'balanced', 'quality'] },
    av1: { qualityDomain: 'amf_av1', presets: ['speed', 'balanced', 'quality'] },
  },
} as const satisfies Partial<Record<GpuInfo['vendor'], Partial<Record<OptimizationVideoCodec, {
  qualityDomain: keyof typeof APP_CONFIG.transcoding.sampleQualityDomains
  presets: readonly string[]
}>>>>

const MEASURED_SOFTWARE_PRESETS = {
  hevc: ['medium', 'slow', 'slower'],
  av1: ['8', '6', '4'],
} as const satisfies Record<OptimizationVideoCodec, readonly string[]>

export function measuredOptimizationEncoderSpec(encoder: string, codec: OptimizationVideoCodec): {
  qualityDomain: keyof typeof APP_CONFIG.transcoding.sampleQualityDomains
  presets: readonly string[]
} {
  const software = getOptimizationVideoCodec(codec).softwareEncoder
  if (encoder === software) return { qualityDomain: software, presets: MEASURED_SOFTWARE_PRESETS[codec] }
  if (codec === 'av1' && encoder === 'libaom_av1') return { qualityDomain: 'libaom_av1', presets: ['8', '6', '4'] }
  for (const vendor of ['NVIDIA', 'Intel', 'AMD'] as const) {
    if (encoder === getHardwareEncoder(vendor, codec)) return MEASURED_HARDWARE[vendor][codec]
  }
  throw new Error(`Encoder ${encoder} has no validated measured-optimization quality domain for ${codec}`)
}

export function isMeasuredSoftwareEncoder(encoder: string): boolean {
  const probe = ENCODER_PROBES[encoder]
  return Boolean(probe && !probe.vendor && OPTIMIZATION_VIDEO_CODECS.some(codec => codec.value === probe.codec) && supportsMeasuredOptimizationEncoder(encoder))
}

export function supportsMeasuredOptimizationEncoder(encoder: string): boolean {
  return OPTIMIZATION_VIDEO_CODECS.some(codec => {
    try {
      measuredOptimizationEncoderSpec(encoder, codec.value)
      return true
    } catch {
      return false
    }
  })
}

/** Expand only encoder preset syntax whose FFmpeg declaration is machine-readable.
 * This is not a promise that a preset works for a particular adapter/input. */
export function usesDeclaredPresetDomain(encoder: string): boolean {
  return optimStreamUsesNvenc(encoder) || encoder === 'qsv_h265' ||
    encoder === 'qsv_av1' || encoder === 'svt_av1' || encoder === 'libaom_av1' ||
    encoder === getHardwareEncoder('AMD', 'hevc') || encoder === getHardwareEncoder('AMD', 'av1')
}

export function declaredPresetDomain(encoder: string, help: string): string[] {
  if (!usesDeclaredPresetDomain(encoder)) return []
  const lines = help.split(/\r?\n/)
  const declaration = encoder === 'libaom_av1' ? /^\s*-cpu-used\s+<int>\s/ : /^\s*-preset\s+<int>\s/
  const index = lines.findIndex(line => declaration.test(line))
  if (index < 0) return []
  const option = lines[index]
  const range = /\(from (-?\d+) to (-?\d+)\)/.exec(option)
  if (!range) return []
  const min = Number(range[1]), max = Number(range[2])
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || max < min) return []
  if (encoder === 'svt_av1' || encoder === 'libaom_av1') {
    if (encoder === 'libaom_av1' && min < 0) return []
    // Exclude the declared negative default sentinel, not other explicit
    // integers in the binary's own range. Real-input admission still applies.
    const defaultValue = /\(default (-?\d+)\)/.exec(option)
    const sentinel = defaultValue && Number(defaultValue[1]) < 0 ? Number(defaultValue[1]) : undefined
    return Array.from({ length: max - min + 1 }, (_, i) => min + i)
      .filter(value => value !== sentinel).map(String)
  }
  const options: string[] = []
  const values = new Set<number>()
  for (const line of lines.slice(index + 1)) {
    if (/^\s*-\S+\s+</.test(line)) break
    const entry = /^\s+([a-z][a-z0-9_-]*)\s+(-?\d+)\s+[A-Z.]+(?:\s|$)/i.exec(line)
    if (!entry) continue
    const [, name, raw] = entry, value = Number(raw)
    if (value < min || value > max || values.has(value) || /^auto(?:matic)?$|^default$/i.test(name)) continue
    // NVENC's modern P-series is canonical; legacy slow/medium/fast
    // selectors are not independent modern preset coordinates.
    if (optimStreamUsesNvenc(encoder) && !/^p[1-9]\d*$/.test(name)) continue
    values.add(value); options.push(name)
  }
  return options
}

export function hasDeclaredPresetDomains(
  deviceEncoders: Readonly<Record<string, readonly string[]>>, domains: unknown,
): domains is DeclaredPresetDomains {
  if (!domains || typeof domains !== 'object' || Array.isArray(domains)) return false
  const entries = domains as Record<string, unknown>
  const expected = new Set(Object.values(deviceEncoders).flat().filter(usesDeclaredPresetDomain))
  return Object.keys(entries).every(encoder => expected.has(encoder)) &&
    [...expected].every(encoder => {
      const values = entries[encoder]
      // Empty means the declaration was inspected but unavailable; never
      // substitute guessed presets for that device in a real snapshot.
      return Array.isArray(values) && new Set(values).size === values.length && values.every(value =>
        typeof value === 'string' && (encoder === 'svt_av1' ? /^(0|-?[1-9]\d*)$/.test(value) :
          encoder === 'libaom_av1' ? /^(0|[1-9]\d*)$/.test(value) && Number.isSafeInteger(Number(value)) :
          optimStreamUsesNvenc(encoder) ? /^p[1-9]\d*$/.test(value) : /^[a-z][a-z0-9_-]*$/.test(value)))
    })
}

/** Inspect only the explicit NVENC VBR CQ option. Zero means automatic, not a measured quality. */
export function declaredCqDomain(encoder: string, help: string): readonly [number, number] | null {
  if (!optimStreamUsesNvenc(encoder)) return null
  const option = help.split(/\r?\n/).find(line => /^\s*-cq\s+<float>\s/.test(line))
  if (!option || !/constant quality mode in VBR rate control/i.test(option) || !/0 means automatic/i.test(option)) return null
  const range = /\(from (\d+(?:\.\d+)?) to (\d+(?:\.\d+)?)\)/.exec(option)
  if (!range) return null
  const step = optimStreamQualityStep(encoder)
  const min = Math.max(step, Math.ceil(Number(range[1]) / step) * step)
  const max = Math.floor(Number(range[2]) / step) * step
  return validCqDomain(encoder, [min, max]) ? [min, max] : null
}

function validCqDomain(encoder: string, bounds: unknown): bounds is readonly [number, number] {
  if (!Array.isArray(bounds) || bounds.length !== 2) return false
  const [min, max] = bounds, step = optimStreamQualityStep(encoder)
  return typeof min === 'number' && typeof max === 'number' &&
    Number.isSafeInteger(min / step) && Number.isSafeInteger(max / step) && min > 0 && max >= min
}

export function hasDeclaredCqDomains(deviceEncoders: Readonly<Record<string, readonly string[]>>, domains: unknown): domains is DeclaredCqDomains {
  if (!domains || typeof domains !== 'object' || Array.isArray(domains)) return false
  const entries = domains as Record<string, unknown>
  const expected = new Set(Object.values(deviceEncoders).flat().filter(optimStreamUsesNvenc))
  return Object.keys(entries).every(encoder => expected.has(encoder)) &&
    [...expected].every(encoder => entries[encoder] === null || validCqDomain(encoder, entries[encoder]))
}

/** Retain the existing explored-domain coverage seeds, not a requirement
 * to exhaust every newly declared preset before objective acquisition. */
export function isPresetCoverageSeed(encoder: string, preset: string): boolean {
  if (!usesDeclaredPresetDomain(encoder)) return true
  const codec = ENCODER_PROBES[encoder].codec
  if (codec === 'h264') return false
  return measuredOptimizationEncoderSpec(encoder, codec).presets.includes(preset) ||
    (optimStreamUsesNvenc(encoder) && preset === 'p4')
}

export type OptimizationDevice = { encoder: string; gpuId?: string; declaredPresets?: readonly string[]; declaredCq?: readonly [number, number] }

export interface OptimizationEncoderAvailability {
  gpus: readonly Pick<GpuInfo, 'id' | 'vendor'>[]
  deviceEncoders: Readonly<Record<string, readonly string[]>>
  declaredPresetDomains?: DeclaredPresetDomains
  declaredCqDomains?: DeclaredCqDomains
  selectedGpuId?: string | null
  encoderPolicy?: OptimizationEncoderPolicy | ''
  playbackCodecs?: readonly string[]
  playbackPolicy?: string
}

/** One capability-filtered device catalogue for UI, production search and calibration. */
export function verifiedOptimizationDevices(codec: OptimizationVideoCodec, input: OptimizationEncoderAvailability): OptimizationDevice[] {
  const devices: OptimizationDevice[] = []
  const add = (encoder: string, gpuId?: string) => {
    // Historical/synthetic snapshots can lack the declaration property. A
    // real current snapshot always contains it; missing/empty declarations
    // cannot silently admit an expanded encoder domain.
    const declaration = usesDeclaredPresetDomain(encoder) && input.declaredPresetDomains !== undefined
      ? input.declaredPresetDomains[encoder] ?? [] : undefined
    if (declaration?.length === 0) return
    const cq = optimStreamUsesNvenc(encoder) && input.declaredCqDomains !== undefined
      ? input.declaredCqDomains[encoder] ?? null : undefined
    if (cq === null || cq !== undefined && !validCqDomain(encoder, cq)) return
    devices.push({ encoder, ...(gpuId === undefined ? {} : { gpuId }),
      ...(declaration === undefined ? {} : { declaredPresets: declaration }),
      ...(cq === undefined ? {} : { declaredCq: cq }) })
  }
  for (const encoder of input.deviceEncoders.software ?? []) {
    if (isMeasuredSoftwareEncoder(encoder) && ENCODER_PROBES[encoder].codec === codec) add(encoder)
  }
  for (const gpu of input.gpus) {
    const encoder = getHardwareEncoder(gpu.vendor, codec)
    if (encoder && supportsMeasuredOptimizationEncoder(encoder) && input.deviceEncoders[gpu.id]?.includes(encoder)) add(encoder, gpu.id)
  }
  return devices
}

export function availableOptimizationEncoders(codec: OptimizationVideoCodec, input: OptimizationEncoderAvailability): {
  software: boolean
  hardware: boolean
  selectedHardware: boolean
} {
  const devices = verifiedOptimizationDevices(codec, input)
  return {
    software: devices.some(device => device.gpuId === undefined),
    hardware: devices.some(device => device.gpuId !== undefined),
    selectedHardware: devices.some(device => device.gpuId !== undefined && device.gpuId === input.selectedGpuId),
  }
}

/** One policy for library-wide, series and individual-file optimization choices. */
export function supportedOptimizationCodecs(input: OptimizationEncoderAvailability): OptimizationVideoCodec[] {
  return OPTIMIZATION_VIDEO_CODECS.map(codec => codec.value).filter(codec => {
    if (input.playbackPolicy !== 'allow-transcoding' && !playbackProfileSupportsOptimizationCodec(codec, input.playbackCodecs)) return false
    const encoders = availableOptimizationEncoders(codec, input)
    if (input.encoderPolicy === 'software') return encoders.software
    if (input.encoderPolicy === 'hardware') return encoders.selectedHardware
    return encoders.software || encoders.hardware
  })
}

export function unsupportedOptimizationCodecReason(
  codec: OptimizationVideoCodec,
  input: OptimizationEncoderAvailability & {
    capabilitiesLoaded: boolean
    playbackTargetName?: string
    selectedGpuName?: string
  },
): string | undefined {
  if (supportedOptimizationCodecs(input).includes(codec)) return undefined
  if (input.playbackPolicy !== 'allow-transcoding' && !playbackProfileSupportsOptimizationCodec(codec, input.playbackCodecs)) {
    return `Not supported by ${input.playbackTargetName ?? 'the selected playback target'}.`
  }
  if (!input.capabilitiesLoaded) return 'Checking encoder support.'
  const label = getOptimizationVideoCodec(codec).shortLabel
  if (input.encoderPolicy === 'software') return `Software encoding for ${label} is unavailable.`
  if (input.encoderPolicy === 'hardware') return input.selectedGpuName
    ? `${input.selectedGpuName} cannot encode ${label} with validated measured optimization.`
    : `Choose a GPU with validated ${label} encoding support.`
  return `No validated ${label} encoder is available.`
}
