import { activeOptimStreamSearchCatalogue, indexActiveOptimStreamSearchCatalogue, candidateEncodingKey, resolvedOptimizationCoordinateKeys, isComparableOptimStreamObservation, type CandidateEncodingParameters, type MeasuredCandidate, type OptimStreamProbeOptions, type createOptimStreamControlVerification } from './MeasuredOptimizationPolicy'
import { measureMarginalUtility, measureBatchMarginalUtility, estimateConcurrentRecommendationPair, planConcurrentQuadratureRefinement, chooseConcurrentScoreCapacity, summarizeConcurrentActionDomain, measuredRecommendationPoints, recommendationQuality, recommendationVideoRate, recommendationEncodeEffort, type MarginalUtilityReceipt, type RecommendationPoint } from './OptimStreamRecommendationSet.mjs'
import { createOptimStreamPosteriorCache, type OptimStreamSizeLowerBound, type OptimStreamForecastResiduals } from './OptimStreamObjective'
import { runMeasuredSearchRounds, isSampledSavingsImpossible, OptimStreamTerminationError } from './MeasuredOptimizationService'
import { createOptimizationSolver, type OptimizationSolverContext, type OptimizationSolverKind } from './OptimizationSolver'
import { decideOptimizationStopping, optimStreamDispatchBudgetBlock } from './OptimizationStoppingDecision'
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
    for (let index = 0; index < waiting.length;) {
      const job = waiting[index]
      if (job.signal?.aborted) { waiting.splice(index, 1); job.cancel(); continue }
      const hostBlocked = job.gpuId === scoreLane && waiting.slice(0,index).some(row => row.gpuId === hostLane)
      const available = !scoringBatchLease && (job.gpuId === undefined ? active.size === 0 && activeScores === 0 :
        !active.has(undefined) && (job.gpuId === scoreLane
          ? !hostBlocked && !active.has(hostLane) && activeScores < scoreCapacity
          : !active.has(job.gpuId) && (job.gpuId !== hostLane || activeScores === 0)))
      if (!available) {
        // Do not starve a CPU-only probe by admitting more GPU work ahead of it.
        if (job.gpuId === undefined) break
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
  measure: (point: CandidateEncodingParameters, dispatchStartedAt: number, dispatchDecision?: Parameters<NonNullable<OptimStreamProbeOptions['onDecision']>>[0]) => Promise<void | { reusedWindowCount: number; partialTuning?: true }>
  /** One alternative measurement action, or an explicit end to tuning without a whole-domain stopping claim. */
  refineBeforeProbe?: (decision: Parameters<NonNullable<OptimStreamProbeOptions['onDecision']>>[0] | undefined,
    probeNomination: { points: readonly CandidateEncodingParameters[]; scoreCapacity: number; dispatchEstimates: readonly (number | undefined)[] }) => Promise<boolean | MixedProbeCompanion | 'defer-to-finalists' | 'return-audited-finalists'>
  /** Whole-action-domain economic receipt from the current decision epoch. */
  jointEconomicStop?: () => NonNullable<Parameters<NonNullable<OptimStreamProbeOptions['onDecision']>>[0]['economicStop']> | undefined
  initialConcurrentBatchCosts?: ReadonlyMap<string, readonly { elapsedMs: number; predictedMaxMs: number; scoreCapacity: number }[]>
  /** Observe the actual dispatched probe batch, with its pre-reveal state. */
  onConcurrentBatchStart?: (points: readonly CandidateEncodingParameters[], scoreCapacity: number) => void
  onConcurrentBatch?: (receipt: { keys: string[]; completedKeys: string[]; reusedKeys: string[]; compatibleTiming: boolean; deviceIds: (string | null)[]; individualPredictedMs: (number | undefined)[]; elapsedMs: number; predictedMaxMs?: number; scoreCapacity: number; utility?: MarginalUtilityReceipt }) => unknown
  onConcurrentChoice?: (receipt: { keys: string[]; selected: boolean; estimatedBatchSeconds: number; costEvidence: string;
    costSamples: number; scoreCapacity: number; capacityTrial: boolean; firstGain: number; secondGain: number; pairGain: number; scenarios: number;
    inferenceMs?: number; quadratureOrder?: number; evaluations?: number; numericalChange?: number;
    precision?: ReturnType<typeof planConcurrentQuadratureRefinement> }) => void
  afterMeasurement?: () => Promise<void>
  onExhausted?: () => Promise<void>
}

/** One adaptive proposal and dispatch-budget authority for live optimization. */
export function createOptimizationEngine(deadline: number | (() => number), solverKind: OptimizationSolverKind = 'current-adaptive') {
  const currentDeadline = typeof deadline === 'function' ? deadline : () => deadline
  const solver = createOptimizationSolver(solverKind)
  const posteriorCache = createOptimStreamPosteriorCache()
  let noProbeFits = false
  let noSafeProbe = false
  let economicStop: Parameters<NonNullable<OptimStreamProbeOptions['onDecision']>>[0]['economicStop']
  let newCoordinateEconomicStop: typeof economicStop
  let deferredToFinalists = false
  let calibratedOptimalityGapUpperBound: number | undefined
  let optimalityGapTolerance: number | undefined
  let dispatchEstimateMs: number | undefined
  const marginalUtilityReceipts: MarginalUtilityReceipt[] = []
  const liveObservationOrder = new Map<string, number>()
  let revealEpoch = 0
  let lastRecommendationPhase: Parameters<NonNullable<OptimStreamProbeOptions['onDecision']>>[0]['recommendationPhase']
  let lastPrediction: Parameters<NonNullable<OptimStreamProbeOptions['onDecision']>>[0]['prediction']
  let observedForecasts = 0
  let previousSelectionMs: number | undefined
  let previousLookahead: { candidates: number; fantasies: number; wallMs: number } | undefined
  const observedResiduals: OptimStreamForecastResiduals = { logRate: 0, p5: 0, mean: 0, logCambi: 0 }
  const dispatchDeferred = new Set<string>()
  const batchCosts = new Map<string, { elapsedMs: number; predictedMaxMs: number; scoreCapacity: number }[]>()
  const unsupportedKeys = new Set<string>()
  const unresolvedReasons = new Map<string, string>()
  const activeCatalogueSizes = new Set<number>()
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
    recordMeasuredMarginalUtility(before: readonly RecommendationPoint[], after: readonly RecommendationPoint[],
      options: Parameters<typeof measureMarginalUtility>[2]) {
      const receipt=measureMarginalUtility(before,after,options)
      if(receipt)marginalUtilityReceipts.push(receipt)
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
        economicStop, calibratedOptimalityGapUpperBound, optimalityGapTolerance,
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
      if (dispatchDeferred.size || unsupportedKeys.size) {
        const eligible = new Set<string>()
        // Preserve catalogue order, but do not allocate full key and filtered
        // arrays on every dispatch after a coordinate is deferred or rejected.
        for (const point of context.catalogue) {
          const key = candidateEncodingKey(point)
          if (!dispatchDeferred.has(key) && !unsupportedKeys.has(key) && (!allowed || allowed.has(key))) eligible.add(key)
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
            dispatchEstimateMs = decision.prediction?.probeWallMs ?? decision.expectedProbeMs
            const proofs = (context.probeOptions?.sizeLowerBounds ?? []).filter(row =>
              isSampledSavingsImpossible(row.prefixOutputBytes, row.plannedSampleDurationSeconds, context.maximumOutputBytesPerSecond))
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
      if (options.resumeAfterFinalistAudit) {
        // These are conclusions about the earlier time allocation, not
        // evidence about a coordinate. Keep attempts and posterior state.
        noProbeFits = false
        deferredToFinalists = false
        dispatchDeferred.clear()
      }
      const { catalogue, measurements, attempted, admission, profile, maximumOutputBytesPerSecond,
        nativeBitDepth, signal, ordered, enforceBudget, maximumCandidates, probeWallMs, warmStarts } = options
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
            catalogue: calibrated ? catalogue : activeOptimStreamSearchCatalogue(catalogue, measurements, nativeBitDepth, attempted,
              admission.firstProbe ? warmStarts?.filter(seed => seed.sameSource).map(seed => seed.candidateKey) : undefined,
              activeCatalogueIndex ??= indexActiveOptimStreamSearchCatalogue(catalogue)),
            measurements, attempted, profile, maximumOutputBytesPerSecond,
            probeOptions: {
              ...(slotLimitReached?{candidateKeys:pendingKeys}:{}),
              firstProbe: admission.firstProbe,
              reserveSoftwareProbe: !calibrated && maximumCandidates !== undefined &&
                !admission.hasMeasurementSlot(maximumCandidates - 1),
              probeWallMs, warmStarts, stratifiedExploration: options.stratifiedExploration,
              sizeLowerBounds: options.sizeLowerBounds, feasibilityPolicy, onDecision: decision => {
                latestDecision = { ...decision, concurrentPricing: summarizeConcurrentActionDomain(
                  decision.recommendationPhase?.probePricing?.devices, batchCosts,
                  options.deviceScheduler?.maxScoreCapacity ?? 1, concurrent,pipelinedPairs) }
                options.onDecision?.(latestDecision)
              },
            },
          })
          batchDecisions.clear()
          nextScoreCapacity=1
          // Price the compatible pair before choosing another action, so a
          // singleton cannot hide a higher-valued concurrent acquisition.
          const nominateConcurrent = async () => {
            const first = proposed[0]
            if (!first) return proposed
            const firstKey = candidateEncodingKey(first)
            batchDecisions.set(firstKey, { decision: latestDecision, estimateMs: dispatchEstimateMs, selectionMs: previousSelectionMs })
            const firstAcquisition=latestDecision?.prediction?.recommendationAcquisition
            if (!concurrent || admission.firstProbe || (!pipelinedPairs&&first.gpuId === undefined) ||
                latestDecision?.recommendationPhase?.phase!=='recommendation-search' || !firstAcquisition?.channels) return proposed
            const allowed = new Set<string>()
            for (const point of catalogue) {
              if (!(pipelinedPairs ? point.gpuId !== undefined || first.gpuId !== undefined : point.gpuId !== undefined && point.gpuId !== first.gpuId)) continue
              const key = candidateEncodingKey(point)
              if (key !== firstKey && (slotLimitReached?pendingKeys.has(key):!attempted.has(key)||pendingKeys.has(key))) allowed.add(key)
            }
            if (!allowed.size) return proposed
            // Nominate a second lane from the same revealed observations.
            // Restricted nomination is never evidence for global stopping.
            const saved = { noProbeFits, noSafeProbe, economicStop, calibratedOptimalityGapUpperBound,
              optimalityGapTolerance, dispatchEstimateMs, lastPrediction, lastRecommendationPhase, previousSelectionMs }
            let secondDecision: Decision | undefined
            const second = await engine.nextRound(signal, { catalogue, measurements,
              attempted: new Set(attempted).add(firstKey), profile, maximumOutputBytesPerSecond,
              probeOptions: { candidateKeys: allowed, firstProbe: false, probeWallMs, warmStarts,
                stratifiedExploration: options.stratifiedExploration,
                sizeLowerBounds: options.sizeLowerBounds, feasibilityPolicy,
                onDecision: decision => {
                  secondDecision = { ...decision, restrictedNomination: true }
                  options.onDecision?.(secondDecision)
                } } })
            const extra = second[0]
            const extraEstimate = dispatchEstimateMs, extraSelection = previousSelectionMs
            ;({ noProbeFits, noSafeProbe, economicStop, calibratedOptimalityGapUpperBound,
              optimalityGapTolerance, dispatchEstimateMs, lastPrediction, lastRecommendationPhase, previousSelectionMs } = saved)
            if (!extra || !allowed.has(candidateEncodingKey(extra))) return proposed
            const secondAcquisition=secondDecision?.prediction?.recommendationAcquisition
            const scope=options.feasibilityPolicy?.recommendationSource,cap=maximumOutputBytesPerSecond
            if(!secondAcquisition?.channels||secondDecision?.recommendationPhase?.phase!=='recommendation-search'||
              firstAcquisition.effortReference!==secondAcquisition.effortReference||
              JSON.stringify(firstAcquisition.axes)!==JSON.stringify(secondAcquisition.axes)||
              JSON.stringify(firstAcquisition.incumbentKeys)!==JSON.stringify(secondAcquisition.incumbentKeys)||
              !scope||cap===undefined||saved.dispatchEstimateMs===undefined||extraEstimate===undefined)return proposed
            const firstSeconds=saved.dispatchEstimateMs/1000,secondSeconds=extraEstimate/1000
            const points=recommendationPoints(measurements)
            const firstAction={key:firstKey,channels:firstAcquisition.channels}
            const secondAction={key:candidateEncodingKey(extra),channels:secondAcquisition.channels}
            const pairOptions={effortReference:firstAcquisition.effortReference,savingsScale:cap/scope.sourceRate}
            const pairStarted=performance.now()
            const coarse=estimateConcurrentRecommendationPair(points,firstAction,secondAction,pairOptions)
            const valuation=latestDecision?.recommendationPhase?.marginalValuation
            const precision=planConcurrentQuadratureRefinement(coarse,firstAction,secondAction,{
              elapsedSeconds:(performance.now()-pairStarted)/1000,
              opportunityRate:valuation?.phase==='recommendation-search'&&valuation.effortReference===pairOptions.effortReference?valuation.rate:undefined,
              remainingSeconds:(currentDeadline()-performance.now())/1000})
            const value=precision?.admitted?
              estimateConcurrentRecommendationPair(points,firstAction,secondAction,{...pairOptions,quadratureOrder:precision.quadratureOrder})??coarse:coarse
            const inferenceMs=performance.now()-pairStarted
            const history=batchCosts.get(devicePair([first,extra]))??[]
            const cost=chooseConcurrentScoreCapacity(firstSeconds,secondSeconds,history,options.deviceScheduler!.maxScoreCapacity)
            if(!value||!cost)return proposed
            // CPU encode is deliberately exclusive; on a cold mixed pair
            // price the sum, not hypothetical independent GPU throughput.
            if(!history.length&&(first.gpuId===undefined||extra.gpuId===undefined)){
              cost.costSeconds=firstSeconds+secondSeconds
              cost.evidence='exclusive-cpu-cold-pair'
            }
            const batchSeconds=cost.costSeconds+((extraSelection??0)+inferenceMs)/1000
            const selected=batchSeconds<=(currentDeadline()-performance.now())/1000&&value.pairGain>0&&
              value.pairGain/batchSeconds>Math.max(0,value.firstGain/firstSeconds,value.secondGain/secondSeconds)
            options.onConcurrentChoice?.({keys:[first,extra].map(candidateEncodingKey),selected,
              estimatedBatchSeconds:batchSeconds,costEvidence:cost.evidence,costSamples:cost.samples,
              scoreCapacity:cost.scoreCapacity,capacityTrial:cost.trial,inferenceMs,precision,
              ...(coarse&&value.quadratureOrder!==coarse.quadratureOrder?{numericalChange:Math.abs(value.pairGain-coarse.pairGain)}:{}),...value})
            if(!selected)return proposed
            nextScoreCapacity=cost.scoreCapacity
            if(latestDecision) latestDecision={...latestDecision,concurrentProposal:{
              costSeconds:batchSeconds,gainPerSecond:value.pairGain/batchSeconds}}
            batchDecisions.set(candidateEncodingKey(extra), { decision: secondDecision, estimateMs: extraEstimate,
              selectionMs: (extraSelection??0)+inferenceMs })
            return [first, extra]
          }
          const dispatchPoints = await nominateConcurrent()
          const alternative=solver.kind==='anchored-replacement-experimental'&&options.refineBeforeProbe?
            await options.refineBeforeProbe(latestDecision,{points:dispatchPoints,scoreCapacity:nextScoreCapacity,
              dispatchEstimates:dispatchPoints.map(point=>batchDecisions.get(candidateEncodingKey(point))?.estimateMs)}):false
          if(typeof alternative==='object'){
            if(!concurrent||!proposed[0]||alternative.probeKey!==candidateEncodingKey(proposed[0]))
              throw new Error('Mixed action lost its admitted probe nomination')
            mixedCompanion=alternative
            nextScoreCapacity=1
            return [proposed[0]]
          }
          if (alternative === 'return-audited-finalists') return []
          if (!alternative || alternative === 'defer-to-finalists') {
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
          attempted.add(candidateEncodingKey(point))
          options.onProbeStart?.(point, Math.max(0, currentDeadline() - performance.now()))
          if (!await admission.admit(point, signal)) {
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
          const evidence=await options.measure(point, dispatchStartedAt, receipt?.decision)
          if(evidence){
            if(!Number.isSafeInteger(evidence.reusedWindowCount)||evidence.reusedWindowCount<0)throw new Error('Invalid tuning window reuse evidence')
            if(evidence.reusedWindowCount>0)reusedKeys.add(candidateEncodingKey(point))
            if(evidence.partialTuning) {
              unresolvedReasons.set(candidateEncodingKey(point),'partial-tuning')
              return
            }
          }
          const resolvedKey=candidateEncodingKey(point)
          if(measurements.slice(before).some(row=>candidateEncodingKey(row)===resolvedKey&&isComparableOptimStreamObservation(row))||
              maximumOutputBytesPerSecond!==undefined&&options.sizeLowerBounds?.some(row=>candidateEncodingKey(row)===resolvedKey&&
                isSampledSavingsImpossible(row.prefixOutputBytes,row.plannedSampleDurationSeconds,maximumOutputBytesPerSecond)))
            unresolvedReasons.delete(resolvedKey)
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
            const key = candidateEncodingKey(point)
            const qualityBasis = options.feasibilityPolicy?.recommendationQualityBasis ?? 'symmetric-filtered'
            const observed = measurements.slice(before).some(row => candidateEncodingKey(row) === key &&
              isComparableOptimStreamObservation(row) && recommendationQuality(row, qualityBasis))
            const rejected = options.sizeLowerBounds?.some(row => candidateEncodingKey(row) === key &&
              isSampledSavingsImpossible(row.prefixOutputBytes, row.plannedSampleDurationSeconds, cap))
            // A proven sample-size rejection is a zero-gain observation.
            // Unresolved actions are excluded rather than imputed as zero.
            if (observed || rejected) {
              const receipt = measureMarginalUtility(recommendationPoints(measurements.slice(0, before),phase), recommendationPoints(measurements,phase), {
                phase, effortReference: prediction?.recommendationAcquisition?.effortReference,
                costSeconds: (performance.now() - dispatchStartedAt + (previousSelectionMs ?? 0)) / 1000,
              })
              if (receipt) marginalUtilityReceipts.push(receipt)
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
              isSampledSavingsImpossible(row.prefixOutputBytes,row.plannedSampleDurationSeconds,cap))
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
                  isSampledSavingsImpossible(row.prefixOutputBytes, row.plannedSampleDurationSeconds, cap))
                return { resolved: completedKeys.has(key) && Boolean(observed || rejected),
                  phase: receipt?.decision?.recommendationPhase?.phase,
                  effortReference: receipt?.decision?.prediction?.recommendationAcquisition?.effortReference,
                  selectionMs: receipt?.selectionMs }
              })
              utility = measureBatchMarginalUtility(recommendationPoints(beforeBatch,actions[0]?.phase), recommendationPoints(measurements,actions[0]?.phase), actions, elapsedMs)
              if (utility) marginalUtilityReceipts.push(utility)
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
        },
        onExhausted: options.onExhausted,
      })
    },
  }
  return engine
}
