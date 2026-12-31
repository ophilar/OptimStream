import { createHash } from 'node:crypto'
import { hashFileIdentity } from '../utils/FileHash.mjs'
import { resolveFilesystemIdentity } from '../utils/FilesystemIdentity.mjs'

export { sameHashFileStat as sameOptimStreamSourceStat } from '../utils/FilesystemIdentity.mjs'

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
// libaom receives integer kbit/s; zero selects pure quality in FFmpeg. The
// upstream encoder rejects values above 2,000,000 kbit/s. Actual admission
// of a legal coordinate is still performed by the existing encoder runner.
export const LIBAOM_CONSTRAINED_RATE_MAX_KBPS = 2_000_000
export function validMeasuredRateControl(point) {
  if (point.measuredRateControlMode === undefined) return point.measuredTargetRateKbps === undefined
  if (point.measuredRateControlMode === 'nvenc-hevc-constqp') return point.encoder === 'nvenc_h265' && point.measuredTargetRateKbps === undefined
  return point.measuredRateControlMode === 'libaom-constrained-quality' && point.encoder === 'libaom_av1' && point.gpuId === undefined &&
    point.measuredEncoderControl === undefined && (point.quality === undefined || Number.isInteger(point.quality) && point.quality >= 0 && point.quality <= 63) && typeof point.measuredTargetRateKbps === 'number' &&
    Number.isSafeInteger(point.measuredTargetRateKbps) && point.measuredTargetRateKbps > 0 && point.measuredTargetRateKbps <= LIBAOM_CONSTRAINED_RATE_MAX_KBPS
}
/** Construct the persisted tuple once. Keep the exact existing omission,
 * validation and ordering rules; candidate identity is not a cache policy. */
const candidateIdentityTuple = (candidate, includeQuality) => {
  if (!validMeasuredRateControl(candidate)) throw new Error('Invalid measured rate-control identity')
  const tuple = candidateDevice(candidate)
  tuple.push(candidate.preset)
  if (includeQuality) tuple.push(candidate.quality)
  if (candidate.measuredRateControlMode) tuple.push(candidate.measuredRateControlMode)
  if (candidate.measuredTargetRateKbps !== undefined) tuple.push({ targetRateKbps: candidate.measuredTargetRateKbps })
  if (candidate.measuredBitDepth !== undefined) tuple.push(candidate.measuredBitDepth)
  if (candidate.measuredEncoderControl) tuple.push(candidate.measuredEncoderControl)
  return tuple
}

export const candidateDeviceKey = candidate => JSON.stringify(candidateDevice(candidate))
/** Invocation-local lane identities. Only device and lane dimensions are retained,
 * never candidate coordinates, presets, quality or target rates. */
export function createOptimStreamLaneKeys() {
  const encoders = new Map()
  let internedKeyCount = 0
  const device = point => {
    let devices = encoders.get(point.encoder)
    if (!devices) encoders.set(point.encoder, devices = new Map())
    const gpuId = point.gpuId ?? null
    let lane = devices.get(gpuId)
    if (!lane) {
      lane = { key: candidateDeviceKey(point), depths: new Map(), constrained: undefined }
      devices.set(gpuId, lane)
      internedKeyCount++
    }
    return lane
  }
  return {
    depth(point) {
      const lane = device(point), depth = point.measuredBitDepth ?? null
      let key = lane.depths.get(depth)
      if (key === undefined) {
        key = JSON.stringify([lane.key, depth])
        lane.depths.set(depth, key)
        internedKeyCount++
      }
      return key
    },
    conditional(point) {
      const lane = device(point)
      if (point.measuredRateControlMode !== 'libaom-constrained-quality') return lane.key
      if (lane.constrained === undefined) {
        lane.constrained = JSON.stringify([lane.key, point.measuredRateControlMode])
        internedKeyCount++
      }
      return lane.constrained
    },
    get internedKeyCount() { return internedKeyCount },
  }
}
export const candidateFamilyKey = candidate => JSON.stringify(candidateIdentityTuple(candidate, false))
export const candidateEncodingKey = candidate => JSON.stringify(candidateIdentityTuple(candidate, true))
