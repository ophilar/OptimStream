import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { sha256File } from '../src/main/services/utils/FileHash.mjs'

test('runtime producer creates a platform-bound ZIP with exact payload coverage', async () => {
  const candidateDirectory = process.env.OPTIMSTREAM_RELEASE_CANDIDATE_DIR
  const root = candidateDirectory ? path.resolve(candidateDirectory) : await mkdtemp(path.join(os.tmpdir(), 'optimstream-runtime-test-'))
  if (candidateDirectory) await mkdir(root) // Must be a new, explicitly selected directory.
  const output = path.join(root, 'payload')
  const extracted = path.join(root, 'extracted')
  const archive = path.join(root, `optimstream-runtime-${process.platform}-${process.arch}.zip`)
  let qualified = false
  try {
    const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'build-runtime-package.mjs')
    execFileSync(process.execPath, [script, '--out-dir', output, '--archive', archive], { stdio: 'pipe' })
    const runtime = JSON.parse(await readFile(path.join(output, 'optimstream-runtime-receipt.json'), 'utf8'))
    const distribution = JSON.parse(await readFile(path.join(output, 'optimstream-distribution-receipt.json'), 'utf8'))
    assert.equal(distribution.platform, process.platform)
    assert.equal(distribution.arch, process.arch)
    assert.equal(distribution.node.version, process.version)
    assert.equal(distribution.node.requiredAbi, process.versions.modules)
    assert.equal(distribution.packageSha256, runtime.packageSha256)
    const payload = []
    for (const entry of await readdir(output, { recursive: true })) {
      const absolute = path.join(output, entry)
      if ((await stat(absolute)).isFile() && !entry.endsWith('optimstream-distribution-receipt.json')) payload.push(entry.replaceAll(path.sep, '/'))
    }
    payload.sort()
    assert.deepEqual(distribution.files.map(file => file.path).sort(), payload)
    for (const item of distribution.files) {
      const bytes = await readFile(path.join(output, item.path))
      assert.equal(createHash('sha256').update(bytes).digest('hex'), item.sha256, item.path)
    }
    assert.ok(distribution.files.some(file => file.path.startsWith('node_modules/better-sqlite3/prebuilds/') && file.path.endsWith('.node')) ||
      distribution.files.some(file => file.path === 'node_modules/better-sqlite3/build/Release/better_sqlite3.node'))
    assert.ok(distribution.files.some(file => file.path === 'node_modules/node-addon-api/index.js'))
    const listing = execFileSync('tar', ['-tf', archive], { encoding: 'utf8' }).split(/\r?\n/).filter(name => name && !name.endsWith('/')).map(name => name.replace(/^\.\//, '')).sort()
    assert.deepEqual(listing, [...payload, 'optimstream-distribution-receipt.json'].sort())
    // Qualify the exact deliverable, not merely the pre-archive directory.
    await mkdir(extracted)
    execFileSync('tar', ['-xf', archive, '-C', extracted], { stdio: 'pipe' })
    assert.deepEqual(await readFile(path.join(extracted, 'optimstream-distribution-receipt.json')),
      await readFile(path.join(output, 'optimstream-distribution-receipt.json')))
    for (const item of distribution.files) {
      assert.equal(await sha256File(path.join(extracted, item.path)), item.sha256, item.path)
    }
    assert.ok(distribution.files.every(file => !/^(?:node(?:\.exe)?|ffmpeg(?:\.exe)?|ffprobe(?:\.exe)?|vmafx(?:\.exe)?|vmafx[^/]*\.dll)$/i.test(path.posix.basename(file.path))))
    const entry = path.join(extracted, 'optimstream.mjs')
    const version = JSON.parse(execFileSync(process.execPath, [entry, '--version'], { cwd: extracted, encoding: 'utf8' }))
    assert.deepEqual(version, { name: runtime.name, version: runtime.version, protocolVersion: runtime.protocolVersion })
    assert.match(execFileSync(process.execPath, [entry, '--help'], { cwd: extracted, encoding: 'utf8' }), /--request.*--version.*--help/)
    if (candidateDirectory) {
      const digest = await sha256File(archive)
      await writeFile(`${archive}.sha256`, `${digest}  ${path.basename(archive)}\n`, { flag: 'wx' })
    }
    qualified = true
  } finally {
    if (candidateDirectory && qualified) {
      // Retain only the qualified archive and its exact SHA, not expanded copies.
      await rm(output, { recursive: true, force: true })
      await rm(extracted, { recursive: true, force: true })
    } else {
      await rm(root, { recursive: true, force: true })
    }
  }
})
