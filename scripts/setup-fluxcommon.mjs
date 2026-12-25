import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'

const revision = 'ada4a7a65e0f16eebccd6be505e6f3534d97131b'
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
