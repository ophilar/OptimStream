import path from 'node:path'
import os from 'node:os'
import { readdirSync, statSync } from 'node:fs'

/** Explicitly bind an existing authoritative store during consumer cutover. */
export function configuredOptimStreamDataDirectory() {
  const value = process.env.TOTALITY_OPTIMSTREAM_DATA_DIR
  if (!value) return undefined
  if (!path.isAbsolute(value) || /^[/\\\\]{2}/.test(value) || path.resolve(value) === path.parse(path.resolve(value)).root)
    throw new Error('TOTALITY_OPTIMSTREAM_DATA_DIR must be an absolute local directory, not a volume root')
  return path.resolve(value)
}

export function nativeOptimStreamCacheDirectory(platform = process.platform, env = process.env, home = os.homedir()) {
  if (platform === 'win32') return path.win32.join(env.LOCALAPPDATA || path.win32.join(home, 'AppData', 'Local'), 'OptimStream', 'Cache')
  if (platform === 'darwin') return path.posix.join(home, 'Library', 'Caches', 'OptimStream')
  const xdg = env.XDG_CACHE_HOME
  return path.posix.join(xdg && path.posix.isAbsolute(xdg) ? xdg : path.posix.join(home, '.cache'), 'optimstream')
}

const databaseName = 'optimstream-observations.sqlite3'
function exists(filename) {
  try { statSync(filename); return true }
  catch (error) { if (error.code === 'ENOENT') return false; throw error }
}
function hasObservations(directory) {
  return ['', '-wal', '-shm', '-journal'].some(suffix => exists(path.join(directory, databaseName + suffix)))
}

/** Resolve once for both durable stores. Do not create another database while
 * legacy writers or unmerged evidence still exist. No files are moved here. */
export function resolveOptimStreamStorage(legacyDirectory, profileDirectory, nativeDirectory = nativeOptimStreamCacheDirectory()) {
  const configured = configuredOptimStreamDataDirectory()
  if (configured) return { directory: configured, ownership: 'explicit' }
  const parent = path.dirname(legacyDirectory)
  let siblings
  try { siblings = readdirSync(parent, { withFileTypes: true }) }
  catch (error) { if (error.code !== 'ENOENT') throw error; siblings = [] }
  const legacyCandidates = new Set([legacyDirectory, profileDirectory, ...siblings
    .filter(entry => entry.isDirectory() && /^totality(?:[-_.].+)?$/i.test(entry.name))
    .map(entry => path.join(parent, entry.name))])
  const hasLegacy = [...legacyCandidates].some(hasObservations)
  if (hasLegacy && hasObservations(nativeDirectory))
    throw new Error('OptimStream cache conflict: native and legacy observations coexist; reconcile the authoritative store before searching')
  return hasLegacy ? { directory: legacyDirectory, ownership: 'legacy', legacyProfileDirectory: profileDirectory }
    : { directory: nativeDirectory, ownership: 'native' }
}
