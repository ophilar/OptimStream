import { dispatchBudgetBlock as optimStreamDispatchBudgetBlock, paretoEnvelope as sharedParetoEnvelope, paretoCoverGap, normalizedParetoGap, normalCdf, logNormalCdf, conditionalGaussian, boundedExpectedImprovement, softWithinGroupSlope, createCovarianceFactor, fitCensoredGaussianSteps, logCostAwareImprovement, prefersAcquisition, type CovarianceFactor, uncoveredParetoBoxes, prepareParetoGain, bayesianProbeValue, twoStepNetUpperBound, positiveGainUpperBound, preparePositiveParetoPayoffBound, twoStepParetoValuesSteps, twoStepParetoRefinementSteps, type ParetoRefinementOptions, type ParetoRefinementResult, type GaussianUtilityAxis, covarianceToCorrelation, estimateConditionalJointOutcomeCovariance, type ConditionalJointOutcomeCovariance } from '@fluxcommon/optimization'
import { selectRecommendationAction, prepareAnchoredReplacementGain, selectAnchoredRecommendationSet, recommendationUtilityAxes, prepareJointQualityDiscovery, prepareJointPosteriorHypervolumePayoff, compareQualityAnchorValues, estimateTitleMarginalUtilityRate, widenWithPairedDiscrepancy, expectedGainWithMatchedOutputErrors, type MatchedOutputErrorModel, meetsPrimaryQualityGate, recommendationQuality, recommendationVideoRate, recommendationEncodeEffort, collapseEquivalentRecommendationPoints, type PairedDiscrepancy, type RecommendationRefinementReceipt, type RecommendationQualityBasis, type PrimaryQualityGate, type MarginalUtilityReceipt, type MarginalUtilityTrajectory, type QualityAnchorValue } from './OptimStreamRecommendationSet.mjs'
import { vmafIncludesCambi, isComparableOptimStreamObservation } from './OptimizationMetricContract.mjs'
import { minimumMeaningfulSavingsBytes, minimumMeaningfulEncodeSeconds, type OptimizationOutcomeResolution } from './OptimizationOutcomeResolution.mjs'
import { isSourceContentDescriptor, type SourceContentDescriptor, type SelectedPanelPrefixSupport } from './transcoding/MeasuredSamplePlan.ts'
import type { CandidateEncodingParameters, MeasuredCandidate } from './MeasuredOptimizationPolicy'
import { OPTIMSTREAM_ENCODER_CONTROLS } from './transcoding/OptimizationEncoderPolicy.ts'
import { candidateFamilyKey, candidateEncodingKey, validMeasuredRateControl, createOptimStreamLaneKeys } from './transcoding/OptimStreamSourceIdentity.mjs'

export function solveOptimStreamProbe(...args: Parameters<typeof optimStreamObjectiveSteps>) {
  const steps = optimStreamObjectiveSteps(...args)
  for (let step = steps.next(); ; step = steps.next()) if (step.done) return step.value
}

type Coordinate = { point: CandidateEncodingParameters; numeric: number; logTargetRate?: number; categorical: readonly unknown[]; controls: ReadonlySet<string> }
type Observation = { point: MeasuredCandidate; probeMs?: number; rankingP5?: number }
export type OptimStreamUnweightedSizeLowerBound = CandidateEncodingParameters & {
  prefixOutputBytes: number
  plannedSampleDurationSeconds: number
}

export type OptimStreamWeightedSizeLowerBound = CandidateEncodingParameters & {
  weightedPanelRateLowerBound: number
}

export type OptimStreamSizeLowerBound = OptimStreamUnweightedSizeLowerBound | OptimStreamWeightedSizeLowerBound

export type OptimStreamCatalogueQualityRange = ReadonlyMap<string, readonly [number, number]>

/** Invocation-local membership from the existing immutable catalogue census.
 * Ordinals retain enumeration order (including duplicate command identities);
 * distinct pending counts preserve the legacy encoding-key set cardinality. */
const CatalogueMembership = { Pending: 1, Unresolved: 2 } as const
export type OptimStreamCatalogueCensus = {
  catalogue: readonly CandidateEncodingParameters[]
  membership: Uint8Array
  uniqueCatalogue: boolean
  pendingIdentityCount: number
  pendingHardwareIdentityCount: number
  unresolvedCount: number
  resolvedTrajectory: boolean
}

/** Direct replays supply pending keys before the catalogue scan. Track both
 * memberships in one index, including resolved rows in the uniqueness proof. */
// Weak ownership: the catalogue itself already belongs to the discovery request.
// A successful complete scan certifies its immutable canonical identities once.
const uniqueImmutableCatalogues = new WeakSet<readonly CandidateEncodingParameters[]>()
const identityFields = ['encoder', 'gpuId', 'preset', 'quality', 'measuredRateControlMode',
  'measuredTargetRateKbps', 'measuredBitDepth', 'measuredEncoderControl'] as const
/** The existing ordinal index resolves roots and finite CQ values exactly. */
export function hasVerifiedImmutableCatalogueIdentity(catalogue: readonly CandidateEncodingParameters[]): boolean {
  return Object.isFrozen(catalogue) && Object.getPrototypeOf(catalogue) === Array.prototype &&
    identityFields.every(field => !(field in Object.prototype)) && uniqueImmutableCatalogues.has(catalogue)
}
function immutableCoordinateIdentity(point: CandidateEncodingParameters): boolean {
  if (!Object.isFrozen(point) || (Object.getPrototypeOf(point) !== Object.prototype && Object.getPrototypeOf(point) !== null)) return false
  return identityFields.every(field => {
    const descriptor = Object.getOwnPropertyDescriptor(point, field)
    if (!descriptor) return !(field in point)
    return 'value' in descriptor && (descriptor.value === null ||
      ['undefined', 'number', 'string', 'boolean'].includes(typeof descriptor.value))
  }) && typeof point.encoder === 'string' && typeof point.preset === 'string' &&
    (point.gpuId === undefined || typeof point.gpuId === 'string') && Number.isFinite(point.quality)
}

export function createOptimStreamCatalogueCensus(catalogue: readonly CandidateEncodingParameters[], completeOrdinalScan = false) {
  const membership = new Uint8Array(catalogue.length)
  const plainFrozenArray = Object.isFrozen(catalogue) && Object.getPrototypeOf(catalogue) === Array.prototype
  const cleanPrototype = identityFields.every(field => !(field in Object.prototype))
  const proofReused = completeOrdinalScan && hasVerifiedImmutableCatalogueIdentity(catalogue)
  const identities = proofReused ? undefined : new Map<string, number>()
  const pendingFlag = 1, visitedFlag = 2
  let pendingIdentityCount = 0, pendingHardwareIdentityCount = 0, unresolvedCount = 0, distinctRows = 0
  let visitedOrdinals = 0
  let immutable = completeOrdinalScan && !proofReused && plainFrozenArray && cleanPrototype
  let issuedKey: string | undefined
  let issuedPoint: CandidateEncodingParameters | undefined
  function record(point: CandidateEncodingParameters, key: string, flags: number) {
    const previous = identities!.get(key) ?? 0
    if ((flags & pendingFlag) && !(previous & pendingFlag)) {
      pendingIdentityCount++
      if (point.gpuId !== undefined) pendingHardwareIdentityCount++
    }
    if ((flags & visitedFlag) && !(previous & visitedFlag)) distinctRows++
    identities!.set(key, previous | flags)
    return previous | flags
  }
  function mark(ordinal: number, key: string | undefined, pending: boolean, unresolved: boolean) {
    const point = catalogue[ordinal]
    if (completeOrdinalScan) {
      if (ordinal !== visitedOrdinals++ || key !== issuedKey || (key === undefined && !proofReused))
        throw new Error('Complete catalogue census requires its canonical key for each ordered ordinal visit')
      issuedKey = undefined
    }
    if (immutable) {
      const row = Object.getOwnPropertyDescriptor(catalogue, String(ordinal))
      if (!row || !('value' in row) || row.value !== point || row.value !== issuedPoint || !immutableCoordinateIdentity(point)) immutable = false
    }
    issuedPoint = undefined
    if (proofReused) {
      if (pending) {
        pendingIdentityCount++
        if (point.gpuId !== undefined) pendingHardwareIdentityCount++
      }
      distinctRows++
    } else {
      const flags = record(point, key!, visitedFlag | (pending ? pendingFlag : 0))
      pending = Boolean(flags & pendingFlag)
    }
    membership[ordinal] = (pending ? CatalogueMembership.Pending : 0) | (unresolved ? CatalogueMembership.Unresolved : 0)
    if (unresolved) unresolvedCount++
  }
  return {
    proofReused,
    encodingKeyAt(ordinal: number, point: CandidateEncodingParameters) {
      if (!completeOrdinalScan || ordinal !== visitedOrdinals || issuedKey !== undefined)
        throw new Error('Complete catalogue census requires one canonical key per ordered visit')
      if (proofReused && point !== catalogue[ordinal]) throw new Error('Catalogue coordinate does not match its proven ordinal')
      issuedPoint = point
      return issuedKey = candidateEncodingKey(point)
    },
    includePending(point: CandidateEncodingParameters, key: string) {
      if (completeOrdinalScan) throw new Error('Complete catalogue census cannot pre-register pending coordinates')
      record(point, key, pendingFlag)
    },
    mark,
    markVerifiedOrdinal(ordinal: number, pending: boolean, unresolved: boolean) {
      if (!proofReused) throw new Error('Ordinal membership requires verified immutable catalogue identity')
      mark(ordinal, undefined, pending, unresolved)
    },
    finish(resolvedTrajectory: boolean): OptimStreamCatalogueCensus {
      const uniqueCatalogue = distinctRows === catalogue.length
      if (immutable && uniqueCatalogue && visitedOrdinals === catalogue.length) uniqueImmutableCatalogues.add(catalogue)
      identities?.clear()
      return { catalogue, membership, uniqueCatalogue, pendingIdentityCount, pendingHardwareIdentityCount, unresolvedCount, resolvedTrajectory }
    },
  }
}

/** Add one immutable catalogue coordinate to its encoder's normalization range. */
export function includeOptimStreamCatalogueQualityRange(
  ranges: Map<string, [number, number]>, point: CandidateEncodingParameters,
): void {
  const range = ranges.get(point.encoder)
  if (range === undefined) ranges.set(point.encoder, [point.quality, point.quality])
  else {
    range[0] = Math.min(range[0], point.quality)
    range[1] = Math.max(range[1], point.quality)
  }
}

/** Return the one canonical rate proof carried by a size lower bound. */
export function optimStreamSizeLowerBoundRate(bound: OptimStreamSizeLowerBound): number | undefined {
  if ('weightedPanelRateLowerBound' in bound)
    return Number.isFinite(bound.weightedPanelRateLowerBound) && bound.weightedPanelRateLowerBound > 0
      ? bound.weightedPanelRateLowerBound : undefined
  if(!Number.isSafeInteger(bound.prefixOutputBytes)||bound.prefixOutputBytes<0||
    !Number.isFinite(bound.plannedSampleDurationSeconds)||bound.plannedSampleDurationSeconds<=0)return undefined
  const rate=bound.prefixOutputBytes / bound.plannedSampleDurationSeconds
  return Number.isFinite(rate)?rate:undefined
}

export function optimStreamSizeLowerBoundExceedsCap(bound: OptimStreamSizeLowerBound, cap: number | undefined): boolean {
  const rate = optimStreamSizeLowerBoundRate(bound)
  return cap !== undefined && Number.isFinite(cap) && cap > 0 && rate !== undefined && rate > cap
}
/** Historical evidence influences proposals only, never the incumbent. */
export type OptimStreamTransferObservation = {
  point: CandidateEncodingParameters
  sourceSha256: string
  sourceContent?: SourceContentDescriptor
  structuralMean?: number
  structuralP5?: number
  rateRatio: number
  sourceRateRatio: number
  censored?: true
  p5?: number
  mean?: number
  cambi?: number
  probeSecondsPerSampleSecond?: number
  /** Encode-only seconds per media second in the compatible timing scope. */
  encodeSecondsPerSampleSecond?: number
}
export type OptimStreamAdaptiveForecast = {
  point: CandidateEncodingParameters
  logRateLower: number
  logRateUpper: number
  qualityUpper: number
  jointCenter?: { logRate: number; mean?: number; p5?: number; logEncodeEffort?: number }
  /** Nominal model marginals on their native latent axes; probe cost is not an outcome axis. */
  jointMarginals?: { logRate: Gaussian; mean?: Gaussian; p5?: Gaussian; primaryMean?: Gaussian; primaryP5?: Gaussian; logEncodeEffort?: Gaussian; logProbeEffort?: Gaussian }
}
export type OptimStreamAdaptiveCalibration = { residual: number; toleranceParetoPercent: number }
export type { OptimizationOutcomeResolution } from './OptimizationOutcomeResolution.mjs'
export type OptimStreamForecastResiduals = { logRate: number; p5: number; mean: number; logCambi: number; logEncodeEffort?: number }
export type OptimStreamTerminalObjectives = readonly ['savings', 'p5', 'mean'] |
  readonly ['savings', 'p5', 'mean', 'encode-effort'] |
  readonly ['savings', 'p5', 'mean', 'banding'] |
  readonly ['savings', 'p5', 'mean', 'banding', 'encode-effort']
/** Widen tuple membership while preserving the supported objective contracts. */
export function hasOptimStreamObjective(axes: OptimStreamTerminalObjectives | undefined, axis: OptimStreamTerminalObjectives[number]): boolean {
  const list: readonly OptimStreamTerminalObjectives[number][] | undefined = axes
  return list?.includes(axis) ?? false
}
export type OptimStreamEconomicSearch = {
  sourceDurationSeconds: number
  /** Strategy-owned terminal utility contract, distinct from probe cost. */
  terminalObjectives?: OptimStreamTerminalObjectives
  /** Explicit valuation overrides measured opportunity cost. */
  bytesPerComputeSecond?: number
  /** Empirical, prequential forecast errors learned during this ordinary run. */
  observedResiduals?: OptimStreamForecastResiduals
  observedForecasts?: number
  /** Previous actual optimizer wall time, used only to price a future decision. */
  previousSelectionMs?: number
  /** Actual preceding lookahead workload and elapsed time, for allocation only. */
  previousLookahead?: { candidates: number; fantasies: number; wallMs: number }
  /** Optional explicit replay override for numerical resolution and normalized utility tolerance. */
  lookaheadRefinement?: (Omit<ParetoRefinementOptions, 'observationMode'> & { requireCoverage?: boolean }) | { requireCoverage: true }
}
export type OptimStreamEconomicAssessment = {
  status: 'insufficient-evidence' | 'unknown-valuation' | 'quality-improvement-possible' |
    'unknown-probe-cost' | 'benefit-exceeds-cost' | 'economical-to-stop' | 'no-forecastable-coordinate' |
    'incomplete-evidence' | 'continuation-value-unresolved'
  terminalObjectives?: OptimStreamTerminalObjectives
  missingEncodeEffortObservations?: number
  bytesPerComputeSecond?: number
  valuationBasis?: 'configured' | 'observed-opportunity-cost'
  observedForecasts?: number
  observedResiduals?: OptimStreamForecastResiduals
  optimisticAdditionalBytes?: number
  minimumEstimatedProbeCostBytes?: number
  maximumQualityUpper?: number
  qualityBlockingCount?: number
  maximumQualityCoordinate?: CandidateEncodingParameters
  maximumQualityForecast?: { nominalUpper: number; mean?: number; sd?: number; residual: number }
  qualityBlockingCoordinate?: CandidateEncodingParameters
  qualityBlockingBounds?: { p5: number; mean: number; cambi?: number }
  expectedAdditionalUtilityBytes?: number
  gainIsUpperBound?: boolean
  probeCostBytes?: number
  netValueBytes?: number
  valueOfInformationCoordinate?: CandidateEncodingParameters
  lookahead?: { horizon: 2; candidates: number; fantasies: number; continuationNetBytes: number; oneStepNetBytes: number;
    wallMs: number; restricted: true;
    allocation?: { initialCandidates: number; addedCandidates: number; nominationCount: number;
      computeBudgetMs?: number; candidateCapacity?: number; removedCandidates: number;
      computationLimited: boolean; continuationDecisionCostBytes: number };
    budgeted?: { status: 'completed' | 'insufficient-time'; remainingMs: number; estimatedPairMs: number };
    refinement?: Pick<ParetoRefinementResult, 'status' | 'history' | 'rankingStable' | 'optimalityCertified'> &
      { absoluteTolerance: number; basis: 'explicit-replay' | 'probe-cost-relative' } }
  shortlistCoverage?: { status: 'enumerated' | 'bounded-omissions' | 'unresolved-omissions'; omitted: number;
    expanded: number; maxOmittedLaneUpperBytes?: number; strictReplay: boolean }
  forecastCoverage?: { resolvedTrajectory: boolean; priced: number; total: number }
  stopEvidence?: { completeForecast: boolean; refinementBlocksStop: boolean; coverageBlocksStop: boolean;
    fullDomainUpperNetBytes?: number; previousSelectionMs?: number }
  boundedContinuation?: { remainingUtilityBytes: number; maximumFirstGainBytes: number; minimumFirstCostBytes: number;
    minimumContinuationCostBytes: number; upperNetBytes: number; costAdmissibleActions: number }
  objectiveTiming?: { fittingMs: number; predictionMs: number; utilityMs: number; cachedPredictions: number; freshPredictions: number; cachedChannels: number; freshChannels: number; cachedFits?: number; freshFits?: number; linearCqEndpointCompilations?: number; linearCqEndpointHits?: number; linearCqContexts?: number }
}
export type OptimStreamEconomicStop = { optimisticAdditionalBytes: number; minimumEstimatedProbeCostBytes: number }

export type MeasuredBoundaryCoverageBracket = {
  family:string; lo:number; hi:number; slots:readonly number[]; empiricalCross:number;
  fit:{key:string;quality:number;rate:number;mean:number;p5:number};
  over:{key:string;quality:number;rate:number;mean:number;p5:number};
}
type BoundaryCoverageQuote = {
  bracket:MeasuredBoundaryCoverageBracket; candidateKey:string; predictedRate:number; rawMean:number; rawP5:number;
  costSeconds:number; logGap:number; vector:readonly number[];
}
export type OptimStreamRecommendationPhase = {
  phase: 'quality-discovery' | 'recommendation-search' | 'estimated-economic-stop' | 'fallback'
  coverage: 'model-covered' | 'model-uncovered' | 'incomplete' | 'unavailable'
  qualityCompletion?: 'supported' | 'incomplete'
  /** Cold first-admissible discovery has a different utility from the raw structural frontier. */
  firstAdmissibleDiscovery?: { evaluated: number; boundedNumericalOmissions: number; unpriced: number }
  boundaryCoverage?: BoundaryCoverageQuote
  /** Model forecasts actually produced; not completed measurements. */
  forecasts: number
  blocking: number
  /** Unresolved forecast-domain size presented to this objective pass. */
  total: number
  missingMeasuredQuality?: number
  objectiveTiming?: { wallMs: number; fittingMs: number; predictionMs: number; utilityMs: number;
    economicUtilityMs: number; discoveryUtilityMs: number; replacementUtilityMs: number; unattributedMs: number;
    candidatesVisited: number; freshPredictions: number; cachedPredictions: number; freshChannels: number;
    cachedChannels: number; freshFits: number; cachedFits: number;
    linearCqEndpointCompilations?: number; linearCqEndpointHits?: number; linearCqContexts?: number;
    replacementPayoffEvaluations?:number; replacementSkippedAfterQualityWinner?:number;
    /** Family key work is needed only in lanes with strict timing evidence. */
    timingFamilyLookups?: number;
    /** Payoff requests reuse one prepared scope per objective/channel/effort identity. */
    jointPayoffScopeRequests?: number; jointPayoffScopePreparations?: number;
    /** Screening tie-break exposure reads, reusing the already resolved lane. */
    screeningCensorLookups?: number;
    /** Screening predictions evaluated or excluded by a strict rate upper bound. */
    screeningPredictionCalls?: number; screeningRateBoundOmissions?: number; screeningFitGeneratorCalls?: number;
    /** Forecast-domain coordinates deferred from this pass after a blocker; not resolved or removed. */
    deferredForecasts?: number }
  probePricing?: { priced: number; total: number; minimumCostSeconds?: number;
    devices?: { gpuId: string | null; pending: number; priced: number; minimumCostSeconds?: number }[] }
  optimalityCertified: false
  marginalValuation?: { samples: number; rate: number; historicalTitles: number; incompleteTitles: number; currentTitle: boolean; evidence: 'observed-title-prefixes'; effortReference?: number; phase: 'quality-discovery' | 'recommendation-search' }
  /** Estimated headroom in the frozen whole-container utility, independent of probe prices. */
  remainingUtility?: number
  economicBound?: { remainingUtility: number; minimumCost: number; stop: boolean; pricedForecasts: number; minimumProbeSeconds: number }
  /** Decision uncertainty over the frozen measured recommendation projection.
   * This is diagnostic and never authorizes stopping or publication. */
  recommendationStability?: {
    measuredUtility?: number
    measuredSubsetGap?: number
    /** Upper bound on regret within the reported anchored scope. This is a
     * diagnostic, not a global optimality or stopping certificate. */
    posteriorRegretUpper?: number
    /** The regret bound is computed from measured/admitted recommendation rows;
     * catalogue enumeration alone never promotes it to a frozen-domain bound. */
    posteriorRegretScope: 'measured-subset' | 'unavailable'
    /** Forecast-domain rows absent from the supplied candidate set; not a
     * count of unobserved candidates or pending measurements. */
    unresolvedCandidates: number
    qualityBlockers: number
    /** Candidate-key enumeration matches this forecast domain; this says
     * nothing about whether those candidates have been measured. */
    fullDomain: boolean
    jointOutcomeModel?: {
      axes: readonly ('mean' | 'p5' | 'log-rate' | 'primary-mean' | 'primary-p5' | 'log-encode-effort')[]
      covarianceAxes: readonly string[]
      /** Complete measured outcomes used to fit this title's joint model. */
      observations: number
      pairedEffortObservations: number
      missingEffortObservations: number
      covarianceAvailable: boolean
      covariance?: number[][]
      fourAxisUnavailableReason?: 'no-scored-outcomes' | 'missing-or-unqualified-encode-effort' | 'joint-covariance-unavailable'
      conditionalUnavailableReason?: Extract<ConditionalJointOutcomeCovariance, {status:'unidentifiable'}>['reason']
      conditionalEvidence?: Extract<ConditionalJointOutcomeCovariance, {status:'available'}>['conditional']
    }
    status: 'unresolved' | 'model-covered'
  }
}
export type OptimStreamFeasibilityPolicy = {
  /** Coordinator permits one timing-only observation before priced work resumes. */
  allowBoundedUnknownObservation?: boolean
  /** Explicit deactivation switch for shadow mode. Production supplies false. */
  activateStopping?: boolean
  /** Explicit current scoring model, including on a cold start. */
  metricModel?: string
  /** Experimental replacement acquisition; does not inherit baseline convergence. */
  recommendationAcquisition?: boolean
  recommendationQualityBasis?: RecommendationQualityBasis
  /** Concurrent policy needs its own priced action-set stopping bound. */
  concurrentAcquisition?: boolean
  pipelinedPairs?: boolean
  /** A coordinator owns the decision across probe, fidelity and audit actions. */
  jointActionAcquisition?: boolean
  recommendationRefinement?: { current?: RecommendationRefinementReceipt }
  /** Paired fidelity decision projection; base-panel GP training remains separate. */
  recommendationEvidence?: (rows: readonly MeasuredCandidate[]) => readonly MeasuredCandidate[]
  /** Single authoritative recommendation admission predicate. */
  recommendationAdmission?: (row: MeasuredCandidate) => boolean
  /** Configured primary quality gate for the integrated-CAMBI joint posterior. */
  primaryQualityGate?: PrimaryQualityGate
  /** Canonical ordinary tier classifier; undefined means the row is not admissible. */
  recommendationTier?: (row: MeasuredCandidate) => 'high' | 'space-saver' | undefined
  /** Exact lower-tier physical admission, shared with completed-output validation. */
  spaceSaverAdmission?: { qualityGate: PrimaryQualityGate; maximumOutputBytes: number }
  fidelityDiscrepancies?: ReadonlyMap<string, PairedDiscrepancy>
  auditDiscrepancies?: ReadonlyMap<string, PairedDiscrepancy>
  completedOutputDiscrepancies?: ReadonlyMap<string, PairedDiscrepancy>
  matchedOutputErrors?: ReadonlyMap<string, MatchedOutputErrorModel>
  marginalUtilityReceipts?: readonly MarginalUtilityReceipt[]
  marginalUtilityHistory?: readonly MarginalUtilityTrajectory[]
  /** Actual completed live dispatch order; cached rows are conditioning evidence, not prequential scores. */
  liveObservationOrder?: ReadonlyMap<string, number>
  onRecommendationPhase?: (receipt: OptimStreamRecommendationPhase) => void
  recommendationSource?: { sourceRate: number; retainedRate?: number; effortReference?: number; sourceBytes?: number }
  sourceContent?: SourceContentDescriptor
  history: readonly OptimStreamTransferObservation[]
  /** Strict physical-window timing, separate from historic whole-dispatch costs. */
  tuningWindowCosts?: {
    observations(): Iterable<{point: CandidateEncodingParameters; elapsedMs: number; durationSeconds: number}>
    rightCensoredObservations?(): Iterable<{point: CandidateEncodingParameters; elapsedMs: number; durationSeconds: number; receiptIdentity: string}>
    remainingSeconds(key: string): number | undefined
    nextWindowSeconds?(key: string): number | undefined
    /** Native selector snapshot of prices from only recorded window states.
     * Explicit replay callers may continue supplying their own price functions. */
    snapshotPricing?(): { untouched: { remainingSeconds: number | undefined; nextWindowSeconds: number | undefined };
      byKey: ReadonlyMap<string, { remainingSeconds: number | undefined; nextWindowSeconds: number | undefined }> } | undefined
    isPending(key: string): boolean
    /** Independently qualified upper timing support for the exact physical family and CQ distance. */
    qualifiedTimingSupport?(point: CandidateEncodingParameters, predictionClass: OptimStreamTimingTrace['predictionClass'], cqBracketDistance: number): QualifiedTimingSupport | undefined
    screening?: { gates: readonly PrimaryQualityGate[]; windowSeconds(): number | undefined; observations(): Iterable<{point: CandidateEncodingParameters; upperMean: number; upperP5: number; elapsedMs: number; durationSeconds: number; videoRateLowerBound?: number; panelSupport?:SelectedPanelPrefixSupport}> }
  }
  /** Actual matched same-family unresolved size brackets; only for ordinary first-admission coverage. */
  boundaryCoverageBrackets?: (rows:readonly MeasuredCandidate[])=>readonly MeasuredBoundaryCoverageBracket[]
  /** Coverage of an eligible pending coordinate, after exact domain membership is checked.
   * A screened or comparable hardware depth lane no longer requires coverage. */
  pendingLaneCoverage?: (point: CandidateEncodingParameters, encodingKey: string) => boolean
  unsupportedKeys?: ReadonlySet<string>
  /** Exact resolved coordinates, including partial quality rejection proofs; not comparable observations. */
  resolvedCoordinateKeys?: ReadonlySet<string>
  /** Explicit primary-quality screening discovery; never compare its acquisition with terminal utility. */
  /** Initial hardware coverage: rank the restricted seed domain, never stop globally. */
  coverageOnly?: boolean
  /** A restricted nomination can defer out-of-scope forecasts after finding a real quality blocker. */
  deferRestrictedForecasts?: boolean
  /** Additional solver nominations for lookahead; full forecast coverage is unchanged. */
  acquisitionNominations?: ReadonlySet<string>
  /** Numerical integration for the joint posterior payoff. The default mode
   * is shadow-only; acquisition steering is an explicit research opt-in and
   * does not alter stopping authority. */
  jointPayoffIntegration?:
    | { method: 'gauss-hermite'; mode?: 'shadow'; sampleCount?: never; seed?: never }
    | { method: 'monte-carlo'; mode?: 'shadow' | 'acquisition'; sampleCount: number; replicateCount?: number; seed?: number | string }
  /** The caller must validate the independent-title receipt against the full
   * catalogue, fixed training history and exact measurement contract. */
  calibration?: OptimStreamAdaptiveCalibration
  onForecast?: (forecast: OptimStreamAdaptiveForecast) => void
  /** Opt-in offline receipt; avoid collecting every latent marginal during ordinary acquisition. */
  collectForecastMarginals?: boolean
  traceDispatchedForecasts?: boolean
  onConvergenceBound?: (gapPercent: number) => void
  economics?: OptimStreamEconomicSearch
  onEconomicStop?: (estimate: OptimStreamEconomicStop) => void
  onEconomicAssessment?: (assessment: OptimStreamEconomicAssessment) => void
  /** Explicit practical resolution. Absent means materiality is unresolved. */
  outcomeResolution?: OptimizationOutcomeResolution
  /** True only for the separately validated registered empirical resolution. */
  qualifiedOutcomeResolution?: boolean
}

export type OptimStreamProbePrediction = {
  p5: number
  qualityBasis?: 'symmetric-filtered' | 'primary-reference'
  outputBytesPerSecond: number
  probeWallMs: number
  support: 'observed-categories' | 'unobserved-categories'
  calibration: 'unvalidated'
  sizeFeasibility?: number
  sizeUpperBytesPerSecond?: number
  sizeLowerBytesPerSecond?: number
  qualityUpper?: number
  meanUpper?: number
  cambiLower?: number
  encodeEffortLower?: number
  qualityDiscoveryAcquisition?: { qualityBasis: RecommendationQualityBasis; frontierKey: string; costSeconds: number; gainPerSecond: number; expectedGain?: number; qualityGainPerSecond?: QualityAnchorValue; baselineQualityAnchor?: QualityAnchorValue; jointPayoffShadow?: OptimStreamProbePrediction['jointPayoffShadow'] }
  recommendationAcquisition?: { axes: readonly string[]; utilityAxes: readonly string[]; effortReference?: number; incumbentKeys: readonly string[]; expectedGainLower: number; gainPerSecond: number;
    channels?: readonly GaussianUtilityAxis[]; jointPayoffShadow?: OptimStreamProbePrediction['jointPayoffShadow']
    jointPayoffFallbackReason?: 'no-scored-outcomes' | 'missing-or-unqualified-encode-effort' | 'joint-covariance-unavailable' | 'joint-payoff-unavailable' | Extract<ConditionalJointOutcomeCovariance, {status:'unidentifiable'}>['reason'] }
  transferGuard?: Partial<Record<keyof HierarchicalChannels, { weight: number; scored: number }>>
  selectionMode?: 'conservative' | 'feasibility-discovery'
  materialImprovementProbability?: number
  jointCenter?: OptimStreamAdaptiveForecast['jointCenter']
  fittedMarginals?: OptimStreamAdaptiveForecast['jointMarginals']
  firstAdmissionForecast?: { axes: readonly string[]; fittedChannels: readonly Gaussian[]; pricedChannels: readonly Gaussian[];
    globalCoverageResidual?: OptimStreamForecastResiduals }
  materialGainBasis?: 'quality-topology-frechet-lower-bound' | 'joint-hypervolume-frechet-lower-bound'
  materialProbabilityRange?: readonly [number, number]
  /** Joint posterior payoff evidence. Acquisition steering is explicit and
   * independently visible in replayInputs.mode; stopping remains separate. */
  jointPayoffShadow?: {
    expectedRawGain: number
    axes?: readonly string[]
    utilityAxes?: readonly string[]
    payoffKind?: 'expected-positive-part-hypervolume-improvement'
    expectedSignedRawGain?: number
    expectedSignedRawGainUnavailableReason?: 'materiality-uses-second-joint-aggregate'
    expectedMeaningfulGain?: number
    qualityGain?: QualityAnchorValue
    qualityGainPerSecond?: QualityAnchorValue
    baselineQualityAnchor?: QualityAnchorValue
    meaningfulProbability?: number
    feasibleProbability: number
    scenarios: number
    quadratureOrder?: 2 | 3 | 5
    integrationMethod?: 'gauss-hermite' | 'monte-carlo'
    sampleCount?: number
    replicateCount?: number
    monteCarloStandardError?: { rawGain: number; meaningfulGain?: number; signedRawGain?: number }
    evidence: 'joint-posterior-hypervolume-payoff-replay'
    statisticalCoverage: false
    optimalityCertified: false
    replayInputs?: {
      baselinePoints: readonly { key: string; mean: number; p5: number; savings: number; effort?: number; spaceSaverOnly?: boolean }[]
      candidateKey: string
      channels: readonly { mean: number; sd: number }[]
      axes?: readonly string[]
      utilityAxes?: readonly string[]
      primaryQualityGate?: PrimaryQualityGate
      spaceSaverAdmission?: { qualityGate: PrimaryQualityGate; maximumOutputBytes: number }
      sourceBytes?: number
      payoffBasis?: 'raw'
      covariance?: readonly (readonly number[])[]
      effortReference?: number
      rateScale: number
      rateProjection: 'container-savings-v2'
      objective: 'quality-discovery' | 'anchored-replacement'
      mode?: 'shadow' | 'acquisition'
      costSeconds: number
      integrationMethod?: 'gauss-hermite' | 'monte-carlo'
      sampleCount?: number
      replicateCount?: number
      randomSeed?: number | string
    }
  }
  explorationOnly?: boolean
}
type CensoredProbe = { point: CandidateEncodingParameters; waitedMs: number }
export type OptimStreamTimeBudget = {
  remainingMs: number
  candidateMs?: (point: CandidateEncodingParameters) => number
  censored?: readonly CensoredProbe[]
  /** Match the execution engine's operational admission rule when proposing live work. */
  enforceDispatchFit?: boolean
  onPredictedNoFit?: () => void
}

/** Apply the existing request and lane time limits without treating missing limits as zero. */
export function availableOptimStreamProbeMs(point: CandidateEncodingParameters, budget?: OptimStreamTimeBudget): number {
  return Math.min(budget?.remainingMs ?? Infinity, budget?.candidateMs?.(point) ?? Infinity)
}

/** Source-specific active rate coordinate in natural-log units. The reference
 * is source video/container rate in bytes/s, not the requested bitrate. */
export function normalizedTargetLogRate(point: CandidateEncodingParameters, sourceReferenceRate?: number): number | undefined {
  if (!validMeasuredRateControl(point)) throw new Error('Invalid constrained rate coordinate')
  if (point.measuredRateControlMode !== 'libaom-constrained-quality') return undefined
  if (!(Number.isFinite(sourceReferenceRate) && sourceReferenceRate! > 0))
    throw new Error('Constrained-rate model requires a finite source reference rate')
  return Math.log(point.measuredTargetRateKbps! * 1000 / (8 * sourceReferenceRate!))
}

/** Block-diagonal active-rate kernel. Pure/fixed-QP covariance remains exactly
 * as before; unknown cross-mode covariance is not silently manufactured. */
export function constrainedRateDistanceSquared(a?: number, b?: number): number {
  if ((a === undefined) !== (b === undefined)) return Infinity
  return a === undefined ? 0 : (a - b!) ** 2
}

const controlTokenGeometry = Symbol('control-token-geometry')
const controlRegistry = new Map(Object.keys(OPTIMSTREAM_ENCODER_CONTROLS).map((token,index)=>[token,index]))
type ControlGeometry = {registry: ReadonlyMap<string,number>; words: Uint32Array; unknown?: ReadonlySet<string>}
type CoordinateControlSet = ReadonlySet<string> & {readonly [controlTokenGeometry]?: ControlGeometry}

/** Intern the raw token set and its exact compiled geometry at the existing
 * definition boundary, never per encoding coordinate. Registry indices stay
 * identical across objective invocations and retained posterior rows. */
export function createOptimStreamCoordinateControlCache(registryTokens?: readonly string[]) {
  const registry=registryTokens===undefined?controlRegistry:new Map([...new Set(registryTokens)].map((token,index)=>[token,index]))
  const sets = new Map<string | undefined, CoordinateControlSet>()
  return (definition: string | undefined): CoordinateControlSet => {
    let controls = sets.get(definition)
    if (controls === undefined) {
      const tokens=new Set(definition?.split('+'))
      const words=new Uint32Array(Math.ceil(registry.size/32))
      let unknown:Set<string>|undefined
      for(const token of tokens){
        const index=registry.get(token)
        if(index===undefined)(unknown??=new Set()).add(token)
        else words[index>>>5]|=1<<(index&31)
      }
      // Raw sets retain exact iteration/signature semantics, including
      // historically supplied empty, duplicate and unregistered tokens.
      Object.defineProperty(tokens,controlTokenGeometry,{value:{registry,words,unknown}})
      controls=tokens
      sets.set(definition, controls)
    }
    return controls
  }
}

function popcount32(value:number):number {
  value-= (value>>>1)&0x55555555
  value=(value&0x33333333)+((value>>>2)&0x33333333)
  return Math.imul((value+(value>>>4))&0x0f0f0f0f,0x01010101)>>>24
}

function setSymmetricDifference(a:ReadonlySet<string>,b:ReadonlySet<string>):number {
  if(a===b)return 0
  const aIsSmaller=a.size<=b.size,smaller=aIsSmaller?a:b,larger=aIsSmaller?b:a
  let distance=smaller.size+larger.size
  for(const token of smaller)if(larger.has(token))distance-=2
  return distance
}

/** Exact disjoint known-token and raw-token differences. Plain externally
 * supplied Sets and different registry identities compare raw tokens, whose
 * semantics do not depend on any encoding dictionary. */
function controlTokenDistance(a:CoordinateControlSet,b:CoordinateControlSet):number {
  if(a===b)return 0
  if (!a.size) return b.size
  if (!b.size) return a.size
  const x=a[controlTokenGeometry],y=b[controlTokenGeometry]
  if(!x||!y||x.registry!==y.registry)return setSymmetricDifference(a,b)
  let distance=0
  for(let i=0;i<x.words.length;i++)distance+=popcount32(x.words[i]^y.words[i])
  if(x.unknown)distance+=y.unknown?setSymmetricDifference(x.unknown,y.unknown):x.unknown.size
  else if(y.unknown)distance+=y.unknown.size
  return distance
}

function squaredDistance(a: Coordinate, b: Coordinate, includeNumeric = true): number {
  const rateDistance = constrainedRateDistanceSquared(a.logTargetRate, b.logTargetRate)
  const changedControls=controlTokenDistance(a.controls,b.controls)
  let changedCategories = 0
  for (let i = 0; i < a.categorical.length; i++) changedCategories += Number(a.categorical[i] !== b.categorical[i])
  return (includeNumeric ? (a.numeric - b.numeric) ** 2 : 0) + rateDistance + changedControls + changedCategories
}


function dot(a: number[], b: number[]): number {
  return a.reduce((sum, x, i) => sum + x * b[i], 0)
}

type PosteriorFactor = CovarianceFactor<Coordinate>

export function createOptimStreamPosteriorCache(options: { forecastModel?: OptimStreamForecastModel; usePackedOrdinalPredictions?: boolean; evaluateIrrelevantTerminalReplacement?: true } = {}) {
  const forecastModel = options.forecastModel ?? DEFAULT_OPTIMSTREAM_FORECAST_MODEL
  const factor = () => createCovarianceFactor<Coordinate>(
    (a, b) => Math.exp(-squaredDistance(a, b) / 2), (a, b) => squaredDistance(a, b) === 0, 1e-6,
  )
  return {
    get forecastModel(): OptimStreamForecastModel { return forecastModel },
    linearCqContextIndex: forecastModel === 'linear-cq' ? createLinearCqContextIndex() : undefined,
    full: factor(),
    quality: factor(),
    transferKernels: new Map<string, TransferKernel>(),
    transferScores: new Map<string, { prefix: string[]; logOdds: number; scored: number;
      fitted?: { prefixLength: number; targetFit: RawHierarchicalFit; transferFit: RawHierarchicalFit };
      fitBuilds: number; fitReuses: number }>(),
    hierarchical: new Map<string, HierarchicalLaneCache>(),
    // One qualified immutable catalogue scope; never retain a second warm
    // prediction map for canonical strings alongside ordinal identities.
    ordinalCatalogue: undefined as readonly CandidateEncodingParameters[] | undefined,
    packedOrdinalPredictions: undefined as ReturnType<typeof createPackedOrdinalPredictions> | undefined,
    usePackedOrdinalPredictions: options.usePackedOrdinalPredictions ?? true,
    // Reference-only opt-out for exact phase-short-circuit regression.
    evaluateIrrelevantTerminalReplacement: options.evaluateIrrelevantTerminalReplacement===true,
  }
}

export type OptimStreamPosteriorCache = ReturnType<typeof createOptimStreamPosteriorCache>

/** Estimate a shared compression-axis mean slope from within-family contrasts.
 * The one-sided ridge prior shrinks contrary slopes, but leaves their sign
 * learnable. Cross-preset/device/control differences are not slope evidence.
 */
export function softCompressionSlope(
  rows: readonly { family: string; compression: number; value: number }[],
  direction: -1 | 1,
): number {
  return softWithinGroupSlope(rows.map(row => ({ family: row.family, coordinate: row.compression, value: row.value })), direction, 1)
}

function* fitPosterior(x: Coordinate[], observations: number[][], logProbeSeconds: number[], factor: PosteriorFactor) {
  const kernel = (a: Coordinate, b: Coordinate) => Math.exp(-squaredDistance(a, b) / 2)
  yield* factor.update(x)
  const whiten = factor.whiten
  const channels = observations.map(values => {
    const mean = values.reduce((a, b) => a + b, 0) / values.length
    const sd = Math.sqrt(values.reduce((v, y) => v + (y - mean) ** 2, 0) / Math.max(1, values.length - 1))
    return { mean, scale: sd || 1 / Math.sqrt(12), white: whiten(values.map(y => y - mean)) }
  })
  const logMean = logProbeSeconds.reduce((a, b) => a + b, 0) / logProbeSeconds.length
  const logScale = Math.sqrt(logProbeSeconds.reduce((sum, value) => sum + (value - logMean) ** 2, 0) /
    Math.max(1, logProbeSeconds.length - 1)) || 1
  return (point: Coordinate) => {
    const similarities = x.map(row => kernel(point, row))
    const w = whiten(similarities)
    const latentSd = Math.sqrt(Math.max(0, 1 - dot(w, w)))
    const normalization = similarities.reduce((sum, weight) => sum + weight, 0)
    const weights = similarities.map(weight => weight / normalization)
    // Estimate a local log-duration distribution from measured times. GP extrapolation
    // can otherwise predict sub-millisecond encodes from several one-second probes.
    const mean = dot(weights, logProbeSeconds)
    // Unseen coordinates retain posterior uncertainty even when the only
    // recorded timings are equal. One slow probe cannot rule out other encoders.
    const sd = Math.sqrt(dot(weights, logProbeSeconds.map(value => (value - mean) ** 2)) +
      (latentSd * logScale) ** 2)
    return [...channels.map(channel => ({ mean: channel.mean + dot(w, channel.white), sd: latentSd * channel.scale })), { mean, sd }]
  }
}

export function boundedQualityImprovement(incumbent: number, mean: number, sd: number): number {
  return boundedExpectedImprovement(incumbent, mean, sd, 1)
}

const linearCqContextTag = Symbol('linear-cq-context')
const linearCqContextOwner = Symbol('linear-cq-context-owner')
const linearCqContextScope = Symbol('linear-cq-context-scope')
const linearCqContextControls = Symbol('linear-cq-context-controls')
const linearCqTagAuthority = Symbol('linear-cq-tag-authority')
type SourceCoordinate = { coordinate: Coordinate; source: string; logCapRatio: number; sourceContent?: SourceContentDescriptor; [linearCqContextTag]?: number; [linearCqContextOwner]?: object; [linearCqContextScope]?: string; [linearCqContextControls]?: string }
type HierarchicalRow = SourceCoordinate & { value: number; censored?: true; upperCensored?: true; revealedAt?: number }
type Gaussian = { mean: number; sd: number }
// The existing cold log-rate prior: unit scale in natural-log rate/cap.
const weakLogRatePrior: Gaussian = { mean: 0, sd: 1 }
type HierarchicalChannels = { rate: Gaussian; q?: Gaussian; cost?: Gaussian; mean?: Gaussian; banding?: Gaussian; encode?: Gaussian; primaryMean?: Gaussian; primaryP5?: Gaussian }
type RawHierarchicalFit = ReturnType<typeof fitHierarchicalChannel> extends Generator<void, infer T> ? T : never
type HierarchicalFit = Pick<RawHierarchicalFit, 'predict' | 'posteriorCovariance'> & {
  transferGuard?: { weight: number; scored: number }
}
type HierarchicalLaneCache = {
  signatures: Record<keyof HierarchicalChannels, string>
  revisions: Readonly<Record<keyof HierarchicalChannels, number>>
  cold: boolean
  predictionGeneration: number
  predictions: Map<string | number, { numeric: number; channels: Partial<HierarchicalChannels>;
    revisions: HierarchicalLaneCache['revisions'] }>
  fits?: Partial<Record<keyof HierarchicalChannels, HierarchicalFit | undefined>>
}
/** Numerical storage for the existing qualified warm ordinal cache. The
 * validity byte distinguishes never computed from computed unavailable and
 * preserves all Float64 values, including NaN, signed zero and infinities.
 * Columns are allocated only when that channel is actually requested. */
export function createPackedOrdinalPredictions(length: number) {
  type Channel = keyof HierarchicalChannels
  type Column = { mean: Float64Array; sd: Float64Array; revisions: Float64Array; state: Uint8Array }
  const chunkSize = 4096
  type Chunk = { numericIdentity: Float64Array; generationIdentity: Float64Array;
    identitySet: Uint8Array; columns: Partial<Record<Channel, Column>> }
  const chunks = new Map<number, Chunk>()
  const chunkFor = (ordinal: number): { chunk: Chunk; offset: number } => {
    if (!Number.isInteger(ordinal) || ordinal < 0 || ordinal >= length) throw new RangeError('Packed prediction ordinal is outside its catalogue')
    const chunkIndex = Math.floor(ordinal / chunkSize)
    let chunk = chunks.get(chunkIndex)
    if (!chunk) {
      const size = Math.min(chunkSize, length - chunkIndex * chunkSize)
      chunk = { numericIdentity: new Float64Array(size), generationIdentity: new Float64Array(size),
        identitySet: new Uint8Array(size), columns: {} }
      chunks.set(chunkIndex, chunk)
    }
    return { chunk, offset: ordinal % chunkSize }
  }
  return {
    read(ordinal: number, numeric: number, generation: number,
      revisions: Readonly<Record<Channel, number>>, requested: readonly Channel[]): Partial<HierarchicalChannels> {
      const { chunk, offset } = chunkFor(ordinal)
      const identityMatches = chunk.identitySet[offset] !== 0 &&
        chunk.numericIdentity[offset] === numeric && chunk.generationIdentity[offset] === generation
      if (!identityMatches) {
        for (const column of Object.values(chunk.columns)) if (column) column.state[offset] = 0
        chunk.numericIdentity[offset] = numeric
        chunk.generationIdentity[offset] = generation
        chunk.identitySet[offset] = 1
      }
      const result: Partial<HierarchicalChannels> = {}
      for (const channel of requested) {
        const column = chunk.columns[channel]
        if (!identityMatches || !column || column.state[offset] === 0 || column.revisions[offset] !== revisions[channel]) continue
        // These values may escape into a forecast/proposal closure; do not
        // alias mutable scratch Gaussians between different coordinates.
        result[channel] = column.state[offset] === 1 ? undefined :
          { mean: column.mean[offset], sd: column.sd[offset] }
      }
      return result
    },
    write(ordinal: number, channel: Channel, revision: number, value: Gaussian | undefined) {
      const { chunk, offset } = chunkFor(ordinal)
      let column = chunk.columns[channel]
      if (!column) {
        const size = chunk.numericIdentity.length
        column = { mean: new Float64Array(size), sd: new Float64Array(size),
          revisions: new Float64Array(size), state: new Uint8Array(size) }
        chunk.columns[channel] = column
      }
      if (chunk.identitySet[offset] === 0) chunk.identitySet[offset] = 1
      column.revisions[offset] = revision
      if (value === undefined) column.state[offset] = 1
      else {
        column.mean[offset] = value.mean
        column.sd[offset] = value.sd
        column.state[offset] = 2
      }
    },
    get allocatedBytes() {
      let bytes = 0
      for (const chunk of chunks.values()) {
        bytes += chunk.numericIdentity.byteLength + chunk.generationIdentity.byteLength + chunk.identitySet.byteLength
        for (const column of Object.values(chunk.columns)) if (column)
          bytes += column.mean.byteLength + column.sd.byteLength + column.revisions.byteLength + column.state.byteLength
      }
      return bytes
    },
  }
}
type TransferKernel = { shared: number; bandwidth: number; contentScales?: number[]; contentBandwidth?: number }

/** Empirical Bayes predictive prior across other encoder/device lanes of
 * this title. Each lane has equal weight, so repeatedly tuning a single
 * encoder cannot manufacture cross-encoder certainty. No CQ equivalence
 * or cross-lane compression slope is assumed. */
export function titleLaneQualityPrior(lanes: readonly (readonly number[])[]): Gaussian | undefined {
  const summaries = lanes.filter(rows => rows.length).map(rows => ({
    mean: rows.reduce((sum, value) => sum + value, 0) / rows.length,
    second: rows.reduce((sum, value) => sum + value * value, 0) / rows.length,
  }))
  if (!summaries.length) return undefined
  const mean = summaries.reduce((sum, row) => sum + row.mean, 0) / summaries.length
  const second = summaries.reduce((sum, row) => sum + row.second, 0) / summaries.length
  // Within- and between-lane variation plus the weak bounded-quality
  // variance divided by the number of independently represented lanes.
  return { mean, sd: Math.sqrt(Math.max(0, second - mean * mean) + 1 / (12 * summaries.length)) }
}

/** The learned content term multiplies the existing positive-semidefinite
 * source-rate kernel. Unknown descriptors use the legacy kernel instead of
 * inventing feature values. Scales are computed once per distinct title. */
export function sourceContentSimilarity(a: SourceContentDescriptor, b: SourceContentDescriptor, scales: readonly number[], bandwidth: number): number {
  if (a.contract !== b.contract) return 0
  const distance = a.values.reduce((sum,value,i)=>sum+(scales[i]>0?((value-b.values[i])/scales[i])**2:0),0)
  return Math.exp(-.5*distance/bandwidth**2)
}

export type OptimStreamForecastModel = 'gp' | 'linear-cq'
export const DEFAULT_OPTIMSTREAM_FORECAST_MODEL: OptimStreamForecastModel = 'linear-cq'

/** One linear spline segment on the existing normalized CQ axis. Endpoint
 * covariance is the existing unit-length RBF evaluated at q=0 and q=1.
 * Other coordinate/source geometry remains unchanged. */
export function linearCqBasisCovariance(q: number, r: number): number {
  const rho = Math.exp(-0.5)
  return (1-q)*(1-r) + q*r + rho*((1-q)*r + q*(1-r))
}

function hierarchicalCovariance(a: SourceCoordinate, b: SourceCoordinate, p: TransferKernel, model: OptimStreamForecastModel): number {
  const similarity = p.contentScales && p.contentBandwidth && a.sourceContent && b.sourceContent
    ? sourceContentSimilarity(a.sourceContent,b.sourceContent,p.contentScales,p.contentBandwidth) : 1
  const capSimilarity = a.logCapRatio === b.logCapRatio ? 1 :
    Math.exp(-0.5 * ((a.logCapRatio - b.logCapRatio) / p.bandwidth) ** 2)
  const shared = p.shared * similarity * capSimilarity
  const linear = model === 'linear-cq'
  const cq = linear ? linearCqBasisCovariance(a.coordinate.numeric, b.coordinate.numeric) : 1
  return cq * Math.exp(-squaredDistance(a.coordinate, b.coordinate, !linear) / 2) *
    (shared + (a.source === b.source ? 1 - p.shared : 0))
}

/** One request-owned index of actual non-CQ model contexts. The coordinate
 * geometry (not a caller-supplied name) determines identity. Distinguish
 * undefined from null and reject nonfinite/nonprimitive categories rather
 * than allowing JSON coercion to merge different covariance inputs. */
export function createLinearCqContextIndex() {
  type Atom = string | number | boolean | null | undefined
  type Node = { children: Map<Atom, Node>; rates?: Map<Atom, Map<string, number>> }
  const scopes = new Map<string, Node>()
  const owner = {}
  let contexts = 0, compilations = 0, hits = 0
  const scalar = (value: unknown): Atom => {
    if (value === undefined || value === null || typeof value === 'string' || typeof value === 'boolean' ||
        typeof value === 'number' && Number.isFinite(value)) return value as Atom
    throw new Error('Invalid linear CQ context coordinate')
  }
  const sourceScope = (point: Pick<SourceCoordinate, 'source'|'logCapRatio'|'sourceContent'>) => {
    if (point.sourceContent && !isSourceContentDescriptor(point.sourceContent)) throw new Error('Invalid linear CQ source descriptor')
    const cap = scalar(point.logCapRatio)
    return JSON.stringify([point.source, [typeof cap, cap], point.sourceContent ?? null])
  }
  const controlKey = (controls: ReadonlySet<string>) => JSON.stringify([...controls].sort())
  function identify(point: SourceCoordinate, scope = sourceScope(point), controls = controlKey(point.coordinate.controls)) {
    let node = scopes.get(scope)
    if (!node) scopes.set(scope, node = { children: new Map() })
    // Each category is an exact primitive Map key, not a JSON tuple. A
    // separate rate/control terminal also distinguishes different lengths.
    for (const value of point.coordinate.categorical) {
      const atom = scalar(value)
      let child = node.children.get(atom)
      if (!child) node.children.set(atom, child = { children: new Map() })
      node = child
    }
    const rate = scalar(point.coordinate.logTargetRate)
    const rates = node.rates ??= new Map()
    let ids = rates.get(rate)
    if (!ids) rates.set(rate, ids = new Map())
    let id = ids.get(controls)
    if (id === undefined) { id = contexts++; ids.set(controls, id) }
    return id
  }
  return {
    sourceScope, controlKey,
    // Only the canonical current() builder may attach source/control scope.
    // Resolve the context only if an actual fitted expert requests it; rows
    // used solely as evidence or direct covariance inputs need no ID.
    tag(authority: typeof linearCqTagAuthority, point: SourceCoordinate, scope: string, controls: string) {
      if (authority !== linearCqTagAuthority) throw new Error('Invalid linear CQ context authority')
      point[linearCqContextOwner] = owner
      point[linearCqContextScope] = scope
      point[linearCqContextControls] = controls
      return point
    },
    id(point: SourceCoordinate) {
      if (point[linearCqContextOwner] !== owner) return identify(point)
      return point[linearCqContextTag] ??= identify(point, point[linearCqContextScope]!, point[linearCqContextControls]!)
    },
    recordCompilation() { compilations++ }, recordHit() { hits++ },
    stats() { return { contexts, compilations, hits } },
  }
}

/** With a linear CQ basis the posterior is affine in CQ and its covariance
 * bilinear, including after Gaussian censor projection. Retain five Float64
 * coefficients per actually queried context in this fitted expert only.
 * The shared index owns identity; each refit owns its own coefficient state. */
function compileLinearCqFit(fit: { predict(point: SourceCoordinate): Gaussian; posteriorCovariance(a: SourceCoordinate, b: SourceCoordinate): number; logLikelihood: number },
  index = createLinearCqContextIndex()) {
  const coefficients = new Map<number, Float64Array>()
  const at = (point: SourceCoordinate, numeric: number): SourceCoordinate => ({ ...point, coordinate: { ...point.coordinate, numeric } })
  return { ...fit, predict(point: SourceCoordinate): Gaussian {
    const id = index.id(point)
    let c = coefficients.get(id)
    if (!c) {
      const left = at(point, 0), right = at(point, 1)
      const p0 = fit.predict(left), p1 = fit.predict(right)
      c = Float64Array.of(p0.mean, p1.mean, p0.sd ** 2, p1.sd ** 2, fit.posteriorCovariance(left, right))
      coefficients.set(id, c)
      index.recordCompilation()
    } else index.recordHit()
    const q = point.coordinate.numeric, l = 1-q
    return { mean: l*c[0]+q*c[1], sd: Math.sqrt(Math.max(0, l*l*c[2]+2*l*q*c[4]+q*q*c[3])) }
  } }
}

/** Shared title GP plus independent title residual. Exact and censored sites
 * use one conditional factor; censoring uses sequential assumed-density
 * filtering (Gaussian moment projection), not fabricated measurements. */
export function* fitHierarchicalChannel(rows: HierarchicalRow[], channel: 'rate' | 'quality' | 'mean' | 'banding' | 'time' | 'encode' | 'primaryMean' | 'primaryP5',
  parameters: TransferKernel, prior?: Gaussian, model: OptimStreamForecastModel = DEFAULT_OPTIMSTREAM_FORECAST_MODEL, contextIndex?: ReturnType<typeof createLinearCqContextIndex>) {
  const hasUpperSupport = rows.some(row => row.upperCensored)
  if (hasUpperSupport && rows.some(row => row.censored && !row.upperCensored))
    throw new Error('Mixed lower- and upper-censored sites are unsupported in one hierarchical channel')
  const exact = rows.filter(row => !row.censored && !row.upperCensored)
  const center = exact.length ? exact.reduce((sum, row) => sum + row.coordinate.numeric, 0) / exact.length : 0.5
  const intercept = exact.length ? exact.reduce((sum, row) => sum + row.value, 0) / exact.length :
    prior?.mean ?? (channel === 'quality' || channel === 'mean' || channel === 'primaryMean' || channel === 'primaryP5' ? 0.5 : 0)
  const slopeRows = exact.map(row => ({ family: JSON.stringify([row.source, ...row.coordinate.categorical, row.coordinate.logTargetRate,
    [...row.coordinate.controls].sort()]), compression: row.coordinate.numeric, value: row.value }))
  const fitted = channel === 'time' || channel === 'banding' || channel === 'encode' ? 0 : softCompressionSlope(slopeRows, -1)
  // With no within-family contrast, log-rate has a weak negative
  // half-normal mean-slope prior (one log-rate unit on the normalized axis).
  const hasContrast = slopeRows.some((row, i) => slopeRows.slice(0, i)
    .some(other => other.family === row.family && other.compression !== row.compression))
  const slope = channel === 'rate' && !hasContrast ? -Math.sqrt(2 / Math.PI) : fitted
  const meanAt = (point: SourceCoordinate) => intercept + slope * (point.coordinate.numeric - center)
  const variance = exact.reduce((sum, row) => sum + (row.value - meanAt(row)) ** 2, 0) / Math.max(1, exact.length - 1)
  // Regularize sparse plug-in variance estimates with one prior residual
  // degree of freedom. For quality, the prior comes from other title lanes;
  // for ordinary economic log-rate, retain the existing cold scale.
  // Two nearly equal rates at one CQ do not establish a compression slope.
  const residualDf = Math.max(0, exact.length - (hasContrast ? 2 : 1))
  const residualSum = exact.reduce((sum, row) => sum + (row.value - meanAt(row)) ** 2, 0)
  const regularizedVariance = prior
    ? (residualSum + prior.sd ** 2) / (residualDf + 1) : variance
  const scale = regularizedVariance > Number.EPSILON ? Math.sqrt(regularizedVariance) :
    channel === 'quality' || channel === 'mean' || channel === 'primaryMean' || channel === 'primaryP5' ? 1 / Math.sqrt(12) : channel === 'rate' ? weakLogRatePrior.sd : 1
  const covariance = (a: SourceCoordinate, b: SourceCoordinate) => scale ** 2 * hierarchicalCovariance(a, b, parameters, model)
  const noiseVariance = scale ** 2 * 1e-6
  if (!hasUpperSupport) {
    const fit = yield* fitCensoredGaussianSteps<SourceCoordinate>(rows, meanAt, covariance, noiseVariance)
    return { ...(model === 'linear-cq' ? compileLinearCqFit(fit, contextIndex) : fit), noiseVariance }
  }
  const reflected = rows.map(row => ({ ...row, value: -row.value, censored: row.upperCensored ? true : undefined, upperCensored: undefined }))
  const raw = yield* fitCensoredGaussianSteps<SourceCoordinate>(reflected, point => -meanAt(point), covariance, noiseVariance)
  const fit = model === 'linear-cq' ? compileLinearCqFit(raw, contextIndex) : raw
  return { ...fit, predict: (point: SourceCoordinate) => { const prediction = fit.predict(point); return { mean: -prediction.mean, sd: prediction.sd } }, noiseVariance }
}

/** Exact observations use predictive density; a censored lower bound uses
 * the predictive probability of exceeding that bound. Both include noise. */
export function transferPredictiveLogScore(prediction: Gaussian, value: number, noiseVariance: number, censored = false): number | undefined {
  const variance = prediction.sd ** 2 + noiseVariance
  if (![prediction.mean,prediction.sd,value,noiseVariance,variance].every(Number.isFinite) ||
      prediction.sd < 0 || noiseVariance < 0 || variance <= 0) return undefined
  const score = censored ? logNormalCdf((prediction.mean-value)/Math.sqrt(variance)) :
    -.5 * (Math.log(2*Math.PI) + Math.log(variance) + (value-prediction.mean)**2/variance)
  return Number.isFinite(score) ? score : undefined
}

/** Log probability of the strict ordinary feasibility event R < C. */
export function strictLogRateFeasibilityProbability(mean: number, sd: number): number {
  return sd === 0 ? mean < 0 ? 0 : -Infinity : logNormalCdf(-mean / sd)
}

/** Score an entire simultaneously revealed pair against the same frozen
 * predictive distribution. For a mixed exact/censored pair use the exact
 * marginal density and conditional survival probability. Two correlated
 * censored outcomes require a bivariate tail integral: abstain rather than
 * substitute independent probabilities. */
export function transferPairPredictiveLogScore(first: Gaussian, second: Gaussian,
  covariance: number, a: number, b: number, noiseVariance: number, censoredA = false, censoredB = false): number | undefined {
  if (![first.mean,first.sd,second.mean,second.sd,covariance,a,b,noiseVariance].every(Number.isFinite) ||
      first.sd<0 || second.sd<0 || noiseVariance<0) return undefined
  const x={mean:first.mean,sd:Math.sqrt(first.sd**2+noiseVariance)}
  const y={mean:second.mean,sd:Math.sqrt(second.sd**2+noiseVariance)}
  if (!(x.sd>0 && y.sd>0) || Math.abs(covariance)>=x.sd*y.sd) return undefined
  if(covariance===0){
    const u=transferPredictiveLogScore(x,a,0,censoredA),v=transferPredictiveLogScore(y,b,0,censoredB)
    return u===undefined||v===undefined?undefined:u+v
  }
  if(censoredA&&censoredB)return undefined
  const known=censoredA?y:x, other=censoredA?x:y, observed=censoredA?b:a, outcome=censoredA?a:b
  const marginal=transferPredictiveLogScore(known,observed,0)
  const conditional=conditionalGaussian({ ...other, transform: 'identity' },
    { ...known, transform: 'identity' },covariance,observed)
  const remaining=transferPredictiveLogScore(conditional,outcome,0,censoredA||censoredB)
  return marginal===undefined||remaining===undefined?undefined:marginal+remaining
}

/** Equal initial model odds, updated by strictly prequential log scores.
 * The numeric floor preserves both experts, not a user-tuned mixing threshold. */
export function transferModelWeight(logOdds: number): number {
  if (Number.isNaN(logOdds)) return .5
  const w = logOdds >= 0 ? 1/(1+Math.exp(-logOdds)) : Math.exp(logOdds)/(1+Math.exp(logOdds))
  return Math.max(Number.EPSILON,Math.min(1-Number.EPSILON,w))
}

/** Moment match the two-expert predictive mixture. Disagreement contributes
 * to uncertainty rather than averaging two confidence intervals. */
export function mixTransferPrediction(target: Gaussian, transfer: Gaussian, weight: number): Gaussian {
  const mean=(1-weight)*target.mean+weight*transfer.mean
  const variance=(1-weight)*target.sd**2+weight*transfer.sd**2+
    weight*(1-weight)*(transfer.mean-target.mean)**2
  return {mean,sd:Math.sqrt(Math.max(0,variance))}
}

function transferRowSignature(row: HierarchicalRow) {
  return JSON.stringify([row.source,row.logCapRatio,row.sourceContent,row.coordinate.numeric, row.coordinate.logTargetRate,
    row.coordinate.categorical,[...row.coordinate.controls].sort(),row.value,Boolean(row.censored),Boolean(row.upperCensored),row.revealedAt])
}

function* guardedHierarchicalChannel(rows: HierarchicalRow[], channel: Parameters<typeof fitHierarchicalChannel>[1],
  parameters: TransferKernel, cache: OptimStreamPosteriorCache): Generator<void, HierarchicalFit> {
  const historical = rows.filter(row=>row.source!=='')
  const target = rows.filter(row=>row.source==='')
  const baseline = target.filter(row=>row.revealedAt===undefined)
  const live = target.filter(row=>row.revealedAt!==undefined).sort((a,b)=>a.revealedAt!-b.revealedAt!)
  // Fixed weak priors use the existing cold channel scales. Do not use a
  // prior derived from later target rows or other lanes to score old prefixes.
  const prior = channel==='rate' ? weakLogRatePrior :
    channel==='quality'||channel==='mean'||channel==='primaryMean'||channel==='primaryP5' ? {mean:.5,sd:1/Math.sqrt(12)} : {mean:0,sd:1}
  const independent = {shared:0,bandwidth:1}
  const key=JSON.stringify([channel,parameters,historical.map(transferRowSignature),baseline.map(transferRowSignature)])
  const signature=live.map(transferRowSignature)
  let receipt=cache.transferScores.get(key)
  if (!receipt || receipt.prefix.length>signature.length || receipt.prefix.some((v,i)=>v!==signature[i]) ||
      (receipt.prefix.length>0&&receipt.prefix.length<live.length&&
        live[receipt.prefix.length-1].revealedAt===live[receipt.prefix.length].revealedAt))
    receipt={prefix:[],logOdds:0,scored:0,fitBuilds:0,fitReuses:0}
  const scoreReceipt=receipt
  // The final pair of experts at epoch n is exactly the pair required to
  // score the next revealed observation. Reuse the immutable fitted prefix
  // rather than factorizing it again. A changed signature resets the pair.
  const fitPair = function* (prefixLength: number) {
    if(scoreReceipt.fitted?.prefixLength===prefixLength){
      scoreReceipt.fitReuses++
      return scoreReceipt.fitted
    }
    const prefix=[...baseline,...live.slice(0,prefixLength)]
    const targetFit=yield* fitHierarchicalChannel(prefix,channel,independent,prior,cache.forecastModel,cache.linearCqContextIndex)
    const transferFit=yield* fitHierarchicalChannel([...historical,...prefix],channel,parameters,prior,cache.forecastModel,cache.linearCqContextIndex)
    const fitted={prefixLength,targetFit,transferFit}
    scoreReceipt.fitted=fitted
    scoreReceipt.fitBuilds++
    cache.transferScores.set(key,scoreReceipt)
    return fitted
  }
  // Score only genuinely revealed live outcomes, including censored probes,
  // against predictions conditioned on earlier evidence. Unknown chronology
  // (e.g. imported cache rows) remains conditioning-only evidence.
  for(let i=receipt.prefix.length;i<live.length;){
    yield
    let end=i+1
    while(end<live.length&&live[end].revealedAt===live[i].revealedAt)end++
    const group=live.slice(i,end)
    // The scheduler admits at most two simultaneous probes. Larger groups
    // and unsupported correlated censoring remain conditioning-only.
    if(group.length<=2 && !group.some(row=>row.upperCensored)){
      const {targetFit,transferFit}=yield* fitPair(i)
      const score=(fit:RawHierarchicalFit)=>{
        const [first,second]=group
        return second?transferPairPredictiveLogScore(fit.predict(first),fit.predict(second),
          fit.posteriorCovariance(first,second),first.value,second.value,fit.noiseVariance,first.censored,second.censored):
          transferPredictiveLogScore(fit.predict(first),first.value,fit.noiseVariance,first.censored)
      }
      const a=score(targetFit),b=score(transferFit)
      if(a!==undefined&&b!==undefined&&Number.isFinite(receipt.logOdds+b-a)){
        receipt.logOdds+=b-a
        receipt.scored+=group.length
      }
    }
    receipt.prefix.push(...signature.slice(i,end))
    cache.transferScores.set(key,receipt)
    i=end
  }
  const weight=transferModelWeight(receipt.logOdds)
  const {targetFit,transferFit}=yield* fitPair(live.length)
  return {
    transferGuard:{weight,scored:receipt.scored},
    predict(point){return mixTransferPrediction(targetFit.predict(point),transferFit.predict(point),weight)},
    posteriorCovariance(a,b){
      const da=transferFit.predict(a).mean-targetFit.predict(a).mean
      const db=transferFit.predict(b).mean-targetFit.predict(b).mean
      return (1-weight)*targetFit.posteriorCovariance(a,b)+weight*transferFit.posteriorCovariance(a,b)+
        weight*(1-weight)*da*db
    },
  }
}

function* learnedHierarchicalChannel(rows: HierarchicalRow[], channel: 'rate' | 'quality' | 'mean' | 'banding' | 'time' | 'encode' | 'primaryMean' | 'primaryP5',
  cache: OptimStreamPosteriorCache, prior?: Gaussian, targetContent?: SourceContentDescriptor, guarded = false): Generator<void, HierarchicalFit> {
  const history = rows.filter(row => row.source !== '' && !row.censored && !row.upperCensored)
  // Fit a content kernel only within one versioned descriptor contract.
  // When history is sparse or incompatible, retain the existing rate-only model.
  const byTitle = new Map(history.filter(row=>row.sourceContent?.contract===targetContent?.contract && row.sourceContent)
    .map(row=>[row.source,row.sourceContent!]))
  const titleFeatures = [...byTitle.values()]
  const contentScales = targetContent && titleFeatures.length>=2 && rows.every(row=>row.sourceContent?.contract===targetContent.contract)
    ? targetContent.values.map((_,i)=>{
      const mean=titleFeatures.reduce((sum,row)=>sum+row.values[i],0)/titleFeatures.length
      return Math.sqrt(titleFeatures.reduce((sum,row)=>sum+(row.values[i]-mean)**2,0)/titleFeatures.length)
    }) : undefined
  const useContent = contentScales?.some(v=>v>0)
  const key = JSON.stringify([channel, targetContent, history.map(row => [row.source, row.logCapRatio, row.sourceContent, row.coordinate.numeric, row.coordinate.logTargetRate,
    row.coordinate.categorical, [...row.coordinate.controls].sort(), row.value])])
  let parameters = cache.transferKernels.get(key)
  if (!parameters) {
    // Learn the shared variance fraction and source-rate length scale by
    // historical marginal likelihood. Until two titles exist, retain the
    // symmetric variance split and unit log-rate bandwidth as explicit priors.
    parameters = { shared: 0.5, bandwidth: 1 }
    if (new Set(history.map(row => row.source)).size >= 2) {
      let best = -Infinity
      for (const shared of [0, 0.5, 0.9, 1]) for (const bandwidth of [0.25, 1, 4])
        for (const contentBandwidth of useContent ? [0.25,1,4] : [undefined]) {
        const trial = { shared, bandwidth, ...(contentBandwidth!==undefined ? {contentBandwidth,contentScales} : {}) }
        const fit = yield* fitHierarchicalChannel(history, channel, trial, undefined, cache.forecastModel,cache.linearCqContextIndex)
        if (fit.logLikelihood > best) { best = fit.logLikelihood; parameters = trial }
      }
    }
    cache.transferKernels.set(key, parameters)
  }
  if (guarded && rows.some(row=>row.source!=='')) return yield* guardedHierarchicalChannel(rows,channel,parameters,cache)
  return yield* fitHierarchicalChannel(rows, channel, parameters, prior, cache.forecastModel,cache.linearCqContextIndex)
}

export type QualifiedTimingSupport = { upperMultiplier:number; verifiedIndependentTitleGroups:number; supportEvidenceIdentity:string }
export type OptimStreamTimingTrace = { predictionClass:'bracket-supported'|'extrapolation-shadow';
  cqBracketDistance:number; expectedMsPerSourceSecond:number; qualifiedSupport?:QualifiedTimingSupport }

function tracePhysicalTiming(point:CandidateEncodingParameters,bracket:readonly number[]|undefined,
  latent:Gaussian|undefined,enabled:boolean|undefined,qualifiedSupport?:QualifiedTimingSupport):OptimStreamTimingTrace|undefined {
  if(!enabled||!bracket||!latent)return undefined
  const cqBracketDistance=Math.max(bracket[0]-point.quality,0,point.quality-bracket[1])
  const expectedMsPerSourceSecond=Math.exp(latent.mean+latent.sd**2/2)*1000
  if(!Number.isFinite(cqBracketDistance)||!Number.isFinite(expectedMsPerSourceSecond)||expectedMsPerSourceSecond<=0)return undefined
  return {predictionClass:cqBracketDistance===0?'bracket-supported':'extrapolation-shadow',
    cqBracketDistance,expectedMsPerSourceSecond,...(qualifiedSupport?{qualifiedSupport}:{})}
}

type HierarchicalPrediction = { point: CandidateEncodingParameters; gainPerSecond?: number; terminalAcquisitionBound?: TerminalAcquisitionBound;
  timingTrace?: OptimStreamTimingTrace;
  completionProbability?: number; expectedProbeMs?: number; prediction?: OptimStreamProbePrediction;
  boundedUnknownTiming?: { protectedAction: { kind: 'probe'; candidateKey: string; costSeconds: number; dispatchReservationSeconds: number; gainPerSecond?: number;
    logGainPerSecond?: number; qualityGainPerSecond?: QualityAnchorValue } }
  coverageBootstrap?: true;
  coldUnpricedAlternativeCount?: 2;
  exploration?: { candidatesEvaluated: number; positiveGainFraction: number; largestExpectedGainPerSecond: number | null } }

/** Shift the exact union-of-primary-gates margin into the existing bounded
 * quality channel. This target is screening survival, never panel quality. */
export function screeningSurvivalTarget(upperMean:number,upperP5:number,gates:readonly PrimaryQualityGate[]) {
  if(![upperMean,upperP5].every(x=>Number.isFinite(x)&&x>=0&&x<=100)||!gates.length||
    gates.some(g=>![g.vmafMean,g.vmafP5].every(x=>Number.isFinite(x)&&x>=0&&x<=100)))return undefined
  const B=Math.min(...gates.map(g=>Math.max(g.vmafMean,g.vmafP5)))
  const M=Math.max(...gates.map(g=>Math.min(upperMean-g.vmafMean,upperP5-g.vmafP5)))
  return {value:(M+B)/100,threshold:B/100}
}

export type TerminalAcquisitionBound = {
  optimisticGainUpper:number; gainPerSecondUpper:number; survivalProbability:number; logSurvivalProbability:number; logGainPerSecondUpper:number
  nextActionSeconds:number; continuationCostKnown:boolean; estimatedGain?:number
}
/** Nominal model-consistency ceiling, not calibrated expected improvement. */
export function terminalAcquisitionCeiling(headroom:number,logSurvivalProbability:number,nextActionSeconds:number,estimatedGain?:number):TerminalAcquisitionBound|undefined {
  if(!Number.isFinite(headroom)||headroom<0||(!Number.isFinite(logSurvivalProbability)&&logSurvivalProbability!==-Infinity)||logSurvivalProbability>0||
    !Number.isFinite(nextActionSeconds)||nextActionSeconds<=0||estimatedGain!==undefined&&(!Number.isFinite(estimatedGain)||estimatedGain<0))return undefined
  const logUpper=Math.log(headroom)+logSurvivalProbability
  const logGain=estimatedGain===undefined?logUpper:Math.min(logUpper,Math.log(estimatedGain))
  const logGainPerSecondUpper=logGain-Math.log(nextActionSeconds)
  return {optimisticGainUpper:Math.exp(logGain),gainPerSecondUpper:Math.exp(logGainPerSecondUpper),survivalProbability:Math.exp(logSurvivalProbability),logSurvivalProbability,logGainPerSecondUpper,nextActionSeconds,
    continuationCostKnown:false,...(estimatedGain===undefined?{}:{estimatedGain})}
}
type ScreeningEvidence=NonNullable<NonNullable<OptimStreamFeasibilityPolicy['tuningWindowCosts']>['screening']>

type SurvivalNomination = { nomination: HierarchicalPrediction; logSurvivalProbability: number; candidateKey: string; censorMs?: number }
type SurvivalRanking = { priced?: SurvivalNomination; unpriced?: SurvivalNomination }

// Each target owns its lane fits because the union margin loses high-tier information.
function firstWindowChannel(gates:readonly PrimaryQualityGate[],cache:OptimStreamPosteriorCache) {
  const groups=new Map<string,HierarchicalRow[]>(),seen=new Map<string,boolean>()
  const fits=new Map<string,HierarchicalFit>()
  const ranking:SurvivalRanking={}
  let threshold:number|undefined
  let globalSurvival:number|undefined
  function add(key:string,lane:string,x:SourceCoordinate,mean:number,p5:number){
    const target=screeningSurvivalTarget(mean,p5,gates)
    if(!target)return
    if(seen.has(key))throw new Error('Duplicate first-window screening observation')
    seen.set(key,target.value>=target.threshold)
    threshold=target.threshold
    const group=groups.get(lane)??[]
    group.push({...x,value:target.value})
    groups.set(lane,group)
  }
  function survivalFor(q:Gaussian|undefined){
    if(threshold===undefined||!q||![q.mean,q.sd].every(Number.isFinite)||q.sd<0)return
    return q.sd===0?(q.mean>=threshold?0:-Infinity):logNormalCdf((q.mean-threshold)/q.sd)
  }
  function* fitAndPredict(lane:string,group:HierarchicalRow[],coordinate:()=>SourceCoordinate){
    const prior=titleLaneQualityPrior([...groups].filter(([k])=>k!==lane).map(([,g])=>g.map(row=>row.value)))
    const fit=yield* learnedHierarchicalChannel(group,'quality',cache,prior)
    fits.set(lane,fit)
    return survivalFor(fit.predict(coordinate()))
  }
  // Only an actual lazy fit can yield work. Ready outcomes, already-fitted
  // lane predictions and the cached global prior need no generator object.
  function predict(known:boolean|undefined,lane:string,coordinate:()=>SourceCoordinate):number|undefined|Generator<void,number|undefined>{
    if(threshold===undefined)return
    if(known!==undefined)return known?0:-Infinity
    const group=groups.get(lane)
    if(group){
      const fit=fits.get(lane)
      return fit?survivalFor(fit.predict(coordinate())):fitAndPredict(lane,group,coordinate)
    }
    if(globalSurvival!==undefined)return globalSurvival
    const survival=survivalFor(titleLaneQualityPrior([...groups.values()].map(g=>g.map(row=>row.value))))
    if(survival!==undefined)globalSurvival=survival
    return survival
  }
  return {add,predict,seen,ranking}
}

function* firstWindowEvidenceSteps(screening:ScreeningEvidence,rows:ReturnType<ScreeningEvidence['observations']>,
  coordinate:(point:CandidateEncodingParameters)=>Coordinate,cache:OptimStreamPosteriorCache,
  highGate:PrimaryQualityGate|undefined,hasHighAnchor:boolean,
  conditionalModelLaneKey: (point: CandidateEncodingParameters) => string) {
  const seconds=screening.windowSeconds()
  if(seconds===undefined||!Number.isFinite(seconds)||seconds<=0)return
  const discovery=firstWindowChannel(highGate?[highGate]:screening.gates,cache)
  const distinctGate=highGate&&screening.gates.some(g=>
    g.vmafMean!==highGate.vmafMean||g.vmafP5!==highGate.vmafP5)
  const union=distinctGate?firstWindowChannel(screening.gates,cache):discovery
  const recommendation=hasHighAnchor?union:discovery
  // Reuse observed union labels, never fit unseen continuation candidates.
  const continuation=distinctGate?{...union,ranking:{} as SurvivalRanking}:undefined
  const lowerOnly=new Set<string>(),qualifiedHigh=new Set<string>()
  const channels=union===discovery?[discovery]:[discovery,union]
  for(const row of rows){
    yield
    if(row.durationSeconds!==seconds||!Number.isFinite(row.elapsedMs)||row.elapsedMs<=0)continue
    const key=candidateEncodingKey(row.point),lane=conditionalModelLaneKey(row.point)
    const x={coordinate:coordinate(row.point),source:'',logCapRatio:0}
    for(const channel of channels)channel.add(key,lane,x,row.upperMean,row.upperP5)
    const latest=row.panelSupport===undefined?row:row.panelSupport.status==='qualified'?row.panelSupport:undefined
    if(continuation&&highGate&&latest){
      const high=screeningSurvivalTarget(latest.upperMean,latest.upperP5,[highGate])
      const any=screeningSurvivalTarget(latest.upperMean,latest.upperP5,screening.gates)
      if(high&&any&&union.seen.get(key)===true){
        if(high.value<high.threshold&&any.value>=any.threshold)lowerOnly.add(key)
        else if(high.value>=high.threshold&&discovery.seen.get(key)===true)qualifiedHigh.add(key)
      }
    }
  }
  if(channels.some(channel=>channel.seen.size))return {discovery,recommendation,continuation,lowerOnly,qualifiedHigh,
    channels:[...new Set([discovery,recommendation,...(continuation?[continuation]:[])])]}
}

function* hierarchicalObjectiveSteps(candidates: readonly CandidateEncodingParameters[],
  measured: readonly Observation[], bounds: readonly OptimStreamSizeLowerBound[],
  coordinate: (point: CandidateEncodingParameters, sourceReferenceRate?: number) => Coordinate, numericCoordinate: (point: CandidateEncodingParameters) => number,
  history: readonly OptimStreamTransferObservation[],
  cap: number, budget: OptimStreamTimeBudget | undefined, cache: OptimStreamPosteriorCache,
  policy: OptimStreamFeasibilityPolicy, resolvedTrajectory: boolean, decisionDeadline: number,
  catalogueCensus: OptimStreamCatalogueCensus, fullForecastDomain: boolean,
  hardwareOnly: boolean): Generator<void, HierarchicalPrediction | undefined> {
  const objectiveStartedAt = performance.now()
  const linearStart = cache.linearCqContextIndex?.stats()
  const linearTiming = () => {
    const end = cache.linearCqContextIndex?.stats()
    return linearStart && end ? { linearCqEndpointCompilations: end.compilations-linearStart.compilations,
      linearCqEndpointHits: end.hits-linearStart.hits, linearCqContexts: end.contexts } : {}
  }
  if (policy.jointPayoffIntegration?.mode === 'acquisition' && policy.jointPayoffIntegration.method !== 'monte-carlo')
    throw new Error('Joint-payoff acquisition mode requires explicit Monte Carlo integration')
  if (policy.jointPayoffIntegration?.method === 'monte-carlo' &&
      (!Number.isInteger(policy.jointPayoffIntegration.sampleCount) || policy.jointPayoffIntegration.sampleCount < 1))
    throw new Error('Monte Carlo joint-payoff integration requires a positive integer sampleCount')
  const calibrationEligible = resolvedTrajectory && !budget && (!policy.calibration || !policy.unsupportedKeys?.size)
  const requested: OptimStreamTerminalObjectives = policy.economics?.terminalObjectives ?? ['savings', 'p5', 'mean', 'banding']
  const encodingEffort = Boolean(policy.recommendationAcquisition) || hasOptimStreamObjective(requested, 'encode-effort')
  const metricModel = policy.metricModel ?? measured[0]?.point.metricBasis?.model
  const includeBanding = hasOptimStreamObjective(requested, 'banding') && !vmafIncludesCambi(metricModel)
  const objectives: OptimStreamTerminalObjectives = includeBanding
    ? encodingEffort ? ['savings', 'p5', 'mean', 'banding', 'encode-effort'] : ['savings', 'p5', 'mean', 'banding']
    : encodingEffort ? ['savings', 'p5', 'mean', 'encode-effort'] : ['savings', 'p5', 'mean']
  const conditionalModelLaneKey = createOptimStreamLaneKeys().conditional
  const groups = new Map<string, { rate: HierarchicalRow[]; quality: HierarchicalRow[]; mean: HierarchicalRow[]; banding: HierarchicalRow[]; time: HierarchicalRow[]; encode: HierarchicalRow[]; primaryMean: HierarchicalRow[]; primaryP5: HierarchicalRow[] }>()
  const group = (key: string) => {
    let result = groups.get(key)
    if (!result) {
      result = { rate: [], quality: [], mean: [], banding: [], time: [], encode: [], primaryMean: [], primaryP5: [] }
      groups.set(key, result)
    }
    return result
  }
  const targetContent = policy.recommendationAcquisition && isSourceContentDescriptor(policy.sourceContent) ? policy.sourceContent : undefined
  const compatibleContentHistory = targetContent ? history.filter(row=>isSourceContentDescriptor(row.sourceContent) && row.sourceContent.contract===targetContent.contract) : []
  const useContentHistory = new Set(compatibleContentHistory.filter(row=>!row.censored).map(row=>row.sourceSha256)).size>=2
  const sourceIdentity = { source: '', logCapRatio: 0, sourceContent: useContentHistory ? targetContent : undefined }
  const linearIndex = cache.linearCqContextIndex
  const linearSourceScope = linearIndex?.sourceScope(sourceIdentity)
  // Existing coordinateControls interns immutable control sets per objective.
  // Sort each distinct set just once, not per CQ or expert.
  const controlTokens = linearIndex ? new Map<ReadonlySet<string>, string>() : undefined
  const current = (point: CandidateEncodingParameters): SourceCoordinate => {
    const x = { coordinate: coordinate(point), ...sourceIdentity }
    if (!linearIndex) return x
    const controls = x.coordinate.controls
    let tokens = controlTokens!.get(controls)
    if (tokens === undefined) { tokens = linearIndex.controlKey(controls); controlTokens!.set(controls, tokens) }
    return linearIndex.tag(linearCqTagAuthority, x, linearSourceScope!, tokens)
  }
  const recommendationBasis = policy.recommendationAcquisition ? policy.recommendationQualityBasis ?? 'symmetric-filtered' : undefined
  const separatePrimary = recommendationBasis === 'symmetric-filtered' && !!policy.primaryQualityGate
  const filtered = recommendationBasis !== undefined ? recommendationBasis === 'symmetric-filtered' : measured.some(row => row.rankingP5 !== undefined)
  const meanSampleSeconds = measured.length ? measured.reduce((sum, row) => sum + row.point.sampledDurationSeconds, 0) / measured.length : undefined
  // Historical rows are never current-file observations or incumbents.
  for (const row of useContentHistory ? compatibleContentHistory : history) {
    const g = group(conditionalModelLaneKey(row.point))
    const x = { coordinate: coordinate(row.point, cap * row.sourceRateRatio), source: row.sourceSha256, logCapRatio: Math.log(row.sourceRateRatio),
      sourceContent: useContentHistory ? row.sourceContent : undefined }
    g.rate.push({ ...x, value: Math.log(row.rateRatio), censored: row.censored })
    if (row.censored) continue
    if (separatePrimary) {
      if (Number.isFinite(row.mean)) g.primaryMean.push({...x,value:row.mean!/100})
      if (Number.isFinite(row.p5)) g.primaryP5.push({...x,value:row.p5!/100})
    }
    const p5 = recommendationBasis === 'symmetric-filtered' ? row.structuralP5 : filtered ? undefined : row.p5
    const mean = recommendationBasis === 'symmetric-filtered' ? row.structuralMean : filtered ? undefined : row.mean
    if (Number.isFinite(p5)) g.quality.push({ ...x, value: p5! / 100 })
    if (policy.economics && Number.isFinite(mean)) g.mean.push({ ...x, value: mean! / 100 })
    if (includeBanding && policy.economics && Number.isFinite(row.cambi) && row.cambi! >= 0) g.banding.push({ ...x, value: Math.log1p(row.cambi!) })
    if (!policy.tuningWindowCosts && Number.isFinite(row.probeSecondsPerSampleSecond) && row.probeSecondsPerSampleSecond! > 0)
      g.time.push({ ...x, value: Math.log(row.probeSecondsPerSampleSecond!) })
    if (encodingEffort && Number.isFinite(row.encodeSecondsPerSampleSecond) && row.encodeSecondsPerSampleSecond! > 0)
      g.encode.push({ ...x, value: Math.log1p(row.encodeSecondsPerSampleSecond!) })
  }
  const frontier: { x: number; y: number }[] = []
  for (const row of measured) {
    const { point, probeMs, rankingP5 } = row
    const g = group(conditionalModelLaneKey(point)), x = { ...current(point), revealedAt: policy.liveObservationOrder?.get(candidateEncodingKey(point)) }
    const ratio = (recommendationBasis ? recommendationVideoRate(point) : point.outputBytes / point.sampledDurationSeconds) / cap
    if (!(ratio > 0 && Number.isFinite(ratio))) continue
    g.rate.push({ ...x, value: Math.log(ratio) })
    const quality = recommendationBasis ? recommendationQuality(point, recommendationBasis) : undefined
    const q = recommendationBasis ? quality?.p5 : filtered ? rankingP5 : point.vmafP5
    if (q !== undefined && Number.isFinite(q)) {
      g.quality.push({ ...x, value: q / 100 })
      if (ratio < 1 && q >= 0 && q <= 100) frontier.push({ x: q / 100, y: 1 - ratio })
    }
    if (separatePrimary) {
      const primary=recommendationQuality(point,'primary-reference')
      if(primary){g.primaryMean.push({...x,value:primary.mean/100});g.primaryP5.push({...x,value:primary.p5/100})}
    }
    const meanScore = recommendationBasis ? quality?.mean : filtered ? undefined : point.vmafMean
    if (policy.economics && meanScore !== undefined && Number.isFinite(meanScore)) g.mean.push({ ...x, value: meanScore / 100 })
    if (includeBanding && policy.economics && Number.isFinite(point.cambiMean) && point.cambiMean >= 0) g.banding.push({ ...x, value: Math.log1p(point.cambiMean) })
    if (encodingEffort) {
      const effort = measuredEncodeEffort(point)
      if (effort !== undefined) g.encode.push({ ...x, value: Math.log1p(effort) })
    }
    if (!policy.tuningWindowCosts && Number.isFinite(probeMs) && probeMs! > 0)
      g.time.push({ ...x, value: Math.log(probeMs! / 1000 / point.sampledDurationSeconds) })
  }
  // Incomplete primary-panel support conditions the matched channels,
  // never treating an optimistic bound as an exact terminal score.
  // Data-derived support is an approximation, not an independent likelihood.
  const completeKeys = new Set(measured.map(row => candidateEncodingKey(row.point)))
  const canonicalRateKeys=new Set(bounds.filter(row=>optimStreamSizeLowerBoundExceedsCap(row, cap)).map(candidateEncodingKey))
  const screening=policy.tuningWindowCosts?.screening
  const screeningRows=screening?[...screening.observations()]:[]
  if (recommendationBasis === 'primary-reference' || separatePrimary) {
    const seen = new Set<string>()
    for (const row of screeningRows) {
      const key = candidateEncodingKey(row.point)
      if (completeKeys.has(key)) continue
      if (seen.has(key)) throw new Error('Duplicate partial support coordinate')
      seen.add(key)
      const g = group(conditionalModelLaneKey(row.point)), x = { ...current(row.point), revealedAt: policy.liveObservationOrder?.get(key) }
      // The first-window label remains the distinct screening observation.
      // Main quality conditioning uses exactly one latest qualified prefix
      // bound. Legacy direct callers declaring only a first-window observation
      // remain first-window-only; explicit unavailable live/hydrated support
      // must not be represented as a newer bound.
      const support=row.panelSupport===undefined?row:row.panelSupport.status==='qualified'?row.panelSupport:undefined
      if (support && Number.isFinite(support.upperP5) && support.upperP5 >= 0 && support.upperP5 <= 100)
        (separatePrimary ? g.primaryP5 : g.quality).push({ ...x, value: support.upperP5 / 100, upperCensored: true })
      if (support && (separatePrimary || policy.economics) && Number.isFinite(support.upperMean) && support.upperMean >= 0 && support.upperMean <= 100)
        (separatePrimary ? g.primaryMean : g.mean).push({ ...x, value: support.upperMean / 100, upperCensored: true })
      if (!canonicalRateKeys.has(key) && row.videoRateLowerBound !== undefined && Number.isFinite(row.videoRateLowerBound) && row.videoRateLowerBound > 0) {
        g.rate.push({...x, value: Math.log(row.videoRateLowerBound / cap), censored: true})
      }
    }
  }
  // Only observed strict window wall time prices ordinary missing windows.
  // Each coordinate contributes one aggregate, never independent copies per slot.
  // Timing smoothness is conditional within an observed compatible CQ bracket;
  // numerical GP regularization is not measured timing noise.
  // Partition only observed timing families by their exact preset and depth.
  // Both are mandatory identity components when present; all control and
  // rate-mode distinctions still use the authoritative full family key.
  type TimedFamilies = Map<string, [number, number]>
  type TimedDepths = Map<CandidateEncodingParameters['measuredBitDepth'], TimedFamilies>
  const timingSupport = new Map<string, Map<string, TimedDepths>>()
  for (const row of policy.tuningWindowCosts?.observations() ?? []) {
    if (Number.isFinite(row.elapsedMs) && row.elapsedMs > 0 && Number.isFinite(row.durationSeconds) && row.durationSeconds > 0) {
      const lane = conditionalModelLaneKey(row.point)
      group(lane).time.push({ ...current(row.point), value: Math.log(row.elapsedMs / 1000 / row.durationSeconds) })
      const presets = timingSupport.get(lane) ?? new Map<string, TimedDepths>()
      const depths = presets.get(row.point.preset) ?? new Map<CandidateEncodingParameters['measuredBitDepth'], TimedFamilies>()
      const families = depths.get(row.point.measuredBitDepth) ?? new Map<string, [number, number]>()
      const key = candidateFamilyKey(row.point)
      const [lo, hi] = families.get(key) ?? [row.point.quality, row.point.quality]
      families.set(key, [Math.min(lo, row.point.quality), Math.max(hi, row.point.quality)])
      depths.set(row.point.measuredBitDepth, families)
      presets.set(row.point.preset, depths)
      timingSupport.set(lane, presets)
    }
  }
  const rightCensoredTiming = new Map<string, { point: CandidateEncodingParameters; value: number }>()
  const unpricedCensorCost = new Map<string, Map<string, number>>()
  for (const row of policy.tuningWindowCosts?.rightCensoredObservations?.() ?? []) {
    const value = Math.log(row.elapsedMs / 1000 / row.durationSeconds)
    if (!Number.isFinite(value) || !(row.elapsedMs > 0) || !(row.durationSeconds > 0)) continue
    const key = candidateEncodingKey(row.point), prior = rightCensoredTiming.get(key)
    if (!prior || value > prior.value) rightCensoredTiming.set(key, { point: row.point, value })
    const lane = conditionalModelLaneKey(row.point), receipts = unpricedCensorCost.get(lane) ?? new Map<string, number>()
    receipts.set(row.receiptIdentity, Math.max(receipts.get(row.receiptIdentity) ?? 0, row.elapsedMs))
    unpricedCensorCost.set(lane, receipts)
  }
  for (const { point, value } of rightCensoredTiming.values())
    group(conditionalModelLaneKey(point)).time.push({ ...current(point), value, censored: true })
  const unpricedCensorTotals = new Map(Array.from(unpricedCensorCost, ([lane, receipts]) =>
    [lane, [...receipts.values()].reduce((sum, value) => sum + value, 0)] as const))
  for (const row of bounds) {
    const proofRate = optimStreamSizeLowerBoundRate(row)
    const ratio = proofRate === undefined ? Number.NaN : proofRate / cap
    if (Number.isFinite(ratio) && ratio > 1) group(conditionalModelLaneKey(row)).rate.push({ ...current(row), revealedAt: policy.liveObservationOrder?.get(candidateEncodingKey(row)), value: Math.log(ratio), censored: true })
  }
  type Fit = { rate: HierarchicalFit; quality?: HierarchicalFit; mean?: HierarchicalFit;
    banding?: HierarchicalFit; time?: HierarchicalFit; encode?: HierarchicalFit; primaryMean?: HierarchicalFit; primaryP5?: HierarchicalFit }
  const fits = new Map<string, Fit>()
  const laneCache = new Map<string, HierarchicalLaneCache>()
  // Fidelity/audit/output residuals are fixed for this selector invocation
  // and keyed by the same lane as the posterior. Reuse their exact widened
  // values across encoding coordinates; matched-output evidence remains
  // looked up per encoding; the matched residual is shared within that lane.
  type LaneResiduals = {
    quality: ReturnType<typeof widenWithPairedDiscrepancy>
    discovery: ReturnType<typeof widenWithPairedDiscrepancy>
    acquisition: ReturnType<typeof widenWithPairedDiscrepancy>
  }
  const laneResiduals = new Map<string, LaneResiduals>()
  const channelNames: (keyof HierarchicalChannels)[] = ['rate', 'q', 'cost', 'mean']
  if (includeBanding) channelNames.push('banding')
  if (encodingEffort) channelNames.push('encode')
  if (separatePrimary) channelNames.push('primaryMean','primaryP5')
  const channelsWithoutCost=channelNames.filter(channel=>channel!=='cost')
  const candidateIdentityCount = hardwareOnly ? catalogueCensus.pendingHardwareIdentityCount : catalogueCensus.pendingIdentityCount
  const forecastCount = fullForecastDomain ? catalogueCensus.unresolvedCount : candidates.length
  const reportedForecastCount = policy.coverageOnly ? Math.max(forecastCount, catalogueCensus.unresolvedCount) : forecastCount
  // Equal cardinality alone does not prove that the candidate domain
  // contains every forecast coordinate (including duplicate commands).
  let fullProbeDomain = !policy.coverageOnly && candidateIdentityCount === forecastCount
  const measuredCoordinates = measured.map(row => coordinate(row.point))
  const forecasts: OptimStreamAdaptiveForecast[] = []
  let economicForecastCount = 0
  const measuredFrontier = sharedParetoEnvelope(frontier)
  const timed = measured.flatMap(row => Number.isFinite(row.probeMs) && row.probeMs! > 0 ? [row.probeMs! / 1000] : [])
  const meanMeasuredSeconds = timed.length ? timed.reduce((sum, seconds) => sum + seconds, 0) / timed.length : undefined
  const hasIncumbent = measuredFrontier.length > 0
  let fallback: HierarchicalPrediction | undefined, fallbackProbability = -Infinity
  let best: HierarchicalPrediction | undefined, bestTier = -1, bestProbability = -Infinity,
    bestGain = -Infinity, bestRate = Infinity, bestSeconds = Infinity, bestCompression = -Infinity
  const modelEconomics = policy.economics && !policy.calibration && (!filtered || recommendationBasis !== undefined) ? policy.economics : undefined
  const economic = policy.recommendationAcquisition ? undefined : modelEconomics
  const scope = policy.recommendationSource
  const fullCeiling = scope && Number.isFinite(scope.sourceRate) && scope.sourceRate > 0 &&
    scope.retainedRate !== undefined && Number.isFinite(scope.retainedRate) && scope.retainedRate >= 0 &&
    scope.sourceRate - scope.retainedRate === cap
  const anchoredDomain = policy.recommendationAcquisition && modelEconomics && vmafIncludesCambi(metricModel) && fullCeiling
  const baseRecommendationRows = measured.map(row=>row.point)
  const recommendationEvidence = anchoredDomain && policy.recommendationEvidence
    ? policy.recommendationEvidence(baseRecommendationRows) : baseRecommendationRows
  const resolution = policy.outcomeResolution
  const minimumMeaningfulSavings=resolution?minimumMeaningfulSavingsBytes(resolution.sourceBytes,resolution):undefined
  // Incomplete resource materiality is diagnostic, not an acquisition policy.
  const payoffResolution = resolution && minimumMeaningfulSavings!==undefined &&
    minimumMeaningfulEncodeSeconds(resolution.sourceDurationSeconds,resolution)!==undefined ? resolution : undefined
  // Quality discovery describes the comparable measured frontier, not the
  // subset of points currently eligible for a replacement recommendation.
  const projectedEvidence = anchoredDomain
    ? recommendationEvidence.flatMap(point => {
      const rate = recommendationVideoRate(point)
      const quality = recommendationQuality(point, recommendationBasis)
      return rate > 0 && rate < cap && quality
        ? (() => {
          const tier = policy.recommendationTier?.(point)
          const primary = recommendationQuality(point,'primary-reference')
          return [{ row: point, projection: {
            key: candidateEncodingKey(point), mean: quality.mean / 100, p5: quality.p5 / 100,
            savings: 1 - rate / cap, effort: measuredEncodeEffort(point),
            ...(primary ? {primaryMean:primary.mean/100,primaryP5:primary.p5/100} : {}),
            ...(tier === 'space-saver' ? { spaceSaverOnly: true } : {})
          } }]
        })() : []
      }) : []
  const qualityDiscoveryPoints = projectedEvidence.map(entry => entry.projection)
  const terminalContract = Boolean(anchoredDomain && policy.recommendationTier !== undefined &&
    !policy.jointPayoffIntegration && (!payoffResolution||policy.qualifiedOutcomeResolution===true))
  const admittedEvidence=(policy.recommendationAdmission?projectedEvidence.filter(entry=>policy.recommendationAdmission!(entry.row)):projectedEvidence)
    .filter(entry=>!terminalContract || policy.recommendationTier!(entry.row)!==undefined)
  const recommendationPoints=admittedEvidence.map(entry=>entry.projection)
  // A gated posterior baseline must satisfy the same numeric admission even
  // when a research caller omitted the measured-candidate predicate. Filter
  // before equivalence collapse so an ineligible point cannot suppress an eligible one.
  const jointAdmittedPoints=policy.primaryQualityGate?admittedEvidence.filter(entry=>{
    if (!(policy.recommendationAdmission||isComparableOptimStreamObservation(entry.row))) return false
    const primary = recommendationQuality(entry.row,'primary-reference')
    if (meetsPrimaryQualityGate(primary,policy.primaryQualityGate!)) return true
    const tier = policy.recommendationTier?.(entry.row)
    return terminalContract && tier === 'space-saver' && !!policy.spaceSaverAdmission &&
      meetsPrimaryQualityGate(primary, policy.spaceSaverAdmission.qualityGate)
  }).map(entry=>entry.projection):recommendationPoints
  // The Gaussian rate model is relative to the cap, but physical materiality
  // and the coordinator's recommendation points are relative to the source.
  const savingsScale=scope&&fullCeiling?cap/scope.sourceRate:undefined
  const resolveEquivalentPoints=(points:typeof recommendationPoints)=>{
    if(!payoffResolution||savingsScale===undefined||!points.length)return points
    const byKey=new Map(points.map(point=>[point.key,point]))
    return collapseEquivalentRecommendationPoints(points.map(point=>({...point,savings:point.savings*savingsScale})),{
      sourceBytes:payoffResolution.sourceBytes,durationSeconds:payoffResolution.sourceDurationSeconds,outcomeResolution:payoffResolution,
    }).map(point=>byKey.get(point.key)!)
  }
  const resolvedRecommendationPoints=resolveEquivalentPoints(recommendationPoints)
  const jointReplacementPoints=jointAdmittedPoints.length===recommendationPoints.length?resolvedRecommendationPoints:resolveEquivalentPoints(jointAdmittedPoints)
  const jointPayoffAcquisition=policy.jointPayoffIntegration?.mode==='acquisition'
  const gatedAcquisition=!!policy.primaryQualityGate&&(jointPayoffAcquisition||(!policy.jointPayoffIntegration&&policy.recommendationAcquisition===true))
  const useJointPayoff=jointPayoffAcquisition||gatedAcquisition
  // Before the first high-tier observation, the conditional lower-tier
  // admission has no eligible savings reference. Use the existing actual gate,
  // not a raw structural frontier whose improvements cannot qualify.
  const firstAdmissibleDiscovery=anchoredDomain&&!terminalContract&&!policy.jointPayoffIntegration&&!!policy.primaryQualityGate&&!jointAdmittedPoints.length
  const decisionRecommendationPoints=gatedAcquisition||firstAdmissibleDiscovery?jointAdmittedPoints:recommendationPoints
  const decisionResolvedPoints=gatedAcquisition||firstAdmissibleDiscovery?jointReplacementPoints:resolvedRecommendationPoints
  const measuredFeasible = measured.filter(row => {
    const rate = recommendationVideoRate(row.point)
    return Number.isFinite(rate) && rate > 0 && rate < cap
  })
  const incumbentMean = measuredFeasible.length
    ? Math.max(...measuredFeasible.map(row => recommendationQuality(row.point, recommendationBasis)?.mean ?? -Infinity)) : undefined
  const incumbentP5 = measuredFeasible.length
    ? Math.max(...measuredFeasible.map(row => recommendationQuality(row.point, recommendationBasis)?.p5 ?? -Infinity)) : undefined
  const incumbentRateRatio = measuredFeasible.length
    ? Math.min(...measuredFeasible.map(row => recommendationVideoRate(row.point) / cap)) : undefined
  const incumbentEffort=Math.min(...measuredFeasible.flatMap(row=>{
    const effort=measuredEncodeEffort(row.point)
    return effort===undefined?[]:[effort]
  }))
  const minimumMeaningfulEffort=resolution&&Number.isFinite(incumbentEffort)
    ?minimumMeaningfulEncodeSeconds(incumbentEffort*resolution.sourceDurationSeconds,resolution):undefined
  const rawReference=scope?.effortReference ?? (payoffResolution&&decisionResolvedPoints.length!==decisionRecommendationPoints.length
    ?selectAnchoredRecommendationSet(decisionRecommendationPoints).effortReference:undefined)
  const highTierAnchor=terminalContract && jointAdmittedPoints.some(point=>!point.spaceSaverOnly)
  const firstWindowEvidence = terminalContract && screening
    ? yield* firstWindowEvidenceSteps(screening,screeningRows,coordinate,cache,policy.primaryQualityGate,highTierAnchor,conditionalModelLaneKey) : undefined
  const terminalSelection=terminalContract?selectAnchoredRecommendationSet(
    decisionResolvedPoints.map(point=>({...point,savings:point.savings*cap/scope!.sourceRate})),
    {effortReference:rawReference}):undefined
  const replacement = terminalContract?undefined:prepareAnchoredReplacementGain(decisionResolvedPoints,{
    refinement:policy.recommendationRefinement?.current,effortReference:rawReference})
  // The posterior models the full same-scope tuning outcome distribution.
  // Do not estimate unconditional dependence after selecting by rate < cap,
  // nor mix later fidelity projections into the tuning observation covariance.
  const jointOutcomeRows = anchoredDomain ? baseRecommendationRows.flatMap(point => {
    if (!isComparableOptimStreamObservation(point)) return []
    const quality = recommendationQuality(point, recommendationBasis)
    const logRate = Math.log(recommendationVideoRate(point) / cap)
    const primary=separatePrimary?recommendationQuality(point,'primary-reference'):undefined
    return quality && Number.isFinite(logRate) && (!separatePrimary||primary)
      ? [{mean:quality.mean/100,p5:quality.p5/100,logRate,primary,effort:measuredEncodeEffort(point)}] : []
  }) : []
  const pairedEffortObservations = jointOutcomeRows.filter(point => Number.isFinite(point.effort)).length
  const missingEffortObservations = jointOutcomeRows.length - pairedEffortObservations
  const jointMarginalAxes = ['mean','p5','log-rate',...(separatePrimary?['primary-mean','primary-p5'] as const:[])] as const
  const jointOutcomeFit = anchoredDomain ? estimateConditionalJointOutcomeCovariance(
    jointOutcomeRows.map(point => [point.mean, point.p5, point.logRate,
      ...(separatePrimary?[point.primary!.mean/100,point.primary!.p5/100]:[]),
      point.effort === undefined ? undefined : Math.log1p(point.effort)]),
    [...jointMarginalAxes,'log-encode-effort']) : undefined
  // The qualified effort measurements identify the conditional relationship;
  // the measured quality/rate marginal preserves all scored target outcomes.
  // Conditional transport across timing availability is an explicit model
  // assumption, not measured timing, statistical coverage or calibration.
  const jointOutcomeCovariance = jointOutcomeFit?.status === 'available' ? jointOutcomeFit.joint : jointOutcomeFit?.marginal
  const jointOutcomeAxes = jointOutcomeFit?.status === 'available' || (jointOutcomeRows.length && missingEffortObservations === 0)
    ? [...jointMarginalAxes,'log-encode-effort' as const]
    : jointMarginalAxes
  const fourAxisUnavailableReason = !jointOutcomeRows.length ? 'no-scored-outcomes' as const :
    jointOutcomeFit?.status === 'available' ? undefined :
    missingEffortObservations > 0 ? 'missing-or-unqualified-encode-effort' as const : 'joint-covariance-unavailable' as const
  const conditionalUnavailableReason = missingEffortObservations > 0 && jointOutcomeFit?.status === 'unidentifiable'
    ? jointOutcomeFit.reason : undefined
  const jointOutcomeCorrelation = jointOutcomeCovariance
    ? covarianceToCorrelation(jointOutcomeCovariance.covariance.slice(0, 3).map(row => row.slice(0, 3)))
    : undefined
  const jointQuality = anchoredDomain ? prepareJointQualityDiscovery(gatedAcquisition||firstAdmissibleDiscovery?jointAdmittedPoints:qualityDiscoveryPoints, {
    correlation: jointOutcomeCorrelation,
  }) : undefined
  const qualityFrontierKey = jointQuality ? JSON.stringify(jointQuality.frontier) : undefined
  // Shared payoff construction for cold first admission, quality discovery
  // and replacement. Ordinary first admission uses the same deterministic
  // quadrature as its common marginal numerical upper bound.
  // A payoff scope is immutable for this solve. Prepare the shared baseline,
  // projected covariance and replay layout once, not again for each coordinate
  // using the same evaluator. Candidate channels, key and price remain local.
  const preparePayoffScope = (objective: 'quality-discovery' | 'anchored-replacement', channelCount: number, marginalChannelCount: number,
    source: NonNullable<typeof scope>, outcomeCovariance: NonNullable<typeof jointOutcomeCovariance>, effortReference?: number) => {
    const baselinePoints = Object.freeze((objective === 'quality-discovery' ? (policy.primaryQualityGate?jointAdmittedPoints:qualityDiscoveryPoints) : jointReplacementPoints).map(point => Object.freeze({
      ...point, savings: point.savings * (cap / source.sourceRate),
    })))
    const axes=Object.freeze([...jointMarginalAxes,...(marginalChannelCount===4?['log1p-effort']:[])])
    const covariance = Object.freeze(outcomeCovariance.covariance.slice(0, channelCount)
      .map(row => Object.freeze(row.slice(0, channelCount))))
    const replayScope = {
      ...(policy.primaryQualityGate?{axes,primaryQualityGate:policy.primaryQualityGate}:{}),
      utilityAxes:Object.freeze(objective==='anchored-replacement'?recommendationUtilityAxes(effortReference):['mean','p5']),
      ...(policy.spaceSaverAdmission?{spaceSaverAdmission:policy.spaceSaverAdmission}:{}),
      ...(source.sourceBytes===undefined?{}:{sourceBytes:source.sourceBytes}),
      covariance,
      effortReference,
      rateScale: cap / source.sourceRate,
      rateProjection: 'container-savings-v2' as const,
      objective,
      ...(terminalContract&&!payoffResolution||resolution&&!payoffResolution?{payoffBasis:'raw' as const}:{}),
    }
    const integration = {
      ...(firstAdmissibleDiscovery&&objective==='quality-discovery'?{mode:'acquisition' as const,integrationMethod:'gauss-hermite' as const}:{}),
      ...(policy.jointPayoffIntegration ? {
        ...(policy.jointPayoffIntegration.mode === undefined ? {} : { mode: policy.jointPayoffIntegration.mode }),
        integrationMethod: policy.jointPayoffIntegration.method,
        ...(policy.jointPayoffIntegration.sampleCount === undefined ? {} : { sampleCount: policy.jointPayoffIntegration.sampleCount }),
        ...(policy.jointPayoffIntegration.replicateCount === undefined ? {} : { replicateCount: policy.jointPayoffIntegration.replicateCount }),
        ...(policy.jointPayoffIntegration.seed === undefined ? {} : { randomSeed: policy.jointPayoffIntegration.seed }),
      } : {}),
    }
    const evaluate=prepareJointPosteriorHypervolumePayoff({
      baselinePoints,...replayScope,...integration,channelCount,
      sourceBytes: policy.recommendationSource?.sourceBytes ?? payoffResolution?.sourceBytes,
      sourceDurationSeconds: payoffResolution?.sourceDurationSeconds,
      outcomeResolution: payoffResolution,
    })
    return { baselinePoints,replayScope,integration,evaluate }
  }
  const preparedPayoffs = new Map<string,ReturnType<typeof preparePayoffScope>>()
  let jointPayoffScopeRequests=0
  const buildJointPayoffShadow = (candidateKey: string, channels: readonly GaussianUtilityAxis[],
    probeSeconds: number, objective: 'quality-discovery' | 'anchored-replacement', effortReference?: number, primary?: readonly Gaussian[]) => {
    if (!scope || !(scope.sourceRate > 0) ||
        !jointOutcomeCovariance || channels.length < 3 || channels.length > 4 ||
        separatePrimary&&(!primary||primary.length!==2)) return undefined
    const predictiveChannels=[...channels.slice(0,3),...(separatePrimary?primary!:[]),...channels.slice(3)]
    if(jointOutcomeCovariance.axes.length<predictiveChannels.length)return undefined
    jointPayoffScopeRequests++
    const preparationKey=JSON.stringify([objective,predictiveChannels.length,effortReference])
    let prepared=preparedPayoffs.get(preparationKey)
    if(!prepared){
      prepared=preparePayoffScope(objective,predictiveChannels.length,channels.length,scope,jointOutcomeCovariance,effortReference)
      preparedPayoffs.set(preparationKey,prepared)
    }
    // Keep the existing replay receipt field ordering and candidate-local data.
    const replayInputs={
      baselinePoints:prepared.baselinePoints,
      candidateKey,
      channels: predictiveChannels.map(channel => ({ mean: channel.mean, sd: channel.sd })),
      ...prepared.replayScope,
      costSeconds: probeSeconds,
      ...prepared.integration,
    }
    const payoff = prepared.evaluate?.({
      candidateKey,channels:replayInputs.channels,costSeconds:probeSeconds,randomSeed:replayInputs.randomSeed,
    })
    return payoff ? { ...payoff, replayInputs } : undefined
  }
  type BoundaryNomination = BoundaryCoverageQuote & {kind:'boundary-probe'; proposal:HierarchicalPrediction}
  const boundaryByFamily=new Map<string,MeasuredBoundaryCoverageBracket[]>()
  if(firstAdmissibleDiscovery&&!policy.coverageOnly&&policy.tuningWindowCosts){
    for(const bracket of policy.boundaryCoverageBrackets?.(baseRecommendationRows)??[]){
      const bucket=boundaryByFamily.get(bracket.family)??[]
      bucket.push(bracket);boundaryByFamily.set(bracket.family,bucket)
    }
  }
  const boundaryNominations=new Map<MeasuredBoundaryCoverageBracket,BoundaryNomination>()
  let selectedBoundary:BoundaryCoverageQuote|undefined
  let bestQuality: HierarchicalPrediction | undefined, bestQualityRate = -Infinity
  let bestQualityGainPerSecond: QualityAnchorValue | undefined
  let verifiedHighContinuationPriced=false
  const firstAdmissionPricing={evaluated:0,boundedNumericalOmissions:0,unpriced:0}
  let pendingCoverage: HierarchicalPrediction | undefined
  let qualityForecasts = 0, qualityBlockers = 0, pricedRecommendationForecasts = 0
  let minimumRecommendationProbeSeconds = Infinity
  const concurrentDevicePrices = new Map<string | null, { gpuId: string | null; pending: number; priced: number; minimumCostSeconds?: number }>()
  let bestReplacement: HierarchicalPrediction | undefined
  const coldUnpricedAlternativeKeys = new Set<string>()
  let bestReplacementRate = 0
  let qualityShadow: (() => ReturnType<typeof buildJointPayoffShadow>) | undefined
  let replacementShadow: (() => ReturnType<typeof buildJointPayoffShadow>) | undefined
  const economicValue = economic && (economic.bytesPerComputeSecond ?? observedComputeOpportunity(measured.map(row => row.point), history, cap))
  const utilityScale = economic ? economic.sourceDurationSeconds * cap : 0
  const evidence = economic && economicValue !== undefined && Number.isFinite(economicValue) && economicValue >= 0 &&
    Number.isFinite(utilityScale) && utilityScale > 0
    ? economicEvidence(measured.map(row => row.point), cap, objectives) : []
  const missingEncodeEffortObservations = encodingEffort ? measured.filter(({ point }) =>
    recommendationVideoRate(point) < cap && measuredEncodeEffort(point) === undefined).length : 0
  // Use only actual encoding durations, never transfer probe wall time into
  // this terminal objective. The log-time prior uses the existing unit-scale
  // regularization with one prior degree of freedom.
  const effortRows = encodingEffort ? [...groups.values()].flatMap(group => group.encode.map(row => row.value)) : []
  const effortMean = effortRows.length ? effortRows.reduce((sum, value) => sum + value, 0) / effortRows.length : undefined
  const effortPrior = effortMean === undefined ? undefined : { mean: effortMean,
    sd: Math.sqrt((1 + effortRows.reduce((sum, value) => sum + (value - effortMean) ** 2, 0)) / effortRows.length) }
  // Compute once per lane and channel. Transfer priors are derived from
  // current-title evidence only; unrelated titles still enter the GP's
  // existing scoped transfer model. Calibration keeps its frozen contract.
  const channelPriors = new Map<string, { rate?: Gaussian; quality?: Gaussian; mean?: Gaussian; primaryMean?: Gaussian; primaryP5?: Gaussian }>()
  const priorsFor = (key: string) => {
    let priors = channelPriors.get(key)
    if (!priors) {
      const other = [...groups].filter(([lane]) => lane !== key).map(([, group]) => group)
      const values = (channel: 'quality' | 'mean' | 'primaryMean' | 'primaryP5') => other.map(group => group[channel]
        .filter(row => row.source === '' && !row.censored && !row.upperCensored && row.value >= 0 && row.value <= 1).map(row => row.value))
      priors = modelEconomics ? { rate: weakLogRatePrior, quality: titleLaneQualityPrior(values('quality')), mean: titleLaneQualityPrior(values('mean')),
        ...(separatePrimary?{primaryMean:titleLaneQualityPrior(values('primaryMean')),primaryP5:titleLaneQualityPrior(values('primaryP5'))}:{}) } : {}
      channelPriors.set(key, priors)
    }
    return priors
  }
  const dimensions = objectives.length
  const boxes = evidence.length ? uncoveredParetoBoxes(evidence, dimensions) : []
  const expectedGain = prepareParetoGain(boxes, dimensions)
  const utilityUpper = boxes.reduce((sum, box) => sum +
    box.upper.reduce((volume, upper, i) => volume * (upper - box.lower[i]), 1), 0) * utilityScale
  const measuredEncodingSeconds = measured.flatMap(row => Number.isFinite(row.point.encodingDurationMs) && row.point.encodingDurationMs! > 0
    ? [row.point.encodingDurationMs! / 1000] : [])
  // Hybrid's terminal encode effort must not substitute for missing search wall time.
  const fallbackSeconds = meanMeasuredSeconds ?? (!encodingEffort && measuredEncodingSeconds.length ?
    measuredEncodingSeconds.reduce((sum, seconds) => sum + seconds, 0) / measuredEncodingSeconds.length : undefined)
  const fitFor = function* (key: string): Generator<void, Fit, unknown> {
    let fit = fits.get(key)
    if (!fit) {
      const fitStart = performance.now()
      const g = groups.get(key)!
      const priors = priorsFor(key)
      // The fitted conditional posterior is immutable. Reuse only the
      // Hybrid channels whose existing prediction signature is unchanged.
      const saved = encodingEffort ? (laneCache.get(key)!.fits ??= {}) : undefined
      const fitChannel = function* (channel: keyof HierarchicalChannels, rows: HierarchicalRow[],
        kind: Parameters<typeof learnedHierarchicalChannel>[1], enabled: boolean, prior?: Gaussian) {
        if (saved && Object.hasOwn(saved, channel)) {
          if (saved[channel]) cachedFits++
          return saved[channel]
        }
        const result = enabled ? yield* learnedHierarchicalChannel(rows, kind, cache, prior, useContentHistory ? targetContent : undefined, Boolean(policy.recommendationAcquisition)) : undefined
        if (saved) {
          saved[channel] = result
          if (result) freshFits++
        }
        return result
      }
      fit = { rate: (yield* fitChannel('rate', g.rate, 'rate', true, priors.rate))!,
        quality: yield* fitChannel('q', g.quality, 'quality', Boolean(g.quality.length || priors.quality), priors.quality),
        mean: yield* fitChannel('mean', g.mean, 'mean', Boolean(g.mean.length || priors.mean), priors.mean),
        banding: yield* fitChannel('banding', g.banding, 'banding', g.banding.length > 0),
        time: yield* fitChannel('cost', g.time, 'time', g.time.length > 0),
        encode: yield* fitChannel('encode', g.encode, 'encode', Boolean(effortPrior), effortPrior),
        primaryMean: yield* fitChannel('primaryMean',g.primaryMean,'primaryMean',separatePrimary&&Boolean(g.primaryMean.length||priors.primaryMean),priors.primaryMean),
        primaryP5: yield* fitChannel('primaryP5',g.primaryP5,'primaryP5',separatePrimary&&Boolean(g.primaryP5.length||priors.primaryP5),priors.primaryP5) }
      fits.set(key, fit)
      fittingMs += performance.now() - fitStart
    }
    return fit
  }
  type LookaheadCandidate = { point: CandidateEncodingParameters; key: string; x: SourceCoordinate;
    axes: GaussianUtilityAxis[]; cost: number; net: number; seconds: number; proposal?: () => HierarchicalPrediction }
  // Two best immediate-value anchors per compression tercile of each lane,
  // plus its cheapest measurement. Keep diverse sequences without a
  // quadratic expansion of the hundreds-of-thousands coordinate catalogue.
  const strictCoverage = economic?.lookaheadRefinement?.requireCoverage === true
  const strictPayoffBound = strictCoverage ? preparePositiveParetoPayoffBound(boxes, dimensions) : undefined
  const binLimit = strictCoverage || encodingEffort ? 3 : 2
  const laneBounds = new Map<string, { count: number; minCost: number; maxGain: number; sumPositiveGain: number; maxAdjustedNet: number }>()
  const lookaheadBins = new Map<string, LookaheadCandidate[]>()
  const cheapestByLane = new Map<string, LookaheadCandidate>()
  const nominatedLookahead: LookaheadCandidate[] = []
  const gaussianAbove = (gaussian: Gaussian | undefined, threshold: number) => {
    if (!gaussian || !Number.isFinite(threshold)) return 0
    return gaussian.sd < Number.EPSILON ? Number(gaussian.mean > threshold) : 1 - normalCdf((threshold - gaussian.mean) / gaussian.sd)
  }
  const gaussianBelow = (gaussian: Gaussian | undefined, threshold: number) => {
    if (!gaussian || !Number.isFinite(threshold)) return 0
    return gaussian.sd < Number.EPSILON ? Number(gaussian.mean < threshold) : normalCdf((threshold - gaussian.mean) / gaussian.sd)
  }
  // Only Hybrid supplies nominations. Under a deadline retain the two
  // strongest immediate actions (the horizon needs two) and its nominees.
  const boundedLookahead = Boolean(budget && (encodingEffort || policy.acquisitionNominations?.size) && !policy.coverageOnly)
  const immediateActions: LookaheadCandidate[] = []
  const boundedLaneLeaders = new Map<string, LookaheadCandidate>()
  const fantasyCount = 16
  let lookahead: OptimStreamEconomicAssessment['lookahead']
  let shortlistCoverage: OptimStreamEconomicAssessment['shortlistCoverage']
  let computationLimited = false
  let economicBest: HierarchicalPrediction | undefined
  let bestEligibleNet = -Infinity
  let globalBest: { point: CandidateEncodingParameters; gain: number; cost: number; net: number; gainIsUpperBound: boolean } | undefined
  let fittingMs = 0, predictionMs = 0, utilityMs = 0, cachedPredictions = 0, freshPredictions = 0, cachedChannels = 0, freshChannels = 0
  let cachedFits = 0, freshFits = 0
  let discoveryUtilityMs = 0, replacementUtilityMs = 0, candidatesVisited = 0
  let replacementPayoffEvaluations=0,replacementSkippedAfterQualityWinner=0
  let candidateTraversalMs = 0, screeningMs = 0
  let timingFamilyLookups = 0, screeningCensorLookups = 0
  let screeningPredictionCalls = 0, screeningRateBoundOmissions = 0, screeningFitGeneratorCalls = 0
  // Count priced anchored probes, not the unrelated legacy economic branch.
  const qualityMaterialRates={priced:0,positive:0,largest:0},replacementMaterialRates={priced:0,positive:0,largest:0}
  const observeMaterialRate=(summary: typeof qualityMaterialRates, rate: number) => {
    if(!Number.isFinite(rate))return
    summary.priced++
    if(rate>0)summary.positive++
    summary.largest=Math.max(summary.largest,rate)
  }
  let unknownCost = false
  let costAdmissibleActions = 0, maximumFirstGain = 0, minimumFirstCost = Infinity
  let maximumQualityUpper = 0, maximumQualityCoordinate: CandidateEncodingParameters | undefined
  let maximumQualityForecast: OptimStreamEconomicAssessment['maximumQualityForecast']
  let qualityBlockingCount = 0
  let qualityBlockingCoordinate: CandidateEncodingParameters | undefined
  let qualityBlockingBounds: OptimStreamEconomicAssessment['qualityBlockingBounds']
  // Rank eligible coordinates first. An eligible blocker proves the full
  // frontier cannot be covered; excluded coordinates cannot change the
  // restricted nomination or repair that blocker on this frozen posterior.
  // When no blocker was found, still evaluate the entire forecast domain.
  const deferRestricted=policy.deferRestrictedForecasts&&policy.recommendationAcquisition&&
    !policy.calibration&&!policy.onForecast&&forecastCount>candidateIdentityCount
  let deferredForecasts=policy.coverageOnly ? Math.max(0, reportedForecastCount-forecastCount) : 0
  // Each branch assigns the encoding key before yielding its point; the sole
  // consumer reads it before advancing this generator, without per-point tuples.
  let forecastEncodingKey!: string
  let forecastEligible = false
  let forecastOrdinal = -1
  const ordinalDomain = catalogueCensus.catalogue
  // The existing complete census already deduplicates canonical encoding
  // identities. Use that proof once, only for a deeply immutable full domain.
  // No extra catalogue-sized key set or parallel cache is introduced.
  const ordinalCatalogue = cache.usePackedOrdinalPredictions && fullForecastDomain && Object.isFrozen(ordinalDomain) &&
    (cache.ordinalCatalogue === ordinalDomain ||
     catalogueCensus.uniqueCatalogue &&
     ordinalDomain.every(Object.isFrozen)) ? ordinalDomain : undefined
  if (cache.ordinalCatalogue !== ordinalCatalogue) {
    // Ordinals are meaningful only in the exact same catalogue object/order.
    // A scope change (or explicit mutable/subset replay) retires warm keys;
    // cold normalized-coordinate entries remain independent of ordinal scope.
    for (const lane of cache.hierarchical.values()) if (!lane.cold) lane.predictions.clear()
    cache.ordinalCatalogue = ordinalCatalogue
    cache.packedOrdinalPredictions = undefined
  }
  const nominationForecasts=function*(){
    if(!fullForecastDomain){
      // The non-census proposal domain already consists only of eligible
      // pending candidates, including direct callers' explicit coordinates.
      for(const point of candidates){
        forecastEligible=true
        forecastOrdinal=-1
        forecastEncodingKey=candidateEncodingKey(point)
        yield point
      }
      return
    }
    const {catalogue,membership}=catalogueCensus
    const ordinals=function*(eligiblePass?:boolean){
      for(let ordinal=0;ordinal<catalogue.length;ordinal++){
        const flags=membership[ordinal]
        if(!(flags & CatalogueMembership.Unresolved))continue
        const point=catalogue[ordinal]
        const eligible=Boolean(flags & CatalogueMembership.Pending) && (!hardwareOnly || point.gpuId!==undefined)
        if(eligiblePass!==undefined && eligible!==eligiblePass)continue
        forecastEligible=eligible
        forecastOrdinal=ordinal
        forecastEncodingKey=candidateEncodingKey(point)
        yield point
      }
    }
    if(!deferRestricted){yield* ordinals();return}
    let visitedEligible=0
    for(const point of ordinals(true)){visitedEligible++;yield point}
    if(qualityBlockers>0)deferredForecasts=forecastCount-visitedEligible
    else yield* ordinals(false)
  }
  // The native coordinator advances window state between selector invocations,
  // not during the already awaited selection. Freeze its sparse price view
  // once, alongside the other invocation-local observed timing evidence.
  const priceSnapshot = policy.tuningWindowCosts?.snapshotPricing?.()
  const candidateLoopStartedAt = performance.now()
  for (const candidate of nominationForecasts()) {
    yield
    candidatesVisited++
    const key = conditionalModelLaneKey(candidate), encodingKey = forecastEncodingKey
    const eligible = forecastEligible
    fullProbeDomain &&= eligible
    const windowPrice = priceSnapshot && (priceSnapshot.byKey.get(encodingKey) ?? priceSnapshot.untouched)
    const sampleSeconds = (windowPrice ? windowPrice.remainingSeconds : policy.tuningWindowCosts?.remainingSeconds(encodingKey)) ?? meanSampleSeconds
    const numeric = numericCoordinate(candidate)
    // An exact family belongs to one conditional lane/preset/depth bucket.
    // Absent measured buckets cannot have a bracket; avoid serializing the
    // candidate family in that case, but keep exact matching inside a bucket.
    const laneTiming = policy.tuningWindowCosts
      ? timingSupport.get(key)?.get(candidate.preset)?.get(candidate.measuredBitDepth) : undefined
    const timingBracket = laneTiming ? (timingFamilyLookups++, laneTiming.get(candidateFamilyKey(candidate))) : undefined
    const bracketDistance=timingBracket?Math.max(timingBracket[0]-candidate.quality,0,candidate.quality-timingBracket[1]):undefined
    // Without a physical family bracket neither dispatch pricing nor the
    // extrapolation timing receipt can consume this latent prediction.
    // Do not publish an unavailable cache entry: later evidence can create
    // the bracket and must request the channel under its normal revision.
    const requiredChannels=policy.tuningWindowCosts&&!timingBracket?channelsWithoutCost:channelNames
    let cached = laneCache.get(key)
    if (!cached) {
      const g = group(key), priors = priorsFor(key)
      // No exact, censored, partial or transferred rows in any channel:
      // the empty Gaussian factor has only meanAt(numeric) and self
      // covariance (zero coordinate distance). Cross-lane priors still
      // participate in the signatures below.
      const cold = Object.values(g).every(rows => rows.length === 0)
      // Only model inputs participate in the signature. Measurement
      // diagnostics, output fingerprints and unrelated channels cannot
      // change this channel's fitted posterior.
      const signature = (rows: HierarchicalRow[], prior?: Gaussian) => JSON.stringify([
        rows.map(row => [row.source, row.logCapRatio, row.sourceContent, row.coordinate.numeric, row.coordinate.logTargetRate,
          row.coordinate.categorical, [...row.coordinate.controls].sort(), row.value, Boolean(row.censored), Boolean(row.upperCensored), row.revealedAt]), prior, useContentHistory ? targetContent : undefined, Boolean(policy.recommendationAcquisition),
      ])
      const signatures = { rate: signature(g.rate, priors.rate), q: signature(g.quality, priors.quality),
        cost: signature(g.time), mean: signature(g.mean, priors.mean), banding: signature(g.banding), encode: signature(g.encode, effortPrior),
        primaryMean:signature(g.primaryMean,priors.primaryMean),primaryP5:signature(g.primaryP5,priors.primaryP5) }
      const previous = cache.hierarchical.get(key)
      const allChannels = Object.keys(signatures) as (keyof HierarchicalChannels)[]
      if (previous) {
        // The existing fit signatures define the sole model revision identity,
        // including channels not requested by this strategy. A compact shared
        // snapshot lets each visited coordinate invalidate lazily rather than
        // sweeping all previously forecast coordinates on every reveal.
        const changed = allChannels.filter(channel => previous.signatures[channel] !== signatures[channel])
        if (changed.length) {
          const revisions = { ...previous.revisions }
          for (const channel of changed) {
            revisions[channel]++
            if (previous.fits) delete previous.fits[channel]
          }
          previous.revisions = revisions
        }
        // Numeric-key cold predictions cannot cross a change of key domain.
        if (previous.cold !== cold) {
          previous.predictions.clear()
          previous.predictionGeneration++
        }
        previous.signatures = signatures
        previous.cold = cold
      }
      cached = previous ?? { signatures, cold, predictionGeneration: 0,
        revisions: Object.fromEntries(allChannels.map(channel => [channel, 0])) as Record<keyof HierarchicalChannels, number>,
        predictions: new Map() }
      cache.hierarchical.set(key, cached)
      laneCache.set(key, cached)
    }
    // Constrained-rate coordinates have zero self-distance only for a
    // finite normalized rate. Preserve their normal validation and avoid
    // sharing nonfinite coordinates even in a cold lane.
    const coldNumeric = cached.cold && Number.isFinite(numeric) &&
      (candidate.measuredRateControlMode !== 'libaom-constrained-quality' ||
        Number.isFinite(normalizedTargetLogRate(candidate, policy.recommendationSource?.sourceRate ?? cap)))
    const packed = !coldNumeric && ordinalCatalogue && forecastOrdinal >= 0
      ? (cache.packedOrdinalPredictions ??= createPackedOrdinalPredictions(ordinalCatalogue.length)) : undefined
    const predictionKey = coldNumeric ? numeric : encodingKey
    let prediction: ReturnType<typeof cached.predictions.get> = undefined
    let channels: Partial<HierarchicalChannels>
    if (packed) {
      channels = packed.read(forecastOrdinal, numeric, cached.predictionGeneration, cached.revisions, requiredChannels)
    } else {
      const cachedPrediction = cached.predictions.get(predictionKey)
      prediction = cachedPrediction && cachedPrediction.numeric === numeric
        ? cachedPrediction : { numeric, channels: {}, revisions: cached.revisions }
      channels = prediction.channels
      if (prediction.revisions !== cached.revisions) {
        for (const channel of Object.keys(channels) as (keyof HierarchicalChannels)[])
          if (prediction.revisions[channel] !== cached.revisions[channel]) delete channels[channel]
        prediction.revisions = cached.revisions
      }
    }
    let missingChannels = 0
    let fit: Fit | undefined
    let predictionStartedAt: number | undefined
    let visitCoordinate: SourceCoordinate | undefined
    for (const channel of requiredChannels) {
      if (Object.hasOwn(channels, channel)) {
        cachedChannels++
        continue
      }
      missingChannels++
      freshChannels++
      if (!fit) {
        freshPredictions++
        fit = yield* fitFor(key)
        predictionStartedAt = performance.now()
      }
      let model: HierarchicalFit | undefined
      switch (channel) {
        case 'rate': model = fit.rate; break
        case 'q': model = fit.quality; break
        case 'cost': model = fit.time; break
        case 'mean': model = fit.mean; break
        case 'banding': model = fit.banding; break
        case 'encode': model = fit.encode; break
        case 'primaryMean': model = fit.primaryMean; break
        case 'primaryP5': model = fit.primaryP5; break
      }
      const value = model?.predict(visitCoordinate ??= current(candidate))
      channels[channel] = value
      packed?.write(forecastOrdinal, channel, cached.revisions[channel], value)
    }
    if (missingChannels > 0) {
      if (prediction) cached.predictions.set(predictionKey, prediction)
      predictionMs += performance.now() - predictionStartedAt!
    } else cachedPredictions++
    const { rate, q, mean } = channels as HierarchicalChannels
    // A still-valid optional cached channel may belong to a different
    // strategy. Keep it for re-entry but do not expose it while disabled.
    const banding = includeBanding ? channels.banding : undefined
    const encode = encodingEffort ? channels.encode : undefined
    const primaryMean = separatePrimary ? channels.primaryMean : undefined
    const primaryP5 = separatePrimary ? channels.primaryP5 : undefined
    const proposedTimingSupport=bracketDistance!==undefined&&channels.cost?policy.tuningWindowCosts?.qualifiedTimingSupport?.(
      candidate,bracketDistance===0?'bracket-supported':'extrapolation-shadow',bracketDistance):undefined
    const qualifiedTimingSupport=proposedTimingSupport&&Number.isFinite(proposedTimingSupport.upperMultiplier)&&proposedTimingSupport.upperMultiplier>=1&&
      Number.isSafeInteger(proposedTimingSupport.verifiedIndependentTitleGroups)&&proposedTimingSupport.verifiedIndependentTitleGroups>=Math.ceil(1/.05)-1&&
      /^[a-f0-9]{64}$/.test(proposedTimingSupport.supportEvidenceIdentity)?proposedTimingSupport:undefined
    const cost = !policy.tuningWindowCosts || bracketDistance===0||qualifiedTimingSupport ? channels.cost : undefined
    const timingTrace=()=>tracePhysicalTiming(candidate,timingBracket,channels.cost,policy.traceDispatchedForecasts||Boolean(qualifiedTimingSupport),qualifiedTimingSupport)
    // No unmeasured fidelity-error inflation is assigned to the additional admission axes.
    const primaryChannels=primaryMean&&primaryP5?[primaryMean,primaryP5]:undefined
    const z = 1.6448536269514722
    let logRateLower = rate.mean - z * rate.sd
    let qualityUpper = q ? Math.min(1, Math.max(0, q.mean + z * q.sd)) : 1
    if (policy.calibration || policy.onForecast) {
      const jointCenter = policy.recommendationAcquisition && policy.onForecast
        ? { logRate: rate.mean, mean: mean?.mean, p5: q?.mean, logEncodeEffort: encode?.mean } : undefined
      const jointMarginals = policy.collectForecastMarginals && policy.onForecast && jointCenter ? {
        logRate: { ...rate }, ...(mean ? { mean: { ...mean } } : {}), ...(q ? { p5: { ...q } } : {}),
        ...(primaryMean?{primaryMean:{...primaryMean}}:{}),...(primaryP5?{primaryP5:{...primaryP5}}:{}),
        ...(encode ? { logEncodeEffort: { ...encode } } : {}), ...(cost ? { logProbeEffort: { ...cost } } : {}),
      } : undefined
      const forecast = { point: candidate, ...(policy.onForecast && jointCenter ? { jointCenter, ...(jointMarginals ? { jointMarginals } : {}) } : {}), logRateLower,
        logRateUpper: rate.mean + z * rate.sd, qualityUpper }
      if (policy.calibration) forecasts.push(forecast)
      policy.onForecast?.(forecast)
      logRateLower = forecast.logRateLower
      qualityUpper = forecast.qualityUpper
    }
    const meanUpper = mean && Math.min(1, Math.max(0, mean.mean + z * mean.sd))
    const cambiLower = includeBanding && banding ? Math.max(0, banding.mean - z * banding.sd) : undefined
    let residuals=laneResiduals.get(key)
    if(!residuals){
      const fidelityDiscrepancy=policy.fidelityDiscrepancies?.get(key),auditDiscrepancy=policy.auditDiscrepancies?.get(key)
      const outputDiscrepancy=policy.completedOutputDiscrepancies?.get(key)
      const quality=policy.recommendationAcquisition
        ? widenWithPairedDiscrepancy(modelEconomics?.observedResiduals,fidelityDiscrepancy,auditDiscrepancy,outputDiscrepancy)
        : modelEconomics?.observedResiduals
      residuals={quality,discovery:firstAdmissibleDiscovery
        ? widenWithPairedDiscrepancy(undefined,fidelityDiscrepancy,auditDiscrepancy,outputDiscrepancy):quality,
        acquisition:policy.recommendationAcquisition&&!policy.concurrentAcquisition&&policy.matchedOutputErrors?.size
          ? widenWithPairedDiscrepancy(modelEconomics?.observedResiduals,fidelityDiscrepancy,auditDiscrepancy):quality}
      laneResiduals.set(key,residuals)
    }
    const qualityResidual=residuals.quality
    // Apply only to isolated experimental acquisition. Concurrent prices
    // still use the original shared Gaussian scenario contract.
    const matchedOutputError = policy.recommendationAcquisition && !policy.concurrentAcquisition
      ? policy.matchedOutputErrors?.get(encodingKey) : undefined
    const acquisitionResidual=matchedOutputError?residuals.acquisition:qualityResidual
    let devicePrice: { gpuId: string | null; pending: number; priced: number; minimumCostSeconds?: number } | undefined
    if (policy.concurrentAcquisition && (candidate.gpuId !== undefined||policy.pipelinedPairs)) {
      const gpuId=candidate.gpuId??null
      devicePrice = concurrentDevicePrices.get(gpuId) ?? { gpuId, pending: 0, priced: 0 }
      devicePrice.pending++
      concurrentDevicePrices.set(gpuId, devicePrice)
    }
    if ((replacement||terminalSelection) && cost && sampleSeconds && Number.isFinite(cost.mean) && Number.isFinite(cost.sd) && cost.sd >= 0) {
      const predicted = Math.exp(cost.mean + cost.sd ** 2 / 2) * sampleSeconds
      if (Number.isFinite(predicted) && predicted > 0) {
        pricedRecommendationForecasts++
        minimumRecommendationProbeSeconds = Math.min(minimumRecommendationProbeSeconds, predicted)
        if (devicePrice) {
          devicePrice.priced++
          devicePrice.minimumCostSeconds = Math.min(devicePrice.minimumCostSeconds ?? Infinity, predicted)
        }
      }
    }
    const validJointForecast = jointQuality && q && mean && [rate,q,mean].every(g => Number.isFinite(g.mean) && Number.isFinite(g.sd) && g.sd >= 0)
    if (validJointForecast && jointQuality && meanUpper !== undefined) {
      qualityForecasts++
      const possiblyFeasible = logRateLower - (qualityResidual?.logRate ?? 0) < 0
      if (possiblyFeasible && !jointQuality.covers(Math.min(1, meanUpper + (qualityResidual?.mean ?? 0)),
        Math.min(1, qualityUpper + (qualityResidual?.p5 ?? 0)))) qualityBlockers++
    }
    let net: number | undefined, economicProbeSeconds: number | undefined
    const capBytes=resolution?cap*resolution.sourceDurationSeconds:undefined
    const sizeTarget=minimumMeaningfulSavings!==undefined&&incumbentRateRatio!==undefined&&capBytes!==undefined
      ?incumbentRateRatio-minimumMeaningfulSavings/capBytes:undefined
    const effortTarget=minimumMeaningfulEffort!==undefined&&resolution
      ?incumbentEffort-minimumMeaningfulEffort/resolution.sourceDurationSeconds:undefined
    // These are marginal event probabilities. Combine them with the valid
    // Frechet lower bound instead of assuming independence. The expected
    // hypervolume calculations below already integrate the joint quality
    // outcome, so this value is diagnostic and must not discount that gain.
    const qualityMaterialEvents = resolution&&q&&mean&&incumbentMean!==undefined&&incumbentP5!==undefined
      ? [gaussianAbove(q,(incumbentP5+resolution.qualityP5)/100),
        gaussianAbove(mean,(incumbentMean+resolution.qualityMean)/100)]
      : undefined
    // Only the explicit four-axis research mode can price practical resource
    // materiality. Partial input is not zero or independence evidence.
    const resourceMaterialEvents = sizeTarget !== undefined && effortTarget !== undefined && encode
      ? [sizeTarget > 0 ? gaussianBelow(rate, Math.log(sizeTarget)) : 0,
        effortTarget > 0 ? gaussianBelow(encode, Math.log1p(effortTarget)) : 0]
      : []
    // Quality topology is authoritative on its own. Resource materiality is
    // intentionally appended only when the caller explicitly supplies both
    // size and time policies; missing preferences remain unresolved rather
    // than suppressing a valid quality-only probability.
    const materialEvents = qualityMaterialEvents
      ? resourceMaterialEvents.length ? [...qualityMaterialEvents, ...resourceMaterialEvents] : qualityMaterialEvents
      : []
    const materialGainBasis = materialEvents.length
      ? resourceMaterialEvents.length ? 'joint-hypervolume-frechet-lower-bound' as const : 'quality-topology-frechet-lower-bound' as const
      : undefined
    const frechetLowerBound = (events: readonly number[]) => events.length
      ? Math.max(0, Math.min(1, events.reduce((sum,value)=>sum+value,0)-events.length+1)) : undefined
    const materialImprovementProbability=frechetLowerBound(materialEvents)
    const resourceMaterialProbability=frechetLowerBound(resourceMaterialEvents)
    const materialProbabilityUpperBound=resourceMaterialEvents.length
      ? Math.min(...resourceMaterialEvents) : 1
    // The fitted channels are independent by contract today. Keep that
    // assumption explicit and expose the dependence-free Fréchet range above.
    // The quality hypervolume is already integrated jointly by prepareParetoGain.
    const materialPayoffFactor=resourceMaterialEvents.length
      ?resourceMaterialEvents.reduce((product,value)=>product*value,1):1
    const materialProbabilityRange=resourceMaterialEvents.length
      ? [resourceMaterialProbability,materialProbabilityUpperBound] as const : undefined
    let lookaheadEntry: LookaheadCandidate | undefined
    let boundedAxes: GaussianUtilityAxis[] | undefined, boundedCost: number | undefined
    if (economic && evidence.length && economicValue !== undefined) {
      const utilityStart = performance.now()
      const residual = economic.observedResiduals
      // Adaptive residuals widen the predictive distribution in channel units.
      // This is conservative modeling, not independent calibration.
      const p5Upper = Math.min(1, qualityUpper + (residual?.p5 ?? 0))
      const meanBound = meanUpper === undefined ? 1 : Math.min(1, meanUpper + (residual?.mean ?? 0))
      const bandingBound = cambiLower === undefined ? 0 : Math.max(0, Math.expm1(cambiLower - (residual?.logCambi ?? 0)))
      if (logRateLower - (residual?.logRate ?? 0) <= 0) {
        if (!maximumQualityCoordinate || p5Upper > maximumQualityUpper) {
          maximumQualityUpper = p5Upper; maximumQualityCoordinate = candidate
          maximumQualityForecast = { nominalUpper: qualityUpper, mean: q?.mean, sd: q?.sd, residual: residual?.p5 ?? 0 }
        }
        if (!evidence.some(row => row[1] >= p5Upper && row[2] >= meanBound && (!includeBanding || row[3] >= 1 / (1 + bandingBound)))) {
          qualityBlockingCount++
          if (!qualityBlockingBounds || p5Upper > qualityBlockingBounds.p5) {
            qualityBlockingCoordinate = candidate
            qualityBlockingBounds = { p5: p5Upper, mean: meanBound, ...(includeBanding ? { cambi: bandingBound } : {}) }
          }
        }
      }
      const predictedSeconds = cost && sampleSeconds ? Math.exp(cost.mean + cost.sd ** 2 / 2) * sampleSeconds : undefined
      const expectedSeconds = predictedSeconds !== undefined && Number.isFinite(predictedSeconds) && predictedSeconds > 0
        ? predictedSeconds : policy.tuningWindowCosts ? undefined : fallbackSeconds
      if (expectedSeconds === undefined) unknownCost = true
      else {
        const probeCost = economicValue * expectedSeconds
        // A global remaining-volume bound can prove a probe unprofitable
        // without evaluating its Gaussian integrals. Never use it to rank
        // profitable probes. In the unprofitable case it bounds net value.
        economicProbeSeconds = expectedSeconds
        const widen = (g: Gaussian, miss: number | undefined, transform: GaussianUtilityAxis['transform']): GaussianUtilityAxis =>
          ({ mean: g.mean, sd: g.sd + (miss ?? 0) / z, transform })
        const gainIsUpperBound = utilityUpper <= probeCost
        const axes: GaussianUtilityAxis[] | undefined = gainIsUpperBound ? undefined : [
          widen(rate, residual?.logRate, 'survival'),
          widen(q ?? { mean: .5, sd: 1 / Math.sqrt(12) }, residual?.p5, 'identity'),
          widen(mean ?? { mean: .5, sd: 1 / Math.sqrt(12) }, residual?.mean, 'identity'),
          ...(includeBanding ? [widen(banding ?? { mean: 0, sd: 1 }, residual?.logCambi, 'inverse-exp')] : []),
          ...(encodingEffort ? [widen(encode!, residual?.logEncodeEffort, 'inverse-exp')] : []),
        ]
        const gain = axes ? expectedGain(axes) * utilityScale : utilityUpper
        if (!gainIsUpperBound) {
          costAdmissibleActions++
          maximumFirstGain = Math.min(utilityUpper, Math.max(maximumFirstGain, gain))
          minimumFirstCost = Math.min(minimumFirstCost, probeCost)
        }
        net = bayesianProbeValue(gain, probeCost)
        if (boundedLookahead && eligible) {
          boundedAxes = axes
          boundedCost = probeCost
        }
        if (!globalBest || net > globalBest.net) globalBest = { point: candidate, gain, cost: probeCost, net, gainIsUpperBound }
        economicForecastCount++
        // Total two-step gross improvement cannot exceed the entire
        // uncovered volume, so a first cost at or above that bound is
        // unprofitable even with perfect subsequent information.
        if (!budget && axes) {
          const bound = laneBounds.get(key) ?? { count: 0, minCost: Infinity, maxGain: 0, sumPositiveGain: 0, maxAdjustedNet: -Infinity }
          bound.count++
          bound.minCost = Math.min(bound.minCost, probeCost)
          bound.maxGain = Math.min(utilityUpper, Math.max(bound.maxGain, gain))
          const chord = positiveGainUpperBound(utilityUpper, Math.min(utilityUpper, gain), probeCost)
          const perfectInformation = strictPayoffBound && utilityScale > 0
            ? Math.min(chord, strictPayoffBound(axes, probeCost / utilityScale) * utilityScale) : chord
          bound.sumPositiveGain += perfectInformation
          bound.maxAdjustedNet = Math.max(bound.maxAdjustedNet, net - perfectInformation)
          laneBounds.set(key, bound)
          // Most forecasts never enter a shortlist. Allocate their full
          // model coordinate and retained action only if selected.
          let retained: LookaheadCandidate | undefined
          const entry = () => retained ??= { point: candidate, key, x: visitCoordinate ??= current(candidate), axes, cost: probeCost, net: net!, seconds: expectedSeconds }
          const bin = JSON.stringify([key, Math.min(2, Math.floor(numeric * 3))])
          const entries = lookaheadBins.get(bin) ?? []
          if (entries.length < binLimit || net > entries[entries.length - 1].net) {
            entries.push(entry())
            entries.sort((a,b) => b.net - a.net)
            if (entries.length > binLimit) entries.pop()
            lookaheadBins.set(bin, entries)
            lookaheadEntry = entry()
          }
          if (eligible && policy.acquisitionNominations?.has(encodingKey)) {
            nominatedLookahead.push(entry())
            lookaheadEntry = entry()
          }
          const cheapest = cheapestByLane.get(key)
          if (!cheapest || probeCost < cheapest.cost) {
            cheapestByLane.set(key, entry())
            lookaheadEntry = entry()
          }
        }
      }
      utilityMs += performance.now() - utilityStart
    }
    if (!eligible) continue
    const available = availableOptimStreamProbeMs(candidate, budget)
    if (!(available > 0) || !Number.isFinite(rate.mean) || !Number.isFinite(rate.sd)) continue
    const logP = strictLogRateFeasibilityProbability(rate.mean, rate.sd)
    const upperLogRate = rate.mean + 1.6448536269514722 * rate.sd
    const logSeconds = cost && sampleSeconds ? cost.mean + cost.sd ** 2 / 2 + Math.log(sampleSeconds) : undefined
    const seconds = logSeconds === undefined ? Infinity : Math.exp(logSeconds)
    const lowerOnly=firstWindowEvidence?.lowerOnly.has(encodingKey)===true
    const observedHigh=lowerOnly?false:firstWindowEvidence?.discovery.seen.get(encodingKey)
    if(highTierAnchor && firstWindowEvidence?.recommendation.seen.get(encodingKey)===false)continue
    const nextDuration = (windowPrice ? windowPrice.nextWindowSeconds : policy.tuningWindowCosts?.nextWindowSeconds?.(encodingKey)) ??
      (firstWindowEvidence&&observedHigh===undefined ? screening?.windowSeconds() : undefined)
    const nextActionSeconds = cost && nextDuration && nextDuration>0
      ? Math.exp(cost.mean+cost.sd**2/2)*nextDuration : undefined
    const dispatchSeconds = nextActionSeconds ?? seconds
    const reserveMultiplier=qualifiedTimingSupport?.upperMultiplier??1
    const fullPanelFits = !budget?.enforceDispatchFit || !optimStreamDispatchBudgetBlock(available, seconds * 1000*reserveMultiplier)
    // Keep the complete economic forecast above, including coordinates that
    // cannot fit today. Only dispatch eligibility uses the shared time gate.
    if (budget?.enforceDispatchFit && optimStreamDispatchBudgetBlock(available, dispatchSeconds * 1000*reserveMultiplier)) {
      budget.onPredictedNoFit?.()
      continue
    }
    // Strict-window timing has no replicated noise estimate; the conditional
    // price is not a calibrated probability of completing before the deadline.
    const logFinish = !policy.tuningWindowCosts && budget && cost && sampleSeconds ? cost.sd < Number.EPSILON
      ? Number(cost.mean + Math.log(sampleSeconds) <= Math.log(available / 1000)) ? 0 : -Infinity
      : logNormalCdf((Math.log(available / 1000 / sampleSeconds) - cost.mean) / cost.sd) : 0
    if (logFinish === -Infinity && nextActionSeconds===undefined) continue
    if (policy.tuningWindowCosts && nextActionSeconds === undefined && coldUnpricedAlternativeKeys.size < 2)
      coldUnpricedAlternativeKeys.add(encodingKey)
    // Price only a genuinely unfinished, admitted coverage coordinate using
    // the same remaining-window timing model and dispatch budget as all probes.
    // Its first comparable observation is missing: no quality payoff is claimed.
    if (observedHigh!==false && policy.recommendationAcquisition && policy.pendingLaneCoverage?.(candidate, encodingKey)) {
      const expectedProbeMs = Number.isFinite(dispatchSeconds) && dispatchSeconds > 0 ? dispatchSeconds * 1000 : undefined
      if (!optimStreamDispatchBudgetBlock(available, expectedProbeMs) &&
          (!pendingCoverage || expectedProbeMs !== undefined &&
            (pendingCoverage.expectedProbeMs === undefined || expectedProbeMs < pendingCoverage.expectedProbeMs))) {
        pendingCoverage = { point: candidate, expectedProbeMs,
          timingTrace:timingTrace(),
          ...(nextActionSeconds !== undefined ? { coverageBootstrap: true } : {}),
          ...(!policy.tuningWindowCosts && expectedProbeMs !== undefined ? { completionProbability: Math.exp(logFinish) } : {}) }
      }
    }
    const tier = upperLogRate < 0 || upperLogRate === 0 && rate.sd > 0 ? 1 : 0
    const estimatedRate = Math.exp(rate.mean)
    let firstAdmissionChannels: readonly Gaussian[] | undefined
    const proposal = (): HierarchicalPrediction => {
      const x = coordinate(candidate)
      return { point: candidate,
      timingTrace:timingTrace(),
      prediction: q && Number.isFinite(seconds) ? {
        p5: Math.max(0, Math.min(100, q.mean * 100)), qualityBasis: filtered ? 'symmetric-filtered' : 'primary-reference',
        outputBytesPerSecond: estimatedRate * cap, probeWallMs: seconds * 1000,
        support: measuredCoordinates.some(row => squaredDistance(row, x) -
          (row.numeric - x.numeric) ** 2 < Number.EPSILON) ? 'observed-categories' : 'unobserved-categories',
        calibration: 'unvalidated', sizeFeasibility: Math.exp(logP),
        ...(policy.traceDispatchedForecasts && policy.recommendationAcquisition ? {
          jointCenter:{logRate:rate.mean,mean:mean?.mean,p5:q?.mean,logEncodeEffort:encode?.mean},
          fittedMarginals:{logRate:{...rate},...(mean?{mean:{...mean}}:{}),...(q?{p5:{...q}}:{}),
            ...(primaryMean?{primaryMean:{...primaryMean}}:{}),...(primaryP5?{primaryP5:{...primaryP5}}:{}),
            ...(encode?{logEncodeEffort:{...encode}}:{}),...(cost?{logProbeEffort:{...cost}}:{})}
        } : {}),
        ...(policy.traceDispatchedForecasts&&firstAdmissionChannels&&mean&&q?{firstAdmissionForecast:{
          axes:jointMarginalAxes,fittedChannels:[mean,q,rate,...(primaryChannels??[])],
          pricedChannels:[...firstAdmissionChannels,...(primaryChannels??[])],
          ...(modelEconomics?.observedResiduals?{globalCoverageResidual:{...modelEconomics.observedResiduals}}:{})
        }}:{}),
        ...(materialImprovementProbability===undefined?{}:{materialImprovementProbability,
          materialGainBasis,
          ...(materialProbabilityRange?{materialProbabilityRange}:{}),
        }),
        ...(policy.recommendationAcquisition ? { transferGuard: Object.fromEntries(Object.entries(cached.fits ?? {})
          .flatMap(([channel,fit])=>fit?.transferGuard ? [[channel,fit.transferGuard]] : [])) } : {}),
        sizeUpperBytesPerSecond: Math.exp(upperLogRate) * cap,
        sizeLowerBytesPerSecond: Math.exp(logRateLower) * cap,
        qualityUpper, meanUpper,
        cambiLower: cambiLower === undefined ? undefined : Math.expm1(cambiLower),
        ...(encode ? { encodeEffortLower: Math.max(0, Math.expm1(encode.mean - z * encode.sd)) } : {}),
        selectionMode: tier === 1 && hasIncumbent ? 'conservative' : 'feasibility-discovery',
      } : undefined,

      ...(seconds > 0 && Number.isFinite(seconds * 1000) ? { expectedProbeMs: seconds * 1000 } : {}),
      ...(!policy.tuningWindowCosts && budget && Number.isFinite(seconds) ? { completionProbability: Math.exp(logFinish) } : {}) }
    }
    if (observedHigh!==false && jointQuality && validJointForecast && q && mean) {
      const probeSeconds = fullPanelFits && Number.isFinite(seconds) && seconds > 0 ? seconds : undefined
      if (probeSeconds !== undefined && probeSeconds > 0) {
        const widen = (g: Gaussian, residual: number | undefined) => ({ mean: g.mean, sd: g.sd + (residual ?? 0) / z })
        // The run-wide maximum optimistic miss widens coverage diagnostics,
        // not the fitted probability of a first qualifying setting. A single
        // earlier miss cannot justify Gaussian tail mass at every local CQ.
        // Keep genuinely measured fidelity/output discrepancies separate.
        const discoveryRateResidual=residuals.discovery
        // Joint valuation does not replay signed matched-output scenarios.
        // Retain the measured residual on the selected quality basis; the
        // separate primary-admission forecasts are not structural evidence.
        const discoveryChannels = [
          widen(mean, discoveryRateResidual?.mean), widen(q, discoveryRateResidual?.p5),
          widen(rate, discoveryRateResidual?.logRate),
        ]
        // Only the marginal signed-scenario valuation replaces the completed
        // quality term. Its rate channel still carries measured output error.
        const signedDiscoveryChannels = matchedOutputError
          ? [widen(mean, acquisitionResidual?.mean), widen(q, acquisitionResidual?.p5), discoveryChannels[2]]
          : discoveryChannels
        if(firstAdmissibleDiscovery)firstAdmissionChannels=discoveryChannels
        const discoveryStartedAt = performance.now()
        // With the empty admission frontier, adding the primary mask can
        // only remove nonnegative gain. The existing three-dimensional
        // correlated quadrature is its common first-three-coordinate marginal
        // (the same lower Cholesky prefix and nodes). Charge the same finish
        // factor and time. This bounds this numerical nomination, not the
        // physical configuration region or the true probabilistic payoff.
        const upper=firstAdmissibleDiscovery&&jointOutcomeCorrelation
          ?jointQuality.expectedGain(discoveryChannels[0],discoveryChannels[1],discoveryChannels[2]):undefined
        const upperRate=upper===undefined?undefined:upper*Math.exp(logFinish)/probeSeconds
        const incumbentPayoff=bestQuality?.prediction?.qualityDiscoveryAcquisition?.jointPayoffShadow
        // Conservative positive-summation rounding allowance from the actual
        // quadrature sizes; it is not an outcome/materiality tolerance.
        const terms=incumbentPayoff?.quadratureOrder&&incumbentPayoff.replayInputs?.axes
          ?incumbentPayoff.scenarios*incumbentPayoff.replayInputs.axes.length+
            incumbentPayoff.quadratureOrder**3*3:undefined
        const gamma=terms===undefined?undefined:terms*Number.EPSILON/(1-terms*Number.EPSILON)
        const omit=!terminalContract&&firstAdmissibleDiscovery&&upperRate!==undefined&&Number.isFinite(bestQualityRate)&&bestQualityRate>0&&
          gamma!==undefined&&gamma>=0&&upperRate*(1+gamma)<bestQualityRate*(1-gamma)
        if(omit)firstAdmissionPricing.boundedNumericalOmissions++
        const jointPayoffShadow = !omit&&(useJointPayoff||firstAdmissibleDiscovery||terminalContract)
          ? buildJointPayoffShadow(encodingKey, discoveryChannels, probeSeconds, 'quality-discovery',undefined,primaryChannels) : undefined
        if(firstAdmissibleDiscovery&&!omit){
          if(jointPayoffShadow)firstAdmissionPricing.evaluated++
          else firstAdmissionPricing.unpriced++
        }
        const jointGain = jointPayoffShadow
          // No feasible incumbent means first-discovery payoff, not a
          // comparison against an invented materiality reference.
          ? (payoffResolution && jointPayoffShadow.replayInputs.baselinePoints.length ? jointPayoffShadow.expectedMeaningfulGain : jointPayoffShadow.expectedRawGain)
          : undefined
        const gain = jointGain ?? (firstAdmissibleDiscovery||gatedAcquisition?undefined:expectedGainWithMatchedOutputErrors(matchedOutputError,
          signedDiscoveryChannels,
          axes => jointQuality.expectedGain(axes[0], axes[1], axes[2])))
        discoveryUtilityMs += performance.now() - discoveryStartedAt
        if (gain !== undefined) {
          const perSecond = gain * (jointGain === undefined ? materialPayoffFactor : 1) * Math.exp(logFinish) / probeSeconds
          if(materialImprovementProbability!==undefined)observeMaterialRate(qualityMaterialRates,perSecond)
          const rateVector=jointPayoffShadow?.qualityGainPerSecond
          const finishProbability=Math.exp(logFinish)
          const qualityGainPerSecond: QualityAnchorValue | undefined=rateVector&&[rateVector[0]*finishProbability,rateVector[1]*finishProbability,rateVector[2]*finishProbability]
          const qualityImproves=terminalContract
            ? qualityGainPerSecond!==undefined &&
              (compareQualityAnchorValues(qualityGainPerSecond,[0,0,0]) ?? -1)>0 &&
              (bestQualityGainPerSecond===undefined ||
              (compareQualityAnchorValues(qualityGainPerSecond,bestQualityGainPerSecond) ?? -1)>0)
            : perSecond > bestQualityRate
          if (qualityImproves) {
            bestQualityRate = perSecond
            bestQualityGainPerSecond=qualityGainPerSecond
            const candidateProposal = proposal()
            if (!useJointPayoff&&!firstAdmissibleDiscovery) qualityShadow = () => buildJointPayoffShadow(encodingKey, discoveryChannels, probeSeconds, 'quality-discovery',undefined,primaryChannels)
            bestQuality = { ...candidateProposal, gainPerSecond: perSecond,
              ...(candidateProposal.prediction && qualityFrontierKey && recommendationBasis ? {
                prediction: { ...candidateProposal.prediction, qualityDiscoveryAcquisition: {
                  qualityBasis: recommendationBasis, frontierKey: qualityFrontierKey,
                  costSeconds: probeSeconds, gainPerSecond: perSecond, expectedGain: gain,
                  ...(qualityGainPerSecond?{qualityGainPerSecond,baselineQualityAnchor:jointPayoffShadow?.baselineQualityAnchor}:{}),
                  ...(jointPayoffShadow ? { jointPayoffShadow } : {}),
                } },
              } : {}) }
          }
        }
      }
    }
    if(boundaryByFamily.size&&bestQualityRate<=0&&Number.isFinite(seconds)&&seconds>0&&seconds*1000<=available){
      const brackets=boundaryByFamily.get(candidateFamilyKey(candidate))
      const rawMeanChannel=separatePrimary?primaryMean:mean,rawP5Channel=separatePrimary?primaryP5:q
      if(brackets&&rawMeanChannel&&rawP5Channel){
        const predictedRate=estimatedRate*cap,rawMean=rawMeanChannel.mean*100,rawP5=rawP5Channel.mean*100
        if([predictedRate,rawMean,rawP5].every(Number.isFinite)&&predictedRate>0){
          const logGap=Math.abs(rate.mean)
          for(const bracket of brackets){
            if(candidate.quality<=bracket.lo||candidate.quality>=bracket.hi)continue
            const prior=boundaryNominations.get(bracket)
            if(prior&&(prior.logGap<logGap||prior.logGap===logGap&&
              (prior.costSeconds<seconds||prior.costSeconds===seconds&&prior.candidateKey<=encodingKey)))continue
            boundaryNominations.set(bracket,{kind:'boundary-probe',bracket,candidateKey:encodingKey,
              predictedRate,rawMean,rawP5,costSeconds:seconds,logGap,proposal:proposal(),
              vector:[Math.max(0,policy.primaryQualityGate!.vmafMean-rawMean),
                Math.max(0,policy.primaryQualityGate!.vmafP5-rawP5),Math.abs(predictedRate-cap),seconds]})
          }
        }
      }
    }
    const terminalReference = terminalContract?terminalSelection!.effortReference:replacement?.effortReference
    const terminalAxes = terminalContract?terminalSelection!.axes:replacement?.axes
    const terminalKeys = terminalContract?terminalSelection!.keys:replacement?.keys
    let terminalEstimatedGain:number|undefined
    if ((replacement || terminalContract) && scope && q && mean && (terminalReference === undefined || encode)) {
      const probeSeconds = fullPanelFits && Number.isFinite(seconds) && seconds > 0 ? seconds : undefined
      // A positive terminal quality vector is permanent for this scan.
      // Final recommendationPhaseEligible explicitly requires its absence.
      // The only exceptional remaining screening branch is unpriced, and
      // cannot use a terminal replacement-gain ceiling. Pricing census and
      // quality coverage above are still evaluated for every candidate.
      if (probeSeconds !== undefined && probeSeconds > 0 && terminalContract &&
          bestQualityGainPerSecond!==undefined && !cache.evaluateIrrelevantTerminalReplacement) {
        replacementSkippedAfterQualityWinner++
      } else if (probeSeconds !== undefined && probeSeconds > 0) {
        replacementPayoffEvaluations++
        const widen = (g: Gaussian, miss: number | undefined, transform: GaussianUtilityAxis['transform']): GaussianUtilityAxis =>
          ({ mean: g.mean, sd: g.sd + (miss ?? 0) / z, transform })
        const acquisitionChannels = [
          widen(mean, qualityResidual?.mean, 'identity'), widen(q, qualityResidual?.p5, 'identity'),
          widen(rate, qualityResidual?.logRate, 'survival'),
          ...(terminalReference === undefined ? [] : [widen(encode!, qualityResidual?.logEncodeEffort, 'survival')]),
        ]
        const signedAcquisitionChannels = matchedOutputError
          ? [widen(mean, acquisitionResidual?.mean, 'identity'), widen(q, acquisitionResidual?.p5, 'identity'), ...acquisitionChannels.slice(2)]
          : acquisitionChannels
        // Primary-gated replacement acquisition must use the exact joint
        // payoff for ordinary ranking as well as explicit acquisition mode.
        // Missing joint evidence remains unpriced below; it must not fall
        // through to a different marginal objective.
        const replacementStartedAt = performance.now()
        const useJointReplacementPayoff = Boolean(jointOutcomeCovariance)
        const jointPayoffShadow = useJointReplacementPayoff
          ? buildJointPayoffShadow(encodingKey, acquisitionChannels, probeSeconds, 'anchored-replacement', terminalReference,primaryChannels) : undefined
        const jointGain = jointPayoffShadow
          ? (!payoffResolution||terminalContract&&!jointPayoffShadow.replayInputs.baselinePoints.length ? jointPayoffShadow.expectedRawGain : jointPayoffShadow.expectedMeaningfulGain)
          : undefined
        const marginalGain = jointGain===undefined&&!terminalContract&&!useJointReplacementPayoff&&replacement
          ? expectedGainWithMatchedOutputErrors(matchedOutputError, signedAcquisitionChannels, axes => replacement.expectedGain(axes)) : undefined
        const gain = jointGain ?? (marginalGain===undefined ? undefined : marginalGain * cap / scope.sourceRate)
        replacementUtilityMs += performance.now() - replacementStartedAt
        const perSecond = gain===undefined?undefined:terminalContract ? gain / probeSeconds :
          gain * (jointGain === undefined ? materialPayoffFactor : 1) * Math.exp(logFinish) / probeSeconds
        if(materialImprovementProbability!==undefined&&perSecond!==undefined)observeMaterialRate(replacementMaterialRates,perSecond)
        if(terminalContract)terminalEstimatedGain=gain
        if (gain!==undefined&&perSecond!==undefined&&perSecond > bestReplacementRate) {
          const choice = proposal()
          if (!useJointReplacementPayoff) replacementShadow = () => buildJointPayoffShadow(encodingKey, acquisitionChannels, probeSeconds, 'anchored-replacement', terminalReference,primaryChannels)
          bestReplacementRate = perSecond
          bestReplacement = { ...choice, gainPerSecond: perSecond, prediction: choice.prediction && {
            ...choice.prediction, recommendationAcquisition: { axes: terminalAxes!, utilityAxes:recommendationUtilityAxes(terminalReference), effortReference: terminalReference,
              incumbentKeys: terminalKeys!, expectedGainLower: gain, gainPerSecond: perSecond,
              ...(jointPayoffShadow ? { jointPayoffShadow } : {}),
              ...(jointPayoffAcquisition && jointGain === undefined
                ? { jointPayoffFallbackReason: conditionalUnavailableReason ?? fourAxisUnavailableReason ?? 'joint-payoff-unavailable' as const } : {}),
              ...(policy.concurrentAcquisition ? { channels: acquisitionChannels } : {}) },
          } }
        }
      }
    }
    // A supported quality vector already wins. Otherwise keep both rankings
    // until coverage and pricing determine the active phase.
    // A later quality winner takes priority. Otherwise the priced anchored
    // replacement precedes survival even when coverage remains incomplete.
    const pricedRecommendationSupersedesSurvival=Boolean(highTierAnchor&&bestReplacement&&pricedRecommendationForecasts>0)
    const pricedWinner=bestQualityGainPerSecond!==undefined||pricedRecommendationSupersedesSurvival
    const expectedProbeMs=nextActionSeconds!==undefined&&nextActionSeconds>0&&Number.isFinite(nextActionSeconds*1000)
      ? nextActionSeconds*1000 : undefined
    if(firstWindowEvidence && scope &&
      (!pricedWinner||policy.allowBoundedUnknownObservation===true&&expectedProbeMs===undefined)){
      const screeningStartedAt = performance.now()
      let censorMs:number|undefined
      const screeningCoordinate=()=>visitCoordinate??=current(candidate)
      if(expectedProbeMs!==undefined&&firstWindowEvidence.qualifiedHigh.has(encodingKey)&&
        policy.tuningWindowCosts?.isPending(encodingKey))verifiedHighContinuationPriced=true
      const slot=expectedProbeMs===undefined?'unpriced':'priced'
      for(const channel of firstWindowEvidence.channels){
        if(channel===firstWindowEvidence.continuation){
          if(!lowerOnly||expectedProbeMs===undefined||!policy.tuningWindowCosts?.isPending(encodingKey))continue
        }else if(channel===firstWindowEvidence.discovery&&lowerOnly)continue
        const prior=channel.ranking[slot]
        const known=channel.seen.get(encodingKey)
        const observed=known!==undefined
        // For unseen coordinates min(survival, logP) cannot exceed logP.
        // Only a strict loss in this very channel and price stratum is final;
        // known outcomes and equality must still use the original ranking.
        if(!observed&&prior&&logP<prior.logSurvivalProbability){
          screeningRateBoundOmissions++
          continue
        }
        screeningPredictionCalls++
        const predicted=channel.predict(known,key,screeningCoordinate)
        let survival:number|undefined
        if(typeof predicted==='object'){
          screeningFitGeneratorCalls++
          survival=yield* predicted
        }else survival=predicted
        if(survival===undefined||!Number.isFinite(survival))continue
        // Bound unobserved joint survival by the smaller marginal.
        const logSurvivalProbability=observed?survival:Math.min(survival,logP)
        // A strict posterior loser cannot win on cost, censor exposure or key.
        // Only winners and exact ties need those secondary comparisons.
        if(prior&&logSurvivalProbability<prior.logSurvivalProbability)continue
        const priorCost=prior?.nomination.expectedProbeMs
        if(expectedProbeMs===undefined && censorMs===undefined){
          screeningCensorLookups++
          censorMs=unpricedCensorTotals.get(key)??0
        }
        const priorCensorMs=prior?.censorMs
        const tie=prior&&expectedProbeMs!==undefined&&priorCost!==undefined&&expectedProbeMs!==priorCost
          ? expectedProbeMs<priorCost : prior&&expectedProbeMs===undefined&&censorMs!==undefined&&priorCensorMs!==undefined&&censorMs!==priorCensorMs
            ? censorMs<priorCensorMs : prior!==undefined&&encodingKey<prior.candidateKey
        if(!prior||logSurvivalProbability>prior.logSurvivalProbability||
          logSurvivalProbability===prior.logSurvivalProbability&&tie){
          let nomination:HierarchicalPrediction={point:candidate,coverageBootstrap:true,
            timingTrace:timingTrace()}
          if(nextActionSeconds!==undefined&&expectedProbeMs!==undefined){
            const choice=proposal()
            const headroom=Math.max(0,cap/scope.sourceRate-(terminalSelection!.bounds.at(-1)?.lower??0))
            const quote=terminalAcquisitionCeiling(headroom,logSurvivalProbability,nextActionSeconds,terminalEstimatedGain)
            nomination={...choice,coverageBootstrap:true,expectedProbeMs,terminalAcquisitionBound:quote,
              prediction:choice.prediction&&{...choice.prediction,probeWallMs:expectedProbeMs}}
          }
          channel.ranking[slot]={nomination,logSurvivalProbability,candidateKey:encodingKey,censorMs}
        }
      }
      screeningMs += performance.now() - screeningStartedAt
    }
    if (lookaheadEntry) lookaheadEntry.proposal = proposal
    if (boundedAxes && boundedCost !== undefined && net !== undefined && economicProbeSeconds !== undefined &&
        Number.isFinite(economicProbeSeconds) && economicProbeSeconds > 0 &&
        !optimStreamDispatchBudgetBlock(available, economicProbeSeconds * 1000)) {
      const nominated = policy.acquisitionNominations?.has(encodingKey)
      const leading = immediateActions.length < 2 || net > immediateActions[immediateActions.length - 1].net
      const laneLeader = encodingEffort && (!boundedLaneLeaders.has(key) || net > boundedLaneLeaders.get(key)!.net)
      if (nominated || leading || laneLeader) {
        const entry = { point: candidate, key, x: visitCoordinate ??= current(candidate), axes: boundedAxes, cost: boundedCost,
          net, seconds: economicProbeSeconds, proposal }
        if (nominated) nominatedLookahead.push(entry)
        if (laneLeader) boundedLaneLeaders.set(key, entry)
        if (leading) {
          immediateActions.push(entry)
          immediateActions.sort((a,b) => b.net - a.net)
          if (immediateActions.length > 2) immediateActions.pop()
        }
      }
    }
    if (net !== undefined && net > bestEligibleNet) {
      bestEligibleNet = net
      economicBest = { ...proposal(), gainPerSecond: net / economicProbeSeconds! }
    }
    // A priced proposal has already been ranked on the Bayesian objective.
    if (net !== undefined || observedHigh===false) continue
    // Screen predicted oversize; an uncertain mean-feasible proposal is
    // explicitly discovery rather than a certified safe coordinate.
    if (rate.mean > 0 || rate.sd === 0 && rate.mean === 0) {
      // A prediction is not a feasibility proof. In ordinary economic search
      // retain the most promising screened coordinate as a discovery fallback.
      // Admission and prefix-size evidence still protect actual execution.
      if (policy.economics && (!fallback || logP > fallbackProbability)) {
        fallbackProbability = logP
        fallback = { point: candidate,timingTrace:timingTrace() }
      }
      continue
    }
    // Optimistic additive Pareto regret is sensitive to improvements on
    // either axis, even on a flat P5 plateau or a narrow hypervolume sliver.
    // The nominal rectangle guides acquisition; only calibrated bounds certify.
    const corner = optimisticParetoPoint(logRateLower, qualityUpper, 0)
    const gap = hasIncumbent && corner ? paretoCoverGap(measuredFrontier, { x: corner.quality, y: corner.savings }) : 0
    const probeSeconds = logSeconds === undefined ? policy.recommendationAcquisition ? undefined : meanMeasuredSeconds : seconds
    const logGain = logCostAwareImprovement(hasIncumbent ? gap : 0, logP, logFinish, probeSeconds)
    const discovery = !hasIncumbent
    const probability = logP + logFinish
    const preferable = prefersAcquisition(
      { tier, logProbability: probability, logGain, burden: estimatedRate, seconds, preference: numeric },
      { tier: bestTier, logProbability: bestProbability, logGain: bestGain, burden: bestRate, seconds: bestSeconds, preference: bestCompression },
      discovery,
    )
    if (!preferable) continue
    bestTier = tier; bestProbability = probability; bestGain = logGain; bestRate = estimatedRate
    bestSeconds = seconds; bestCompression = numeric
    best = { ...proposal(), ...(hasIncumbent && probeSeconds !== undefined ? { gainPerSecond: Math.exp(logGain) } : {}) }
  }
  candidateTraversalMs = performance.now() - candidateLoopStartedAt
  if (policy.calibration && calibrationEligible && !filtered && hasIncumbent &&
    forecasts.length === forecastCount) {
    const gap = calibratedAdaptiveParetoGap(measuredFrontier.map(row => ({ quality: row.x, savings: row.y })), forecasts, policy.calibration.residual)
    if (gap !== undefined) {
      policy.onConvergenceBound?.(gap)
      if (gap <= policy.calibration.toleranceParetoPercent) return undefined
    }
  }
  if (economic) {
    const shortlist = [...new Set((boundedLookahead ? immediateActions :
      [...lookaheadBins.values()].flatMap(entries => entries.slice(0, 2)).concat([...cheapestByLane.values()])).concat(nominatedLookahead))]
    const initialCandidates = shortlist.length
    // Predict the number of action pairs affordable at the initial quadrature
    // resolution from the preceding actual workload. This is a work estimate,
    // not a pruning or stopping proof. Explicit numerical replay is unchanged.
    const previous = encodingEffort && !economic.lookaheadRefinement ? economic.previousLookahead : undefined
    const previousWork = previous ? previous.candidates * (previous.candidates - 1) * previous.fantasies : 0
    const priorPairFantasyMs = previous && previousWork > 0 ? previous.wallMs / previousWork : undefined
    const cheapestProbeMs = shortlist.reduce((min, row) => Math.min(min, row.seconds * 1000), Infinity)
    const estimatedWorkBudget = Math.min(cheapestProbeMs, Math.max(0, decisionDeadline - performance.now()))
    const capacity = priorPairFantasyMs !== undefined && priorPairFantasyMs > 0 && Number.isFinite(priorPairFantasyMs) &&
      Number.isFinite(estimatedWorkBudget) && estimatedWorkBudget > 0
      ? Math.max(2, Math.floor((1 + Math.sqrt(1 + 4 * estimatedWorkBudget / (priorPairFantasyMs * fantasyCount))) / 2))
      : undefined
    let removedCandidates = 0
    const trimToCapacity = () => {
      if (capacity === undefined || shortlist.length <= capacity) return
      const ranked = [...shortlist].sort((a,b) => b.net - a.net)
      const bestByLane = new Map<string, LookaheadCandidate>()
      for (const row of ranked) if (!bestByLane.has(row.key)) bestByLane.set(row.key, row)
      // Preserve the strongest immediate action, legal solver nominations
      // and lane diversity before spending capacity on repeated refinement.
      const preferred = [...new Set([ranked[0], ...ranked.filter(row => policy.acquisitionNominations?.has(candidateEncodingKey(row.point))),
        ...bestByLane.values(), ...ranked])].slice(0, capacity)
      removedCandidates += shortlist.length - preferred.length
      shortlist.splice(0, shortlist.length, ...preferred)
    }
    if (boundedLookahead && capacity !== undefined && capacity > shortlist.length) {
      const existing = new Set(shortlist)
      for (const row of boundedLaneLeaders.values()) if (!existing.has(row)) { shortlist.push(row); existing.add(row) }
    } else if (!budget && encodingEffort && capacity !== undefined && capacity > shortlist.length &&
        globalBest && globalBest.net > 0 && Number.isFinite(minimumFirstCost)) {
      const existing = new Set(shortlist)
      // A further anchor is useful only if its optimistic two-step value
      // can compete with the full-domain immediate leader.
      for (const entries of lookaheadBins.values()) {
        const extra = entries[2]
        if (extra && !existing.has(extra) && twoStepNetUpperBound(utilityUpper,
          Math.max(0, Math.min(utilityUpper, extra.net + extra.cost)), extra.cost, minimumFirstCost) > globalBest.net) {
          shortlist.push(extra)
          existing.add(extra)
        }
      }
    }
    // For a bounded horizon every possible pair in the retained set must
    // fit the available wall time. Keep the strongest immediate action and
    // admit other actions only while the two largest estimates fit.
    const pairMs = (entries: readonly LookaheadCandidate[]) => entries.map(row => row.seconds * 1000)
      .sort((a,b) => b - a).slice(0, 2).reduce((sum, ms) => sum + ms, 0)
    if (boundedLookahead && shortlist.length > 1) {
      const leader = immediateActions[0]
      const candidates = shortlist.filter(row => row !== leader).sort((a,b) => b.net - a.net)
      shortlist.length = 0
      if (leader) {
        shortlist.push(leader)
        for (const candidate of candidates)
          if (pairMs([...shortlist, candidate]) < decisionDeadline - performance.now()) shortlist.push(candidate)
      }
    }
    if (budget || !globalBest || globalBest.net > 0) trimToCapacity()
    // Across lanes the posterior marginals are independent. If every
    // immediate net value is nonpositive, independent second actions
    // cannot yield positive continuation after any first observation.
    // For a lane with omitted cost-admissible actions, conservatively
    // bound every first action in that lane using its max gain and min cost.
    // Cost >= remaining utility excludes either position in a positive sequence.
    if (!budget && globalBest && globalBest.net <= 0) {
      const unresolved = (entries: readonly LookaheadCandidate[]) => {
        const covered = new Map<string, number>()
        for (const entry of entries) covered.set(entry.key, (covered.get(entry.key) ?? 0) + 1)
        let omitted = 0, upper: number | undefined
        const lanes = new Set<string>()
        for (const [key, bound] of laneBounds) {
          const missing = bound.count - (covered.get(key) ?? 0)
          if (missing <= 0) continue
          omitted += missing
          // Perfect-information ceiling: sum the positive payoff bounds
          // of all other actions, excluding the first action itself.
          // The maximum adjusted first value permits a linear-time reduction.
          const value = Math.min(twoStepNetUpperBound(utilityUpper, bound.maxGain, bound.minCost, bound.minCost),
            bound.sumPositiveGain + bound.maxAdjustedNet)
          upper = Math.max(upper ?? -Infinity, value)
          // The analytic gain evaluation is approximate: retain a
          // conservative floating-point margin, not a numerical certificate.
          if (value >= -64 * Number.EPSILON * Math.max(1, utilityUpper)) lanes.add(key)
        }
        return { omitted, upper, lanes }
      }
      const initialCount = shortlist.length
      const initial = unresolved(shortlist)
      if ((strictCoverage || encodingEffort) && initial.lanes.size) {
        const existing = new Set(shortlist)
        for (const entries of lookaheadBins.values()) {
          const extra = entries[2]
          if (extra && initial.lanes.has(extra.key) && !existing.has(extra)) {
            shortlist.push(extra)
            existing.add(extra)
          }
        }
      }
      const expanded = shortlist.length - initialCount
      trimToCapacity()
      const final = unresolved(shortlist)
      shortlistCoverage = { status: final.omitted === 0 ? 'enumerated' : final.lanes.size ? 'unresolved-omissions' : 'bounded-omissions',
        omitted: final.omitted, expanded,
        maxOmittedLaneUpperBytes: final.upper, strictReplay: strictCoverage }
    }
    // A full-domain optional-continuation ceiling is valid before any
    // restricted numerical lookahead. Current decision time is sunk.
    const fullDomainUpper = encodingEffort && costAdmissibleActions > 0 &&
      Number.isFinite(minimumFirstCost) && minimumFirstCost > 0 && utilityUpper > 0
      ? twoStepNetUpperBound(utilityUpper, maximumFirstGain, minimumFirstCost,
        costAdmissibleActions === 1 ? utilityUpper : minimumFirstCost) : undefined
    const fullDomainStop = fullDomainUpper !== undefined &&
      fullDomainUpper < -64 * Number.EPSILON * Math.max(1, utilityUpper)
    if (!policy.coverageOnly && !fullDomainStop && shortlist.length > 1 && utilityScale > 0 && globalBest) {
      const began = performance.now()
      // Rebuild a fit only if its predictions were cached but its
      // cross-covariance is now needed for the shortlisted coordinates.
      for (const key of new Set(shortlist.map(row => row.key))) yield* fitFor(key)
      const covariance = (i: number, j: number, axis: number) => {
        const a = shortlist[i], b = shortlist[j]
        if (a.key !== b.key) return 0 // independent lane GPs conditional on fixed title priors
        const fit = fits.get(a.key)!
        const channel = [fit.rate, fit.quality, fit.mean, ...(includeBanding ? [fit.banding] : []), ...(encodingEffort ? [fit.encode] : [])][axis]
        if (channel) return channel.posteriorCovariance(a.x,b.x)
        // A missing channel has the existing weak prior kernel. Residual
        // widening is independent discrepancy, not extra cross-covariance.
        const scale = objectives[axis] === 'banding' ? 1 : 1 / Math.sqrt(12)
        return scale ** 2 * hierarchicalCovariance(a.x,b.x,{ shared: .5, bandwidth: 1 }, cache.forecastModel)
      }
      const previousSelectionMs = economic.previousSelectionMs
      const continuationDecisionCostBytes = encodingEffort && previousSelectionMs !== undefined &&
        Number.isFinite(previousSelectionMs) && previousSelectionMs > 0 && economicValue !== undefined
        ? economicValue * previousSelectionMs / 1000 : 0
      const actions = shortlist.map(row => ({ axes: row.axes, cost: row.cost / utilityScale,
        ...(encodingEffort ? { continuationCost: continuationDecisionCostBytes / utilityScale } : {}) }))
      // Positive immediate value already justifies continuing. When it
      // does not, resolve the sign of the two-step continuation using
      // nested refinement rather than a fixed 16-fantasy stopping test.
      // Numerical resolution is in utility units, not a quality gate.
      const explicitRefinement = economic.lookaheadRefinement && 'initialFantasyCount' in economic.lookaheadRefinement
        ? economic.lookaheadRefinement : undefined
      const refinementOptions = explicitRefinement
      let refinement: ParetoRefinementResult | undefined
      let values: ReturnType<typeof twoStepParetoValuesSteps> extends Generator<void, infer T, unknown> ? T | undefined : never
      let budgeted: NonNullable<OptimStreamEconomicAssessment['lookahead']>['budgeted']
      // Spend at most the predicted duration of the cheapest actual probe
      // on optional Hybrid lookahead; an explicit replay keeps its requested
      // numerical resolution. A deadline also reserves the predicted pair.
      const estimatedPairMs = boundedLookahead ? pairMs(shortlist) : 0
      const computeBudgetMs = encodingEffort && !explicitRefinement
        ? Math.min(...shortlist.map(row => row.seconds * 1000)) : undefined
      const computeDeadline = Math.min(decisionDeadline - estimatedPairMs,
        computeBudgetMs === undefined ? Infinity : began + computeBudgetMs)
      if (refinementOptions && (!boundedLookahead || encodingEffort)) {
        const steps = twoStepParetoRefinementSteps(evidence, actions, covariance, {
          ...refinementOptions, observationMode: 'first-survival-censored',
        }, stage => { refinement = stage })
        while (performance.now() < computeDeadline) {
          const step = steps.next()
          if (step.done) { refinement = step.value; break }
          yield
        }
        computationLimited = performance.now() >= computeDeadline
        steps.return(undefined as never)
        values = refinement?.values
      } else if (boundedLookahead || computeBudgetMs !== undefined) {
        const steps = twoStepParetoValuesSteps(evidence, actions, covariance, fantasyCount)
        while (performance.now() < computeDeadline) {
          const step = steps.next()
          if (step.done) {
            if (performance.now() < computeDeadline) values = step.value
            break
          }
          yield
        }
        computationLimited = !values
        steps.return(undefined as never)
      } else values = yield* twoStepParetoValuesSteps(evidence, actions, covariance, fantasyCount)
      if (boundedLookahead) budgeted = { status: values ? 'completed' : 'insufficient-time',
        remainingMs: Math.max(0, decisionDeadline - performance.now()), estimatedPairMs }
      let selectedContinuation = 0, selectedImmediate = globalBest.net
      for (let i = 0; values && i < shortlist.length; i++) {
        const entry = shortlist[i], value = values[i]
        // The first-step value was integrated on the full catalogue already.
        // Add only the conditional option value; retain the exact baseline.
        const continuation = value.continuation * utilityScale
        const net = entry.net + continuation
        if (net > globalBest.net) {
          selectedImmediate = entry.net
          selectedContinuation = continuation
          globalBest = { point: entry.point, gain: net + entry.cost, cost: entry.cost, net, gainIsUpperBound: false }
          if (entry.proposal) {
            bestEligibleNet = net
            economicBest = { ...entry.proposal(), point: entry.point, gainPerSecond: net / entry.seconds }
          }
        }
      }
      lookahead = { horizon: 2, candidates: shortlist.length, fantasies: refinement?.fantasyCount ?? (values ? fantasyCount : 0),
        continuationNetBytes: selectedContinuation, oneStepNetBytes: selectedImmediate,
        wallMs: performance.now() - began, restricted: true,
        ...(encodingEffort ? { allocation: { initialCandidates, addedCandidates: Math.max(0, shortlist.length - initialCandidates),
          nominationCount: policy.acquisitionNominations?.size ?? 0, computeBudgetMs, candidateCapacity: capacity,
          removedCandidates, computationLimited, continuationDecisionCostBytes } } : {}),
        ...(budgeted ? { budgeted } : {}),
        ...(refinement ? { refinement: { status: refinement.status, history: refinement.history,
          rankingStable: refinement.rankingStable, optimalityCertified: refinement.optimalityCertified,
          absoluteTolerance: refinementOptions!.absoluteTolerance,
          basis: explicitRefinement ? 'explicit-replay' : 'probe-cost-relative' } } : {}) }
    }
    const completeForecast = resolvedTrajectory && evidence.length > 0 && !unknownCost && !missingEncodeEffortObservations &&
      economicForecastCount === forecastCount && globalBest !== undefined
    // With fixed forecast costs, even perfect subsequent information cannot
    // add more than the remaining utility after the first measurement. The
    // shared optional-continuation bound uses the maximum affordable first
    // expected gain and the minimum cost across that entire action set.
    // If only one cost-admissible action exists, all other actions cost at
    // least the entire remaining volume and cannot be useful continuations.
    const minimumContinuationCost = costAdmissibleActions === 1 ? utilityUpper : minimumFirstCost
    const boundedContinuation = budget && completeForecast && costAdmissibleActions > 0 &&
      Number.isFinite(minimumFirstCost) && minimumFirstCost > 0 && Number.isFinite(utilityUpper) && utilityUpper > 0
      ? { remainingUtilityBytes: utilityUpper, maximumFirstGainBytes: maximumFirstGain,
        minimumFirstCostBytes: minimumFirstCost, minimumContinuationCostBytes: minimumContinuationCost,
        upperNetBytes: twoStepNetUpperBound(utilityUpper, maximumFirstGain, minimumFirstCost, minimumContinuationCost),
        costAdmissibleActions }
      : undefined
    const boundedStop = boundedContinuation !== undefined &&
      boundedContinuation.upperNetBytes < -64 * Number.EPSILON * Math.max(1, utilityUpper)
    const complete = completeForecast && (!budget || costAdmissibleActions === 0 || boundedStop)
    // A refined but unresolved sign cannot authorize economic
    // stopping. A supported negative sign is still only a restricted,
    // model-based two-step estimate, not a global convergence certificate.
    const refinementBlocksStop = !fullDomainStop && (lookahead?.refinement !== undefined &&
      lookahead.refinement.status !== 'stop-supported' || encodingEffort && computationLimited)
    const coverageBlocksStop = !fullDomainStop && (strictCoverage || encodingEffort && !budget) &&
      (!shortlistCoverage || shortlistCoverage.status === 'unresolved-omissions')
    const canStop = policy.activateStopping === true && complete && economicValue !== undefined && economicValue > 0 &&
      globalBest!.net <= 0 && !refinementBlocksStop && !coverageBlocksStop
    const assessment: OptimStreamEconomicAssessment = {
      status: canStop ? 'economical-to-stop' : !evidence.length ? 'insufficient-evidence' :
        globalBest && globalBest.net > 0 ? 'benefit-exceeds-cost' :
          unknownCost ? 'unknown-probe-cost' :
            completeForecast ? 'continuation-value-unresolved' : 'incomplete-evidence',
      terminalObjectives: objectives,
      ...(encodingEffort ? { missingEncodeEffortObservations,
        stopEvidence: { completeForecast, refinementBlocksStop, coverageBlocksStop,
          fullDomainUpperNetBytes: fullDomainUpper, previousSelectionMs: economic.previousSelectionMs } } : {}),
      bytesPerComputeSecond: economicValue,
      valuationBasis: economic.bytesPerComputeSecond === undefined ? 'observed-opportunity-cost' : 'configured',
      observedForecasts: economic.observedForecasts, observedResiduals: economic.observedResiduals,
      forecastCoverage: { resolvedTrajectory, priced: economicForecastCount, total: reportedForecastCount },
      boundedContinuation,
      maximumQualityUpper, maximumQualityCoordinate, maximumQualityForecast,
      qualityBlockingCount, qualityBlockingCoordinate, qualityBlockingBounds,
      expectedAdditionalUtilityBytes: globalBest?.gainIsUpperBound ? undefined : globalBest?.gain,
      gainIsUpperBound: globalBest?.gainIsUpperBound, optimisticAdditionalBytes: globalBest?.gainIsUpperBound ? globalBest.gain : undefined,
      probeCostBytes: globalBest?.cost,
      objectiveTiming: { ...linearTiming(), fittingMs, predictionMs, utilityMs, cachedPredictions, freshPredictions, cachedChannels, freshChannels,
        ...(encodingEffort ? { cachedFits, freshFits } : {}) },
      netValueBytes: globalBest?.net, valueOfInformationCoordinate: globalBest?.point, lookahead, shortlistCoverage,
    }
    policy.onEconomicAssessment?.(assessment)
    if (canStop) {
      // Legacy receipt field names denote the first-step gain plus estimated
      // conditional continuation net value, paired with first-probe cost,
      // not separate extrema or a calibrated quality certificate.
      policy.onEconomicStop?.(boundedStop || fullDomainStop ? {
        optimisticAdditionalBytes: Math.max(0, minimumFirstCost + (boundedStop ? boundedContinuation!.upperNetBytes : fullDomainUpper!)),
        minimumEstimatedProbeCostBytes: minimumFirstCost,
      } : { optimisticAdditionalBytes: globalBest!.gain,
        minimumEstimatedProbeCostBytes: globalBest!.cost })
      return undefined
    }
    if (economicBest) return economicBest
  }
  if (policy.recommendationAcquisition) {
    // Nominal residual-widened coverage is an experimental transition rule,
    // not an independently calibrated or economic convergence certificate.
    // Recompute on every decision: a new frontier or widened miss can reopen
    // quality discovery. Restricted seeding never establishes global coverage.
    const missingMeasuredQuality = recommendationEvidence.filter(point =>
      (point.stratifiedPanelEvidence!==undefined || recommendationVideoRate(point) < cap) && !recommendationQuality(point, recommendationBasis)).length
    const full = resolvedTrajectory && !policy.coverageOnly && missingMeasuredQuality === 0 && qualityForecasts === forecastCount
    const covered = Boolean(jointQuality && decisionRecommendationPoints.length && full && qualityBlockers === 0)
    const terminalActive = terminalContract
    const recommendationPhaseEligible = Boolean(highTierAnchor &&
      bestQualityGainPerSecond === undefined &&
      (covered || pricedRecommendationForecasts > 0))
    // Coverage is a statement about unresolved quality space, not an action
    // admission gate. Only supported full-domain coverage may activate the
    // anchored four-axis replacement geometry above. Until then, keep quality
    // discovery active and never compare a two-dimensional quality area with a
    // four-dimensional recommendation volume.
    const qualityCompletion = covered && (!terminalActive || highTierAnchor && bestQualityGainPerSecond===undefined)
      ? 'supported' as const : 'incomplete' as const
    const recommendationChoice = (terminalActive ? recommendationPhaseEligible : covered) ? bestReplacement : undefined
    const qualityChoice = (!recommendationPhaseEligible && (!covered || terminalActive)) &&
      (terminalActive ? bestQualityGainPerSecond !== undefined : bestQualityRate > 0) ? bestQuality : undefined
    // Terminal quality discovery has lexicographic priority when its joint
    // high-admission/meaningful-improvement quote is identified. A lower-role
    // replacement bound must not eclipse that supported quality action.
    // Compare like timing support within each exact survival stratum. With
    // mixed support an unknown cost cannot win or lose a cost comparison;
    // use the stable identity between the two representatives.
    const ranking=(recommendationPhaseEligible?firstWindowEvidence?.recommendation:firstWindowEvidence?.discovery)?.ranking
    const pricedSurvival=ranking?.priced,unpricedSurvival=ranking?.unpriced
    const ordinarySurvival=!pricedSurvival?unpricedSurvival:!unpricedSurvival?pricedSurvival:
      pricedSurvival.logSurvivalProbability>unpricedSurvival.logSurvivalProbability||
      pricedSurvival.logSurvivalProbability===unpricedSurvival.logSurvivalProbability&&
        pricedSurvival.candidateKey<unpricedSurvival.candidateKey?pricedSurvival:unpricedSurvival
    const saverContinuation=!recommendationPhaseEligible?firstWindowEvidence?.continuation?.ranking.priced:undefined
    // Without a qualified lower continuation retain the original ranking.
    // A speculative priced high-tail representative that lost to an unpriced
    // high nomination is not the actionable high-tier choice. It must not veto
    // the known priced lower continuation. Protect actual priced high support
    // as well as any priced high representative that wins the ordinary ranking.
    const survivalChoice=(saverContinuation&&(!pricedSurvival||ordinarySurvival!==pricedSurvival)
      ? verifiedHighContinuationPriced&&pricedSurvival?pricedSurvival:saverContinuation
      : ordinarySurvival)?.nomination
    let chosen = !recommendationPhaseEligible && qualityChoice
      ? qualityChoice : recommendationChoice ?? qualityChoice ?? survivalChoice ??
        (recommendationPhaseEligible ? best ?? fallback : bestQuality ?? best ?? fallback)
    if (terminalActive && !recommendationChoice && !qualityChoice) {
      const unresolved = survivalChoice ?? best ?? fallback ?? pendingCoverage
      chosen = unresolved && { ...unresolved, gainPerSecond: undefined }
    }
    // If the gated numerical model has no positive priced action, keep the
    // existing unresolved cold nomination, never its ungated expected gain.
    if(firstAdmissibleDiscovery&&!qualityChoice&&!recommendationChoice&&!chosen?.terminalAcquisitionBound){
      // A zero quadrature estimate is not a coverage certificate or a
      // reason to choose the first zero-valued coordinate in catalogue order.
      const unresolved=chosen??best??fallback??bestQuality
      chosen=unresolved&&{...unresolved,gainPerSecond:undefined}
    }
    const recommendationPhaseActive = Boolean(!qualityChoice &&
      (recommendationPhaseEligible || (covered && replacement)))
    const valuationPhase = recommendationPhaseActive ? 'recommendation-search' : 'quality-discovery'
    const valuationReference = recommendationPhaseActive ? (terminalContract?terminalSelection!.effortReference:replacement?.effortReference) : undefined
    const valuation = firstAdmissibleDiscovery?undefined:estimateTitleMarginalUtilityRate(policy.marginalUtilityReceipts ?? [], policy.marginalUtilityHistory ?? [], valuationPhase, valuationReference)
    const boundaryActions=firstAdmissibleDiscovery&&!qualityChoice?[...boundaryNominations.values()]:[]
    // A projected Pareto coverage preference is not a material economic
    // improvement. Use declared quality/size margins when available; no
    // acquisition-cost materiality is inferred from output encode effort.
    const rateMargin=minimumMeaningfulSavings===undefined||!payoffResolution?0:
      minimumMeaningfulSavings/payoffResolution.sourceDurationSeconds
    const margins=[payoffResolution?.qualityMean??0,payoffResolution?.qualityP5??0,rateMargin]
    const nondominated=boundaryActions.filter(action=>!boundaryActions.some(other=>other!==action&&
      other.vector.every((value,i)=>value<=action.vector[i])&&other.vector.slice(0,3).some((value,i)=>
        value<action.vector[i]&&action.vector[i]-value>=margins[i])))
      .sort((a,b)=>a.candidateKey<b.candidateKey?-1:a.candidateKey>b.candidateKey?1:0)
    const terminalQualityPhase=terminalActive&&!recommendationPhaseEligible
    const chosenQualityRate=chosen?.prediction?.qualityDiscoveryAcquisition?.qualityGainPerSecond
    const pricedNomination=terminalQualityPhase
      ? chosenQualityRate!==undefined && (compareQualityAnchorValues(chosenQualityRate,[0,0,0])??0)>0
      : Number.isFinite(chosen?.gainPerSecond)&&chosen!.gainPerSecond!>0
    // Pending coverage is only a fallback; it must not outrank any supported
    // nomination or the best unpriced log-survival nomination.
    const pendingChoice=!chosen&&pendingCoverage?pendingCoverage:undefined
    const unresolvedPrediction=unpricedSurvival?.nomination
    const unresolvedTiming=policy.allowBoundedUnknownObservation===true&&policy.tuningWindowCosts&&Number.isFinite(decisionDeadline)&&
      unresolvedPrediction&&unresolvedPrediction.expectedProbeMs===undefined&&unresolvedPrediction.point
        ?{kind:'unresolved-timing' as const,candidateKey:candidateEncodingKey(unresolvedPrediction.point)}:undefined
    if(pendingChoice||nondominated.length||pricedNomination&&unresolvedTiming){
      type ColdAction = BoundaryNomination | {kind:'coverage-probe'|'probe';candidateKey?:string;costSeconds?:number;dispatchReservationSeconds?:number;gainPerSecond?:number;logGainPerSecond?:number;qualityGainPerSecond?:QualityAnchorValue}
      const coverage:ColdAction|undefined=pendingChoice?.expectedProbeMs!==undefined
        ?{kind:'coverage-probe',costSeconds:pendingChoice.expectedProbeMs/1000}:undefined
      const priced:ColdAction|undefined=chosen&&pricedNomination&&Number.isFinite(chosen.expectedProbeMs)&&chosen.expectedProbeMs!>0
        ?{kind:'probe',candidateKey:candidateEncodingKey(chosen.point),costSeconds:chosen.expectedProbeMs!/1000,
          dispatchReservationSeconds:(chosen.prediction?.probeWallMs??chosen.expectedProbeMs!)/1000*(chosen.timingTrace?.qualifiedSupport?.upperMultiplier??1),
          gainPerSecond:chosen.gainPerSecond,
          ...(terminalQualityPhase&&chosenQualityRate?{qualityGainPerSecond:chosenQualityRate}:{})}:undefined
      const ordinary=priced??(firstAdmissibleDiscovery&&chosen&&Number.isFinite(chosen.expectedProbeMs)&&chosen.expectedProbeMs!>0
        ?{kind:'probe' as const,candidateKey:candidateEncodingKey(chosen.point),costSeconds:chosen.expectedProbeMs!/1000}:undefined)
      const selected=selectRecommendationAction<ColdAction>({probe:ordinary,cold:[...nondominated,...(coverage?[coverage]:[])],
        ...(unresolvedTiming?{unresolvedTiming,allowUnpricedObservation:true}:{}),
        ...(terminalQualityPhase?{phase:'quality-discovery' as const}:{}),
        remainingSeconds:Math.max(0,(decisionDeadline-performance.now())/1000)})
      if(selected?.kind==='boundary-probe'){
        const {kind,proposal,...quote}=selected
        selectedBoundary=quote
        chosen=proposal
      }else if(selected?.kind==='unresolved-timing'&&unresolvedPrediction?.point){
        chosen={...unresolvedPrediction,boundedUnknownTiming:{
          protectedAction:selected.protectedAction as NonNullable<HierarchicalPrediction['boundedUnknownTiming']>['protectedAction'],
        }}
      }else if(coverage&&selected===coverage)chosen=pendingChoice
    }
    // A caller wall budget is not missing evidence. A completed unrestricted
    // census may supply model headroom to the all-action coordinator; a
    // partial census, the legacy direct stop and statistical coverage retain
    // their own separate checks.
    const remainingUtility = covered && replacement && scope && fullProbeDomain && (!budget || policy.jointActionAcquisition)
      ? Math.max(0, (1 - replacement.baseline) * cap / scope.sourceRate) : undefined
    // Marginal valuation is an observed receipt diagnostic only. It is not an
    // action-eligibility threshold or an economic stopping proof.
    if (!useJointPayoff && chosen?.prediction) {
      const started = performance.now()
      if (chosen === bestQuality && chosen.prediction.qualityDiscoveryAcquisition) {
        const receipt = qualityShadow?.()
        if (receipt) chosen.prediction.qualityDiscoveryAcquisition.jointPayoffShadow = receipt
        discoveryUtilityMs += performance.now() - started
      } else if (chosen === bestReplacement && chosen.prediction.recommendationAcquisition) {
        const receipt = replacementShadow?.()
        if (receipt) chosen.prediction.recommendationAcquisition.jointPayoffShadow = receipt
        replacementUtilityMs += performance.now() - started
      }
    }
    const wallMs = performance.now() - objectiveStartedAt
    const measuredUtilityMs = utilityMs + discoveryUtilityMs + replacementUtilityMs
    const measuredSubsetGap = terminalContract?terminalSelection!.bounds.at(-1)?.gap:replacement?.bounds?.at(-1)?.gap
    const measuredUtility = terminalContract?(terminalSelection!.bounds.at(-1)?.lower??0):replacement?.baseline
    const stability = {
      ...(measuredUtility===undefined ? {} : { measuredUtility }),
      ...(measuredSubsetGap===undefined ? {} : { measuredSubsetGap }),
      ...(measuredSubsetGap===undefined ? {} : { posteriorRegretUpper: measuredSubsetGap }),
      posteriorRegretScope: measuredSubsetGap === undefined ? 'unavailable' as const : 'measured-subset' as const,
      unresolvedCandidates: Math.max(0, policy.coverageOnly ? reportedForecastCount-candidatesVisited : forecastCount-candidateIdentityCount),
      qualityBlockers,
      fullDomain: fullProbeDomain,
      jointOutcomeModel: {
        axes: jointOutcomeAxes,
        covarianceAxes: jointOutcomeCovariance?.axes ?? [],
        observations: jointOutcomeRows.length,
        pairedEffortObservations,
        missingEffortObservations,
        covarianceAvailable: Boolean(jointOutcomeCovariance),
        ...(fourAxisUnavailableReason ? { fourAxisUnavailableReason } : {}),
        ...(conditionalUnavailableReason ? { conditionalUnavailableReason } : {}),
        ...(jointOutcomeFit?.status === 'available' && jointOutcomeFit.conditional ? {conditionalEvidence:jointOutcomeFit.conditional} : {}),
        ...(jointOutcomeCovariance ? { covariance: jointOutcomeCovariance.covariance } : {}),
      },
      status: full && qualityBlockers===0 ? 'model-covered' as const : 'unresolved' as const,
    }
    policy.onRecommendationPhase?.({
      objectiveTiming: { ...linearTiming(), wallMs, fittingMs, predictionMs, utilityMs: measuredUtilityMs,
        economicUtilityMs: utilityMs, discoveryUtilityMs, replacementUtilityMs,
        unattributedMs: Math.max(0, wallMs - fittingMs - predictionMs - measuredUtilityMs),
        candidateTraversalMs, screeningMs, replacementPayoffEvaluations,replacementSkippedAfterQualityWinner,
        candidatesVisited, freshPredictions, cachedPredictions, freshChannels, cachedChannels, freshFits, cachedFits,
        timingFamilyLookups, screeningCensorLookups, screeningPredictionCalls, screeningRateBoundOmissions, screeningFitGeneratorCalls,
        jointPayoffScopeRequests, jointPayoffScopePreparations:preparedPayoffs.size,
        ...(deferredForecasts ? { deferredForecasts } : {}) },
      ...(valuation ? { marginalValuation: { ...valuation, effortReference: valuationReference, phase: valuationPhase } } : {}),
      phase: recommendationPhaseActive ? 'recommendation-search' : anchoredDomain ? 'quality-discovery' : 'fallback',
      ...(remainingUtility === undefined ? {} : { remainingUtility }),
      coverage: !jointQuality ? 'unavailable' : !full ? 'incomplete' : covered ? 'model-covered' : 'model-uncovered',
      qualityCompletion,
      ...(firstAdmissibleDiscovery?{firstAdmissibleDiscovery:firstAdmissionPricing}:{}),
      ...(selectedBoundary?{boundaryCoverage:selectedBoundary}:{}),
      forecasts: qualityForecasts, blocking: qualityBlockers, total: reportedForecastCount, missingMeasuredQuality,
      probePricing: { priced: pricedRecommendationForecasts, total: reportedForecastCount,
        ...(Number.isFinite(minimumRecommendationProbeSeconds)?{minimumCostSeconds:minimumRecommendationProbeSeconds}:{}),
        ...(policy.concurrentAcquisition ? { devices: [...concurrentDevicePrices.values()] } : {}) },
      optimalityCertified: false,
      recommendationStability: stability,
    })
    const rates=recommendationPhaseActive?replacementMaterialRates:qualityMaterialRates
    const exploration=rates.priced?{
      candidatesEvaluated:candidatesVisited,positiveGainFraction:rates.positive/rates.priced,
      largestExpectedGainPerSecond:rates.largest,
    }:undefined
    const coldUnpricedAlternativeCount = !qualityChoice && !recommendationChoice && chosen &&
      chosen.expectedProbeMs === undefined &&
      coldUnpricedAlternativeKeys.size >= 2 ? 2 as const : undefined
    const explorationOnly=resolution&&chosen?.prediction?.materialImprovementProbability===0&&
      !(Number.isFinite(chosen.gainPerSecond)&&(chosen.gainPerSecond??0)>0)
    return chosen&&{...chosen,...(exploration?{exploration}:{}),
      ...(coldUnpricedAlternativeCount===2?{coldUnpricedAlternativeCount}:{}),
      ...(explorationOnly?{prediction:{...chosen.prediction!,explorationOnly:true}}:{})}
  }
  return best ?? fallback
}


/** Model-based economic abstention, not a confidence certificate.
 * Value additional storage at equal or better sampled P5. Give hypothetical
 * candidates free final encoding (optimistic); compare to the cheapest
 * predicted next probe. Preserve search if higher fidelity is possible or
 * any potentially feasible probe has unknown cost. All quantities are bytes. */
/** Estimate the opportunity cost of another probe from actual compatible
 * observations, never a fabricated currency or percentage threshold. Use
 * each title's highest-quality positive-saving timed observation, then
 * the median title productivity; the current file is the cold-start title.
 * Historical timing includes scoring overhead and is a conservative proxy. */
function observedComputeOpportunity(measured: readonly MeasuredCandidate[],
  history: readonly OptimStreamTransferObservation[], cap: number): number | undefined {
  const leaders = new Map<string, { quality: number; productivity: number }>()
  const add = (source: string, quality: number, savingsRate: number, secondsPerSecond: number) => {
    const productivity = savingsRate / secondsPerSecond
    if (!Number.isFinite(quality) || quality < 0 || quality > 100 ||
        !(Number.isFinite(productivity) && productivity > 0 && secondsPerSecond > 0)) return
    const old = leaders.get(source)
    if (!old || quality > old.quality || quality === old.quality && productivity > old.productivity)
      leaders.set(source, { quality, productivity })
  }
  for (const row of measured) if (row.encodingDurationMs !== undefined)
    add('', row.vmafP5, cap - row.outputBytes / row.sampledDurationSeconds,
      row.encodingDurationMs / 1000 / row.sampledDurationSeconds)
  for (const row of history) if (!row.censored && row.p5 !== undefined && row.probeSecondsPerSampleSecond !== undefined)
    add(row.sourceSha256, row.p5, cap * row.sourceRateRatio * (1 - row.rateRatio), row.probeSecondsPerSampleSecond)
  const values = [...leaders.values()].map(row => row.productivity).sort((a,b) => a-b)
  if (values.length) return (values[Math.floor(values.length / 2)] + values[Math.floor((values.length - 1) / 2)]) / 2
}

/** Actual encoding seconds per media second, excluding search/scoring time. */
function measuredEncodeEffort(row: MeasuredCandidate): number | undefined {
  const effort = recommendationEncodeEffort(row)
  return Number.isFinite(effort) && effort > 0 ? effort : undefined
}

/** Normalized measured Pareto utility: savings, P5, mean, legacy-only CAMBI,
 * and the strategy's optional terminal encode effort. The size cap is a
 * hard constraint; no forecast qualifies output. */
function economicEvidence(measured: readonly MeasuredCandidate[], cap: number, objectives: OptimStreamTerminalObjectives): number[][] {
  const evidence = measured.flatMap(row => {
    const rate = row.outputBytes / row.sampledDurationSeconds
    if (!(rate > 0 && rate < cap && Number.isFinite(row.vmafP5) && row.vmafP5 >= 0 && row.vmafP5 <= 100 &&
        Number.isFinite(row.vmafMean) && row.vmafMean >= 0 && row.vmafMean <= 100 &&
        (!hasOptimStreamObjective(objectives, 'banding') || Number.isFinite(row.cambiMean) && row.cambiMean >= 0))) return []
    const utility = [1 - rate / cap, row.vmafP5 / 100, row.vmafMean / 100]
    if (hasOptimStreamObjective(objectives, 'banding')) utility.push(1 / (1 + row.cambiMean))
    if (hasOptimStreamObjective(objectives, 'encode-effort')) {
      const effort = measuredEncodeEffort(row)
      if (effort === undefined) return []
      utility.push(1 / (1 + effort))
    }
    return [utility]
  })
  return evidence.filter((row, i) => !evidence.some((other, j) => i !== j &&
    other.every((v, k) => v >= row[k]) && (j < i || other.some((v, k) => v > row[k]))))
}

type ParetoPoint = { quality: number; savings: number }

function optimisticParetoPoint(logRateLower: number, qualityUpper: number, residual: number): ParetoPoint | undefined {
  if (logRateLower - residual > 0) return undefined
  return { quality: Math.min(1, qualityUpper + residual),
    savings: 1 - Math.exp(logRateLower - residual) }
}

/** Uniform additive epsilon-cover in normalized sampled P5 and retained-video
 * savings. The same measured point must cover both axes of each optimistic
 * corner. Thus peak fidelity alone, or a tiny hypervolume, cannot hide a
 * missing tradeoff. Also bound the total missing dominated hypervolume.
 * Both are normalized to the unit square; the stopping statistic is their max.
 * The envelope must be calibrated over the full domain. */
export function calibratedAdaptiveParetoGap(frontier: readonly ParetoPoint[],
  forecasts: readonly OptimStreamAdaptiveForecast[], residual: number): number | undefined {
  if (!frontier.length || !Number.isFinite(residual) || residual < 0 ||
      frontier.some(row => ![row.quality, row.savings].every(value => Number.isFinite(value) && value >= 0 && value <= 1))) return
  const measured = frontier.map(row => ({ x: row.quality, y: row.savings }))
  const corners: { x: number; y: number }[] = []
  for (const row of forecasts) {
    if (![row.logRateLower, row.logRateUpper, row.qualityUpper].every(Number.isFinite) ||
        row.logRateLower > row.logRateUpper || row.qualityUpper < 0 || row.qualityUpper > 1) return
    const corner = optimisticParetoPoint(row.logRateLower, row.qualityUpper, residual)
    if (corner) corners.push({ x: corner.quality, y: corner.savings })
  }
  const result = normalizedParetoGap(measured, corners)
  return result === undefined ? undefined : 100 * result.gap
}

/** Seek improvements to the quality/savings frontier per observed second of search.
 * Candidate selection does not approve output; measured size and quality still
 * control final ranking, validation, and publication.
 */
export function* optimStreamObjectiveSteps(
  catalogue: readonly CandidateEncodingParameters[],
  pending: readonly CandidateEncodingParameters[],
  attempted: readonly CandidateEncodingParameters[],
  measured: readonly Observation[],
  byteRateCap?: number,
  budget?: OptimStreamTimeBudget,
  firstProbe = attempted.length === 0,
  posteriorCache = createOptimStreamPosteriorCache(),
  sizeLowerBounds: readonly OptimStreamSizeLowerBound[] = [],
  feasibilityPolicy?: OptimStreamFeasibilityPolicy,
  catalogueQualityRange?: OptimStreamCatalogueQualityRange,
  catalogueCensus?: OptimStreamCatalogueCensus,
): Generator<void, HierarchicalPrediction | undefined> {
  // Exhausting new coordinates does not exhaust the joint action domain.
  // The coordinator still needs the frozen measured utility and coverage.
  if ((!pending.length && !feasibilityPolicy?.jointActionAcquisition) || budget && !(budget.remainingMs > 0)) return undefined
  const decisionDeadline = budget ? performance.now() + budget.remainingMs : Infinity
  // Keep hardware quality discovery ahead of software until a complete,
  // actually admitted high-tier hardware measurement establishes the quality
  // anchor. Partial and ineligible hardware observations do not establish it.
  // Once anchored, retain the full pending set for the equal-axis tradeoff.
  const hardwareDiscoveryPending = pending.some(point => point.gpuId !== undefined &&
    availableOptimStreamProbeMs(point, budget) > 0)
  const hardwareQualityDiscovery = feasibilityPolicy?.recommendationAcquisition === true &&
    feasibilityPolicy.recommendationTier !== undefined
  const hasHardwareQualityAnchor = measured.some(row => row.point.gpuId !== undefined &&
    isComparableOptimStreamObservation(row.point) && feasibilityPolicy?.recommendationTier?.(row.point) === 'high')
  const hardwareOnly = hardwareQualityDiscovery && hardwareDiscoveryPending && !hasHardwareQualityAnchor
  const candidates = hardwareOnly ? pending.filter(point => point.gpuId !== undefined) : pending
  if (catalogueCensus && (catalogueCensus.catalogue !== catalogue || catalogueCensus.membership.length !== catalogue.length))
    throw new Error('OptimStream catalogue census belongs to another enumeration')
  let range: OptimStreamCatalogueQualityRange
  if (catalogueQualityRange !== undefined) range = catalogueQualityRange
  else {
    const computedRange = new Map<string, [number, number]>()
    for (const p of catalogue) {
      yield
      includeOptimStreamCatalogueQualityRange(computedRange, p)
    }
    range = computedRange
  }
  const numericCoordinate = (point: CandidateEncodingParameters) => {
    const [min, max] = range.get(point.encoder)!
    return max === min ? 0.5 : (point.quality - min) / (max - min)
  }
  const coordinateControls = createOptimStreamCoordinateControlCache()
  const coordinate = (point: CandidateEncodingParameters, sourceReferenceRate = feasibilityPolicy?.recommendationSource?.sourceRate ?? byteRateCap): Coordinate => {
    const logTargetRate = normalizedTargetLogRate(point, sourceReferenceRate)
    return { point, numeric: numericCoordinate(point), ...(logTargetRate === undefined ? {} : { logTargetRate }),
      categorical: [point.encoder, point.gpuId, point.preset, point.measuredBitDepth, point.measuredRateControlMode],
      controls: coordinateControls(point.measuredEncoderControl) }
  }
  // The production policy uses one hierarchical posterior. Keep the
  // original objective only for explicit comparison/replay callers.
  if (feasibilityPolicy && byteRateCap !== undefined && Number.isFinite(byteRateCap) && byteRateCap > 0) {
    const history = feasibilityPolicy.history.filter(row => range.has(row.point.encoder) &&
      Number.isFinite(row.rateRatio) && row.rateRatio > 0 && Number.isFinite(row.sourceRateRatio) && row.sourceRateRatio > 0)
    const bounds = sizeLowerBounds.filter(row => range.has(row.encoder) && optimStreamSizeLowerBoundRate(row) !== undefined)
    const fullForecastDomain = !feasibilityPolicy.coverageOnly && Boolean(feasibilityPolicy.calibration || feasibilityPolicy.onForecast || feasibilityPolicy.economics)
    // Direct objective/replay callers derive membership once through the same
    // census owner; production already supplied it. No second forecast filter
    // or key-set reconstruction is needed by hierarchical acquisition.
    if (!catalogueCensus) {
      const census = createOptimStreamCatalogueCensus(catalogue)
      for (const point of pending) {
        yield
        census.includePending(point, candidateEncodingKey(point))
      }
      const resolved = new Set(feasibilityPolicy.resolvedCoordinateKeys ?? measured.map(row => candidateEncodingKey(row.point)))
      for (const row of bounds) if (optimStreamSizeLowerBoundExceedsCap(row, byteRateCap)) resolved.add(candidateEncodingKey(row))
      if (fullForecastDomain) for (let ordinal=0;ordinal<catalogue.length;ordinal++) {
        yield
        const key = candidateEncodingKey(catalogue[ordinal])
        census.mark(ordinal, key, false, !resolved.has(key) && !feasibilityPolicy.unsupportedKeys?.has(key))
      }
      catalogueCensus = census.finish(attempted.every(point => {
        const key = candidateEncodingKey(point)
        return resolved.has(key) || Boolean(feasibilityPolicy.unsupportedKeys?.has(key))
      }))
    }
    // Trajectory completeness is independent of the operational time budget.
    const resolvedTrajectory = !feasibilityPolicy.coverageOnly && catalogueCensus.resolvedTrajectory
    return yield* hierarchicalObjectiveSteps(candidates, measured, bounds, coordinate, numericCoordinate, history, byteRateCap, budget,
      posteriorCache, feasibilityPolicy, resolvedTrajectory, decisionDeadline, catalogueCensus, fullForecastDomain, hardwareOnly)
  }
  const explored = attempted.map(point => coordinate(point))
  // A censored prefix proves only that the eventual sampled rate exceeds
  // the ceiling. Never train quality or exact rate regression on that prefix.
  const cap = byteRateCap
  const rejected = cap !== undefined && Number.isFinite(cap) && cap > 0
    ? sizeLowerBounds.filter(row => range.has(row.encoder) && optimStreamSizeLowerBoundExceedsCap(row, cap))
      .map(point => coordinate(point)) : []
  const feasibleEvidence = rejected.length ? measured.filter(({ point }) =>
    point.outputBytes / point.sampledDurationSeconds < cap!).map(({ point }) => coordinate(point)) : []
  // Local kernel-weighted binary evidence discounts acquisition near known
  // infeasible settings. It is an exploration heuristic, not a calibrated
  // posterior probability or a proof about an unmeasured coordinate.
  const sizeEvidenceWeight = (point: Coordinate) => {
    if (!rejected.length) return 1
    const support = (other: Coordinate) => Math.exp(-squaredDistance(point, other) / 2)
    const positive = feasibleEvidence.reduce((sum, row) => sum + support(row), 1)
    const negative = rejected.reduce((sum, row) => sum + support(row), 0)
    return positive / (positive + negative)
  }
  const censored = budget?.censored?.filter(entry => Number.isFinite(entry.waitedMs) && entry.waitedMs > 0 && range.has(entry.point.encoder))
    .map(entry => ({ point: coordinate(entry.point), waitedMs: entry.waitedMs })) ?? []
  const availableMs = (point: Coordinate) => availableOptimStreamProbeMs(point.point, budget)
  // A timeout says only that a similar probe didn't finish in the allotted time.
  // It must not enter the quality, size, or completed-duration training data.
  const survivalWeight = (point: Coordinate, available: number) => {
    if (!(available > 0)) return 0
    let strongest = 0
    for (const timeout of censored) {
      if (timeout.waitedMs >= available && timeout.point.point.encoder === point.point.encoder &&
        timeout.point.point.gpuId === point.point.gpuId) {
        strongest = Math.max(strongest, Math.exp(-squaredDistance(point, timeout.point) / 2))
      }
    }
    return 1 - strongest
  }
  const timed = measured.filter(({ point, probeMs }) => Number.isFinite(point.encodingDurationMs) && point.encodingDurationMs! > 0 &&
    Number.isFinite(probeMs) && probeMs! > 0)
  const gap = (point: Coordinate) => explored.length ? explored.reduce((min, x) => Math.min(min, squaredDistance(point, x)), Infinity)
    : 1 - Math.abs(point.numeric - 0.5)
  const filtered = measured.some(row => row.rankingP5 !== undefined)
  const qualityRows = filtered ? timed.filter(row => row.rankingP5 !== undefined) : timed
  if (!qualityRows.length || byteRateCap === undefined || !Number.isFinite(byteRateCap) || byteRateCap <= 0) {
    let best: Coordinate | undefined, priority = -Infinity
    for (const candidate of candidates) {
      yield
      const point = coordinate(candidate)
      const finish = survivalWeight(point, availableMs(point))
      if (finish === 0) continue
      const value = gap(point) * finish * sizeEvidenceWeight(point)
      if (value > priority) {
        best = point; priority = value
      }
    }
    return best ? { point: best.point } : undefined
  }
  const quality = qualityRows.map(({ point, rankingP5 }) => (filtered ? rankingP5! : point.vmafP5) / 100)
  const savings = timed.map(({ point }) =>
    1 - point.outputBytes / point.sampledDurationSeconds / byteRateCap)
  const trainingCoordinates = timed.map(row => coordinate(row.point))
  const categoryKey = (row: Coordinate) => JSON.stringify([...row.categorical, [...row.controls].sort()])
  const observedCategories = new Set(qualityRows.map(row => categoryKey(coordinate(row.point))))
  const jointQuality = qualityRows.length === timed.length
  // Size and time retain all compatible measurements even if an oversized row
  // lacks a comparable structural quality score.
  const predict = yield* fitPosterior(trainingCoordinates, jointQuality ? [quality, savings] : [savings],
    timed.map(row => Math.log(row.probeMs! / 1000)), posteriorCache.full)
  const predictQuality = jointQuality ? undefined : yield* fitPosterior(qualityRows.map(row => coordinate(row.point)),
    [quality], qualityRows.map(row => Math.log(row.probeMs! / 1000)), posteriorCache.quality)
  // Cached measurements without comparable timing still establish quality
  // incumbents; timing affects training, not the measured improvement target.
  const incumbent = measured.reduce((best, { point, rankingP5 }) => {
    const score = filtered ? rankingP5 : point.vmafP5
    return score !== undefined && Number.isFinite(score) &&
      point.outputBytes / point.sampledDurationSeconds < byteRateCap
      ? Math.max(best, Math.min(1, score / 100)) : best
  }, 0)
  let best: Coordinate | undefined, bestGain = -1, bestSavings = -1, bestCost = Infinity, bestFinish = 1
  let predictedCandidates = 0, positiveGainCandidates = 0
  let prediction: OptimStreamProbePrediction | undefined
  for (const candidate of candidates) {
    yield
    predictedCandidates++
    const point = coordinate(candidate)
    const channels = predict(point)
    const [q, size, cost] = predictQuality ? [predictQuality(point)[0], ...channels] : channels
    const feasible = size.sd < Number.EPSILON ? Number(size.mean >= 0) : normalCdf(size.mean / size.sd)
    const seconds = Math.exp(cost.mean + cost.sd ** 2 / 2)
    // Integrate only through the metric maximum; the surrogate itself is unbounded.
    const available = availableMs(point)
    if (budget?.enforceDispatchFit && optimStreamDispatchBudgetBlock(available, seconds * 1000)) {
      budget.onPredictedNoFit?.()
      continue
    }
    const logDeadline = Math.log(available / 1000)
    const finish = budget ? survivalWeight(point, available) * (cost.sd < Number.EPSILON
      ? Number(cost.mean <= logDeadline) : normalCdf((logDeadline - cost.mean) / cost.sd)) : 1
    if (!(finish > 0)) continue
    const sizeEvidence = sizeEvidenceWeight(point)
    const gain = finish * feasible * sizeEvidence * boundedQualityImprovement(incumbent, q.mean, q.sd) / seconds
    if (gain > 0) positiveGainCandidates++
    const sizeGain = finish * sizeEvidence * boundedExpectedImprovement(0, size.mean, size.sd, 1)
    const betterQuality = gain > bestGain || gain === bestGain &&
      (sizeGain > bestSavings || sizeGain === bestSavings &&
        (seconds < bestCost || seconds === bestCost && best !== undefined && gap(point) > gap(best)))
    if (betterQuality) {
      best = point
      bestGain = gain
      bestSavings = sizeGain
      bestCost = seconds
      bestFinish = finish
      prediction = Number.isFinite(q.mean) && Number.isFinite(size.mean) && Number.isFinite(seconds) ? {
        p5: Math.max(0, Math.min(100, q.mean * 100)),
        qualityBasis: filtered ? 'symmetric-filtered' : 'primary-reference',
        outputBytesPerSecond: Math.max(0, (1 - size.mean) * byteRateCap),
        probeWallMs: seconds * 1000,
        support: observedCategories.has(categoryKey(point)) ? 'observed-categories' : 'unobserved-categories',
        calibration: 'unvalidated',
      } : undefined
    }
  }
  return best ? { point: best.point, gainPerSecond: bestGain, prediction,
    exploration: { candidatesEvaluated: predictedCandidates,
      positiveGainFraction: predictedCandidates ? positiveGainCandidates / predictedCandidates : 0,
      largestExpectedGainPerSecond: Number.isFinite(bestGain) ? bestGain : null },
    ...(budget ? {
    completionProbability: bestFinish, expectedProbeMs: bestCost * 1000,
  } : {}) } : undefined
}
