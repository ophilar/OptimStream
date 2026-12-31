import { access, link, lstat, mkdtemp, open, readdir, realpath, rename, rm, stat, statfs, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import os from 'node:os'
import path from 'node:path'
import { configuredOptimStreamDataDirectory } from './OptimStreamDataDirectory.mjs'

// Only directories created by this helper are eligible for pruning. A live
// owner (or an inaccessible PID) is always protected. A grace period protects
// recently abandoned jobs and their potentially still-terminating children.
const prefix = 'totality-optimstream-scratch-'
const graceMs = 24 * 60 * 60 * 1000
const pattern = /^totality-optimstream-scratch-([1-9]\d*)-[A-Za-z0-9]{6}$/
const outputPrefix = '.totality-encode-'
const outputPattern = /^\.totality-encode-([1-9]\d*)-[A-Za-z0-9]{6}$/
const outputOwnerReceipt = '.optimstream-stage-owner.json'
const measurementSchema = 'optimstream-measurement-stage-v1'
const lastPruned = new Map()
const execute = promisify(execFile)
const nativeTimeoutMs = 3000
let inventory

async function command(binary, args) {
  try {
    const { stdout } = await execute(binary, args, { encoding: 'utf8', windowsHide: true,
      timeout: nativeTimeoutMs, maxBuffer: 1024 * 1024, env: { ...process.env, LC_ALL: 'C', LANG: 'C' } })
    return stdout
  } catch { return undefined }
}

/** Conservative SSD identification, never inferred from a drive letter or
 * filename. Unknown mappings (RAID, network, virtual storage) use system temp. */
async function discoverSolidStateMounts() {
  if (process.platform === 'linux') {
    const output = await command('lsblk', ['--json', '--output', 'NAME,TYPE,ROTA,RM,TRAN,MOUNTPOINTS'])
    if (!output) return []
    const mounts = new Set()
    const walk = (row, eligible = false) => {
      // Only directly mapped local nonrotational disks and their partitions.
      const local = row.type === 'disk' ? row.rota === false && row.rm === false &&
        ['nvme', 'sata', 'ata', 'sas'].includes(row.tran) : eligible && row.type === 'part' && row.rota === false
      if (local) for (const mount of row.mountpoints ?? []) if (typeof mount === 'string' && path.isAbsolute(mount)) mounts.add(mount)
      for (const child of row.children ?? []) walk(child, local)
    }
    try { for (const row of JSON.parse(output).blockdevices ?? []) walk(row) } catch { return [] }
    return [...mounts]
  }
  if (process.platform === 'win32') {
    const root = process.env.SystemRoot
    if (!root || !path.isAbsolute(root)) return []
    const shell = path.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const script = [
      "$ErrorActionPreference='Stop'",
      "$physical=@(Get-PhysicalDisk -ErrorAction SilentlyContinue)",
      "$roots=@(foreach($disk in Get-Disk) {",
      "if($disk.BusType -notin @('NVMe','SATA','ATA','SAS')) { continue }",
      "$serial=([string]$disk.SerialNumber).Trim()",
      "$matching=@($physical | Where-Object { $serial -ne '' -and ([string]$_.SerialNumber).Trim() -eq $serial })",
      "if($disk.BusType -ne 'NVMe' -and ($matching.Count -ne 1 -or $matching[0].MediaType -ne 'SSD')) { continue }",
      "foreach($partition in Get-Partition -DiskNumber $disk.Number -ErrorAction SilentlyContinue) {",
      "if($partition.DriveLetter -and (Get-Volume -DriveLetter $partition.DriveLetter -ErrorAction SilentlyContinue).DriveType -eq 'Fixed') {",
      "([string]$partition.DriveLetter)+':\\' } } })",
      "ConvertTo-Json -InputObject @($roots) -Compress",
    ].join('\n')
    const output = await command(shell, ['-NoProfile', '-NonInteractive', '-Command', script])
    try { return (JSON.parse(output) ?? []).filter(root => typeof root === 'string' && /^[A-Za-z]:\\$/.test(root)) } catch { return [] }
  }
  if (process.platform === 'darwin') {
    // Resolve actual mounted filesystems through df, then query diskutil.
    // Limit discovery to existing user/system temp and local /Volumes mounts.
    const candidates = [os.tmpdir()]
    try { for (const entry of await readdir('/Volumes', { withFileTypes: true }))
      if (entry.isDirectory()) candidates.push(path.join('/Volumes', entry.name)) } catch {}
    const mounts = new Set()
    for (const candidate of candidates) {
      const output = await command('/bin/df', ['-P', candidate])
      const line = output?.trimEnd().split('\n').at(-1)
      const match = line?.match(/^(\/dev\/disk\S+)\s+\d+\s+\d+\s+\d+\s+\d+%\s+(\/.*)$/)
      if (!match || mounts.has(match[2])) continue
      const info = await command('/usr/sbin/diskutil', ['info', match[1]])
      if (/^\s*Solid State:\s*Yes\s*$/m.test(info ?? '') &&
          /^\s*Device Location:\s*Internal\s*$/m.test(info ?? '')) mounts.add(match[2])
    }
    return [...mounts]
  }
  return []
}

async function solidStateMounts() {
  // One discovery per short-lived process, with a bounded refresh for the app.
  const now = Date.now()
  if (!inventory || now - inventory.at >= 60_000) inventory = { at: now, result: discoverSolidStateMounts() }
  return inventory.result
}

async function writableRoot(candidate, minimumFreeBytes) {
  try {
    const root = await realpath(candidate)
    const info = await stat(root, { bigint: true })
    if (!info.isDirectory()) return undefined
    await access(root, constants.W_OK | (process.platform === 'win32' ? 0 : constants.X_OK))
    const fs = await statfs(root, { bigint: true })
    const available = fs.bavail * fs.bsize
    if (available <= 0n || available < BigInt(minimumFreeBytes)) return undefined
    return { root, dev: info.dev, available }
  } catch { return undefined }
}

/** Select only writable, space-qualified local SSD roots. Prefer the ordinary
 * per-user temp when it already qualifies; otherwise existing app roots,
 * then writable SSD volume roots. No test writes to unselected volumes. */
export async function selectOptimStreamScratchRoot({ mode = 'auto', candidateRoots = [], minimumFreeBytes = 0 } = {}) {
  if (!['auto', 'system'].includes(mode) || !Number.isSafeInteger(minimumFreeBytes) || minimumFreeBytes < 0 ||
      !Array.isArray(candidateRoots) || candidateRoots.some(root => typeof root !== 'string' || !path.isAbsolute(root)))
    throw new Error('Invalid OptimStream scratch selection options')
  const system = os.tmpdir()
  if (mode === 'system') {
    const candidate = await writableRoot(system, minimumFreeBytes)
    if (!candidate) throw new Error('System OptimStream scratch must be writable and have enough free space')
    return candidate.root
  }
  const configured = configuredOptimStreamDataDirectory()
  if (configured) {
    const candidate = await writableRoot(path.join(configured, 'scratch'), minimumFreeBytes)
    if (!candidate) throw new Error('Configured OptimStream scratch must exist, be writable, and have enough free space')
    return candidate.root
  }
  const mounts = await solidStateMounts()
  const ssdDevices = new Set()
  for (const mount of mounts) {
    try { ssdDevices.add((await stat(mount, { bigint: true })).dev) } catch {}
  }
  const knownSSD = candidate => candidate && ssdDevices.has(candidate.dev)
  const ordinary = await writableRoot(system, minimumFreeBytes)
  if (knownSSD(ordinary)) return ordinary.root
  const suitable = []
  for (const root of new Set(candidateRoots)) {
    const candidate = await writableRoot(root, minimumFreeBytes)
    if (knownSSD(candidate)) return candidate.root
  }
  for (const root of new Set(mounts)) {
    // Never place disposable files on the Unix root mount itself.
    if (process.platform !== 'win32' && path.resolve(root) === '/') continue
    const candidate = await writableRoot(root, minimumFreeBytes)
    if (knownSSD(candidate)) suitable.push(candidate)
  }
  suitable.sort((a,b) => a.available === b.available ? a.root.localeCompare(b.root) : a.available > b.available ? -1 : 1)
  if (suitable.length) return suitable[0].root
  if (ordinary) return ordinary.root
  throw new Error('No writable scratch root meets the requested free-space requirement')
}

// Output stages must stay on the output volume for atomic hardlink publication.
// Their receipt binds the exact created directory, not a user filename.
function outputDirectoryIdentity(info) {
  return [info.dev, info.ino, info.birthtimeNs].map(String)
}
function hasOutputDirectoryIdentity(info, identity) {
  return info.isDirectory() && info.ino > 0n &&
    JSON.stringify(outputDirectoryIdentity(info)) === JSON.stringify(identity)
}
// A caller may have placed unrelated data into a staging directory. Only
// the files created by the actual output/assessment protocols are disposable.
const outputCandidateNames = new Set(['candidate.mkv', 'candidate.mp4'])
async function hasOnlyOutputStageArtifacts(directory) {
  const receiptTemporary = /^\.optimstream-stage-owner\.json-[0-9a-f-]{36}$/
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isFile() && (entry.name === outputOwnerReceipt || receiptTemporary.test(entry.name) ||
        outputCandidateNames.has(entry.name))) continue
    if (!entry.isDirectory() || !/^output-assessment-[A-Za-z0-9]{6}$/.test(entry.name)) return false
    for (const log of await readdir(path.join(directory, entry.name), { withFileTypes: true })) {
      if (!log.isFile() || !/^(?:window|structural)-\d+\.json$/.test(log.name)) return false
    }
  }
  return true
}
async function readOwnerReceipt(directory) {
  try {
    const receiptPath = path.join(directory, outputOwnerReceipt)
    const receiptInfo = await lstat(receiptPath, { bigint: true })
    if (!receiptInfo.isFile() || receiptInfo.size > 4096n) return false
    const file = await open(receiptPath, 'r')
    try {
      const opened = await file.stat({ bigint: true })
      if (opened.dev !== receiptInfo.dev || opened.ino !== receiptInfo.ino || !opened.isFile() || opened.size > 4096n) return false
      const bytes = Buffer.alloc(4097)
      const { bytesRead } = await file.read(bytes, 0, bytes.length, 0)
      if (bytesRead > 4096) return false
      return JSON.parse(bytes.subarray(0, bytesRead).toString('utf8'))
    } finally { await file.close() }
  } catch { return false } // Missing, malformed, or inaccessible evidence cannot authorize cleanup.
}
function ownsDirectory(receipt, schema, name, owner, info) {
  return receipt?.schema === schema && receipt.name === name &&
    receipt.ownerPid === owner && Number.isFinite(receipt.ownerStartedAt) && receipt.ownerStartedAt > 0 &&
    hasOutputDirectoryIdentity(info, receipt.directoryIdentity)
}
async function quiescentOutputStage(directory, name, owner, info) {
  const receipt = await readOwnerReceipt(directory)
  return ownsDirectory(receipt, 'optimstream-output-stage-v1', name, owner, info) &&
    receipt.state === 'quiescent' && await hasOnlyOutputStageArtifacts(directory)
}
async function writeOwnerReceipt(directory, receipt, state) {
  if (!hasOutputDirectoryIdentity(await lstat(directory, { bigint: true }), receipt.directoryIdentity))
    throw new Error('OptimStream scratch directory creation identity is not verified')
  // A partial write never replaces a valid ownership receipt.
  const pending = path.join(directory, outputOwnerReceipt + '-' + randomUUID())
  await writeFile(pending, JSON.stringify({ ...receipt, state }), { flag: 'wx' })
  await rename(pending, path.join(directory, outputOwnerReceipt))
}

function scratchOwnerAbsent(owner) {
  if (!Number.isSafeInteger(owner) || owner === process.pid) return false
  try { process.kill(owner, 0); return false }
  catch (error) { return error?.code === 'ESRCH' }
}

export async function pruneOptimStreamScratch(root = os.tmpdir(), now = Date.now(), purpose = 'measurement') {
  if (purpose !== 'measurement' && purpose !== 'output') throw new Error('Invalid OptimStream scratch purpose')
  const output = purpose === 'output'
  let removed = 0
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const match = (output ? outputPattern : pattern).exec(entry.name)
    if (!match || !entry.isDirectory()) continue
    const directory = path.join(root, entry.name)
    const owner = Number(match[1])
    if (!scratchOwnerAbsent(owner)) continue
    const info = await lstat(directory, { bigint: true }).catch(error => {
      if (error?.code === 'ENOENT') return undefined
      throw error
    })
    if (!info?.isDirectory() || now - Number(info.mtimeMs) < graceMs) continue
    const receipt = output ? undefined : await readOwnerReceipt(directory)
    const quiescent = output ? await quiescentOutputStage(directory, entry.name, owner, info) :
      ownsDirectory(receipt, measurementSchema, entry.name, owner, info) && receipt.state === 'quiescent'
    if (info.birthtimeNs <= 0n || !quiescent) {
      process.emitWarning('Preserved OptimStream scratch without verified quiescent ownership: ' + directory)
      continue
    }
    // Recheck the identity immediately before removing. In particular a
    // matching name copied to a newly created directory is not ownership.
    const current = await lstat(directory, { bigint: true }).catch(error => {
      if (error?.code === 'ENOENT') return undefined
      throw error
    })
    if (!current || !hasOutputDirectoryIdentity(current, outputDirectoryIdentity(info)) || !scratchOwnerAbsent(owner)) continue
    await rm(directory, { recursive: true, force: true })
    removed++
  }
  return removed
}

export async function createOptimStreamScratch(options) {
  const root = await selectOptimStreamScratchRoot(options)
  const now = Date.now()
  if (now - (lastPruned.get(root) ?? 0) >= graceMs) {
    await pruneOptimStreamScratch(root)
    lastPruned.set(root, now)
  }
  const directory = await mkdtemp(path.join(root, prefix + process.pid + '-'))
  const info = await lstat(directory, { bigint: true })
  const receipt = { schema: measurementSchema, name: path.basename(directory), ownerPid: process.pid,
    ownerStartedAt: performance.timeOrigin, directoryIdentity: outputDirectoryIdentity(info) }
  // The path API grants active ownership until its existing explicit disposal
  // call. Death alone cannot prove that spawned media processes have terminated.
  await writeOwnerReceipt(directory, receipt, 'active')
  return directory
}

/** A full output stage is recoverable only when no media process can still
 * own it. Persist quiescence before cleanup, and activity before media work.
 * An abrupt crash during work, or an unconfirmed termination, stays protected. */
export async function createOptimStreamOutputStage(outputDirectory) {
  const root = await realpath(outputDirectory)
  const directory = await mkdtemp(path.join(root, outputPrefix + process.pid + '-'))
  const info = await lstat(directory, { bigint: true })
  const receipt = { schema: 'optimstream-output-stage-v1', name: path.basename(directory),
    ownerPid: process.pid, ownerStartedAt: performance.timeOrigin, directoryIdentity: outputDirectoryIdentity(info) }
  let active = false
  const setState = async state => {
    await writeOwnerReceipt(directory, receipt, state)
  }
  try { await setState('quiescent') }
  catch (error) {
    // No child can have started during receipt initialization, but a
    // replaced directory is not ours to remove.
    const current = await lstat(directory, { bigint: true }).catch(() => undefined)
    if (current && hasOutputDirectoryIdentity(current, receipt.directoryIdentity))
      await cleanOptimStreamScratch(directory)
    throw error
  }
  const candidatePath = extension => {
    const name = 'candidate' + extension
    if (!outputCandidateNames.has(name)) throw new Error('Invalid output stage candidate extension')
    return path.join(directory, name)
  }
  return {
    directory,
    candidatePath,
    async deliver(extension, output, signal) {
      const candidate = candidatePath(extension)
      // Last synchronous cancellation checkpoint before initiating the native
      // exclusive link. Not a promise to revoke an already completed link.
      signal?.throwIfAborted()
      await link(candidate, output)
    },
    async run(work, isTerminationUnconfirmed) {
      if (active) throw new Error('Output stage media ownership has not been released')
      active = true
      await setState('active')
      let confirmed = false
      try {
        const result = await work()
        confirmed = true
        return result
      } catch (error) {
        confirmed = !isTerminationUnconfirmed(error)
        throw error
      } finally {
        if (confirmed) {
          await setState('quiescent')
          active = false
        }
      }
    },
    async cleanup() {
      if (active) return false
      const current = await lstat(directory, { bigint: true })
      if (!await quiescentOutputStage(directory, receipt.name, receipt.ownerPid, current)) return false
      await cleanOptimStreamScratch(directory)
      return true
    },
  }
}

export async function cleanOptimStreamScratch(directory) {
  const name = path.basename(directory)
  if (pattern.test(name)) {
    const info = await lstat(directory, { bigint: true }).catch(error => {
      if (error?.code === 'ENOENT') return undefined
      throw error
    })
    if (!info) return
    const receipt = await readOwnerReceipt(directory)
    if (!ownsDirectory(receipt, measurementSchema, name, process.pid, info) ||
        receipt.ownerStartedAt !== performance.timeOrigin)
      throw new Error('Cannot dispose OptimStream measurement scratch without current ownership: ' + directory)
    await writeOwnerReceipt(directory, receipt, 'quiescent')
  }
  await rm(directory, { recursive: true, force: true })
}
