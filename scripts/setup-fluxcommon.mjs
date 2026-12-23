import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'

const revision = '8288972b923e50e66c70219c1b937007aad1ae1b'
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
