import { createHash } from 'node:crypto'
import { hashFileIdentity, sameHashFileStat } from '../utils/FileHash.mjs'
import { resolveFilesystemIdentity } from '../utils/FilesystemIdentity.mjs'

export { sha256File, sameHashFileStat as sameOptimStreamSourceStat } from '../utils/FileHash.mjs'

/** Content identity for exact measurement reuse; stat only guards the read. */
export async function hashOptimStreamSourceIdentity(sourcePath, expectedStat, signal) {
  const { sha256, bytes } = await hashFileIdentity(sourcePath, { expected: expectedStat, signal })
  return { sha256, bytes }
}

// Historical content hashes remain readable but never bind live source I/O.
export async function resolveOptimStreamSourceIdentity(sourcePath, {
  expectedStat, expectedSha256, expectedSourceKey, sessionIdentity, identityMode, signal,
} = {}) {
  if(expectedSha256!==undefined||(identityMode!==undefined&&identityMode!=='filesystem'))
    throw new Error('Content source identity is historical only; use filesystem source identity')
  const local=await resolveFilesystemIdentity(sourcePath,{expectedStat,expectedSourceKey,signal})
  if(sessionIdentity&&(sessionIdentity.kind!==local.kind||sessionIdentity.key!==local.key))
    throw new Error('Source identity changed between measurements')
  return local
}

/** Existing internal cache slots require a 64-hex identifier. Preserve content
 * keys for explicit SHA-256 operations; local keys have a separate namespace. */
export function optimStreamSourceKey(identity) {
  return identity?.kind === 'filesystem-v1' ? identity.key : identity?.sha256
}

// Search order and other available candidates are not measurement inputs.
export const optimStreamMeasurementKey = scope =>
  createHash('sha256').update(JSON.stringify(['optimstream-measurement-v3-content', ...scope])).digest('hex')

/** Canonical exact observation scope for desktop and standalone measurement.
 * The actual candidate command is checked separately on every reuse. */
export const optimStreamMeasurementScope = ({ sourceSha256, measurementVersion, capabilityFingerprint, measurementFingerprint,
  metricBasis, windows, outputExtension, grainPolicy, referenceFilter, purpose }) =>
  optimStreamMeasurementKey([sourceSha256, measurementVersion, capabilityFingerprint, measurementFingerprint,
    metricBasis, windows, outputExtension, ...(grainPolicy === 'remove' ? [grainPolicy, referenceFilter] : []),
    ...(purpose === undefined || purpose === 'tuning' ? [] : [{ purpose }])])

export const optimStreamCommandFingerprint = command =>
  createHash('sha256').update(JSON.stringify(command)).digest('hex')

export const optimStreamObservationMatches = (fingerprint, command) =>
  typeof fingerprint === 'string' && fingerprint === optimStreamCommandFingerprint(command)

/** Stable persisted candidate identity, shared by live search and offline replay.
 * Preserve the existing tuple order and omission rules for observation caches. */
const candidateDevice = candidate => [candidate.encoder, candidate.gpuId ?? null]
const candidateControls = candidate => [
  ...(candidate.measuredRateControlMode ? [candidate.measuredRateControlMode] : []),
  ...(candidate.measuredBitDepth === undefined ? [] : [candidate.measuredBitDepth]),
  ...(candidate.measuredEncoderControl ? [candidate.measuredEncoderControl] : []),
]

export const candidateDeviceKey = candidate => JSON.stringify(candidateDevice(candidate))
export const candidateFamilyKey = candidate => JSON.stringify([...candidateDevice(candidate), candidate.preset, ...candidateControls(candidate)])
export const candidateEncodingKey = candidate => JSON.stringify([...candidateDevice(candidate), candidate.preset, candidate.quality, ...candidateControls(candidate)])
