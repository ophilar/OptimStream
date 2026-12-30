import { createHash } from 'node:crypto'
import { open, stat } from 'node:fs/promises'
import { sameHashFileStat } from './FilesystemIdentity.mjs'

// Reuse one bounded read buffer. A 1 MiB chunk reduced warm-cache
// read-loop overhead without the larger allocation of a 4 MiB chunk.
export const readBytes = 1024 * 1024

export async function withStableFile(filePath, expected, signal, action) {
  signal?.throwIfAborted()
  const before = await stat(filePath, { bigint: true })
  if (!sameHashFileStat(expected ?? before, before)) throw new Error('Source changed before content hashing')
  const handle = await open(filePath, 'r')
  try {
    if (!sameHashFileStat(before, await handle.stat({ bigint: true })))
      throw new Error('Source changed before content hashing')
    const value = await action(handle, before)
    signal?.throwIfAborted()
    if (!sameHashFileStat(before, await handle.stat({ bigint: true })) ||
        !sameHashFileStat(before, await stat(filePath, { bigint: true })))
      throw new Error('Source changed during content hashing')
    return value
  } finally {
    await handle.close()
  }
}

export async function readExactHash(handle, size, signal) {
  const hash = createHash('sha256')
  const buffer = Buffer.allocUnsafe(readBytes)
  let bytes = 0n
  for (;;) {
    signal?.throwIfAborted()
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, null)
    if (!bytesRead) break
    bytes += BigInt(bytesRead)
    hash.update(buffer.subarray(0, bytesRead))
  }
  signal?.throwIfAborted()
  if (bytes !== size) throw new Error('Source changed during content hashing')
  return hash.digest('hex')
}

/** Authoritative SHA-256 of a stable open file, with no native proof shortcuts. */
export async function hashFileIdentity(filePath, { expected, signal } = {}) {
  return withStableFile(filePath, expected, signal, async (handle, before) => ({
    sha256: await readExactHash(handle, before.size, signal),
    bytes: String(before.size), method: 'full-sha256',
  }))
}

export async function sha256File(filePath, signal) {
  return (await hashFileIdentity(filePath, { signal })).sha256
}
