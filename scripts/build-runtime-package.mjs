#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, readdir, stat, writeFile, rm, lstat } from 'node:fs/promises'
import { builtinModules } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const stagedProject = path.resolve(scriptDirectory, '..')
const args = process.argv.slice(2)
const option = name => {
  const index = args.indexOf(name)
  if (index < 0) return undefined
  const value = args[index + 1]
  if (!value || value.startsWith('--')) throw new Error(name + ' requires a value')
  return value
}
for (let index = 0; index < args.length; index++) {
  if (!['--source-root', '--out-dir', '--archive'].includes(args[index])) throw new Error('Unknown build option: ' + args[index])
  index++
}
if (Number(process.versions.node.split('.')[0]) < 24) throw new Error('OptimStream runtime packaging requires Node.js >=24')

const sourceRoot = path.resolve(option('--source-root') ?? process.env.OPTIMSTREAM_SOURCE_ROOT ?? stagedProject)
const outputDirectory = path.resolve(option('--out-dir') ?? process.env.OPTIMSTREAM_PACKAGE_OUT ?? path.join(stagedProject, 'release'))
const archiveOption = option('--archive')
const archivePath = archiveOption ? path.resolve(archiveOption) : undefined
if (archivePath && (archivePath === outputDirectory || archivePath.startsWith(outputDirectory + path.sep))) throw new Error('Distribution archive must be outside the payload directory')
if (archivePath && path.basename(archivePath) !== `optimstream-runtime-${process.platform}-${process.arch}.zip`) throw new Error('Archive filename must identify the current platform and architecture')
const { buildAliases } = await import(pathToFileURL(path.join(sourceRoot, 'buildAliases.mts')))
const sourceEntry = path.join(sourceRoot, 'scripts', 'optimization-replay.mjs')
const sourcePackage = JSON.parse(await readFile(path.join(sourceRoot, 'package.json'), 'utf8'))
const sourceLock = JSON.parse(await readFile(path.join(sourceRoot, 'package-lock.json'), 'utf8'))
const source = (await readFile(sourceEntry, 'utf8')).replace(/\r\n/g, '\n')
const protocolSource = await readFile(path.join(sourceRoot, 'src', 'shared', 'optimstream-protocol.mjs'), 'utf8')
const protocolVersion = Number(protocolSource.match(/export const protocolVersion\s*=\s*(\d+)/)?.[1])
if (!Number.isSafeInteger(protocolVersion)) throw new Error('Could not resolve the source protocol version')

const moduleMatches = [...source.matchAll(/await vite\.ssrLoadModule\((['"])(\/src\/[^'"]+)\1\)/g)]
const modulePaths = [...new Set(moduleMatches.map(match => match[2]))]
const loaderCallCount = [...source.matchAll(/vite\.ssrLoadModule\(/g)].length
if (moduleMatches.length === 0 || loaderCallCount !== moduleMatches.length)
  throw new Error('Runtime module loads must remain literal and statically resolvable')
const expectedSourceShape = [
  "import { createServer } from 'vite'",
  "import { buildAliases } from '../buildAliases.mts'",
  'const vite = await createServer({',
  '\n  try {\n    let capabilitySnapshot',
  '\n  } finally {\n    await vite.close()\n  }',
  "if (args.length === 1 && args[0] === '--version') {",
]
for (const marker of expectedSourceShape) {
  if (source.split(marker).length !== 2) throw new Error('Expected one source marker, found zero or multiple: ' + marker)
}

const plugin = {
  name: 'optimstream-production-runtime',
  enforce: 'pre',
  transform(code, id) {
    if (path.resolve(id) !== path.resolve(sourceEntry)) return null
    let transformed = code.replace(/\r\n/g, '\n')
    transformed = transformed.replace("import { createServer } from 'vite'\n", '')
    transformed = transformed.replace("import { buildAliases } from '../buildAliases.mts'\n", '')
    transformed = transformed.replace("const root = path.resolve(import.meta.dirname, '..')\n", '')
    if (transformed === code) throw new Error('Could not remove build-only source entry dependencies')
    transformed = transformed.replace(
      /const vite = await createServer\(\{[\s\S]*?\n  try \{\n    let capabilitySnapshot/,
      '  {\n    let capabilitySnapshot',
    )
    if (transformed === code || transformed.includes('createServer(') || transformed.includes('buildAliases'))
      throw new Error('Could not replace exactly the Vite development-server boundary')
    let replacedCalls = 0
    transformed = transformed.replace(/await vite\.ssrLoadModule\((['"])(\/src\/[^'"]+)\1\)/g, (_match, _quote, modulePath) => {
      replacedCalls++
      const relativeModule = path.posix.relative('/scripts/', modulePath)
      if (!relativeModule.startsWith('../src/')) throw new Error('Runtime module is outside the compiled source tree: ' + modulePath)
      return `await import(${JSON.stringify(relativeModule)})`
    })
    if (replacedCalls !== moduleMatches.length) throw new Error('Not every literal runtime module load was retained')
    transformed = transformed.replace('\n  } finally {\n    await vite.close()\n  }', '\n  }')
    if (transformed.includes('ssrLoadModule') || transformed.includes('vite.'))
      throw new Error('Compiled entry retained a development-server module loader or close call')
    return { code: transformed, map: null }
  },
}

const commit = execFileSync('git', ['-C', sourceRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
if (!/^[0-9a-f]{40,64}$/.test(commit)) throw new Error('Could not resolve the source Git revision')
try {
  execFileSync('git', ['-C', sourceRoot, 'diff', '--quiet', 'HEAD', '--', 'package.json', 'package-lock.json', 'buildAliases.mts', 'scripts/optimization-replay.mjs', 'scripts/optimization-measure-synthetic.mjs', 'scripts/setup-fluxcommon.mjs', 'src'])
} catch {
  throw new Error('Runtime source differs from the approved committed revision')
}
const untrackedRuntimeSource = execFileSync('git', ['-C', sourceRoot, 'status', '--porcelain=v1', '--untracked-files=all', '--', 'package.json', 'package-lock.json', 'buildAliases.mts', 'scripts/optimization-replay.mjs', 'scripts/optimization-measure-synthetic.mjs', 'scripts/setup-fluxcommon.mjs', 'src'], { encoding: 'utf8' })
if (untrackedRuntimeSource.trim()) throw new Error('Untracked files exist in the runtime source boundary')
// The existing setup command owns the FluxCommon pin. Verify its local checkout
// and npm's installed package before packaging; never clone or repair here.
const fluxCommonRoot = path.join(sourceRoot, 'vendor', 'fluxcommon')
if (!(await stat(fluxCommonRoot)).isDirectory()) throw new Error('Pinned FluxCommon checkout is unavailable')
execFileSync(process.execPath, [path.join(sourceRoot, 'scripts', 'setup-fluxcommon.mjs')], { stdio: 'inherit' })
const fluxCommonRevision = execFileSync('git', ['-C', fluxCommonRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const fluxCommonSource = path.join(fluxCommonRoot, 'packages', 'optimization')
const fluxCommonInstalled = path.join(sourceRoot, 'node_modules', '@fluxcommon', 'optimization')
const fluxCommonPackage = JSON.parse(await readFile(path.join(fluxCommonSource, 'package.json'), 'utf8'))
for (const file of ['package.json', ...fluxCommonPackage.files]) {
  if (path.basename(file) !== file) throw new Error('Unexpected FluxCommon package file: ' + file)
  const expected = await readFile(path.join(fluxCommonSource, file))
  const installed = await readFile(path.join(fluxCommonInstalled, file))
  if (!expected.equals(installed)) throw new Error('Installed FluxCommon differs from its pinned revision: ' + file)
}


try {
  await stat(outputDirectory)
  throw new Error('Runtime package output already exists; choose a new empty output directory')
} catch (error) {
  if (error.code !== 'ENOENT') throw error
}
await mkdir(outputDirectory)
const buildResult = await build({
  configFile: false,
  root: sourceRoot,
  resolve: { alias: buildAliases },
  ssr: { noExternal: ['zod', 'yaml', '@fluxcommon/optimization'] },
  plugins: [plugin],
  logLevel: 'info',
  build: {
    target: 'node24',
    ssr: sourceEntry,
    outDir: outputDirectory,
    emptyOutDir: false,
    minify: false,
    rollupOptions: {
      external: id => id === 'better-sqlite3' || id.startsWith('node:') || builtinModules.includes(id),
      output: {
        format: 'es',
        entryFileNames: 'optimstream.mjs',
        chunkFileNames: 'chunks/[name]-[hash].mjs',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
})

const artifactPath = path.join(outputDirectory, 'optimstream.mjs')
await stat(artifactPath)
const emittedFiles = []
async function collectFiles(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name)
    if (entry.isDirectory()) await collectFiles(absolute)
    else if (entry.isFile()) emittedFiles.push(absolute)
    else throw new Error('Unexpected non-file in runtime package output: ' + absolute)
  }
}
await collectFiles(outputDirectory)
if (!emittedFiles.includes(artifactPath)) throw new Error('Vite SSR build did not emit the runtime entry')
const emittedSet = new Set(emittedFiles.map(file => path.resolve(file)))
let nativeBindingReferenced = false
const builtinSpecifiers = new Set([...builtinModules, ...builtinModules.map(name => name.startsWith('node:') ? name : `node:${name}`)])
const outputBundles = Array.isArray(buildResult) ? buildResult : [buildResult]
for (const bundle of outputBundles) {
  if (!Array.isArray(bundle.output)) throw new Error('Expected Vite output metadata')
  for (const chunk of bundle.output.filter(item => item.type === 'chunk')) {
    for (const specifier of [...chunk.imports, ...chunk.dynamicImports]) {
      if (specifier === 'better-sqlite3') { nativeBindingReferenced = true; continue }
      if (builtinSpecifiers.has(specifier)) continue
      const target = path.resolve(outputDirectory, specifier)
      if (!emittedSet.has(target)) throw new Error('Production artifact retained an untracked external or missing chunk: ' + specifier)
    }
  }
}
if (!nativeBindingReferenced) throw new Error('Production artifact did not retain the external native SQLite binding')

const runtimePackagePath = 'node_modules/better-sqlite3'
const runtimePackage = sourceLock.packages[runtimePackagePath]
if (!runtimePackage) throw new Error('Locked better-sqlite3 package is missing from package-lock.json')
const lockPackages = { '': { name: 'optimstream-runtime', version: sourcePackage.version, license: sourcePackage.license,
  dependencies: { 'better-sqlite3': runtimePackage.version }, engines: { node: '>=24' } } }
const pending = ['better-sqlite3']
const visited = new Set()
while (pending.length) {
  const name = pending.pop()
  if (visited.has(name)) continue
  visited.add(name)
  const key = `node_modules/${name}`
  const record = sourceLock.packages[key]
  if (!record) throw new Error('Locked runtime dependency is missing: ' + name)
  lockPackages[key] = record
  for (const dependency of Object.keys({ ...record.dependencies, ...record.optionalDependencies })) pending.push(dependency)
}
const runtimeDependencies = [...visited].sort()
const receipt = {
  name: 'OptimStream', version: sourcePackage.version, commit, protocolVersion, fluxCommonRevision,
}
await writeFile(path.join(outputDirectory, 'package.json'), JSON.stringify({
  name: 'optimstream-runtime', version: sourcePackage.version, private: true, type: 'module', license: sourcePackage.license,
  engines: { node: '>=24' }, bin: { optimstream: 'optimstream.mjs' },
  dependencies: { 'better-sqlite3': runtimePackage.version },
}, null, 2) + '\n')
await writeFile(path.join(outputDirectory, 'package-lock.json'), JSON.stringify({ name: 'optimstream-runtime', version: sourcePackage.version,
  lockfileVersion: 3, requires: true, packages: lockPackages }, null, 2) + '\n')
async function copyInstalledPackage(name) {
  const source = path.join(sourceRoot, 'node_modules', name)
  const destination = path.join(outputDirectory, 'node_modules', name)
  const installedManifest = JSON.parse(await readFile(path.join(source, 'package.json'), 'utf8'))
  if (installedManifest.version !== lockPackages[`node_modules/${name}`].version) throw new Error('Installed runtime package differs from lock: ' + name)
  await mkdir(destination, { recursive: true })
  async function copyTree(from, to) {
    for (const entry of await readdir(from, { withFileTypes: true })) {
      const input = path.join(from, entry.name)
      const output = path.join(to, entry.name)
      const info = await lstat(input)
      if (info.isSymbolicLink()) throw new Error('Symlink in installed runtime dependency: ' + input)
      if (info.isDirectory()) { await mkdir(output); await copyTree(input, output) }
      else if (info.isFile()) await writeFile(output, await readFile(input), { flag: 'wx' })
      else throw new Error('Unexpected installed dependency entry: ' + input)
    }
  }
  await copyTree(source, destination)
}
for (const name of runtimeDependencies) await copyInstalledPackage(name)
execFileSync(process.execPath, ['-e', "const {createRequire}=require('node:module');const fs=require('node:fs');const path=require('node:path');const root=fs.realpathSync(path.dirname(process.argv[1]));const localRequire=createRequire(process.argv[1]);const inside=p=>{const rel=path.relative(root,fs.realpathSync(p));return !path.isAbsolute(rel)&&!rel.startsWith('..'+path.sep)&&rel!=='..'};if(!inside(localRequire.resolve('better-sqlite3')))throw new Error('Native package resolved outside payload');const Database=localRequire('better-sqlite3');const db=new Database(':memory:');if(!db.prepare('select sqlite_version() as v').get().v)throw new Error('SQLite native probe failed');db.close();const natives=Object.keys(require.cache).filter(p=>p.endsWith('.node'));if(natives.length!==1||!inside(natives[0]))throw new Error('Native module resolved outside payload')", path.join(outputDirectory, 'package.json')], {
  cwd: outputDirectory, stdio: 'inherit',
})
const fluxCommonLicense = await readFile(path.join(sourceRoot, 'vendor', 'fluxcommon', 'packages', 'optimization', 'LICENSE'))
await mkdir(path.join(outputDirectory, 'licenses'))
await writeFile(path.join(outputDirectory, 'licenses', 'OptimStream-LICENSE'), await readFile(path.join(sourceRoot, 'LICENSE')))
await writeFile(path.join(outputDirectory, 'licenses', 'FluxCommon-optimization-LICENSE'), fluxCommonLicense)
// Native packages already carry their own license files; bundled JS libraries
// do not, so preserve the licenses of the bundled dependencies explicitly.
for (const name of runtimeDependencies) {
  const installed = await readdir(path.join(outputDirectory, 'node_modules', name))
  if (!installed.some(file => /^licen[sc]e(?:\.|$)/i.test(file))) throw new Error('Installed runtime dependency has no license file: ' + name)
}
for (const name of ['zod', 'yaml']) {
  await writeFile(path.join(outputDirectory, 'licenses', `${name}-LICENSE`), await readFile(path.join(sourceRoot, 'node_modules', name, 'LICENSE')))
}
await collectFiles(outputDirectory)
const packageFiles = [...new Set(emittedFiles)].sort()
const fileDigests = []
const packageDigest = createHash('sha256')
for (const file of packageFiles) {
  const relativePath = path.relative(outputDirectory, file).replaceAll(path.sep, '/')
  const digest = createHash('sha256').update(await readFile(file)).digest('hex')
  fileDigests.push({ path: relativePath, sha256: digest })
  packageDigest.update(relativePath).update('\0').update(digest).update('\n')
}
const packageReceipt = { ...receipt, packageSha256: packageDigest.digest('hex'), files: fileDigests }
await writeFile(path.join(outputDirectory, 'optimstream-runtime-receipt.json'), JSON.stringify(packageReceipt, null, 2) + '\n')
if (archivePath) {
  const distributionFiles = [...fileDigests, {
    path: 'optimstream-runtime-receipt.json',
    sha256: createHash('sha256').update(await readFile(path.join(outputDirectory, 'optimstream-runtime-receipt.json'))).digest('hex'),
  }]
  const distributionReceipt = {
    schemaVersion: 1,
    platform: process.platform,
    arch: process.arch,
    node: { version: process.version, minimumMajor: 24, requiredAbi: process.versions.modules },
    packageSha256: packageReceipt.packageSha256,
    files: distributionFiles.sort((left, right) => left.path.localeCompare(right.path)),
  }
  await writeFile(path.join(outputDirectory, 'optimstream-distribution-receipt.json'), JSON.stringify(distributionReceipt, null, 2) + '\n')
  try {
    await stat(archivePath)
    throw new Error('Distribution archive already exists; choose a new archive path')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  try {
    execFileSync('tar', ['-a', '-c', '-f', archivePath, '-C', outputDirectory, '.'], { stdio: 'inherit' })
    const listedFiles = execFileSync('tar', ['-t', '-f', archivePath], { encoding: 'utf8' }).split(/\r?\n/)
      .filter(name => name && !name.endsWith('/')).map(name => name.replace(/^\.\//, '')).sort()
    const expectedFiles = [...distributionFiles.map(file => file.path), 'optimstream-distribution-receipt.json'].sort()
    if (JSON.stringify(listedFiles) !== JSON.stringify(expectedFiles)) throw new Error('ZIP entries differ from the distribution receipt')
  } catch (error) {
    await rm(archivePath, { force: true })
    throw new Error('Could not create the native runtime ZIP with the system tar tool', { cause: error })
  }
  console.log(JSON.stringify({ ...packageReceipt, distributionReceipt, moduleLoads: moduleMatches.length, uniqueModules: modulePaths.length, outputDirectory, archivePath }))
} else {
  console.log(JSON.stringify({ ...packageReceipt, moduleLoads: moduleMatches.length, uniqueModules: modulePaths.length, outputDirectory }))
}
