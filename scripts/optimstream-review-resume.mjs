import { lstat, realpath } from 'node:fs/promises'
import path from 'node:path'
import { candidateEncodingKey, hashOptimStreamSourceIdentity, optimStreamCommandFingerprint } from '../src/main/services/transcoding/OptimStreamSourceIdentity.mjs'

/** Admit an existing caller-owned review checkpoint, never a second cache.
 * Commands and the measurement scope are independently reconstructed by the
 * installed optimizer before any old sample can enter its search. */
export async function admitCompletedReviewCheckpoint(resume, context) {
  const { checkpoint, scope, commands } = resume
  const { root, measurementScope, sourceSha256, preparationIdentity, windows, catalogue, commandFor,
    assertCacheEvidence, signal } = context
  signal?.throwIfAborted()
  if (scope !== measurementScope || checkpoint.sourceSha256 !== sourceSha256 ||
      checkpoint.sourcePreparation?.identity !== preparationIdentity ||
      !Array.isArray(checkpoint.partialSamples) || checkpoint.partialSamples.length ||
      !Array.isArray(checkpoint.partialSampleHashes) || checkpoint.partialSampleHashes.length)
    throw new Error('Review resume scope or source preparation differs, or partial samples require migration')
  const directory = await realpath(root)
  if (!(await lstat(root)).isDirectory() || directory !== root)
    throw new Error('Review resume root must be a canonical ordinary directory')
  assertCacheEvidence(checkpoint, windows.length, directory, checkpoint.cacheKey, sourceSha256)
  const byKey = new Map(catalogue.map(point => [candidateEncodingKey(point), point]))
  const receipts = new Map(commands)
  if (receipts.size !== commands.length || receipts.size !== checkpoint.candidates.length)
    throw new Error('Review resume requires exactly one command receipt per candidate')
  const paths = new Set()
  const rows = []
  let sampleCount = 0
  for (const [index, candidate] of checkpoint.candidates.entries()) {
    signal?.throwIfAborted()
    const key = candidateEncodingKey(candidate)
    const point = byKey.get(key)
    if (!point || receipts.get(key) !== optimStreamCommandFingerprint(commandFor(point)))
      throw new Error('Review resume command differs from the installed optimizer catalogue')
    let bytes = 0n
    for (const [sampleIndex, file] of candidate.samplePaths.entries()) {
      const relative = path.relative(directory, file)
      if (!path.isAbsolute(file) || !relative || relative === '..' || relative.startsWith('..' + path.sep) ||
          path.isAbsolute(relative) || paths.has(file) || await realpath(file) !== file)
        throw new Error('Review resume contains an escaped, linked or duplicate artifact')
      const stat = await lstat(file, { bigint: true })
      if (!stat.isFile() || stat.size <= 0n) throw new Error('Review resume sample is not a regular file')
      const identity = await hashOptimStreamSourceIdentity(file, stat, signal)
      if (identity.sha256 !== checkpoint.sampleHashes[index][sampleIndex])
        throw new Error('Review resume sample digest mismatch')
      bytes += stat.size
      paths.add(file)
      sampleCount++
    }
    if (bytes !== BigInt(candidate.outputBytes)) throw new Error('Review resume sample byte total differs')
    const { finalistValidation: _oldFinalist, searchSummary: _oldSearch, ...tuning } = candidate
    rows.push(tuning)
  }
  if (checkpoint.complete && rows.length !== catalogue.length)
    throw new Error('Completed review checkpoint does not cover the installed catalogue')
  return { candidates: rows, sampleCount, sourcePreparation: checkpoint.sourcePreparation }
}
