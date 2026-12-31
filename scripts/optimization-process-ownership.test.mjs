import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'

test('native and SSR OptimStream modules share one real process affinity initialization', {
  skip: process.platform !== 'win32' ? 'Windows affinity ownership' : false,
}, async () => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const native = await import('../src/main/services/transcoding/FfmpegCpuBudget.ts')
  const vite = await createServer({ root, configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
  try {
    const ssr = await vite.ssrLoadModule('/src/main/services/transcoding/FfmpegCpuBudget.ts')
    // Confirm the actual independent module instance, not a mocked loader.
    assert.notEqual(ssr.ensureOptimStreamWindowsAffinity, native.ensureOptimStreamWindowsAffinity)
    const first = native.ensureOptimStreamWindowsAffinity()
    const second = ssr.ensureOptimStreamWindowsAffinity()
    const [nativeCount, ssrCount] = await Promise.all([first, second])
    assert.equal(first, second, 'the two module instances must own one native command promise')
    assert.equal(nativeCount, ssrCount)
    assert.ok(Number.isInteger(nativeCount) && nativeCount > 0 && nativeCount <= native.OPTIMSTREAM_MAX_CPU_THREADS)
    assert.equal(ssr.ensureOptimStreamWindowsAffinity(), first)
  } finally { await vite.close() }
})
