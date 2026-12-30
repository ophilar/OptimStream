import { decideOptimizationStopping as decideSharedStopping, isOptimizationSearchComplete as isSharedSearchComplete,
  type OptimizationStoppingInput as SharedStoppingInput, type OptimizationStoppingDecision as SharedStoppingDecision } from '@fluxcommon/optimization'
export { dispatchBudgetBlock as optimStreamDispatchBudgetBlock } from '@fluxcommon/optimization'
export type OptimizationStoppingReason = SharedStoppingDecision['reason'] | 'low-innovation-bound'
export type StatisticalStoppingDecision = Omit<SharedStoppingDecision, 'reason' | 'optimalityCertified' | 'certification'> & {
  reason: 'low-innovation-bound'; optimalityCertified: false; certification: 'statistical-evidence-only'
  statisticalEvidence: { scope: LowInnovationIdentity; alpha: 0.05; gapIncludingNumericalError: number; utilityResolution: number }
}
export type OptimizationStoppingDecision = SharedStoppingDecision | StatisticalStoppingDecision

type LowInnovationIdentity = {
  title: string; group: string; epoch: string; policyScope: string
  phase: 'recommendation-search'
  qualificationIdentity: string
}
export type OptimizationStoppingScope = LowInnovationIdentity & {
  catalogueKeys: readonly string[]
  evidenceActionKeys: readonly string[]
  rawJointQualityKeys: readonly string[]
  sizeCapActionKeys: readonly string[]
  protectedFinalistActionKeys: readonly string[]
}
/** Evidence is bound to exact producer enumerations; the consumer supplies the active scope independently. */
export type QualifiedLowInnovationBound = {
  scope: LowInnovationIdentity
  alpha: 0.05
  lower: number
  upper: number
  numericalError: number
  epsilonH: number
  coveredCoordinateKeys: readonly string[]
  coveredEvidenceActionKeys: readonly string[]
  coveredRawJointQualityKeys: readonly string[]
}

/** The media adapter expresses economic gain and evaluation cost in bytes. */
export type OptimizationStoppingInput = Omit<SharedStoppingInput, 'economicStop'> & {
  economicStop?: { optimisticAdditionalBytes: number; minimumEstimatedProbeCostBytes: number }
  currentScope?: OptimizationStoppingScope
  qualifiedLowInnovationBound?: QualifiedLowInnovationBound
}

export function isOptimizationSearchComplete(decision: OptimizationStoppingDecision): boolean {
  return decision.reason === 'low-innovation-bound' || isSharedSearchComplete(decision)
}

/** Distinguish a provisional search miss from a measured acceptance failure. */
export class MeasuredSearchIncompleteError extends Error {
  constructor(public readonly stopping: OptimizationStoppingDecision, cause: Error) {
    super(`Search incomplete (${stopping.reason}): no qualifying candidate was observed. ${cause.message}`, { cause })
    this.name = 'MeasuredSearchIncompleteError'
  }
}

function exactCoverage(expected: readonly string[], covered: readonly string[]): boolean {
  if (!Array.isArray(expected) || !Array.isArray(covered) || !expected.length ||
      expected.some(key => typeof key !== 'string' || key.trim().length === 0) ||
      covered.some(key => typeof key !== 'string' || key.trim().length === 0)) return false
  const expectedSet = new Set(expected), coveredSet = new Set(covered)
  return expectedSet.size === expected.length && coveredSet.size === covered.length && expectedSet.size === coveredSet.size &&
    [...expectedSet].every(key => coveredSet.has(key))
}

function hasQualifiedLowInnovationBound(bound: QualifiedLowInnovationBound | undefined,
  currentScope: OptimizationStoppingScope | undefined): boolean {
  if (!bound || !currentScope || !bound.scope || !isScope(bound.scope) || !isScope(currentScope) || bound.alpha !== 0.05) return false
  if (bound.scope.title !== currentScope.title || bound.scope.group !== currentScope.group ||
      bound.scope.epoch !== currentScope.epoch || bound.scope.policyScope !== currentScope.policyScope ||
      bound.scope.qualificationIdentity !== currentScope.qualificationIdentity) return false
  if (!exactCoverage(currentScope.catalogueKeys, bound.coveredCoordinateKeys) ||
      !exactCoverage(currentScope.evidenceActionKeys, bound.coveredEvidenceActionKeys) ||
      !exactCoverage(currentScope.rawJointQualityKeys, bound.coveredRawJointQualityKeys)) return false
  if (!Array.isArray(currentScope.sizeCapActionKeys) || !Array.isArray(currentScope.protectedFinalistActionKeys) ||
      [...currentScope.sizeCapActionKeys, ...currentScope.protectedFinalistActionKeys].some(key => typeof key !== 'string' || key.trim().length === 0)) return false
  const actions = new Set(bound.coveredEvidenceActionKeys)
  if ([...currentScope.sizeCapActionKeys, ...currentScope.protectedFinalistActionKeys].some(key => !actions.has(key))) return false
  return [bound.lower, bound.upper, bound.numericalError, bound.epsilonH].every(value => typeof value === 'number' && Number.isFinite(value)) &&
    bound.lower >= 0 && bound.upper >= bound.lower && bound.numericalError >= 0 && bound.epsilonH >= 0 &&
    bound.upper - bound.lower + bound.numericalError <= bound.epsilonH
}

function isScope(scope: LowInnovationIdentity): boolean {
  return typeof scope.title === 'string' && scope.title.trim().length > 0 &&
    typeof scope.group === 'string' && scope.group.trim().length > 0 &&
    typeof scope.epoch === 'string' && scope.epoch.trim().length > 0 &&
    typeof scope.policyScope === 'string' && /^[a-f0-9]{64}$/.test(scope.policyScope) &&
    typeof scope.qualificationIdentity === 'string' && /^[a-f0-9]{64}$/.test(scope.qualificationIdentity) &&
    scope.phase === 'recommendation-search'
}

export function decideOptimizationStopping(input: OptimizationStoppingInput): OptimizationStoppingDecision {
  const { economicStop, qualifiedLowInnovationBound, currentScope, ...rest } = input
  const deterministic = decideSharedStopping({
    ...rest,
    economicStop: economicStop && {
      optimisticAdditionalUtility: economicStop.optimisticAdditionalBytes,
      minimumEstimatedProbeCost: economicStop.minimumEstimatedProbeCostBytes,
    },
  })
  if (deterministic.shouldStop || currentScope?.catalogueKeys?.length !== input.catalogueSize ||
      !hasQualifiedLowInnovationBound(qualifiedLowInnovationBound, currentScope)) return deterministic
  const bound=qualifiedLowInnovationBound!
  return { shouldStop: true, reason: 'low-innovation-bound', optimalityCertified: false, certification: 'statistical-evidence-only',
    statisticalEvidence:{scope:bound.scope,alpha:bound.alpha,gapIncludingNumericalError:bound.upper-bound.lower+bound.numericalError,
      utilityResolution:bound.epsilonH} }
}
