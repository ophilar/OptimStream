import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { assertMatrixSourcePin, loadMatrixSourcePins, matrixSelection, requireMatrixPath } from './qualification-matrix-inputs.mjs'

test('qualification paths and selection are required and reject traversal', () => {
  assert.throws(() => requireMatrixPath('ROOT', {}), /explicit absolute/)
  assert.throws(() => requireMatrixPath('ROOT', { ROOT: 'relative' }), /explicit absolute/)
  assert.throws(() => matrixSelection({}), /name one current/)
  const sane = { OPTIMSTREAM_VERIFICATION_REPORT: 'Lower-Decks-current-warm.json', OPTIMSTREAM_VERIFICATION_ORDINAL: '2' }
  assert.deepEqual(matrixSelection(sane), { report: 'Lower-Decks-current-warm.json', title: 'Lower-Decks', pass: 'warm', ordinal: 2 })
  assert.throws(() => matrixSelection({ ...sane, OPTIMSTREAM_VERIFICATION_REPORT: '../Lower-Decks-current-warm.json' }), /name one current/)
  assert.throws(() => matrixSelection({ ...sane, OPTIMSTREAM_VERIFICATION_ORDINAL: '2.5' }), /positive receipt index/)
})

test('matrix pins reject changed sources and ambiguous path labels', () => {
  using fixture = fs.mkdtempDisposableSync(path.join(os.tmpdir(), 'optimstream-matrix-test-'))
  const source = path.join(fixture.path, 'source.mkv')
  const input = path.join(fixture.path, 'pins.json')
  fs.writeFileSync(source, 'source')
  const stat = fs.statSync(source)
  const pin = { label: 'Pin-1', sourcePath: source, bytes: stat.size, modifiedMs: Math.floor(stat.mtimeMs) }
  fs.writeFileSync(input, JSON.stringify([pin]))
  assert.deepEqual(loadMatrixSourcePins(input), [pin])
  assert.doesNotThrow(() => assertMatrixSourcePin(pin))
  fs.appendFileSync(source, 'changed')
  assert.throws(() => assertMatrixSourcePin(pin), /source changed/)
  fs.writeFileSync(input, JSON.stringify([pin, pin]))
  assert.throws(() => loadMatrixSourcePins(input), /unique safe labels/)
  fs.writeFileSync(input, JSON.stringify([{ ...pin, label: '../escape' }]))
  assert.throws(() => loadMatrixSourcePins(input), /unique safe labels/)
})

test('staging driver stops before touching output for an unqualified or existing attempt', () => {
  using fixture = fs.mkdtempDisposableSync(path.join(os.tmpdir(), 'optimstream-matrix-test-'))
  const source = path.join(fixture.path, 'source.mkv')
  fs.writeFileSync(source, 'source')
  const stat = fs.statSync(source)
  const input = path.join(fixture.path, 'pins.json')
  fs.writeFileSync(input, JSON.stringify([{ label: 'Title', sourcePath: source, bytes: stat.size, modifiedMs: Math.floor(stat.mtimeMs) }]))
  const report = 'Title-current-warm.json'
  const output = path.join(fixture.path, 'output')
  const env = { ...process.env, OPTIMSTREAM_MATRIX_ROOT: fixture.path, OPTIMSTREAM_MATRIX_INPUTS: input,
    OPTIMSTREAM_VERIFICATION_REPORT: report, OPTIMSTREAM_VERIFICATION_ORDINAL: '1', OPTIMSTREAM_VERIFICATION_OUTPUT: output }
  const run = () => spawnSync(process.execPath, ['scripts/verify-matrix-outputs.mjs'], { env, encoding: 'utf8' })
  fs.writeFileSync(path.join(fixture.path, report), JSON.stringify({ report: { recommendationQualification: 'relative-sample-recommendation' } }))
  const refused = run()
  assert.notEqual(refused.status, 0)
  assert.match(refused.stderr, /lacks an independently qualified/)
  assert.equal(fs.existsSync(output), false)
  const qualification = 'audited-staging-recommendation'
  fs.writeFileSync(path.join(fixture.path, report), JSON.stringify({ report: { recommendationQualification: qualification,
    selectionReceipts: [{ qualification, sourceKey: 'source-key', qualificationObservationFingerprint: 'fingerprint' }],
    sourceIdentity: { key: 'source-key' } } }))
  fs.mkdirSync(path.join(fixture.path, 'profiles', 'Title', 'current'), { recursive: true })
  fs.mkdirSync(output)
  fs.writeFileSync(path.join(output, 'progress.jsonl'), 'original evidence')
  const collision = run()
  assert.notEqual(collision.status, 0)
  assert.match(collision.stderr, /EEXIST/)
  assert.equal(fs.readFileSync(path.join(output, 'progress.jsonl'), 'utf8'), 'original evidence')
})

test('discovery cannot claim a matched matrix without a frozen source plan', () => {
  using fixture = fs.mkdtempDisposableSync(path.join(os.tmpdir(), 'optimstream-matrix-test-'))
  const source = path.join(fixture.path, 'source.mkv')
  fs.writeFileSync(source, 'source')
  const stat = fs.statSync(source)
  const input = path.join(fixture.path, 'pins.json')
  fs.writeFileSync(input, JSON.stringify([{ label: 'Title', sourcePath: source, bytes: stat.size, modifiedMs: Math.floor(stat.mtimeMs) }]))
  const output = path.join(fixture.path, 'matrix')
  const env = { ...process.env, OPTIMSTREAM_MATRIX_INPUTS: input,
    OPTIMSTREAM_MATRIX_BASELINE: fixture.path, OPTIMSTREAM_MATRIX_OUTPUT: output }
  const result = spawnSync(process.execPath, ['scripts/run-qualification-matrix-current.mjs'], { env, encoding: 'utf8' })
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /missing authoritative frozen sampling plan/)
  assert.equal(fs.existsSync(output), false)
})
