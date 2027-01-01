import { expect, it } from 'vitest'
import { createOptimStreamCatalogueCensus } from '@main/services/OptimStreamObjective'
import { candidateEncodingKey, type CandidateEncodingParameters } from '@main/services/MeasuredOptimizationPolicy'

const a = Object.freeze({ encoder: 'x265', preset: 'medium', quality: 20 })
const b = Object.freeze({ encoder: 'nvenc_h265', gpuId: 'gpu', preset: 'p4', quality: 21 })
function scan(catalogue: readonly CandidateEncodingParameters[], pending: readonly boolean[], complete = true) {
  const census = createOptimStreamCatalogueCensus(catalogue, complete)
  catalogue.forEach((point, i) => census.mark(i, complete ? census.encodingKeyAt(i, point) : candidateEncodingKey(point), pending[i], !pending[i]))
  return { reused: census.proofReused, result: census.finish(false) }
}

it('reuses only a complete immutable unique catalogue proof with exact changing membership', () => {
  const catalogue = Object.freeze([a, b])
  expect(scan(catalogue, [true, false]).reused).toBe(false)
  const warm = scan(catalogue, [false, true])
  expect(warm.reused).toBe(true)
  expect(warm.result).toEqual(scan(catalogue, [false, true], false).result)
  expect(warm.result.pendingHardwareIdentityCount).toBe(1)
  const reversed = Object.freeze([b, a])
  expect(scan(reversed, [true, false]).reused).toBe(false)
  expect(scan(reversed, [false, true]).reused).toBe(true)
})

it('keeps duplicate and mutable identities on the exact map path', () => {
  const duplicate = Object.freeze([a, a, b])
  const original = scan(duplicate, [true, true, false])
  const repeat = scan(duplicate, [true, true, false])
  expect(original.reused).toBe(false)
  expect(repeat.reused).toBe(false)
  expect(repeat.result.uniqueCatalogue).toBe(false)
  expect(repeat.result.pendingIdentityCount).toBe(1)
  expect(repeat.result).toEqual(scan(duplicate, [true, true, false], false).result)
  const mutable = [{ ...a }, { ...b }]
  expect(scan(mutable, [true, false]).reused).toBe(false)
  mutable[1] = { ...a, gpuId: undefined }
  expect(scan(mutable, [true, true]).result.uniqueCatalogue).toBe(false)
  const frozenArray = Object.freeze([{ ...a }, { ...b }])
  expect(scan(frozenArray, [true, true]).reused).toBe(false)
  frozenArray[0].quality++
  expect(scan(frozenArray, [true, true]).reused).toBe(false)
})

it('does not certify aborted or incomplete scans, or frozen accessor identities', () => {
  const incomplete = Object.freeze([a, b])
  const census = createOptimStreamCatalogueCensus(incomplete, true)
  census.mark(0, census.encodingKeyAt(0, a), true, true)
  expect(census.finish(false).uniqueCatalogue).toBe(false)
  expect(scan(incomplete, [true, false]).reused).toBe(false)
  let quality = 20
  const accessor = Object.freeze({ encoder: 'x265', preset: 'medium', get quality() { return quality } })
  const catalogue = Object.freeze([accessor, b])
  expect(scan(catalogue, [true, false]).reused).toBe(false)
  quality++
  expect(scan(catalogue, [false, true]).reused).toBe(false)
  let changing: CandidateEncodingParameters = a
  const arrayWithGetter = [a, b]
  Object.defineProperty(arrayWithGetter, '0', { get: () => changing, enumerable: true })
  Object.freeze(arrayWithGetter)
  expect(scan(arrayWithGetter, [true, false]).reused).toBe(false)
  changing = Object.freeze({ ...a, quality: 22 })
  expect(scan(arrayWithGetter, [true, false]).reused).toBe(false)
  const canonical = createOptimStreamCatalogueCensus(Object.freeze([a,b]), true)
  canonical.encodingKeyAt(0, a)
  expect(() => canonical.mark(0, candidateEncodingKey(b), true, false)).toThrow('canonical key')
})

// Real canonical census with sparse membership: the completed proof is the
// sole authority for omitting repeated persisted-key construction.
it('marks verified ordinal membership exactly without re-encoding immutable coordinates', () => {
  const catalogue = Object.freeze([a, b])
  scan(catalogue, [true, true])
  const warm = createOptimStreamCatalogueCensus(catalogue, true)
  expect(warm.proofReused).toBe(true)
  warm.markVerifiedOrdinal(0, false, false)
  warm.markVerifiedOrdinal(1, true, true)
  const generic = createOptimStreamCatalogueCensus(catalogue)
  generic.mark(0, candidateEncodingKey(a), false, false)
  generic.mark(1, candidateEncodingKey(b), true, true)
  expect(warm.finish(true)).toEqual(generic.finish(true))
  const unverified = createOptimStreamCatalogueCensus(Object.freeze([a, b]), true)
  expect(() => unverified.markVerifiedOrdinal(0, true, true)).toThrow('verified immutable')
})
