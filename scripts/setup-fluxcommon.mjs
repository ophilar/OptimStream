import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'

const revision = 'fecc652d36d6b514e4afb068a7d3ef91f9f05808'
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
