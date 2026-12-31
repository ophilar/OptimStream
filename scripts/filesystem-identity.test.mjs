import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { copyFile, lstat, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { resolveFilesystemIdentity } from '../src/main/services/utils/FilesystemIdentity.mjs'
import { candidateDeviceKey, candidateFamilyKey, candidateEncodingKey } from '../src/main/services/transcoding/OptimStreamSourceIdentity.mjs'

test('local identity preserves the protocol key and rejects copies and changes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'local-identity-'))
  try {
    const source = join(dir, 'source'), copy = join(dir, 'copy')
    await writeFile(source, 'abcdef')
    const stat = await lstat(source, { bigint: true })
    const filesystem = Object.fromEntries(['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs'].map(field => [field, String(stat[field])]))
    const key = createHash('sha256').update(JSON.stringify(['optimstream-local-source-v1', process.platform, hostname(), filesystem])).digest('hex')
    assert.deepEqual(await resolveFilesystemIdentity(source, { expectedStat: stat }), { kind: 'filesystem-v1', key, bytes: '6', filesystem })
    assert.equal((await resolveFilesystemIdentity(source, { expectedSourceKey: key })).key, key)
    await copyFile(source, copy)
    await assert.rejects(resolveFilesystemIdentity(copy, { expectedSourceKey: key }), /identity mismatch/)
    await writeFile(source, 'new bytes')
    await assert.rejects(resolveFilesystemIdentity(source, { expectedStat: stat }), /Source changed/)
    await assert.rejects(resolveFilesystemIdentity(source, { expectedSourceKey: key }), /identity mismatch/)
    await assert.rejects(resolveFilesystemIdentity(dir), /regular file/)
    const controller = new AbortController()
    controller.abort()
    await assert.rejects(resolveFilesystemIdentity(source, { signal: controller.signal }), { name: 'AbortError' })
  } finally { await rm(dir, { recursive: true, force: true }) }
})


test('persisted candidate tuple preserves exact omission order and rate-control identity', () => {
  const cases = [
    [{encoder:'x265',preset:'slow',quality:21},['x265',null,'slow'],['x265',null,'slow',21]],
    [{encoder:'nvenc_av1',gpuId:'gpu',preset:'p1',quality:17.5,measuredBitDepth:10,measuredEncoderControl:'aq-12+lookahead'},['nvenc_av1','gpu','p1',10,'aq-12+lookahead'],['nvenc_av1','gpu','p1',17.5,10,'aq-12+lookahead']],
    [{encoder:'nvenc_h265',gpuId:'gpu',preset:'p5',quality:22,measuredRateControlMode:'nvenc-hevc-constqp',measuredBitDepth:8,measuredEncoderControl:''},['nvenc_h265','gpu','p5','nvenc-hevc-constqp',8],['nvenc_h265','gpu','p5',22,'nvenc-hevc-constqp',8]],
    [{encoder:'libaom_av1',preset:'6',quality:18,measuredRateControlMode:'libaom-constrained-quality',measuredTargetRateKbps:1200,measuredBitDepth:10},['libaom_av1',null,'6','libaom-constrained-quality',{targetRateKbps:1200},10],['libaom_av1',null,'6',18,'libaom-constrained-quality',{targetRateKbps:1200},10]],
  ]
  for (const [point,family,encoding] of cases) {
    assert.equal(candidateDeviceKey(point),JSON.stringify(family.slice(0,2)))
    assert.equal(candidateFamilyKey(point),JSON.stringify(family))
    assert.equal(candidateEncodingKey(point),JSON.stringify(encoding))
  }
  for (const invalid of [ {...cases[0][0],measuredTargetRateKbps:100}, {...cases[3][0],measuredEncoderControl:'invalid'}, {...cases[2][0],measuredTargetRateKbps:1} ]) {
    assert.throws(()=>candidateFamilyKey(invalid),/Invalid measured rate-control identity/)
    assert.throws(()=>candidateEncodingKey(invalid),/Invalid measured rate-control identity/)
  }
})
