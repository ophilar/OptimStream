import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const matrixRoot = process.env.OPTIMSTREAM_MATRIX_ROOT ?? 'D:\\OptimStream\\reports\\matrix-fe620f5-final'
const outputRoot = process.env.OPTIMSTREAM_VERIFICATION_OUTPUT ?? path.join(matrixRoot, 'verification-current')
const sourcePins = JSON.parse(fs.readFileSync('D:\\OptimStream\\reports\\matrix-d71400b-bbfe6ef-20261217\\private-inputs.json', 'utf8'))
const sourceByTitle = new Map(sourcePins.map(row => [row.label, row]))
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
const progress = path.join(outputRoot, 'progress.jsonl')
fs.mkdirSync(outputRoot, { recursive: true })
const emit = value => fs.appendFileSync(progress, JSON.stringify({ at: new Date().toISOString(), ...value }) + '\n')
const currentReports = fs.readdirSync(matrixRoot).filter(file => file.endsWith('-current-cold.json') || file.endsWith('-current-warm.json'))
const seen = new Set()
let attempted = 0
for (const reportFile of currentReports) {
  const report = read(path.join(matrixRoot, reportFile)).report
  if (!['audited-staging-recommendation', 'calibrated-full-file-recommendation'].includes(report?.recommendationQualification)) continue
  const title = reportFile.replace(/-current-(cold|warm)\.json$/, '')
  const pass = reportFile.match(/-current-(cold|warm)\.json$/)[1]
  const pin = sourceByTitle.get(title)
  if (!pin) throw new Error(`missing source pin for ${title}`)
  const source = pin.sourcePath
  const stat = fs.statSync(source)
  if (stat.size !== pin.bytes || Math.floor(stat.mtimeMs) !== pin.modifiedMs) throw new Error(`source changed for ${title}`)
  for (const [ordinal, selection] of (report.selectionReceipts ?? []).entries()) {
    if (!['audited-staging-recommendation', 'calibrated-full-file-recommendation'].includes(selection.qualification) || !selection.qualificationObservationFingerprint) continue
    if (selection.sourceKey !== report.sourceIdentity?.key) throw new Error(`selection source binding differs for ${title}`)
    const signature = JSON.stringify(selection)
    if (seen.has(signature)) continue
    seen.add(signature)
    attempted++
    const outputPath = path.join(outputRoot, `${title}-current-${pass}-${ordinal + 1}.mkv`)
    const resultPath = `${outputPath}.json`
    const stderrPath = `${outputPath}.stderr.log`
    const profile = path.join(matrixRoot, 'profiles', title, 'current')
    fs.mkdirSync(path.join(profile, 'scratch'), { recursive: true })
    const request = { protocolVersion: 2, operation: 'encode-selection', sourcePath: source, outputPath,
      expectedSourceKey: selection.sourceKey, selection, encodeTimeoutSeconds: 1800, verificationTimeoutSeconds: 900 }
    emit({ event: 'started', title, pass, ordinal: ordinal + 1 })
    const stdout = fs.openSync(resultPath, 'w'), stderr = fs.openSync(stderrPath, 'w')
    const started = Date.now()
    let code
    try {
      code = spawnSync(process.execPath, ['scripts/optimization-replay.mjs', '--request', '-'], {
        cwd: process.cwd(), env: { ...process.env, OPTIMSTREAM_DATA_DIR: profile, TOTALITY_OPTIMSTREAM_DATA_DIR: profile, TOTALITY_USER_DATA_DIR: profile },
        input: JSON.stringify(request), stdio: ['pipe', stdout, stderr], windowsHide: true
      }).status
    } finally { fs.closeSync(stdout); fs.closeSync(stderr) }
    const after = fs.statSync(source)
    if (after.size !== pin.bytes || Math.floor(after.mtimeMs) !== pin.modifiedMs) throw new Error(`source changed during ${title}`)
    let response = {}
    try { response = read(resultPath) } catch {}
    emit({ event: 'finished', title, pass, ordinal: ordinal + 1, code, wallSeconds: (Date.now() - started) / 1000,
      status: response.report?.encoding?.status, error: response.error?.kind, outputExists: fs.existsSync(outputPath),
      outputBytes: fs.existsSync(outputPath) ? fs.statSync(outputPath).size : undefined })
  }
}
emit({ event: 'complete', attempted })
