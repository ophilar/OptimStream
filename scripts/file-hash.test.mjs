import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { mkdtemp, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { hashFileIdentity, sha256File } from '../src/main/services/utils/FileHash.mjs'

test('hashes exact file bytes across stream chunks, including empty files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'totality-file-hash-'))
  try {
    const file = join(dir, 'bytes.bin')
    for (const bytes of [Buffer.alloc(0), Buffer.from([0, 255, 13, 10]), Buffer.alloc(2 * 1024 * 1024 + 1, 163)]) {
      await writeFile(file, bytes)
      assert.equal(await sha256File(file), createHash('sha256').update(bytes).digest('hex'))
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('propagates missing file errors and cancellation', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'totality-file-hash-'))
  try {
    const file = join(dir, 'bytes.bin')
    await assert.rejects(sha256File(file), { code: 'ENOENT' })
    await writeFile(file, 'data')
    const controller = new AbortController()
    controller.abort()
    await assert.rejects(sha256File(file, controller.signal), { name: 'AbortError' })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})




test('shared hashing rejects a stale expected file identity before reading', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'totality-file-hash-'))
  try {
    const file = join(dir, 'bytes.bin')
    await writeFile(file, 'first')
    const expected = await stat(file, { bigint: true })
    await writeFile(file, 'longer replacement')
    await assert.rejects(hashFileIdentity(file, { expected }), /Source changed before content hashing/)
    assert.equal((await hashFileIdentity(file)).bytes, '18')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
