import { MediaProcessExitError, runOptimStreamMediaProcess } from './OptimStreamMediaProcess'
import { createHash } from 'node:crypto'
import * as os from 'node:os'
import * as path from 'node:path'
import { readFile } from 'node:fs/promises'
import { createScoringDemandSnapshotStore } from './EncoderCapabilitySnapshotStore'
import type { ScoringBatchResourceOwner, ScoringBatchResources } from '../OptimizationEngine'
import { APP_CONFIG } from '@main/config'
import { PathUtils } from '../utils/PathUtils'
import { GpuDetector, type GpuInfo } from '../utils/GpuDetector'
import { getErrorMessage } from '../utils/errorUtils'
import { ENCODER_PROBES, isOptimizationTargetEncoder, encoderDeviceInitializationArgs, type EncoderProbeDefinition, type DeclaredPresetDomains, type DeclaredCqDomains } from '../TranscodingCapabilities'
import { declaredPresetDomain, usesDeclaredPresetDomain, declaredCqDomain, optimStreamUsesNvenc } from './OptimizationEncoderPolicy'
import type { EncoderCapabilityEnvironment } from './EncoderCapabilityService'
import { grainRemovalInputArgs, grainRemovalVideoFilter, type GrainRemovalRequest, type ResolvedGrainRemoval } from './GrainPolicy'

/** The same platform hardware-probe boundary reads live scoring headroom.
 * No background monitor or guessed commit limit. Missing measured demand or
 * unavailable native platform evidence admits a single score partition. */
export function createScoringResourceOwner(directory: string): ScoringBatchResourceOwner {
  const store = createScoringDemandSnapshotStore(directory)
  type Demand = Extract<ScoringBatchResources, { status: 'available' }>['demand'] & { observedSavingMs: number; exactParity: true; helperSha256: string; resourceEvidence: 'sampled-process-peak-v1' }
  let demands: Promise<Demand[]> | undefined
  let helperIdentity: Promise<string> | undefined
  const unavailable = (reason: string): ScoringBatchResources => ({ status: 'unavailable', reason })
  return async (identity, signal) => {
    if (process.platform !== 'win32') return unavailable('platform-current-commit-evidence-unavailable')
    demands ??= store.read().then(raw => {
      if (!raw) return []
      const value = JSON.parse(raw)
      return Array.isArray(value) ? value.filter(row => row && row.exactParity === true && typeof row.identity === 'string' &&
        Number.isFinite(row.observedSavingMs) && row.observedSavingMs > 0 && row.resourceEvidence === 'sampled-process-peak-v1' && /^[a-f0-9]{64}$/.test(row.helperSha256)) : []
    })
    const matches = (await demands).filter(row => row.identity === identity)
    if (matches.length !== 1) return unavailable('no-exact-measured-pair-demand')
    const demand = matches[0]
    const started = performance.now()
    const helper = path.join(directory, 'optimstream-host-headroom.exe')
    helperIdentity ??= readFile(helper).then(bytes => createHash('sha256').update(bytes).digest('hex'))
    if (await helperIdentity !== demand.helperSha256) return unavailable('unverified-native-headroom-helper')
    const requestSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(3000)]) : AbortSignal.timeout(3000)
    // The one-shot native helper calls the Windows OS commit/physical API;
    // NVIDIA inventory is the existing platform GPU query, with exact UUID.
    const [host, gpu] = await Promise.all([
      runOptimStreamMediaProcess(helper, [], requestSignal),
      runOptimStreamMediaProcess(PathUtils.resolveExecutablePath('nvidia-smi'), ['--query-gpu=uuid,memory.free','--format=csv,noheader,nounits'], requestSignal),
    ])
    const hostFields = host.stdout.trim().split(',')
    const devices = gpu.stdout.trim().split(/\r?\n/).filter(Boolean).map(line => line.split(',').map(value => value.trim()))
    if (hostFields.length !== 2 || hostFields.some(value => !/^\d+$/.test(value)) || devices.length !== 1 || devices[0].length !== 2 ||
        devices[0][0] !== demand.deviceId || !/^\d+$/.test(devices[0][1])) return unavailable('unverified-current-device-or-host-headroom')
    if (performance.now() - started >= demand.observedSavingMs) return unavailable('admission-cost-exceeds-observed-saving')
    return { status: 'available', demand, headroom: { deviceId: devices[0][0], commitBytes: Number(hostFields[0]),
      physicalBytes: Number(hostFields[1]), videoBytes: Number(devices[0][1]) * 1048576 } }
  }
}

/** Resolve Vulkan independently of DXGI ordinal order. The full Vulkan name is
 * usable as a stock FFmpeg selector only after the physical identity and unique
 * substring match have been proved. Never use the current default device. */
export async function resolveVulkanGrainRemoval(
  ffmpegPath: string, request: GrainRemovalRequest, gpus: readonly GpuInfo[],
  pixelFormat: string | undefined, signal?: AbortSignal,
): Promise<ResolvedGrainRemoval> {
  if (pixelFormat !== 'yuv420p' && pixelFormat !== 'yuv420p10le')
    throw new Error('GPU grain removal requires native 8-bit or 10-bit planar 4:2:0')
  const gpu = gpus.find(entry => entry.id === request.gpuId)
  const selector = gpu?.encoderDeviceSelector
  if (!gpu || selector?.kind !== 'directx')
    throw new Error('GPU grain removal has no verified DirectX physical-device identity')
  const budget = signal ? AbortSignal.any([signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000)
  const binary = PathUtils.resolveExecutablePath(ffmpegPath)
  const inventory = await runOptimStreamMediaProcess(PathUtils.resolveExecutablePath('vulkaninfo'), ['--summary'], budget)
  const value = (section: string, key: string) => new RegExp(`^\\s*${key}\\s*=\\s*(.+)$`, 'm').exec(section)?.[1].trim()
  const devices = inventory.stdout.split(/^GPU\d+:\s*$/m).slice(1).map(section => ({
    deviceName: value(section, 'deviceName'), deviceUuid: value(section, 'deviceUUID'),
    vendorId: value(section, 'vendorID')?.replace(/^0x/i, '').toLowerCase(),
    deviceId: value(section, 'deviceID')?.replace(/^0x/i, '').toLowerCase(),
    driverVersion: value(section, 'driverVersion'),
  }))
  const matches = devices.filter(device => device.vendorId === selector.vendorId.toLowerCase() &&
    device.deviceId === selector.deviceId.toLowerCase() && device.deviceName === gpu.name)
  const device = matches[0]
  if (matches.length !== 1 || !device.deviceName || !device.deviceUuid ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(device.deviceUuid) ||
      !device.vendorId || !device.deviceId || !device.driverVersion || /[,:=\\\x00-\x1f]/.test(device.deviceName) ||
      devices.filter(entry => entry.deviceName?.includes(device.deviceName!)).length !== 1 ||
      devices.filter(entry => entry.deviceUuid === device.deviceUuid).length !== 1)
    throw new Error('GPU grain removal Vulkan device identity is missing or ambiguous')
  const version = await runOptimStreamMediaProcess(binary, ['-version'], budget)
  const filterHelp = await runOptimStreamMediaProcess(binary, ['-hide_banner', '-h', 'filter=nlmeans_vulkan'], budget)
  const transform: ResolvedGrainRemoval = {
    ...request, deviceName: device.deviceName, deviceUuid: device.deviceUuid,
    vendorId: device.vendorId, deviceId: device.deviceId, driverVersion: device.driverVersion,
    pixelFormat, ffmpegFingerprint: createHash('sha256').update(JSON.stringify([version.stdout, filterHelp.stdout])).digest('hex'),
  }
  // A bounded native-format capability frame verifies the exact requested
  // selector and filter parameters, not merely the existence of Vulkan.
  const probe = await runOptimStreamMediaProcess(binary, [
    '-hide_banner', '-loglevel', 'verbose', ...grainRemovalInputArgs(transform),
    '-f', 'lavfi', '-i', `testsrc2=size=${APP_CONFIG.transcoding.encoderProbeWidth}x${APP_CONFIG.transcoding.encoderProbeHeight}:rate=1:duration=1,format=${pixelFormat}`,
    '-noauto_conversion_filters', '-vf', grainRemovalVideoFilter(transform), '-frames:v', '1',
    '-c:v', 'wrapped_avframe', '-pix_fmt', pixelFormat, '-f', 'null', '-',
  ], budget)
  const selected = /Device \d+ selected: (.+) \([^)]+\) \(0x([0-9a-f]+)\)/i.exec(probe.stderr)
  if (selected?.[1] !== transform.deviceName || selected?.[2].toLowerCase() !== transform.deviceId)
    throw new Error('FFmpeg did not prove the selected Vulkan physical device')
  return transform
}

export interface EncoderProbeOptions {
  refresh?: boolean
  verifyEnvironment?: boolean
}

export interface EncoderProbeResult {
  deviceEncoders: Record<string, string[]>
  declaredPresetDomains?: DeclaredPresetDomains
  declaredCqDomains?: DeclaredCqDomains
  failures: string[]
  hardwareTimedOut: boolean
}

/** Verified physical-device inventory and encoder availability. The service
 * owns snapshot persistence, reuse, device selection and capability matrices. */
export interface EncoderCapabilityProbe {
  discover(options: EncoderProbeOptions, cacheFresh: boolean): Promise<GpuInfo[]>
  fingerprint(ffmpegAvailable: boolean, gpus: GpuInfo[]): Promise<string>
  probe(gpus: GpuInfo[]): Promise<EncoderProbeResult>
  declareEncoderDomains?(deviceEncoders: Record<string, string[]>): Promise<{ declaredPresetDomains: DeclaredPresetDomains; declaredCqDomains: DeclaredCqDomains; failures: string[] }>
}

/** One synthetic one-frame capability command; real-input admission uses the measured sample encoder. */
export function buildEncoderCapabilityProbeArgs(
  device: EncoderProbeDefinition, initializationArgs: readonly string[] = [], encoderArgs: readonly string[] = [],
): string[] {
  return [
    '-v', 'error', ...initializationArgs,
    '-f', 'lavfi', '-i', `testsrc2=size=${APP_CONFIG.transcoding.encoderProbeWidth}x${APP_CONFIG.transcoding.encoderProbeHeight}`,
    '-frames:v', '1', '-c:v', device.ffmpegName,
    ...encoderArgs, ...(device.arguments ?? []), '-f', 'null', '-',
  ]
}

export class FfmpegEncoderCapabilityProbe implements EncoderCapabilityProbe {
  constructor(private readonly environment: EncoderCapabilityEnvironment) {}

  async discover(options: EncoderProbeOptions, cacheFresh: boolean): Promise<GpuInfo[]> {
    if (process.platform === 'win32') {
      const ffmpegPath = this.environment.getFFmpegPath()
      if (!ffmpegPath) throw new Error('FFmpeg path is unavailable for Windows GPU discovery')
      return this.resolveGpuEncoderDevices(await this.detectWindowsGpusWithFfmpeg(ffmpegPath))
    }
    return this.resolveGpuEncoderDevices(await GpuDetector.detectGpus())
  }

  private async detectWindowsGpusWithFfmpeg(ffmpegPath: string): Promise<GpuInfo[]> {
    const gpus: GpuInfo[] = []
    const identities = new Set<string>()
    for (let adapterIndex = 0; ; adapterIndex++) {
      const result = await this.runCapabilityProcess(ffmpegPath, [
        '-hide_banner', '-loglevel', 'info',
        '-init_hw_device', `d3d11va=adapter:${adapterIndex}`,
        '-f', 'lavfi', '-i', 'color=c=black:s=16x16:d=0.04',
        '-frames:v', '1', '-f', 'null', '-',
      ])
      const match = result.code === 0 && result.output.match(/Using device ([0-9a-f]{4}):([0-9a-f]{4}) \((.+)\)\./i)
      if (!match) break
      const [, vendorId, deviceId, name] = match
      const vendor = GpuDetector.parseVendor(name)
      const stableVendorId = vendorId.toLowerCase()
      const stableDeviceId = deviceId.toLowerCase()
      const identity = `${stableVendorId}-${stableDeviceId}`
      if (identities.has(identity)) throw new Error(`Duplicate Windows GPU identity ${identity}; refusing ambiguous adapter mapping`)
      identities.add(identity)
      gpus.push({
        id: `win-d3d11-${identity}`,
        name: name.trim(), vendor,
        encoderDeviceSelector: { kind: 'directx', index: adapterIndex, vendorId: stableVendorId, deviceId: stableDeviceId },
      })
    }
    this.environment.log?.('info', '[TranscodingService]', `FFmpeg D3D11 GPU discovery found ${gpus.length} adapter(s): ${JSON.stringify(gpus.map(gpu => ({ id: gpu.id, name: gpu.name, vendor: gpu.vendor, selector: gpu.encoderDeviceSelector })))}`)
    return gpus
  }

  async fingerprint(ffmpegAvailable: boolean, gpus: GpuInfo[]): Promise<string> {
    const ffmpegPath = this.environment.getFFmpegPath()
    if (ffmpegAvailable && !ffmpegPath) throw new Error('Available FFmpeg has no executable path')
    const ffmpegBuild = ffmpegAvailable && ffmpegPath ? await runOptimStreamMediaProcess(
      PathUtils.resolveExecutablePath(ffmpegPath), ['-hide_banner', '-version'], AbortSignal.timeout(5000),
    ).then(({ stdout, stderr }) => stdout + stderr) : 'unavailable'
    const environment = JSON.stringify({
      ffmpegAvailable,
      encoderRegistry: ENCODER_PROBES,
      platform: process.platform,
      systemRelease: os.release(),
      ffmpegPath: ffmpegPath ? PathUtils.resolveExecutablePath(ffmpegPath) : null,
      ffmpegBuild,
      gpus: [...gpus].sort((a, b) => a.id.localeCompare(b.id)).map(gpu => {
        const { id, name, vendor, driverVersion, encoderDeviceSelector, renderDevicePath } = gpu
        return { id, name, vendor, driverVersion, encoderDeviceSelector, renderDevicePath,
          // Capability and ordinary encoding now share this device identity.
          // The exact candidate command binds the per-source frame route.
          initializationArgs: this.getEncoderDeviceInitializationArgs(gpu), }
      }),
    })
    return createHash('sha256').update(environment).digest('hex')
  }

  private async resolveGpuEncoderDevices(gpus: GpuInfo[]): Promise<GpuInfo[]> {
    if (!gpus.length) return gpus
    const ffmpegPath = this.environment.getFFmpegPath()
    if (!ffmpegPath) return gpus
    // Windows discovery already enumerates and pins the FFmpeg DirectX adapters.
    if (process.platform === 'linux') return this.resolveLinuxEncoderDevices(gpus, ffmpegPath)
    return gpus
  }

  private async resolveLinuxEncoderDevices(gpus: GpuInfo[], ffmpegPath: string): Promise<GpuInfo[]> {
    const mappedGpus = gpus.map(gpu => gpu.vendor === 'Intel' && gpu.renderDevicePath
      ? { ...gpu, encoderDeviceSelector: { kind: 'drm' as const, path: gpu.renderDevicePath } }
      : gpu)
    const nvidiaGpus = mappedGpus.filter(gpu => gpu.vendor === 'NVIDIA')
    if (!nvidiaGpus.length) return mappedGpus
    let inventory: { code: number | null; output: string }
    try {
      inventory = await this.runCapabilityProcess('nvidia-smi', ['--query-gpu=pci.bus_id,name', '--format=csv,noheader,nounits'])
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
      this.environment.log?.('warn', '[TranscodingService]', `NVIDIA PCI inventory unavailable: ${getErrorMessage(error)}`)
      return mappedGpus
    }
    if (inventory.code !== 0) {
      this.environment.log?.('warn', '[TranscodingService]', `NVIDIA PCI inventory unavailable: ${inventory.output || `exit code ${inventory.code}`}`)
      return mappedGpus
    }
    const nvidiaDevices = inventory.output.split(/\r?\n/).filter(Boolean).map(line => {
      const [busId, ...name] = line.split(',').map(part => part.trim())
      const [domain, bus, deviceFunction] = busId.split(':')
      const pciAddress = `${domain.slice(-4).padStart(4, '0')}:${bus}:${deviceFunction}`.toLowerCase()
      return { pciAddress, name: name.join(',') }
    })
    const nvencListing = await this.runCapabilityProcess(ffmpegPath, [
      '-hide_banner', '-loglevel', 'verbose', '-f', 'lavfi', '-i', 'color=c=black:s=16x16:d=0.04',
      '-frames:v', '1', '-c:v', 'h264_nvenc', '-gpu', 'list', '-f', 'null', '-',
    ])
    const nvencDevices = [...nvencListing.output.matchAll(/GPU #(\d+)\s*-\s*<\s*(.+?)\s*>/gi)]
      .map(match => ({ index: Number(match[1]), name: match[2].trim() }))
    return mappedGpus.map(gpu => {
      if (gpu.vendor !== 'NVIDIA') return gpu
      const pciMatches = nvidiaDevices.filter(device => gpu.id.endsWith(device.pciAddress))
      const nvencMatches = nvencDevices.filter(device => pciMatches.some(pci => {
        const inventoryName = pci.name.replace(/^NVIDIA\s+/i, '').trim()
        return inventoryName.localeCompare(device.name.replace(/^NVIDIA\s+/i, '').trim(), undefined, { sensitivity: 'accent' }) === 0
      }))
      if (pciMatches.length !== 1 || nvencMatches.length !== 1) {
        this.environment.log?.('warn', '[TranscodingService]', `Physical NVENC selector unresolved for ${gpu.name}: PCI matches=${pciMatches.length}, NVENC matches=${nvencMatches.length}`)
        return gpu
      }
      this.environment.log?.('info', '[TranscodingService]', `Mapped ${gpu.name} to NVENC device ${nvencMatches[0].index}`)
      return { ...gpu, encoderDeviceSelector: { kind: 'nvenc', index: nvencMatches[0].index } }
    })
  }

  private async runCapabilityProcess(binary: string, args: string[], timeoutMs = 5000): Promise<{ code: number; output: string }> {
    try {
      const { stdout, stderr } = await runOptimStreamMediaProcess(PathUtils.resolveExecutablePath(binary), args, AbortSignal.timeout(timeoutMs))
      return { code: 0, output: stdout + stderr }
    } catch (error) {
      // GPU listing and unsupported encoders may exit nonzero with useful diagnostics.
      if (error instanceof MediaProcessExitError && error.code !== null) {
        return { code: error.code, output: error.stdout + error.stderr }
      }
      throw error
    }
  }

  async probe(gpus: GpuInfo[]): Promise<EncoderProbeResult> {
    const ffmpegPath = this.environment.getFFmpegPath()
    if (!ffmpegPath) throw new Error('FFmpeg path is unavailable')
    const encoderListing = await this.runCapabilityProcess(ffmpegPath, ['-hide_banner', '-encoders'])
    if (encoderListing.code !== 0) throw new Error(`FFmpeg encoder probe exited with code ${encoderListing.code}: ${encoderListing.output}`)
    const ffmpegNames = [...encoderListing.output.matchAll(/^\s*[A-Z.]+\s+(\S+)/gm)].map(match => match[1])
    const encoderByFfmpegName = new Map(Object.entries(ENCODER_PROBES).map(([encoder, probe]) => [probe.ffmpegName, encoder]))
    const encoderNames = ffmpegNames.flatMap(name => {
      const encoder = encoderByFfmpegName.get(name)
      return encoder ? [encoder] : []
    })
    this.environment.log?.('debug', '[TranscodingService]', `FFmpeg encoder verification completed: ${ffmpegNames.length} encoders found`)
    const deviceEncoders: Record<string, string[]> = {}
    const failures: string[] = []
    if (!encoderNames.some(isOptimizationTargetEncoder))
      failures.push('Selected encoding FFmpeg lists no supported HEVC or AV1 encoders; ffmpegPath must select an encoder-capable FFmpeg, not a scoring-only VMAFx executable.')
    let hardwareTimedOut = false

    for (const gpu of gpus) {
      const encoders: string[] = []
      const encoderInitializationArgs = this.getEncoderDeviceInitializationArgs(gpu)
      if (!encoderInitializationArgs) {
        failures.push(`No adapter-pinned FFmpeg device selector is available for ${gpu.name} on ${process.platform}`)
        deviceEncoders[gpu.id] = []
        continue
      }
      for (const encoder of encoderNames) {
        const device = ENCODER_PROBES[encoder]
        if (device.vendor !== gpu.vendor) continue
        const encoderArgs = process.platform === 'linux' && gpu.vendor === 'NVIDIA'
          ? ['-gpu', String(gpu.encoderDeviceSelector?.kind === 'nvenc' ? gpu.encoderDeviceSelector.index : ''), '-vf', 'format=nv12']
          : ['-vf', 'format=nv12,hwupload']
        const startedAt = performance.now()
        const result = await this.runCapabilityProcess(ffmpegPath,
          buildEncoderCapabilityProbeArgs(device, encoderInitializationArgs, encoderArgs), 30000).catch(error => {
          // Only a confirmed timeout is candidate-local. Unconfirmed termination is fatal.
          if (!(error instanceof DOMException && error.name === 'TimeoutError')) throw error
          hardwareTimedOut = true
          return { code: null, output: 'FFmpeg hardware probe timed out' }
        })
        this.environment.log?.('debug', '[TranscodingService]', 'Encoder probe timing: ' + JSON.stringify({
          encoder, gpuId: gpu.id, wallMs: Math.round(performance.now() - startedAt), exitCode: result.code,
        }))
        if (result.code === 0) encoders.push(encoder)
        else failures.push(`Encoder ${encoder} on ${gpu.name} [${JSON.stringify(gpu.encoderDeviceSelector)}]: ${result.output || `FFmpeg exited with code ${result.code}`}`)
      }
      deviceEncoders[gpu.id] = encoders
    }
    const softwareEncoders: string[] = []
    for (const encoder of encoderNames) {
      const device = ENCODER_PROBES[encoder]
      if (device.vendor) continue
      const startedAt = performance.now()
      const result = await this.runCapabilityProcess(ffmpegPath, buildEncoderCapabilityProbeArgs(device), 30000)
      this.environment.log?.('debug', '[TranscodingService]', 'Encoder probe timing: ' + JSON.stringify({
        encoder, gpuId: 'software', wallMs: Math.round(performance.now() - startedAt), exitCode: result.code,
      }))
      if (result.code === 0) softwareEncoders.push(encoder)
      else failures.push(`Encoder ${encoder} (software): ${result.output || `FFmpeg exited with code ${result.code}`}`)
    }
    deviceEncoders.software = softwareEncoders

    const declarations = await this.declareEncoderDomains(deviceEncoders)
    return { deviceEncoders, declaredPresetDomains: declarations.declaredPresetDomains, declaredCqDomains: declarations.declaredCqDomains,
      failures: [...failures, ...declarations.failures], hardwareTimedOut }
  }

  /** One syntax inspection per proven encoder/binary, not one encode per preset or adapter. */
  async declareEncoderDomains(deviceEncoders: Record<string, string[]>) {
    const ffmpegPath = this.environment.getFFmpegPath()
    if (!ffmpegPath) throw new Error('FFmpeg path is unavailable for encoder domain declaration')
    const declaredPresetDomains: DeclaredPresetDomains = {}
    const declaredCqDomains: DeclaredCqDomains = {}
    const failures: string[] = []
    for (const encoder of new Set(Object.values(deviceEncoders).flat().filter(usesDeclaredPresetDomain))) {
      const declaration = await this.runCapabilityProcess(ffmpegPath, ['-hide_banner', '-h', `encoder=${ENCODER_PROBES[encoder].ffmpegName}`])
      const presets = declaration.code === 0 ? declaredPresetDomain(encoder, declaration.output) : []
      declaredPresetDomains[encoder] = presets
      if (!presets.length) failures.push(`No explicit declared preset domain for ${encoder}; not admitting guessed presets`)
      if (optimStreamUsesNvenc(encoder)) {
        const cq = declaration.code === 0 ? declaredCqDomain(encoder, declaration.output) : null
        declaredCqDomains[encoder] = cq
        if (!cq) failures.push(`No explicit declared VBR CQ domain for ${encoder}; not admitting guessed quality bounds`)
      }
    }
    return { declaredPresetDomains, declaredCqDomains, failures }
  }

  private getEncoderDeviceInitializationArgs(gpu: GpuInfo): string[] | undefined {
    return encoderDeviceInitializationArgs(gpu.vendor, gpu.encoderDeviceSelector)
  }

}
