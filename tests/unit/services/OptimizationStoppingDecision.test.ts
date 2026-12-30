import { describe, expect, it } from 'vitest'
import { createOptimizationEngine } from '@main/services/OptimizationEngine'
import { decideOptimizationStopping, isOptimizationSearchComplete, optimStreamDispatchBudgetBlock,
  type OptimizationStoppingInput } from '@main/services/OptimizationStoppingDecision'
import { isOptimizationSearchComplete as isCliSearchComplete } from '@main/services/MeasuredOptimizationPolicy'
import { jointSearchCompletion } from '@main/services/OptimStreamRecommendationSet.mjs'

describe('decideOptimizationStopping', () => {
  it('reports current engine state through the shared stopping authority', () => {
    const engine = createOptimizationEngine(Infinity)
    expect(engine.stoppingEvidence(10, 4, false).reason).toBe('unresolved-measurements')
    expect(engine.stoppingEvidence(10, 10, false).reason).toBe('catalogue-exhausted')
    expect(engine.stoppingEvidence(10, 4, true).reason).toBe('operational-budget')
    expect(engine.checkDispatch(0)).toBe('deadline')
    expect(engine.stoppingEvidence(10, 4, false).reason).toBe('no-probe-fits-remaining-budget')
    expect(isOptimizationSearchComplete(engine.stoppingEvidence(10, 4, false))).toBe(false)
  })

  it('rechecks dispatch budget using fresh wall time and preserves unknown-cost exploration', () => {
    expect(optimStreamDispatchBudgetBlock(579, 53173)).toBe('predicted-no-fit')
    expect(optimStreamDispatchBudgetBlock(579, 579)).toBeUndefined()
    expect(optimStreamDispatchBudgetBlock(579)).toBeUndefined()
    expect(optimStreamDispatchBudgetBlock(0)).toBe('deadline')
  })
  it('does not claim convergence from an unresolved catalogue', () => {
    expect(decideOptimizationStopping({ catalogueSize: 10, resolvedCount: 4, searchTimedOut: false, noProbeFitsRemainingBudget: false }))
      .toEqual({ shouldStop: false, reason: 'unresolved-measurements', optimalityCertified: false, certification: 'not-available' })
  })

  it('distinguishes an exhausted catalogue from an optimum certificate', () => {
    expect(decideOptimizationStopping({ catalogueSize: 10, resolvedCount: 10, searchTimedOut: false, noProbeFitsRemainingBudget: false }))
      .toEqual({ shouldStop: true, reason: 'catalogue-exhausted', optimalityCertified: false, certification: 'catalogue-only' })
  })

  it('reports budget termination as operational, not optimal', () => {
    expect(decideOptimizationStopping({ catalogueSize: 10, resolvedCount: 4, searchTimedOut: true, noProbeFitsRemainingBudget: false }))
      .toEqual({ shouldStop: true, reason: 'operational-budget', optimalityCertified: false, certification: 'operational-only' })
  })

  it('reports estimated economic stopping separately from convergence', () => {
    const input = { catalogueSize: 10, resolvedCount: 4, searchTimedOut: false, noProbeFitsRemainingBudget: false }
    const result = decideOptimizationStopping({ ...input,
      economicStop: { optimisticAdditionalBytes: 100, minimumEstimatedProbeCostBytes: 100 } })
    expect(result).toEqual({ shouldStop: true, reason: 'estimated-economic-stop', optimalityCertified: false, certification: 'operational-only' })
    expect(isOptimizationSearchComplete(result)).toBe(false)
    expect(decideOptimizationStopping({ ...input,
      economicStop: { optimisticAdditionalBytes: 101, minimumEstimatedProbeCostBytes: 100 } }).shouldStop).toBe(false)
  })

  it('preserves the explicit research-only calibrated scalar behavior', () => {
    const input: OptimizationStoppingInput = { catalogueSize: 10, resolvedCount: 4, searchTimedOut: false,
      noProbeFitsRemainingBudget: false, calibratedOptimalityGapUpperBound: 0.02, optimalityGapTolerance: 0.05 }
    expect(decideOptimizationStopping(input)).toEqual({ shouldStop: true, reason: 'near-optimal-certified',
      optimalityCertified: true, certification: 'calibrated-bound' })
  })

  it('rejects empty and incomplete coverage enumerations and mismatched scope', () => {
    // Numerical decision contract only; no real-world calibration is implied.
    const identity = { title: 'title-a', group: 'group-a', epoch: '0', phase:'recommendation-search' as const,
      policyScope:'a'.repeat(64),qualificationIdentity:'b'.repeat(64) }
    const scope = { ...identity,catalogueKeys:['coordinate-a','coordinate-b'],evidenceActionKeys:['action-a'],
      rawJointQualityKeys:['coordinate-a','coordinate-b'],sizeCapActionKeys:['action-a'],protectedFinalistActionKeys:['action-a'] }
    const bound = { scope:identity, alpha: 0.05 as const, lower: 0.2, upper: 0.22, numericalError: 0.01, epsilonH: 0.03,
      coveredCoordinateKeys: ['coordinate-a','coordinate-b'], coveredEvidenceActionKeys: ['action-a'],
      coveredRawJointQualityKeys: ['coordinate-a','coordinate-b'] }
    const input = { catalogueSize: 2, resolvedCount: 1, searchTimedOut: false, noProbeFitsRemainingBudget: false,
      currentScope: scope, qualifiedLowInnovationBound: bound }
    const statisticalStop=decideOptimizationStopping(input)
    expect(statisticalStop.reason).toBe('low-innovation-bound')
    const completion={catalogueExhausted:false,interrupted:false,economicStop:false,statisticalStop}
    expect(jointSearchCompletion(completion).status).toBe('calibrated-convergence')
    expect(jointSearchCompletion({...completion,interrupted:true}).status).toBe('incomplete')
    expect(decideOptimizationStopping({ ...input, qualifiedLowInnovationBound: { ...bound, coveredCoordinateKeys: [] } }).shouldStop).toBe(false)
    expect(decideOptimizationStopping({ ...input, qualifiedLowInnovationBound: { ...bound, coveredCoordinateKeys: ['coordinate-a','unrelated'] } }).shouldStop).toBe(false)
    expect(decideOptimizationStopping({ ...input, catalogueSize: 3 }).shouldStop).toBe(false)
    expect(decideOptimizationStopping({ ...input, qualifiedLowInnovationBound: { ...bound, coveredEvidenceActionKeys: [] } }).shouldStop).toBe(false)
    expect(decideOptimizationStopping({ ...input, currentScope: { ...scope, protectedFinalistActionKeys: ['uncovered-finalist'] } }).shouldStop).toBe(false)
    expect(decideOptimizationStopping({ ...input, qualifiedLowInnovationBound: { ...bound, coveredRawJointQualityKeys: [] } }).shouldStop).toBe(false)
    expect(decideOptimizationStopping({ ...input, currentScope: { ...scope, epoch: '1' } }).shouldStop).toBe(false)
    expect(decideOptimizationStopping({ ...input, currentScope: { ...scope, qualificationIdentity: 'c'.repeat(64) } }).shouldStop).toBe(false)
    expect(decideOptimizationStopping({ ...input, qualifiedLowInnovationBound: { ...bound, epsilonH: 0.029 } }).shouldStop).toBe(false)
    expect(decideOptimizationStopping({ ...input, searchTimedOut: true }).reason).toBe('operational-budget')
    expect(decideOptimizationStopping({ ...input, resolvedCount: 2 }).reason).toBe('catalogue-exhausted')
  })


  it('rejects invalid catalogue counts', () => {
    expect(() => decideOptimizationStopping({ catalogueSize: 2, resolvedCount: 3, searchTimedOut: false, noProbeFitsRemainingBudget: false })).toThrow()
  })

  it('uses one completion interpretation for both clients', () => {
    const completedCatalogue = decideOptimizationStopping({ catalogueSize: 10, resolvedCount: 10, searchTimedOut: false, noProbeFitsRemainingBudget: false })
    const certifiedGap = decideOptimizationStopping({ catalogueSize: 10, resolvedCount: 4, searchTimedOut: false, noProbeFitsRemainingBudget: false,
      calibratedOptimalityGapUpperBound: 0.02, optimalityGapTolerance: 0.05 })
    const unresolved = decideOptimizationStopping({ catalogueSize: 10, resolvedCount: 4, searchTimedOut: false, noProbeFitsRemainingBudget: false })
    const budgetReached = decideOptimizationStopping({ catalogueSize: 10, resolvedCount: 4, searchTimedOut: true, noProbeFitsRemainingBudget: false })
    const noProbeFits = decideOptimizationStopping({ catalogueSize: 10, resolvedCount: 4, searchTimedOut: false, noProbeFitsRemainingBudget: true })

    expect([completedCatalogue.reason, certifiedGap.reason]).toEqual(['catalogue-exhausted', 'near-optimal-certified'])
    expect([completedCatalogue, certifiedGap].map(isOptimizationSearchComplete)).toEqual([true, true])
    expect(isCliSearchComplete(completedCatalogue)).toBe(true)
    expect(isCliSearchComplete(certifiedGap)).toBe(true)
    expect([unresolved, budgetReached, noProbeFits].map(isOptimizationSearchComplete)).toEqual([false, false, false])
    expect([unresolved, budgetReached, noProbeFits].map(isCliSearchComplete)).toEqual([false, false, false])
  })
})
