import type { GaussianUtilityAxis } from '@fluxcommon/optimization'

export function projectedContainerBytes(videoRate:number,retainedRate:number,durationSeconds:number):number
export function projectedSavingsPossible(bytes:number,sourceBytes:number):boolean
export interface RecommendationPoint {
  key: string
  mean: number
  p5: number
  savings: number
  effort?: number
  spaceSaverOnly?: boolean
}
export interface RecommendationSet {
  /** Physical measurement axes used to construct the recommendation points. */
  axes: string[]
  /** Stage-two grouped utility coordinates used for selector geometry. */
  utilityAxes: string[]
  effortReference?: number
  keys: string[]
  qualityAnchorKeys: string[]
  spaceSaverKey?: string
  balancedKey?: string
  bounds: { k: number; keys: string[]; lower: number; upper: number; gap: number }[]
  evidence: 'measured-domain-only'
  optimalityCertified: false
  rawAnchoredHypervolume?: number
  meaningfulAnchoredHypervolume?: number
  equivalenceClassCount?: number
  neighborhoodRepresentativeCount?: number
}
export function recommendationUtilityAxes(effortReference?: number): string[]
export interface RecommendationRefinementReceipt {
  coordinateKeys: readonly string[]; axes: readonly string[]; utilityAxes: readonly string[]; effortReference?: number; keysByCardinality: readonly (readonly string[])[]
}
export function selectAnchoredRecommendationSet(points: readonly RecommendationPoint[], options?: { effortReference?: number; preferredKeysByCardinality?: readonly (readonly string[])[] }): RecommendationSet
export function collapseEquivalentRecommendationPoints(points: readonly RecommendationPoint[], options?: { sourceBytes?: number; durationSeconds?: number; outcomeResolution?: unknown }): RecommendationPoint[]
export function compareOutcomeResolutionSensitivity(measurements: readonly unknown[], options: Record<string, unknown>, resolutions: readonly unknown[]): readonly {
  policyId?: string
  rawAnchoredHypervolume: number
  meaningfulAnchoredHypervolume?: number
  equivalenceClassCount?: number
  effortReference?: number
}[]
export function estimateJointOutcomeCorrelation(points: readonly { mean: number; p5: number; savings: number }[]): number[][] | undefined
export function prepareJointQualityDiscovery(points: readonly { mean: number; p5: number }[], options?: { correlation?: readonly (readonly number[])[] }): {
  frontier: { x: number; y: number }[]
  baseline: number
  covers(meanUpper: number, p5Upper: number): boolean
  expectedGain(mean: { mean: number; sd: number }, p5: { mean: number; sd: number }, logRate: { mean: number; sd: number }): number | undefined
}
export function prepareAnchoredReplacementGain(points: readonly RecommendationPoint[], options?: { effortReference?: number; refinement?: RecommendationRefinementReceipt }): {
  keys: string[]
  baseline: number
  axes: string[]
  utilityAxes: string[]
  effortReference?: number
  expectedGain(axes: readonly GaussianUtilityAxis[]): number | undefined
} | undefined
export type RecommendationQualityBasis = 'primary-reference' | 'symmetric-filtered'
type StratifiedPanelProjection = { target: 'declared-finite-panel'; estimatedPopulationSeconds: number;
  statisticalCoverage: false; videoBytesPerSecond: number; encodeSecondsPerSampleSecond: number;
  vmafMean: number; vmafP5: number; structural?: {vmafMean: number; vmafP5: number} }
type RecommendationProjection = { stratifiedPanelEvidence?: StratifiedPanelProjection | null }
export function recommendationVideoRate(row: RecommendationProjection & {outputBytes: number; sampledDurationSeconds: number}): number
export function recommendationEncodeEffort(row: RecommendationProjection & {encodingDurationMs?: number; sampledDurationSeconds: number}): number
export function recommendationQuality(row: RecommendationProjection & { vmafMean: number; vmafP5: number; pooledStructuralVmaf?: { frames: number; vmafMean: number; vmafP5: number } }, basis?: RecommendationQualityBasis): { mean: number; p5: number } | undefined
export function measuredRecommendationPoints<T extends RecommendationProjection & {
  outputBytes:number; sampledDurationSeconds:number; encodingDurationMs?:number;
  vmafMean:number; vmafP5:number; metricBasis?:{model:string};
  pooledStructuralVmaf?:{frames:number;vmafMean:number;vmafP5:number}
}>(measurements: readonly T[], options: {
  sourceBytes:number; durationSeconds:number; retainedBytesPerSecond:number; maximumVideoRate:number;
  candidateKey:(row:T)=>string; comparable:(row:T)=>boolean; effortReference?:number;
  includeEffort?:boolean; qualityBasis?:RecommendationQualityBasis; includeInfeasible?:boolean;
  recommendationTier?:(row:T)=>'high'|'space-saver'|undefined
}): RecommendationPoint[] | undefined
export function summarizeRecommendationProjection<T extends RecommendationProjection & {
  outputBytes: number; sampledDurationSeconds: number; encodingDurationMs?: number;
  vmafMean: number; vmafP5: number; pooledStructuralVmaf?: {frames:number; vmafMean:number; vmafP5:number}
}>(row: T, options: {
  sourceBytes: number; durationSeconds: number; retainedBytesPerSecond: number; maximumVideoRate: number;
  candidateKey: (row:T)=>string; comparable: (row:T)=>boolean; qualityBasis?: RecommendationQualityBasis; projectionBasis?: string;
  completedOutputTiming?: {sourceKey:string; commandFingerprint:string; lane:string; verified?:readonly unknown[]; rejected?:readonly unknown[]}
}): {
  estimatedOutputBytes: number; estimatedSavingsBytes: number; estimatedSavingsPercent: number;
  sampleEncodingWallSecondsPerMediaSecond?: number; projectionBasis:string;
  recommendationQuality: {mean:number; p5:number; basis:RecommendationQualityBasis}
} & ({ estimatedEncodingSeconds:number; encodingTimeEvidence:{
  kind:'compatible-completed-output-encode-wall-time'; attempts:number; verifiedAttempts:number;
  minimumSeconds:number; maximumSeconds:number; statisticalCoverage:false
}; estimatedEncodingSecondsUnavailableReason?:never } |
{ estimatedEncodingSeconds?:never; encodingTimeEvidence?:never;
  estimatedEncodingSecondsUnavailableReason:'compatible-completed-output-timing-unavailable' })
export function selectRecommendationPointSet(points: readonly RecommendationPoint[] | undefined, options: {
  sourceBytes?: number; durationSeconds?: number; outcomeResolution?: unknown;
  effortReference?: number; preferredKeysByCardinality?: readonly (readonly string[])[]
}): RecommendationSet | undefined
export function measuredRecommendationSet<T>(measurements: readonly T[], options: {
  sourceBytes: number; durationSeconds: number; retainedBytesPerSecond?: number; maximumVideoRate?: number;
  candidateKey: (row: T) => string; comparable: (row: T) => boolean; effortReference?: number; includeEffort?: boolean; qualityBasis?: RecommendationQualityBasis; recommendationTier?: (row:T)=>'high'|'space-saver'|undefined
}): RecommendationSet | undefined

export type MarginalUtilityPhase = 'quality-discovery' | 'recommendation-search'
export interface MarginalUtilityReceipt {
  phase: MarginalUtilityPhase
  effortReference?: number
  before: number
  after: number
  costSeconds: number
  gain: number
  gainPerSecond: number
}
export function measureMarginalUtility(before: readonly RecommendationPoint[], after: readonly RecommendationPoint[], options: {
  phase: MarginalUtilityPhase; effortReference?: number; costSeconds: number
}): MarginalUtilityReceipt | undefined
export function measureBatchMarginalUtility(before: readonly RecommendationPoint[], after: readonly RecommendationPoint[], actions: readonly { resolved: boolean; phase?: string; effortReference?: number; selectionMs?: number }[], elapsedMs: number): MarginalUtilityReceipt | undefined
export function estimateMarginalUtilityRate(receipts: readonly MarginalUtilityReceipt[], phase: MarginalUtilityPhase,
  effortReference?: number): { samples: number; rate: number } | undefined
export { estimateJointOutcomeCovariance } from '@fluxcommon/optimization'
export type PrimaryQualityGate = { vmafMean: number; vmafP5: number }
export type SpaceSaverAdmission = { qualityGate: PrimaryQualityGate; maximumOutputBytes: number }
export function meetsPrimaryQualityGate(quality: {mean:number;p5:number}|undefined, gate: PrimaryQualityGate): boolean
export type QualityAnchorValue = readonly [number, number, number]
export function qualityAnchorValue(points: readonly RecommendationPoint[], options?: { primaryQualityGate?: PrimaryQualityGate; separatePrimary?: boolean }): QualityAnchorValue | undefined
export function compareQualityAnchorValues(left: QualityAnchorValue, right: QualityAnchorValue): number | undefined
export function evaluateJointPosteriorHypervolumePayoff(options: {
  objective?: 'quality-discovery' | 'anchored-replacement'
  baselinePoints: readonly RecommendationPoint[]
  candidateKey: string
  channels: readonly { mean: number; sd: number }[]
  axes?: readonly string[]
  utilityAxes?: readonly string[]
  primaryQualityGate?: PrimaryQualityGate
  spaceSaverAdmission?: SpaceSaverAdmission
  correlation?: readonly (readonly number[])[]
  covariance?: readonly (readonly number[])[]
  effortReference?: number
  sourceBytes?: number
  sourceDurationSeconds?: number
  outcomeResolution?: unknown
  rateScale?: number
  costSeconds?: number
  quadratureOrder?: 2 | 3 | 5
  integrationMethod?: 'gauss-hermite' | 'monte-carlo'
  sampleCount?: number
  randomSeed?: number | string
  replicateCount?: number
}): {
  objective: 'quality-discovery' | 'anchored-replacement'
  baselineAnchoredHypervolume?: number
  baselineQualityHypervolume?: number
  qualityGain?: QualityAnchorValue
  qualityGainPerSecond?: QualityAnchorValue
  baselineQualityAnchor?: QualityAnchorValue
  expectedRawGain: number
  expectedMeaningfulGain?: number
  expectedRawGainPerSecond?: number
  expectedMeaningfulGainPerSecond?: number
  costSeconds?: number
  meaningfulProbability?: number
  feasibleProbability: number
  scenarios: number
  quadratureOrder: 2 | 3 | 5
  integrationMethod: 'gauss-hermite' | 'monte-carlo'
  sampleCount?: number
  monteCarloStandardError?: { rawGain: number; meaningfulGain?: number }
  replicateCount?: number
  axes: string[]
  utilityAxes: string[]
  evidence: 'joint-posterior-hypervolume-payoff-replay'
  statisticalCoverage: false
  optimalityCertified: false
} | undefined
export function prepareJointPosteriorHypervolumePayoff(options:
  Omit<Parameters<typeof evaluateJointPosteriorHypervolumePayoff>[0], 'candidateKey' | 'channels' | 'costSeconds' | 'randomSeed'> &
  { channelCount: number }):
  ((options: Pick<Parameters<typeof evaluateJointPosteriorHypervolumePayoff>[0], 'candidateKey' | 'channels' | 'costSeconds' | 'randomSeed'>) =>
    ReturnType<typeof evaluateJointPosteriorHypervolumePayoff>) | undefined

export function compareJointPosteriorPayoffReplay(checkpoints: readonly {
  objective?: 'quality-discovery' | 'anchored-replacement'
  checkpointId?: string | number
  baselinePoints: readonly RecommendationPoint[]
  candidateKey: string
  channels: readonly { mean: number; sd: number }[]
  axes?: readonly string[]
  utilityAxes?: readonly string[]
  primaryQualityGate?: PrimaryQualityGate
  spaceSaverAdmission?: SpaceSaverAdmission
  correlation?: readonly (readonly number[])[]
  covariance?: readonly (readonly number[])[]
  effortReference?: number
  approximationExpectedGain: number
  sourceBytes?: number
  payoffBasis?: 'raw'
  costSeconds?: number
  rateScale?: number
  rateProjection?: 'container-savings-v2'
  quadratureOrder?: 2 | 3 | 5
  integrationMethod?: 'gauss-hermite' | 'monte-carlo'
  sampleCount?: number
  randomSeed?: number | string
  replicateCount?: number
  observedOutcome?: Record<string, number>
  observedAlternatives?: readonly Record<string, number>[]
}[], options?: {
  outcomeResolution?: unknown
  sourceBytes?: number
  sourceDurationSeconds?: number
  rateScale?: number
  quadratureOrder?: 2 | 3 | 5
  integrationMethod?: 'gauss-hermite' | 'monte-carlo'
  sampleCount?: number
  randomSeed?: number | string
  replicateCount?: number
}): {
  checkpoints: readonly Record<string, unknown>[]
  summary: Record<string, unknown>
  evidence: 'matched-joint-payoff-replay'
  statisticalCoverage: false
  optimalityCertified: false
} | undefined
export interface MarginalUtilityTrajectory {
  sourceKey: string
  complete: boolean
  receipts: MarginalUtilityReceipt[]
}
export function estimateTitleMarginalUtilityRate(current: readonly MarginalUtilityReceipt[], history: readonly MarginalUtilityTrajectory[],
  phase: MarginalUtilityPhase, effortReference?: number): { rate: number; samples: number; historicalTitles: number;
  incompleteTitles: number; currentTitle: boolean; evidence: 'observed-title-prefixes' } | undefined
export function estimatedEconomicBound(options: { baseline: number; maximumUtility: number; minimumProbeSeconds: number;
  valuation: number; complete: boolean }): { remainingUtility: number; minimumCost: number; stop: boolean } | undefined

export function measuredFidelityPair<T extends { metricBasis?: unknown; sampledDurationSeconds: number; outputBytes: number; encodingDurationMs?: number; vmafMean: number; vmafP5: number }>(
  before: T, after: T, options: { candidateKey: (row: T) => string; comparable: (row: T) => boolean;
    sameMetricContract: (a: T['metricBasis'], b: T['metricBasis']) => boolean; qualityBasis: RecommendationQualityBasis;
    baselineScope: string; refinedScope: string; baselineWallMs?: number; refinedWallMs?: number }): {
  key: string; baselineScope: string; refinedScope: string; qualityBasis: RecommendationQualityBasis;
  baselineSeconds: number; refinedSeconds: number; baselineWallMs?: number; refinedWallMs?: number;
  deltaMean: number; deltaP5: number; primaryDeltaMean?: number; primaryDeltaP5?: number;
  logRateRatio: number; logEffortRatio?: number;
  evidence: 'paired-panel-aggregate'; matchedInterior: false; optimalityCertified: false
} | undefined

export interface MatchedOutputErrorModel {
  scenarios: {mean:number;p5:number;weight:number}[]
  mean: number[]
  covariance: number[][]
  sources: number
  evidence: 'matched-audit-empirical-transfer'
  statisticalCoverage: false
}
export function expectedGainWithMatchedOutputErrors<T extends {mean:number;sd:number}>(model: MatchedOutputErrorModel | undefined, channels: readonly T[], evaluate: (channels: readonly T[])=>number | undefined): number | undefined
export interface PairedDiscrepancy {
  samples: number; mean: number; p5: number; logRate: number; logEncodeEffort?: number
}
export function accumulatePairedDiscrepancy(previous: PairedDiscrepancy | undefined, pair: {
  evidence: string; deltaMean: number; deltaP5: number; logRateRatio: number; logEffortRatio?: number
} | undefined): PairedDiscrepancy | undefined
export function widenWithPairedDiscrepancy<T extends { mean: number; p5: number; logRate: number; logEncodeEffort?: number; logCambi: number }>(
  residual: T | undefined, fidelity?: PairedDiscrepancy, audit?: PairedDiscrepancy, completedOutput?: PairedDiscrepancy): T | {
    mean: number; p5: number; logRate: number; logEncodeEffort?: number; logCambi: number
  } | undefined
export function evaluateJointActionEconomics(options: {
  remainingUtility?: number; valuation?: number; domains: readonly { kind: string; complete: boolean; pending?: number;
    priced?: number; minimumCostSeconds?: number }[]
}): { complete: boolean; adequate: boolean; reason: string; unresolved?: string[]; estimatedOnly?: boolean;
  remainingUtility?: number; minimumCost?: number }
export function createNestedFidelityProgression(options: {
  candidateKey: (row: import('./MeasuredOptimizationPolicy').CandidateEncodingParameters) => string;
  baseWindows: readonly {startSeconds:number;durationSeconds:number}[]; baseScope:string;
  frozenPanel: {identity:string;sourceKey:string;strata:readonly {selected:number}[];
    candidateWindows:readonly {startSeconds:number;durationSeconds:number}[];
    sameBinding:typeof import('./transcoding/SamplePanelResponse').sameTuningWindowBinding;
    validBounds:typeof import('./transcoding/MeasuredSamplePlan').isFinitePanelBounds;
    sameBase:(row:import('./MeasuredOptimizationPolicy').MeasuredCandidate,samples:readonly import('./MeasuredOptimizationPolicy').MeasuredCandidateSample[])=>boolean}
}): {
  recordFrozenPrefix(origin:import('./MeasuredOptimizationPolicy').MeasuredCandidate, summary:{
    plannedSlots:number;recordedSlots:number;bindings:readonly import('./transcoding/SamplePanelResponse').TuningWindowBinding[]
  },wallMs:number,samples?:readonly import('./MeasuredOptimizationPolicy').MeasuredCandidateSample[]):boolean;
  adjacentMeasuredBoundaryBrackets(rows:readonly import('./MeasuredOptimizationPolicy').MeasuredCandidate[],options:{
    sourceBytes:number;durationSeconds:number;maximumVideoRate:number;
    comparable:typeof import('./MeasuredOptimizationPolicy').isComparableOptimStreamObservation;
    sameMetricContract:typeof import('./MeasuredOptimizationPolicy').sameOptimizationMetricContract;
    resolution?:import('./OptimizationOutcomeResolution.mjs').OptimizationOutcomeResolution
  },candidateFamilyKey:(row:import('./MeasuredOptimizationPolicy').CandidateEncodingParameters)=>string):
    import('./OptimStreamObjective').MeasuredBoundaryCoverageBracket[]
}
export function selectRecommendationAction<T extends {kind:string;candidateKey?:string;costSeconds?:number;dispatchReservationSeconds?:number;gainPerSecond?:number;logGainPerSecond?:number;pairSupport?:number;qualityGainPerSecond?:QualityAnchorValue}>(options: {
  probe?: T; refinements?: readonly T[]; qualification?: readonly T[]; modelRefinement?: readonly T[];
  cold?: readonly T[]; unresolvedTiming?: {kind:'unresolved-timing';candidateKey:string}; allowUnpricedObservation?:boolean;
  remainingSeconds?:number; phase?:'quality-discovery' | 'recommendation-search'
}): T | (T & {kind:'unresolved-timing';candidateKey:string;protectedAction:T}) | undefined
export function preferredProbeAcquisition<T extends { costSeconds?: number; gainPerSecond?: number }>(
  single: T | undefined, pair: { costSeconds: number; gainPerSecond: number } | undefined): T | (T & {concurrent: true}) | undefined
export function jointSearchCompletion(options: {
  economics?: ReturnType<typeof evaluateJointActionEconomics>; catalogueExhausted: boolean;
  interrupted: boolean; economicStop: boolean; blockedReason?: string;
  statisticalStop?: import('./OptimizationStoppingDecision').OptimizationStoppingDecision
}): { status: 'incomplete' | 'catalogue-exhausted' | 'estimated-convergence' | 'calibrated-convergence'; reason: string;
  coordinateStatus: 'exhausted' | 'not-exhausted'; optimalityCertified: false }
export function jointEconomicStopReceipt(economics: ReturnType<typeof evaluateJointActionEconomics> | undefined,
  sourceBytes: number): { optimisticAdditionalBytes: number; minimumEstimatedProbeCostBytes: number } | undefined
export function chooseConcurrentScoreCapacity(firstSeconds: number, secondSeconds: number, history: readonly {
  elapsedMs: number; predictedMaxMs: number; scoreCapacity: number
}[], maxCapacity?: number): { costSeconds: number; samples: number; scoreCapacity: number; evidence: string; trial: boolean } | undefined
export function summarizeConcurrentActionDomain(devices: readonly { gpuId: string | null; pending: number; priced: number; minimumCostSeconds?: number }[] | undefined,
  history: ReadonlyMap<string, readonly { elapsedMs: number; predictedMaxMs: number; scoreCapacity: number }[]>,
  maxCapacity: number, enabled: boolean, pairPayoffAvailable: boolean, pipelinedPairs?: boolean): { kind: string; complete: boolean; pending: number; priced: number; minimumCostSeconds?: number; unresolved?: readonly { reason: string }[] }
export function estimateConcurrentBatchCost(firstSeconds: number, secondSeconds: number, history: readonly {
  elapsedMs: number; predictedMaxMs: number
}[]): { costSeconds: number; samples: number; evidence: string } | undefined
export function boundJointRecommendationGap(options: {
  catalogueKeys: readonly string[];
  intervals: readonly { key: string; lower: readonly number[]; upper: readonly number[]; measured?: boolean; qualified?: boolean }[];
  selectedKeys: readonly string[]; qualityResolution: readonly number[]
}): { dimensions: number; covered: boolean; anchored: boolean; lower: number; upper: number; gap: number;
  cardinalityBounds: { k: number; keys: string[]; lower: number; upper: number; gap: number }[];
  maximumCardinalityGap: number; feasibleMeasured: number; possiblyFeasible: number; possibleQualityAnchors: number;
  evidence: 'supplied-simultaneous-intervals'; optimalityCertified: false } | undefined
