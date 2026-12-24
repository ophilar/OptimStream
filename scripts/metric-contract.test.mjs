import assert from 'node:assert/strict'
import { test } from 'node:test'
import { optimizationQualityReviewPolicyFor, parseOptimizationQualityReviewPolicy } from '../src/main/config/OptimizationQualityReviewPolicy.mjs'
import { uncalibratedQualityReviewBand } from '../src/main/services/OptimizationMetricContract.mjs'
import { integratedCambiReceiptKey, sameCambiEncoding, vmafIncludesCambi, LEGACY_VMAF_MODEL, isOptimizationMetricBasis, sameOptimizationMetricContract, SDR_VMAF_V1_MODEL, HDR_VMAF_V1_MODEL } from '../src/main/services/OptimizationMetricContract.mjs'

test('only the integrated metric versions remove separate CAMBI decisions', () => {
  assert.equal(vmafIncludesCambi(SDR_VMAF_V1_MODEL), true)
  assert.equal(vmafIncludesCambi(HDR_VMAF_V1_MODEL), true)
  assert.equal(vmafIncludesCambi(LEGACY_VMAF_MODEL), false)
  assert.equal(vmafIncludesCambi(undefined), false)
  assert.equal(vmafIncludesCambi('unknown'), false)
})

const basis = { model: SDR_VMAF_V1_MODEL, domain: 'sdr', vmafMaximum: 100, qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' }

test('compares valid scoring contracts independently of provenance route', () => {
  assert.equal(sameOptimizationMetricContract(basis, basis), true)
  assert.equal(sameOptimizationMetricContract(basis, { ...basis, colorEvidence: 'inferred', rangeEvidence: 'measured' }), true)
  assert.equal(sameOptimizationMetricContract(basis, { ...basis, qualityContract: 'calibrated' }), false)
})

test('rejects missing, malformed and unsupported metric evidence even when both operands agree', () => {
  for (const invalid of [undefined, null, {}, { ...basis, colorEvidence: undefined }, { ...basis, rangeEvidence: 'invalid' }, { ...basis, vmafMaximum: 101 }, { ...basis, model: HDR_VMAF_V1_MODEL, domain: 'hdr10', colorEvidence: 'inferred' }]) {
    assert.equal(isOptimizationMetricBasis(invalid), false)
    assert.equal(sameOptimizationMetricContract(invalid, invalid), false)
    assert.equal(sameOptimizationMetricContract(basis, invalid), false)
  }
})

test('ordinary editable YAML boundaries control absolute mean/P5 review independently', () => {
  const policy = optimizationQualityReviewPolicyFor(SDR_VMAF_V1_MODEL)
  assert.equal(policy.intent, 'review-only')
  const { lowPriorityBelow, inspectScenesAt } = policy.bands
  assert.equal(uncalibratedQualityReviewBand(lowPriorityBelow / 2, policy.bands), 'low-priority')
  assert.equal(uncalibratedQualityReviewBand(-lowPriorityBelow, policy.bands), 'inconclusive')
  assert.equal(uncalibratedQualityReviewBand(-inspectScenesAt, policy.bands), 'inspect-scenes')
  assert.equal(uncalibratedQualityReviewBand(NaN, policy.bands), 'unresolved')
  assert.equal(uncalibratedQualityReviewBand(3, optimizationQualityReviewPolicyFor(HDR_VMAF_V1_MODEL)?.bands), 'unresolved')
  const edited = parseOptimizationQualityReviewPolicy(editedBlockPolicy)
  assert.equal(uncalibratedQualityReviewBand(3, edited.bands), 'inconclusive')
  assert.equal(uncalibratedQualityReviewBand(-4, edited.bands), 'inspect-scenes')
})

const editedBlockPolicy = `# This is ordinary block YAML.
version: 1
intent: review-only
model: ${SDR_VMAF_V1_MODEL}
bands:
  lowPriorityBelow: 1
  inspectScenesAt: 4
`

test('rejects unknown schema versions, fields, duplicates and invalid boundaries', () => {
  for (const invalid of [
    editedBlockPolicy.replace('version: 1', 'version: 2'),
    editedBlockPolicy + 'materiality: 2\n',
    editedBlockPolicy.replace('inspectScenesAt: 4', 'inspectScenesAt: 1'),
    editedBlockPolicy.replace('inspectScenesAt: 4', 'inspectScenesAt: .inf'),
    editedBlockPolicy + '  inspectScenesAt: 5\n',
  ]) assert.throws(() => parseOptimizationQualityReviewPolicy(invalid))
})


test('requires one integrated CAMBI receipt with exact pre-scale encoded parameters',()=>{
  const encoded={width:640,height:480,bitDepth:10}
  const featureName=["cambi", "hrs", "1080", "cmxv", "17", "vlt", "0.06", "encbd", encoded.bitDepth, "ench", encoded.height, "encw", encoded.width].join('_')
  assert.equal(integratedCambiReceiptKey(['vmaf',featureName],encoded),featureName)
  assert.equal(integratedCambiReceiptKey(['vmaf',featureName,'cambi'],encoded),undefined)
  assert.equal(integratedCambiReceiptKey(['vmaf','cambi'],encoded),undefined)
  assert.equal(integratedCambiReceiptKey([featureName],{...encoded,bitDepth:8}),undefined)
  assert.equal(integratedCambiReceiptKey([featureName],{...encoded,width:1440}),undefined)
  assert.equal(sameCambiEncoding(encoded,{...encoded}),true)
  assert.equal(sameCambiEncoding(encoded,{...encoded,bitDepth:8}),false)
})
