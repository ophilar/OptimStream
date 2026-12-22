import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { validateVmafxBundleManifest } from './validate-vmafx-bundle.mjs'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'optimstream-vmafx-manifest-'))
  await mkdir(path.join(root, 'bin'))
  await mkdir(path.join(root, 'licenses'))
  const ffmpeg = Buffer.from('ffmpeg-binary')
  const dll = Buffer.from('vmafx-runtime')
  await writeFile(path.join(root, 'bin', 'ffmpeg.exe'), ffmpeg)
  await writeFile(path.join(root, 'bin', 'vmafx-1.dll'), dll)
  await writeFile(path.join(root, 'licenses', 'ffmpeg.txt'), 'license')
  const license = { id: 'ffmpeg', name: 'FFmpeg and VMAFx dependencies', file: 'licenses/ffmpeg.txt' }
  return {
    root,
    manifest: {
      schemaVersion: 1, platform: 'win32',
      ffmpeg: { file: 'bin/ffmpeg.exe', sha256: hash(ffmpeg), version: 'n9.0.2', sourceRevision: 'ffmpeg-rev' },
      vmafx: { sourceRevision: 'vmafx-rev', model: 'vmaf_v1.0.16_3d0h', patches: ['patch-1'] },
      correspondingSource: { url: 'https://example.invalid/source', revision: 'source-rev', archiveSha256: 'a'.repeat(64) },
      licenses: [license],
      files: [
        { file: 'bin/ffmpeg.exe', sha256: hash(ffmpeg), licenseId: license.id },
        { file: 'bin/vmafx-1.dll', sha256: hash(dll), licenseId: license.id },
      ],
    },
  }
}

test('validates a pinned bundle and every runtime digest', async () => {
  const { root, manifest } = await fixture()
  assert.deepEqual(await validateVmafxBundleManifest(manifest, { root }), { schemaVersion: 1, platform: 'win32', files: 2, licenseIds: ['ffmpeg'] })
})

test('rejects an unpinned or incomplete bundle manifest', async () => {
  const { root, manifest } = await fixture()
  await assert.rejects(validateVmafxBundleManifest({ ...manifest, correspondingSource: undefined }), /correspondingSource record is required/)
  await assert.rejects(validateVmafxBundleManifest({ ...manifest, files: [{ ...manifest.files[0], sha256: 'b'.repeat(64) }, manifest.files[1]] }, { root }), /digest mismatch|bundle file/)
  await assert.rejects(validateVmafxBundleManifest({ ...manifest, files: manifest.files.map(file => ({ ...file, licenseId: 'missing' })) }), /unknown license/)
  await assert.rejects(validateVmafxBundleManifest({ ...manifest, files: manifest.files.filter(file => !file.file.endsWith('.dll')) }), /runtime DLL must be adjacent/)
})
