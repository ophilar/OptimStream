import { expect, it } from 'vitest'
import { readWindowsDxgiAdapters } from '@main/services/transcoding/WindowsDxgiInventory'
import { FfmpegEncoderCapabilityProbe } from '@main/services/transcoding/EncoderCapabilityProbe'
import { runOptimStreamMediaProcess } from '@main/services/transcoding/OptimStreamMediaProcess'

it.runIf(process.platform === 'win32' && process.env.TOTALITY_FFMPEG_SMOKE === '1')(
  'verifies every real DXGI hardware index without probing software adapters', async () => {
    const native = await readWindowsDxgiAdapters()
    const physical = native.filter(adapter => !adapter.Software)
    const probe = new FfmpegEncoderCapabilityProbe({
      getFFmpegPath: () => 'ffmpeg',
      isFFmpegAvailable: async () => Boolean((await runOptimStreamMediaProcess('ffmpeg', ['-version'])).stdout),
    })
    const detected = await probe.discover()
    expect(detected.map(gpu => gpu.encoderDeviceSelector)).toEqual(physical.map(adapter => ({
      kind: 'directx', index: adapter.Index, vendorId: adapter.VendorId, deviceId: adapter.DeviceId,
    })))
    expect(detected.map(gpu => gpu.name)).toEqual(physical.map(adapter => adapter.Name.trim()))

    // The real ffprobe executable cannot initialize a D3D11 encoder device.
    // Any actual hardware index must produce an explicit error, not a false
    // end-of-inventory or a successful empty capability list.
    if (physical.length) {
      const incompatible = new FfmpegEncoderCapabilityProbe({
        getFFmpegPath: () => 'ffprobe',
        isFFmpegAvailable: async () => Boolean((await runOptimStreamMediaProcess('ffprobe', ['-version'])).stdout),
      })
      await expect(incompatible.discover()).rejects.toThrow('FFmpeg cannot verify DXGI hardware adapter')
    }
  }, 45_000)
