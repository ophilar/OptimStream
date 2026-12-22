import { readFileSync } from 'node:fs'
import { parseDocument } from 'yaml'
import { z } from 'zod'
import { SDR_VMAF_V1_MODEL } from '../services/OptimizationMetricContract.mjs'

const policySchema = z.strictObject({
  version: z.literal(1),
  intent: z.literal('review-only'),
  model: z.literal(SDR_VMAF_V1_MODEL),
  bands: z.strictObject({
    lowPriorityBelow: z.number().positive(),
    inspectScenesAt: z.number().positive(),
  }).refine(({ lowPriorityBelow, inspectScenesAt }) => lowPriorityBelow < inspectScenesAt,
    'Review band boundaries must be in ascending order'),
})

export function parseOptimizationQualityReviewPolicy(text) {
  const document = parseDocument(text, { version: '1.2', schema: 'core', strict: true, uniqueKeys: true })
  const issue = document.errors[0] ?? document.warnings[0]
  if (issue) throw issue
  const parsed = policySchema.parse(document.toJS({ maxAliasCount: 0 }))
  return Object.freeze({ ...parsed, bands: Object.freeze(parsed.bands) })
}

const policyFile = new URL('./quality-review-policy.yaml', import.meta.url)
let policy

export function optimizationQualityReviewPolicyFor(model) {
  if (model !== SDR_VMAF_V1_MODEL) return undefined
  policy ??= parseOptimizationQualityReviewPolicy(readFileSync(policyFile, 'utf8'))
  return policy
}
