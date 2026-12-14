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
      !Array.isArray(checkpoint.partialSamples) || !Array.isArray(checkpoint.partialSampleHashes) ||
      checkpoint.partialSamples.length !== checkpoint.partialSampleHashes.length ||
      checkpoint.complete && checkpoint.partialSamples.length)
    throw new Error('Review resume scope or source preparation differs, or partial sample receipts are inconsistent')
  const directory = await realpath(root)
  if (!(await lstat(root)).isDirectory() || directory !== root)
    throw new Error('Review resume root must be a canonical ordinary directory')
  assertCacheEvidence(checkpoint, windows.length, directory, checkpoint.cacheKey, sourceSha256)
  const byKey = new Map(catalogue.map(point => [candidateEncodingKey(point), point]))
  const receipts = new Map(commands)
  const keys = new Set([...checkpoint.candidates, ...checkpoint.partialSamples].map(candidateEncodingKey))
  if (receipts.size !== commands.length || receipts.size !== keys.size)
    throw new Error('Review resume requires exactly one command receipt per candidate')
  for (const key of keys) {
    const point = byKey.get(key)
    if (!point || receipts.get(key) !== optimStreamCommandFingerprint(commandFor(point)))
      throw new Error('Review resume command differs from the installed optimizer catalogue')
  }
  const paths = new Set(), completeKeys = new Set(), partialKeys = new Set()
  const rows = []
  async function verifyArtifact(file, digest) {
    signal?.throwIfAborted()
    const relative = path.relative(directory, file)
    if (!path.isAbsolute(file) || !relative || relative === '..' || relative.startsWith('..' + path.sep) ||
        path.isAbsolute(relative) || paths.has(file) || await realpath(file) !== file)
      throw new Error('Review resume contains an escaped, linked or duplicate artifact')
    const stat = await lstat(file, { bigint: true })
    if (!stat.isFile() || stat.size <= 0n) throw new Error('Review resume sample is not a regular file')
    const identity = await hashOptimStreamSourceIdentity(file, stat, signal)
    if (identity.sha256 !== digest) throw new Error('Review resume sample digest mismatch')
    paths.add(file)
    return stat.size
  }
  for (const [index, candidate] of checkpoint.candidates.entries()) {
    const key = candidateEncodingKey(candidate)
    if (completeKeys.has(key)) throw new Error('Duplicate resumed candidate')
    completeKeys.add(key)
    let bytes = 0n
    for (const [sampleIndex, file] of candidate.samplePaths.entries()) {
      bytes += await verifyArtifact(file, checkpoint.sampleHashes[index][sampleIndex])
    }
    if (bytes !== BigInt(candidate.outputBytes)) throw new Error('Review resume sample byte total differs')
    const { finalistValidation: _oldFinalist, searchSummary: _oldSearch, ...tuning } = candidate
    rows.push(tuning)
  }
  if (checkpoint.complete && rows.length !== catalogue.length)
    throw new Error('Completed review checkpoint does not cover the installed catalogue')
  for (const [index, sample] of checkpoint.partialSamples.entries()) {
    const key = candidateEncodingKey(sample)
    const coordinate = JSON.stringify([key, sample.sampleIndex])
    if (completeKeys.has(key) || partialKeys.has(coordinate) || !sample.grainDiagnostic)
      throw new Error('Partial sample overlaps a completed coordinate, repeats a window or lacks grain evidence')
    partialKeys.add(coordinate)
    const bytes = await verifyArtifact(sample.samplePath, checkpoint.partialSampleHashes[index])
    if (bytes !== BigInt(sample.outputBytes)) throw new Error('Partial sample byte count differs')
  }
  return { candidates: rows, partialSamples: checkpoint.partialSamples, sampleCount: paths.size, sourcePreparation: checkpoint.sourcePreparation }
}
