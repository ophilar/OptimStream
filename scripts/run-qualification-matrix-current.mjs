import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const outputRoot = process.env.OPTIMSTREAM_MATRIX_OUTPUT ?? 'D:\\OptimStream\\reports\\matrix-1398db9-current'
const baselineRoot = 'D:\\OptimStream\\reports\\matrix-d71400b-bbfe6ef-20261217\\d71400b'
const currentRoot = process.cwd()
const roster = JSON.parse(fs.readFileSync('D:\\OptimStream\\reports\\matrix-d71400b-bbfe6ef-20261217\\private-inputs.json', 'utf8'))
const progress = path.join(outputRoot, 'progress.jsonl')
fs.mkdirSync(outputRoot, { recursive: true })
const append = value => fs.appendFileSync(progress, JSON.stringify({ at: new Date().toISOString(), ...value }) + '\n')
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
const run = (root, title, revision, pass, profile, request, target) => {
  fs.mkdirSync(path.dirname(target), { recursive: true })
  const out = fs.openSync(target, 'w'), err = fs.openSync(`${target}.stderr`, 'w')
  try {
    const env = { ...process.env, OPTIMSTREAM_DATA_DIR: profile, TOTALITY_OPTIMSTREAM_DATA_DIR: profile, TOTALITY_USER_DATA_DIR: profile }
    return spawnSync(process.execPath, ['scripts/optimization-replay.mjs', '--request', '-'], {
      cwd: root, env, input: JSON.stringify(request), stdio: ['pipe', out, err], windowsHide: true
    }).status
  } finally { fs.closeSync(out); fs.closeSync(err) }
}
for (const [index, title] of roster.entries()) {
  const order = index % 2 ? [{ name: 'current', root: currentRoot }, { name: 'baseline', root: baselineRoot }] : [{ name: 'baseline', root: baselineRoot }, { name: 'current', root: currentRoot }]
  const identities = {}
  for (const arm of order) {
    fs.mkdirSync(path.join(outputRoot, 'profiles', title.label, arm.name, 'scratch'), { recursive: true })
    const target = path.join(outputRoot, `${title.label}-${arm.name}-identity.json`)
    const code = run(arm.root, title, arm.name, 'identity', path.join(outputRoot, 'profiles', title.label, arm.name), { protocolVersion: 2, operation: 'identify-source', sourcePath: title.sourcePath }, target)
    if (code !== 0) throw new Error(`identity failed ${title.label} ${arm.name}`)
    identities[arm.name] = read(target).sourceIdentity?.key
  }
  if (!identities.current || identities.current !== identities.baseline) throw new Error(`source mismatch ${title.label}`)
  for (const pass of ['cold', 'warm']) {
    const passOrder = pass === 'cold' ? order : [...order].reverse()
    for (const arm of passOrder) {
      const profile = path.join(outputRoot, 'profiles', title.label, arm.name)
      fs.mkdirSync(path.join(profile, 'scratch'), { recursive: true })
      const target = path.join(outputRoot, `${title.label}-${arm.name}-${pass}.json`)
      const started = Date.now()
      append({ event: 'run-started', title: title.label, arm: arm.name, pass })
      const code = run(arm.root, title, arm.name, pass, profile, { protocolVersion: 2, sourcePath: title.sourcePath, expectedSourceKey: identities[arm.name], timeoutSeconds: 180 }, target)
      let summary = {}
      try { const report = read(target); summary = { status: report.status, decision: report.decision, stopReason: report.stopReason, measurements: report.measurements?.length, recommendations: report.recommendations?.length } } catch (error) { summary = { parse: error.message } }
      append({ event: 'run-finished', title: title.label, arm: arm.name, pass, code, wallSeconds: (Date.now() - started) / 1000, ...summary })
      if (summary.parse) throw new Error(`discovery output invalid ${title.label} ${arm.name} ${pass}`)
    }
  }
}
append({ event: 'finished', runs: 16 })
