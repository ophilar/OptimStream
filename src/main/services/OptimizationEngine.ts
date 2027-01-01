import { indexActiveOptimStreamSearchCatalogue, candidateEncodingKey, resolvedOptimizationCoordinateKeys, isComparableOptimStreamObservation, type CandidateEncodingParameters, type MeasuredCandidate, type OptimStreamProbeOptions, type createOptimStreamControlVerification } from './MeasuredOptimizationPolicy'
import { measureMarginalUtility, measureBatchMarginalUtility, summarizeConcurrentActionDomain, measuredRecommendationPoints, recommendationQuality, recommendationVideoRate, recommendationEncodeEffort, type MarginalUtilityReceipt, type RecommendationPoint } from './OptimStreamRecommendationSet.mjs'
import { createOptimStreamPosteriorCache, optimStreamSizeLowerBoundExceedsCap, type OptimStreamSizeLowerBound, type OptimStreamForecastResiduals } from './OptimStreamObjective'
import { runMeasuredSearchRounds, OptimStreamTerminationError } from './MeasuredOptimizationService'
import { createOptimizationSolver, type OptimizationSolverContext, type OptimizationSolverKind } from './OptimizationSolver'
import { decideOptimizationStopping, optimStreamDispatchBudgetBlock, type QualifiedLowInnovationBound,
  type OptimizationStoppingScope } from './OptimizationStoppingDecision'
import type { OptimizationQualityProfile } from '../../shared/optimizationQualityProfiles'

export type OptimizationMeasurementStage = 'encode' | 'preparation' | 'decode' | 'score' | 'playback'
export interface OptimizationStageTiming {
  stage: OptimizationMeasurementStage
  gpuId?: string
  queueMs: number
  serviceMs: number
  peakStages: number
  peakScores: number
  scoreCapacity?: number
  status: 'completed' | 'failed' | 'cancelled'
  scoringBatch?: ScoringBatchAdmission
}

/** A measured demand receipt and current headroom must refer to the exact
 * scoring workload and actual scoring device, not the candidate encoder. */
export type ScoringBatchAdmission = { capacity: 1 | 2; reason: string }
export type ScoringBatchResources = { status: 'unavailable'; reason: string } | { status: 'available';
  demand: { identity: string; deviceId: string; privateBytes: number; residentBytes: number; videoBytes: number };
  headroom: { deviceId: string; commitBytes: number; physicalBytes: number; videoBytes: number } }
export type ScoringBatchResourceOwner = (identity: string, signal?: AbortSignal) => Promise<ScoringBatchResources>

/** Shared stage admission: bounded concurrent scoring, exclusive host
 * preparation/decode/playback, physical GPU encode lanes and exclusive CPU encoding.
 * Additional score capacity is an explicit research configuration. */
export function createOptimizationDeviceScheduler(maxScoreCapacity = 1, scoringResources?: ScoringBatchResourceOwner) {
  if (!Number.isSafeInteger(maxScoreCapacity) || maxScoreCapacity < 1 || maxScoreCapacity > 2)
    throw new RangeError('Experimental score capacity must be one or two')
  let scoreCapacity = maxScoreCapacity
  const hostLane = Symbol('host-media-stage')
  const scoreLane = Symbol('host-scoring-stage')
  let activeScores = 0
  // Exclusive measured batch lease prevents another OS stage consuming its
  // admitted headroom. External workloads remain outside this scheduler.
  let scoringBatchLease = false
  type Lane = string | symbol | undefined
  const active = new Set<Lane>()
  const trackers = new Set<{ peakStages: number; peakScores: number }>()
  type Pending = { gpuId: Lane; signal?: AbortSignal; start: () => void; cancel: () => void }
  const waiting: Pending[] = []
  const pump = () => {
    let hostBlocked = false
    for (let index = 0; index < waiting.length;) {
      const job = waiting[index]
      if (job.signal?.aborted) { waiting.splice(index, 1); job.cancel(); continue }
      const available = !scoringBatchLease && (job.gpuId === undefined ? active.size === 0 && activeScores === 0 :
        !active.has(undefined) && (job.gpuId === scoreLane
          ? !hostBlocked && !active.has(hostLane) && activeScores < scoreCapacity
          : !active.has(job.gpuId) && (job.gpuId !== hostLane || activeScores === 0)))
      if (!available) {
        // Do not starve a CPU-only probe by admitting more GPU work ahead of it.
        if (job.gpuId === undefined) break
        if (job.gpuId === hostLane) hostBlocked = true
        index++
        continue
      }
      waiting.splice(index, 1)
      if (job.gpuId === scoreLane) activeScores++
      else active.add(job.gpuId)
      for (const tracker of trackers) {
        tracker.peakStages = Math.max(tracker.peakStages, active.size + activeScores)
        tracker.peakScores = Math.max(tracker.peakScores, activeScores)
      }
      job.start()
    }
  }
  const runLane = async <T>(gpuId: Lane, signal: AbortSignal | undefined, work: () => Promise<T>,
    telemetry?: { stage: OptimizationMeasurementStage; gpuId?: string; emit: (receipt: OptimizationStageTiming) => void }): Promise<T> => {
    const queuedAt = performance.now()
    let admittedAt: number | undefined
    let status: OptimizationStageTiming['status'] = 'failed'
    const tracker = { peakStages: 0, peakScores: 0 }
    try {
      signal?.throwIfAborted()
      await new Promise<void>((resolve, reject) => {
        const cancel = () => {
          const index = waiting.indexOf(job)
          if (index >= 0) waiting.splice(index, 1)
          signal?.removeEventListener('abort', cancel)
          reject(signal?.reason)
          if (index >= 0) pump()
        }
        const job: Pending = { gpuId, signal, cancel, start: () => {
          signal?.removeEventListener('abort', cancel)
          admittedAt = performance.now()
          if (telemetry) {
            tracker.peakStages = active.size + activeScores
            tracker.peakScores = activeScores
            trackers.add(tracker)
          }
          resolve()
        } }
        waiting.push(job)
        signal?.addEventListener('abort', cancel, { once: true })
        pump()
      })
      signal?.throwIfAborted()
      const value = await work()
      status = 'completed'
      return value
    } catch (error) {
      if (signal?.aborted && error === signal.reason) status = 'cancelled'
      throw error
    } finally {
      const finishedAt = performance.now()
      if (admittedAt !== undefined) {
        trackers.delete(tracker)
        if (gpuId === scoreLane) activeScores--
        else active.delete(gpuId)
        pump()
      }
      telemetry?.emit({ stage: telemetry.stage, gpuId: telemetry.gpuId,
        queueMs: (admittedAt ?? finishedAt) - queuedAt,
        serviceMs: admittedAt === undefined ? 0 : finishedAt - admittedAt,
        ...tracker, scoreCapacity, status })
    }
  }
  return {
    get scoreCapacity() { return scoreCapacity },
    maxScoreCapacity,
    setScoreCapacity(capacity: number) {
      if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > maxScoreCapacity)
        throw new RangeError('Score capacity exceeds verified configuration')
      if (active.size || activeScores || waiting.length) throw new Error('Capacity can change only at an idle boundary')
      scoreCapacity=capacity
    },
    run<T>(gpuId: string | undefined, signal: AbortSignal | undefined, work: () => Promise<T>): Promise<T> {
      return runLane(gpuId, signal, work)
    },
    async runScoringBatch<T>(identity: string, signal: AbortSignal | undefined, work: (admission: ScoringBatchAdmission) => Promise<T>,
      onTiming?: (receipt: OptimizationStageTiming) => void): Promise<T> {
      let admission: ScoringBatchAdmission = { capacity: 1, reason: 'resource-owner-unavailable' }
      return runLane(scoreLane, signal, async () => {
        signal?.throwIfAborted()
        if (scoringResources && activeScores === 1 && !active.size) {
          scoringBatchLease = true
          try {
            let resources: ScoringBatchResources
            try { resources = await scoringResources(identity, signal) }
            catch { resources = { status: 'unavailable', reason: 'resource-query-failed' } }
            signal?.throwIfAborted()
            if (resources.status === 'unavailable') admission = { capacity: 1, reason: resources.reason }
            else {
              const { demand, headroom } = resources
              const bytes = [demand.privateBytes, demand.residentBytes, demand.videoBytes, headroom.commitBytes, headroom.physicalBytes, headroom.videoBytes]
              if (!identity || demand.identity !== identity || !demand.deviceId || demand.deviceId !== headroom.deviceId ||
                  bytes.some(value => !Number.isSafeInteger(value) || value < 0) || !demand.privateBytes || !demand.residentBytes || !demand.videoBytes)
                admission = { capacity: 1, reason: 'unqualified-demand-or-headroom' }
              else if (demand.privateBytes > headroom.commitBytes || demand.residentBytes > headroom.physicalBytes || demand.videoBytes > headroom.videoBytes)
                admission = { capacity: 1, reason: 'insufficient-measured-headroom' }
              else admission = { capacity: 2, reason: 'measured-headroom-admitted' }
            }
            if (admission.capacity === 2) return await work(admission)
          } finally { scoringBatchLease = false; pump() }
        } else if (scoringResources) admission = { capacity: 1, reason: 'other-stage-active' }
        return work(admission)
      }, onTiming ? { stage: 'score', emit: receipt => onTiming({ ...receipt, scoringBatch: admission }) } : undefined)
    },
    runStage<T>(stage: OptimizationMeasurementStage, gpuId: string | undefined,
      signal: AbortSignal | undefined, work: () => Promise<T>, onTiming?: (receipt: OptimizationStageTiming) => void): Promise<T> {
      return runLane(stage === 'encode' ? gpuId : stage === 'score' ? scoreLane : hostLane, signal, work,
        onTiming ? { stage, gpuId, emit: onTiming } : undefined)
    },
  }
}
export type OptimizationDeviceScheduler = ReturnType<typeof createOptimizationDeviceScheduler>

/** The only local budget guarantee used when no supported action is preferred.
 * B is supplied by the caller after independent reserves are removed; this
 * function deliberately does not invent a reserve or a time default. */
export function maxMinUnresolvedActionAllowance(availableMs: number, unresolvedAlternativeCount: number): number {
  if (!Number.isFinite(availableMs) || availableMs < 0) throw new RangeError('Available search time must be finite and non-negative')
  if (!Number.isSafeInteger(unresolvedAlternativeCount) || unresolvedAlternativeCount < 2)
    throw new RangeError('The max-min allowance requires at least two unresolved alternatives')
  const first = availableMs / 2
  const other = availableMs - first
  return Math.max(0, Math.min(first, other))
}



/** Drain every dispatched action before returning or propagating a failure.
 * Callers reserve distinct coordinates and own evidence admission. */
export async function runOptimizationProbeBatch<T>(points: readonly T[], measure: (point: T) => Promise<unknown>): Promise<void> {
  const results = await Promise.allSettled(points.map(async point => measure(point)))
  const failures = results.filter((row): row is PromiseRejectedResult => row.status === 'rejected')
  // An unconfirmed process owns its scratch artifacts until termination
  // is established. A different earlier rejection must not hide it.
  const failure = failures.find(row => row.reason instanceof OptimStreamTerminationError) ?? failures[0]
  if (failure) throw failure.reason
}

export interface MixedProbeCompanion {
  probeKey: string
  execute: () => Promise<boolean>
  settle: (result: {probeResolved: boolean; companionCompleted: boolean; elapsedMs: number}) => Promise<void>
}

/** Only uninterrupted fresh probe timing can estimate a future cold batch.
 * A reassembled batch still contributes actual incremental utility/spend. */
export function recordCompatibleConcurrentProbeTiming(history: Map<string,{elapsedMs:number;predictedMaxMs:number;scoreCapacity:number}[]>,key:string,
  receipt:{elapsedMs:number;predictedMaxMs:number;scoreCapacity:number;compatibleTiming:boolean}) {
  if(!receipt.compatibleTiming)return
  const rows=history.get(key)??[]
  const {elapsedMs,predictedMaxMs,scoreCapacity}=receipt
  rows.push({elapsedMs,predictedMaxMs,scoreCapacity})
  history.set(key,rows)
}

export interface OptimizationEngineRun {
  resumeAfterFinalistAudit?: boolean
  concurrentProbes?: boolean
  pipelinedPairs?: boolean
  deviceScheduler?: OptimizationDeviceScheduler
  catalogue: CandidateEncodingParameters[]
  activeCatalogueIndex?: ReturnType<typeof indexActiveOptimStreamSearchCatalogue>
  measurements: MeasuredCandidate[]
  attempted: Set<string>
  admission: ReturnType<typeof createOptimStreamControlVerification>
  profile: OptimizationQualityProfile
  maximumOutputBytesPerSecond?: number
  nativeBitDepth?: 8 | 10
  signal?: AbortSignal
  ordered: boolean
  enforceBudget: boolean
  maximumCandidates?: number
  probeWallMs: ReadonlyMap<string, number>
  sizeLowerBounds?: readonly OptimStreamSizeLowerBound[]
  feasibilityPolicy?: OptimStreamProbeOptions['feasibilityPolicy']
  warmStarts?: OptimStreamProbeOptions['warmStarts']
  stratifiedExploration?: OptimStreamProbeOptions['stratifiedExploration']
  onDecision?: OptimStreamProbeOptions['onDecision']
  onOrderedChoice?: (point: CandidateEncodingParameters | undefined) => void
  onDispatchBlocked?: (point: CandidateEncodingParameters, reason: 'deadline' | 'predicted-no-fit', remainingMs: number, estimateMs: number | undefined) => void
  onProbeStart?: (point: CandidateEncodingParameters, remainingMs: number) => void
  onAdmissionRejected?: (point: CandidateEncodingParameters, status: 'unsupported' | 'unverified') => void
  /** Called for each newly completed, non-reused marginal-utility action. */
  onMarginalUtilityReceipt?: (receipt: MarginalUtilityReceipt) => void | Promise<void>
  measure: (point: CandidateEncodingParameters, dispatchStartedAt: number, dispatchDecision?: Parameters<NonNullable<OptimStreamProbeOptions['onDecision']>>[0], actionSignal?: AbortSignal, localTimeout?: AbortSignal) => Promise<void | { reusedWindowCount: number; partialTuning?: true }>
  /** One alternative measurement action, or an explicit end to tuning without a whole-domain stopping claim. */
  refineBeforeProbe?: (decision: Parameters<NonNullable<OptimStreamProbeOptions['onDecision']>>[0] | undefined,
    probeNomination: { points: readonly CandidateEncodingParameters[]; scoreCapacity: number; dispatchEstimates: readonly (number | undefined)[] }) => Promise<boolean | MixedProbeCompanion | 'defer-to-finalists' | 'unresolved-action-selection' | 'reselect-probe'>
  /** Whole-action-domain economic receipt from the current decision epoch. */
  jointEconomicStop?: () => NonNullable<Parameters<NonNullable<OptimStreamProbeOptions['onDecision']>>[0]['economicStop']> | undefined
  /** The coordinator owns evidence production; scope identity is supplied independently and epoch is engine-owned. */
  lowInnovationScope?: () => Omit<OptimizationStoppingScope, 'epoch' | 'catalogueKeys' | 'phase'> | undefined
  lowInnovationEvidence?: (currentScope: OptimizationStoppingScope) => QualifiedLowInnovationBound | undefined
  initialConcurrentBatchCosts?: ReadonlyMap<string, readonly { elapsedMs: number; predictedMaxMs: number; scoreCapacity: number }[]>
  /** Observe the actual dispatched probe batch, with its pre-reveal state. */
  onConcurrentBatchStart?: (points: readonly CandidateEncodingParameters[], scoreCapacity: number) => void
  onConcurrentBatch?: (receipt: { keys: string[]; completedKeys: string[]; reusedKeys: string[]; compatibleTiming: boolean; deviceIds: (string | null)[]; individualPredictedMs: (number | undefined)[]; elapsedMs: number; predictedMaxMs?: number; scoreCapacity: number; utility?: MarginalUtilityReceipt }) => unknown
  afterMeasurement?: () => Promise<void>
  onExhausted?: () => Promise<void>
}

/** One adaptive proposal and dispatch-budget authority for live optimization. */
export function createOptimizationEngine(deadline: number | (() => number), solverKind: OptimizationSolverKind = 'current-adaptive',
  posteriorOptions?: Parameters<typeof createOptimStreamPosteriorCache>[0]) {
  const currentDeadline = typeof deadline === 'function' ? deadline : () => deadline
  const solver = createOptimizationSolver(solverKind)
  const posteriorCache = createOptimStreamPosteriorCache(posteriorOptions)
  let noProbeFits = false
  let noSafeProbe = false
  let economicStop: Parameters<NonNullable<OptimStreamProbeOptions['onDecision']>>[0]['economicStop']
  let economicStoppingActivated = false
  let lowInnovationScope: OptimizationEngineRun['lowInnovationScope']
  let lowInnovationEvidence: OptimizationEngineRun['lowInnovationEvidence']
  let stoppingEpoch = 0
  let currentLowInnovationBound: QualifiedLowInnovationBound | undefined
  let currentLowInnovationScope: OptimizationStoppingScope | undefined
  let newCoordinateEconomicStop: typeof economicStop
  let deferredToFinalists = false
  let calibratedOptimalityGapUpperBound: number | undefined
  let optimalityGapTolerance: number | undefined
  let dispatchEstimateMs: number | undefined
  const marginalUtilityReceipts: MarginalUtilityReceipt[] = []
  let marginalUtilityReceiptCallback: OptimizationEngineRun['onMarginalUtilityReceipt']
  async function recordMarginalUtilityReceipt(receipt: MarginalUtilityReceipt) {
    marginalUtilityReceipts.push(receipt)
    await marginalUtilityReceiptCallback?.(receipt)
  }
  const liveObservationOrder = new Map<string, number>()
  let revealEpoch = 0
  let lastRecommendationPhase: Parameters<NonNullable<OptimStreamProbeOptions['onDecision']>>[0]['recommendationPhase']
  let lastPrediction: Parameters<NonNullable<OptimStreamProbeOptions['onDecision']>>[0]['prediction']
  let observedForecasts = 0
  let previousSelectionMs: number | undefined
  let previousLookahead: { candidates: number; fantasies: number; wallMs: number } | undefined
  const observedResiduals: OptimStreamForecastResiduals = { logRate: 0, p5: 0, mean: 0, logCambi: 0 }
  const dispatchDeferred = new Set<string>()
  let boundedUnknownObservationAttempted = false
  // Partial tuning may re-enter the same coordinate. Keep only measured,
  // non-overlapping action time until the candidate resolves; never price an
  // unresolved prefix as zero or charge the same prefix twice.
  const pendingMarginalCosts = new Map<string, number>()
  const incompatibleMarginalCandidates = new Set<string>()
  const batchCosts = new Map<string, { elapsedMs: number; predictedMaxMs: number; scoreCapacity: number }[]>()
  const unsupportedKeys = new Set<string>()
  const unresolvedReasons = new Map<string, string>()
  const activeCatalogueSizes = new Set<number>()
  function shouldStopForQualifiedLowInnovation(catalogue: readonly CandidateEncodingParameters[], measurements: readonly MeasuredCandidate[],
    sizeLowerBounds: readonly OptimStreamSizeLowerBound[] | undefined,maximumOutputBytesPerSecond:number|undefined): boolean {
    if (!lowInnovationScope || !lowInnovationEvidence || lastRecommendationPhase !== 'recommendation-search') return false
    const scope = lowInnovationScope()
    if (!scope) return false
    const currentScope: OptimizationStoppingScope = { ...scope, epoch: String(stoppingEpoch),
      phase: 'recommendation-search', catalogueKeys: catalogue.map(candidateEncodingKey) }
    const candidate = lowInnovationEvidence(currentScope)
    const proofs=(sizeLowerBounds??[]).filter(row=>optimStreamSizeLowerBoundExceedsCap(row,maximumOutputBytesPerSecond))
    const resolved = resolvedOptimizationCoordinateKeys(measurements, proofs, unsupportedKeys)
    const stopping = decideOptimizationStopping({ catalogueSize: catalogue.length,
      resolvedCount: currentScope.catalogueKeys.filter(key=>resolved.has(key)).length,
      searchTimedOut: currentDeadline()<=performance.now(), noProbeFitsRemainingBudget: noProbeFits,
      economicStop: economicStoppingActivated ? economicStop : undefined, currentScope, qualifiedLowInnovationBound: candidate })
    currentLowInnovationBound = stopping.reason === 'low-innovation-bound' ? candidate : undefined
    currentLowInnovationScope = currentLowInnovationBound ? currentScope : undefined
    return stopping.reason === 'low-innovation-bound'
  }
  const engine = {
    get unsupportedKeys(): ReadonlySet<string> { return unsupportedKeys },
    get activeCatalogueSizes(): readonly number[] { return [...activeCatalogueSizes].sort((a, b) => a - b) },
    solverKind: solver.kind,
    get noProbeFits() { return noProbeFits },
    get noSafeProbe() { return noSafeProbe },
    get economicStop() { return economicStop },
    get newCoordinateEconomicStop() { return newCoordinateEconomicStop },
    get deferredToFinalists() { return deferredToFinalists },
    get recommendationMarginalUtility() { return [...marginalUtilityReceipts] },
    /** The adaptive coordinator supplies completed, non-overlapping measured
     * actions on their frozen decision projection. Unresolved or reused
     * actions never become invented zero-gain measurements. */
    async recordMeasuredMarginalUtility(before: readonly RecommendationPoint[], after: readonly RecommendationPoint[],
      options: Parameters<typeof measureMarginalUtility>[2]) {
      const receipt=measureMarginalUtility(before,after,options)
      if(receipt) await recordMarginalUtilityReceipt(receipt)
      return receipt
    },
    get calibratedStoppingBound() { return { calibratedOptimalityGapUpperBound, optimalityGapTolerance } },
    get dispatchEstimateMs() { return dispatchEstimateMs },
    /** Interpret the engine's own stopping state consistently across execution and replay. */
    stoppingEvidence(catalogueSize: number, resolvedCount: number, searchTimedOut: boolean) {
      return decideOptimizationStopping({
        catalogueSize, resolvedCount, searchTimedOut,
        noProbeFitsRemainingBudget: noProbeFits,
        noPredictedFeasibleCoordinate: noSafeProbe,
        economicStop: economicStoppingActivated ? economicStop : undefined,
        ...(!lowInnovationScope ? { calibratedOptimalityGapUpperBound, optimalityGapTolerance } : {}),
        currentScope: currentLowInnovationScope, qualifiedLowInnovationBound: currentLowInnovationBound,
      })
    },
    async nextRound(
      signal: AbortSignal | undefined,
      context: OptimizationSolverContext,
    ): Promise<CandidateEncodingParameters[]> {
      activeCatalogueSizes.add(context.catalogue.length)
      if (noProbeFits) return []
      dispatchEstimateMs = undefined
      lastPrediction = undefined
      lastRecommendationPhase = undefined
      const allowed = context.probeOptions?.candidateKeys
      let candidateKeys = allowed
      // Unsupported coordinates are already excluded by every solver and
      // by the measurement policy. Only dispatch deferrals need to restrict
      // the caller's nomination domain here.
      if (dispatchDeferred.size) {
        const eligible = new Set<string>()
        // Both consumers use membership only; the catalogue retains its own
        // traversal order. A restricted caller domain need not rescan it.
        if (allowed) {
          for (const key of allowed) if (!dispatchDeferred.has(key)) eligible.add(key)
        } else {
          for (const point of context.catalogue) {
            const key = candidateEncodingKey(point)
            if (!dispatchDeferred.has(key)) eligible.add(key)
          }
        }
        candidateKeys = eligible
      }
      const remainingMs = currentDeadline() - performance.now()
      const budget = context.probeOptions?.timeBudget
      const selectionStarted = performance.now()
      const point = await solver.nextProbe(signal, {
        ...context,
        probeOptions: {
          ...context.probeOptions,
          candidateKeys,
          unsupportedKeys,
          posteriorCache,
          feasibilityPolicy: context.probeOptions?.feasibilityPolicy?.economics ? {
            ...context.probeOptions.feasibilityPolicy,
            allowBoundedUnknownObservation: !boundedUnknownObservationAttempted,
            ...(solver.kind === 'anchored-replacement-experimental' ? { marginalUtilityReceipts, liveObservationOrder } : {}),
            ...(context.probeOptions.feasibilityPolicy.concurrentAcquisition ? { concurrentAcquisition: true } : {}),
            economics: { ...context.probeOptions.feasibilityPolicy.economics, observedResiduals: { ...observedResiduals }, observedForecasts,
              ...(solver.kind === 'hybrid-adaptive-lexicographic' ? { previousSelectionMs, previousLookahead } : {}) },
          } : context.probeOptions?.feasibilityPolicy,
          timeBudget: Number.isFinite(currentDeadline()) || budget ? {
            ...budget, enforceDispatchFit: Number.isFinite(currentDeadline()) || budget?.enforceDispatchFit,
            remainingMs: Math.max(0, Math.min(remainingMs, budget?.remainingMs ?? Infinity)),
          } : undefined,
          onDecision: decision => {
            noProbeFits = decision.reason === 'objective-no-time-fit'
            noSafeProbe = decision.reason === 'objective-no-safe-coordinate'
            economicStop = decision.economicStop
            calibratedOptimalityGapUpperBound = decision.calibratedOptimalityGapUpperBound
            optimalityGapTolerance = decision.optimalityGapTolerance
            lastPrediction = decision.prediction
            lastRecommendationPhase = decision.recommendationPhase
            const expectedDispatchMs=decision.prediction?.probeWallMs ?? decision.expectedProbeMs
            const upperMultiplier=decision.timingTrace?.qualifiedSupport?.upperMultiplier
            dispatchEstimateMs=expectedDispatchMs===undefined?undefined:expectedDispatchMs*(upperMultiplier??1)
            const proofs = (context.probeOptions?.sizeLowerBounds ?? []).filter(row =>
              optimStreamSizeLowerBoundExceedsCap(row, context.maximumOutputBytesPerSecond))
            const resolved = resolvedOptimizationCoordinateKeys(context.measurements, proofs, unsupportedKeys)
            const unresolvedAttempted = [...context.attempted].filter(key => !resolved.has(key))
              .map(key => ({ key, reason: unresolvedReasons.get(key) ?? 'no-comparable-measurement-or-size-proof' }))
            const optimizerWallMs = performance.now() - selectionStarted
            previousSelectionMs = optimizerWallMs
            const lookahead = decision.economicAssessment?.lookahead
            if (lookahead && lookahead.candidates > 1 && lookahead.fantasies > 0 &&
                Number.isFinite(lookahead.wallMs) && lookahead.wallMs > 0) {
              previousLookahead = { candidates: lookahead.candidates, fantasies: lookahead.fantasies, wallMs: lookahead.wallMs }
            }
            context.probeOptions?.onDecision?.({ ...decision, optimizerWallMs, resolution: { unsupportedCount: unsupportedKeys.size, unresolvedAttempted } })
          },
        },
      })
      if (!point && dispatchDeferred.size && !economicStop && calibratedOptimalityGapUpperBound === undefined) noProbeFits = true
      return point ? [point] : []
    },
    checkDispatch(remainingMs: number, point?: CandidateEncodingParameters) {
      const reason = optimStreamDispatchBudgetBlock(remainingMs, dispatchEstimateMs)
      if (reason === 'predicted-no-fit' && point) dispatchDeferred.add(candidateEncodingKey(point))
      else if (reason) noProbeFits = true
      return reason
    },
    async run(options: OptimizationEngineRun) {
      marginalUtilityReceiptCallback = options.onMarginalUtilityReceipt
      if (options.resumeAfterFinalistAudit) {
        // These are conclusions about the earlier time allocation, not
        // evidence about a coordinate. Keep attempts and posterior state.
        noProbeFits = false
        deferredToFinalists = false
        dispatchDeferred.clear()
      }
      const { catalogue, measurements, attempted, admission, profile, maximumOutputBytesPerSecond,
        nativeBitDepth, signal, ordered, enforceBudget, maximumCandidates, probeWallMs, warmStarts } = options
      economicStoppingActivated = options.feasibilityPolicy?.activateStopping === true
      lowInnovationScope = options.lowInnovationScope
      lowInnovationEvidence = options.lowInnovationEvidence
      stoppingEpoch = 0
      currentLowInnovationBound = undefined
      currentLowInnovationScope = undefined
      const calibrated = options.feasibilityPolicy?.calibration !== undefined
      if (calibrated && (solver.kind !== 'current-adaptive' || ordered || Number.isFinite(currentDeadline()) || enforceBudget ||
        attempted.size || maximumCandidates !== undefined && maximumCandidates !== catalogue.length)) {
        throw new Error('Adaptive calibration requires a fresh, unbounded, full-catalogue current-adaptive run')
      }
      const concurrent = options.concurrentProbes === true
      if (concurrent && (calibrated || ordered || !options.deviceScheduler || maximumCandidates !== undefined || solver.kind !== 'anchored-replacement-experimental'))
        throw new Error('Concurrent probes require the unqualified anchored research policy and stage scheduler')
      const pipelinedPairs=concurrent&&options.pipelinedPairs===true
      const feasibilityPolicy = options.feasibilityPolicy && { ...options.feasibilityPolicy, concurrentAcquisition: concurrent,
        pipelinedPairs,
        jointActionAcquisition: Boolean(options.refineBeforeProbe) && solver.kind === 'anchored-replacement-experimental' }
      type Decision = Parameters<NonNullable<OptimStreamProbeOptions['onDecision']>>[0]
      let latestDecision: Decision | undefined
      const batchDecisions = new Map<string, { decision: Decision | undefined; estimateMs: number | undefined; selectionMs: number | undefined }>()
      if (!options.resumeAfterFinalistAudit) {
        batchCosts.clear()
        for (const [key, rows] of options.initialConcurrentBatchCosts ?? []) batchCosts.set(key,[...rows])
      }
      let activeCatalogueIndex = options.activeCatalogueIndex
      if (activeCatalogueIndex && activeCatalogueIndex.catalogue !== catalogue) throw new Error('Active search index does not belong to this catalogue')
      let nextScoreCapacity=1
      let mixedCompanion: MixedProbeCompanion | undefined
      const devicePair = (points: readonly CandidateEncodingParameters[]) => JSON.stringify(points.map(p=>p.gpuId??null).sort())
      const recommendationPoints = (rows: readonly MeasuredCandidate[], phase?: string): RecommendationPoint[] => {
        const scope=options.feasibilityPolicy?.recommendationSource, cap=maximumOutputBytesPerSecond
        const basis=options.feasibilityPolicy?.recommendationQualityBasis??'symmetric-filtered'
        if(!scope||!Number.isFinite(scope.sourceRate)||scope.sourceRate<=0||scope.retainedRate===undefined||
          cap===undefined||cap<=0||scope.sourceRate-scope.retainedRate!==cap)return []
        const evidenceRows=feasibilityPolicy?.recommendationEvidence?.(rows)??rows
        if (phase !== 'quality-discovery' && feasibilityPolicy?.recommendationTier) {
          const durationSeconds = feasibilityPolicy.economics?.sourceDurationSeconds
          if (scope.sourceBytes === undefined || durationSeconds === undefined) return []
          return measuredRecommendationPoints(evidenceRows, { sourceBytes: scope.sourceBytes,
            durationSeconds, retainedBytesPerSecond: scope.retainedRate, maximumVideoRate: cap,
            candidateKey: candidateEncodingKey, comparable: isComparableOptimStreamObservation,
            qualityBasis: basis, recommendationTier: feasibilityPolicy.recommendationTier }) ?? []
        }
        const decisionRows=phase!=='quality-discovery'&&feasibilityPolicy?.recommendationAdmission
          ? evidenceRows.filter(feasibilityPolicy.recommendationAdmission) : evidenceRows
        return decisionRows.flatMap(row=>{
          const rate=recommendationVideoRate(row), quality=recommendationQuality(row,basis)
          const effort=recommendationEncodeEffort(row)
          const tier=feasibilityPolicy?.recommendationTier?.(row)
          return quality&&isComparableOptimStreamObservation(row)&&rate>0&&rate<cap?
            [{key:candidateEncodingKey(row),mean:quality.mean/100,p5:quality.p5/100,savings:(cap-rate)/scope.sourceRate,
              ...(tier==='space-saver'?{spaceSaverOnly:true}:{}),
              effort:Number.isFinite(effort)&&effort>0?effort:undefined}]:[]
        })
      }
      await runMeasuredSearchRounds({
        signal,
        async nextRound() {
          if (currentDeadline()<=performance.now()) { noProbeFits=true; return [] }
          const pendingKeys = new Set([...attempted].filter(key=>feasibilityPolicy?.tuningWindowCosts?.isPending(key)))
          const slotLimitReached=maximumCandidates!==undefined&&!admission.hasMeasurementSlot(maximumCandidates)
          if (slotLimitReached&&!pendingKeys.size) return []
          // A crash can leave every strict slot committed but no aggregate row.
          // Reassemble existing evidence without inventing a zero-price probe.
          const completePrefix=[...pendingKeys].find(key=>feasibilityPolicy?.tuningWindowCosts?.remainingSeconds(key)===0&&!unsupportedKeys.has(key))
          if (completePrefix!==undefined) {
            const index=(activeCatalogueIndex??=indexActiveOptimStreamSearchCatalogue(catalogue)).exactPositions(completePrefix)[0]
            if(index!==undefined){
              const point=catalogue[index]
              dispatchEstimateMs=undefined;lastPrediction=undefined;lastRecommendationPhase=undefined
              latestDecision={reason:'objective-coverage',point,pending:pendingKeys.size,observations:measurements.length}
              batchDecisions.clear();batchDecisions.set(completePrefix,{decision:latestDecision,estimateMs:undefined,selectionMs:undefined})
              nextScoreCapacity=1;options.onDecision?.(latestDecision)
              return [point]
            }
          }
          if (engine.noProbeFits) return []
          if (ordered) {
            const point = catalogue.find(row => slotLimitReached?pendingKeys.has(candidateEncodingKey(row)):
              !attempted.has(candidateEncodingKey(row))||pendingKeys.has(candidateEncodingKey(row)))
            options.onOrderedChoice?.(point)
            return point ? [point] : []
          }
          for (;;) {
          latestDecision = undefined
          const proposed = await engine.nextRound(signal, {
            catalogue,
            measurements, attempted, profile, maximumOutputBytesPerSecond,
            probeOptions: {
              ...(slotLimitReached?{candidateKeys:pendingKeys}:{}),
              firstProbe: admission.firstProbe,
              reserveSoftwareProbe: !calibrated && maximumCandidates !== undefined &&
                !admission.hasMeasurementSlot(maximumCandidates - 1),
              probeWallMs, warmStarts, stratifiedExploration: options.stratifiedExploration,
              sizeLowerBounds: options.sizeLowerBounds, feasibilityPolicy, onDecision: decision => {
                const bounded=decision.boundedUnknownTiming
                const protectedCostMs=bounded ? bounded.protectedAction.dispatchReservationSeconds*1000 : undefined
                const allowanceRemaining=currentDeadline()-performance.now()
                const unresolvedObservationAllowanceMs=!boundedUnknownObservationAttempted&&protectedCostMs!==undefined&&Number.isFinite(allowanceRemaining)&&
                  allowanceRemaining>protectedCostMs
                    ?maxMinUnresolvedActionAllowance(Math.max(0,allowanceRemaining-protectedCostMs),2):undefined
                latestDecision = { ...decision, ...(unresolvedObservationAllowanceMs===undefined?{}:{unresolvedObservationAllowanceMs}), concurrentPricing: summarizeConcurrentActionDomain(
                  decision.recommendationPhase?.probePricing?.devices, batchCosts,
                  options.deviceScheduler?.maxScoreCapacity ?? 1, concurrent,false,pipelinedPairs) }
                options.onDecision?.(latestDecision)
              },
            },
          })
          batchDecisions.clear()
          nextScoreCapacity=1
          // The current posterior does not supply a qualified cross-candidate
          // joint outcome. Keep the one priced proposal; actual paired
          // fidelity/audit and mixed-action receipts have their own authority.
          const dispatchPoints = proposed
          const first = dispatchPoints[0]
          if (first) batchDecisions.set(candidateEncodingKey(first), {
            decision: latestDecision, estimateMs: dispatchEstimateMs, selectionMs: previousSelectionMs,
          })
          const alternative=solver.kind==='anchored-replacement-experimental'&&options.refineBeforeProbe?
            await options.refineBeforeProbe(latestDecision,{points:dispatchPoints,scoreCapacity:nextScoreCapacity,
              dispatchEstimates:dispatchPoints.map(point=>batchDecisions.get(candidateEncodingKey(point))?.estimateMs)}):false
          if (alternative === 'reselect-probe') {
            if (boundedUnknownObservationAttempted) return []
            stoppingEpoch++
            currentLowInnovationBound = undefined
            currentLowInnovationScope = undefined
            boundedUnknownObservationAttempted = true
            continue
          }
          if(typeof alternative==='object'){
            if(!concurrent||!proposed[0]||alternative.probeKey!==candidateEncodingKey(proposed[0]))
              throw new Error('Mixed action lost its admitted probe nomination')
            mixedCompanion=alternative
            nextScoreCapacity=1
            return [proposed[0]]
          }
          if (alternative === 'unresolved-action-selection') return []
          if (!alternative || alternative === 'defer-to-finalists') {
            signal?.throwIfAborted()
            if (!alternative && shouldStopForQualifiedLowInnovation(catalogue, measurements, options.sizeLowerBounds,maximumOutputBytesPerSecond)) return []
            if (options.refineBeforeProbe && solver.kind === 'anchored-replacement-experimental') {
              // Economic convergence is observational until its shadow
              // evidence has been validated. The caller owns activation.
              const jointStop = !noProbeFits && feasibilityPolicy?.activateStopping === true
                ? options.jointEconomicStop?.() : undefined
              if (jointStop) {
                economicStop = jointStop
                noSafeProbe = false
                return []
              }
              if (economicStop) {
                newCoordinateEconomicStop = economicStop
                economicStop = undefined
              }
            }
            if (alternative === 'defer-to-finalists') {
              deferredToFinalists = true
              return []
            }
            return dispatchPoints
          }
          signal?.throwIfAborted()
          // A completed alternative action invalidates the previous proposal.
          stoppingEpoch++
          currentLowInnovationBound=undefined
          currentLowInnovationScope=undefined
          noProbeFits = false; noSafeProbe = false; economicStop = undefined
          }
        },
        async measureRound(points) {
          const companion=mixedCompanion
          mixedCompanion=undefined
          if(companion&&(points.length!==1||candidateEncodingKey(points[0])!==companion.probeKey))
            throw new Error('Mixed action dispatch changed its frozen coordinate')
          if(concurrent)options.deviceScheduler!.setScoreCapacity(points.length>1?nextScoreCapacity:1)
          if(points.length>1)options.onConcurrentBatchStart?.(points,nextScoreCapacity)
          const batchStartedAt = performance.now()
          const beforeBatch = [...measurements]
          const epoch = revealEpoch++
          const completedKeys = new Set<string>(), reusedKeys = new Set<string>()
          const dispatch = async (point: CandidateEncodingParameters) => {
          const receipt = batchDecisions.get(candidateEncodingKey(point))
          const estimate = receipt ? receipt.estimateMs : dispatchEstimateMs
          const dispatchStartedAt = performance.now()
          const remainingMs = currentDeadline() - dispatchStartedAt
          const block = enforceBudget && optimStreamDispatchBudgetBlock(remainingMs, estimate)
          if (block) {
            if (block === 'predicted-no-fit') dispatchDeferred.add(candidateEncodingKey(point))
            else noProbeFits = true
            options.onDispatchBlocked?.(point, block, remainingMs, estimate)
            return
          }
          const boundedUnknown=receipt?.decision?.boundedUnknownTiming
          const selectedAllowance=(receipt?.decision as {unresolvedObservationAllowanceMs?:number}|undefined)?.unresolvedObservationAllowanceMs
          const protectedAction=boundedUnknown?.protectedAction
          const protectedCostMs=protectedAction?protectedAction.dispatchReservationSeconds*1000:undefined
          const protectedExists=Boolean(protectedAction?.kind==='probe'&&protectedAction.candidateKey!==candidateEncodingKey(point)&&
            Number.isFinite(protectedCostMs)&&protectedCostMs!>0&&
            catalogue.some(candidate=>candidateEncodingKey(candidate)===protectedAction.candidateKey))
          if(boundedUnknown){
            if(estimate!==undefined||!Number.isFinite(selectedAllowance)||selectedAllowance<=0||!enforceBudget||
              !Number.isFinite(remainingMs)||!protectedExists||remainingMs<=protectedCostMs!){
              dispatchDeferred.add(candidateEncodingKey(point))
              unresolvedReasons.set(candidateEncodingKey(point),'protected-priced-action-no-fit')
              boundedUnknownObservationAttempted=true
              return false
            }
          }
          attempted.add(candidateEncodingKey(point))
          options.onProbeStart?.(point, Math.max(0, currentDeadline() - performance.now()))
          const unknownAlternatives = (receipt?.decision as { coldUnpricedAlternativeCount?: number } | undefined)?.coldUnpricedAlternativeCount
          const localAllowanceMs = enforceBudget && Number.isFinite(remainingMs) && estimate === undefined
            ? boundedUnknown&&protectedExists&&remainingMs>protectedCostMs!
              ? Math.min(selectedAllowance!,maxMinUnresolvedActionAllowance(Math.max(0,remainingMs-protectedCostMs!),2))
              : unknownAlternatives!==undefined&&unknownAlternatives>=2
                ?maxMinUnresolvedActionAllowance(Math.max(0,remainingMs),unknownAlternatives):undefined
            :undefined
          if(protectedExists&&localAllowanceMs!==undefined)boundedUnknownObservationAttempted=true
          let localTimeout: AbortSignal | undefined
          let actionSignal = signal
          try {
          const actionDeadline = dispatchStartedAt + (localAllowanceMs ?? Number.POSITIVE_INFINITY)
          const remainingAllowance = actionDeadline - performance.now()
          if (localAllowanceMs !== undefined && remainingAllowance <= 0) {
            dispatchDeferred.add(candidateEncodingKey(point))
            unresolvedReasons.set(candidateEncodingKey(point), 'local-action-expiry')
            return false
          }
          if (localAllowanceMs !== undefined) {
            localTimeout = AbortSignal.timeout(Math.floor(remainingAllowance))
            actionSignal = signal ? AbortSignal.any([signal, localTimeout]) : localTimeout
          }
          const admitted = await admission.admit(point, actionSignal)
          actionSignal?.throwIfAborted()
          if (!admitted) {
            const reason = admission.unsupportedReason(point)
            if (reason && !ordered && !calibrated) {
              // The admission authority scopes explicit negative feature
              // evidence to matching encoder/device and requested feature.
              for (const coordinate of catalogue) if (admission.unsupportedReason(coordinate))
                unsupportedKeys.add(candidateEncodingKey(coordinate))
            } else unresolvedReasons.set(candidateEncodingKey(point), 'encoder-admission-unverified')
            options.onAdmissionRejected?.(point, reason && !ordered && !calibrated ? 'unsupported' : 'unverified')
            return
          }
          const before = measurements.length
          const evidence=await options.measure(point, dispatchStartedAt, receipt?.decision, actionSignal, localTimeout)
          const key = candidateEncodingKey(point)
          const actionCostMs = performance.now() - dispatchStartedAt + (receipt?.selectionMs ?? 0)
          if(evidence){
            if(!Number.isSafeInteger(evidence.reusedWindowCount)||evidence.reusedWindowCount<0)throw new Error('Invalid tuning window reuse evidence')
            if(evidence.reusedWindowCount>0) {
              reusedKeys.add(key)
              incompatibleMarginalCandidates.add(key)
            }
            if(evidence.partialTuning) {
              if(companion || points.length>1) incompatibleMarginalCandidates.add(key)
              else pendingMarginalCosts.set(key, (pendingMarginalCosts.get(key) ?? 0) + actionCostMs)
              unresolvedReasons.set(key,'partial-tuning')
              return
            }
          }
          const resolvedKey=key
          const prefixCostMs = pendingMarginalCosts.get(key)
          if(prefixCostMs!==undefined&&(companion||points.length>1)) incompatibleMarginalCandidates.add(key)
          const marginalCostMs = (prefixCostMs ?? 0) + actionCostMs
          pendingMarginalCosts.delete(key)
          if(measurements.slice(before).some(row=>candidateEncodingKey(row)===resolvedKey&&isComparableOptimStreamObservation(row))||
              maximumOutputBytesPerSecond!==undefined&&options.sizeLowerBounds?.some(row=>candidateEncodingKey(row)===resolvedKey&&
                optimStreamSizeLowerBoundExceedsCap(row, maximumOutputBytesPerSecond)))
            unresolvedReasons.delete(resolvedKey)
          if(estimate!==undefined)boundedUnknownObservationAttempted=false
          if (solver.kind === 'anchored-replacement-experimental') {
            const key = candidateEncodingKey(point)
            if (!liveObservationOrder.has(key)) liveObservationOrder.set(key, epoch)
          }
          // Compare predictions only against newly acquired evidence. Widen
          // subsequent economic envelopes on misses; never label these
          // adaptively selected residuals an independent-title certificate.
          const prediction = receipt ? receipt.decision?.prediction : lastPrediction
          const recommendationPhase = receipt ? receipt.decision?.recommendationPhase : lastRecommendationPhase
          const phase = recommendationPhase?.phase
          const scope = options.feasibilityPolicy?.recommendationSource
          const cap = maximumOutputBytesPerSecond
          if (!companion && points.length === 1 && solver.kind === 'anchored-replacement-experimental' &&
              !recommendationPhase?.firstAdmissibleDiscovery &&
              (phase === 'quality-discovery' || phase === 'recommendation-search') &&
              scope && Number.isFinite(scope.sourceRate) && scope.sourceRate > 0 &&
              scope.retainedRate !== undefined && cap !== undefined && cap > 0 &&
              scope.sourceRate - scope.retainedRate === cap) {
            const qualityBasis = options.feasibilityPolicy?.recommendationQualityBasis ?? 'symmetric-filtered'
            const observed = measurements.slice(before).some(row => candidateEncodingKey(row) === key &&
              isComparableOptimStreamObservation(row) && recommendationQuality(row, qualityBasis))
            const rejected = options.sizeLowerBounds?.some(row => candidateEncodingKey(row) === key &&
              optimStreamSizeLowerBoundExceedsCap(row, cap))
            // A proven sample-size rejection is a zero-gain observation.
            // Unresolved actions are excluded rather than imputed as zero.
            if (!incompatibleMarginalCandidates.has(key) && (observed || rejected)) {
              const receipt = measureMarginalUtility(recommendationPoints(measurements.slice(0, before),phase), recommendationPoints(measurements,phase), {
                phase, effortReference: prediction?.recommendationAcquisition?.effortReference,
                costSeconds: marginalCostMs / 1000,
              })
              if (receipt) await recordMarginalUtilityReceipt(receipt)
            }
          }
          if (options.feasibilityPolicy?.economics && prediction && (prediction.qualityBasis === 'primary-reference' ||
              solver.kind === 'anchored-replacement-experimental' && prediction.qualityBasis === 'symmetric-filtered') &&
              prediction.sizeLowerBytesPerSecond !== undefined && prediction.sizeLowerBytesPerSecond > 0 &&
              prediction.qualityUpper !== undefined) {
            const actual = measurements.slice(before).find(row => candidateEncodingKey(row) === candidateEncodingKey(point) &&
              isComparableOptimStreamObservation(row))
            const quality = actual && recommendationQuality(actual, prediction.qualityBasis)
            if (actual && quality) {
              observedForecasts++
              observedResiduals.logRate = Math.max(observedResiduals.logRate, Math.log(prediction.sizeLowerBytesPerSecond /
                recommendationVideoRate(actual)))
              observedResiduals.p5 = Math.max(observedResiduals.p5, quality.p5 / 100 - prediction.qualityUpper)
              if (prediction.meanUpper !== undefined)
                observedResiduals.mean = Math.max(observedResiduals.mean, quality.mean / 100 - prediction.meanUpper)
              if (prediction.cambiLower !== undefined && Number.isFinite(actual.cambiMean) && actual.cambiMean >= 0)
                observedResiduals.logCambi = Math.max(observedResiduals.logCambi,
                  Math.log1p(prediction.cambiLower) - Math.log1p(actual.cambiMean))
              const effort = recommendationEncodeEffort(actual)
              if (prediction.encodeEffortLower !== undefined && Number.isFinite(effort) && effort > 0)
                observedResiduals.logEncodeEffort = Math.max(observedResiduals.logEncodeEffort ?? 0,
                  Math.log1p(prediction.encodeEffortLower) - Math.log1p(effort))
            }
          }
          return true
          } catch (error) {
            const localAbort = localTimeout?.aborted && !signal?.aborted &&
              (error === localTimeout.reason || (error instanceof Error && error.cause === localTimeout.reason))
            if (localAbort) {
              dispatchDeferred.add(candidateEncodingKey(point))
              unresolvedReasons.set(candidateEncodingKey(point), 'local-action-expiry')
              return false
            }
            throw error
          }
          }
          // The measurement service owns stage leases; never nest a
          // whole-probe lease around preparation, encode or scoring.
          let completed = false
          const runProbe=async(point: CandidateEncodingParameters)=>{
            if(await dispatch(point)){completed=true;completedKeys.add(candidateEncodingKey(point))}
          }
          if(companion){
            let companionCompleted=false
            await runOptimizationProbeBatch([()=>runProbe(points[0]),async()=>{companionCompleted=await companion.execute()}],run=>run())
            const key=companion.probeKey,cap=maximumOutputBytesPerSecond
            const basis=options.feasibilityPolicy?.recommendationQualityBasis??'symmetric-filtered'
            const observed=measurements.slice(beforeBatch.length).some(row=>candidateEncodingKey(row)===key&&
              isComparableOptimStreamObservation(row)&&recommendationQuality(row,basis))
            const rejected=cap!==undefined&&options.sizeLowerBounds?.some(row=>candidateEncodingKey(row)===key&&
              optimStreamSizeLowerBoundExceedsCap(row, cap))
            await companion.settle({probeResolved:completedKeys.has(key)&&Boolean(observed||rejected),companionCompleted,
              elapsedMs:performance.now()-batchStartedAt})
            completed ||= companionCompleted
          }else await runOptimizationProbeBatch(points,runProbe)
          if (points.length > 1) {
            const elapsedMs = performance.now() - batchStartedAt
            const scope = options.feasibilityPolicy?.recommendationSource
            const cap = maximumOutputBytesPerSecond
            const qualityBasis = options.feasibilityPolicy?.recommendationQualityBasis ?? 'symmetric-filtered'
            let utility: MarginalUtilityReceipt | undefined
            if (scope && Number.isFinite(scope.sourceRate) && scope.sourceRate > 0 &&
                scope.retainedRate !== undefined && cap !== undefined && cap > 0 && scope.sourceRate - scope.retainedRate === cap) {
              const actions = points.map(point => {
                const key = candidateEncodingKey(point), receipt = batchDecisions.get(key)
                const observed = measurements.slice(beforeBatch.length).some(row => candidateEncodingKey(row) === key &&
                  isComparableOptimStreamObservation(row) && recommendationQuality(row, qualityBasis))
                const rejected = options.sizeLowerBounds?.some(row => candidateEncodingKey(row) === key &&
                  optimStreamSizeLowerBoundExceedsCap(row, cap))
                return { resolved: !incompatibleMarginalCandidates.has(key) && completedKeys.has(key) && Boolean(observed || rejected),
                  phase: receipt?.decision?.recommendationPhase?.phase,
                  effortReference: receipt?.decision?.prediction?.recommendationAcquisition?.effortReference,
                  selectionMs: receipt?.selectionMs }
              })
              utility = measureBatchMarginalUtility(recommendationPoints(beforeBatch,actions[0]?.phase), recommendationPoints(measurements,actions[0]?.phase), actions, elapsedMs)
              if (utility) await recordMarginalUtilityReceipt(utility)
            }
            const estimates=points.map(point=>batchDecisions.get(candidateEncodingKey(point))?.estimateMs)
            const predictedMaxMs=estimates.every(ms=>ms!==undefined&&Number.isFinite(ms)&&ms>0)?Math.max(...estimates as number[]):undefined
            const compatibleTiming=reusedKeys.size===0&&completedKeys.size===points.length
            if(utility&&predictedMaxMs!==undefined)recordCompatibleConcurrentProbeTiming(batchCosts,devicePair(points),
              {elapsedMs,predictedMaxMs,scoreCapacity:nextScoreCapacity,compatibleTiming})
            await options.onConcurrentBatch?.({ keys: points.map(candidateEncodingKey), completedKeys:[...completedKeys], reusedKeys:[...reusedKeys],compatibleTiming,
              deviceIds:points.map(point=>point.gpuId??null),
              individualPredictedMs:estimates,elapsedMs,predictedMaxMs,scoreCapacity:nextScoreCapacity,utility })
          }
          if(concurrent)options.deviceScheduler!.setScoreCapacity(1)
          if (completed) await options.afterMeasurement?.()
          stoppingEpoch++
          currentLowInnovationBound = undefined
          currentLowInnovationScope = undefined
        },
        onExhausted: options.onExhausted,
      })
    },
  }
  return engine
}
