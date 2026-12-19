import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import {
  assertMatrixSourcePin, loadMatrixSourcePins, matrixSelection, readMatrixJson, requireMatrixPath,
} from './qualification-matrix-inputs.mjs'

const matrixRoot = requireMatrixPath('OPTIMSTREAM_MATRIX_ROOT')
const outputRoot = requireMatrixPath('OPTIMSTREAM_VERIFICATION_OUTPUT')
const sourcePins = loadMatrixSourcePins(requireMatrixPath('OPTIMSTREAM_MATRIX_INPUTS'))
const { report: reportFile, title, pass, ordinal } = matrixSelection()
const qualifications = ['audited-staging-recommendation', 'calibrated-full-file-recommendation']
const report = readMatrixJson(path.join(matrixRoot, reportFile)).report
const selection = report?.selectionReceipts?.[ordinal - 1]
if (!qualifications.includes(report?.recommendationQualification)
    || !qualifications.includes(selection?.qualification) || !selection.qualificationObservationFingerprint) {
  throw new Error('Selection lacks an independently qualified staging receipt')
}
if (selection.sourceKey !== report.sourceIdentity?.key) throw new Error(`selection source binding differs for ${title}`)
const pin = sourcePins.find(row => row.label === title)
if (!pin) throw new Error(`missing source pin for ${title}`)
assertMatrixSourcePin(pin)
const profile = path.join(matrixRoot, 'profiles', title, 'current')
if (!fs.statSync(profile).isDirectory()) throw new Error('Qualification profile is unavailable')

// Fresh output roots are mandatory: never overwrite an output or previous evidence.
fs.mkdirSync(outputRoot)
const outputPath = path.join(outputRoot, `${title}-current-${pass}-${ordinal}.mkv`)
const resultPath = `${outputPath}.json`
const stderrPath = `${outputPath}.stderr.log`
const progress = path.join(outputRoot, 'progress.jsonl')
const emit = value => fs.appendFileSync(progress, JSON.stringify({ at: new Date().toISOString(), ...value }) + '\n')
fs.mkdirSync(path.join(profile, 'scratch'), { recursive: true })
const request = { protocolVersion: 2, operation: 'encode-selection', sourcePath: pin.sourcePath, outputPath,
  expectedSourceKey: selection.sourceKey, selection, encodeTimeoutSeconds: 1800, verificationTimeoutSeconds: 1800 }
emit({ event: 'started', title, pass, ordinal })
const stdout = fs.openSync(resultPath, 'wx'), stderr = fs.openSync(stderrPath, 'wx')
const started = Date.now()
let run
try {
  run = spawnSync(process.execPath, ['scripts/optimization-replay.mjs', '--request', '-'], {
    cwd: process.cwd(), env: { ...process.env, OPTIMSTREAM_DATA_DIR: profile, TOTALITY_OPTIMSTREAM_DATA_DIR: profile, TOTALITY_USER_DATA_DIR: profile },
    input: JSON.stringify(request), stdio: ['pipe', stdout, stderr], windowsHide: true,
  })
} finally { fs.closeSync(stdout); fs.closeSync(stderr) }
assertMatrixSourcePin(pin)
let response
let reportParseError
try { response = readMatrixJson(resultPath) } catch (error) { reportParseError = error.name }
const outputExists = fs.existsSync(outputPath)
emit({ event: 'finished', title, pass, ordinal, code: run.status, signal: run.signal,
  wallSeconds: (Date.now() - started) / 1000, status: response?.report?.encoding?.status,
  error: response?.error?.kind ?? run.error?.code, reportParseError, outputExists,
  outputBytes: outputExists ? fs.statSync(outputPath).size : undefined })
emit({ event: 'complete', attempted: 1 })
if (run.status !== 0 || !outputExists || reportParseError) process.exitCode = run.status || 1
