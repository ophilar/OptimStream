import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, realpath, mkdir, writeFile, rm, symlink } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import { admitCompletedReviewCheckpoint } from './optimstream-review-resume.mjs'
import { candidateEncodingKey, optimStreamCommandFingerprint } from '../src/main/services/transcoding/OptimStreamSourceIdentity.mjs'

async function fixture(run) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'optimstream-resume-')))
  try {
    const directory = path.join(root, 'optimstream-review-prior')
    await mkdir(directory)
    const file = path.join(directory, 'sample.mkv')
    const bytes = Buffer.from('verified retained media')
    await writeFile(file, bytes)
    const point = { encoder: 'x265', preset: 'medium', quality: 23 }
    const scope = 'a'.repeat(64), sourceSha256 = 'b'.repeat(64), preparationIdentity = 'c'.repeat(64)
    const commandFor = () => ['-c:v', 'libx265', '-preset', 'medium', '-crf', '23']
    const checkpoint = {
      cacheKey: 'd'.repeat(64), sourceSha256, complete: false, partialSamples: [], partialSampleHashes: [],
      sourcePreparation: { identity: preparationIdentity, samples: [{}] },
      candidates: [{ ...point, samplePaths: [file], outputBytes: bytes.length, finalistValidation: { old: true }, searchSummary: { old: true } }],
      sampleHashes: [[createHash('sha256').update(bytes).digest('hex')]],
    }
    const resume = { scope, checkpoint, commands: [[candidateEncodingKey(point), optimStreamCommandFingerprint(commandFor(point))]] }
    let validated = 0
    const context = {
      root, measurementScope: scope, sourceSha256, preparationIdentity, windows: [{}], catalogue: [point], commandFor,
      // The production caller supplies the existing semantic cache validator.
      // These tests isolate admission's additional command and byte checks.
      assertCacheEvidence(record, count, directory, key, sha) {
        assert.equal(record, checkpoint)
        assert.equal(count, 1)
        assert.equal(directory, root)
        assert.equal(key, checkpoint.cacheKey)
        assert.equal(sha, sourceSha256)
        validated++
      },
    }
    await run({ root, file, resume, context, validated: () => validated })
  } finally { await rm(root, { recursive: true, force: true }) }
}

test('verified checkpoint preserves tuning evidence and discards old finalist approval', async () => {
  await fixture(async ({ resume, context, validated }) => {
    const result = await admitCompletedReviewCheckpoint(resume, context)
    assert.equal(validated(), 1)
    assert.equal(result.sampleCount, 1)
    assert.equal(result.sourcePreparation, resume.checkpoint.sourcePreparation)
    assert.deepEqual(result.candidates[0].samplePaths, resume.checkpoint.candidates[0].samplePaths)
    assert.equal(result.candidates[0].finalistValidation, undefined)
    assert.equal(result.candidates[0].searchSummary, undefined)
  })
})

test('changed source, scope, preparation or inconsistent partial sample evidence is rejected', async () => {
  await fixture(async ({ resume, context }) => {
    for (const change of [{ measurementScope: 'x' }, { sourceSha256: 'x' }, { preparationIdentity: 'x' }]) {
      await assert.rejects(admitCompletedReviewCheckpoint(resume, { ...context, ...change }), /scope or source preparation/)
    }
    resume.checkpoint.partialSamples.push({})
    await assert.rejects(admitCompletedReviewCheckpoint(resume, context), /partial sample receipts are inconsistent/)
  })
})

test('encoder command or catalogue changes invalidate retained observations', async () => {
  await fixture(async ({ resume, context }) => {
    await assert.rejects(admitCompletedReviewCheckpoint(resume, { ...context, commandFor: () => ['-crf', '24'] }), /command differs/)
    await assert.rejects(admitCompletedReviewCheckpoint(resume, { ...context, catalogue: [] }), /command differs/)
    resume.checkpoint.complete = true
    await assert.rejects(admitCompletedReviewCheckpoint(resume, { ...context, catalogue: [...context.catalogue, { ...context.catalogue[0], quality: 24 }] }), /does not cover/)
  })
})

test('changed bytes are rejected even with a matching path and command', async () => {
  await fixture(async ({ file, resume, context }) => {
    await writeFile(file, 'tampered retained media')
    await assert.rejects(admitCompletedReviewCheckpoint(resume, context), /digest mismatch/)
  })
})

test('escaped and linked paths cannot be admitted', async () => {
  await fixture(async ({ root, file, resume, context }) => {
    resume.checkpoint.candidates[0].samplePaths = [path.join(root, '..', 'escaped.mkv')]
    await assert.rejects(admitCompletedReviewCheckpoint(resume, context), /escaped, linked or duplicate/)
    if (process.platform !== 'win32') {
      const link = path.join(root, 'alias.mkv')
      await symlink(file, link)
      resume.checkpoint.candidates[0].samplePaths = [link]
      await assert.rejects(admitCompletedReviewCheckpoint(resume, context), /escaped, linked or duplicate/)
    }
  })
})

test('partial windows are admitted without declaring their candidate resolved', async () => {
  await fixture(async ({ file, resume, context }) => {
    const [candidate] = resume.checkpoint.candidates
    resume.checkpoint.partialSamples = [{ ...candidate, sampleIndex: 0, samplePath: file, grainDiagnostic: { source: { status: 'unavailable' } } }]
    resume.checkpoint.partialSampleHashes = resume.checkpoint.sampleHashes[0]
    resume.checkpoint.candidates = []
    resume.checkpoint.sampleHashes = []
    const result = await admitCompletedReviewCheckpoint(resume, context)
    assert.equal(result.candidates.length, 0)
    assert.equal(result.partialSamples.length, 1)
    assert.equal(result.sampleCount, 1)
    await writeFile(file, 'changed partial window')
    await assert.rejects(admitCompletedReviewCheckpoint(resume, context), /digest mismatch/)
  })
})
