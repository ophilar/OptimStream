import { SETTING_KEYS } from '@shared/settingKeys'
import { createHash } from 'node:crypto'
import { ENCODER_CAPABILITY_SNAPSHOT_KEY } from './EncoderCapabilitySnapshotStore'
import { FfmpegEncoderCapabilityProbe, type EncoderCapabilityProbe } from './EncoderCapabilityProbe'
import type { GpuInfo } from '../utils/GpuDetector'
import { buildTranscodingCapabilities, ENCODER_PROBES, isOptimizationTargetEncoder, resolveSelectedGpuId, type TranscodingCapabilities, type DeclaredPresetDomains, type DeclaredCqDomains } from '../TranscodingCapabilities'
import { hasDeclaredPresetDomains, hasDeclaredCqDomains } from './OptimizationEncoderPolicy'

interface TranscodingCapabilitiesCacheRecord {
  fingerprint: string
  detectedAt: string
  deviceEncoders: Record<string, string[]>
  declaredPresetDomains?: DeclaredPresetDomains
  declaredCqDomains?: DeclaredCqDomains
}

export interface EncoderCapabilityEnvironment {
  getFFmpegPath(): string | null
  isFFmpegAvailable(): Promise<boolean>
  storage?: {
    get(key: string): Promise<string | null | undefined>
    set(key: string, value: string): Promise<void>
  }
  log?: (level: 'info' | 'debug' | 'warn', category: string, message: string) => void
  softwareOnly?: boolean
}
/** A cached capability matrix is conclusive only for verified target encoders.
 * A no-device inventory needs usable software evidence, not an empty matrix. */
export function hasDurableEncoderEvidence(gpus: readonly GpuInfo[], encoders: Record<string, string[]>): boolean {
  return !gpus.length
    ? Boolean(encoders.software?.some(encoder => !ENCODER_PROBES[encoder]?.vendor && isOptimizationTargetEncoder(encoder)))
    : gpus.some(gpu => gpu.encoderDeviceSelector !== undefined && encoders[gpu.id]?.some(isOptimizationTargetEncoder))
}

export class EncoderCapabilityService {
  private capabilitiesPromise: Promise<TranscodingCapabilities> | null = null
  private capabilitiesCachedAt = 0

  private readonly probe: EncoderCapabilityProbe
  private readonly experimentalProbe: boolean

  constructor(private readonly environment: EncoderCapabilityEnvironment, probe?: EncoderCapabilityProbe) {
    this.probe = probe ?? new FfmpegEncoderCapabilityProbe(environment)
    this.experimentalProbe = probe !== undefined
  }

  async checkAvailability(): Promise<{ ffmpeg: boolean }> {
    return { ffmpeg: await this.environment.isFFmpegAvailable() }
  }

  invalidate(): void {
    this.capabilitiesPromise = null
    this.capabilitiesCachedAt = 0
  }

  async getCapabilities(options: { refresh?: boolean; verifyEnvironment?: boolean } = {}): Promise<TranscodingCapabilities> {
    const cacheFresh = Date.now() - this.capabilitiesCachedAt < 10 * 60 * 1000
    if (this.capabilitiesPromise && !options.refresh && !options.verifyEnvironment && cacheFresh) return this.capabilitiesPromise
    this.capabilitiesCachedAt = Date.now()
    let reusable = false
    const promise = (async () => {
      const discoveryStartedAt = performance.now()
      const availability = await this.checkAvailability()
      const gpus = this.environment.softwareOnly || !availability.ffmpeg ? [] : await this.probe.discover(options, cacheFresh)
      this.environment.log?.('debug', '[TranscodingService]', 'Device discovery timing: ' + JSON.stringify({
        wallMs: Math.round(performance.now() - discoveryStartedAt), devices: gpus.length,
      }))
      const persistedSelection = await this.environment.storage?.get(SETTING_KEYS.selected_transcoding_gpu_id)
      const selectedGpuId = resolveSelectedGpuId(gpus, persistedSelection)
      const fingerprintStartedAt = performance.now()
      const probeFingerprint = await this.probe.fingerprint(availability.ffmpeg, gpus)
      this.environment.log?.('debug', '[TranscodingService]', 'Capability fingerprint timing: ' + JSON.stringify({
        wallMs: Math.round(performance.now() - fingerprintStartedAt),
      }))
      if (!probeFingerprint.trim()) throw new Error('Encoder capability probe requires an environment fingerprint')
      const fingerprint = this.experimentalProbe ? createHash('sha256').update(JSON.stringify(['experimental-capability-probe', probeFingerprint])).digest('hex') : probeFingerprint
      if (!availability.ffmpeg) {
        this.environment.log?.('warn', '[TranscodingService]', 'FFmpeg is unavailable; no encoders were probed')
        return { ...buildTranscodingCapabilities(availability, gpus, selectedGpuId, { software: [] }, {}, {}), snapshotFingerprint: fingerprint }
      }
      if (!options.refresh && !this.experimentalProbe) {
        const cachedSnapshot = await this.environment.storage?.get(ENCODER_CAPABILITY_SNAPSHOT_KEY)
        if (cachedSnapshot) {
          const cached = JSON.parse(cachedSnapshot) as TranscodingCapabilitiesCacheRecord
          if (cached.fingerprint === fingerprint && hasDurableEncoderEvidence(gpus, cached.deviceEncoders)) {
            let domains = cached.declaredPresetDomains, cq = cached.declaredCqDomains
            if ((!hasDeclaredPresetDomains(cached.deviceEncoders, domains) || !hasDeclaredCqDomains(cached.deviceEncoders, cq)) && this.probe.declareEncoderDomains) {
              // Upgrade the same matching snapshot from help only. No repeat
              // of an already proven hardware/default-encode capability.
              const declaration = await this.probe.declareEncoderDomains(cached.deviceEncoders)
              domains = declaration.declaredPresetDomains
              cq = declaration.declaredCqDomains
              if (declaration.failures.length) this.environment.log?.('warn', '[TranscodingService]', declaration.failures.join('; '))
              if (hasDeclaredPresetDomains(cached.deviceEncoders, domains) && hasDeclaredCqDomains(cached.deviceEncoders, cq))
                await this.environment.storage?.set(ENCODER_CAPABILITY_SNAPSHOT_KEY, JSON.stringify({ ...cached, declaredPresetDomains: domains, declaredCqDomains: cq }))
            }
            if (hasDeclaredPresetDomains(cached.deviceEncoders, domains) && hasDeclaredCqDomains(cached.deviceEncoders, cq)) {
              for (const [encoder, presets] of Object.entries(domains)) if (!presets.length)
                this.environment.log?.('warn', '[TranscodingService]', `No explicit declared preset domain for ${encoder}; not admitting guessed presets`)
              for (const [encoder, bounds] of Object.entries(cq)) if (bounds === null)
                this.environment.log?.('warn', '[TranscodingService]', `No explicit declared VBR CQ domain for ${encoder}; not admitting guessed quality bounds`)
              this.environment.log?.('info', '[TranscodingService]', `Reusing verified encoder capabilities captured at ${cached.detectedAt}`)
              reusable = true
              const capabilities = buildTranscodingCapabilities(availability, gpus, selectedGpuId, cached.deviceEncoders, domains, cq)
              return { ...capabilities, detectedAt: cached.detectedAt, snapshotFingerprint: fingerprint }
            }
          }
          this.environment.log?.('info', '[TranscodingService]', 'Encoder capability environment changed or prior hardware probe found no target encoders; probing again')
        }
      } else if (options.refresh) {
        this.environment.log?.('info', '[TranscodingService]', 'Refreshing encoder capability snapshot by request')
      }
      const probeStartedAt = performance.now()
      const encoderProbe = await this.probe.probe(gpus)
      this.environment.log?.('debug', '[TranscodingService]', 'Capability matrix timing: ' + JSON.stringify({
        wallMs: Math.round(performance.now() - probeStartedAt), hardwareTimedOut: encoderProbe.hardwareTimedOut,
      }))
      if (encoderProbe.failures.length > 0) {
        this.environment.log?.('warn', '[TranscodingService]', `FFmpeg capability detection: ${encoderProbe.failures.join('; ')}`)
      }
      const domains = encoderProbe.declaredPresetDomains, cq = encoderProbe.declaredCqDomains
      if (!this.experimentalProbe && (!hasDeclaredPresetDomains(encoderProbe.deviceEncoders, domains) || !hasDeclaredCqDomains(encoderProbe.deviceEncoders, cq)))
        throw new Error('Current encoder capability probe lacks complete encoder domain declaration evidence')
      const capabilities = buildTranscodingCapabilities(availability, gpus, selectedGpuId, encoderProbe.deviceEncoders, domains, cq)
      const durable = !encoderProbe.hardwareTimedOut && hasDurableEncoderEvidence(gpus, capabilities.deviceEncoders)
      if (durable && !this.experimentalProbe) {
        await this.environment.storage?.set(ENCODER_CAPABILITY_SNAPSHOT_KEY, JSON.stringify({ fingerprint, detectedAt: capabilities.detectedAt, deviceEncoders: capabilities.deviceEncoders, declaredPresetDomains: domains, declaredCqDomains: cq } satisfies TranscodingCapabilitiesCacheRecord))
      }
      reusable = durable
      this.environment.log?.('info', '[TranscodingService]', `Hardware snapshot captured at ${capabilities.detectedAt}: ${gpus.length} GPU(s), device encoders=${JSON.stringify(capabilities.deviceEncoders)}`)
      return { ...capabilities, snapshotFingerprint: fingerprint }
    })().catch(error => {
      reusable = false
      throw error
    }).finally(() => {
      // Coalesce in-flight callers but never reuse an inconclusive result or a rejection.
      if (!reusable && this.capabilitiesPromise === promise) this.invalidate()
    })
    this.capabilitiesPromise = promise
    return promise
  }

  /** Shared applicability check; consumers may explicitly recheck the environment. */
  async getCurrentCapabilityFingerprint(options: { verifyEnvironment?: boolean } = {}): Promise<string> {
    return this.getCapabilitySnapshotFingerprint(await this.getCapabilities(options))
  }

  getCapabilitySnapshotFingerprint(capabilities: TranscodingCapabilities): string {
    if (!capabilities.snapshotFingerprint) throw new Error('Transcoding capability snapshot has no environment fingerprint')
    const deviceEncoders = Object.entries(capabilities.deviceEncoders).sort(([a], [b]) => a.localeCompare(b)).map(([id, encoders]) => [id, [...encoders].sort()])
    const declaredPresetDomains = capabilities.declaredPresetDomains === undefined ? undefined :
      Object.entries(capabilities.declaredPresetDomains).sort(([a], [b]) => a.localeCompare(b))
    const declaredCqDomains = capabilities.declaredCqDomains === undefined ? undefined :
      Object.entries(capabilities.declaredCqDomains).sort(([a], [b]) => a.localeCompare(b))
    return createHash('sha256').update(JSON.stringify({ environment: capabilities.snapshotFingerprint, deviceEncoders,
      ...(declaredPresetDomains === undefined ? {} : { declaredPresetDomains }),
      ...(declaredCqDomains === undefined ? {} : { declaredCqDomains }) })).digest('hex')
  }

  async setSelectedGpu(gpuId: string | null): Promise<TranscodingCapabilities> {
    const capabilities = await this.getCapabilities()
    if (gpuId !== null && !capabilities.gpus.some(gpu => gpu.id === gpuId)) {
      throw new Error(`Requested GPU ID "${gpuId}" is not available.`)
    }
    if (!this.experimentalProbe) await this.environment.storage?.set(SETTING_KEYS.selected_transcoding_gpu_id, gpuId || '')
    this.capabilitiesPromise = Promise.resolve({ ...capabilities, selectedGpuId: gpuId })
    return this.capabilitiesPromise
  }
}
