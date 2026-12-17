import path from 'node:path'
import { z } from 'zod'

export const upstreamRevisions = Object.freeze({
  'ab-av1': '20e015021c8995047ae75017c5483b4b930af93d',
  encbench: '9b4f1dc89adecf8d48d9b0d59541ddc0ceb563af',
})

const digest = z.string().regex(/^[a-f0-9]{64}$/)
const artifact = z.strictObject({ path: z.string().min(1), sha256: digest })
const contender = z.strictObject({
  tool: z.enum(['optimstream', 'ab-av1', 'encbench']),
  revision: z.string().regex(/^[a-f0-9]{40}$/),
  executable: artifact,
  output: artifact,
  nativeReceipt: artifact,
  reportedSearchWallMs: z.number().positive().optional(),
  reportedEncodeWallMs: z.number().positive().optional(),
})
const manifest = z.strictObject({
  source: artifact,
  contenders: z.array(contender).min(2).max(3),
})

/** Explicit file receipts, not arbitrary command strings or production cache rows.
 * Executable identity records a build; it does not prove which commit built it. */
export function parseExternalComparison(input) {
  const result = manifest.parse(input)
  if (new Set(result.contenders.map(row => row.tool)).size !== result.contenders.length ||
      new Set(result.contenders.map(row => path.resolve(row.output.path))).size !== result.contenders.length)
    throw new Error('Comparison requires distinct tools and output files')
  for (const row of result.contenders) {
    if (row.tool !== 'optimstream' && row.revision !== upstreamRevisions[row.tool])
      throw new Error('External tool revision differs from the pinned comparison')
    if (row.output.sha256 === result.source.sha256)
      throw new Error('A source copy is not a measured competitor encode')
  }
  return result
}

/** A well-formed historical digest manifest is not a verified local artifact.
 * The research route cannot substitute same-instance evidence for its contract. */
export function compareExternalOutputs(input) {
  parseExternalComparison(input)
  throw new Error('External output comparison requires digest-authenticated artifacts; filesystem assessment receipts do not establish byte equality')
}
