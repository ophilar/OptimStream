import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ordinaryStagingSizeAuthorityBlock, usesOrdinaryPacketAccounting } from './optimization-measure-synthetic.mjs'

test('review retains ordinary packet accounting and staging authority', () => {
  assert.equal(usesOrdinaryPacketAccounting({
    sourceIdentity: { kind: 'filesystem-v1' }, capture: false, session: false,
    reviewDirectory: 'review', experimentalMeasurement: false, qualification: false,
    calibrationPath: undefined, anchoredSelection: false, knownRetainedRates: false,
    options: { solverKind: 'anchored-replacement-experimental' },
  }), true)
  assert.equal(ordinaryStagingSizeAuthorityBlock(true, undefined, undefined),
    'missing-measured-positive-video-budget')
})

test('historical full-file calibration remains explicitly insufficient', async () => {
  const source = await readFile(new URL('./optimization-measure-synthetic.mjs', import.meta.url), 'utf8')
  assert.match(source, /status:'insufficient-calibration'/)
  assert.match(source, /historical-content-qualification-not-compatible-with-filesystem-identity/)
  assert.doesNotMatch(source, /fullFileCalibration\?\.status==='available'/)
})
