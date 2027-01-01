import {isCambiEncoding,sameCambiEncoding} from '../OptimizationMetricContract.mjs'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { access as fsAccess, mkdir, readFile, readdir } from 'node:fs/promises'
import Database from 'better-sqlite3'
import type { OptimStreamStorage } from './OptimStreamDataDirectory.mjs'
import path from 'node:path'

import { candidateEncodingKey, candidateFamilyKey, type CandidateEncodingParameters, type MeasuredCandidate, type MeasuredCandidateSample, VMAF_LOW_PERCENTILE, spaceSaverOutputLimit, SPACE_SAVER_MINIMUM_SAVINGS_FRACTION } from '../MeasuredOptimizationPolicy'
import type { OptimizationStageTiming } from '../OptimizationEngine'
import { recommendationQuality, recommendationVideoRate, recommendationEncodeEffort, type MarginalUtilityTrajectory } from '../OptimStreamRecommendationSet.mjs'
import type { OptimStreamUnweightedSizeLowerBound as OptimStreamSizeLowerBound, OptimStreamTransferObservation } from '../OptimStreamObjective'
import type { FileAnalysisResult } from '../MediaFileAnalyzer'
import { samplePanelResponseFingerprint, summarizeFrameScores, reindexMeasuredWindowSample, poolMeasuredStructuralVmaf, poolProgressiveAuditCandidate, isValidFrameScoreVector, validTuningWindowBinding, sameTuningWindowBinding, type TuningWindowBinding, type TuningWindowReceipt } from './SamplePanelResponse'
import { validMeasuredRateControl, parseMeasuredEncoderControl } from './OptimizationEncoderPolicy'
import { hasValidMeasuredCandidateMetrics, isOptimizationMetricBasis, sameOptimizationMetricContract, type OptimizationMetricBasis, VMAF_SCORE_MAXIMUM } from '../OptimizationMetricBasis'
import { optimStreamCommandFingerprint, optimStreamMeasurementKey, optimStreamObservationMatches } from './OptimStreamSourceIdentity.mjs'
import { isSourceContentDescriptor, isFinitePanelBounds, planMeasuredSampleWindows, summarizeStratifiedPanel, type SourceContentDescriptor, type SelectedPanelPrefixSample } from './MeasuredSamplePlan'
import { selectionReceipt } from '../../../shared/optimstream-protocol.mjs'
import { selectionApprovalBinding, approvedAuditScope, approvedTuningScope, qualifiedObservationFingerprint, validateFrozenSamplingPlan } from '../OptimizationFinalistValidation.mjs'

/** The durable observation deliberately has no source/sample path.  Paths are
 * run-local implementation details and must never become a cache identity. */
export type CachedOptimStreamCandidate = Omit<MeasuredCandidate, 'samplePaths'>

export interface ConcurrentBatchCostReceipt {
  kind: 'probe' | 'refine' | 'qualify' | 'audit' | 'mixed' | 'probe-refine' | 'probe-qualify'
  keys: string[]
  deviceIds: (string | null)[]
  elapsedMs: number
  predictedMaxMs: number
  individualPredictedMs: number[]
  scoreCapacity: number
}

function validConcurrentBatchCost(row: ConcurrentBatchCostReceipt): boolean {
  return Boolean(row && ['probe','refine','qualify','audit','mixed','probe-refine','probe-qualify'].includes(row.kind) &&
    Array.isArray(row.keys) && row.keys.length===2 && row.keys.every(key=>typeof key==='string'&&key.length>0) &&
    new Set(row.keys).size===2 && Array.isArray(row.deviceIds) && row.deviceIds.length===2 &&
    row.deviceIds.every(id=>id===null||(typeof id==='string'&&id.length>0)) && row.deviceIds.some(id=>id!==null) &&
    Number.isFinite(row.elapsedMs) && row.elapsedMs>0 &&
    Array.isArray(row.individualPredictedMs) && row.individualPredictedMs.length===2 &&
    row.individualPredictedMs.every(ms=>Number.isFinite(ms)&&ms>0) &&
    row.predictedMaxMs===Math.max(...row.individualPredictedMs) &&
    Number.isInteger(row.scoreCapacity) && row.scoreCapacity>0)
}

export interface OptimStreamWarmSource {
  sourceSha256: string
  compatibility: string
  // The source's available video bytes per second, after retaining other streams.
  maximumVideoRate: number
  content?: SourceContentDescriptor
}

export function optimStreamWarmSource(sourceSha256: string | undefined, video: NonNullable<FileAnalysisResult['video']>,
  context: readonly unknown[], maximumVideoRate: number | undefined, content?: SourceContentDescriptor): OptimStreamWarmSource | undefined {
  if (!sourceSha256 || !SHA256.test(sourceSha256) || !isFinitePositive(maximumVideoRate)) return undefined
  const { codec, bitDepth, width, height, frameRate, colorSpace, colorTransfer, colorPrimaries, colorRange } = video
  return { sourceSha256, compatibility: createHash('sha256')
    .update(JSON.stringify([context, codec, bitDepth, width, height, frameRate, colorSpace, colorTransfer, colorPrimaries, colorRange]))
    .digest('hex'), maximumVideoRate, ...(content ? { content } : {}) }
}

export interface OptimStreamObservation {
  candidate: CachedOptimStreamCandidate
  /** Wall time of the positive probe, for diagnostics only. */
  probeWallMs: number
  /** Elapsed dispatch cost including admission and source preparation; absent in older rows. */
  dispatchWallMs?: number
  /** Stage timings retain actual queue/service separation and observed peak overlap. */
  stageTimings?: OptimizationStageTiming[]
  /** Absent for historical isolated observations. Throughput times are not isolated costs. */
  timingMode?: 'isolated' | 'parallel-devices' | 'parallel-stages-v1' | 'parallel-stages-score2-v1' | 'parallel-source-batch-v1' | 'parallel-source-adaptive-score-v2' | 'parallel-source-adaptive-pipeline-v1' | 'desktop-review'
  /** Measurement identity of the actual FFmpeg command, independent of the search catalogue. */
  commandFingerprint?: string
  warmSource?: OptimStreamWarmSource
  /** Exact pathless frame vectors for a reserved single audit block. */
  auditSample?: Omit<MeasuredCandidateSample, 'samplePath' | 'grainDiagnostic' | 'fidelityReference'>
  /** Strict decode witness for a pathless tuning-window row; never a full tuning observation. */
  tuningWindow?: { binding: TuningWindowBinding; decodeStatus: 'passed'; decodeWallMs: number }
}

export interface OptimStreamObservationStoreOptions {
  /** Explicit per-identity retention bounds. By default retain all distinct observations. */
  maxEntries?: number
  maxBytes?: number
}

/** Versioned causal timing evidence captured with a tuning forecast. Older
 * receipts remain explicitly unavailable; fitted marginals are not dispatch
 * cost predictions. */
export type TuningTimingQualification =
  | { version: 1; availability: 'unavailable'; reason: 'legacy-missing' | 'emitter-not-integrated' }
  | { version: 1; availability: 'available'; origin: 'pre-dispatch'; qualification: 'unqualified';
      predictionClass: 'bracket-supported' | 'extrapolation-shadow';
      cqBracketDistance: number; compatibilityIdentity: string;
      pricedSlots: readonly { scope: string; slot: number; expectedIncrementalMs: number }[] }
  | { version: 1; availability: 'available'; origin: 'pre-dispatch';
      qualification: 'independently-qualified-extrapolation' | 'independently-qualified-bracket';
      predictionClass: 'independently-qualified-extrapolation' | 'independently-qualified-bracket';
      cqBracketDistance: number; compatibilityIdentity: string;
      verifiedIndependentTitleGroups: number; supportEvidenceIdentity: string; upperMultiplier: number;
      pricedSlots: readonly { scope: string; slot: number; expectedIncrementalMs: number }[] }

export interface TuningTimingResidual {
  dispatch: { identity: string; sourceKey: string; runIdentity: string; scope: string; coordinate: string;
    commandFingerprint: string; timingMode: NonNullable<OptimStreamObservation['timingMode']>;
    cohortIdentity?: string;
    timingQualification: Extract<TuningTimingQualification, { availability: 'available' }> }
  pricedSlot: { scope: string; slot: number; expectedIncrementalMs: number }
  settlement: { identity: string; panelStatus: string; slot: { scope: string; binding: TuningWindowBinding };
    newlyObserved: true; actualPhysicalElapsedMs: number; timingCompatibility: string }
  actualOverPredictedLogRatio: number
  statisticalCredit: 'none-store-does-not-activate';
}

export type TuningTimingEvidenceEvent =
  | { kind: 'matched-window-timing'; residual: TuningTimingResidual }
  | { kind: 'unresolved'; dispatchIdentity: string; sourceKey: string;
      cohortIdentity?: string;
      reason: 'missing-settlement' | 'legacy-or-unavailable-prediction' | 'non-fresh-settlement' |
        'right-censored' | 'incomplete-settlement' | 'timing-compatibility-mismatch' | 'invalid-exact-evidence' |
        'preexisting-priced-slot' | 'missing-priced-slot';
      status?: string; elapsedMs?: number; censorReason?: string; timingCompatibility?: string; actualTimingCompatibility?: string;
      predictionClass?: Extract<TuningTimingQualification,{availability:'available'}>['predictionClass']; cqBracketDistance?: number; detail?: string }

export interface TuningTimingEvidenceResult {
  timingScope: string
  excludedSource: string
  events: readonly TuningTimingEvidenceEvent[]
  completeMatchedEvidence: false
}

export const OPTIM_STREAM_OBSERVATION_STORE_VERSION = 1

interface PersistedObservationFile {
  version: typeof OPTIM_STREAM_OBSERVATION_STORE_VERSION
  identity: string
  observations: OptimStreamObservation[]
}

const DEFAULT_WARM_START_LIMIT = 256
const OBSERVATION_DB_SCHEMA_VERSION = 4
type StoredSizeRejection = {
  source: OptimStreamWarmSource
  bound: OptimStreamSizeLowerBound
  commandFingerprint?: string
  timingMode: NonNullable<OptimStreamObservation['timingMode']>
}
const MAX_OBSERVATION_BYTES = 5 * 1024 * 1024
const SHA256 = /^[a-f0-9]{64}$/

const isFiniteNonnegative = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0
const isFinitePositive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0
const isString = (value: unknown): value is string => typeof value === 'string'

/** Keep durable observations limited to evidence needed for future ranking.
 * Raw native-noise vectors and recursive finalist reports belong to diagnostics
 * and can otherwise multiply every cached coordinate. */
function compactCandidate(measured: MeasuredCandidate): Omit<MeasuredCandidate, 'samplePaths' | 'finalistValidation'> {
  const { samplePaths: _samplePaths, finalistValidation: _finalistValidation, grainDiagnostics, ...candidate } = measured
  if (!grainDiagnostics) return candidate
  const compactGrainDiagnostics = grainDiagnostics.map(window => {
    if (window.source.status !== 'measured' || !('structural' in window)) return window
    return {
      sampleIndex: window.sampleIndex,
      source: {
        status: 'measured' as const,
        sourceRemoved: window.source.sourceRemoved,
        ...(window.source.signalledFrames === undefined ? {} : { signalledFrames: window.source.signalledFrames }),
      },
      structural: window.structural,
      ...(window.synthesis ? { synthesis: window.synthesis } : {}),
      acceptanceEvaluated: false as const,
    }
  })
  return { ...candidate, grainDiagnostics: compactGrainDiagnostics }
}

function identityPath(directory: string, identity: string): string {
  return path.join(directory, `observations-${identity}.json`)
}

function assertIdentity(identity: string): void {
  if (!SHA256.test(identity)) throw new Error('OptimStream observation identity must be a lowercase SHA-256 digest')
}

/** A censored size receipt must prove a finite lower bound above its source's video-rate ceiling. */
function censoredSizeRateRatio(source: OptimStreamWarmSource, bound: OptimStreamSizeLowerBound): number {
  assertIdentity(source.sourceSha256)
  assertIdentity(source.compatibility)
  if (!validMeasuredRateControl(bound)) throw new Error('Invalid rate-control size coordinate')
  const ratio = bound.prefixOutputBytes / bound.plannedSampleDurationSeconds / source.maximumVideoRate
  if (!isFinitePositive(source.maximumVideoRate) || !isFinitePositive(bound.plannedSampleDurationSeconds) ||
      !Number.isSafeInteger(bound.prefixOutputBytes) || !Number.isFinite(ratio) || ratio <= 1) {
    throw new Error('Invalid OptimStream censored size receipt')
  }
  return ratio
}

type IndexedSizeRejection = { identity: string; candidate_key: string; timing_mode: string; compatibility: string; source_sha256: string; source_rate: number; payload: string }

function validateCensoredSizeReceipt(value: StoredSizeRejection): number {
  if (!value || !value.source || !value.bound ||
      !isString(value.source.sourceSha256) || !isString(value.source.compatibility) ||
      (value.source.content !== undefined && !isSourceContentDescriptor(value.source.content)) ||
      !['isolated', 'parallel-devices', 'parallel-stages-v1', 'parallel-stages-score2-v1', 'parallel-source-batch-v1', 'parallel-source-adaptive-score-v2', 'parallel-source-adaptive-pipeline-v1', 'desktop-review'].includes(value.timingMode) ||
      (value.commandFingerprint !== undefined && !SHA256.test(value.commandFingerprint))) {
    throw new Error('Invalid OptimStream censored size receipt')
  }
  return censoredSizeRateRatio(value.source, value.bound)
}

/** Query indexes are projections of the payload, not independent evidence. */
function decodeIndexedSizeRejection(row: IndexedSizeRejection) {
  assertIdentity(row.identity)
  const value = JSON.parse(row.payload) as StoredSizeRejection
  const ratio = validateCensoredSizeReceipt(value)
  if (row.candidate_key !== candidateEncodingKey(value.bound) ||
      row.timing_mode !== value.timingMode || row.compatibility !== value.source.compatibility ||
      row.source_sha256 !== value.source.sourceSha256 || row.source_rate !== value.source.maximumVideoRate) {
    throw new Error('Indexed OptimStream censored size receipt differs from its payload')
  }
  return { value, ratio }
}

function validateCandidate(value: unknown): value is CachedOptimStreamCandidate {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const candidate = value as Record<string, unknown>
  // Reject rather than silently persisting a path accidentally added by a caller.
  if ('samplePaths' in candidate || Object.keys(candidate).some(key => /(?:^|)(?:source|sample).*path/i.test(key))) return false
  if (!isString(candidate.encoder) || !candidate.encoder ||
      (candidate.gpuId !== undefined && !isString(candidate.gpuId)) ||
      !isString(candidate.preset) || !candidate.preset || !Number.isFinite(candidate.quality) ||
      !hasValidMeasuredCandidateMetrics(candidate) || (candidate.metricBasis !== undefined && !isOptimizationMetricBasis(candidate.metricBasis))) return false
  if ((candidate.cambiEncoding!==undefined|| (candidate.metricBasis as OptimizationMetricBasis|undefined)?.cambiContract!==undefined) &&
      !isCambiEncoding(candidate.cambiEncoding))return false
  if(isCambiEncoding(candidate.cambiEncoding)&&candidate.measuredBitDepth!==undefined&&candidate.cambiEncoding.bitDepth!==candidate.measuredBitDepth)return false
  if (candidate.measuredBitDepth !== undefined && candidate.measuredBitDepth !== 8 && candidate.measuredBitDepth !== 10) return false
  if (!validMeasuredRateControl(candidate)) return false
  if (candidate.measuredEncoderControl !== undefined) {
    if (!isString(candidate.measuredEncoderControl) || candidate.measuredRateControlMode !== undefined) return false
    try { parseMeasuredEncoderControl(candidate.measuredEncoderControl, candidate.encoder) } catch { return false }
  }
  if (candidate.encodingDurationMs !== undefined && !isFiniteNonnegative(candidate.encodingDurationMs)) return false
  if (candidate.pooledStructuralVmaf !== undefined) {
    const score = candidate.pooledStructuralVmaf as Record<string, unknown> | null
    if (!score || !Number.isSafeInteger(score.frames) || Number(score.frames) <= 0 ||
        !isFiniteNonnegative(score.vmafMean) || score.vmafMean > VMAF_SCORE_MAXIMUM ||
        !isFiniteNonnegative(score.vmafP5) || score.vmafP5 > VMAF_SCORE_MAXIMUM) return false
  }
  // A null weighted receipt explicitly represents an unresolved panel.
  // Complete weighted receipts must carry valid, scope-specific estimates.
  if (candidate.stratifiedPanelEvidence !== undefined && candidate.stratifiedPanelEvidence !== null) {
    const panel = candidate.stratifiedPanelEvidence as Record<string, unknown>
    const quality = (value: unknown) => {
      if (!value || typeof value !== 'object') return false
      const q = value as Record<string, unknown>
      return isFiniteNonnegative(q.vmafMean) && q.vmafMean <= VMAF_SCORE_MAXIMUM &&
        isFiniteNonnegative(q.vmafP5) && q.vmafP5 <= VMAF_SCORE_MAXIMUM
    }
    if (panel.target !== 'declared-finite-panel' || panel.statisticalCoverage !== false ||
        !isFinitePositive(panel.estimatedPopulationSeconds) || !isFinitePositive(panel.videoBytesPerSecond) ||
        !isFinitePositive(panel.encodeSecondsPerSampleSecond) || !isFiniteNonnegative(panel.cambiMean) ||
        !quality(panel) || (panel.structural !== undefined && !quality(panel.structural)) ||
        (panel.finitePanelBounds !== undefined && !isFinitePanelBounds(panel.finitePanelBounds))) return false
  }
  if (candidate.sourceSelfVmaf !== undefined && (!isFiniteNonnegative(candidate.sourceSelfVmaf) || candidate.sourceSelfVmaf > VMAF_SCORE_MAXIMUM)) return false
  if (candidate.sourceCambiMean !== undefined && !isFiniteNonnegative(candidate.sourceCambiMean)) return false
  if (candidate.playbackBlockers !== undefined && (!Array.isArray(candidate.playbackBlockers) || candidate.playbackBlockers.length !== 0)) return false
  if (candidate.qualityRejectedReason !== undefined || candidate.incompleteMeasurement !== false) return false
  if (candidate.sampleResponseFingerprint !== undefined && !isString(candidate.sampleResponseFingerprint)) return false
  if (candidate.searchSummary !== undefined) {
    const summary = candidate.searchSummary as Record<string, unknown>
    const measuredCount = summary?.measuredCount
    const maximumCandidates = summary?.maximumCandidates
    if (!summary || !Number.isInteger(measuredCount) || (measuredCount as number) < 0 ||
        !Number.isInteger(maximumCandidates) || (maximumCandidates as number) < 0 || typeof summary.budgetReached !== 'boolean') return false
    const { catalogueSize, resolvedCount } = summary
    if (catalogueSize !== undefined && (typeof catalogueSize !== 'number' || !Number.isInteger(catalogueSize) || catalogueSize < 0)) return false
    if (resolvedCount !== undefined && (typeof resolvedCount !== 'number' || !Number.isInteger(resolvedCount) || resolvedCount < 0 ||
        (typeof catalogueSize === 'number' && resolvedCount > catalogueSize))) return false
  }
  return true
}

function validateStageTiming(value: unknown): value is OptimizationStageTiming {
  if (!value || typeof value !== 'object') return false
  const row = value as OptimizationStageTiming
  return ['encode','preparation','decode','score','playback'].includes(row.stage) &&
    (row.gpuId===undefined || typeof row.gpuId==='string') &&
    isFiniteNonnegative(row.queueMs) && isFiniteNonnegative(row.serviceMs) &&
    Number.isSafeInteger(row.peakStages) && row.peakStages>=0 &&
    Number.isSafeInteger(row.peakScores) && row.peakScores>=0 && row.peakScores<=row.peakStages &&
    (row.scoreCapacity===undefined||([1,2].includes(row.scoreCapacity)&&row.peakScores<=row.scoreCapacity)) &&
    ['completed','failed','cancelled'].includes(row.status)
}

/** Validate the complete scored block before admitting it to restart reuse. */
function validateAuditSample(candidate: CachedOptimStreamCandidate, value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const sample = value as NonNullable<OptimStreamObservation['auditSample']>
  if (sample.sampleIndex !== 0 || sample.screeningOnly || 'samplePath' in sample || 'grainDiagnostic' in sample ||
      'fidelityReference' in sample || candidateEncodingKey(candidate) !== candidateEncodingKey(sample) ||
      !sameOptimizationMetricContract(candidate.metricBasis, sample.metricBasis) ||
      !sameCambiEncoding(candidate.cambiEncoding,sample.cambiEncoding) ||
      sample.outputBytes !== candidate.outputBytes || sample.sampledDurationSeconds !== candidate.sampledDurationSeconds ||
      sample.encodingDurationMs !== candidate.encodingDurationMs ||
      !isFiniteNonnegative(sample.sourceSelfVmaf) || sample.sourceSelfVmaf > VMAF_SCORE_MAXIMUM ||
      !isFiniteNonnegative(sample.sourceCambiMean) || !Array.isArray(sample.vmafScores) ||
      !Array.isArray(sample.cambiScores)) return false
  if (sample.structuralVmafScores !== undefined &&
      (!isValidFrameScoreVector(sample.structuralVmafScores, VMAF_SCORE_MAXIMUM) || sample.structuralVmafScores.length !== sample.vmafScores.length)) return false
  // The raw fingerprint attests to the vector, not the independently stored
  // candidate summary. Recompute using the original measurement contract.
  let summary
  try { summary = summarizeFrameScores(sample.vmafScores, sample.cambiScores) }
  catch { return false }
  if (candidate.vmafMean !== summary.vmafMean || candidate.vmafP5 !== summary.vmafP5 ||
      candidate.cambiMean !== summary.cambiMean) return false
  if (candidate.pooledStructuralVmaf) {
    const q=sample.structuralVmafScores
    if(!q || q.length!==candidate.pooledStructuralVmaf.frames ||
      q.reduce((sum,v)=>sum+v,0)/q.length!==candidate.pooledStructuralVmaf.vmafMean ||
      [...q].sort((a,b)=>a-b)[Math.floor(q.length*VMAF_LOW_PERCENTILE)]!==candidate.pooledStructuralVmaf.vmafP5) return false
  }
  return candidate.sampleResponseFingerprint === samplePanelResponseFingerprint([sample], candidate.metricBasis?.model)
}

function validTuningWindowObservation(row: OptimStreamObservation): boolean {
  const evidence = row.tuningWindow, sample = row.auditSample
  return Boolean(evidence && validTuningWindowBinding(evidence.binding) && sample &&
    evidence.decodeStatus === 'passed' && isFiniteNonnegative(evidence.decodeWallMs) && evidence.decodeWallMs <= row.probeWallMs &&
    row.stageTimings && ['encode','decode','score'].every(stage => row.stageTimings!.some(timing => timing.stage === stage && timing.status === 'completed')) &&
    sample.vmafScores.length === evidence.binding.referenceFrames &&
    sample.sampledDurationSeconds === evidence.binding.sampledDurationSeconds &&
    row.warmSource === undefined && row.commandFingerprint && row.timingMode &&
    row.candidate.grainDiagnostics?.length === 1)
}
function validateObservation(value: unknown): value is OptimStreamObservation {
  if (!value || typeof value !== 'object') return false
  const observation = value as Record<string, unknown>
  const source = observation.warmSource as Partial<OptimStreamWarmSource> | undefined
  if (source !== undefined && (!source || !isString(source.sourceSha256) || !SHA256.test(source.sourceSha256) ||
      !isString(source.compatibility) || !SHA256.test(source.compatibility) || !isFinitePositive(source.maximumVideoRate) ||
      (source.content !== undefined && !isSourceContentDescriptor(source.content)))) return false
  return validateCandidate(observation.candidate) && isFinitePositive(observation.probeWallMs) &&
    (observation.auditSample === undefined || validateAuditSample(observation.candidate as CachedOptimStreamCandidate, observation.auditSample)) &&
    (observation.tuningWindow === undefined || validTuningWindowObservation(observation as unknown as OptimStreamObservation)) &&
    (observation.dispatchWallMs === undefined || isFinitePositive(observation.dispatchWallMs) && observation.dispatchWallMs >= observation.probeWallMs) &&
    (observation.stageTimings === undefined || Array.isArray(observation.stageTimings) && observation.stageTimings.every(validateStageTiming)) &&
    (observation.timingMode === undefined || observation.timingMode === 'isolated' || observation.timingMode === 'parallel-devices' || observation.timingMode === 'parallel-stages-v1' || observation.timingMode === 'parallel-stages-score2-v1' || observation.timingMode === 'parallel-source-batch-v1' || observation.timingMode === 'parallel-source-adaptive-score-v2' || observation.timingMode === 'parallel-source-adaptive-pipeline-v1' || observation.timingMode === 'desktop-review') &&
    (observation.commandFingerprint === undefined || isString(observation.commandFingerprint) && SHA256.test(observation.commandFingerprint))
}

/** Identify the old metric schema without fabricating missing color/range
 * provenance. The temporary values are solely for classification; the
 * original payload is archived verbatim and never returned as a measurement. */
function lacksLegacyColorRangeEvidence(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const row = value as OptimStreamObservation
  const basis = row.candidate?.metricBasis
  if (!basis || typeof basis !== 'object' ||
      (basis.colorEvidence !== undefined && basis.rangeEvidence !== undefined)) return false
  return validateObservation({ ...row, candidate: { ...row.candidate, metricBasis: {
    ...basis, colorEvidence: basis.colorEvidence ?? 'ambiguous', rangeEvidence: basis.rangeEvidence ?? 'unknown',
  } } })
}

/** The same coordinate can have different commands and timing contexts. */
function observationKey(item: {candidate: CandidateEncodingParameters|string; commandFingerprint?: string; timingMode?: OptimStreamObservation['timingMode']}): string {
  return JSON.stringify([typeof item.candidate==='string'?item.candidate:candidateEncodingKey(item.candidate), item.commandFingerprint ?? null, item.timingMode ?? 'isolated'])
}

function candidateEncodingIndex(points: readonly CandidateEncodingParameters[], keys: ReadonlySet<string>): Map<string, CandidateEncodingParameters> {
  const index = new Map<string, CandidateEncodingParameters>()
  if (keys.size) for (const point of points) {
    const key = candidateEncodingKey(point)
    if (keys.has(key)) index.set(key, point)
  }
  return index
}

function trimToBounds(identity: string, input: readonly OptimStreamObservation[], maxEntries: number, maxBytes: number): OptimStreamObservation[] {
  const observations = input.slice(-maxEntries)
  if (maxBytes !== Infinity) {
    while (observations.length && Buffer.byteLength(JSON.stringify({
      version: OPTIM_STREAM_OBSERVATION_STORE_VERSION, identity, observations,
    }) + '\n', 'utf8') > maxBytes) observations.shift()
  }
  return observations
}

function decode(value: unknown, identity: string): OptimStreamObservation[] | undefined {
  if (!value || typeof value !== 'object') return undefined
  const file = value as Partial<PersistedObservationFile>
  if (file.version !== OPTIM_STREAM_OBSERVATION_STORE_VERSION || file.identity !== identity || !Array.isArray(file.observations)) return undefined
  const observations = file.observations.filter(validateObservation)
  return observations.length === file.observations.length ? observations : undefined
}

/** The resolved directory is the sole automatic observation owner.
 * Explicit historical imports are not part of ordinary store opening. */
export function createCanonicalOptimStreamObservationStore(storage: OptimStreamStorage) {
  return createOptimStreamObservationStore(storage.directory)
}

export function createOptimStreamObservationStore(directory: string, options: OptimStreamObservationStoreOptions = {},
  legacyProfileDirectory?: string) {
  const maxEntries = options.maxEntries ?? Infinity
  const maxBytes = options.maxBytes ?? Infinity
  const bounded = options.maxEntries !== undefined || options.maxBytes !== undefined
  if ((options.maxEntries !== undefined && (!Number.isSafeInteger(maxEntries) || maxEntries < 1)) ||
      (options.maxBytes !== undefined && (!Number.isSafeInteger(maxBytes) || maxBytes < 1024))) throw new Error('Invalid OptimStream observation cache bounds')

  // Import legacy profile databases once, preserving their original files.
  // Only explicit active-profile and sibling Totality profile directories are
  // considered; never recursively scan arbitrary user folders.
  const importProfiles = async (db: Database.Database) => {
    if (legacyProfileDirectory === undefined) return
    const parent = path.dirname(directory)
    const entries = await readdir(parent, { withFileTypes: true })
    const candidates = new Set([legacyProfileDirectory, ...entries.filter(entry => entry.isDirectory() &&
      /^totality(?:[-_.].+)?$/i.test(entry.name)).map(entry => path.join(parent, entry.name))])
    db.exec(`CREATE TABLE IF NOT EXISTS imported_observation_profiles (filename TEXT PRIMARY KEY)`)
    for (const candidate of candidates) {
      const normalizeDirectory = (value: string) => process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value)
      if (normalizeDirectory(candidate) === normalizeDirectory(directory)) continue
      const filename = path.join(candidate, 'optimstream-observations.sqlite3')
      if (db.prepare('SELECT 1 FROM imported_observation_profiles WHERE filename = ?').get(filename)) continue
      let previous: Database.Database
      try {
        await fsAccess(filename)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
        throw error
      }
      previous = new Database(filename, { readonly: true, fileMustExist: true })
      try {
        const tables = new Set(previous.prepare<[], { name: string }>("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name))
        db.transaction(() => {
          if (db.prepare('SELECT 1 FROM imported_observation_profiles WHERE filename = ?').get(filename)) return
          if (tables.has('observations')) {
            const rows = previous.prepare<[], { identity: string; candidate_key: string; payload: string }>(
              'SELECT identity,candidate_key,payload FROM observations ORDER BY seq').iterate()
            const insert = db.prepare('INSERT OR IGNORE INTO observations (identity,candidate_key,payload) VALUES (?,?,?)')
            const archive = db.prepare('INSERT INTO archived_observations (identity,candidate_key,payload,reason) VALUES (?,?,?,?)')
            for (const row of rows) {
              assertIdentity(row.identity)
              const value: unknown = JSON.parse(row.payload)
              if (validateObservation(value)) insert.run(row.identity, observationKey(value), row.payload)
              else if (lacksLegacyColorRangeEvidence(value)) archive.run(row.identity,row.candidate_key,row.payload,'legacy-missing-color-range-evidence')
              else throw new Error('Invalid historical OptimStream observation in ' + filename)
            }
          }
          if (tables.has('archived_observations')) {
            const rows = previous.prepare<[], { identity: string; candidate_key: string; payload: string; reason: string }>(
              'SELECT identity,candidate_key,payload,reason FROM archived_observations').iterate()
            const archive = db.prepare('INSERT INTO archived_observations (identity,candidate_key,payload,reason) VALUES (?,?,?,?)')
            for (const row of rows) archive.run(row.identity,row.candidate_key,row.payload,row.reason)
          }
          if (tables.has('size_rejections')) {
            const rows = previous.prepare<[], IndexedSizeRejection>(
              'SELECT identity,candidate_key,timing_mode,compatibility,source_sha256,source_rate,payload FROM size_rejections').iterate()
            const insert = db.prepare('INSERT OR IGNORE INTO size_rejections VALUES (?,?,?,?,?,?,?)')
            for (const row of rows) {
              decodeIndexedSizeRejection(row)
              insert.run(row.identity,row.candidate_key,row.timing_mode,row.compatibility,row.source_sha256,row.source_rate,row.payload)
            }
          }
          db.prepare('INSERT INTO imported_observation_profiles VALUES (?)').run(filename)
        }).immediate()
      } finally { previous.close() }
    }
  }
  let imported = false
  const withDatabase = async <T>(run: (db: Database.Database) => T): Promise<T> => {
    await mkdir(directory, { recursive: true })
    const db = new Database(path.join(directory, 'optimstream-observations.sqlite3'), { timeout: 1000 })
    try {
      // Check the persisted schema version on every connection; migrations and
      // indexes are installed under one transaction, not replayed for every read.
      if (Number(db.pragma('user_version', { simple: true })) < OBSERVATION_DB_SCHEMA_VERSION) db.transaction(() => {
        if (Number(db.pragma('user_version', { simple: true })) >= OBSERVATION_DB_SCHEMA_VERSION) return
        db.exec(`CREATE TABLE IF NOT EXISTS observations (
          seq INTEGER PRIMARY KEY,
          identity TEXT NOT NULL,
          candidate_key TEXT NOT NULL,
          payload TEXT NOT NULL,
          UNIQUE (identity, candidate_key)
        );
        CREATE INDEX IF NOT EXISTS observations_by_identity ON observations (identity, seq);
        CREATE INDEX IF NOT EXISTS observations_warm_compatibility ON observations
          (json_extract(payload, '$.warmSource.compatibility'), seq);
        CREATE TABLE IF NOT EXISTS size_rejections (
          identity TEXT NOT NULL, candidate_key TEXT NOT NULL, timing_mode TEXT NOT NULL,
          compatibility TEXT NOT NULL, source_sha256 TEXT NOT NULL, source_rate REAL NOT NULL,
          payload TEXT NOT NULL, PRIMARY KEY(identity, candidate_key, timing_mode)
        );
        CREATE INDEX IF NOT EXISTS size_rejections_compatibility ON size_rejections(compatibility, source_rate);
        CREATE TABLE IF NOT EXISTS selected_approvals (identity TEXT PRIMARY KEY, payload TEXT);
        CREATE TABLE IF NOT EXISTS sampling_plans (identity TEXT PRIMARY KEY, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS source_packet_metrics (identity TEXT PRIMARY KEY, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS mux_projections (identity TEXT PRIMARY KEY, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS full_file_calibrations (
          policy_scope TEXT NOT NULL, fingerprint TEXT NOT NULL, payload TEXT NOT NULL,
          active INTEGER NOT NULL CHECK(active IN (0,1)), PRIMARY KEY(policy_scope,fingerprint)
        );
        CREATE UNIQUE INDEX IF NOT EXISTS full_file_calibrations_active ON full_file_calibrations(policy_scope) WHERE active=1;
        CREATE TABLE IF NOT EXISTS full_file_calibration_plans (
          plan_id INTEGER PRIMARY KEY, policy_scope TEXT NOT NULL, payload TEXT NOT NULL, expected_active TEXT,
          state TEXT NOT NULL DEFAULT 'collecting' CHECK(state IN ('collecting','installed','rejected')),
          UNIQUE(policy_scope,payload)
        );
        CREATE TABLE IF NOT EXISTS full_file_calibration_trajectories (
          plan_id INTEGER NOT NULL, source_key TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(plan_id,source_key)
        );
        CREATE TABLE IF NOT EXISTS full_file_reference_coordinates (identity TEXT PRIMARY KEY, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS verified_output_feedback (scope TEXT NOT NULL, identity TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(scope,identity));
        CREATE TABLE IF NOT EXISTS rejected_output_feedback (scope TEXT NOT NULL, identity TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(scope,identity));
        CREATE TABLE IF NOT EXISTS fidelity_transition_receipts (
          scope TEXT NOT NULL, identity TEXT NOT NULL, source_key TEXT NOT NULL, payload TEXT NOT NULL,
          PRIMARY KEY(scope,identity)
        );
        CREATE TABLE IF NOT EXISTS concurrent_batch_costs (
          seq INTEGER PRIMARY KEY, scope TEXT NOT NULL, replicate TEXT NOT NULL, payload TEXT NOT NULL,
          UNIQUE(scope, replicate)
        );
        CREATE INDEX IF NOT EXISTS concurrent_batch_cost_scope ON concurrent_batch_costs(scope, seq);
        CREATE TABLE IF NOT EXISTS marginal_utility_trajectories (
          scope TEXT NOT NULL, source_key TEXT NOT NULL, complete INTEGER NOT NULL,
          receipt_count INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(scope, source_key)
        );`)
        // Schema migration is atomic. Archive only the recognized older
        // metric schema, byte-for-byte in the same database; malformed evidence
        // still fails explicitly. Archived rows never enter exact or transfer
        // searches, and migration cannot be retried partially.
        if (Number(db.pragma('user_version', { simple: true })) < 2) db.transaction(() => {
          const version = Number(db.pragma('user_version', { simple: true }))
          if (version >= 2) return
          db.exec(`CREATE TABLE IF NOT EXISTS archived_observations (
            original_seq INTEGER PRIMARY KEY, identity TEXT NOT NULL,
            candidate_key TEXT NOT NULL, payload TEXT NOT NULL, reason TEXT NOT NULL
          )`)
          const rows = db.prepare<[], { seq: number; identity: string; candidate_key: string; payload: string }>(
            'SELECT seq, identity, candidate_key, payload FROM observations ORDER BY seq').all()
          const archive = db.prepare('INSERT INTO archived_observations VALUES (?, ?, ?, ?, ?)')
          const remove = db.prepare('DELETE FROM observations WHERE seq = ?')
          const update = db.prepare('UPDATE observations SET candidate_key = ? WHERE seq = ?')
          let archived = 0
          for (const row of rows) {
            const observation: unknown = JSON.parse(row.payload)
            if (!validateObservation(observation)) {
              if (!lacksLegacyColorRangeEvidence(observation)) throw new Error('Invalid stored OptimStream observation')
              archive.run(row.seq, row.identity, row.candidate_key, row.payload, 'legacy-missing-color-range-evidence')
              remove.run(row.seq)
              archived++
            } else if (version === 0) {
              update.run(observationKey(observation), row.seq)
            }
          }
          db.pragma('user_version = 2')
          return archived
        }).immediate()
        // Upgrade the original one-plan-per-policy registry in place. Preserve
        // every frozen assignment and first complete trajectory byte-for-byte.
        if (!db.prepare<[],{name:string}>('PRAGMA table_info(full_file_calibration_plans)').all().some(c=>c.name==='plan_id')) db.transaction(()=>{
          if(db.prepare<[],{name:string}>('PRAGMA table_info(full_file_calibration_plans)').all().some(c=>c.name==='plan_id'))return
          db.exec(`ALTER TABLE full_file_calibration_plans RENAME TO previous_calibration_plans;
            ALTER TABLE full_file_calibration_trajectories RENAME TO previous_calibration_trajectories;
            CREATE TABLE full_file_calibration_plans (
              plan_id INTEGER PRIMARY KEY, policy_scope TEXT NOT NULL, payload TEXT NOT NULL, expected_active TEXT,
              state TEXT NOT NULL DEFAULT 'collecting' CHECK(state IN ('collecting','installed','rejected')),
              UNIQUE(policy_scope,payload)
            );
            CREATE TABLE full_file_calibration_trajectories (
              plan_id INTEGER NOT NULL, source_key TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(plan_id,source_key)
            );
            INSERT INTO full_file_calibration_plans(policy_scope,payload,expected_active)
              SELECT policy_scope,payload,expected_active FROM previous_calibration_plans;
            INSERT INTO full_file_calibration_trajectories(plan_id,source_key,payload)
              SELECT p.plan_id,t.source_key,t.payload FROM previous_calibration_trajectories t
              JOIN full_file_calibration_plans p ON p.policy_scope=t.policy_scope;
            DROP TABLE previous_calibration_trajectories;
            DROP TABLE previous_calibration_plans;`)
        }).immediate()
        db.exec(`CREATE INDEX IF NOT EXISTS observations_warm_source ON observations(json_extract(payload, '$.warmSource.sourceSha256'));
          CREATE INDEX IF NOT EXISTS archived_observations_warm_source ON archived_observations(json_extract(payload, '$.warmSource.sourceSha256'));
          CREATE INDEX IF NOT EXISTS archived_observations_by_identity ON archived_observations(identity);`)
        // Preserve historical approval digests; only newly sealed producer evidence has a receipt payload.
        if(!db.prepare<[],{name:string}>('PRAGMA table_info(selected_approvals)').all().some(c=>c.name==='payload'))
          db.exec('ALTER TABLE selected_approvals ADD COLUMN payload TEXT')
        db.pragma('user_version = ' + OBSERVATION_DB_SCHEMA_VERSION)
      }).immediate()
      if (!imported) {
        await importProfiles(db)
        imported = true
      }
      return run(db)
    } finally {
      db.close()
    }
  }

  const select = (db: Database.Database, identity: string): OptimStreamObservation[] => {
    const rows = db.prepare<[string], { payload: string }>(
      'SELECT payload FROM observations WHERE identity = ? ORDER BY seq',
    ).iterate(identity)
    const observations: OptimStreamObservation[] = []
    for (const row of rows) {
      const observation: unknown = JSON.parse(row.payload)
      if (!validateObservation(observation)) throw new Error('Invalid stored OptimStream observation')
      observations.push(observation)
    }
    return observations
  }

  const readPrevious = async (identity: string): Promise<OptimStreamObservation[]> => {
    try {
      const decoded = decode(JSON.parse(await readFile(identityPath(directory, identity), 'utf8')), identity)
      if (!decoded) throw new Error('Invalid OptimStream observation content')
      return decoded
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw new Error('Could not load existing OptimStream observations', { cause: error })
    }
  }

  const merge = (db: Database.Database, identity: string, initial: readonly OptimStreamObservation[],
    updates: readonly OptimStreamObservation[]): void => db.transaction(() => {
    // Migration and writes use the same transaction. A competing process may
    // have already imported this identity; never replace its current evidence.
    const exists = hasStoredIdentity(db, identity)
    const insert = db.prepare('INSERT INTO observations (identity, candidate_key, payload) VALUES (?, ?, ?)')
    const remove = db.prepare('DELETE FROM observations WHERE identity = ? AND candidate_key = ?')
    for (const item of [...(exists ? [] : initial), ...updates]) {
      if (!validateObservation(item) || !trimToBounds(identity, [item], 1, Math.min(maxBytes, MAX_OBSERVATION_BYTES)).length) {
        throw new Error('Invalid or oversized OptimStream observation')
      }
      const key = observationKey(item)
      remove.run(identity, key)
      insert.run(identity, key, JSON.stringify(item))
    }
    if (bounded) {
      const current = select(db, identity)
      const retained = new Set(trimToBounds(identity, current, maxEntries, maxBytes).map(observationKey))
      for (const item of current) if (!retained.has(observationKey(item))) remove.run(identity, observationKey(item))
    }
  }).immediate()

  const hasStoredIdentity = (db: Database.Database, identity: string) => Boolean(db.prepare(
    'SELECT 1 FROM observations WHERE identity = ? UNION ALL SELECT 1 FROM archived_observations WHERE identity = ? LIMIT 1',
  ).get(identity, identity))

  const read = async (identity: string): Promise<OptimStreamObservation[]> => {
    assertIdentity(identity)
    const { current, stored } = await withDatabase(db => ({ current: select(db, identity), stored: hasStoredIdentity(db, identity) }))
    if (stored) return bounded ? trimToBounds(identity, current, maxEntries, maxBytes) : current
    const previous = await readPrevious(identity)
    if (!previous.length) return current
    return withDatabase(db => {
      merge(db, identity, previous, [])
      return select(db, identity)
    })
  }

  const upsertMany = async (identity: string, observations: readonly OptimStreamObservation[]): Promise<void> => {
    assertIdentity(identity)
    if (!observations.length) return
    // The normal write touches only this exact coordinate/command/timing key,
    // not the entire source's measurement history.
    const migrated = await withDatabase(db => {
      if (!hasStoredIdentity(db, identity)) return false
      merge(db, identity, [], observations)
      return true
    })
    if (!migrated) {
      const previous = await readPrevious(identity)
      await withDatabase(db => merge(db, identity, previous, observations))
    }
  }

  const upsert = (identity: string, observation: OptimStreamObservation) => upsertMany(identity, [observation])

  /** Persist only complete current measured evidence, without run-local sample paths.
   * Callers still verify source identity and own timing, scheduling and playback policy. */
  const persistMeasuredObservation = async (identity: string, measured: MeasuredCandidate,
    evidence: Omit<OptimStreamObservation, 'candidate' | 'commandFingerprint'>,
    command: () => readonly string[],immutableAuditBlock=false): Promise<'stored'|'retained-existing'|'unmeasured'> => {
    if (measured.incompleteMeasurement !== false || measured.qualityRejectedReason ||
        measured.playbackBlockers?.length || !measured.metricBasis) return 'unmeasured'
    const candidate = compactCandidate(measured)
    const observation={...evidence,candidate,commandFingerprint:optimStreamCommandFingerprint(command())}
    if(immutableAuditBlock){
      if(!observation.auditSample||observation.tuningWindow||!validateObservation(observation)||
        !trimToBounds(identity,[observation],1,Math.min(maxBytes,MAX_OBSERVATION_BYTES)).length)
        throw new Error('Invalid independent audit block')
      assertIdentity(identity)
      const key=observationKey(observation)
      return withDatabase(db=>db.transaction(()=>{
        const query=db.prepare<[string,string],{payload:string}>('SELECT payload FROM observations WHERE identity=? AND candidate_key=?')
        const prior=query.get(identity,key)
        if(prior){
          const saved:unknown=JSON.parse(prior.payload)
          if(!validateObservation(saved)||saved.tuningWindow||
            !isDeepStrictEqual(saved.auditSample,JSON.parse(JSON.stringify(observation.auditSample)))||
            !isDeepStrictEqual(saved.candidate,JSON.parse(JSON.stringify(candidate))))throw new Error('Conflicting exact independent audit block')
          return 'retained-existing'
        }
        const payload=JSON.stringify(observation)
        db.prepare('INSERT INTO observations (identity,candidate_key,payload) VALUES (?,?,?)').run(identity,key,payload)
        if(query.get(identity,key)?.payload!==payload)throw new Error('Independent audit block was not retained')
        return 'stored'
      }).immediate())
    }
    await upsert(identity, observation)
    return 'stored'
  }

  const upsertMeasured=async(identity:string,measured:MeasuredCandidate,evidence:Omit<OptimStreamObservation,'candidate'|'commandFingerprint'>,
    command:()=>readonly string[])=>await persistMeasuredObservation(identity,measured,evidence,command,false)==='stored'
  const recordIndependentAuditBlock=(identity:string,measured:MeasuredCandidate,evidence:Omit<OptimStreamObservation,'candidate'|'commandFingerprint'>,
    command:()=>readonly string[])=>persistMeasuredObservation(identity,measured,evidence,command,true)

  const selectTuningWindow = (db: Database.Database, identity: string, key: string, binding: TuningWindowBinding,
    metricBasis: OptimizationMetricBasis): TuningWindowReceipt | undefined => {
    const saved = db.prepare<[string,string],{payload:string}>('SELECT payload FROM observations WHERE identity=? AND candidate_key=?').get(identity,key)
    if (!saved) return undefined
    const row: unknown = JSON.parse(saved.payload)
    if (!validateObservation(row)) throw new Error('Invalid stored tuning window receipt')
    return restoreTuningWindow(row,binding,metricBasis)
  }

  const readTuningWindow = async (identity: string, binding: TuningWindowBinding, point: CandidateEncodingParameters,
    metricBasis: OptimizationMetricBasis, timingMode: NonNullable<OptimStreamObservation['timingMode']>,
    command: readonly string[]): Promise<TuningWindowReceipt | undefined> => {
    if (!validTuningWindowBinding(binding)) throw new Error('Invalid tuning window binding')
    assertIdentity(identity)
    const key = observationKey({candidate: point, commandFingerprint: optimStreamCommandFingerprint(command), timingMode})
    return withDatabase(db => selectTuningWindow(db,identity,key,binding,metricBasis))
  }
  // The indexed receipt is physical. Rebind only the caller's panel ordinal;
  // every source, frame, geometry, metric and command binding remains exact.
  function restoreTuningWindow(row: OptimStreamObservation, binding: TuningWindowBinding, metricBasis: OptimizationMetricBasis): TuningWindowReceipt {
    if (!row.tuningWindow || !row.auditSample || !sameTuningWindowBinding({...row.tuningWindow.binding,slot:binding.slot}, binding) ||
        !sameOptimizationMetricContract(metricBasis, row.candidate.metricBasis) || metricBasis.colorEvidence !== row.candidate.metricBasis?.colorEvidence || metricBasis.rangeEvidence !== row.candidate.metricBasis?.rangeEvidence)
      throw new Error('Tuning window receipt differs from its expected binding')
    return { binding, elapsedMs: row.probeWallMs, decodeStatus: row.tuningWindow.decodeStatus, decodeWallMs: row.tuningWindow.decodeWallMs, stageTimings: row.stageTimings!,
      sample: { ...row.auditSample, sampleIndex: binding.slot, samplePath: '', grainDiagnostic: { ...row.candidate.grainDiagnostics![0], sampleIndex: binding.slot } } }
  }
  /** Hydrate only one currently prepared physical slot, not unrelated title history. */
  const readTuningWindows = async (identity: string, binding: TuningWindowBinding, metricBasis: OptimizationMetricBasis,
    timingMode: NonNullable<OptimStreamObservation['timingMode']>, commandFor: (point: CandidateEncodingParameters) => readonly string[] | undefined,
    screeningBound?: (receipt:TuningWindowReceipt)=>{upperMean:number;upperP5:number;videoRateLowerBound?:number;qualityRejectedReason?:string}|undefined,
    panelSample?: (receipt:TuningWindowReceipt)=>SelectedPanelPrefixSample|undefined) => {
    if (!validTuningWindowBinding(binding)) throw new Error('Invalid tuning window binding')
    assertIdentity(identity)
    // Stream only this indexed physical identity/timing. Validate each full
    // receipt once, retain only the immutable timing projection for hydration.
    return withDatabase(db => {
      const hits: {binding:TuningWindowBinding;candidateKey:string;elapsedMs:number;outputBytes:number;screening?:{upperMean:number;upperP5:number;videoRateLowerBound?:number};primaryPanelSample?:SelectedPanelPrefixSample;rejectedCandidate?:MeasuredCandidate}[] = []
      const rows=db.prepare<[string,string],{payload:string}>(`SELECT payload FROM observations
        WHERE identity=? AND json_extract(payload,'$.timingMode')=? AND json_type(payload,'$.tuningWindow')='object'
        ORDER BY seq`).iterate(identity,timingMode)
      for (const {payload} of rows) {
        const row:unknown=JSON.parse(payload)
        if(!validateObservation(row))throw new Error('Invalid stored tuning window receipt')
        const command=commandFor(row.candidate)
        if(!command||!optimStreamObservationMatches(row.commandFingerprint,command))continue
        const receipt=restoreTuningWindow(row,binding,metricBasis)
        const screening=screeningBound?.(receipt),primaryPanelSample=panelSample?.(receipt)
        hits.push({binding:receipt.binding,candidateKey:candidateEncodingKey(row.candidate),elapsedMs:receipt.elapsedMs,outputBytes:receipt.sample.outputBytes,
          ...(primaryPanelSample?{primaryPanelSample}:{}),
          ...(screening?{screening:{upperMean:screening.upperMean,upperP5:screening.upperP5,...(screening.videoRateLowerBound!==undefined&&Number.isFinite(screening.videoRateLowerBound)&&screening.videoRateLowerBound>0?{videoRateLowerBound:screening.videoRateLowerBound}:{})}}:{}),
          ...(screening?.qualityRejectedReason?{rejectedCandidate:{...row.candidate,incompleteMeasurement:true,
            qualityRejectedReason:screening.qualityRejectedReason,stratifiedPanelEvidence:null}}:{})})
      }
      return hits
    })
  }
  /** Immutable exact window publication in the existing observations table. */
  const recordTuningWindow = async (identity: string, receipt: TuningWindowReceipt,
    timingMode: NonNullable<OptimStreamObservation['timingMode']>, command: readonly string[]): Promise<TuningWindowReceipt&{newlyRecorded:boolean}> => {
    assertIdentity(identity)
    const { binding, sample, elapsedMs, decodeStatus, decodeWallMs, stageTimings } = receipt
    if (sample.sampleIndex !== binding.slot || !sample.grainDiagnostic || !sample.metricBasis)
      throw new Error('Incomplete tuning window receipt')
    const { samplePath, fidelityReference, grainDiagnostic, ...raw } = sample
    const auditSample = { ...raw, sampleIndex: 0 }
    const { vmafScores, cambiScores, structuralVmafScores, sampleIndex, screeningOnly, ...coordinate } = auditSample
    const structural = structuralVmafScores && summarizeFrameScores(structuralVmafScores,cambiScores)
    const candidate = compactCandidate({ ...coordinate, ...summarizeFrameScores(vmafScores, cambiScores),
      ...(structural ? { pooledStructuralVmaf: { frames: structuralVmafScores!.length, vmafMean: structural.vmafMean, vmafP5: structural.vmafP5 } } : {}),
      grainDiagnostics: [{ ...grainDiagnostic, sampleIndex: 0 }], incompleteMeasurement: false,
      sampleResponseFingerprint: samplePanelResponseFingerprint([auditSample], sample.metricBasis.model) })
    const observation: OptimStreamObservation = { candidate, auditSample, tuningWindow: { binding, decodeStatus, decodeWallMs }, stageTimings,
      probeWallMs: elapsedMs, timingMode, commandFingerprint: optimStreamCommandFingerprint(command) }
    if (!validateObservation(observation) || !trimToBounds(identity, [observation], 1, Math.min(maxBytes, MAX_OBSERVATION_BYTES)).length)
      throw new Error('Invalid or oversized tuning window receipt')
    const key = observationKey(observation)
    const metricBasis = sample.metricBasis
    // The stored compact candidate and original sample designate the same
    // coordinate/command/timing key. Retain both identity checks.
    const readKey = observationKey({candidate:sample,commandFingerprint:observation.commandFingerprint,timingMode})
    if (readKey !== key) throw new Error('Tuning window receipt identity mismatch')
    return withDatabase(db => {
      const newlyRecorded=db.transaction(() => {
        const previous = db.prepare<[string, string], {payload: string}>('SELECT payload FROM observations WHERE identity=? AND candidate_key=?').get(identity, key)
        if (previous) {
          const existing: unknown = JSON.parse(previous.payload)
          if (!validateObservation(existing) || !existing.tuningWindow || !sameTuningWindowBinding({...existing.tuningWindow.binding,slot:binding.slot}, binding) ||
              !sameOptimizationMetricContract(existing.candidate.metricBasis, metricBasis) ||
              !isDeepStrictEqual(existing.auditSample, JSON.parse(JSON.stringify(auditSample))) ||
              !isDeepStrictEqual(existing.candidate, JSON.parse(JSON.stringify(candidate))))
            throw new Error('Conflicting exact tuning window receipt')
        } else db.prepare('INSERT INTO observations (identity,candidate_key,payload) VALUES (?,?,?)').run(identity,key,JSON.stringify(observation))
        return !previous
      }).immediate()
      // Read the committed database row, not the input or transaction result.
      // The same connection suffices after COMMIT; no second open/schema probe.
      const saved = selectTuningWindow(db,identity,readKey,binding,metricBasis)
      if (!saved) throw new Error('Tuning window receipt was not durably published')
      return {...saved,newlyRecorded}
    })
  }
  type TuningWindowRightCensored = { kind:'tuning-window-right-censored'; sourceKey:string; candidateKey:string; commandFingerprint:string; timingMode:NonNullable<OptimStreamObservation['timingMode']>; binding:TuningWindowBinding; elapsedMs:number; reason:'local-action-expiry'|'global-deadline' }
  const recordTuningWindowRightCensored = async (scope:string, row:Omit<TuningWindowRightCensored,'kind'>) => {
    assertIdentity(scope)
    if (!validTuningWindowBinding(row.binding) || row.binding.sourceKey!==row.sourceKey || typeof row.candidateKey!=='string' || !row.candidateKey ||
        !SHA256.test(row.commandFingerprint) || !isFinitePositive(row.elapsedMs) ||
        !['local-action-expiry','global-deadline'].includes(row.reason)) throw new Error('Invalid censored tuning window receipt')
    const full:TuningWindowRightCensored={...row,kind:'tuning-window-right-censored'}
    const b=row.binding
    const identity=optimStreamMeasurementKey(['tuning-window-right-censored-v1',scope,row.sourceKey,row.candidateKey,row.commandFingerprint,row.timingMode,b.preparationIdentity,b.startSeconds,b.durationSeconds,b.referenceFrames,b.sampledDurationSeconds])
    await withDatabase(db=>db.transaction(()=>{
      const prior=db.prepare<[string,string],{payload:string}>('SELECT payload FROM fidelity_transition_receipts WHERE scope=? AND identity=?').get(scope,identity)
      if(prior){const existing:TuningWindowRightCensored=JSON.parse(prior.payload);if(existing.elapsedMs<full.elapsedMs)db.prepare('UPDATE fidelity_transition_receipts SET payload=? WHERE scope=? AND identity=?').run(JSON.stringify(full),scope,identity);return}
      db.prepare('INSERT INTO fidelity_transition_receipts VALUES (?,?,?,?)').run(scope,identity,row.sourceKey,JSON.stringify(full))
    }).immediate())
    return identity
  }
  const readTuningWindowRightCensored = async (scope:string, binding:TuningWindowBinding, timingMode:NonNullable<OptimStreamObservation['timingMode']>,
    resolve:(key:string)=>{point:CandidateEncodingParameters;command:readonly string[]}|undefined) => {
    assertIdentity(scope)
    if(!validTuningWindowBinding(binding))throw new Error('Invalid censored tuning window binding')
    return withDatabase(db=>{
      const results:(TuningWindowRightCensored & {receiptIdentity:string})[]=[]
      const completed=db.prepare<[string,string],{payload:string}>('SELECT payload FROM observations WHERE identity=? AND candidate_key=?')
      for(const {identity,payload} of db.prepare<[string,string],{identity:string;payload:string}>('SELECT identity,payload FROM fidelity_transition_receipts WHERE scope=? AND source_key=? ORDER BY rowid').iterate(scope,binding.sourceKey)){
        const row=JSON.parse(payload) as TuningWindowRightCensored
        if(row.kind!=='tuning-window-right-censored'||row.timingMode!==timingMode||!sameTuningWindowBinding({...row.binding,slot:binding.slot},binding)||
          row.sourceKey!==binding.sourceKey||!isFinitePositive(row.elapsedMs)||!['local-action-expiry','global-deadline'].includes(row.reason))continue
        const legal=resolve(row.candidateKey)
        if(!legal||candidateEncodingKey(legal.point)!==row.candidateKey||optimStreamCommandFingerprint(legal.command)!==row.commandFingerprint)continue
        const saved=completed.get(scope,observationKey({candidate:legal.point,commandFingerprint:row.commandFingerprint,timingMode}))
        if(saved){
          const prior:unknown=JSON.parse(saved.payload)
          if(!validateObservation(prior)||!prior.tuningWindow||!sameTuningWindowBinding({...prior.tuningWindow.binding,slot:binding.slot},binding))
            throw new Error('Conflicting completed tuning window receipt')
          continue
        }
        results.push({...row,binding,receiptIdentity:identity})
      }
      return results
    })
  }
  /** Same-source compatible parameters are suggestions. Cached scores
   * only rank suggestions; they never become current measurements. */
  const readSameSourceWarmStarts = async (source: OptimStreamWarmSource, currentVideoCap: number): Promise<Array<{ candidateKey: string; probeWallMs: number; sameSource: true }>> => {
    assertIdentity(source.sourceSha256)
    if (!SHA256.test(source.compatibility)) throw new Error('Invalid current compatibility for OptimStream historical warm starts')
    if (!isFinitePositive(currentVideoCap)) throw new Error('Invalid current video rate for OptimStream historical warm starts')
    return withDatabase(db => {
      type RankedSuggestion = { candidateKey: string; probeWallMs: number; p5: number; mean: number; rate: number; order: number }
      const compare = (a: RankedSuggestion, b: RankedSuggestion) =>
        b.p5 - a.p5 || b.mean - a.mean || a.rate - b.rate || a.probeWallMs - b.probeWallMs || a.order - b.order
      const best = new Map<string, RankedSuggestion>()
      let order = 0
      const tables = db.prepare<[], { name: string }>(
        "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('observations','archived_observations')").all()
      for (const { name } of tables) {
        const rows = db.prepare<[string, string], { payload: string }>(
          `SELECT payload FROM ${name} WHERE json_extract(payload, '$.warmSource.sourceSha256') = ? AND json_extract(payload, '$.warmSource.compatibility') = ?`).iterate(source.sourceSha256, source.compatibility)
        for (const { payload } of rows) {
          const value: unknown = JSON.parse(payload)
          if (!validateObservation(value) && !lacksLegacyColorRangeEvidence(value)) throw new Error('Invalid historical OptimStream observation')
          const row = value as OptimStreamObservation
          const rate = row.candidate.outputBytes / row.candidate.sampledDurationSeconds
          if (row.candidate.gpuId === undefined || !(rate <= Math.min(currentVideoCap, row.warmSource!.maximumVideoRate))) continue
          const candidateKey = candidateEncodingKey(row.candidate)
          const ranked = { candidateKey, probeWallMs: row.probeWallMs, p5: row.candidate.vmafP5, mean: row.candidate.vmafMean, rate, order: order++ }
          const previous = best.get(candidateKey)
          if (!previous || compare(ranked, previous) < 0) best.set(candidateKey, ranked)
        }
      }
      // Keep one compact winning receipt per coordinate. Its original row
      // order preserves the prior stable-sort tie behavior, including a
      // later duplicate that supersedes that coordinate's first receipt.
      return [...best.values()].sort(compare).map(({ candidateKey, probeWallMs }) => ({ candidateKey, probeWallMs, sameSource: true as const }))
    })
  }

  const readWarmStarts = (source: OptimStreamWarmSource, timingMode: NonNullable<OptimStreamObservation['timingMode']> = 'isolated') => withDatabase(db => {
    const limit = Math.min(maxEntries, DEFAULT_WARM_START_LIMIT)
    const rows = db.prepare<{ compatibility: string; rate: number; timingMode: string },
      { payload: string }>(`
      WITH compatible AS (
        SELECT seq, payload,
          json_extract(payload, '$.warmSource.maximumVideoRate') AS prior_rate,
          json_extract(payload, '$.candidate.outputBytes') * 1.0 /
            json_extract(payload, '$.candidate.sampledDurationSeconds') AS measured_rate
        FROM observations
        WHERE json_extract(payload, '$.warmSource.compatibility') = @compatibility
          AND json_extract(payload, '$.candidate.gpuId') IS NOT NULL
          AND coalesce(json_extract(payload, '$.timingMode'), 'isolated') = @timingMode
      )
      SELECT payload FROM compatible WHERE measured_rate <= prior_rate
      ORDER BY max(prior_rate / @rate, @rate / prior_rate),
        json_extract(payload, '$.candidate.vmafP5') DESC,
        json_extract(payload, '$.candidate.vmafMean') DESC,
        measured_rate, json_extract(payload, '$.probeWallMs'), seq DESC`)
      .iterate({ compatibility: source.compatibility, rate: source.maximumVideoRate, timingMode })
    const seen = new Set<string>()
    const ranked: Array<{ candidateKey: string; probeWallMs: number }> = []
    // The cap counts distinct admitted suggestions, not duplicate stored receipts.
    for (const { payload } of rows) {
      const observation: unknown = JSON.parse(payload)
      if (!validateObservation(observation) || !observation.warmSource) throw new Error('Invalid stored OptimStream warm-start evidence')
      const candidateKey = candidateEncodingKey(observation.candidate)
      if (seen.has(candidateKey)) continue
      seen.add(candidateKey)
      ranked.push({ candidateKey, probeWallMs: observation.probeWallMs })
      if (ranked.length >= limit) break
    }
    return ranked
  })

  /** Censored receipts remain distinct from scored measurements in one database. */
  const upsertSizeRejection = async (identity: string, source: OptimStreamWarmSource,
    bound: OptimStreamSizeLowerBound, timingMode: NonNullable<OptimStreamObservation['timingMode']> = 'isolated', command?: readonly string[]) => {
    assertIdentity(identity)
    const value: StoredSizeRejection = { source, bound, timingMode, ...(command ? { commandFingerprint: optimStreamCommandFingerprint(command) } : {}) }
    validateCensoredSizeReceipt(value)
    await withDatabase(db => {
      db.prepare(`INSERT INTO size_rejections (identity,candidate_key,timing_mode,compatibility,source_sha256,source_rate,payload)
        VALUES (?,?,?,?,?,?,?) ON CONFLICT(identity,candidate_key,timing_mode) DO UPDATE SET payload=excluded.payload,
        compatibility=excluded.compatibility,source_sha256=excluded.source_sha256,source_rate=excluded.source_rate`)
        .run(identity,candidateEncodingKey(bound),timingMode,source.compatibility,source.sourceSha256,source.maximumVideoRate,JSON.stringify(value))
    })
  }

  /** Exact censored evidence requires the same scope and candidate command.
   * Older receipts without a command fingerprint remain transfer evidence only. */
  const readSizeRejections = (identity: string) => {
    assertIdentity(identity)
    return withDatabase(db => db.prepare<[string], IndexedSizeRejection>(
      'SELECT identity,candidate_key,timing_mode,compatibility,source_sha256,source_rate,payload FROM size_rejections WHERE identity = ?'
    ).all(identity).flatMap(row => {
      const { value } = decodeIndexedSizeRejection(row)
      return value.commandFingerprint ? [{ bound: value.bound, commandFingerprint: value.commandFingerprint }] : []
    }))
  }

  /** Exact metrics are independent of review artifacts. Keep incompatible timing
   * out of both acquisition costs and the terminal encoding-effort objective. */
  const readExact = async (identity: string, catalogue: readonly CandidateEncodingParameters[],
    metricBasis: OptimizationMetricBasis | undefined, timingMode: NonNullable<OptimStreamObservation['timingMode']>,
    maximumOutputBytesPerSecond: number | undefined, commandFor: (point: CandidateEncodingParameters) => readonly string[],
    excluded: ReadonlySet<string> = new Set(),
    acceptsEvidence: (candidate: CachedOptimStreamCandidate) => boolean = () => true) => {
    // Only retain catalogue coordinates referenced by exact stored evidence.
    // The full legal domain can be orders of magnitude larger than this set.
    const seen = new Set(excluded)
    const insufficientEvidence = new Set<string>()
    const observations = (await read(identity)).filter(row => !row.tuningWindow)
    const sizeRejections = await readSizeRejections(identity)
    const keys = new Set<string>()
    for (const { candidate } of observations) keys.add(candidateEncodingKey(candidate))
    for (const { bound } of sizeRejections) keys.add(candidateEncodingKey(bound))
    for (const key of excluded) keys.delete(key)
    const byKey = candidateEncodingIndex(catalogue, keys)
    const sameMode = (row: OptimStreamObservation) => (row.timingMode ?? 'isolated') === timingMode
    const measurements: Array<{ candidate: MeasuredCandidate; compatibleTiming: boolean; dispatchWallMs?: number; observation: OptimStreamObservation }> = []
    // Prefer compatible timing, then other timing, newest first within each pass.
    // Traverse the stored sequence directly rather than copying or sorting it.
    for (const compatibleTiming of [true, false]) {
      for (let index = observations.length - 1; index >= 0; index--) {
        const row = observations[index]
        if (sameMode(row) !== compatibleTiming) continue
        const { candidate, commandFingerprint, dispatchWallMs } = row
        const key = candidateEncodingKey(candidate)
        if (seen.has(key)) continue
        const point = byKey.get(key)
        if (!point || !optimStreamObservationMatches(commandFingerprint, commandFor(point)) ||
            !sameOptimizationMetricContract(metricBasis, candidate.metricBasis)) continue
        if (!acceptsEvidence(candidate)) { insufficientEvidence.add(key); continue }
        insufficientEvidence.delete(key)
        measurements.push({ candidate: { ...candidate, ...(compatibleTiming ? {} : { encodingDurationMs: undefined }), playbackBlockers: [] },
          observation: row, compatibleTiming, ...(compatibleTiming && isFinitePositive(dispatchWallMs) ? { dispatchWallMs } : {}) })
        seen.add(key)
      }
    }
    const sizeLowerBounds: OptimStreamSizeLowerBound[] = []
    for (const { bound, commandFingerprint } of sizeRejections) {
      const key = candidateEncodingKey(bound)
      if (seen.has(key)) continue
      const point = byKey.get(key)
      if (!point || !optimStreamObservationMatches(commandFingerprint, commandFor(point)) ||
          maximumOutputBytesPerSecond === undefined ||
          !(bound.prefixOutputBytes > maximumOutputBytesPerSecond * bound.plannedSampleDurationSeconds)) continue
      sizeLowerBounds.push(bound)
      insufficientEvidence.delete(key)
      seen.add(key)
    }
    return { measurements, sizeLowerBounds, insufficientEvidence: insufficientEvidence.size }
  }

  /** Restore only exact frame receipts with compatible original timing. */
  const readProgressiveAuditBlocks = async (identity: string, points: readonly CandidateEncodingParameters[],
    metricBasis: OptimizationMetricBasis | undefined, timingMode: NonNullable<OptimStreamObservation['timingMode']>,
    commandFor: (point: CandidateEncodingParameters) => readonly string[]) => {
    const hits = new Map<string, {
      result: { candidate: MeasuredCandidate; sample: MeasuredCandidateSample }
      elapsedMs: number | undefined
      reused: true
    }>()
    const observations = (await read(identity)).filter(row => !row.tuningWindow && row.auditSample &&
      (row.timingMode ?? 'isolated') === timingMode && sameOptimizationMetricContract(metricBasis, row.candidate.metricBasis))
    const candidates = candidateEncodingIndex(points, new Set(observations.map(row => candidateEncodingKey(row.candidate))))
    for (let index = observations.length - 1; index >= 0; index--) {
      const row = observations[index]
      const key = candidateEncodingKey(row.candidate)
      if (hits.has(key)) continue
      const point = candidates.get(key)
      if (!point || !optimStreamObservationMatches(row.commandFingerprint, commandFor(point))) continue
      hits.set(key, { result: { candidate: { ...row.candidate, playbackBlockers: [] }, sample: { ...row.auditSample!, samplePath: '' } },
        elapsedMs: row.probeWallMs, reused: true as const })
    }
    return hits
  }
  const readProgressiveAuditBlock = async (identity: string, point: CandidateEncodingParameters,
    metricBasis: OptimizationMetricBasis | undefined, timingMode: NonNullable<OptimStreamObservation['timingMode']>,
    command: readonly string[]) =>
    (await readProgressiveAuditBlocks(identity, [point], metricBasis, timingMode, () => command)).get(candidateEncodingKey(point))

  /** Both feasible and oversized scored evidence, excluding the current title. */
  const readTransferObservations = (source: OptimStreamWarmSource,
    timingMode: NonNullable<OptimStreamObservation['timingMode']> = 'isolated',
    currentVideoCap = source.maximumVideoRate, trainingSources?: readonly string[]): Promise<OptimStreamTransferObservation[]> => withDatabase(db => {
    trainingSources?.forEach(assertIdentity)
    const trainingKeys=JSON.stringify(trainingSources??null)
    if (!isFinitePositive(currentVideoCap)) throw new Error('Invalid current video cap for OptimStream transfer evidence')
    const limit = Math.min(maxEntries, DEFAULT_WARM_START_LIMIT)
    const rows = db.prepare<{ compatibility: string; sourceSha256: string; rate: number; timingMode: string; trainingKeys: string },
      { payload: string }>(`
      SELECT payload FROM observations
      WHERE json_extract(payload, '$.warmSource.compatibility') = @compatibility
        AND json_extract(payload, '$.warmSource.sourceSha256') <> @sourceSha256
        AND coalesce(json_extract(payload, '$.timingMode'), 'isolated') = @timingMode
        AND (@trainingKeys='null' OR json_extract(payload, '$.warmSource.sourceSha256') IN (SELECT value FROM json_each(@trainingKeys)))
      ORDER BY max(json_extract(payload, '$.warmSource.maximumVideoRate') / @rate,
        @rate / json_extract(payload, '$.warmSource.maximumVideoRate')), seq DESC`)
      .iterate({ compatibility: source.compatibility, sourceSha256: source.sourceSha256,
        rate: source.maximumVideoRate, timingMode, trainingKeys })
    const seen = new Set<string>()
    const scored: OptimStreamTransferObservation[] = []
    for (const { payload } of rows) {
      const value: unknown = JSON.parse(payload)
      if (!validateObservation(value) || !value.warmSource) throw new Error('Invalid stored OptimStream transfer evidence')
      const { candidate, warmSource, dispatchWallMs } = value
      const encodeEffort = recommendationEncodeEffort(candidate)
      const rate = recommendationVideoRate(candidate)
      const quality = recommendationQuality(candidate)
      const structural = recommendationQuality(candidate, 'symmetric-filtered')
      // Incomplete weighted projections may be retained as evidence, but
      // must never enter the posterior as ordinary unweighted estimates.
      if (!isFinitePositive(rate) || !quality) continue
      const key = JSON.stringify([warmSource.sourceSha256, candidateEncodingKey(candidate)])
      if (seen.has(key)) continue
      seen.add(key)
      scored.push({ point: candidate, sourceSha256: warmSource.sourceSha256,
        rateRatio: rate / warmSource.maximumVideoRate,
        sourceRateRatio: warmSource.maximumVideoRate / currentVideoCap,
        ...(warmSource.content ? { sourceContent: warmSource.content } : {}),
        ...(structural ? { structuralMean: structural.mean, structuralP5: structural.p5 } : {}),
        p5: quality.p5, mean: quality.mean, cambi: candidate.stratifiedPanelEvidence?.cambiMean ?? candidate.cambiMean,
        ...(isFinitePositive(encodeEffort) ? { encodeSecondsPerSampleSecond: encodeEffort } : {}),
        ...(dispatchWallMs === undefined ? {} : { probeSecondsPerSampleSecond: dispatchWallMs / 1000 / candidate.sampledDurationSeconds }) })
      if (scored.length >= limit) break
    }
    const rejected = db.prepare<{ compatibility: string; sourceSha256: string; rate: number; timingMode: string; trainingKeys: string },
      IndexedSizeRejection>(`SELECT identity,candidate_key,timing_mode,compatibility,source_sha256,source_rate,payload FROM size_rejections WHERE compatibility=@compatibility
      AND source_sha256<>@sourceSha256 AND timing_mode=@timingMode
      AND (@trainingKeys='null' OR source_sha256 IN (SELECT value FROM json_each(@trainingKeys)))
      ORDER BY max(source_rate/@rate,@rate/source_rate), identity,candidate_key`)
      .iterate({ compatibility: source.compatibility, sourceSha256: source.sourceSha256, rate: source.maximumVideoRate,
        timingMode, trainingKeys })
    let censoredCount = 0
    for (const row of rejected) {
      const { value, ratio } = decodeIndexedSizeRejection(row)
      const { bound, source: previous } = value
      const key = JSON.stringify([previous.sourceSha256, candidateEncodingKey(bound)])
      if (seen.has(key)) continue
      seen.add(key)
      scored.push({ point: bound, sourceSha256: previous.sourceSha256, rateRatio: ratio,
        sourceRateRatio: previous.maximumVideoRate / currentVideoCap,
        ...(previous.content ? { sourceContent: previous.content } : {}), censored: true })
      if (++censoredCount >= limit) break
    }
    return scored
  })


  // Prefer complete trajectories, then longer observed prefixes, regardless of gain.
  const validTrajectory = (row: MarginalUtilityTrajectory) =>
    row && SHA256.test(row.sourceKey) && typeof row.complete === 'boolean' &&
    Array.isArray(row.receipts) && row.receipts.length > 0 && row.receipts.every(r =>
      (r.phase === 'quality-discovery' || r.phase === 'recommendation-search') &&
      (r.effortReference === undefined || (r.phase === 'recommendation-search' && isFinitePositive(r.effortReference))) &&
      isFinitePositive(r.costSeconds) && [r.before,r.after].every(v => Number.isFinite(v) && v >= 0 && v <= 1) &&
      Number.isFinite(r.gain) && Number.isFinite(r.gainPerSecond) &&
      r.gain === r.after - r.before && r.gainPerSecond === r.gain / r.costSeconds)
  type MarginalUtilityTrajectoryDisposition = 'inserted' | 'extended' | 'finalized' | 'unchanged' | 'incompatible'
  const sameMarginalUtilityReceipt = (a: MarginalUtilityTrajectory['receipts'][number], b: MarginalUtilityTrajectory['receipts'][number]) =>
    a.phase === b.phase && a.effortReference === b.effortReference && a.before === b.before && a.after === b.after &&
    a.costSeconds === b.costSeconds && a.gain === b.gain && a.gainPerSecond === b.gainPerSecond
  const upsertMarginalUtilityTrajectory = async (scope: string, row: MarginalUtilityTrajectory): Promise<{ disposition: MarginalUtilityTrajectoryDisposition }> => {
    if (!SHA256.test(scope) || !validTrajectory(row)) throw new Error('Invalid marginal utility trajectory')
    return withDatabase(db => db.transaction((): { disposition: MarginalUtilityTrajectoryDisposition } => {
      const stored = db.prepare<[string, string], { payload: string }>(
        'SELECT payload FROM marginal_utility_trajectories WHERE scope=? AND source_key=?').get(scope, row.sourceKey)
      if (!stored) {
        db.prepare('INSERT INTO marginal_utility_trajectories VALUES (?,?,?,?,?)')
          .run(scope, row.sourceKey, Number(row.complete), row.receipts.length, JSON.stringify(row))
        return { disposition: 'inserted' }
      }
      const existing: MarginalUtilityTrajectory = JSON.parse(stored.payload)
      if (!validTrajectory(existing) || existing.sourceKey !== row.sourceKey) throw new Error('Invalid stored marginal utility trajectory')
      const commonLength = Math.min(existing.receipts.length, row.receipts.length)
      const compatible = existing.receipts.slice(0, commonLength).every((receipt, index) => sameMarginalUtilityReceipt(receipt, row.receipts[index]))
      if (!compatible) return { disposition: 'incompatible' }
      // Finalized trajectories are immutable; only exact replays are idempotent.
      if (existing.complete) return { disposition: 'unchanged' }
      if (row.receipts.length < existing.receipts.length)
        return { disposition: 'unchanged' }
      if (row.receipts.length === existing.receipts.length && row.complete === existing.complete) return { disposition: 'unchanged' }
      db.prepare(`UPDATE marginal_utility_trajectories SET complete=?,receipt_count=?,payload=? WHERE scope=? AND source_key=?`)
        .run(Number(row.complete), row.receipts.length, JSON.stringify(row), scope, row.sourceKey)
      return { disposition: row.complete ? 'finalized' : 'extended' }
    })())
  }
  const readMarginalUtilityHistory = (scope: string, sourceKey: string, trainingSources?: readonly string[]): Promise<MarginalUtilityTrajectory[]> => {
    trainingSources?.forEach(assertIdentity)
    if (!SHA256.test(scope) || !SHA256.test(sourceKey)) throw new Error('Invalid marginal utility scope')
    return withDatabase(db => db.prepare<[string,string,string,string,number], { payload: string; source_key: string }>(
      "SELECT payload,source_key FROM marginal_utility_trajectories WHERE scope=? AND source_key<>? AND (?='null' OR source_key IN (SELECT value FROM json_each(?))) ORDER BY source_key LIMIT ?")
      .all(scope,sourceKey,JSON.stringify(trainingSources??null),JSON.stringify(trainingSources??null),Math.min(maxEntries,DEFAULT_WARM_START_LIMIT)).map(({payload,source_key}) => {
        const row: MarginalUtilityTrajectory = JSON.parse(payload)
        if (!validTrajectory(row) || row.sourceKey !== source_key) throw new Error('Invalid stored marginal utility trajectory')
        return row
      }))
  }

  /** Fingerprint the exact training corpus, including retrieval order and
   * caps, without copying evidence into a second database. All three
   * evidence families are read in one SQLite snapshot. */
  const trainingPriorFingerprint = async (sources: readonly string[]): Promise<string> => {
    sources.forEach(assertIdentity)
    const keys=[...new Set(sources)].sort()
    if(keys.length!==sources.length)throw new Error('Duplicate training prior source')
    const json=JSON.stringify(keys)
    return withDatabase(db=>db.transaction(()=>{
      const hash=createHash('sha256').update(JSON.stringify(['training-prior-corpus-v1',keys,Math.min(maxEntries,DEFAULT_WARM_START_LIMIT)]))
      if(keys.length){
        const queries=[
          "SELECT identity,candidate_key,payload FROM observations WHERE json_extract(payload, '$.warmSource.sourceSha256') IN (SELECT value FROM json_each(?)) ORDER BY seq",
          "SELECT identity,candidate_key,timing_mode,payload FROM size_rejections WHERE source_sha256 IN (SELECT value FROM json_each(?)) ORDER BY identity,candidate_key,timing_mode",
          "SELECT scope,source_key,payload FROM marginal_utility_trajectories WHERE source_key IN (SELECT value FROM json_each(?)) ORDER BY scope,source_key",
        ]
        for(const [index,query] of queries.entries()){
          hash.update(JSON.stringify(['family',index])+'\n')
          for(const row of db.prepare<[string],Record<string,unknown>>(query).iterate(json))
            hash.update(JSON.stringify(row)+'\n')
        }
      }
      return hash.digest('hex')
    })())
  }

  const archivedObservationCount = () => withDatabase(db => db.prepare<[], { count: number }>(
    'SELECT count(*) AS count FROM archived_observations').get()!.count)

  type SelectionApproval=ReturnType<typeof selectionReceipt.parse>
  const selectApproval=(db:Database.Database,identity:string):SelectionApproval|undefined=>{
    const row=db.prepare<[string],{payload:string|null}>('SELECT payload FROM selected_approvals WHERE identity=?').get(identity)
    if(!row?.payload)return undefined
    const receipt=selectionReceipt.parse(JSON.parse(row.payload))
    if(optimStreamMeasurementKey(selectionApprovalBinding(receipt))!==identity)throw new Error('Stored selected approval identity mismatch')
    return receipt
  }
  const recordSelectionApprovals = async (receipts: readonly unknown[]):Promise<string[]> => {
    if(!receipts.length)throw new Error('Missing selected approvals')
    const rows=receipts.map(value=>{const receipt=selectionReceipt.parse(value);return {receipt,identity:optimStreamMeasurementKey(selectionApprovalBinding(receipt))}})
    return withDatabase(db=>db.transaction(()=>{
      // A fresh producer seal can supply its proven payload for an existing historical digest; no inferred payload migration.
      const insert=db.prepare('INSERT INTO selected_approvals(identity,payload) VALUES (?,?) ON CONFLICT(identity) DO UPDATE SET payload=excluded.payload WHERE selected_approvals.payload IS NULL')
      for(const {identity,receipt} of rows){
        insert.run(identity,JSON.stringify(receipt))
        const stored=selectApproval(db,identity)
        if(!stored||!isDeepStrictEqual(JSON.parse(JSON.stringify(stored)),JSON.parse(JSON.stringify(receipt))))throw new Error('Conflicting selected approval receipt')
      }
      return rows.map(row=>row.identity)
    }).immediate())
  }
  const readSelectionApproval=async(identity:string)=>{
    assertIdentity(identity)
    return withDatabase(db=>selectApproval(db,identity))
  }
  const hasSelectionApproval = async (identity: string): Promise<boolean> => {
    assertIdentity(identity)
    return withDatabase(db=>Boolean(db.prepare('SELECT identity FROM selected_approvals WHERE identity=?').get(identity)))
  }
  // The first frozen source-only plan wins atomically across processes.
  // Its geometry and probability contract are checked by the caller before use.
  const readSamplingPlan = async (identity: string): Promise<unknown | undefined> => {
    assertIdentity(identity)
    return withDatabase(db => {
      const row = db.prepare<[string], {payload: string}>('SELECT payload FROM sampling_plans WHERE identity=?').get(identity)
      return row ? JSON.parse(row.payload) : undefined
    })
  }
  const recordSamplingPlan = async (identity: string, plan: unknown): Promise<unknown> => {
    assertIdentity(identity)
    const payload = JSON.stringify(plan)
    if (!payload) throw new Error('Missing sampling plan')
    return withDatabase(db => db.transaction(() => {
      db.prepare('INSERT OR IGNORE INTO sampling_plans VALUES (?,?)').run(identity,payload)
      return JSON.parse(db.prepare<[string], {payload: string}>('SELECT payload FROM sampling_plans WHERE identity=?').get(identity)!.payload)
    }).immediate())
  }

  type SourcePacketMetrics = Awaited<ReturnType<typeof import('../utils/ffprobePacketScanner').scanFFprobePacketMetrics>>
  const validateSourcePacketMetrics = (value: unknown): value is SourcePacketMetrics => {
    if(!value||typeof value!=='object')return false
    const row=value as SourcePacketMetrics
    const integerMap=(map: unknown)=>Boolean(map&&typeof map==='object'&&!Array.isArray(map)&&
      Object.entries(map).every(([index,n])=>/^\d+$/.test(index)&&Number.isSafeInteger(Number(index))&&
        Number.isSafeInteger(n)&&Number(n)>=0))
    const digest=(value:unknown)=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
    const retained=row.orderedRetainedPacketIdentities
    const validRetained=retained===undefined||Boolean(retained&&typeof retained==='object'&&!Array.isArray(retained)&&
      Object.entries(retained).every(([index,identity])=>/^\d+$/.test(index)&&Number.isSafeInteger(Number(index))&&
        identity?.version===1&&Number.isSafeInteger(identity.packetCount)&&identity.packetCount>=0&&
        Number.isSafeInteger(identity.bytes)&&identity.bytes>=0&&identity.bytes===(row.streamBytes?.[Number(index)]??0)&&
        (identity.packetCount>0||identity.bytes===0)&&digest(identity.contentSha256)&&digest(identity.sideDataSha256)&&
        (identity.intrinsicAc3ServiceType===undefined||Number.isInteger(identity.intrinsicAc3ServiceType)&&identity.intrinsicAc3ServiceType>=0&&identity.intrinsicAc3ServiceType<=8&&identity.packetCount>0)&&
        Array.isArray(identity.unsupportedSideData)&&identity.unsupportedSideData.every(type=>typeof type==='string'&&type.length>0)&&
        (identity.audioServiceType===undefined||identity.audioServiceType.packetIndex===0&&identity.packetCount>0&&
          identity.audioServiceType.fields?.side_data_type==='Audio Service Type'&&
          Object.values(identity.audioServiceType.fields).every(value=>typeof value==='string'))))
    return validRetained&&integerMap(row.streamBytes)&&
      (row.streamDurationTicks===undefined||integerMap(row.streamDurationTicks))&&
      (row.incompleteStreamIndexes===undefined||Array.isArray(row.incompleteStreamIndexes)&&
        row.incompleteStreamIndexes.every(i=>Number.isSafeInteger(i)&&i>=0))&&
      (row.bitrate===undefined||Object.values(row.bitrate).every(v=>typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)&&v>=0))
  }
  const readSourcePacketMetrics = async (identity: string): Promise<SourcePacketMetrics | undefined> => {
    assertIdentity(identity)
    return withDatabase(db=>{
      const row=db.prepare<[string],{payload:string}>('SELECT payload FROM source_packet_metrics WHERE identity=?').get(identity)
      if(!row)return undefined
      const metrics:unknown=JSON.parse(row.payload)
      if(!validateSourcePacketMetrics(metrics))throw new Error('Invalid stored source packet accounting')
      return metrics
    })
  }
  const recordSourcePacketMetrics = async (identity: string, metrics: SourcePacketMetrics): Promise<void> => {
    assertIdentity(identity)
    if(!validateSourcePacketMetrics(metrics))throw new Error('Invalid source packet accounting')
    await withDatabase(db=>{
      db.prepare('INSERT OR IGNORE INTO source_packet_metrics VALUES (?,?)').run(identity,JSON.stringify(metrics))
    })
  }

  // Keep raw paired packet evidence; the projection is recomputed by the
  // same pure estimator on both producer and selected-execution paths.
  const readMuxProjection = async (identity: string): Promise<unknown | undefined> => {
    assertIdentity(identity)
    return withDatabase(db=>{
      const row=db.prepare<[string],{payload:string}>('SELECT payload FROM mux_projections WHERE identity=?').get(identity)
      return row?JSON.parse(row.payload):undefined
    })
  }
  const recordMuxProjection = async (identity: string, pairs: unknown): Promise<unknown> => {
    assertIdentity(identity)
    if(!Array.isArray(pairs)||!pairs.length)throw new Error('Missing matched mux packet evidence')
    const payload=JSON.stringify(pairs)
    return withDatabase(db=>db.transaction(()=>{
      db.prepare('INSERT OR IGNORE INTO mux_projections VALUES (?,?)').run(identity,payload)
      return JSON.parse(db.prepare<[string],{payload:string}>('SELECT payload FROM mux_projections WHERE identity=?').get(identity)!.payload)
    }).immediate())
  }

  // A pair's wall time is a joint observation, not two independent timings.
  // Retain replicate identities and exact measurement/resource scope.
  const readConcurrentBatchCosts = async (scope: string): Promise<ConcurrentBatchCostReceipt[]> => {
    assertIdentity(scope)
    return withDatabase(db=>db.prepare<[string,number],{payload:string}>(
      'SELECT payload FROM concurrent_batch_costs WHERE scope=? ORDER BY seq DESC LIMIT ?'
    ).all(scope,Math.min(maxEntries,DEFAULT_WARM_START_LIMIT)).reverse().map(({payload})=>{
      const row=JSON.parse(payload) as ConcurrentBatchCostReceipt
      if(!validConcurrentBatchCost(row))throw new Error('Invalid stored concurrent batch cost')
      return row
    }))
  }
  const recordConcurrentBatchCost = async (scope: string, replicate: string, receipt: ConcurrentBatchCostReceipt): Promise<void> => {
    assertIdentity(scope)
    assertIdentity(replicate)
    if(!validConcurrentBatchCost(receipt))throw new Error('Invalid concurrent batch cost')
    const payload=JSON.stringify(receipt)
    await withDatabase(db=>db.transaction(()=>{
      db.prepare('INSERT OR IGNORE INTO concurrent_batch_costs(scope,replicate,payload) VALUES (?,?,?)').run(scope,replicate,payload)
      const row=db.prepare<[string,string],{payload:string}>('SELECT payload FROM concurrent_batch_costs WHERE scope=? AND replicate=?').get(scope,replicate)
      if(row?.payload!==payload)throw new Error('Conflicting concurrent batch replicate')
    }).immediate())
  }

  // Compact derived relations between already durable measurements. Keep
  // timing/metric/geometry scope separate from exact sample observations.
  // One persistence path for all scope-bound transition evidence. Keep
  // each scope's schema and validation; do not copy exact measurements.
  const recordTransitionReceipt=async<T extends {identity:string;sourceKey:string}>(scope:string,row:T,verify?:(db:Database.Database)=>void,
    prepare?:(db:Database.Database,retained:T|undefined)=>T)=>{
    for(const key of [scope,row.identity,row.sourceKey])assertIdentity(key)
    await withDatabase(db=>db.transaction(()=>{
      const retained=db.prepare<[string,string],{payload:string}>('SELECT payload FROM fidelity_transition_receipts WHERE scope=? AND identity=?').get(scope,row.identity)
      const payload=JSON.stringify(prepare?prepare(db,retained?JSON.parse(retained.payload):undefined):row)
      if(retained){
        if(retained.payload!==payload)throw new Error('Conflicting transition receipt')
        return
      }
      verify?.(db)
      db.prepare('INSERT INTO fidelity_transition_receipts VALUES (?,?,?,?)').run(scope,row.identity,row.sourceKey,payload)
      const committed=db.prepare<[string,string],{payload:string}>('SELECT payload FROM fidelity_transition_receipts WHERE scope=? AND identity=?').get(scope,row.identity)
      if(committed?.payload!==payload)throw new Error('Transition receipt was not retained')
    }).immediate())
  }
  const readTransitionReceipts=<T>(scope:string,sourceKey:string,validate?:(row:T)=>boolean):Promise<T[]>=>{
    assertIdentity(scope);assertIdentity(sourceKey)
    return withDatabase(db=>db.prepare<[string,string,number],{payload:string}>(
      'SELECT payload FROM fidelity_transition_receipts WHERE scope=? AND source_key<>? ORDER BY rowid DESC LIMIT ?'
    ).all(scope,sourceKey,Math.min(maxEntries,DEFAULT_WARM_START_LIMIT)).map(({payload})=>{
      const row:T=JSON.parse(payload)
      if(validate&&!validate(row))throw new Error('Invalid stored transition receipt')
      return row
    }))
  }
  // Ordinary forecast capture shares the immutable evidence relation, not its
  // experimental continuation scope or readers. No measured scores are copied.
  type TuningForecast = {
    version:1;id:number;phase:'tuning';coordinate:string;scope:string;commandFingerprint:string;
    windows:readonly {startSeconds:number;durationSeconds:number}[];metricBasis:OptimizationMetricBasis;
    maximumVideoRate:number;timingMode:NonNullable<OptimStreamObservation['timingMode']>;
    solverKind:string;searchVersion:number;status:string;qualityBasis?:string;
    vector:Record<string,number>;fittedMarginals?:Record<string,{mean:number;sd:number}>
  }
  type TuningForecastDispatch={identity:string;kind:'tuning-forecast-dispatch';sourceKey:string;runIdentity:string;forecast:TuningForecast;
    plannedSlots:readonly {scope:string;slot:number}[];sourceDurationSeconds:number;samplingPlanKey?:string;preexistingSlots:number;
    cohortIdentity?:string;timingQualification?:TuningTimingQualification;preexistingPricedSlots?:readonly {scope:string;slot:number;observationKey:string}[]}
  const forecastAxes=['logRate','mean','p5','logEncodeEffort']
  const validTuningForecast=(f:TuningForecast)=>Boolean(f&&f.version===1&&Number.isSafeInteger(f.id)&&f.id>0&&f.phase==='tuning'&&
    f.coordinate&&[f.scope,f.commandFingerprint].every(v=>SHA256.test(v))&&
    f.windows.length&&f.windows.every(w=>isFiniteNonnegative(w.startSeconds)&&isFinitePositive(w.durationSeconds))&&
    isOptimizationMetricBasis(f.metricBasis)&&isFinitePositive(f.maximumVideoRate)&&
    ['isolated','parallel-source-adaptive-pipeline-v1','parallel-stages-v1','parallel-stages-score2-v1'].includes(f.timingMode)&&f.solverKind&&Number.isSafeInteger(f.searchVersion)&&
    ['available','reused-samples','no-dispatch-forecast','incomplete-forecast'].includes(f.status)&&
    Object.entries(f.vector).every(([key,x])=>forecastAxes.includes(key)&&Number.isFinite(x))&&
    (f.status!=='available'||forecastAxes.every(key=>Object.hasOwn(f.vector,key))&&
      ['primary-reference','symmetric-filtered'].includes(f.qualityBasis??''))&&
    (f.fittedMarginals===undefined||Object.entries(f.fittedMarginals).every(([key,g])=>
      [...forecastAxes,'primaryMean','primaryP5','logProbeEffort'].includes(key)&&Number.isFinite(g.mean)&&isFiniteNonnegative(g.sd))))
  const validPricedTimingSlots=(slots:readonly {scope:string;slot:number;expectedIncrementalMs:number}[])=>Boolean(Array.isArray(slots)&&
    slots.length>0&&slots.every(s=>Boolean(s&&typeof s==='object'&&SHA256.test(s.scope)&&Number.isSafeInteger(s.slot)&&s.slot>=0&&
      isFinitePositive(s.expectedIncrementalMs)))&&new Set(slots.map(s=>`${s.scope}:${s.slot}`)).size===slots.length)
  const validTuningTimingQualification=(value:TuningTimingQualification|undefined)=>value===undefined||Boolean(value&&value.version===1&&(
    value.availability==='unavailable'&&['legacy-missing','emitter-not-integrated'].includes(value.reason)||
    value.availability==='available'&&value.origin==='pre-dispatch'&&value.qualification==='unqualified'&&
    ['bracket-supported','extrapolation-shadow'].includes(value.predictionClass)&&
    isFiniteNonnegative(value.cqBracketDistance)&&SHA256.test(value.compatibilityIdentity??'')&&validPricedTimingSlots(value.pricedSlots)||
    value.availability==='available'&&value.origin==='pre-dispatch'&&
    (value.qualification==='independently-qualified-extrapolation'||value.qualification==='independently-qualified-bracket')&&value.predictionClass===value.qualification&&
    isFiniteNonnegative(value.cqBracketDistance)&&SHA256.test(value.compatibilityIdentity??'')&&
    Number.isSafeInteger(value.verifiedIndependentTitleGroups)&&value.verifiedIndependentTitleGroups>=Math.ceil(1/.05)-1&&
    isFinitePositive(value.upperMultiplier)&&value.upperMultiplier>=1&&
    SHA256.test(value.supportEvidenceIdentity??'')&&validPricedTimingSlots(value.pricedSlots)))
  const recordTuningForecastDispatch=async(scope:string,input:Omit<TuningForecastDispatch,'identity'|'kind'|'preexistingSlots'>)=>{
    const {sourceKey,runIdentity,forecast,plannedSlots,sourceDurationSeconds,samplingPlanKey,timingQualification}=input
    assertIdentity(runIdentity)
    if(!validTuningForecast(forecast)||!isFinitePositive(sourceDurationSeconds)||
      forecast.windows.some(w=>w.startSeconds+w.durationSeconds>sourceDurationSeconds)||
      plannedSlots.length!==forecast.windows.length||new Set(plannedSlots.map(s=>s.slot)).size!==plannedSlots.length||
      new Set(plannedSlots.map(s=>s.scope)).size!==plannedSlots.length||
      plannedSlots.some(s=>!SHA256.test(s.scope)||!Number.isSafeInteger(s.slot)||s.slot<0)||
      (timingQualification?.availability==='available'&&timingQualification.pricedSlots.some(priced=>
        !plannedSlots.some(planned=>planned.scope===priced.scope&&planned.slot===priced.slot)))||
      samplingPlanKey!==undefined&&!SHA256.test(samplingPlanKey)||input.cohortIdentity!==undefined&&!SHA256.test(input.cohortIdentity)||!validTuningTimingQualification(timingQualification))throw new Error('Invalid tuning dispatch forecast')
    const identity=optimStreamMeasurementKey(['ordinary-tuning-forecast-dispatch-v1',runIdentity,forecast.id,sourceKey,forecast.scope,forecast.coordinate,forecast.commandFingerprint])
    const row:TuningForecastDispatch={...input,identity,kind:'tuning-forecast-dispatch',preexistingSlots:0}
    const key=observationKey({candidate:forecast.coordinate,commandFingerprint:forecast.commandFingerprint,timingMode:forecast.timingMode})
    await recordTransitionReceipt(scope,row,undefined,(db,retained)=>{
      const lookup=db.prepare('SELECT 1 FROM observations WHERE identity=? AND candidate_key=?')
      const preexistingPricedSlots=timingQualification?.availability==='available'
        ? timingQualification.pricedSlots.filter(s=>lookup.get(s.scope,key)).map(s=>({...s,observationKey:key})) : undefined
      return {...row,preexistingSlots:retained?.preexistingSlots??plannedSlots.filter(s=>lookup.get(s.scope,key)).length,
        ...(preexistingPricedSlots?{preexistingPricedSlots:retained?.preexistingPricedSlots??preexistingPricedSlots}:{})}
    })
    return identity
  }
  type ExactTuningPanel={forecast:Pick<TuningForecast,'scope'|'coordinate'|'commandFingerprint'|'metricBasis'|'timingMode'|'windows'>;
    plannedSlots:TuningForecastDispatch['plannedSlots'];samplingPlanKey?:string;sourceDurationSeconds:number}
  type ExactTuningSlot={scope:string;binding:TuningWindowBinding}
  const verifyExactTuningPanel=(db:Database.Database,sourceKey:string,panel:ExactTuningPanel,responseFingerprint:string,slots:readonly ExactTuningSlot[],allowMissingParent=false)=>{
    const f=panel.forecast
    if(slots.length!==f.windows.length||slots.length!==panel.plannedSlots.length)throw new Error('Incomplete exact tuning panel')
    const key=observationKey({candidate:f.coordinate,commandFingerprint:f.commandFingerprint,timingMode:f.timingMode})
    const lookup=db.prepare<[string,string],{payload:string}>('SELECT payload FROM observations WHERE identity=? AND candidate_key=?')
    const observation=(identity:string)=>lookup.get(identity,key)
    const parent=observation(f.scope)
    if(!parent&&allowMissingParent)return undefined
    const aggregate:unknown=parent&&JSON.parse(parent.payload)
    if(!validateObservation(aggregate)||aggregate.tuningWindow||aggregate.candidate.sampleResponseFingerprint!==responseFingerprint||
      !sameOptimizationMetricContract(aggregate.candidate.metricBasis,f.metricBasis))throw new Error('Missing exact aggregate forecast observation')
    // Reconstruct the exact observation in the original panel order using
    // immutable already-scored slots. No alternate scores or copies are stored.
    const samples=slots.map(({scope,binding},i)=>{
      assertIdentity(scope)
      if(!validTuningWindowBinding(binding)||binding.sourceKey!==sourceKey||binding.startSeconds!==f.windows[i].startSeconds||
        binding.durationSeconds!==f.windows[i].durationSeconds||scope!==panel.plannedSlots[i].scope||
        binding.slot!==panel.plannedSlots[i].slot)throw new Error('Forecast slot differs from its planned geometry')
      const saved=observation(scope)
      const stored:unknown=saved&&JSON.parse(saved.payload)
      if(!validateObservation(stored))throw new Error('Missing immutable forecast slot receipt')
      return reindexMeasuredWindowSample(restoreTuningWindow(stored,binding,f.metricBasis).sample,i)
    })
    const candidate=aggregate.candidate
    const primary=summarizeFrameScores(samples.flatMap(s=>s.vmafScores),samples.flatMap(s=>s.cambiScores))
    const pooled=poolMeasuredStructuralVmaf(samples,slots.map(s=>s.binding.referenceFrames))
    if(samplePanelResponseFingerprint(samples,f.metricBasis.model)!==responseFingerprint||
      primary.vmafMean!==candidate.vmafMean||primary.vmafP5!==candidate.vmafP5||primary.cambiMean!==candidate.cambiMean||
      !isDeepStrictEqual(pooled,candidate.pooledStructuralVmaf)||
      samples.reduce((n,s)=>n+s.outputBytes,0)!==candidate.outputBytes||
      samples.reduce((n,s)=>n+s.sampledDurationSeconds,0)!==candidate.sampledDurationSeconds||
      samples.reduce((n,s)=>n+s.encodingDurationMs,0)!==candidate.encodingDurationMs)
      throw new Error('Forecast aggregate differs from its immutable raw slot responses')
    let frozenPlan
    if(panel.samplingPlanKey){
      const frozen=db.prepare<[string],{payload:string}>('SELECT payload FROM sampling_plans WHERE identity=?').get(panel.samplingPlanKey)
      if(!frozen)throw new Error('Missing immutable forecast sampling plan')
      const raw=JSON.parse(frozen.payload)
      const plan=frozenPlan=validateFrozenSamplingPlan(raw,{version:raw.version,durationSeconds:panel.sourceDurationSeconds,count:f.windows.length,
        poolCount:3*f.windows.length,auditCount:raw.auditPlan?.windows?.length,reservedOutputWindows:[]})
      const selected=plan.contentSampling.strata.map((s:{selected:number})=>s.selected)
      if(!isDeepStrictEqual(plan.windows,f.windows)||!isDeepStrictEqual(selected,panel.plannedSlots.map(s=>s.slot)))
        throw new Error('Forecast geometry differs from its frozen sampling plan')
      const weighted=summarizeStratifiedPanel(samples,plan.contentSampling.strata.map((s:{inclusionProbability:number})=>s.inclusionProbability),
        {candidateWindows:plan.contentSampling.candidateWindows,selected,windows:f.windows,complete:true})
      if(!weighted||!isDeepStrictEqual(weighted,candidate.stratifiedPanelEvidence))throw new Error('Forecast weighted aggregate differs from its immutable raw slot responses')
    }else if(candidate.stratifiedPanelEvidence!==undefined)throw new Error('Missing frozen plan for weighted forecast aggregate')
    return {candidate,frozenPlan}
  }
  type TuningTimingSlotReference=ExactTuningSlot&{newlyObserved:true}
  const verifyExactFreshTimingSlot=(db:Database.Database,dispatch:TuningForecastDispatch,reference:TuningTimingSlotReference)=>{
    const timing=dispatch.timingQualification
    if(timing?.availability!=='available'||reference.newlyObserved!==true||!validTuningWindowBinding(reference.binding)||
      reference.binding.sourceKey!==dispatch.sourceKey)throw new Error('Invalid fresh timing window reference')
    const priced=timing.pricedSlots.find(slot=>slot.scope===reference.scope&&slot.slot===reference.binding.slot)
    if(!priced||dispatch.preexistingPricedSlots?.some(slot=>slot.scope===priced.scope&&slot.slot===priced.slot))
      throw new Error('Timing window was not priced as a fresh dispatch slot')
    const plannedIndex=dispatch.plannedSlots.findIndex(slot=>slot.scope===priced.scope&&slot.slot===priced.slot)
    const window=dispatch.forecast.windows[plannedIndex]
    if(plannedIndex<0||!window||reference.binding.startSeconds!==window.startSeconds||reference.binding.durationSeconds!==window.durationSeconds)
      throw new Error('Timing window differs from its exact planned slot geometry')
    const key=observationKey({candidate:dispatch.forecast.coordinate,commandFingerprint:dispatch.forecast.commandFingerprint,
      timingMode:dispatch.forecast.timingMode})
    const stored=db.prepare<[string,string],{payload:string}>('SELECT payload FROM observations WHERE identity=? AND candidate_key=?').get(reference.scope,key)
    const observation:unknown=stored&&JSON.parse(stored.payload)
    if(!validateObservation(observation)||!observation.tuningWindow||observation.commandFingerprint!==dispatch.forecast.commandFingerprint||
      observation.timingMode!==dispatch.forecast.timingMode||!sameTuningWindowBinding(observation.tuningWindow.binding,reference.binding)||
      !isFinitePositive(observation.probeWallMs))throw new Error('Missing exact newly observed physical timing window')
    return {priced,actualPhysicalElapsedMs:observation.probeWallMs}
  }
  const hasRightCensoredTimingSlot=(db:Database.Database,scope:string,sourceKey:string,candidateKey:string,
    commandFingerprint:string,timingMode:NonNullable<OptimStreamObservation['timingMode']>,slot:number,startSeconds:number,durationSeconds:number)=>{
    for(const {payload} of db.prepare<[string,string],{payload:string}>(
      "SELECT payload FROM fidelity_transition_receipts WHERE scope=? AND source_key=? AND json_extract(payload,'$.kind')='tuning-window-right-censored' ORDER BY rowid"
    ).iterate(scope,sourceKey)){
      const row:unknown=JSON.parse(payload)
      if(row&&typeof row==='object'&&(row as TuningWindowRightCensored).kind==='tuning-window-right-censored'){
        const censored=row as TuningWindowRightCensored
        if(censored.candidateKey===candidateKey&&censored.commandFingerprint===commandFingerprint&&censored.timingMode===timingMode&&
          validTuningWindowBinding(censored.binding)&&isFinitePositive(censored.elapsedMs)&&
          ['local-action-expiry','global-deadline'].includes(censored.reason)&&
          censored.binding.sourceKey===sourceKey&&censored.binding.slot===slot&&censored.binding.startSeconds===startSeconds&&
          censored.binding.durationSeconds===durationSeconds)return true
      }
    }
    return false
  }
  const recordTuningForecastSettlement=async(scope:string,input:{sourceKey:string;dispatchIdentity:string;status:string;elapsedMs:number;
    responseFingerprint?:string;slots?:readonly {scope:string;binding:TuningWindowBinding}[];
    timingWindowSlots?:readonly TuningTimingSlotReference[];
    stage?: 'admission'|'tuning'; censorReason?: 'true-admission-timeout'|'local-action-expiry'|'global-deadline'|'external-cancellation'|'completed';
    timingCompatibility?: string})=>{
    const {sourceKey,dispatchIdentity,status,elapsedMs,responseFingerprint,slots}=input
    assertIdentity(dispatchIdentity)
    const matched=status==='matched-fresh-tuning'
    if(!isFinitePositive(elapsedMs)||!['matched-fresh-tuning','incomplete-tuning-samples','interrupted-or-failed','unmeasured',
      'reused-samples','no-dispatch-forecast','incomplete-forecast','scope-mismatch','size-censored','source-changed','coordinate-mismatch',
      'metric-mismatch','incomplete-window-evidence','incomparable-measurement','incomplete-observation'].includes(status)||
      (input.stage!==undefined&&!['admission','tuning'].includes(input.stage)) ||
      (input.censorReason!==undefined&&!['true-admission-timeout','local-action-expiry','global-deadline','external-cancellation','completed'].includes(input.censorReason)) ||
      (input.timingCompatibility!==undefined&&(!input.timingCompatibility||typeof input.timingCompatibility!=='string')) ||
      (input.timingWindowSlots!==undefined&&(!Array.isArray(input.timingWindowSlots)||input.timingWindowSlots.length===0||
        new Set(input.timingWindowSlots.map(slot=>`${slot.scope}:${slot.binding?.slot}`)).size!==input.timingWindowSlots.length||
        input.timingWindowSlots.some(slot=>!slot||!SHA256.test(slot.scope)||slot.newlyObserved!==true||!validTuningWindowBinding(slot.binding)))) ||
      (matched? !responseFingerprint||!SHA256.test(responseFingerprint)||!slots?.length : responseFingerprint!==undefined||slots!==undefined))
      throw new Error('Invalid tuning forecast settlement')
    const identity=optimStreamMeasurementKey(['ordinary-tuning-forecast-settlement-v1',dispatchIdentity])
    await recordTransitionReceipt(scope,{...input,identity,kind:'tuning-forecast-settlement'},db=>{
      const raw=db.prepare<[string,string],{payload:string}>('SELECT payload FROM fidelity_transition_receipts WHERE scope=? AND identity=?').get(scope,dispatchIdentity)
      const dispatch:TuningForecastDispatch|undefined=raw&&JSON.parse(raw.payload)
      if(!dispatch||dispatch.kind!=='tuning-forecast-dispatch'||dispatch.sourceKey!==sourceKey||!validTuningForecast(dispatch.forecast))
        throw new Error('Missing exact forecast dispatch')
      if(input.timingWindowSlots?.length){
        if(dispatch.timingQualification?.availability!=='available'||input.stage!=='tuning'||!input.timingCompatibility)
          throw new Error('Missing exact timing dispatch binding')
        for(const reference of input.timingWindowSlots)verifyExactFreshTimingSlot(db,dispatch,reference)
      }
      if(!matched)return
      if(dispatch.timingQualification?.availability==='available'&&
        (input.stage!=='tuning'||input.censorReason!=='completed'||!input.timingCompatibility))
        throw new Error('Incomplete exact timing settlement')
      const f=dispatch.forecast
      if(f.status!=='available'||dispatch.preexistingSlots!==0||!slots||slots.length!==f.windows.length||new Set(slots.map(s=>s.binding.slot)).size!==slots.length)
        throw new Error('Incomplete strict matched forecast geometry')
      verifyExactTuningPanel(db,sourceKey,dispatch,responseFingerprint!,slots)
    })
  }
  type TuningForecastSettlement={kind:'tuning-forecast-settlement';identity:string;sourceKey:string;dispatchIdentity:string;
    status:string;elapsedMs:number;responseFingerprint?:string;slots?:readonly ExactTuningSlot[];
    timingWindowSlots?:readonly TuningTimingSlotReference[];stage?:'admission'|'tuning';
    censorReason?:'true-admission-timeout'|'local-action-expiry'|'global-deadline'|'external-cancellation'|'completed';timingCompatibility?:string}
  const readTuningForecastReceipts=(scope:string,excludedSource:string)=>readTransitionReceipts<TuningForecastDispatch|TuningForecastSettlement>(scope,excludedSource)
  const readTuningTimingEvidence=async(scope:string,excludedSource:string):Promise<TuningTimingEvidenceResult>=>{
    assertIdentity(scope);assertIdentity(excludedSource)
    return withDatabase(db=>{
      const rows=db.prepare<[string,string],{payload:string}>(
        'SELECT payload FROM fidelity_transition_receipts WHERE scope=? AND source_key<>? ORDER BY rowid ASC'
      ).iterate(scope,excludedSource)
      const dispatches=new Map<string,TuningForecastDispatch>()
      const settled=new Set<string>()
      const events:TuningTimingEvidenceEvent[]=[]
      for(const {payload} of rows){
        const row=JSON.parse(payload) as TuningForecastDispatch|TuningForecastSettlement
        if(row.kind==='tuning-forecast-dispatch'){
          if(!validTuningForecast(row.forecast)||!validTuningTimingQualification(row.timingQualification))throw new Error('Invalid stored tuning forecast dispatch')
          dispatches.set(row.identity,row)
          continue
        }
        if(row.kind!=='tuning-forecast-settlement')continue
        const settlement=row,dispatch=dispatches.get(settlement.dispatchIdentity)
        if(!dispatch||dispatch.sourceKey!==settlement.sourceKey)throw new Error('Tuning timing settlement has no exact dispatch')
        settled.add(dispatch.identity)
        const timing=dispatch.timingQualification
        const panelMatched=settlement.status==='matched-fresh-tuning'
        if(!panelMatched&&(settlement.censorReason&&settlement.censorReason!=='completed'||settlement.status!=='incomplete-tuning-samples'))events.push({kind:'unresolved',dispatchIdentity:dispatch.identity,sourceKey:dispatch.sourceKey,
          reason:settlement.censorReason&&settlement.censorReason!=='completed'?'right-censored':
            ['interrupted-or-failed','unmeasured','incomplete-tuning-samples'].includes(settlement.status)?'incomplete-settlement':'non-fresh-settlement',
          status:settlement.status,elapsedMs:settlement.elapsedMs,...(settlement.censorReason?{censorReason:settlement.censorReason}:{}),
          ...(settlement.timingCompatibility?{timingCompatibility:settlement.timingCompatibility}:{})})
        if(timing?.availability!=='available'){
          events.push({kind:'unresolved',dispatchIdentity:dispatch.identity,sourceKey:dispatch.sourceKey,
            reason:'legacy-or-unavailable-prediction',status:settlement.status,elapsedMs:settlement.elapsedMs,
            ...(settlement.timingCompatibility?{timingCompatibility:settlement.timingCompatibility}:{})})
          continue
        }
        if(settlement.stage!=='tuning'||!settlement.timingCompatibility){
          for(const pricedSlot of timing.pricedSlots)events.push({kind:'unresolved',dispatchIdentity:dispatch.identity,
            sourceKey:dispatch.sourceKey,pricedSlot,reason:'incomplete-settlement',status:settlement.status,
            elapsedMs:settlement.elapsedMs,...(settlement.timingCompatibility?{timingCompatibility:settlement.timingCompatibility}:{})})
          continue
        }
        if(settlement.timingCompatibility!==timing.compatibilityIdentity){
          events.push({kind:'unresolved',dispatchIdentity:dispatch.identity,sourceKey:dispatch.sourceKey,
            reason:'timing-compatibility-mismatch',status:settlement.status,elapsedMs:settlement.elapsedMs,
            timingCompatibility:settlement.timingCompatibility})
          continue
        }
        if(panelMatched){
          if(!SHA256.test(settlement.responseFingerprint??'')||!settlement.slots?.length){
            events.push({kind:'unresolved',dispatchIdentity:dispatch.identity,sourceKey:dispatch.sourceKey,
              reason:'invalid-exact-evidence',status:settlement.status,elapsedMs:settlement.elapsedMs})
            continue
          }
          try{verifyExactTuningPanel(db,dispatch.sourceKey,dispatch,settlement.responseFingerprint!,settlement.slots)}
          catch(error){
            events.push({kind:'unresolved',dispatchIdentity:dispatch.identity,sourceKey:dispatch.sourceKey,
              reason:'invalid-exact-evidence',status:settlement.status,elapsedMs:settlement.elapsedMs,
              detail:error instanceof Error?error.message:String(error)})
            continue
          }
        }
        const timingReferences=settlement.timingWindowSlots??[]
        const slotKey=(slot:{scope:string;slot:number})=>`${slot.scope}:${slot.slot}`
        for(const pricedSlot of timing.pricedSlots){
          const reference=timingReferences.find(row=>row.scope===pricedSlot.scope&&row.binding.slot===pricedSlot.slot)
          if(dispatch.preexistingPricedSlots?.some(row=>row.scope===pricedSlot.scope&&row.slot===pricedSlot.slot)){
            events.push({kind:'unresolved',dispatchIdentity:dispatch.identity,sourceKey:dispatch.sourceKey,pricedSlot,
              reason:'preexisting-priced-slot',status:settlement.status,elapsedMs:settlement.elapsedMs})
            continue
          }
          if(!reference){
            const plannedIndex=dispatch.plannedSlots.findIndex(row=>row.scope===pricedSlot.scope&&row.slot===pricedSlot.slot)
            const window=dispatch.forecast.windows[plannedIndex]
            const censored=window&&hasRightCensoredTimingSlot(db,pricedSlot.scope,dispatch.sourceKey,dispatch.forecast.coordinate,
              dispatch.forecast.commandFingerprint,dispatch.forecast.timingMode,pricedSlot.slot,window.startSeconds,window.durationSeconds)
            events.push({kind:'unresolved',dispatchIdentity:dispatch.identity,sourceKey:dispatch.sourceKey,pricedSlot,
              reason:censored||settlement.censorReason&&settlement.censorReason!=='completed'?'right-censored':'missing-priced-slot',
              status:settlement.status,elapsedMs:settlement.elapsedMs,...(settlement.censorReason?{censorReason:settlement.censorReason}:{})})
            continue
          }
          try{
            const verified=verifyExactFreshTimingSlot(db,dispatch,reference)
            events.push({kind:'matched-window-timing',residual:{dispatch:{identity:dispatch.identity,sourceKey:dispatch.sourceKey,
              runIdentity:dispatch.runIdentity,scope:dispatch.forecast.scope,coordinate:dispatch.forecast.coordinate,
              commandFingerprint:dispatch.forecast.commandFingerprint,timingMode:dispatch.forecast.timingMode,timingQualification:timing,
              ...(dispatch.cohortIdentity?{cohortIdentity:dispatch.cohortIdentity}:{})},
              pricedSlot:verified.priced,settlement:{identity:settlement.identity,panelStatus:settlement.status,
                slot:{scope:reference.scope,binding:reference.binding},newlyObserved:true,
                actualPhysicalElapsedMs:verified.actualPhysicalElapsedMs,timingCompatibility:settlement.timingCompatibility},
              actualOverPredictedLogRatio:Math.log(verified.actualPhysicalElapsedMs)-Math.log(verified.priced.expectedIncrementalMs),
              statisticalCredit:'none-store-does-not-activate'}})
          }catch(error){
            events.push({kind:'unresolved',dispatchIdentity:dispatch.identity,sourceKey:dispatch.sourceKey,pricedSlot,
              reason:'invalid-exact-evidence',status:settlement.status,elapsedMs:settlement.elapsedMs,
              detail:error instanceof Error?error.message:String(error)})
          }
        }
      }
      for(const [identity,dispatch] of dispatches)if(!settled.has(identity))events.push({kind:'unresolved',dispatchIdentity:identity,
        sourceKey:dispatch.sourceKey,reason:'missing-settlement'})
      return {timingScope:scope,excludedSource,completeMatchedEvidence:false,events:events.map(event=>{
        if(event.kind!=='unresolved')return event
        const dispatch=dispatches.get(event.dispatchIdentity),timing=dispatch?.timingQualification
        const bound={...event,...(dispatch?.cohortIdentity?{cohortIdentity:dispatch.cohortIdentity}:{})}
        if(timing?.availability!=='available')return bound
        return {...bound,timingCompatibility:timing.compatibilityIdentity,predictionClass:timing.predictionClass,
          cqBracketDistance:timing.cqBracketDistance,...(event.timingCompatibility&&event.timingCompatibility!==timing.compatibilityIdentity?
            {actualTimingCompatibility:event.timingCompatibility}:{})}
      })}
    })
  }
  type AuditTargetVector={primaryMean:number;primaryP5:number;structuralMean?:number;structuralP5?:number;logRate:number;logEncodeEffort:number}
  const auditTargetVector=(row:MeasuredCandidate,maximumVideoRate:number):AuditTargetVector|undefined=>{
    const primary=recommendationQuality(row,'primary-reference'),structural=recommendationQuality(row,'symmetric-filtered')
    const rate=recommendationVideoRate(row),effort=recommendationEncodeEffort(row)
    if(!primary||!isFinitePositive(rate)||!isFinitePositive(effort)||!isFinitePositive(maximumVideoRate))return undefined
    return {primaryMean:primary.mean/100,primaryP5:primary.p5/100,
      ...(structural?{structuralMean:structural.mean/100,structuralP5:structural.p5/100}:{}),
      logRate:Math.log(rate/maximumVideoRate),logEncodeEffort:Math.log1p(effort)}
  }
  const targetDelta=(before:AuditTargetVector,after:AuditTargetVector)=>Object.fromEntries(Object.entries(before).flatMap(([axis,v])=>
    Number.isFinite(after[axis as keyof AuditTargetVector])?[[axis,after[axis as keyof AuditTargetVector]!-v]]:[])) as Partial<AuditTargetVector>
  type AuditTargetDispatch={
    identity:string;kind:'audit-target-dispatch';sourceKey:string;runIdentity:string;tuning:ExactTuningPanel;
    responseFingerprint:string;nominationResponseFingerprint?:string;slots:readonly ExactTuningSlot[];auditScope:string;
    auditBlocks:readonly {scope:string;startSeconds:number;durationSeconds:number}[];maximumVideoRate:number;
    family:string;preexistingBlocks:number;baseline?:AuditTargetVector;distribution:'unidentified';
    signed?:{priorIdentity:string;forecast:AuditTargetVector;model:'same-title-first-pair'}
  }
  type AuditTargetSettlement={identity:string;kind:'audit-target-settlement';sourceKey:string;dispatchIdentity:string;
    status:string;elapsedMs:number;blocks?:readonly {scope:string;responseFingerprint:string}[];residual?:Partial<AuditTargetVector>}
  const recordAuditTargetDispatch=async(scope:string,input:Omit<AuditTargetDispatch,'identity'|'kind'|'family'|'preexistingBlocks'|'baseline'|'distribution'|'signed'>&{
    auditPlan:{independent:boolean;positions:readonly number[];windows:readonly {startSeconds:number;durationSeconds:number}[];overlaps:readonly unknown[]}})=>{
    const {auditPlan,...binding}=input
    const {sourceKey,runIdentity,tuning,responseFingerprint,nominationResponseFingerprint,slots,auditBlocks,auditScope,maximumVideoRate}=binding
    for(const id of [runIdentity,responseFingerprint,auditScope])assertIdentity(id)
    if(nominationResponseFingerprint!==undefined&&!SHA256.test(nominationResponseFingerprint)||
      !auditPlan.independent||auditPlan.overlaps.length!==0||auditPlan.positions.length!==auditBlocks.length||
      !isDeepStrictEqual(auditPlan.windows,auditBlocks.map(({startSeconds,durationSeconds})=>({startSeconds,durationSeconds})))||
      !isFinitePositive(maximumVideoRate)||!auditBlocks.length||new Set(auditBlocks.map(b=>b.scope)).size!==auditBlocks.length||
      auditBlocks.some(b=>!SHA256.test(b.scope)||!isFiniteNonnegative(b.startSeconds)||!isFinitePositive(b.durationSeconds)||
        b.startSeconds+b.durationSeconds>tuning.sourceDurationSeconds||
        tuning.forecast.windows.some(w=>w.startSeconds<b.startSeconds+b.durationSeconds&&b.startSeconds<w.startSeconds+w.durationSeconds))||
      auditBlocks.some((b,i)=>auditBlocks.slice(0,i).some(w=>w.startSeconds<b.startSeconds+b.durationSeconds&&b.startSeconds<w.startSeconds+w.durationSeconds)))throw new Error('Invalid independent audit-target geometry')
    const identity=optimStreamMeasurementKey(['ordinary-audit-target-dispatch-v1',runIdentity,sourceKey,tuning.forecast.coordinate,responseFingerprint,auditScope])
    const row:AuditTargetDispatch={...binding,identity,kind:'audit-target-dispatch',preexistingBlocks:0,family:'',distribution:'unidentified'}
    const key=observationKey({candidate:tuning.forecast.coordinate,commandFingerprint:tuning.forecast.commandFingerprint,timingMode:tuning.forecast.timingMode})
    let disposition:'ready'|'prior-audit-exposure'|'unsupported-tuning-lineage'='unsupported-tuning-lineage'
    await recordTransitionReceipt(scope,row,undefined,(db,retained)=>{
      if(retained){disposition=!retained.baseline?'unsupported-tuning-lineage':retained.preexistingBlocks?'prior-audit-exposure':'ready'
        return {...row,preexistingBlocks:retained.preexistingBlocks,family:retained.family,baseline:retained.baseline,signed:retained.signed}}
      const lookup=db.prepare('SELECT 1 FROM observations WHERE identity=? AND candidate_key=?')
      const preexistingBlocks=auditBlocks.filter(b=>lookup.get(b.scope,key)).length
      const verified=verifyExactTuningPanel(db,sourceKey,tuning,responseFingerprint,slots,true)
      // A prior quality-only aggregate can be reused while a current-timing
      // panel parent remains absent after an interrupted run. Diagnostic
      // evidence is unavailable, not a reason to abort its ordinary audit.
      if(!verified){disposition='unsupported-tuning-lineage';return {...row,preexistingBlocks}}
      const {candidate,frozenPlan}=verified
      if(frozenPlan&&(!isDeepStrictEqual(frozenPlan.auditPlan.windows,auditPlan.windows)||!isDeepStrictEqual(frozenPlan.auditPlan.positions,auditPlan.positions)))
        throw new Error('Independent audit target differs from its frozen plan')
      const family=candidateFamilyKey(candidate),baseline=auditTargetVector(candidate,maximumVideoRate)
      // First complete prior within the same title, exact family and geometry.
      // No held-out-title transfer, fitting or variance is inferred here.
      let signed:AuditTargetDispatch['signed']
      if(baseline&&!preexistingBlocks)for(const {payload} of db.prepare<[string,string],{payload:string}>(
        "SELECT payload FROM fidelity_transition_receipts WHERE scope=? AND source_key=? AND json_extract(payload,'$.kind')='audit-target-settlement' ORDER BY rowid").iterate(scope,sourceKey)){
        const previous:AuditTargetSettlement=JSON.parse(payload)
        if(previous.status!=='paired-complete-audit'||!previous.residual)continue
        const before=db.prepare<[string,string],{payload:string}>('SELECT payload FROM fidelity_transition_receipts WHERE scope=? AND identity=?').get(scope,previous.dispatchIdentity)
        const prior:AuditTargetDispatch|undefined=before&&JSON.parse(before.payload)
        if(!prior||prior.family!==family||prior.tuning.forecast.coordinate===tuning.forecast.coordinate||
          prior.auditScope!==auditScope||!isDeepStrictEqual(prior.auditBlocks,auditBlocks)||!isDeepStrictEqual(prior.tuning.forecast.windows,tuning.forecast.windows)||
          prior.tuning.forecast.timingMode!==tuning.forecast.timingMode||!sameOptimizationMetricContract(prior.tuning.forecast.metricBasis,tuning.forecast.metricBasis))continue
        if(!['primaryMean','primaryP5','logRate','logEncodeEffort'].every(axis=>Number.isFinite(previous.residual![axis as keyof AuditTargetVector])))continue
        const forecast=Object.fromEntries(Object.entries(baseline).flatMap(([axis,v])=>Number.isFinite(previous.residual![axis as keyof AuditTargetVector])
          ?[[axis,v+previous.residual![axis as keyof AuditTargetVector]!]]:[])) as AuditTargetVector
        if(forecast.structuralMean===undefined||forecast.structuralP5===undefined){delete forecast.structuralMean;delete forecast.structuralP5}
        signed={priorIdentity:previous.identity,forecast,model:'same-title-first-pair'}
        break
      }
      disposition=preexistingBlocks?'prior-audit-exposure':baseline?'ready':'unsupported-tuning-lineage'
      return {...row,family,preexistingBlocks,baseline,...(signed?{signed}:{})}
    })
    return {identity,disposition}
  }
  const recordAuditTargetSettlement=async(scope:string,input:Omit<AuditTargetSettlement,'identity'|'kind'|'residual'>)=>{
    if(!isFinitePositive(input.elapsedMs)||!['paired-complete-audit','prior-audit-exposure','reused-block','unmeasured','interrupted-or-failed','unsupported-tuning-lineage'].includes(input.status)||
      (input.status==='paired-complete-audit'?!input.blocks?.length:input.blocks!==undefined))throw new Error('Invalid audit target settlement')
    assertIdentity(input.dispatchIdentity)
    const identity=optimStreamMeasurementKey(['ordinary-audit-target-settlement-v1',input.dispatchIdentity])
    const row:AuditTargetSettlement={...input,identity,kind:'audit-target-settlement'}
    await recordTransitionReceipt(scope,row,undefined,(db,retained)=>{
      if(retained)return {...row,residual:retained.residual}
      const stored=db.prepare<[string,string],{payload:string}>('SELECT payload FROM fidelity_transition_receipts WHERE scope=? AND identity=?').get(scope,input.dispatchIdentity)
      const dispatch:AuditTargetDispatch|undefined=stored&&JSON.parse(stored.payload)
      if(!dispatch||dispatch.kind!=='audit-target-dispatch'||dispatch.sourceKey!==input.sourceKey)throw new Error('Missing exact audit-target dispatch')
      if(input.status!=='paired-complete-audit')return row
      if(dispatch.preexistingBlocks||!dispatch.baseline||input.blocks!.length!==dispatch.auditBlocks.length)throw new Error('Audit panel was not prospectively fresh')
      const f=dispatch.tuning.forecast,key=observationKey({candidate:f.coordinate,commandFingerprint:f.commandFingerprint,timingMode:f.timingMode})
      const lookup=db.prepare<[string,string],{payload:string}>('SELECT payload FROM observations WHERE identity=? AND candidate_key=?')
      const blocks=input.blocks!.map((block,index)=>{
        const expected=dispatch.auditBlocks[index]
        if(block.scope!==expected.scope||!SHA256.test(block.responseFingerprint))throw new Error('Audit target block geometry changed')
        const stored=lookup.get(block.scope,key)
        const existing:unknown=stored&&JSON.parse(stored.payload)
        if(!validateObservation(existing)||existing.tuningWindow||!existing.auditSample||existing.candidate.sampleResponseFingerprint!==block.responseFingerprint||
          !sameOptimizationMetricContract(existing.candidate.metricBasis,f.metricBasis)||existing.candidate.qualityWindows?.length!==1||
          existing.candidate.qualityWindows[0].startSeconds!==expected.startSeconds||existing.candidate.qualityWindows[0].durationSeconds!==expected.durationSeconds)
          throw new Error('Missing exact independent audit-target block')
        return {candidate:existing.candidate,sample:{...existing.auditSample,samplePath:''}}
      })
      const pooled=poolProgressiveAuditCandidate(blocks)
      const actual=pooled&&auditTargetVector(pooled,dispatch.maximumVideoRate)
      if(!actual)throw new Error('Independent audit panel cannot be pooled')
      return {...row,residual:targetDelta(dispatch.baseline,actual)}
    })
  }
  const readAuditTargetReceipts=(scope:string,excludedSource:string)=>readTransitionReceipts<AuditTargetDispatch|AuditTargetSettlement>(scope,excludedSource)
  type FidelityTransitionReceipt = {
    identity:string; sourceKey:string; candidateKey:string; geometry:string; pairIdentity?:string;
    lineage?: { anchorScope:string; anchorResponseFingerprint:string; baselineResponseFingerprint:string; refinedResponseFingerprint:string; commandFingerprint:string };
    continuation?: {pairIdentity:string;runIdentity:string;lane:string;auditScope:string;geometry:string;before:AuditRevealPoint;after:AuditRevealPoint};
    pair:{key:string;baselineScope:string;refinedScope:string;qualityBasis:string;
      baselineSeconds:number;refinedSeconds:number;baselineWallMs?:number;refinedWallMs?:number;
      incrementalTiming?:{elapsedMs:number;windowCount:number;reusedSlots:number[]};
      deltaMean:number;deltaP5:number;primaryDeltaMean?:number;primaryDeltaP5?:number;logRateRatio:number;logEffortRatio?:number;evidence:string}
  }
  const recordFidelityTransition=async(scope:string,row:FidelityTransitionReceipt)=>{
    for(const key of [scope,row.identity,row.sourceKey,row.pair.baselineScope,row.pair.refinedScope])assertIdentity(key)
    if(row.pairIdentity!==undefined)assertIdentity(row.pairIdentity)
    if(row.lineage)for(const key of [row.lineage.anchorScope,row.lineage.anchorResponseFingerprint,row.lineage.baselineResponseFingerprint,row.lineage.refinedResponseFingerprint,row.lineage.commandFingerprint])assertIdentity(key)
    const p=row.pair, incremental=p.incrementalTiming
    if(incremental&&(!isFinitePositive(incremental.elapsedMs)||!Number.isSafeInteger(incremental.windowCount)||
      !Array.isArray(incremental.reusedSlots)||!incremental.reusedSlots.length||incremental.reusedSlots.length>=incremental.windowCount||
      incremental.reusedSlots.some((slot,index)=>!Number.isSafeInteger(slot)||slot<0||slot>=incremental.windowCount||index>0&&slot<=incremental.reusedSlots[index-1])||
      p.refinedWallMs!==undefined))throw new Error('Invalid incremental fidelity timing')
    if(!row.geometry||!row.candidateKey||p.key!==row.candidateKey||p.baselineScope===p.refinedScope||
      p.evidence!=='paired-panel-aggregate'||!['primary-reference','symmetric-filtered'].includes(p.qualityBasis)||
      ![p.baselineSeconds,p.refinedSeconds].every(isFinitePositive)||
      (p.baselineWallMs!==undefined&&!isFinitePositive(p.baselineWallMs))||
      (p.refinedWallMs!==undefined&&!isFinitePositive(p.refinedWallMs))||
      p.refinedSeconds<=p.baselineSeconds||![p.deltaMean,p.deltaP5,p.logRateRatio].every(Number.isFinite)||
      Math.abs(p.deltaMean)>100||Math.abs(p.deltaP5)>100||
      (p.primaryDeltaMean!==undefined&&(!Number.isFinite(p.primaryDeltaMean)||Math.abs(p.primaryDeltaMean)>100))||
      (p.primaryDeltaP5!==undefined&&(!Number.isFinite(p.primaryDeltaP5)||Math.abs(p.primaryDeltaP5)>100))||
      (p.primaryDeltaMean===undefined)!==(p.primaryDeltaP5===undefined)||
      (p.logEffortRatio!==undefined&&!Number.isFinite(p.logEffortRatio)))throw new Error('Invalid fidelity transition receipt')
    if(row.continuation){
      const c=row.continuation
      for(const key of [c.pairIdentity,c.runIdentity,c.auditScope])assertIdentity(key)
      if(!row.lineage||row.pairIdentity!==undefined&&row.pairIdentity!==c.pairIdentity||
        !c.lane||!c.geometry||!validAuditRevealPoint(c.before)||!validAuditRevealPoint(c.after)||
        c.before.responseFingerprint!==row.lineage.baselineResponseFingerprint||
        c.after.responseFingerprint!==row.lineage.refinedResponseFingerprint)
        throw new Error('Invalid fidelity continuation binding')
    }
    await recordTransitionReceipt(scope,row)
  }
  const readFidelityTransitions=(scope:string,sourceKey:string)=>
    readTransitionReceipts<FidelityTransitionReceipt>(scope,sourceKey)

  // Audit reveals are a separate geometry/scope of the existing
  // transition relation, not a second observation database.
  type AuditRevealPoint = { mean:number; p5:number; videoRate:number; responseFingerprint:string }
  type AuditRevealTransition = {
    identity:string; sourceKey:string; candidateKey:string; lane:string; geometry:string;
    auditScope:string; commandFingerprint:string; runIdentity?:string;
    anchorResponseFingerprint?:string; nominationResponseFingerprint?:string; nextGeometry?:string;
    before:AuditRevealPoint; after?:AuditRevealPoint;
    outcome:'completed'|'rejected'|'unresolved'; costSeconds:number;
    valuation?:{axes:string[];effortReference?:number;before:number;after:number}
  }
  const validAuditRevealPoint=(p:AuditRevealPoint|undefined):p is AuditRevealPoint=>Boolean(p&&
    SHA256.test(p.responseFingerprint)&&[p.mean,p.p5].every(v=>Number.isFinite(v)&&v>=0&&v<=100)&&isFinitePositive(p.videoRate))
  const validRevealValuation=(v:AuditRevealTransition['valuation'])=>!v||
    (['mean,p5,savings','mean,p5,savings,encode-effort'].includes(v.axes.join(','))&&
      (v.axes.length===3?v.effortReference===undefined:isFinitePositive(v.effortReference))&&
      [v.before,v.after].every(n=>Number.isFinite(n)&&n>=0&&n<=1))
  const validRevealOutcome=(r:{before:AuditRevealPoint;after?:AuditRevealPoint;outcome:string})=>
    validAuditRevealPoint(r.before)&&(r.outcome==='completed'?validAuditRevealPoint(r.after):
      ['rejected','unresolved'].includes(r.outcome)&&r.after===undefined)
  const validAuditRevealTransition=(r:AuditRevealTransition)=>Boolean(r&&
    [r.identity,r.sourceKey,r.auditScope,r.commandFingerprint].every(v=>SHA256.test(v))&&
    r.candidateKey&&r.lane&&r.geometry&&[r.runIdentity,r.anchorResponseFingerprint,r.nominationResponseFingerprint]
      .every(v=>v===undefined||SHA256.test(v))&&isFinitePositive(r.costSeconds)&&
    (r.nextGeometry===undefined||typeof r.nextGeometry==='string'&&r.nextGeometry.length>0)&&
    validRevealOutcome(r)&&validRevealValuation(r.valuation))
  const recordAuditRevealTransition=async(scope:string,row:AuditRevealTransition)=>{
    if(!validAuditRevealTransition(row))throw new Error('Invalid audit transition')
    await recordTransitionReceipt(scope,row)
  }
  const readAuditRevealTransitions=(scope:string,sourceKey:string)=>
    readTransitionReceipts<AuditRevealTransition>(scope,sourceKey,validAuditRevealTransition)

  // A compact receipt references an already persisted exact tuning
  // observation. Unresolved attempts are retained, never imputed.
  type TuningProbeReveal = {
    identity:string; sourceKey:string; runIdentity:string; candidateKey:string; lane:string; geometry:string;
    auditScope:string; commandFingerprint:string; responseFingerprint?:string;
    costSeconds:number; maximumVideoRate:number
  }
  const validTuningProbeReveal=(r:TuningProbeReveal)=>Boolean(r&&
    [r.identity,r.sourceKey,r.runIdentity,r.auditScope,r.commandFingerprint].every(v=>SHA256.test(v))&&
    r.candidateKey&&r.lane&&r.geometry&&(r.responseFingerprint===undefined||SHA256.test(r.responseFingerprint))&&
    isFinitePositive(r.costSeconds)&&isFinitePositive(r.maximumVideoRate))
  const recordTuningProbeReveal=async(scope:string,row:TuningProbeReveal)=>{
    if(!validTuningProbeReveal(row))throw new Error('Invalid tuning probe reveal')
    await recordTransitionReceipt(scope,row)
  }
  const readTuningProbeReveals=(scope:string,sourceKey:string)=>
    readTransitionReceipts<TuningProbeReveal>(scope,sourceKey,validTuningProbeReveal)

  type JointAuditReveal = {
    identity:string;sourceKey:string;geometry:string;costSeconds:number;runIdentity?:string;auditScope?:string;
    acquisition?:true;maximumVideoRate?:number;nextGeometry?:string;
    members:{key:string;lane:string;commandFingerprint?:string;before?:AuditRevealPoint;after?:AuditRevealPoint;
      kind?:'probe'|'refine'|'qualify';block?:number;anchorResponseFingerprint?:string;
      nominationResponseFingerprint?:string;outcome:'completed'|'rejected'|'unresolved'}[];
    valuation?:AuditRevealTransition['valuation']
  }
  const validJointAuditReveal=(r:JointAuditReveal)=>Boolean(r&&[r.identity,r.sourceKey].every(v=>SHA256.test(v))&&
    r.geometry&&isFinitePositive(r.costSeconds)&&[r.runIdentity,r.auditScope].every(v=>v===undefined||SHA256.test(v))&&
    Array.isArray(r.members)&&r.members.length>=1&&
    new Set(r.members.map(m=>m.key)).size===r.members.length&&r.members.every(m=>m.key&&m.lane&&
      (m.commandFingerprint===undefined||SHA256.test(m.commandFingerprint))&&
      [m.anchorResponseFingerprint,m.nominationResponseFingerprint].every(v=>v===undefined||SHA256.test(v))&&
      (r.acquisition?Boolean(m.commandFingerprint&&['probe','refine','qualify'].includes(m.kind??'')&&
        (m.kind==='qualify'?Number.isSafeInteger(m.block)&&m.block!>=0:m.block===undefined)&&
        (m.kind==='probe'?m.before===undefined&&(m.outcome==='completed'?validAuditRevealPoint(m.after):
          m.outcome==='unresolved'&&m.after===undefined):validRevealOutcome({before:m.before!,after:m.after,outcome:m.outcome}))):
        m.kind===undefined&&validRevealOutcome({before:m.before!,after:m.after,outcome:m.outcome})))&&
    (!r.acquisition||Boolean(r.runIdentity&&r.auditScope&&isFinitePositive(r.maximumVideoRate)))&&
    (r.nextGeometry===undefined||typeof r.nextGeometry==='string'&&r.nextGeometry.length>0)&&validRevealValuation(r.valuation))
  const recordJointAuditReveal=async(scope:string,row:JointAuditReveal)=>{
    if(!validJointAuditReveal(row))throw new Error('Invalid joint audit reveal')
    await recordTransitionReceipt(scope,row)
  }
  const readJointAuditReveals=(scope:string,sourceKey:string)=>
    readTransitionReceipts<JointAuditReveal>(scope,sourceKey,validJointAuditReveal)

  type OutputTuningAnchor = { scope:string; responseFingerprint:string; selectionApprovalIdentity:string;
    pinned?:{tuningScope:string;auditScope:string;auditBaseScope:string;
      tuningTimingMode:NonNullable<OptimStreamObservation['timingMode']>;auditTimingMode:NonNullable<OptimStreamObservation['timingMode']>} }
  type OutputFeedbackAnchor={sourceKey:string;candidateKey:string;commandFingerprint:string;auditResponseFingerprint:string;
    tuningAnchor?:OutputTuningAnchor;recommendationTier?:'space-saver';minimumSavingsFraction?:number;
    auditScope?:string;matchedAudit?:{scope:string}}
  const validateOutputTuningAnchor = (anchor:OutputTuningAnchor|undefined) => {
    if(anchor)for(const key of [anchor.scope,anchor.responseFingerprint,anchor.selectionApprovalIdentity])assertIdentity(key)
    if(anchor?.pinned)for(const key of [anchor.pinned.tuningScope,anchor.pinned.auditScope,anchor.pinned.auditBaseScope])assertIdentity(key)
  }
  /** Exact immutable approved observation join. Historical common anchors are deliberately not treated as pins. */
  const linkedOutputObservations=(db:Database.Database,feedback:OutputFeedbackAnchor)=>{
    const anchor=feedback.tuningAnchor,pinned=anchor?.pinned
    if(!anchor||!pinned)return undefined
    const receipt=selectApproval(db,anchor.selectionApprovalIdentity)
    if(!receipt||receipt.qualification==='independently-measured-relative-recommendation'||
      receipt.sourceKey!==feedback.sourceKey||receipt.candidateKey!==feedback.candidateKey||receipt.commandFingerprint!==feedback.commandFingerprint||
      receipt.tuningResponseFingerprint!==anchor.responseFingerprint||receipt.auditResponseFingerprint!==feedback.auditResponseFingerprint||
      receipt.measurementScope!==anchor.scope||receipt.auditScope!==pinned.auditScope||
      receipt.recommendationTier!==feedback.recommendationTier||receipt.minimumSavingsFraction!==feedback.minimumSavingsFraction||
      approvedAuditScope(pinned.auditBaseScope,receipt.qualificationObservationFingerprint,true)!==receipt.auditScope||
      approvedTuningScope(receipt.measurementScope,receipt.auditScope)!==pinned.tuningScope||
      feedback.auditScope!==undefined&&feedback.auditScope!==pinned.auditBaseScope||
      feedback.matchedAudit&&feedback.matchedAudit.scope!==pinned.auditBaseScope)
      throw new Error('Output feedback does not bind an exact selected approval')
    const lookup=(scope:string,timingMode:NonNullable<OptimStreamObservation['timingMode']>,response:string)=>{
      const key=observationKey({candidate:receipt.candidateKey,commandFingerprint:receipt.commandFingerprint,timingMode})
      const stored=db.prepare<[string,string],{payload:string}>('SELECT payload FROM observations WHERE identity=? AND candidate_key=?').get(scope,key)
      const row:unknown=stored&&JSON.parse(stored.payload)
      if(!validateObservation(row)||row.tuningWindow||candidateEncodingKey(row.candidate)!==receipt.candidateKey||
        row.commandFingerprint!==receipt.commandFingerprint||(row.timingMode??'isolated')!==timingMode||row.candidate.sampleResponseFingerprint!==response)
        throw new Error('Missing or changed immutable selected output observation')
      return row
    }
    const tuning=lookup(pinned.tuningScope,pinned.tuningTimingMode,receipt.tuningResponseFingerprint)
    const audit=lookup(pinned.auditScope,pinned.auditTimingMode,receipt.auditResponseFingerprint)
    const timing=receipt.qualificationTimingMode??'isolated'
    const projection=(row:OptimStreamObservation)=>({...row.candidate,...((row.timingMode??'isolated')!==timing?{encodingDurationMs:undefined}:{})})
    if(!sameOptimizationMetricContract(tuning.candidate.metricBasis,audit.candidate.metricBasis)||
      qualifiedObservationFingerprint(projection(audit),projection(tuning))!==receipt.qualificationObservationFingerprint)
      throw new Error('Selected output observation binding differs from approved pair')
    return {receipt,tuning,audit}
  }
  const readLinkedOutputObservations=async(feedback:OutputFeedbackAnchor)=>{
    validateOutputTuningAnchor(feedback.tuningAnchor)
    return withDatabase(db=>linkedOutputObservations(db,feedback))
  }
  type MatchedOutputAuditEvidence = import('../MeasuredOptimizationService').MatchedOutputAuditEvidence
  const validMatchedOutputAudit = (quality: MatchedOutputAuditEvidence) => {
    const scoreValid = (score: MatchedOutputAuditEvidence['primary']) => Number.isSafeInteger(score.frames) && score.frames > 0 &&
      [score.approvedMean, score.approvedP5, score.outputMean, score.outputP5].every(v => isFiniteNonnegative(v) && v <= VMAF_SCORE_MAXIMUM)
    return isOptimizationMetricBasis(quality.metricBasis) && scoreValid(quality.primary) &&
      (quality.pooledDenoised === undefined || scoreValid(quality.pooledDenoised) && quality.pooledDenoised.frames === quality.primary.frames) &&
      quality.windows.length > 0 && quality.windows.every(w => isFiniteNonnegative(w.startSeconds) &&
        isFinitePositive(w.durationSeconds) && Number.isSafeInteger(w.frames) && w.frames > 0) &&
      quality.windows.reduce((sum,w)=>sum+w.frames,0) === quality.primary.frames
  }
  type FullFileQuality = { fingerprint: string; frames: number; lowerBounds: readonly number[]; observed: readonly number[] }
  type CompletedOutputQualityObservation=import('../MeasuredOptimizationService').CompletedOutputQualityObservation
  const validOutputObservation=(row:CompletedOutputQualityObservation,durationSeconds:number|undefined,full?:FullFileQuality)=>{
    if(!row||!isOptimizationMetricBasis(row.metricBasis)||!Number.isSafeInteger(row.frameCount)||row.frameCount<=0||
      ![row.vmafMean,row.vmafP5].every(v=>isFiniteNonnegative(v)&&v<=VMAF_SCORE_MAXIMUM)||!isFiniteNonnegative(row.cambiMean)||
      !isFinitePositive(durationSeconds)||!Array.isArray(row.windows)||!row.windows.length||
      !row.windows.every(w=>isFiniteNonnegative(w.startSeconds)&&isFinitePositive(w.durationSeconds)&&
        w.startSeconds+w.durationSeconds<=durationSeconds!&&Number.isSafeInteger(w.frames)&&w.frames>0)||
      row.windows.reduce((sum,w)=>sum+w.frames,0)!==row.frameCount||row.windows.some((w,i)=>row.windows.slice(0,i).some(p=>
        w.startSeconds<p.startSeconds+p.durationSeconds&&p.startSeconds<w.startSeconds+w.durationSeconds)))return false
    const structural=row.pooledStructuralVmaf
    if(structural&&(structural.frames!==row.frameCount||![structural.vmafMean,structural.vmafP5].every(v=>isFiniteNonnegative(v)&&v<=VMAF_SCORE_MAXIMUM)))return false
    if(row.coverage==='held-out-windows')return full===undefined
    return row.coverage==='all-aligned-frames'&&!!full&&full.frames===row.frameCount&&row.windows.length===1&&
      row.windows[0].startSeconds===0&&row.windows[0].durationSeconds===durationSeconds&&!!structural&&
      isDeepStrictEqual(full.observed,[row.vmafMean,row.vmafP5,structural.vmafMean,structural.vmafP5])
  }
  const verifyLinkedOutputCoverage=(db:Database.Database,observation:CompletedOutputQualityObservation|undefined,link:ReturnType<typeof linkedOutputObservations>,durationSeconds:number|undefined)=>{
    if(!observation||!link)return
    const {receipt,tuning,audit}=link
    if(!sameOptimizationMetricContract(observation.metricBasis,audit.candidate.metricBasis))throw new Error('Completed output metric differs from approval')
    if(observation.coverage!=='held-out-windows')return
    if(!isFinitePositive(durationSeconds))throw new Error('Missing approved source duration')
    const count=receipt.samplePositions.length
    const plan=receipt.samplingPlanKey?db.prepare<[string],{payload:string}>('SELECT payload FROM sampling_plans WHERE identity=?').get(receipt.samplingPlanKey):undefined
    if(receipt.samplingPlanKey&&!plan)throw new Error('Missing approved frozen tuning geometry')
    const frozen=plan&&JSON.parse(plan.payload)
    const tuningWindows=frozen?validateFrozenSamplingPlan(frozen,{version:frozen.version,durationSeconds,count,poolCount:3*count,
      auditCount:receipt.auditPlan.windows.length,reservedOutputWindows:observation.windows}).windows:
      planMeasuredSampleWindows(durationSeconds!*1000,receipt.samplePositions,receipt.sampleDurationSeconds)
    const excluded=[...tuningWindows,...(tuning.candidate.qualityWindows??[]),...receipt.auditPlan.windows]
    if(observation.windows.some(w=>excluded.some(p=>w.startSeconds<p.startSeconds+p.durationSeconds&&p.startSeconds<w.startSeconds+w.durationSeconds)))
      throw new Error('Completed held-out output overlaps the approved tuning or audit geometry')
  }
  const verifyLinkedMatchedAudit=(quality:Omit<MatchedOutputAuditEvidence,'windows'>&Partial<Pick<MatchedOutputAuditEvidence,'windows'>>|undefined,link:ReturnType<typeof linkedOutputObservations>)=>{
    if(!quality||!link)return
    const audit=link.audit.candidate
    const windows=audit.qualityWindows?.map(({startSeconds,durationSeconds,frames})=>({startSeconds,durationSeconds,frames}))
    const structural=audit.pooledStructuralVmaf
    if(!windows||!quality.windows||!isDeepStrictEqual(windows,quality.windows)||
      !sameOptimizationMetricContract(audit.metricBasis,quality.metricBasis)||
      quality.primary.approvedMean!==audit.vmafMean||quality.primary.approvedP5!==audit.vmafP5||
      quality.primary.frames!==windows.reduce((n,w)=>n+w.frames,0)||
      quality.pooledDenoised!==undefined&&(!structural||quality.pooledDenoised.frames!==structural.frames||
        quality.pooledDenoised.approvedMean!==structural.vmafMean||quality.pooledDenoised.approvedP5!==structural.vmafP5))
      throw new Error('Matched output audit does not bind the approved score and geometry')
  }
  const scopedOutputFeedback = (scope: string, fingerprint?: string) => {
    assertIdentity(scope)
    if (fingerprint === undefined) return scope
    assertIdentity(fingerprint)
    return optimStreamMeasurementKey(['calibrated-output-feedback-v1',scope,fingerprint])
  }
  const validateFullFileQuality = (quality: FullFileQuality, rejected: boolean) => {
    if (!Number.isSafeInteger(quality.frames) || quality.frames < 1 ||
        ![quality.lowerBounds,quality.observed].every(row=>Array.isArray(row)&&row.length===4&&
          row.every(v=>isFiniteNonnegative(v)&&v<=VMAF_SCORE_MAXIMUM)) ||
        quality.observed.some((v,i)=>v<quality.lowerBounds[i]) !== rejected)
      throw new Error('Invalid calibrated whole-file outcome evidence')
  }
  const readRejectedOutputFeedback=async(scope:string,fingerprint?:string):Promise<unknown[]>=>{
    scope=scopedOutputFeedback(scope,fingerprint)
    return withDatabase(db=>db.prepare<[string],{payload:string}>('SELECT payload FROM rejected_output_feedback WHERE scope=? ORDER BY identity').all(scope).map(row=>JSON.parse(row.payload)))
  }

  // Ordinary verified outputs are empirical feedback, never hidden
  // catalogue truth or additional exact sample observations.
  const readVerifiedOutputFeedback=async(scope:string,fingerprint?:string):Promise<unknown[]>=>{
    scope=scopedOutputFeedback(scope,fingerprint)
    return withDatabase(db=>db.prepare<[string],{payload:string}>('SELECT payload FROM verified_output_feedback WHERE scope=? ORDER BY identity').all(scope).map(row=>JSON.parse(row.payload)))
  }
  const recordVerifiedOutputFeedback=async(scope:string,receipt:{
    identity:string;sourceKey:string;candidateKey:string;lane:string;auditResponseFingerprint:string;commandFingerprint:string;
    sourceBytes:number;actualOutputBytes:number;durationSeconds:number;retainedRate:number;auditVideoRate:number;
    auditMean:number;auditP5:number;outputMean:number;outputP5:number;auditEffort?:number;actualEncodeWallMs:number
    tuningAnchor?: OutputTuningAnchor; recommendationTier?: 'space-saver'; minimumSavingsFraction?: number;
    stageTimesMs?:Record<string,number>;outputObservation?:CompletedOutputQualityObservation;
    matchedAudit?: { scope: string; quality: MatchedOutputAuditEvidence; stageTimesMs: Record<string,number> }
    fullFileQuality?: FullFileQuality
  })=>{
    scope=scopedOutputFeedback(scope,receipt.fullFileQuality?.fingerprint)
    if(receipt.fullFileQuality) validateFullFileQuality(receipt.fullFileQuality,false)
    for(const key of [receipt.identity,receipt.sourceKey,receipt.auditResponseFingerprint,receipt.commandFingerprint])assertIdentity(key)
    validateOutputTuningAnchor(receipt.tuningAnchor)
    if(receipt.matchedAudit){
      assertIdentity(receipt.matchedAudit.scope)
      if(!validMatchedOutputAudit(receipt.matchedAudit.quality)||
          !Object.values(receipt.matchedAudit.stageTimesMs).every(isFiniteNonnegative))
        throw new Error('Invalid verified matched audit feedback')
    }
    if(Boolean(receipt.recommendationTier)!==Boolean(receipt.minimumSavingsFraction)||receipt.recommendationTier==='space-saver'&&
      (!receipt.tuningAnchor||receipt.minimumSavingsFraction!==SPACE_SAVER_MINIMUM_SAVINGS_FRACTION||receipt.actualOutputBytes>(spaceSaverOutputLimit(receipt.sourceBytes)??-1)))
      throw new Error('Invalid verified space-saver output feedback')
    if(receipt.stageTimesMs&&(!Object.values(receipt.stageTimesMs).every(isFiniteNonnegative)||receipt.stageTimesMs.encoding!==receipt.actualEncodeWallMs)||
      receipt.outputObservation&&!validOutputObservation(receipt.outputObservation,receipt.durationSeconds,receipt.fullFileQuality)||
      receipt.tuningAnchor?.pinned&&(!receipt.outputObservation||!receipt.stageTimesMs))throw new Error('Invalid verified output assessment or timing evidence')
    if(!receipt.candidateKey||!receipt.lane||
      ![receipt.sourceBytes,receipt.actualOutputBytes,receipt.durationSeconds,receipt.auditVideoRate,receipt.actualEncodeWallMs].every(isFinitePositive)||
      receipt.actualOutputBytes>=receipt.sourceBytes||!isFiniteNonnegative(receipt.retainedRate)||
      ![receipt.auditMean,receipt.auditP5,receipt.outputMean,receipt.outputP5].every(v=>isFiniteNonnegative(v)&&v<=VMAF_SCORE_MAXIMUM)||
      (receipt.auditEffort!==undefined&&!isFinitePositive(receipt.auditEffort)))throw new Error('Invalid verified output feedback')
    return withDatabase(db=>db.transaction(()=>{
      const link=linkedOutputObservations(db,receipt)
      verifyLinkedOutputCoverage(db,receipt.outputObservation,link,receipt.durationSeconds)
      verifyLinkedMatchedAudit(receipt.matchedAudit?.quality,link)
      if(link&&receipt.outputObservation){
        const basis=link.receipt.grainPolicy==='remove'?'primary-reference':'symmetric-filtered'
        const q=recommendationQuality(receipt.outputObservation,basis),audit=recommendationQuality(link.audit.candidate,basis)
        if(!q||!audit||q.mean!==receipt.outputMean||q.p5!==receipt.outputP5||audit.mean!==receipt.auditMean||audit.p5!==receipt.auditP5||
          recommendationVideoRate(link.audit.candidate)!==receipt.auditVideoRate)throw new Error('Verified feedback ranking projection differs from exact observed quality')
      }
      // Preserve first verified outcome for the exact audit/command identity.
      const inserted=db.prepare('INSERT OR IGNORE INTO verified_output_feedback VALUES (?,?,?)').run(scope,receipt.identity,JSON.stringify(receipt)).changes===1
      const stored=db.prepare<[string,string],{payload:string}>('SELECT payload FROM verified_output_feedback WHERE scope=? AND identity=?').get(scope,receipt.identity)
      if(!stored)throw new Error('Verified output feedback was not retained')
      const retained=JSON.parse(stored.payload)
      return {status:inserted?'stored':'retained-existing',canonicalLink:!!linkedOutputObservations(db,retained)}
    }).immediate())
  }

  // A rejection is diagnostic evidence, never sample reuse or positive feedback.
  const recordRejectedOutputFeedback = async (scope: string, receipt: {
    identity: string; sourceKey: string; candidateKey: string; commandFingerprint: string; auditResponseFingerprint: string;
    method: 'selected-output-v1'; sourceBytes: number; stageTimesMs: Record<string, number>;
    outcome: 'rejected'; reason: string; lane?: string; auditScope?: string; durationSeconds?: number; tuningAnchor?: OutputTuningAnchor; recommendationTier?: 'space-saver'; minimumSavingsFraction?: number;
    outputObservation?:CompletedOutputQualityObservation;fullFileQuality?:FullFileQuality
  } & ({ stage: 'size'; completeness: 'completed-container-bytes'; actualOutputBytes: number } |
    { stage: 'size'; completeness: 'censored-container-bytes'; lowerBoundBytes: number } |
    { stage: 'primary' | 'structural' | 'pooled'; completeness: 'matched-quality-only'; actualOutputBytes: number;
      quality: Omit<MatchedOutputAuditEvidence, 'windows'> & Partial<Pick<MatchedOutputAuditEvidence, 'windows'>> } |
    { stage:'primary'|'structural'|'pooled';completeness:'independent-quality-only';actualOutputBytes:number;outputObservation:CompletedOutputQualityObservation } |
    { stage:'retained-stream';completeness:'completed-container-and-quality';actualOutputBytes:number;outputObservation:CompletedOutputQualityObservation;
      rejectedStage:string;quality?:MatchedOutputAuditEvidence;retainedStreamMismatch?:unknown })) => {
    const full=receipt.fullFileQuality
    scope=scopedOutputFeedback(scope,full?.fingerprint)
    if(full) validateFullFileQuality(full,receipt.stage!=='retained-stream')
    if(receipt.outputObservation&&!validOutputObservation(receipt.outputObservation,receipt.durationSeconds,full))throw new Error('Invalid rejected output assessment')
    if(receipt.completeness==='completed-container-and-quality'&&(!receipt.outputObservation||!receipt.rejectedStage)||
      receipt.completeness==='independent-quality-only'&&!receipt.outputObservation)throw new Error('Missing completed rejected output assessment')
    for (const key of [receipt.identity, receipt.sourceKey, receipt.commandFingerprint, receipt.auditResponseFingerprint]) assertIdentity(key)
    validateOutputTuningAnchor(receipt.tuningAnchor)
    const bytes = 'lowerBoundBytes' in receipt ? receipt.lowerBoundBytes : receipt.actualOutputBytes
    const saverLimit=receipt.recommendationTier==='space-saver'?spaceSaverOutputLimit(receipt.sourceBytes):undefined
    if(Boolean(receipt.recommendationTier)!==Boolean(receipt.minimumSavingsFraction)||receipt.recommendationTier==='space-saver'&&
      (!receipt.tuningAnchor||receipt.minimumSavingsFraction!==SPACE_SAVER_MINIMUM_SAVINGS_FRACTION||saverLimit===undefined))
      throw new Error('Invalid rejected space-saver output feedback')
    if (!receipt.candidateKey || !receipt.reason || receipt.method !== 'selected-output-v1' || receipt.outcome !== 'rejected' ||
        ![receipt.sourceBytes, bytes].every(isFinitePositive) ||
        !isFiniteNonnegative(receipt.stageTimesMs.encoding) || !Object.values(receipt.stageTimesMs).every(isFiniteNonnegative) ||
        (receipt.durationSeconds !== undefined && !isFinitePositive(receipt.durationSeconds)) ||
        (receipt.stage === 'size' ? saverLimit===undefined?bytes < receipt.sourceBytes:bytes <= saverLimit : bytes >= receipt.sourceBytes))
      throw new Error('Invalid rejected output feedback')
    if (receipt.stage !== 'size' && 'quality' in receipt&&receipt.quality) {
      if(receipt.auditScope!==undefined)assertIdentity(receipt.auditScope)
      if(receipt.quality.windows && !validMatchedOutputAudit({...receipt.quality,windows:receipt.quality.windows}))
        throw new Error('Invalid matched audit geometry')
      for (const score of [receipt.quality.primary, receipt.quality.pooledDenoised].filter(x => x !== undefined)) {
        if (!Number.isSafeInteger(score.frames) || score.frames <= 0 ||
            ![score.approvedMean, score.approvedP5, score.outputMean, score.outputP5].every(v => isFiniteNonnegative(v) && v <= VMAF_SCORE_MAXIMUM))
          throw new Error('Invalid matched quality evidence')
      }
    }
    const payload = JSON.stringify(receipt)
    await withDatabase(db=>db.transaction(()=>{
      const link=linkedOutputObservations(db,receipt)
      verifyLinkedOutputCoverage(db,receipt.outputObservation,link,receipt.durationSeconds)
      verifyLinkedMatchedAudit('quality' in receipt?receipt.quality:undefined,link)
      db.prepare('INSERT OR IGNORE INTO rejected_output_feedback VALUES (?,?,?)').run(scope, receipt.identity, payload)
      if (db.prepare<[string, string], { payload: string }>(
        'SELECT payload FROM rejected_output_feedback WHERE scope=? AND identity=?').get(scope, receipt.identity)?.payload !== payload)
        throw new Error('Conflicting rejected output feedback for the same attempt')
    }).immediate())
  }

  // Hidden whole-file truth never enters sample exact-cache or transfer.
  const readFullFileReferenceCoordinate = async (identity: string): Promise<unknown | undefined> => {
    assertIdentity(identity)
    return withDatabase(db=>{
      const row=db.prepare<[string],{payload:string}>('SELECT payload FROM full_file_reference_coordinates WHERE identity=?').get(identity)
      return row?JSON.parse(row.payload):undefined
    })
  }
  // Recover exact research pairs written before audit geometry was canonicalized.
  // Refuse ambiguity; the caller independently checks command, geometry and metric.
  const readContextPairByNomination = async (nomination: string, source: string): Promise<unknown | undefined> => {
    assertIdentity(nomination)
    assertIdentity(source)
    return withDatabase(db=>{
      const rows=db.prepare<[string,string],{payload:string}>(
        "SELECT payload FROM full_file_reference_coordinates WHERE json_extract(payload,'$.evidenceKind')='matched-context-sample-pair-v1' "+
        "AND json_extract(payload,'$.nominationFingerprint')=? AND json_extract(payload,'$.contentSha256')=? LIMIT 2"
      ).all(nomination,source)
      return rows.length===1?JSON.parse(rows[0].payload):undefined
    })
  }
  // Read a complete compatible corpus for shadow diagnostics only. Never
  // estimate a corpus from a silently truncated, order-selected subset.
  const readMatchedContextShadowCorpus = async (metric: string, scorer: string): Promise<unknown[] | undefined> => {
    assertIdentity(metric)
    assertIdentity(scorer)
    return withDatabase(db=>{
      const rows=db.prepare<[string,string],{payload:string}>(
        "SELECT payload FROM full_file_reference_coordinates "+
        "WHERE json_extract(payload,'$.evidenceKind')='matched-context-transition-v1' "+
        "AND json_extract(payload,'$.metricFingerprint')=? AND json_extract(payload,'$.scorerContextFingerprint')=? "+
        "AND COALESCE(json_extract(payload,'$.trialRole'),'')!='research-smoke' "+
        "AND json_extract(payload,'$.timingMode')='isolated' LIMIT 257"
      ).all(metric,scorer)
      return rows.length>256?undefined:rows.map(row=>JSON.parse(row.payload))
    })
  }
  const recordFullFileReferenceCoordinate = async (identity: string, coordinate: unknown): Promise<unknown> => {
    assertIdentity(identity)
    if(!coordinate||typeof coordinate!=='object'||Array.isArray(coordinate))throw new Error('Missing full-file reference coordinate')
    const payload=JSON.stringify(coordinate)
    return withDatabase(db=>db.transaction(()=>{
      db.prepare('INSERT OR IGNORE INTO full_file_reference_coordinates VALUES (?,?)').run(identity,payload)
      return JSON.parse(db.prepare<[string],{payload:string}>('SELECT payload FROM full_file_reference_coordinates WHERE identity=?').get(identity)!.payload)
    }).immediate())
  }

  // Retain immutable calibration versions, with one explicit active
  // version for each source-independent policy. No best-of-holdout search.
  const readActiveFullFileCalibration = async (policyScope: string): Promise<unknown | undefined> => {
    assertIdentity(policyScope)
    return withDatabase(db=>{
      const row=db.prepare<[string],{payload:string}>('SELECT payload FROM full_file_calibrations WHERE policy_scope=? AND active=1').get(policyScope)
      return row?JSON.parse(row.payload):undefined
    })
  }
  const readActiveFullFileCalibrationByFingerprint = async (fingerprint: string): Promise<unknown | undefined> => {
    assertIdentity(fingerprint)
    return withDatabase(db=>{
      const rows=db.prepare<[string],{payload:string}>(
        'SELECT payload FROM full_file_calibrations WHERE fingerprint=? AND active=1 LIMIT 2').all(fingerprint)
      if(rows.length>1)throw new Error('Ambiguous active full-file calibration fingerprint')
      return rows.length?JSON.parse(rows[0].payload):undefined
    })
  }
  const readActiveOutputQualityCalibration = async (binding:string): Promise<unknown | undefined> => {
    assertIdentity(binding)
    return withDatabase(db=>{
      const rows=db.prepare<[string],{payload:string}>(`
        SELECT payload FROM full_file_calibrations WHERE active=1
          AND json_extract(payload,'$.outputQualityPolicy.binding')=? LIMIT 2`).all(binding)
      if(rows.length>1)throw new Error('Ambiguous active calibrated output quality policy')
      return rows.length?JSON.parse(rows[0].payload):undefined
    })
  }
  const activateFullFileCalibration = async (policyScope: string, fingerprint: string, receipt: unknown, expectedActiveFingerprint?: string | null, planId?: number): Promise<void> => {
    assertIdentity(policyScope)
    assertIdentity(fingerprint)
    if(!receipt||typeof receipt!=='object'||Array.isArray(receipt))throw new Error('Missing full-file calibration receipt')
    const outputBinding=(receipt as {outputQualityPolicy?:{binding?:string}}).outputQualityPolicy?.binding
    if(outputBinding!==undefined)assertIdentity(outputBinding)
    const payload=JSON.stringify(receipt)
    await withDatabase(db=>db.transaction(()=>{
      if(outputBinding!==undefined&&db.prepare<[string,string],{fingerprint:string}>(`
        SELECT fingerprint FROM full_file_calibrations WHERE active=1 AND policy_scope<>?
          AND json_extract(payload,'$.outputQualityPolicy.binding')=? LIMIT 1`).get(policyScope,outputBinding))
        throw new Error('Another calibration already owns this output-quality policy')
      if(planId!==undefined){
        const latest=latestCalibrationPlan(db,policyScope)
        if(latest?.plan_id!==planId||latest.state==='rejected'||latest.expected_active!==expectedActiveFingerprint)
          throw new Error('Stale or rejected full-file calibration plan')
        const count=db.prepare<[number],{count:number}>('SELECT count(*) AS count FROM full_file_calibration_trajectories WHERE plan_id=?').get(planId)!.count
        if(count!==planTitleKeys(JSON.parse(latest.payload)).length)throw new Error('Incomplete full-file calibration cohort')
      }
      if(expectedActiveFingerprint!==undefined){
        const active=db.prepare<[string],{fingerprint:string}>('SELECT fingerprint FROM full_file_calibrations WHERE policy_scope=? AND active=1').get(policyScope)?.fingerprint??null
        if(active!==expectedActiveFingerprint&&active!==fingerprint)throw new Error('Active full-file calibration changed since plan registration')
      }
      db.prepare('INSERT OR IGNORE INTO full_file_calibrations(policy_scope,fingerprint,payload,active) VALUES (?,?,?,0)').run(policyScope,fingerprint,payload)
      const existing=db.prepare<[string,string],{payload:string}>('SELECT payload FROM full_file_calibrations WHERE policy_scope=? AND fingerprint=?').get(policyScope,fingerprint)
      if(existing?.payload!==payload)throw new Error('Conflicting full-file calibration version')
      db.prepare('UPDATE full_file_calibrations SET active=0 WHERE policy_scope=? AND active=1').run(policyScope)
      db.prepare('UPDATE full_file_calibrations SET active=1 WHERE policy_scope=? AND fingerprint=?').run(policyScope,fingerprint)
      if(planId!==undefined)db.prepare("UPDATE full_file_calibration_plans SET state='installed' WHERE plan_id=?").run(planId)
    }).immediate())
  }

  type FrozenCalibrationPlan = {training:string[];calibration:string[];validation:string[]}
  type PlanRow = {plan_id:number;payload:string;expected_active:string|null;state:'collecting'|'installed'|'rejected'}
  const planTitleKeys=(plan:FrozenCalibrationPlan)=>[...plan.training,...plan.calibration,...plan.validation]
  const latestCalibrationPlan=(db:Database.Database,policyScope:string)=>db.prepare<[string],PlanRow>(
    'SELECT plan_id,payload,expected_active,state FROM full_file_calibration_plans WHERE policy_scope=? ORDER BY plan_id DESC LIMIT 1').get(policyScope)
  // A new cohort is explicitly registered only after the preceding cohort
  // reaches a terminal outcome. Never replace the previous holdout results.
  const registerFullFileCalibrationPlan=async(policyScope:string,plan:FrozenCalibrationPlan)=>{
    assertIdentity(policyScope)
    const payload=JSON.stringify(plan),keys=planTitleKeys(plan)
    keys.forEach(assertIdentity)
    if(new Set(keys).size!==keys.length)throw new Error('Duplicate calibration title assignment')
    return withDatabase(db=>db.transaction(()=>{
      const latest=latestCalibrationPlan(db,policyScope)
      if(latest?.payload===payload)return latest.plan_id
      if(latest?.state==='collecting')throw new Error('Previous full-file calibration plan is still collecting')
      const previous=db.prepare<[string],{payload:string}>('SELECT payload FROM full_file_calibration_plans WHERE policy_scope=?').all(policyScope)
      const used=new Set(previous.flatMap(row=>planTitleKeys(JSON.parse(row.payload))))
      if(keys.some(key=>used.has(key)))throw new Error('Calibration plan reuses a previous cohort title')
      const active=db.prepare<[string],{fingerprint:string}>('SELECT fingerprint FROM full_file_calibrations WHERE policy_scope=? AND active=1').get(policyScope)?.fingerprint??null
      return Number(db.prepare('INSERT INTO full_file_calibration_plans(policy_scope,payload,expected_active) VALUES (?,?,?)').run(policyScope,payload,active).lastInsertRowid)
    }).immediate())
  }
  const readFullFileCalibrationPlan=async(policyScope:string)=>{
    assertIdentity(policyScope)
    return withDatabase(db=>{
      const row=latestCalibrationPlan(db,policyScope)
      return row?{planId:row.plan_id,plan:JSON.parse(row.payload),expectedActiveFingerprint:row.expected_active,state:row.state}:undefined
    })
  }
  const recordFullFileCalibrationTrajectory=async(policyScope:string,sourceKey:string,report:unknown,planId:number)=>{
    assertIdentity(policyScope);assertIdentity(sourceKey)
    return withDatabase(db=>db.transaction(()=>{
      const latest=latestCalibrationPlan(db,policyScope)
      if(!latest||latest.plan_id!==planId)throw new Error('Stale full-file calibration trajectory plan')
      if(!planTitleKeys(JSON.parse(latest.payload)).includes(sourceKey))throw new Error('Unassigned calibration trajectory')
      const previous=db.prepare<[number,string],{payload:string}>('SELECT payload FROM full_file_calibration_trajectories WHERE plan_id=? AND source_key=?').get(planId,sourceKey)
      if(!previous){
        if(latest.state!=='collecting')throw new Error('Full-file calibration plan already closed')
        // Reject copied titles before committing an immutable trajectory.
        // All objective projections must attest the same encoded source.
        const current=report as {jointReferenceTrajectory?:{titles?:{fullFileEvidence?:{contentSha256?:string}}[]}}
        const titles=current?.jointReferenceTrajectory?.titles
        const content=titles?.[0]?.fullFileEvidence?.contentSha256
        if(!content||!SHA256.test(content)||titles?.some(title=>title.fullFileEvidence?.contentSha256!==content))
          throw new Error('Missing or conflicting calibration trajectory content identity')
        const duplicate=db.prepare<[string,string,string],{plan_id:number}>(`
          SELECT t.plan_id FROM full_file_calibration_trajectories t JOIN full_file_calibration_plans p ON p.plan_id=t.plan_id
          WHERE p.policy_scope=? AND t.source_key<>? AND EXISTS(
            SELECT 1 FROM json_each(t.payload,'$.jointReferenceTrajectory.titles') j
            WHERE json_extract(j.value,'$.fullFileEvidence.contentSha256')=?) LIMIT 1`).get(policyScope,sourceKey,content)
        if(duplicate)throw new Error(duplicate.plan_id===planId?
          'Calibration trajectory duplicates current cohort content':'Calibration trajectory reuses previous cohort content')
        db.prepare('INSERT INTO full_file_calibration_trajectories VALUES (?,?,?)').run(planId,sourceKey,JSON.stringify(report))
      }
      return db.prepare<[number],{payload:string}>('SELECT payload FROM full_file_calibration_trajectories WHERE plan_id=? ORDER BY source_key').all(planId).map(row=>JSON.parse(row.payload))
    }).immediate())
  }
  const rejectFullFileCalibrationPlan=async(policyScope:string,planId:number)=>{
    assertIdentity(policyScope)
    await withDatabase(db=>db.transaction(()=>{
      const latest=latestCalibrationPlan(db,policyScope)
      if(!latest||latest.plan_id!==planId||latest.state==='installed')throw new Error('Stale full-file calibration rejection')
      const count=db.prepare<[number],{count:number}>('SELECT count(*) AS count FROM full_file_calibration_trajectories WHERE plan_id=?').get(planId)!.count
      if(count!==planTitleKeys(JSON.parse(latest.payload)).length)throw new Error('Incomplete full-file calibration cohort')
      db.prepare("UPDATE full_file_calibration_plans SET state='rejected' WHERE plan_id=?").run(planId)
    }).immediate())
  }

  return { recordFidelityTransition, readFidelityTransitions, recordAuditRevealTransition, readAuditRevealTransitions, recordJointAuditReveal, readJointAuditReveals, recordTuningProbeReveal, readTuningProbeReveals, recordTuningForecastDispatch, recordTuningForecastSettlement, readTuningForecastReceipts, readTuningTimingEvidence, recordAuditTargetDispatch, recordAuditTargetSettlement, readAuditTargetReceipts, readVerifiedOutputFeedback, recordVerifiedOutputFeedback, readRejectedOutputFeedback, recordRejectedOutputFeedback, registerFullFileCalibrationPlan, readFullFileCalibrationPlan, recordFullFileCalibrationTrajectory, rejectFullFileCalibrationPlan, readActiveFullFileCalibration, readActiveFullFileCalibrationByFingerprint, readActiveOutputQualityCalibration, activateFullFileCalibration, readFullFileReferenceCoordinate, readContextPairByNomination, readMatchedContextShadowCorpus, recordFullFileReferenceCoordinate, readConcurrentBatchCosts, recordConcurrentBatchCost, trainingPriorFingerprint, readMuxProjection, recordMuxProjection, readSourcePacketMetrics, recordSourcePacketMetrics, readSamplingPlan, recordSamplingPlan, recordSelectionApprovals, readSelectionApproval, hasSelectionApproval, readLinkedOutputObservations, read, readExact, recordIndependentAuditBlock, readProgressiveAuditBlock, readProgressiveAuditBlocks, readTuningWindow, readTuningWindows, recordTuningWindow, recordTuningWindowRightCensored, readTuningWindowRightCensored, upsert, upsertMany, upsertMeasured, readWarmStarts, readSameSourceWarmStarts, readTransferObservations, upsertSizeRejection, readSizeRejections, archivedObservationCount, upsertMarginalUtilityTrajectory, readMarginalUtilityHistory }
}
