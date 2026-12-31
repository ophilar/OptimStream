import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, readFile, realpath, rename, rm, stat, statfs, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { createOptimStreamOutputStage, pruneOptimStreamScratch, selectOptimStreamScratchRoot } from '../src/main/services/transcoding/OptimStreamScratch.mjs'

const execute = promisify(execFile)
const owner = '.optimstream-stage-owner.json'
const oldEnough = () => Date.now() + 48 * 60 * 60 * 1000
const exists = file => stat(file).then(() => true, error => {
  if (error.code === 'ENOENT') return false
  throw error
})
async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'optimstream-output-stage-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  return realpath(root)
}
async function abandonedStage(root, mode) {
  const module = new URL('../src/main/services/transcoding/OptimStreamScratch.mjs', import.meta.url).href
  const script = `
    import { createOptimStreamOutputStage } from ${JSON.stringify(module)}
    import { writeSync } from 'node:fs'
    import { writeFile, link } from 'node:fs/promises'
    import path from 'node:path'
    const [root, mode] = process.argv.slice(1)
    const stage = await createOptimStreamOutputStage(root)
    writeSync(1, JSON.stringify(stage.directory))
    const candidate = stage.candidatePath('.mkv')
    try {
      await stage.run(async () => {
        await writeFile(candidate, 'synthetic-candidate')
        if (mode === 'crash') process.exit(0)
        if (mode === 'unconfirmed' || mode === 'confirmed-error') throw Error(mode)
      }, error => error.message === 'unconfirmed')
    } catch (error) {
      if (error.message !== mode) throw error
    }
    if (mode === 'published') await link(candidate, path.join(root, 'verified-output.mkv'))
    if (mode === 'unconfirmed' && await stage.cleanup()) throw Error('Unconfirmed stage was released')
  `
  const { stdout } = await execute(process.execPath, ['--input-type=module', '-e', script, root, mode], { timeout: 10000 })
  return JSON.parse(stdout)
}

async function measurementStage(root, dispose = false) {
  const module = new URL('../src/main/services/transcoding/OptimStreamScratch.mjs', import.meta.url).href
  const script = `
    import { createOptimStreamScratch, cleanOptimStreamScratch } from ${JSON.stringify(module)}
    import { writeFile } from 'node:fs/promises'
    import path from 'node:path'
    const directory = await createOptimStreamScratch()
    await writeFile(path.join(directory, 'probe.mkv'), 'probe')
    if (process.argv[1] === 'dispose') await cleanOptimStreamScratch(directory)
    console.log(JSON.stringify(directory))
  `
  const { stdout } = await execute(process.execPath, ['--input-type=module', '-e', script, dispose ? 'dispose' : 'abandon'], {
    timeout: 10000, env: { ...process.env, OPTIMSTREAM_DATA_DIR: root, TOTALITY_OPTIMSTREAM_DATA_DIR: root }
  })
  return JSON.parse(stdout)
}

test('measurement scratch ownership survives owner death unless explicitly quiescent', async t => {
  const root = await fixture(t)
  const scratch = path.join(root, 'scratch')
  await mkdir(scratch)
  const active = await measurementStage(root)
  const disposed = await measurementStage(root, true)
  assert.equal(await exists(disposed), false)
  const receipt = JSON.parse(await readFile(path.join(active, owner), 'utf8'))
  assert.equal(receipt.state, 'active')
  assert.equal(await pruneOptimStreamScratch(scratch, oldEnough()), 0)
  assert.equal(await readFile(path.join(active, 'probe.mkv'), 'utf8'), 'probe')
  // A persisted quiescent receipt is the on-disk recovery state after the
  // normal explicit disposal records release but filesystem removal fails.
  // Exercise that state on the real owner-bound directory, not a fake filesystem.
  await writeFile(path.join(active, owner), JSON.stringify({ ...receipt, state: 'quiescent' }))
  assert.equal(await pruneOptimStreamScratch(scratch, Date.now()), 0)
  assert.equal(await pruneOptimStreamScratch(scratch, oldEnough()), 1)
  assert.equal(await exists(active), false)
})

test('unknown, copied and live-owner measurement directories are preserved', async t => {
  const root = await fixture(t)
  const scratch = path.join(root, 'scratch')
  await mkdir(scratch)
  const prior = await measurementStage(root)
  const receipt = JSON.parse(await readFile(path.join(prior, owner), 'utf8'))
  const moved = prior.slice(0, -6) + 'abc123'
  await rename(prior, moved)
  await mkdir(prior)
  await writeFile(path.join(prior, owner), JSON.stringify({ ...receipt, state: 'quiescent' }))
  const unknown = prior.slice(0, -6) + 'def456'
  await mkdir(unknown)
  await writeFile(path.join(unknown, 'original.mkv'), 'keep')
  const current = path.join(scratch, `totality-optimstream-scratch-${process.pid}-ghi789`)
  await mkdir(current)
  assert.equal(await pruneOptimStreamScratch(scratch, oldEnough()), 0)
  for (const directory of [prior, moved, unknown, current]) assert.equal(await exists(directory), true)
  assert.equal(await readFile(path.join(unknown, 'original.mkv'), 'utf8'), 'keep')
})

test('explicit system scratch rejects an unsatisfied free-space requirement', async () => {
  const system = await realpath(tmpdir())
  assert.equal(await selectOptimStreamScratchRoot({ mode: 'system' }), system)
  const fs = await statfs(system, { bigint: true })
  const capacity = fs.blocks * fs.bsize
  assert.ok(capacity < BigInt(Number.MAX_SAFE_INTEGER))
  await assert.rejects(selectOptimStreamScratchRoot({ mode: 'system', minimumFreeBytes: Number(capacity + 1n) }), /enough free space/)
})

test('dead quiescent stage is reclaimed only after grace; named hardlink and original survive', async t => {
  const root = await fixture(t)
  await writeFile(path.join(root, 'original.mkv'), 'synthetic-original')
  const stage = await abandonedStage(root, 'published')
  assert.equal(path.dirname(stage), root)
  assert.equal(await pruneOptimStreamScratch(root, Date.now(), 'output'), 0)
  assert.equal(await exists(stage), true)
  assert.equal(await pruneOptimStreamScratch(root, oldEnough(), 'output'), 1)
  assert.equal(await exists(stage), false)
  assert.equal(await readFile(path.join(root, 'verified-output.mkv'), 'utf8'), 'synthetic-candidate')
  assert.equal(await readFile(path.join(root, 'original.mkv'), 'utf8'), 'synthetic-original')
})

test('dead owner with unconfirmed work is preserved; confirmed failure may be reclaimed', async t => {
  const root = await fixture(t)
  const crash = await abandonedStage(root, 'crash')
  const unconfirmed = await abandonedStage(root, 'unconfirmed')
  const confirmed = await abandonedStage(root, 'confirmed-error')
  assert.equal(await pruneOptimStreamScratch(root, oldEnough(), 'output'), 1)
  assert.equal(await exists(confirmed), false)
  assert.equal(await readFile(path.join(crash, 'candidate.mkv'), 'utf8'), 'synthetic-candidate')
  assert.equal(await readFile(path.join(unconfirmed, 'candidate.mkv'), 'utf8'), 'synthetic-candidate')
})

test('canonical output-stage candidate path survives exclusive preview delivery and permits cleanup', async t => {
  const root = await fixture(t)
  const stage = await createOptimStreamOutputStage(root)
  const candidate = stage.candidatePath('.mp4')
  const preview = path.join(root, 'review-preview.mp4')
  assert.equal(candidate, path.join(stage.directory, 'candidate.mp4'))
  assert.throws(()=>stage.candidatePath('/other.mkv'), /Invalid output stage candidate extension/)
  await stage.run(async()=>{
    await writeFile(candidate,'sample artifact bytes')
    const controller = new AbortController()
    const cancelled = new Error('Preview cancelled during final source check')
    controller.signal.throwIfAborted()
    const finalCheck = stat(candidate)
    controller.abort(cancelled)
    await finalCheck
    // The final asynchronous check completed after cancellation. The
    // canonical delivery boundary must refuse the link, not publish then
    // report a cancelled preview.
    await assert.rejects(stage.deliver('.mp4',preview,controller.signal),error=>error===cancelled)
    assert.equal(await exists(preview),false)
    await stage.deliver('.mp4',preview)
    await assert.rejects(stage.deliver('.mp4',preview),{code:'EEXIST'})
  },()=>false)
  assert.equal(await stage.cleanup(),true)
  assert.equal(await exists(stage.directory),false)
  assert.equal(await readFile(preview,'utf8'),'sample artifact bytes')
})

test('live owner and copied or absent receipts cannot authorize output staging cleanup', async t => {
  const root = await fixture(t)
  const live = await createOptimStreamOutputStage(root)
  const previous = await abandonedStage(root, 'confirmed-error')
  const previousReceipt = await readFile(path.join(previous, owner))
  const moved = previous.slice(0, -6) + 'abc123'
  await rename(previous, moved)
  await mkdir(previous)
  await writeFile(path.join(previous, owner), previousReceipt)
  const noReceipt = previous.slice(0, -6) + 'def456'
  const legacy = path.join(root, '.totality-encode-ghi789')
  const otherScratch = path.join(root, path.basename(previous).replace('.totality-encode-', 'totality-optimstream-scratch-'))
  await mkdir(noReceipt)
  await mkdir(legacy)
  await mkdir(otherScratch)
  assert.equal(await pruneOptimStreamScratch(root, oldEnough(), 'output'), 0)
  for (const directory of [live.directory, previous, moved, noReceipt, legacy, otherScratch]) assert.equal(await exists(directory), true)
  assert.equal(await live.cleanup(), true)
  assert.equal(await exists(live.directory), false)
})

test('an owner-bound stage with unexpected user files is not disposable', async t => {
  const root = await fixture(t)
  const stage = await abandonedStage(root, 'confirmed-error')
  await writeFile(path.join(stage, 'user-output.mkv'), 'keep')
  assert.equal(await pruneOptimStreamScratch(root, oldEnough(), 'output'), 0)
  assert.equal(await readFile(path.join(stage, 'user-output.mkv'), 'utf8'), 'keep')
})

test('in-process stage cannot be reused or cleaned after unconfirmed media termination', async t => {
  const root = await fixture(t)
  const stage = await createOptimStreamOutputStage(root)
  const error = new Error('termination unconfirmed')
  await assert.rejects(stage.run(async () => { throw error }, value => value === error), error)
  assert.equal(await stage.cleanup(), false)
  await assert.rejects(stage.run(async () => {}, () => false), /ownership has not been released/)
  assert.equal(await exists(stage.directory), true)
})
