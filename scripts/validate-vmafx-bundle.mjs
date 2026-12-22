import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const sha256 = /^[a-f0-9]{64}$/
const schemaVersion = 1

const fail = message => { throw new Error(`Invalid VMAFx bundle manifest: ${message}`) }

async function digest(file) {
  return createHash('sha256').update(await readFile(file)).digest('hex')
}

function nonEmpty(value, name) {
  if (typeof value !== 'string' || value.trim() === '') fail(`${name} is required`)
  return value
}

function digestField(value, name) {
  if (typeof value !== 'string' || !sha256.test(value)) fail(`${name} must be a lowercase SHA-256 digest`)
  return value
}

function relativeManifestPath(value, name) {
  const relative = nonEmpty(value, name)
  if (path.isAbsolute(relative) || relative.split(/[\\/]/u).includes('..')) fail(`${name} must be a relative path`)
  return relative
}

export async function validateVmafxBundleManifest(manifest, { root } = {}) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) fail('root must be an object')
  if (manifest.schemaVersion !== schemaVersion) fail(`schemaVersion must be ${schemaVersion}`)
  if (manifest.platform !== 'win32') fail('platform must be win32')
  const ffmpeg = manifest.ffmpeg
  if (!ffmpeg || typeof ffmpeg !== 'object') fail('ffmpeg record is required')
  relativeManifestPath(ffmpeg.file, 'ffmpeg.file')
  digestField(ffmpeg.sha256, 'ffmpeg.sha256')
  nonEmpty(ffmpeg.version, 'ffmpeg.version')
  nonEmpty(ffmpeg.sourceRevision, 'ffmpeg.sourceRevision')
  const vmafx = manifest.vmafx
  if (!vmafx || typeof vmafx !== 'object') fail('vmafx record is required')
  nonEmpty(vmafx.sourceRevision, 'vmafx.sourceRevision')
  nonEmpty(vmafx.model, 'vmafx.model')
  if (!Array.isArray(vmafx.patches) || vmafx.patches.some(patch => typeof patch !== 'string' || patch.trim() === ''))
    fail('vmafx.patches must be a non-empty-string array')
  const source = manifest.correspondingSource
  if (!source || typeof source !== 'object') fail('correspondingSource record is required')
  nonEmpty(source.url, 'correspondingSource.url')
  nonEmpty(source.revision, 'correspondingSource.revision')
  digestField(source.archiveSha256, 'correspondingSource.archiveSha256')
  if (!Array.isArray(manifest.licenses) || manifest.licenses.length === 0) fail('at least one license record is required')
  const licenseIds = new Set()
  for (const [index, license] of manifest.licenses.entries()) {
    if (!license || typeof license !== 'object') fail(`licenses[${index}] must be an object`)
    const id = nonEmpty(license.id, `licenses[${index}].id`)
    if (licenseIds.has(id)) fail(`duplicate license id ${id}`)
    licenseIds.add(id)
    nonEmpty(license.name, `licenses[${index}].name`)
    relativeManifestPath(license.file, `licenses[${index}].file`)
  }
  if (!Array.isArray(manifest.files) || manifest.files.length === 0) fail('files must contain the bundle files')
  const seen = new Set()
  const files = []
  for (const [index, entry] of manifest.files.entries()) {
    if (!entry || typeof entry !== 'object') fail(`files[${index}] must be an object`)
    const file = relativeManifestPath(entry.file, `files[${index}].file`)
    if (seen.has(file)) fail(`duplicate bundle file ${file}`)
    seen.add(file)
    const hash = digestField(entry.sha256, `files[${index}].sha256`)
    const licenseId = nonEmpty(entry.licenseId, `files[${index}].licenseId`)
    if (!licenseIds.has(licenseId)) fail(`files[${index}] references unknown license ${licenseId}`)
    files.push({ file, sha256: hash, licenseId })
  }
  if (!seen.has(ffmpeg.file)) fail('ffmpeg.file must appear in files')
  const ffmpegDirectory = path.posix.dirname(ffmpeg.file.replaceAll('\\', '/'))
  const adjacentRuntime = files.some(entry => {
    const normalized = entry.file.replaceAll('\\', '/')
    return normalized.toLowerCase().endsWith('.dll') && path.posix.dirname(normalized) === ffmpegDirectory
  })
  if (!adjacentRuntime) fail('at least one VMAFx runtime DLL must be adjacent to ffmpeg.file')
  const bundleRoot = root ? path.resolve(root) : undefined
  if (bundleRoot) {
    for (const entry of files) {
      const file = path.resolve(bundleRoot, entry.file)
      const info = await stat(file).catch(() => undefined)
      if (!info?.isFile()) fail(`missing bundle file ${entry.file}`)
      const actual = await digest(file)
      if (actual !== entry.sha256) fail(`digest mismatch for ${entry.file}`)
    }
  }
  return { schemaVersion, platform: manifest.platform, files: files.length, licenseIds: [...licenseIds] }
}

export async function readAndValidateVmafxBundleManifest(manifestPath, options) {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  return validateVmafxBundleManifest(manifest, options)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [manifestPath, root] = process.argv.slice(2)
  if (!manifestPath || process.argv.length > 4) {
    console.error('Usage: node scripts/validate-vmafx-bundle.mjs <manifest.json> [bundle-root]')
    process.exitCode = 2
  } else {
    try {
      const result = await readAndValidateVmafxBundleManifest(path.resolve(manifestPath), root ? { root } : undefined)
      console.log(JSON.stringify(result))
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error))
      process.exitCode = 1
    }
  }
}
