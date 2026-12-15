import path from 'node:path'
import os from 'node:os'
import { readdirSync, statSync, realpathSync } from 'node:fs'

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
  if (['', '-wal', '-shm', '-journal'].some(suffix => exists(path.join(directory, databaseName + suffix)))) return true
  try { return readdirSync(directory).some(name => /^observations-[a-f0-9]{64}\.json$/.test(name)) }
  catch (error) { if (error.code === 'ENOENT') return false; throw error }
}

/** Bind the actual existing store; never create a second database by importing
 * a live profile. Distinct stores require an explicitly coordinated cutover. */
export function resolveOptimStreamStorage(legacyDirectory, profileDirectory, nativeDirectory = nativeOptimStreamCacheDirectory()) {
  const configured = configuredOptimStreamDataDirectory()
  if (configured) return { directory: configured, ownership: 'explicit' }
  const parent = path.dirname(legacyDirectory)
  let siblings
  try { siblings = readdirSync(parent, { withFileTypes: true }) }
  catch (error) { if (error.code !== 'ENOENT') throw error; siblings = [] }
  const candidates = [nativeDirectory, legacyDirectory, profileDirectory, ...siblings
    .filter(entry => entry.isDirectory() && /^totality(?:[-_.].+)?$/i.test(entry.name))
    .map(entry => path.join(parent, entry.name))]
  const stores = new Map()
  for (const directory of candidates) {
    if (!hasObservations(directory)) continue
    const canonical = realpathSync(directory)
    const key = process.platform === 'win32' ? canonical.toLowerCase() : canonical
    if (!stores.has(key)) stores.set(key, { directory: canonical, ownership: directory === nativeDirectory ? 'native' : 'legacy' })
  }
  if (stores.size > 1)
    throw new Error('OptimStream cache conflict: distinct observation stores coexist; reconcile the authoritative store before searching: ' + [...stores.values()].map(store => store.directory).join(', '))
  return stores.values().next().value ?? { directory: nativeDirectory, ownership: 'native' }
}
