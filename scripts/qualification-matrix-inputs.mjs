import fs from 'node:fs'
import path from 'node:path'

export function requireMatrixPath(name, env = process.env) {
  const value = env[name]
  if (!value || !path.isAbsolute(value)) throw new Error(`${name} must be an explicit absolute path`)
  return value
}

export function readMatrixJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
}

export function loadMatrixSourcePins(file) {
  const pins = readMatrixJson(file)
  if (!Array.isArray(pins) || !pins.length) throw new Error('Matrix source pins must be a nonempty array')
  const labels = new Set()
  for (const pin of pins) {
    if (!pin || typeof pin.label !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(pin.label) || labels.has(pin.label)
        || typeof pin.sourcePath !== 'string' || !path.isAbsolute(pin.sourcePath)
        || !Number.isSafeInteger(pin.bytes) || pin.bytes <= 0
        || !Number.isSafeInteger(pin.modifiedMs)) {
      throw new Error('Matrix source pins require unique safe labels, absolute source paths, size and modification time')
    }
    labels.add(pin.label)
  }
  return pins
}

export function assertMatrixSourcePin(pin) {
  const stat = fs.statSync(pin.sourcePath)
  if (!stat.isFile() || stat.size !== pin.bytes || Math.floor(stat.mtimeMs) !== pin.modifiedMs) {
    throw new Error(`source changed for ${pin.label}`)
  }
}

export function matrixSelection(env = process.env) {
  const report = env.OPTIMSTREAM_VERIFICATION_REPORT
  const match = /^([a-zA-Z0-9][a-zA-Z0-9_-]*)-current-(cold|warm)\.json$/.exec(report ?? '')
  if (!match) throw new Error('OPTIMSTREAM_VERIFICATION_REPORT must name one current cold or warm report')
  const raw = env.OPTIMSTREAM_VERIFICATION_ORDINAL
  const ordinal = Number(raw)
  if (!/^[1-9][0-9]*$/.test(raw ?? '') || !Number.isSafeInteger(ordinal)) {
    throw new Error('OPTIMSTREAM_VERIFICATION_ORDINAL must be a positive receipt index')
  }
  return { report, title: match[1], pass: match[2], ordinal }
}
