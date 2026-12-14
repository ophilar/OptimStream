import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'

const revision = 'e9b5f2a2d8c1b3808a55e832aeff6d41b3d67c4e'
const vendor = path.resolve(import.meta.dirname, '../vendor')
const destination = path.join(vendor, 'fluxcommon')
if (!existsSync(destination)) {
  mkdirSync(vendor, { recursive: true })
  execFileSync('git', ['clone', '--no-checkout', 'https://github.com/ophilar/FluxCommon.git', destination], { stdio: 'inherit' })
  execFileSync('git', ['-C', destination, 'checkout', '--detach', revision], { stdio: 'inherit' })
}
const head = execFileSync('git', ['-C', destination, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const dirty = execFileSync('git', ['-C', destination, 'status', '--porcelain'], { encoding: 'utf8' }).trim()
if (head !== revision || dirty) throw new Error('FluxCommon must be a clean checkout of ' + revision)
