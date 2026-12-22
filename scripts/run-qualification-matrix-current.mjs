import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { assertMatrixSourcePin, loadMatrixSourcePins, readMatrixJson, requireMatrixPath } from './qualification-matrix-inputs.mjs'

const outputRoot = requireMatrixPath('OPTIMSTREAM_MATRIX_OUTPUT')
const baselineRoot = requireMatrixPath('OPTIMSTREAM_MATRIX_BASELINE')
const currentRoot = process.cwd()
const qualityProfile = process.env.OPTIMSTREAM_MATRIX_QUALITY_PROFILE
const timeoutSeconds = process.env.OPTIMSTREAM_MATRIX_TIMEOUT_SECONDS === undefined ? 180 : Number(process.env.OPTIMSTREAM_MATRIX_TIMEOUT_SECONDS)
const requestedTitle = process.env.OPTIMSTREAM_MATRIX_TITLE
if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 1 || timeoutSeconds > 86400) {
  throw new Error('matrix timeout must be a positive bounded integer')
}
if (qualityProfile !== undefined && !['transparent', 'balanced', 'maximum_savings'].includes(qualityProfile)) {
  throw new Error(`unsupported matrix quality profile: ${qualityProfile}`)
}
const roster = loadMatrixSourcePins(requireMatrixPath('OPTIMSTREAM_MATRIX_INPUTS'))
  .filter(pin => requestedTitle === undefined || pin.label === requestedTitle)
if (!roster.length) throw new Error(`matrix title not found: ${requestedTitle}`)
for (const pin of roster) {
  assertMatrixSourcePin(pin)
  if (typeof pin.samplingPlanDatabase !== 'string' || !path.isAbsolute(pin.samplingPlanDatabase)
      || !fs.statSync(pin.samplingPlanDatabase).isFile() || !/^[a-f0-9]{64}$/.test(pin.samplingPlanKey ?? '')) {
    throw new Error(`missing authoritative frozen sampling plan for ${pin.label}`)
  }
}
const progress = path.join(outputRoot, 'progress.jsonl')
fs.mkdirSync(outputRoot)
const append = value => fs.appendFileSync(progress, JSON.stringify({ at: new Date().toISOString(), ...value }) + '\n')
const windowGeometry = windows => JSON.stringify(windows?.map(({ startSeconds, durationSeconds }) => [startSeconds, durationSeconds]))
const seed = (pin, profile) => {
  fs.mkdirSync(path.dirname(profile), { recursive: true })
  const result = spawnSync(process.execPath, ['scripts/seed-qualification-plan.mjs',
    pin.samplingPlanDatabase, pin.samplingPlanKey, profile], {
    cwd: currentRoot, encoding: 'utf8', windowsHide: true,
  })
  if (result.status !== 0) throw new Error(`sampling plan seed failed for ${pin.label} (exit ${result.status})`)
  return JSON.parse(result.stdout)
}
const run = (root, profile, request, target) => {
  fs.mkdirSync(path.dirname(target), { recursive: true })
  const out = fs.openSync(target, 'wx'), err = fs.openSync(`${target}.stderr`, 'wx')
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
  const plans = {}
  // Freeze both arms before either begins to acquire measurements.
  for (const arm of order) {
    const profile = path.join(outputRoot, 'profiles', title.label, arm.name)
    plans[arm.name] = seed(title, profile)
  }
  if (plans.current.planDigest !== plans.baseline.planDigest) throw new Error(`seeded plans differ for ${title.label}`)
  append({ event: 'sampling-plan-frozen', title: title.label, planDigest: plans.current.planDigest })
  for (const arm of order) {
    const target = path.join(outputRoot, `${title.label}-${arm.name}-identity.json`)
    const code = run(arm.root, path.join(outputRoot, 'profiles', title.label, arm.name), { protocolVersion: 2, operation: 'identify-source', sourcePath: title.sourcePath }, target)
    if (code !== 0) throw new Error(`identity failed ${title.label} ${arm.name}`)
    identities[arm.name] = readMatrixJson(target).sourceIdentity?.key
  }
  if (!identities.current || identities.current !== identities.baseline) throw new Error(`source mismatch ${title.label}`)
  for (const pass of ['cold', 'warm']) {
    const passOrder = pass === 'cold' ? order : [...order].reverse()
    for (const arm of passOrder) {
      const profile = path.join(outputRoot, 'profiles', title.label, arm.name)
      const target = path.join(outputRoot, `${title.label}-${arm.name}-${pass}.json`)
      const started = Date.now()
      append({ event: 'run-started', title: title.label, arm: arm.name, pass })
      assertMatrixSourcePin(title)
      const code = run(arm.root, profile, { protocolVersion: 2, sourcePath: title.sourcePath, expectedSourceKey: identities[arm.name], timeoutSeconds,
        ...(qualityProfile ? { qualityProfile } : {}) }, target)
      assertMatrixSourcePin(title)
      let summary = {}
      try {
        const response = readMatrixJson(target)
        const report = response.report
        const plan = plans[arm.name], audit = report?.finalistValidation?.plan?.windows
        summary = { status: report?.searchCompleteness, decision: report?.decision,
          stopReason: report?.stopReason ?? report?.catalogueCoverage?.stop, measurements: report?.measurements?.length,
          recommendations: report?.recommendations?.length, errorKind: response.error?.kind,
          plannedTuningMatches: report ? report.samplePlan?.samplingPlanKey === plan.samplingPlanKey
            && windowGeometry(report.samplePlan?.windows) === windowGeometry(plan.windows) : undefined,
          plannedAuditMatches: audit ? windowGeometry(audit) === windowGeometry(plan.auditWindows) : undefined,
          catalogueDigest: report?.catalogueCoverage?.catalogueDigest, measurementScope: report?.measurementScope }
      } catch (error) { summary = { parse: error.message } }
      append({ event: 'run-finished', title: title.label, arm: arm.name, pass, code, wallSeconds: (Date.now() - started) / 1000, ...summary })
      if (summary.parse) throw new Error(`discovery output invalid ${title.label} ${arm.name} ${pass}`)
    }
  }
}
append({ event: 'finished', runs: roster.length * 4 })
