import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

test('runtime producer creates a platform-bound ZIP with exact payload coverage', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'optimstream-runtime-test-'))
  const output = path.join(root, 'payload')
  const archive = path.join(root, `optimstream-runtime-${process.platform}-${process.arch}.zip`)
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
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
