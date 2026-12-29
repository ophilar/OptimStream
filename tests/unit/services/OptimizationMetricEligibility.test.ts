import { describe, expect, it } from 'vitest'
import {
  assessOptimizationMetricBasis, resolveOptimizationMetricBasis, OptimizationMetricEligibilityError, isOptimizationMetricBasis, sameOptimizationMetricContract,
} from '@main/services/OptimizationMetricBasis'

const sdr = { width: 1920, height: 1080, pixelFormat: 'yuv420p', colorTransfer: 'bt709',
  colorPrimaries: 'bt709', colorSpace: 'bt709', colorRange: 'tv' }
const hdr = { ...sdr, width: 3840, height: 2160, pixelFormat: 'yuv420p10le', colorTransfer: 'smpte2084',
  colorPrimaries: 'bt2020', colorSpace: 'bt2020nc' }

describe('optimization metric eligibility', () => {
  it.each([
    [sdr, 'sdr', 'vmaf_v1.0.16_3d0h'],
    [{ ...sdr, pixelFormat: 'yuv420p10le' }, 'sdr', 'vmaf_v1.0.16_3d0h'],
    [hdr, 'hdr10', 'hdr_vmaf_v1.1.8_1d5h_2160'],
    [{...hdr,width:1920,height:1080}, 'hdr10', 'hdr_vmaf_v1.1.8_3d0h'],
    [{...sdr,width:3840,height:2160}, 'sdr', 'vmaf_v1.0.16_1d5h_2160'],
  ] as const)('returns the official model route for %o', (frame, domain, model) => {
    const metricBasis = { domain, model, vmafMaximum: 100, qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' }
    expect(assessOptimizationMetricBasis(frame)).toMatchObject({ status: 'supported', metricBasis })
    expect(resolveOptimizationMetricBasis(frame)).toMatchObject(metricBasis)
  })

  it.each([undefined, 0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    'rejects non-positive or non-integral frame geometry: %s', dimension => {
      const metadataFree = { width: 640, height: 480, pixelFormat: 'yuv420p' }
      for (const axis of ['width', 'height'] as const) {
        for (const source of [sdr, metadataFree, hdr]) {
          const frame = { ...source, [axis]: dimension }
          expect(assessOptimizationMetricBasis(frame).status).toBe('unsupported')
          expect(() => resolveOptimizationMetricBasis(frame)).toThrow(OptimizationMetricEligibilityError)
        }
      }
    },
  )

  it.each([
    [{ ...hdr, unsupportedHdrMetadata: true }, 'dynamic-hdr', 'dynamic-hdr', 'outside the SDR'],
    [{ ...hdr, colorRange: undefined }, 'hdr10', 'unsupported-hdr10-domain', 'outside the SDR'],
    [{ ...hdr, pixelFormat: 'yuv420p' }, 'hdr10', 'unsupported-hdr10-domain', 'outside the SDR'],
    [{ ...hdr, colorTransfer: 'arib-std-b67' }, 'hlg', 'unsupported-hlg', 'outside the SDR'],
    [{ ...sdr, colorTransfer: 'smpte170m' }, 'sdr', 'unverified-colorimetry', 'coherent BT.709'],
  ] as const)('distinguishes refusals without selecting a substitute model: %o', (frame, domain, code, message) => {
    const assessed = assessOptimizationMetricBasis(frame)
    expect(assessed).toEqual({ status: 'unsupported', reason: { domain, code, message: expect.stringContaining(message) } })
    try {
      resolveOptimizationMetricBasis(frame)
      throw new Error('Unsupported evidence unexpectedly resolved')
    } catch (error) {
      expect(error).toBeInstanceOf(OptimizationMetricEligibilityError)
      if (assessed.status === 'unsupported' && error instanceof OptimizationMetricEligibilityError) {
        expect(error.reason).toEqual(assessed.reason)
        expect(error.message).toEqual(assessed.reason.message)
      }
    }
  })
})

it.each([
  { ...sdr, colorTransfer: undefined },
  { ...sdr, colorPrimaries: undefined },
  { ...sdr, colorSpace: undefined },
  { ...sdr, colorPrimaries: 'unknown' },
  { ...sdr, colorSpace: 'unspecified' },
])('accepts coherent partial BT.709 metadata as inferred SDR evidence', frame => {
  expect(resolveOptimizationMetricBasis(frame)).toMatchObject({
    domain: 'sdr', colorEvidence: 'inferred', rangeEvidence: 'embedded', qualityContract: 'uncalibrated',
  })
})

it('preserves known conflicting color metadata as unsupported', () => {
  expect(assessOptimizationMetricBasis({ ...sdr, colorPrimaries: 'bt2020' })).toMatchObject({
    status: 'unsupported', reason: { code: 'unverified-colorimetry' },
  })
})

it('rejects range metadata that contradicts the pixel format', () => {
  expect(() => resolveOptimizationMetricBasis({ width: 640, height: 480, pixelFormat: 'yuvj420p', colorRange: 'tv' }))
    .toThrow(/contradictory range/)
})

it('accepts tagged sub-1080p SDR as inferred-quality evidence for finalist validation', () => {
  expect(resolveOptimizationMetricBasis({ ...sdr, height: 720 })).toMatchObject({
    domain: 'sdr', model: 'vmaf_v1.0.16_3d0h', qualityContract: 'uncalibrated', colorEvidence: 'embedded',
  })
})

it.each([
  [{ width: 640, height: 480, pixelFormat: 'yuv420p' }, 'vmaf_v1.0.16_3d0h'],
  [{ width: 1920, height: 1080, pixelFormat: 'yuv420p' }, 'vmaf_v1.0.16_3d0h'],
  [{ width: 1920, height: 1080, pixelFormat: 'yuv420p10le' }, 'vmaf_v1.0.16_3d0h'],
] as const)('keeps metadata-free SDR uncalibrated with unknown range: %o', (frame, model) => {
  expect(resolveOptimizationMetricBasis(frame)).toMatchObject({
    model, domain: 'sdr', colorEvidence: 'inferred', rangeEvidence: 'unknown', qualityContract: 'uncalibrated',
  })
})

it.each(['tv', 'pc'] as const)('infers metadata-free 8-bit 4:2:0 SDR with %s range', colorRange => {
  expect(resolveOptimizationMetricBasis({ width: 640, height: 480, pixelFormat: 'yuv420p', colorRange })).toMatchObject({
    domain: 'sdr', colorEvidence: 'inferred', rangeEvidence: 'embedded', qualityContract: 'uncalibrated',
  })
})


it('keeps native HDR evidence separate from SDR and rejects inferred HDR metadata',()=>{
  const pq=resolveOptimizationMetricBasis(hdr),bt709=resolveOptimizationMetricBasis(sdr)
  expect(isOptimizationMetricBasis(pq)).toBe(true)
  expect(sameOptimizationMetricContract(pq,bt709)).toBe(false)
  expect(isOptimizationMetricBasis({...pq,colorEvidence:'inferred'})).toBe(false)
  expect(isOptimizationMetricBasis({...pq,rangeEvidence:'unknown'})).toBe(false)
  expect(assessOptimizationMetricBasis({...hdr,colorSpace:'bt2020c'}).status).toBe('unsupported')
  expect(assessOptimizationMetricBasis({...hdr,unsupportedHdrMetadata:true}).status).toBe('unsupported')
})


it('binds active-picture viewing geometry independently of color-tag provenance and legacy receipts',()=>{
  const low={width:640,height:480,pixelFormat:'yuv420p',sampleAspectRatio:'1:1'}
  const inferred=resolveOptimizationMetricBasis(low)
  const tagged=resolveOptimizationMetricBasis({...sdr,...low})
  expect(tagged.viewingGeometry).toMatchObject({version:1,width:1440,height:1080,displayWidth:1920,displayHeight:1080})
  expect(sameOptimizationMetricContract(inferred,tagged)).toBe(true)
  expect(sameOptimizationMetricContract(inferred,{...inferred,viewingGeometry:undefined})).toBe(false)
  expect(sameOptimizationMetricContract(inferred,{...inferred,cambiContract:undefined})).toBe(false)
  expect(isOptimizationMetricBasis({...inferred,viewingGeometry:{...inferred.viewingGeometry,width:1920}})).toBe(false)
  expect(resolveOptimizationMetricBasis({...sdr,width:720,height:480,sampleAspectRatio:'8/9'}).viewingGeometry).toMatchObject({width:1440,height:1080})
  expect(resolveOptimizationMetricBasis({...sdr,width:1080,height:1920}).viewingGeometry).toMatchObject({width:1080,height:1920})
  expect(resolveOptimizationMetricBasis({...hdr}).viewingGeometry).toMatchObject({transform:'model-conversion-target',displayWidth:3840,displayHeight:2160,width:3840,height:2160})
  expect(assessOptimizationMetricBasis({...sdr,sampleAspectRatio:'1/0'}).status).toBe('unsupported')
})
