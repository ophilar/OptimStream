import { isDeepStrictEqual } from 'node:util'
import { createHash, randomInt } from 'node:crypto'
import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import { PathUtils } from './utils/PathUtils'
import { APP_CONFIG } from '@main/config'
import { candidateEncodingKey, findLongestContinuousLowVmafRun, getImpossibleQualityReason, structuralVmafForRanking, VMAF_LOW_PERCENTILE, type CandidateEncodingParameters, type MeasuredCandidate, type MeasuredCandidateSample, type GrainSourceEvidence, type GrainWindowEvidence, type Av1SynthesisEvidence, type OptimizationQualityProfile } from './MeasuredOptimizationPolicy'
import { getErrorMessage } from './utils/errorUtils'
import { requireFfmpegFilters, parseFfmpegFilterNames, ffmpegVersionEvidence } from './transcoding/FfmpegFilterCapabilities'
import { ensureOptimStreamWindowsAffinity, withOptimStreamCpuBudget, withSingleThreadX265Pool } from './transcoding/FfmpegCpuBudget'
import { FFMPEG_PROGRESS_ARGS, createFfmpegProgressReader, isMediaDecodeFailure, MediaProcessExitError, OptimStreamTerminationError, runOptimStreamMediaProcess, scopeLocalMediaInputs } from './transcoding/OptimStreamMediaProcess'
export { runOptimStreamMediaProcess, scopeLocalMediaInputs, withSingleThreadX265Pool }
export { createMediaProcessDeadlineSignal } from './transcoding/OptimStreamMediaProcess'
export { isMediaDecodeFailure } from './transcoding/OptimStreamMediaProcess'
export { OptimStreamTerminationError, MediaProcessExitError }
import { isNativeVmafModel, isSdrVmafV1Model, normalizeScoringSar, scoringViewingGeometry, isCambiEncoding, sameCambiEncoding, type CambiEncoding } from './OptimizationMetricContract.mjs'
import { LEGACY_VMAF_AUDIT, LEGACY_VMAF_MODEL, SDR_VMAF_V1_MODEL, HDR_VMAF_V1_MODEL, SDR_VMAF_V1_4K_MODEL, HDR_VMAF_V1_4K_MODEL, VMAF_SCORE_MAXIMUM, resolveOptimizationMetricBasis, assessOptimizationMetricBasis, OptimizationMetricEligibilityError, sameOptimizationMetricContract, type OptimizationMetricBasis } from './OptimizationMetricBasis'
export { resolveOptimizationMetricBasis, type OptimizationMetricBasis } from './OptimizationMetricBasis'

import { fullRangePlanar420Filter, nativeOptimizationBitDepth, normalizeFfmpegPixelEvidence, normalizeFfmpegColorTag } from './utils/ffprobeMetadata'
export { nativeOptimizationBitDepth } from './utils/ffprobeMetadata'

import { samplePanelResponseFingerprint, summarizeFrameScores, summarizePooledStructuralScores, poolMeasuredStructuralVmaf, poolProgressiveAuditCandidate, poolSourceControlMetrics, sameTuningWindowBinding, reindexMeasuredWindowSample, type TuningWindowBinding, type TuningWindowReceipt } from './transcoding/SamplePanelResponse'
export { summarizeFrameScores, poolMeasuredStructuralVmaf, poolProgressiveAuditCandidate, poolSourceControlMetrics, sameTuningWindowBinding, samplePanelResponseFingerprint, reindexMeasuredWindowSample, sameFrozenPanelBase } from './transcoding/SamplePanelResponse'
import { CandidateMeasurementError } from './transcoding/CandidateMeasurementError'
import { ENCODER_PROBES } from './TranscodingCapabilities'
import { buildMeasuredCandidateArgs, FfmpegMeasuredSampleEncoder, type MeasuredSampleEncoder } from './transcoding/MeasuredSampleEncoder'
import { FfmpegFrameMetricScorer, VmafxFrameMetricScorer, type FrameMetricScorer, type VmafScoringOptions } from './transcoding/FrameMetricScorer'

export { buildMeasuredCandidateArgs, verifyOptimStreamEncoderFrameProduction, verifyQsvQualityMode } from './transcoding/MeasuredSampleEncoder'
import { sameOptimStreamSourceStat } from './transcoding/OptimStreamSourceIdentity.mjs'
import { fileStatIdentity } from './utils/FilesystemIdentity.mjs'
import { GRAIN_REMOVAL_FILTER, GRAIN_REMOVAL_FILTER_NAME } from './transcoding/GrainPolicy'
import { detectSourceNoise } from './SourceNoiseDetector'
import { isNativeGrainControl } from './transcoding/OptimizationEncoderPolicy'
import { independentValidationPlan, COMPLETED_OUTPUT_VALIDATION_POSITIONS } from './OptimizationFinalistValidation.mjs'
import { uncalibratedQualityReviewBand } from './OptimizationMetricContract.mjs'
import { optimizationQualityReviewPolicyFor } from '../config/OptimizationQualityReviewPolicy.mjs'
import { planMeasuredSampleWindows, planTuningWindows, resolveMeasuredSampleWindows, parseContentWindowFeatures, stratifyContentPanel, summarizeSourceContent, selectedPanelPrimaryUpperBound, selectedPanelPrimaryRejection, type SampleWindow, type SampleWindowPlanRequest, type TuningWindowPlanner } from './transcoding/MeasuredSamplePlan'
export { planMeasuredSampleWindows, planNextRefinedTuningWindows, planExpandedTuningWindows, summarizeStratifiedPanel, finitePanelBounds, isFinitePanelBounds, type SampleWindow } from './transcoding/MeasuredSamplePlan'
export { CandidateMeasurementError }

/** The verified native lossless reference consumed by the frame scorer. */
export const NATIVE_SCORING_REFERENCE_CODEC = 'ffv1' as const

/** The ordinary pinned VMAFx scorer is the actual built-in class, not an
 * injected research scorer or a name/backend supplied by a caller. */
export function isBuiltinVmafxFrameMetricScorer(scorer:unknown):boolean {
  return scorer instanceof VmafxFrameMetricScorer&&scorer.constructor===VmafxFrameMetricScorer
}

export interface MeasurementProcessRunner {
  run(binary: string, args: string[], signal?: AbortSignal, cwd?: string, onDiagnosticChunk?: (chunk: Buffer) => void, progress?: 'ffmpeg'): Promise<string>
}

export class ChildProcessMeasurementRunner implements MeasurementProcessRunner {
  private readonly scopedStockInputs: boolean
  constructor(scopedStockInputs=false) { this.scopedStockInputs=scopedStockInputs }
  async run(binary: string, args: string[], signal?: AbortSignal, cwd?: string, onDiagnosticChunk?: (chunk: Buffer) => void, progress?: 'ffmpeg'): Promise<string> {
    signal?.throwIfAborted()
    await ensureOptimStreamWindowsAffinity()
    signal?.throwIfAborted()
    const { stdout, stderr } = await runOptimStreamMediaProcess(
      PathUtils.resolveExecutablePath(binary), withOptimStreamCpuBudget(this.scopedStockInputs?scopeLocalMediaInputs(args):args), signal, cwd,
      {
        ...(onDiagnosticChunk ? { onStderr: onDiagnosticChunk, stderrTailBytes: 64 * 1024 } : {}),
        // This mode consumes FFmpeg's stdout progress protocol; no caller
        // that parses ordinary stdout may opt into it.
        ...(progress === 'ffmpeg' ? {
          inactivityTimeoutMs: APP_CONFIG.transcoding.encodeProgressWatchdogMs,
          onStdout: createFfmpegProgressReader(),
        } : {}),
      },
    )
    return stdout + stderr
  }
}

/** Ephemeral per-file reference cache; never serialize paths into observations.
 * A failed equivalence check is also memoized for this operation. */
type FrameScores = Awaited<ReturnType<FrameMetricScorer['score']>>
type MeasurementScoreKinds = {
  primary: FrameScores
  structural: FrameScores
  paired: { primary: FrameScores; structural: FrameScores }
}

type ReferenceInspection = MeasurementSourcePreparation['samples'][number]['reference']

export function createMeasurementReferenceCache(root: string) {
  const directories = new Set<string>()
  const entries = new Map<string, Promise<{ file: string; inspection: ReferenceInspection; identity: import('node:fs').BigIntStats } | undefined>>()
  // Score reuse is confined to the same artifact snapshots and scorer inputs.
  // Distinct candidate files never share scores based on apparent equality.
  type CachedScore = Promise<MeasurementScoreKinds[keyof MeasurementScoreKinds]>
  const scores = new Map<string, Map<string, CachedScore>>()
  return {
    async get(key: string, prepare: (file: string) => Promise<ReferenceInspection | false>) {
      let entry = entries.get(key)
      if (!entry) {
        entry = (async () => {
          const directory = await fs.mkdtemp(path.join(root, '.reference-'))
          directories.add(directory)
          const file = path.join(directory, 'reference.mkv')
          const inspection = await prepare(file)
          if (!inspection) return undefined
          return { file, inspection: structuredClone(inspection), identity: await fs.lstat(file, { bigint: true }) }
        })()
        entries.set(key, entry)
      }
      const result = await entry.catch(error => {
        // A failed process did not establish an equivalence result.
        if (entries.get(key) === entry) entries.delete(key)
        throw error
      })
      if (!result) return undefined
      if (!sameOptimStreamSourceStat(result.identity, await fs.lstat(result.file, { bigint: true }))) {
        throw new Error('Verified reference clip changed during measurement')
      }
      return { file: result.file, inspection: structuredClone(result.inspection) }
    },
    async score<K extends keyof MeasurementScoreKinds>(scorerKey: string, referencePath: string, artifactPath: string, kind: K,
      measure: () => Promise<MeasurementScoreKinds[K]>, signal?: AbortSignal): Promise<{ scores: MeasurementScoreKinds[K]; reused: boolean }> {
      signal?.throwIfAborted()
      const paths = [referencePath, artifactPath]
      const readStats = () => Promise.all(paths.map(file => fs.lstat(file, { bigint: true })))
      const before = await readStats()
      const verify = async () => {
        const after = await readStats()
        signal?.throwIfAborted()
        if (before.some((previous, i) => !sameOptimStreamSourceStat(previous, after[i])))
          throw new Error('Reference or encoded sample changed during scoring')
      }
      const snapshots = before.map(fileStatIdentity)
      signal?.throwIfAborted()
      const fresh = async () => {
        const measured = await measure()
        await verify()
        return measured
      }
      // No usable inode means no same-instance reuse. Scoring the owned
      // artifact still works and checks that it did not change mid-score.
      if (before.some(snapshot => snapshot.ino <= 0n)) return { scores: await fresh(), reused: false }
      // Retain evidence only for the lifecycle of its owned encoded artifact.
      // The partition also allows immediate release without scanning old scores.
      let artifactScores = scores.get(artifactPath)
      if (!artifactScores) scores.set(artifactPath, artifactScores = new Map())
      const key = JSON.stringify([scorerKey, referencePath, snapshots, kind])
      const existing = artifactScores.get(key) as Promise<MeasurementScoreKinds[K]> | undefined
      if (existing) {
        const measured = await existing
        await verify()
        return { scores: structuredClone(measured), reused: true }
      }
      // Claim the key before scoring; failed or changed artifacts are never
      // cached as valid measurements.
      const pending = Promise.resolve().then(fresh).then(measured => structuredClone(measured))
      artifactScores.set(key, pending)
      try {
        return { scores: structuredClone(await pending), reused: false }
      } catch (error) {
        if (artifactScores.get(key) === pending) artifactScores.delete(key)
        if (!artifactScores.size && scores.get(artifactPath) === artifactScores) scores.delete(artifactPath)
        throw error
      }
    },
    releaseArtifactScores(artifactPath: string) { scores.delete(artifactPath) },
    async dispose() {
      for (const directory of directories) await fs.rm(directory, { recursive: true, force: true })
      directories.clear()
      entries.clear()
      scores.clear()
    },
  }
}

export interface MeasuredSampleRequest {
  stageScheduler?: Pick<import('./OptimizationEngine').OptimizationDeviceScheduler, 'runStage'> & Partial<Pick<import('./OptimizationEngine').OptimizationDeviceScheduler, 'runScoringBatch'>>
  onStageTiming?: (receipt: import('./OptimizationEngine').OptimizationStageTiming) => void
  referenceClips?: ReturnType<typeof createMeasurementReferenceCache>
  metricMode?: 'automatic' | 'legacy-audit'
  /** Extra model evidence only. Never changes quality selection or cached approval. */
  includeSdrV1Diagnostic?: boolean
  /** Retain compact primary score summaries for later matched finalist diagnostics. */
  captureQualityWindows?: boolean
  /** Run-local paired-fidelity diagnostics, not durable frame vectors. */
  captureFidelityFrames?: boolean
  sourceSha256?: string
  inputPath: string
  outputDirectory: string
  durationMs: number
  outputExtension?: string
  referenceFilter?: string
  referenceInputArgs?: string[]
  sourcePreparation?: MeasurementSourcePreparation
  onSourcePrepared?: (preparation: MeasurementSourcePreparation) => Promise<void>
  qualityProfile?: OptimizationQualityProfile
  signal?: AbortSignal
  onProgress?: (phase: string) => Promise<void> | void
  validateSample?: (filePath: string) => Promise<string[]>
  /** Fresh standalone samples: combine bounded inspection with strict full-stream decode. */
  onSampleSoftwareDecode?: (receipt: { sampleIndex: number; status: 'passed' | 'failed'; wallMs: number; reused?: true }) => void
  /** Ordinary strict tuning windows: source-bound pathless receipts; caller owns durable scope and source readback. */
  tuningWindows?: {
    /** Stable frozen pool ordinals, in local sample-window order. */
    slots: readonly number[]
    /** Exact selected tuning geometry and authorized primary gates for ordinary discovery. */
    selectedPanelQuality?: { inclusionProbabilities: readonly number[]; gates: readonly {vmafMean: number; vmafP5: number}[] }
    /** An explicitly unpriced cold action may acquire one fresh strict window before repricing. */
    pauseAfterFreshWindow?: true
    /** All exact slots already exist; any missing receipt is an integrity failure, never a new encode. */
    reassembleOnly?: true
    read(binding: TuningWindowBinding, candidate: CandidateEncodingParameters, metricBasis: OptimizationMetricBasis, command: readonly string[]): Promise<TuningWindowReceipt | undefined>
    record(receipt: TuningWindowReceipt, command: readonly string[]): Promise<TuningWindowReceipt>
  }
  previouslyMeasuredSamples?: MeasuredCandidateSample[]
  onSampleMeasured?: (sample: MeasuredCandidateSample) => Promise<void>
  /** Read-only diagnostics, including censored/savings-pruned runs. */
  onSampleScored?: (sample: MeasuredCandidateSample) => void
  /** Actual lower bound for a fresh strict window interrupted by local/global cancellation. */
  onTuningWindowRightCensored?: (receipt: { binding: TuningWindowBinding; candidate: CandidateEncodingParameters; command: readonly string[]; elapsedMs: number }) => Promise<void> | void
  allowSdrBitDepthChange?: boolean
  onCandidateMeasured?: (candidates: MeasuredCandidate[], complete: boolean) => Promise<void>
  /** Calibration consumes statistics only; samples may be released after each candidate. */
  retainSamples?: boolean
  /** Use the existing source preparation path without dispatching an encoder. */
  prepareOnly?: true
  candidates: Array<MeasuredCandidate & { ffmpegArgs: string[] }>
  sampleDurationSeconds?: number
  samplePositions?: readonly number[]
  /** Explicit resolved tuning windows; independent audits use the standard plan. */
  sampleWindows?: readonly SampleWindow[]
  /** CLI sampled-projection pruning only; must not populate scored caches. */
  maximumSampleOutputBytesPerSecond?: number
}

export interface SampledSavingsRejection extends CandidateEncodingParameters {
  reason: 'sampled-projection-proven-no-savings'
  prefixOutputBytes: number
  plannedSampleDurationSeconds: number
  maximumSampleOutputBytesPerSecond: number
  encodedWindows: number
  scoredWindows: number
}

export interface MeasuredSampleResult {
  metricBasis: OptimizationMetricBasis
  sdrV1Diagnostics?: Array<{ candidateKey: string; sampleIndex: number; frames: number; model: typeof SDR_VMAF_V1_MODEL_VERSION; vmafMean: number; vmafP5: number; cambiMean: number; acceptanceEvaluated: false }>
  candidates: MeasuredCandidate[]
  vmafAvailable: boolean
  cambiAvailable: boolean
  sampledSavingsRejections?: SampledSavingsRejection[]
  partialTuning?: true
}

/** Exact lower bound for an unchanged sampled projection, not a full-file prediction. */
export function isSampledSavingsImpossible(prefixOutputBytes: number, plannedSampleDurationSeconds: number, maxBytesPerSecond?: number): boolean {
  return Number.isSafeInteger(prefixOutputBytes) && prefixOutputBytes >= 0 &&
    Number.isFinite(plannedSampleDurationSeconds) && plannedSampleDurationSeconds > 0 &&
    maxBytesPerSecond !== undefined && Number.isFinite(maxBytesPerSecond) && maxBytesPerSecond > 0 &&
    prefixOutputBytes / plannedSampleDurationSeconds > maxBytesPerSecond
}

export function findReusableMeasuredSample(
  samples: MeasuredCandidateSample[],
  candidate: Pick<MeasuredCandidate, 'encoder' | 'gpuId' | 'preset' | 'quality' | 'measuredRateControlMode' | 'measuredTargetRateKbps' | 'measuredBitDepth' | 'measuredEncoderControl'>,
  sampleIndex: number,
  expectedFrames?: number,
): MeasuredCandidateSample | undefined {
  return samples.find(saved => !saved.screeningOnly && candidateEncodingKey(saved) === candidateEncodingKey(candidate) && saved.sampleIndex === sampleIndex &&
    (expectedFrames === undefined || (saved.vmafScores.length === expectedFrames && saved.cambiScores.length === expectedFrames)))
}

/** A fixed-width, filesystem-safe identity for samples and their metric logs. */
export function measuredSampleStem(candidate: Pick<MeasuredCandidate, 'encoder' | 'gpuId' | 'preset' | 'quality' | 'measuredRateControlMode' | 'measuredTargetRateKbps' | 'measuredBitDepth' | 'measuredEncoderControl'>, sampleIndex: number): string {
  return `${createHash('sha256').update(candidateEncodingKey(candidate)).digest('hex')}-${sampleIndex}`
}

export interface OutputQualityVerificationRequest {
  samplePositions?: readonly number[]
  approvedFinalist?: NonNullable<MeasuredCandidate['finalistValidation']>
  /** Internal, scope-verified policy from the active full-file receipt.
   * Not accepted from the public verification request. */
  calibratedOutput?: { fingerprint: string; widths: readonly number[]; floors: readonly number[];
    sourceFrames: number; outputFrames: number }
  sourcePath: string
  outputPath: string
  outputDirectory: string
  durationMs: number
  qualityProfile: OptimizationQualityProfile
  /** Internal only: the encoder produced this path in the owned staging directory. */
  trustedStagedOutput?: true
  referenceFilter?: string
  referenceInputArgs?: string[]
  signal?: AbortSignal
  onProgress?: (phase: string) => Promise<void> | void
}

/** Match pooled denoised quality on the approved reference frame count.
 * Missing or differently aligned evidence is not a measured regression. */
export function comparePooledStructuralOutput(approved: NonNullable<MeasuredCandidate['pooledStructuralVmaf']>,
  matched: MeasuredCandidate['pooledStructuralVmaf']) {
  const valid=(row: MeasuredCandidate['pooledStructuralVmaf'])=>row&&Number.isSafeInteger(row.frames)&&row.frames>0&&
    [row.vmafMean,row.vmafP5].every(v=>Number.isFinite(v)&&v>=0&&v<=VMAF_MAXIMUM)
  if(!valid(approved)||!valid(matched)||matched!.frames!==approved.frames)return 'unavailable'
  return matched!.vmafMean === approved.vmafMean && matched!.vmafP5 === approved.vmafP5 ? 'matched' : 'review'
}

type QualityScores = Pick<MeasuredCandidate, 'vmafMean' | 'vmafP5' | 'cambiMean'>

function qualityScoreDelta(actual: QualityScores, approved: QualityScores): QualityScores {
  return {
    vmafMean: actual.vmafMean - approved.vmafMean,
    vmafP5: actual.vmafP5 - approved.vmafP5,
    cambiMean: actual.cambiMean - approved.cambiMean,
  }
}

/** A full encode compared with its approved audit panel on the same window
 * geometry and frame counts. This is not a decoded-frame identity proof. */
export interface MatchedOutputAuditEvidence {
  metricBasis: OptimizationMetricBasis
  windows: (SampleWindow & { frames: number })[]
  primary: { frames: number; approvedMean: number; approvedP5: number; outputMean: number; outputP5: number }
  pooledDenoised?: { frames: number; approvedMean: number; approvedP5: number; outputMean: number; outputP5: number }
}
type CompletedOutputAssessmentGeometry = {
  coverage:'held-out-windows'|'all-aligned-frames'
  metricBasis: OptimizationMetricBasis
  windows: (SampleWindow & { frames:number })[]
}
export interface CompletedOutputQualityObservation extends CompletedOutputAssessmentGeometry, QualityScores {
  frameCount:number
  pooledStructuralVmaf?: NonNullable<MeasuredCandidate['pooledStructuralVmaf']>
}
function outputAssessmentGeometry(observed:{metricBasis:OptimizationMetricBasis;windows:(SampleWindow & {frames:number})[]},
  coverage:CompletedOutputAssessmentGeometry['coverage']):CompletedOutputAssessmentGeometry {
  return {coverage,metricBasis:observed.metricBasis,windows:observed.windows.map(({startSeconds,durationSeconds,frames})=>({startSeconds,durationSeconds,frames}))}
}
export function completedOutputQualityObservation(quality:Pick<OutputQualityVerificationResult,'outputAssessment'|'frameCount'|'vmafMean'|'vmafP5'|'cambiMean'|'pooledStructuralVmaf'>):CompletedOutputQualityObservation|undefined {
  if(!quality.outputAssessment)return undefined
  return {...quality.outputAssessment,frameCount:quality.frameCount,vmafMean:quality.vmafMean,vmafP5:quality.vmafP5,cambiMean:quality.cambiMean,
    ...(quality.pooledStructuralVmaf?{pooledStructuralVmaf:quality.pooledStructuralVmaf}:{})}
}
export class FullOutputQualityRegressionError extends Error {
  constructor(message: string, readonly stage: 'primary' | 'structural' | 'pooled',
    readonly evidence?: MatchedOutputAuditEvidence, readonly fullFileQuality?: {
      fingerprint:string; frames:number; lowerBounds:number[]; observed:number[]
    }, readonly outputObservation?:CompletedOutputQualityObservation) { super(message) }
}
export class CalibratedOutputQualityIncompleteError extends Error {}

export interface OutputQualityVerificationResult {
  vmafModel: OptimizationMetricBasis['model']
  vmafMaximum: typeof VMAF_MAXIMUM
  vmafMean: number
  vmafP5: number
  cambiMean: number
  sampleCount: number
  frameCount: number
  pooledStructuralVmaf?: { frames: number; vmafMean: number; vmafP5: number }
  matchedFinalist?: { vmafMean: number; vmafP5: number; cambiMean: number; sampleCount: number; frameCount: number;
    pooledStructuralVmaf?: { frames: number; vmafMean: number; vmafP5: number } }
  matchedAuditEvidence?: MatchedOutputAuditEvidence
  outputAssessment?: CompletedOutputAssessmentGeometry
  comparison?: 'observed-output-quality-review' | 'calibrated-full-file-quality'
  comparisonMargin?: { vmafMean: number; vmafP5: number; provenance: 'optimization-decision-contract' }
  qualityReview?: {
    policyVersion?: number
    primary: { meanDelta: number; p5Delta: number; meanBand: ReturnType<typeof uncalibratedQualityReviewBand>; p5Band: ReturnType<typeof uncalibratedQualityReviewBand> }
    structural?: { meanDelta: number; p5Delta: number; meanBand: ReturnType<typeof uncalibratedQualityReviewBand>; p5Band: ReturnType<typeof uncalibratedQualityReviewBand> }
    pooled?: { meanDelta: number; p5Delta: number; meanBand: ReturnType<typeof uncalibratedQualityReviewBand>; p5Band: ReturnType<typeof uncalibratedQualityReviewBand> }
  }
  calibratedComparison?: { fingerprint: string; axes: readonly string[]; lowerBounds: number[]; observed: number[] }
}

export const VMAF_MODEL_VERSION = LEGACY_VMAF_MODEL
export const SDR_VMAF_V1_MODEL_VERSION = SDR_VMAF_V1_MODEL
export const VMAF_MAXIMUM = VMAF_SCORE_MAXIMUM
export const HDR_VMAF_MODEL_VERSION = HDR_VMAF_V1_MODEL

function planDisjointAssessmentWindows(durationMs: number, positions: readonly number[], sampleDurationSeconds: number) {
  const plan = independentValidationPlan({ planMeasuredSampleWindows }, durationMs, positions, sampleDurationSeconds, [])
  // Never double-count overlapping windows. A full short clip fits the same aggregate sample budget.
  if (!plan.independent && durationMs / 1000 > sampleDurationSeconds * positions.length) {
    throw new Error('Completed-output assessment windows overlap; select disjoint positions')
  }
  return { windows: plan.independent ? plan.windows : [{ startSeconds: 0, durationSeconds: durationMs / 1000 }],
    windowCoverage: plan.independent ? 'disjoint-samples' as const : 'full-short-clip' as const }
}

/** Reduce native showinfo stderr to exact evidence without buffering all logs.
 * In particular, FFmpeg may print kilobytes of irrelevant SEI per frame. */
export function createShowinfoInspection(filePath: string, grainDiagnostic = false) {
  const timestamps: number[] = [], frameChecksums: string[] = []
  const tag = (line: string, name: string) => line.match(new RegExp('\\b' + name + ':\\s*([^\\s]+)'))?.[1]
  const frameFields = ['fmt', 's', 'sar'] as const
  const colorFields = ['color_range', 'color_space', 'color_primaries', 'color_trc'] as const
  const tags = (line: string, fields: readonly string[]) => fields.map(field => tag(line, field))
  let partial = '', firstFrame: string | undefined, firstColor: string | undefined
  let frameTags: (string | undefined)[] | undefined, colorTags: (string | undefined)[] | undefined
  let timeBase: RegExpMatchArray | null = null
  let lastDuration = 0, colourGrainRecords = 0, unsupportedHdrMetadata = false
  let missingChecksum = false
  const consumeLine = (line: string) => {
    timeBase ??= line.match(/config in time_base:\s*(\d+)\/(\d+)/)
    unsupportedHdrMetadata ||= /side data[^\r\n]*(?:dolby vision|dovi|hdr10\+|smpte.?2094)/i.test(line)
    if (!/showinfo/i.test(line)) return
    if (/side data\s*-\s*film grain parameters:\s*type av1\b/i.test(line)) colourGrainRecords++
    if (/n:\s*\d+\s+pts:/.test(line)) {
      const timestamp = Number(tag(line, 'pts_time'))
      if (!Number.isFinite(timestamp) || timestamps.length && timestamp <= timestamps[timestamps.length - 1])
        throw new Error(`Direct-source sample has incomplete or non-monotonic frame timestamps: ${filePath}`)
      timestamps.push(timestamp)
      lastDuration = Number(tag(line, 'duration_time'))
      const checksum = line.match(/\bchecksum:([0-9a-f]{8})\b/i)?.[1]?.toUpperCase()
      if (checksum) frameChecksums.push(checksum)
      else missingChecksum = true
      const current = tags(line, frameFields)
      if (frameTags && current.some((value, index) => value !== frameTags![index]))
        throw new Error('Sample decoded geometry or pixel format changes within one measurement window: ' + filePath)
      if (!frameTags) { firstFrame = line; frameTags = current }
    }
    if (/color_range:/.test(line)) {
      const current = tags(line, colorFields).map(normalizeFfmpegColorTag)
      if (colorTags && current.some((value, index) => value !== colorTags![index]))
        throw new Error('Sample decoded colorimetry changes within one measurement window: ' + filePath)
      if (!colorTags) { firstColor = line; colorTags = current }
    }
  }
  const maxLine = 128 * 1024
  const append = (part: string) => {
    if (partial.length + part.length > maxLine) throw new Error('Media frame inspection diagnostic line exceeded 128 KiB')
    partial += part
  }
  return {
    consume(chunk: Buffer | string) {
      const input = chunk.toString()
      let start = 0
      for (let next = input.indexOf('\n'); next !== -1; next = input.indexOf('\n',start)) {
        append(input.slice(start,next)); consumeLine(partial); partial = ''; start = next + 1
      }
      append(input.slice(start))
    },
    finish(): SampleTimingEvidence & { durationSeconds: number; grainObservation?: { frameChecksums: string[]; observedAv1GrainSideDataRecords: number } } {
      if (partial) { consumeLine(partial); partial = '' }
      if (timestamps.length < 2 || !firstFrame) throw new Error(`Direct-source sample has incomplete or non-monotonic frame timestamps: ${filePath}`)
      if (!timeBase) throw new Error('Direct-source sample is missing its native frame time base: ' + filePath)
      const [numerator,denominator] = timeBase.slice(1).map(Number)
      if (!(numerator > 0 && denominator > 0)) throw new Error('Direct-source sample has an invalid frame time base: ' + filePath)
      const [first, penultimate, last] = [timestamps[0],timestamps[timestamps.length-2],timestamps[timestamps.length-1]]
      const duration = Number.isFinite(lastDuration) && lastDuration > 0 ? lastDuration : last - penultimate
      const size = firstFrame.match(/\bs:\s*(\d+)x(\d+)/)
      const metadata = (key:string) => {
        const value=tag(firstFrame+' '+(firstColor??''),key)
        return value&&value!=='unknown'?value:undefined
      }
      if (grainDiagnostic&&missingChecksum) throw new Error('Grain diagnostic requires native decoded-frame checksums')
      if (grainDiagnostic&&colourGrainRecords>timestamps.length) throw new Error('Grain diagnostic returned ambiguous frame side data')
      return {frames:timestamps.length,durationSeconds:last-first+duration,
        timestamps:timestamps.map(value=>value-first),timestampPrecisionSeconds:numerator/denominator,
        ...(!missingChecksum?{frameChecksums}:{}),width:size?Number(size[1]):undefined,height:size?Number(size[2]):undefined,sampleAspectRatio:metadata('sar'),
        ...normalizeFfmpegPixelEvidence(metadata('fmt'),metadata('color_range')),
        colorSpace:metadata('color_space'),colorPrimaries:metadata('color_primaries'),colorTransfer:metadata('color_trc'),unsupportedHdrMetadata,
        ...(colourGrainRecords>0&&colourGrainRecords<=timestamps.length?{signalledGrainFrames:colourGrainRecords}:{}),
        ...(grainDiagnostic?{grainObservation:{frameChecksums,observedAv1GrainSideDataRecords:colourGrainRecords}}:{})}
    },
  }
}

/** Native showinfo evidence only: an absent printed record does not establish
 * absence of grain parameters on a build that does not print that side data. */
function signalledAv1GrainFrames(output: string) {
  return output.split(/\r?\n/).filter(line =>
    /showinfo/i.test(line) && /side data\s*-\s*film grain parameters:\s*type av1\b/i.test(line)).length
}

export function inspectGrainShowinfo(output: string, frameLines: readonly string[]): { frameChecksums: string[]; observedAv1GrainSideDataRecords: number } {
  const frameChecksums = frameLines.map(line => line.match(/\bchecksum:([0-9a-f]{8})\b/i)?.[1]?.toUpperCase() ?? '')
  if (frameChecksums.some(checksum => !checksum)) throw new Error('Grain diagnostic requires native decoded-frame checksums')
  const observedAv1GrainSideDataRecords = signalledAv1GrainFrames(output)
  if (observedAv1GrainSideDataRecords > frameLines.length) throw new Error('Grain diagnostic returned ambiguous frame side data')
  return { frameChecksums, observedAv1GrainSideDataRecords }
}

const AV1_DISPLAYED_ARGS = ['-c:v', 'libdav1d', '-export_side_data', '-film_grain']
const AV1_BASE_ARGS = ['-c:v', 'libdav1d', '-export_side_data', '+film_grain']

/** Identical timing is required before comparing native decoded-frame checksums.
 * A count of zero side-data records does not prove absence of film grain. */
export function compareAv1DecodedGrain(
  displayed: SampleTimingEvidence & { grainObservation?: ReturnType<typeof inspectGrainShowinfo> },
  base: SampleTimingEvidence & { grainObservation?: ReturnType<typeof inspectGrainShowinfo> },
) {
  verifySampleFrameAlignment(displayed, base)
  if (!displayed.grainObservation || !base.grainObservation ||
      displayed.grainObservation.frameChecksums.length !== displayed.frames ||
      base.grainObservation.frameChecksums.length !== base.frames) {
    throw new Error('Grain diagnostic requires complete decoded-frame evidence')
  }
  return {
    observedAv1GrainSideDataRecords: base.grainObservation.observedAv1GrainSideDataRecords,
    differingDecodedFrameChecksums: displayed.grainObservation.frameChecksums.filter((checksum, index) => checksum !== base.grainObservation!.frameChecksums[index]).length,
    frames: base.frames,
  }
}

/** FFmpeg-native pixel residual energy, not a perceptual grain metric. */
export function parseNativeResidualMse(output: string, expectedFrames: number, bitDepth: 8 | 10) {
  const planes = ['y', 'u', 'v'] as const
  const peakSquared = (2 ** bitDepth - 1) ** 2
  const frames: Partial<Record<typeof planes[number], number>>[] = []
  for (const line of output.split(/\r?\n/)) {
    const header = /^frame:\s*(\d+)\s+pts:/.exec(line)
    if (header) {
      if (Number(header[1]) !== frames.length) throw new Error('Residual metric frame sequence is invalid')
      frames.push({})
      continue
    }
    const match = /^lavfi\.psnr\.mse\.([yuv])=(.+)$/.exec(line.trim())
    if (!match) continue
    const frame = frames.at(-1)
    const plane = match[1] as typeof planes[number]
    const value = Number(match[2])
    if (!frame || frame[plane] !== undefined || !match[2].trim() || !Number.isFinite(value) || value < 0 || value > peakSquared) {
      throw new Error('Residual metric contains invalid native MSE')
    }
    frame[plane] = value
  }
  if (frames.length !== expectedFrames || expectedFrames <= 0 ||
      frames.some(frame => planes.some(plane => frame[plane] === undefined))) {
    throw new Error('Residual metric requires complete native frame and plane evidence')
  }
  const rms = (plane: typeof planes[number]) =>
    Math.sqrt(frames.reduce((sum, frame) => sum + frame[plane]!, 0) / expectedFrames / peakSquared)
  return { frames: expectedFrames, bitDepth, normalizedRms: { y: rms('y'), u: rms('u'), v: rms('v') } }
}

export interface SampleTimingEvidence {
  frames: number
  timestamps: number[]
  timestampPrecisionSeconds: number
  frameChecksums?: string[]
  width?: number
  height?: number
  sampleAspectRatio?: string
  pixelFormat?: string
  colorRange?: string
  colorSpace?: string
  colorTransfer?: string
  colorPrimaries?: string
  unsupportedHdrMetadata?: boolean
  signalledGrainFrames?: number
}

export interface MeasurementSourcePreparation {
  /** Exact source, executable, reference transform and sampling-plan identity. */
  identity?: string
  metricBasis?: OptimizationMetricBasis
  samples: Array<{
    source: SampleTimingEvidence & { durationSeconds: number }
    reference: SampleTimingEvidence & { durationSeconds: number }
    sourceSelfVmaf: number
    sourceCambiMean: number
    grainSource?: GrainSourceEvidence
  }>
}

/** Exact identity of prepared source evidence, shared by live measurement and review resumption. */
export function measurementSourcePreparationIdentity(request: {
  sourceSha256: string
  measurement: string
  metricMode?: MeasuredSampleRequest['metricMode']
  durationMs: number
  referenceFilter?: string
  referenceInputArgs?: string[]
  samplePositions: readonly number[]
  sampleDurationSeconds: number
  windows?: readonly SampleWindow[]
}): string {
  return createHash('sha256').update(JSON.stringify({
    sourceSha256: request.sourceSha256,
    measurement: request.measurement,
    metricMode: request.metricMode ?? 'automatic',
    grainDiagnosticVersion: 3,
    durationMs: request.durationMs,
    referenceFilter: request.referenceFilter,
    referenceInputArgs: request.referenceInputArgs,
    samplePositions: request.samplePositions,
    sampleDurationSeconds: request.sampleDurationSeconds,
    ...(request.windows ? { windows: request.windows } : {}),
  })).digest('hex')
}

type PhysicalPreparationRequest = Omit<Parameters<typeof measurementSourcePreparationIdentity>[0], 'samplePositions'|'sampleDurationSeconds'|'windows'>

/** One physical window, independently of its enclosing sampled panel or reveal order. */
export function physicalWindowPreparationIdentity(request: PhysicalPreparationRequest, window: SampleWindow): string {
  const {startSeconds,durationSeconds}=window
  return measurementSourcePreparationIdentity({ ...request,
    samplePositions: [(startSeconds + durationSeconds / 2) / (request.durationMs / 1000)],
    sampleDurationSeconds: durationSeconds, windows:[{startSeconds,durationSeconds}] })
}

export function tuningWindowBinding(request: PhysicalPreparationRequest,
  slot: number, window: SampleWindow, source: SampleTimingEvidence & {durationSeconds:number}, reference: SampleTimingEvidence): TuningWindowBinding {
  if (source.frameChecksums?.length !== source.frames || reference.frameChecksums?.length !== reference.frames)
    throw new Error('Tuning window receipt requires exact prepared reference frame identities')
  const physicalPreparation = physicalWindowPreparationIdentity(request,window)
  const preparationIdentity = createHash('sha256').update(JSON.stringify([physicalPreparation,
    [source.frameChecksums, source.timestamps, source.timestampPrecisionSeconds],
    [reference.frameChecksums, reference.timestamps, reference.timestampPrecisionSeconds]])).digest('hex')
  return { sourceKey: request.sourceSha256, preparationIdentity, slot, startSeconds: window.startSeconds,
    durationSeconds: window.durationSeconds, referenceFrames: reference.frames, sampledDurationSeconds: source.durationSeconds }
}
/** The prepared reference must preserve the source frame population. */
export function sourceReferenceFrameCountsMatch(source: SampleTimingEvidence, reference: SampleTimingEvidence): boolean {
  return Number.isSafeInteger(source.frames) && source.frames > 0 && source.frames === reference.frames
}

export function matchesMeasurementSourcePreparation(
  preparation: MeasurementSourcePreparation | undefined, identity: string | undefined, windowCount: number, legacyAudit: boolean,
): preparation is MeasurementSourcePreparation & { metricBasis: OptimizationMetricBasis } {
  return Boolean(identity && preparation?.identity === identity && Array.isArray(preparation.samples) && preparation.samples.length === windowCount &&
    Array.from(preparation.samples).every(sample => sample?.source && sample.reference &&
      sourceReferenceFrameCountsMatch(sample.source, sample.reference)) &&
    preparation.metricBasis && (preparation.metricBasis.qualityContract === 'legacy-audit') === legacyAudit)
}

function normalizeSamplePixelFormat(pixelFormat: string | undefined): string | undefined {
  if (!pixelFormat) return undefined
  const planar = pixelFormat.match(/^(yuvj?(?:420|422|444)p)(\d*)(?:le|be)?$/)
  if (planar) return `${planar[1]}${planar[2] || '8'}`
  const semiplanar = pixelFormat.match(/^p(0?10|0?12|0?16)(?:le|be)$/)
  if (semiplanar) return `yuv420p${Number(semiplanar[1])}`
  if (pixelFormat === 'nv12') return 'yuv420p8'
  return pixelFormat
}

/** The shipped floors apply only to the legacy SDR metric, not known HDR. */
export function assertLegacySdrQualityBasis(...videos: SampleTimingEvidence[]): void {
  if (videos.some(video => ['smpte2084', 'arib-std-b67'].includes(video.colorTransfer ?? ''))) {
    throw new Error('HDR video requires separately calibrated HDR quality gates; legacy SDR VMAF cannot qualify it')
  }
}

function assertSdrV1Domain(video: SampleTimingEvidence): void {
  if (!video.width || video.width > 1920 || video.height !== 1080 || video.colorTransfer !== 'bt709') {
    throw new Error('SDR VMAF v1 requires tagged 1080-line BT.709 evidence; other viewing domains need separate calibration')
  }
}

function scorerForBasis(basis: OptimizationMetricBasis):VmafScoringOptions {
  return { model: basis.model, ...(isSdrVmafV1Model(basis.model) ? { preprocessing: 'format=yuv420p10le' as const } : {}) }
}

/** Derive actual encoded-side metadata before display conversion. */
export function measuredCambiEncoding(timing: Pick<SampleTimingEvidence,'width'|'height'|'pixelFormat'>):CambiEncoding {
  const normalized=normalizeFfmpegPixelEvidence(timing.pixelFormat,undefined).pixelFormat
  const bitDepth=normalized==='yuv420p'?8:Number(/^yuv420p(10|12|16)le$/.exec(normalized??'')?.[1])
  const value={width:timing.width,height:timing.height,bitDepth}
  if(!isCambiEncoding(value))throw new Error('Missing or invalid actual CAMBI encode dimensions/bit depth')
  return value
}
export function fullWindowScorer(basis: OptimizationMetricBasis, reference: SampleTimingEvidence, encoded: Pick<SampleTimingEvidence,'width'|'height'|'pixelFormat'>):VmafScoringOptions {
  if(!isNativeVmafModel(basis.model))return scorerForBasis(basis)
  if(!reference.width||!reference.height)throw new Error('Scoring requires decoded source dimensions')
  const current=basis.domain==='sdr'?scoringViewingGeometry(reference.width,reference.height,reference.sampleAspectRatio,'sdr'):
    scoringViewingGeometry(reference.width,reference.height,reference.sampleAspectRatio,'hdr10')
  if(current.model!==basis.model||basis.viewingGeometry&&Object.entries(current.geometry).some(([key,value])=>basis.viewingGeometry?.[key as keyof typeof current.geometry]!==value))
    throw new Error('Scoring geometry differs from declared model contract')
  const g=current.geometry
  // HDR model owns display conversion, including resize. Only correct a
  // genuinely non-square source SAR before passing native color evidence.
  const resize=basis.domain==='hdr10'?g.sarNumerator!==g.sarDenominator:
    g.width!==reference.width||g.height!==reference.height||g.sarNumerator!==g.sarDenominator
  return {...scorerForBasis(basis),cambiEncoding:measuredCambiEncoding(encoded),...(resize?{scaling:`scale=${g.width}:${g.height}:flags=lanczos:reset_sar=1`}:{})}
}

export function verifySampleFrameAlignment(source: SampleTimingEvidence, output: SampleTimingEvidence, allowBitDepthChange = false,
  requireExactColorTags = false): void {
  if (output.frames !== source.frames) throw new Error(`Encoded sample frame count differs from its source (${output.frames} != ${source.frames})`)
  for (const evidence of [source, output]) {
    if (!Number.isInteger(evidence.frames) || evidence.frames < 2 ||
        !Number.isFinite(evidence.timestampPrecisionSeconds) || evidence.timestampPrecisionSeconds <= 0 ||
        evidence.timestamps.length !== evidence.frames ||
        Array.from(evidence.timestamps).some((timestamp, index) =>
          !Number.isFinite(timestamp) || (index > 0 && timestamp <= evidence.timestamps[index - 1]))) {
      throw new Error('Sample alignment requires complete monotonic frame timestamp evidence')
    }
  }
  const timestampTolerance = source.timestampPrecisionSeconds + output.timestampPrecisionSeconds
  const mismatchedTimestamp = output.timestamps.findIndex((timestamp, frame) => Math.abs(timestamp - source.timestamps[frame]) > timestampTolerance)
  if (mismatchedTimestamp !== -1) throw new Error(`Encoded sample frame timing differs from its source (frame ${mismatchedTimestamp}, ${output.timestamps[mismatchedTimestamp]} != ${source.timestamps[mismatchedTimestamp]}; tolerance ${timestampTolerance}s)`)
  if(JSON.stringify(normalizeScoringSar(source.sampleAspectRatio))!==JSON.stringify(normalizeScoringSar(output.sampleAspectRatio)))
    throw new Error('Encoded sample display aspect ratio differs from its transformed reference')
  const sourceLayout = { ...source, ...normalizeFfmpegPixelEvidence(source.pixelFormat, source.colorRange) }
  const outputLayout = { ...output, ...normalizeFfmpegPixelEvidence(output.pixelFormat, output.colorRange) }
  for (const property of ['width', 'height', 'pixelFormat', 'colorRange', 'colorSpace', 'colorTransfer', 'colorPrimaries'] as const) {
    const expected = property === 'pixelFormat' ? normalizeSamplePixelFormat(sourceLayout[property]) :
      property === 'width' || property === 'height' ? sourceLayout[property] : normalizeFfmpegColorTag(sourceLayout[property])
    const actual = property === 'pixelFormat' ? normalizeSamplePixelFormat(outputLayout[property]) :
      property === 'width' || property === 'height' ? outputLayout[property] : normalizeFfmpegColorTag(outputLayout[property])
    const approved420DepthChange = property === 'pixelFormat' && allowBitDepthChange &&
      [expected, actual].every(format => format === 'yuv420p8' || format === 'yuv420p10')
    const requireEquality = expected !== undefined || requireExactColorTags && property.startsWith('color')
    if (!approved420DepthChange && requireEquality && expected !== actual) throw new Error(`Encoded sample ${property} differs from its transformed reference (${actual ?? 'unknown'} != ${expected})`)
  }
}

/** One decoded-output gate for scored samples and completed-file assessment.
 * The established reference remains the scoring authority. Standalone source
  * classification is unchanged. Metadata-free 8/10-bit yuv420p may acquire
 * the conventional limited-range tag, without claiming source range evidence. */
export function verifyReferenceBoundScoredOutput(reference: SampleTimingEvidence, output: SampleTimingEvidence,
  basis: OptimizationMetricBasis, allowSdrBitDepthChange = false): void {
  const legacyAudit = basis.qualityContract === 'legacy-audit'
  // FFmpeg interprets unspecified ordinary yuv420p as limited range in the
  // SDR scoring conversion. An encoder may explicitly signal that default.
  // Restrict this equivalence to the admitted native SDR source domain;
  // never replace an explicit range or rewrite the source evidence.
  const implicitLimitedRange = !legacyAudit && basis.domain === 'sdr' &&
    basis.rangeEvidence === 'unknown' &&
    (reference.pixelFormat === 'yuv420p' || reference.pixelFormat === 'yuv420p10le') &&
    normalizeFfmpegColorTag(reference.colorRange) === undefined &&
    output.colorRange === 'tv'
  const alignmentReference = implicitLimitedRange ? { ...reference, colorRange: 'tv' } : reference
  verifySampleFrameAlignment(alignmentReference, output, allowSdrBitDepthChange, !legacyAudit)
  const unknownRangeBitDepthChange = allowSdrBitDepthChange && basis.domain === 'sdr' &&
    basis.rangeEvidence === 'unknown' && reference.pixelFormat === 'yuv420p' &&
    output.pixelFormat === 'yuv420p10le' &&
    normalizeFfmpegColorTag(reference.colorRange) === undefined &&
    normalizeFfmpegColorTag(output.colorRange) === undefined
  if (unknownRangeBitDepthChange) throw new Error('Reference-bound 8-to-10-bit conversion requires measured or explicit color range evidence')
  if (legacyAudit) {
    assertLegacySdrQualityBasis(output)
    return
  }
  const eligibility = assessOptimizationMetricBasis(output)
  if (eligibility.status === 'supported') {
    if (!sameOptimizationMetricContract(basis, eligibility.metricBasis))
      throw new Error('Encoded sample differs from its reference scoring contract')
    return
  }
  throw new OptimizationMetricEligibilityError(eligibility.reason)
}

function sampleTimingSummary(sample: SampleTimingEvidence): object {
  return {
    frames: sample.frames,
    timestampPrecisionSeconds: sample.timestampPrecisionSeconds,
    firstTimestamps: sample.timestamps.slice(0, 5),
    lastTimestamps: sample.timestamps.slice(-5),
    width: sample.width,
    height: sample.height,
    pixelFormat: sample.pixelFormat,
    colorRange: sample.colorRange,
    colorSpace: sample.colorSpace,
    colorTransfer: sample.colorTransfer,
    colorPrimaries: sample.colorPrimaries,
  }
}

/** Shared online handoff; callers own the candidate policy, measurement and durable effects. */
export async function runMeasuredSearchRounds<T>(options: {
  signal?: AbortSignal
  nextRound: () => readonly T[] | Promise<readonly T[]>
  measureRound: (candidates: readonly T[]) => Promise<void>
  onExhausted?: () => Promise<void>
}): Promise<void> {
  for (;;) {
    options.signal?.throwIfAborted()
    const candidates = await options.nextRound()
    options.signal?.throwIfAborted()
    if (!candidates.length) {
      await options.onExhausted?.()
      options.signal?.throwIfAborted()
      return
    }
    await options.measureRound(candidates)
  }
}


interface MeasurementEnvironment {
  getFFmpegPath: () => string | Promise<string>
  log?: Record<'debug' | 'info' | 'error', (source: string, message: unknown, ...details: unknown[]) => void>
}

export class MeasuredOptimizationService {
  private static readonly PROBE_CACHE_TTL_MS = 10 * 60 * 1000
  private static readonly MAX_PROBED_BINARIES = 8
  private static readonly MAX_SOURCE_PREPARATIONS = 16
  private readonly filterListings = new Map<string, { value: Promise<string>; expiresAt: number }>()
  private readonly measurementFingerprints = new Map<string, { value: Promise<{ fingerprint: string; ffmpegVersion: string }>; expiresAt: number }>()
  private readonly sourcePreparations = new Map<string, MeasurementSourcePreparation>()

  private readonly sampleEncoder: MeasuredSampleEncoder
  private readonly frameMetricScorer: FrameMetricScorer

  constructor(
    private readonly environment: MeasurementEnvironment,
    private readonly processRunner: MeasurementProcessRunner = new ChildProcessMeasurementRunner(true),
    private readonly experiment: { skipPreliminaryScoring?: boolean; sampleEncoder?: MeasuredSampleEncoder; frameMetricScorer?: FrameMetricScorer; tuningWindowPlanner?: TuningWindowPlanner } = {},
  ) {
    this.sampleEncoder = experiment.sampleEncoder ?? new FfmpegMeasuredSampleEncoder(processRunner)
    this.frameMetricScorer = experiment.frameMetricScorer ?? new FfmpegFrameMetricScorer(processRunner)
  }

  /** Resolve once per run; pass the same windows to admission, scoring and identity. */
  planTuningWindows(request: SampleWindowPlanRequest) {
    return planTuningWindows(request, this.experiment.tuningWindowPlanner)
  }

  /** Reuse the ordinary planner's window contract. Only decode the supplied
   * disjoint, predeclared candidate windows; audit windows are never probed. */
  async measureContentWindowFeatures(request: SampleWindowPlanRequest, candidates: readonly SampleWindow[]) {
    const binary = await this.environment.getFFmpegPath()
    const features: number[][] = []
    for (const window of candidates) {
      request.signal?.throwIfAborted()
      const output = await this.processRunner.run(binary, ['-v','error','-nostdin','-ss',String(window.startSeconds),
        '-noautorotate','-i',PathUtils.sanitizeAbsolutePath(request.inputPath),'-map','0:V:0','-an','-sn','-dn',
        '-vf','scale=160:-2,format=yuv420p,signalstats,metadata=print:file=-:direct=1',
        '-t',String(window.durationSeconds),'-frames:v','4','-fps_mode','passthrough','-f','null','-'],request.signal)
      const feature = parseContentWindowFeatures(output)
      if (!feature) return undefined
      features.push(feature)
    }
    return features
  }

  async describeSourceContent(request: SampleWindowPlanRequest, windows: readonly SampleWindow[]) {
    const features = await this.measureContentWindowFeatures(request, windows)
    return features && summarizeSourceContent(features, JSON.stringify([request.positions, request.windowSeconds]))
  }

  async planContentTuningWindows(request: SampleWindowPlanRequest, candidates: readonly SampleWindow[]) {
    const features = await this.measureContentWindowFeatures(request, candidates)
    if (!features) return { status: 'insufficient-source-features' as const, features: [], windows: undefined }
    const strata = stratifyContentPanel(features, request.positions.length, size=>randomInt(size))
    const selected = strata.map(row=>row.selected)
    const windows = await planTuningWindows(request,{plan:()=>selected.map(index=>candidates[index])})
    return {status:'stratified-content-panel' as const, features, selected, strata, windows,
      sourceContent:summarizeSourceContent(features,JSON.stringify(['stratified-content-panel-v1',request.positions,request.windowSeconds,candidates.length]))}
  }

  /** Admission and actual sample production use the same adapter. */
  async verifyEncoderFrameProduction(candidate: CandidateEncodingParameters, template: string[],
    inputPath: string, window: SampleWindow, signal: AbortSignal): Promise<void> {
    signal.throwIfAborted()
    const binary = await this.environment.getFFmpegPath()
    return this.sampleEncoder.verify({ binary, candidate, template, inputPath, window, signal })
  }

  private rememberProbe<T>(
    cache: Map<string, { value: Promise<T>; expiresAt: number }>,
    binary: string,
    value: Promise<T>,
  ): Promise<T> {
    cache.delete(binary)
    cache.set(binary, { value, expiresAt: Date.now() + MeasuredOptimizationService.PROBE_CACHE_TTL_MS })
    while (cache.size > MeasuredOptimizationService.MAX_PROBED_BINARIES) cache.delete(cache.keys().next().value!)
    return value
  }

  private metadataSignal(signal?: AbortSignal): AbortSignal {
    const timeout = AbortSignal.timeout(10_000)
    return signal ? AbortSignal.any([signal, timeout]) : timeout
  }

  private getFilterListing(binary: string, signal?: AbortSignal): Promise<string> {
    const cached = this.filterListings.get(binary)
    if (cached && cached.expiresAt > Date.now()) return cached.value
    const listing = this.processRunner.run(binary, ['-hide_banner', '-filters'], this.metadataSignal(signal)).catch(error => {
      if (this.filterListings.get(binary)?.value === listing) this.filterListings.delete(binary)
      throw error
    })
    return this.rememberProbe(this.filterListings, binary, listing)
  }

  async getMeasurementFingerprint(signal?: AbortSignal): Promise<string> {
    signal?.throwIfAborted()
    return this.fingerprintBinary(await this.environment.getFFmpegPath(), signal)
  }

  async getMeasurementToolEvidence(signal?: AbortSignal) {
    signal?.throwIfAborted()
    return this.measurementToolEvidence(await this.environment.getFFmpegPath(), signal)
  }

  private async fingerprintBinary(binary: string, signal?: AbortSignal): Promise<string> {
    return (await this.measurementToolEvidence(binary, signal)).fingerprint
  }

  private measurementToolEvidence(binary: string, signal?: AbortSignal) {
    const required = process.env.TOTALITY_FFMPEG_REQUIRED_VERSION
    const key = JSON.stringify([binary, required])
    const cached = this.measurementFingerprints.get(key)
    if (cached && cached.expiresAt > Date.now()) return cached.value

    const budget = this.metadataSignal(signal)
    const fingerprint = (async () => {
      const version = await this.processRunner.run(binary, ['-version'], budget)
      const ffmpegVersion = ffmpegVersionEvidence(version, required)
      const filterHelp = await this.frameMetricScorer.fingerprint(binary, budget)
      if (this.experiment.frameMetricScorer && !filterHelp.trim()) throw new Error('Experimental frame scorer requires an executable/configuration fingerprint')
      const encoderFingerprint = this.experiment.sampleEncoder ? await this.sampleEncoder.fingerprint(binary, budget) : undefined
      if (this.experiment.sampleEncoder && !encoderFingerprint?.trim()) throw new Error('Experimental sample encoder requires an executable/configuration fingerprint')
      return { ffmpegVersion, fingerprint: createHash('sha256').update(JSON.stringify({ version, filterHelp, models: [SDR_VMAF_V1_MODEL, SDR_VMAF_V1_4K_MODEL, HDR_VMAF_V1_MODEL, HDR_VMAF_V1_4K_MODEL, LEGACY_VMAF_MODEL], viewingGeometryVersion:1,cambiEncodingContract:'encoded-side-v1',referenceInputContract:'verified-native-clip-fd-v1', maximum: VMAF_MAXIMUM, colorDomain: 'automatic-vmaf-v1',
        ...(encoderFingerprint === undefined ? {} : { encoderFingerprint }),
        ...(this.experiment.frameMetricScorer ? { experimentalFrameScorer: true } : {}) })).digest('hex') }
    })().catch(error => {
      if (this.measurementFingerprints.get(key)?.value === fingerprint) this.measurementFingerprints.delete(key)
      throw error
    })
    return this.rememberProbe(this.measurementFingerprints, key, fingerprint)
  }

  private async inspectWindow(
    binary: string,
    filePath: string,
    window: SampleWindow,
    signal?: AbortSignal,
    videoFilter?: string,
    inputArgs: string[] = [],
    grainDiagnostic = false,
    strictFullDecode = false,
  ): Promise<SampleTimingEvidence & { durationSeconds: number; grainObservation?: { frameChecksums: string[]; observedAv1GrainSideDataRecords: number } }> {
    const filter = `trim=duration=${window.durationSeconds},setpts=PTS-STARTPTS,${videoFilter ? `${videoFilter},` : ''}showinfo`
    if (strictFullDecode && (window.startSeconds !== 0 || videoFilter || inputArgs.length || grainDiagnostic)) {
      throw new Error('Strict sample inspection requires an unfiltered encoded sample from its beginning')
    }
    // The untrimmed branch forces decoding through EOF, even when the
    // inspection branch has finished its bounded window.
    const assessment = createShowinfoInspection(filePath, grainDiagnostic)
    let streamed = false
    const output = await this.processRunner.run(binary, strictFullDecode ? [
      ...FFMPEG_PROGRESS_ARGS, '-hide_banner', '-v', 'info', '-xerror', '-threads', '1', '-i', PathUtils.sanitizeAbsolutePath(filePath),
      '-filter_complex', `[0:V:0]split=2[full][window];[window]${filter}[inspect]`,
      '-map', '[inspect]', '-fps_mode', 'passthrough', '-an', '-sn', '-dn', '-f', 'null', '-',
      '-map', '[full]', '-fps_mode', 'passthrough', '-an', '-sn', '-dn', '-f', 'null', '-',
    ] : [
      '-hide_banner', '-nostats', '-v', 'info', ...inputArgs,
      '-ss', String(window.startSeconds), '-i', PathUtils.sanitizeAbsolutePath(filePath),
      '-map', '0:V:0', '-vf', filter, '-fps_mode', 'passthrough',
      '-t', String(window.durationSeconds), '-an', '-sn', '-dn', '-f', 'null', '-',
    ], signal, undefined, chunk => { streamed = true; assessment.consume(chunk) }, strictFullDecode ? 'ffmpeg' : undefined)
    if (!streamed) assessment.consume(output)
    return assessment.finish()
  }

  /** A lossless clip is a scoring input only. Verify the native pixel sequence
   * independently of its container and require matching decoded timing/tags. */
  async prepareVerifiedReferenceClip(binary: string, source: string, file: string, window: SampleWindow,
    sourceTiming: SampleTimingEvidence, signal?: AbortSignal,
    onProgress?: MeasuredSampleRequest['onProgress'], representationFilter?: string): Promise<ReferenceInspection | false> {
    if (representationFilter !== undefined && representationFilter !== GRAIN_REMOVAL_FILTER)
      throw new Error('Only the canonical grain representation may prepare a transformed reference clip')
    const reject = async (reason: string) => {
      this.environment.log?.info('[MeasuredOptimization]', 'Reference clip equivalence unavailable', reason)
      await onProgress?.('Reference clip equivalence unavailable: ' + reason)
      return false as const
    }
    const trim = 'trim=duration=' + window.durationSeconds + ',setpts=PTS-STARTPTS'
    const hashes = async (input: string, startSeconds: number, prepared: boolean, format: string | undefined, inspect: boolean) => {
      const inspection = inspect ? createShowinfoInspection(input) : undefined
      const output = await this.processRunner.run(binary, [
        ...(inspect ? ['-hide_banner', '-nostats', '-v', 'info', '-xerror'] : ['-v', 'error']),
        '-ss', String(startSeconds), '-i', PathUtils.sanitizeAbsolutePath(input),
        '-noauto_conversion_filters', '-map', '0:V:0', '-vf', trim + (!prepared && representationFilter ? ',' + representationFilter : '') + (inspect ? ',showinfo' : ''), '-fps_mode', 'passthrough',
        '-c:v', 'rawvideo', '-threads', '1', ...(format ? ['-pix_fmt', format] : []),
        '-an', '-sn', '-dn', '-f', 'framehash', '-hash', 'sha256', '-',
      ], signal, undefined, inspection?.consume)
      const rows = output.split(/\r?\n/).filter(line => inspect ? /^\s*0,/.test(line) : line.trim() && !line.startsWith('#'))
      const digests = rows.map(line => /^\s*0,\s*-?\d+,\s*-?\d+,\s*\d+,\s*\d+,\s*([0-9a-f]{64})\s*$/i.exec(line)?.[1])
      return { inspection, digests: digests.length === sourceTiming.frames && digests.every(Boolean) ? digests : undefined }
    }
    // Observe the canonical transform independently before selecting the FFV1 layout.
    const wavelet = representationFilter ? await hashes(source, window.startSeconds, false, undefined, true) : undefined
    let transformed: ReferenceInspection | undefined
    if (wavelet) {
      try {
        transformed = wavelet.inspection!.finish()
        verifySampleFrameAlignment(sourceTiming, transformed, false, true)
      } catch (error) {
        return reject(getErrorMessage(error))
      }
    }
    const expected = transformed ?? sourceTiming
    const { pixelFormat, colorRange } = normalizeFfmpegPixelEvidence(expected.pixelFormat, expected.colorRange)
    if (!pixelFormat || !nativeOptimizationBitDepth(pixelFormat)) return reject('unsupported native pixel format')
    // FFV1 accepts the canonical planar layout, not FFmpeg's yuvj spelling.
    // Keep full-range sample values, and prove the decoded bytes below.
    const layoutFilter = fullRangePlanar420Filter(pixelFormat, colorRange)
    await this.processRunner.run(binary, buildMeasuredCandidateArgs([
      '-n', '-v', 'error', '-noauto_conversion_filters', '-i', '<input>', '-map', '0:V:0',
      '-fps_mode', 'passthrough', '-c:v', NATIVE_SCORING_REFERENCE_CODEC, '-threads', '1', '-pix_fmt', pixelFormat,
      ...((representationFilter || layoutFilter) ? ['-vf', [representationFilter, layoutFilter].filter(Boolean).join(','), ...(layoutFilter ? ['-color_range', 'pc'] : [])] : []), '<output>',
    ], source, file, window), signal)
    let actual: ReferenceInspection
    let preparedEvidence: Awaited<ReturnType<typeof hashes>>
    try {
      preparedEvidence = await hashes(file, 0, true, pixelFormat, true)
    } catch (error) {
      if (!isMediaDecodeFailure(error)) throw error
      return reject('prepared reference failed strict software decode')
    }
    try {
      actual = preparedEvidence.inspection!.finish()
      // Reuse the same narrow inferred-SDR range equivalence as candidate
      // scoring. The lossless reference must additionally retain native depth.
      verifyReferenceBoundScoredOutput(expected, actual, resolveOptimizationMetricBasis(expected))
      if (actual.pixelFormat !== pixelFormat) throw new Error('Reference clip changed native pixel format')
    } catch (error) {
      return reject(getErrorMessage(error))
    }
    const originalEvidence = wavelet ?? await hashes(source, window.startSeconds, false, layoutFilter ? undefined : pixelFormat, Boolean(layoutFilter))
    if (!wavelet && layoutFilter) {
      try {
        verifySampleFrameAlignment(expected, originalEvidence.inspection!.finish(), false, true)
      } catch (error) {
        return reject(getErrorMessage(error))
      }
    }
    const { digests: original } = originalEvidence
    const { digests: prepared } = preparedEvidence
    if (!original || !prepared) return reject('incomplete native frame SHA-256 evidence')
    if (!original.every((digest, index) => digest === prepared[index])) return reject('native frame SHA-256 mismatch')
    this.environment.log?.info('[MeasuredOptimization]', 'Verified reference clip native frame hashes', { frames: expected.frames, window })
    await onProgress?.('Verified reference clip native frame hashes')
    return transformed ?? actual
  }

  /** Only a proved native lossless artifact is eligible as an ordinary score input. */
  private async requireVerifiedReferenceClip(binary:string,source:string,file:string,window:SampleWindow,
    expected:SampleTimingEvidence,signal?:AbortSignal,onProgress?:MeasuredSampleRequest['onProgress'], representationFilter?: string):Promise<ReferenceInspection> {
    const inspection = await this.prepareVerifiedReferenceClip(binary,source,file,window,expected,signal,onProgress,representationFilter)
    if (!inspection)
      throw new Error('Verified native scoring reference unavailable; refusing unproved source scoring')
    return inspection
  }

  private async measureFrameMetrics(
    binary: string,
    distortedPath: string,
    referencePath: string,
    logPath: string,
    expectedFrames: number,
    window: SampleWindow,
    signal?: AbortSignal,
    frameLimit?: number,
    distortedStartSeconds?: number,
    referenceFilter?: string,
    referenceInputArgs: string[] = [],
    metric: VmafScoringOptions = { model: VMAF_MODEL_VERSION },
    distortedInputArgs: readonly string[] = [],
    distortedFilter?: string,
  ): Promise<{ vmafScores: number[]; cambiScores: number[] }> {
    const { vmafScores, cambiScores } = await this.frameMetricScorer.score({
      binary, distortedPath, referencePath, logPath, expectedFrames, window, signal, frameLimit,
      distortedStartSeconds, referenceFilter, referenceInputArgs, metric, distortedInputArgs, distortedFilter,
    })
    return this.validateFrameScores({ vmafScores, cambiScores }, expectedFrames)
  }

  private validateFrameScores({ vmafScores, cambiScores }: Awaited<ReturnType<FrameMetricScorer['score']>>, expectedFrames: number) {
    if (vmafScores.length !== expectedFrames) throw new Error(`VMAF scored ${vmafScores.length} of ${expectedFrames} source frames`)
    if (cambiScores.length !== expectedFrames ||
        vmafScores.some(score => !Number.isFinite(score) || score < 0 || score > VMAF_MAXIMUM) ||
        cambiScores.some(score => !Number.isFinite(score) || score < 0)) {
      throw new Error('Measured frame scores are incomplete or outside the model range')
    }
    return { vmafScores, cambiScores }
  }

  /** Calibration only: the two models never share acceptance thresholds. */
  async compareSdrVmafModels(binary: string, reference: string, distorted: string, directory: string, start: number, signal?: AbortSignal) {
    const window = { startSeconds: start, durationSeconds: 1 }
    const source = await this.inspectWindow(binary, reference, window, signal)
    const sample = await this.inspectWindow(binary, distorted, window, signal)
    verifySampleFrameAlignment(source, sample)
    for (const video of [source, sample]) assertSdrV1Domain(video)
    const scores = []
    const modelV1 = SDR_VMAF_V1_MODEL_VERSION
    for (const model of [VMAF_MODEL_VERSION, modelV1] as const) {
      const logPath = path.join(directory, model + '.json')
      const { vmafScores, cambiScores } = await this.measureFrameMetrics(
        binary, distorted, reference, logPath, source.frames, window, signal, undefined, start, undefined, [],
        { ...(model===modelV1?fullWindowScorer(resolveOptimizationMetricBasis(source),source,sample):{model}), threads: 1 },
      )
      scores.push({ model, ...summarizeFrameScores(vmafScores, cambiScores) })
    }
    return { frames: source.frames, width: source.width, height: source.height, startSeconds: start, durationSeconds: window.durationSeconds, scores, acceptanceEvaluated: false }
  }

  private async measureNativeResidual(
    binary: string, file: string, window: SampleWindow, timing: SampleTimingEvidence,
    leftArgs: string[], rightArgs: string[], rightFilter?: string, signal?: AbortSignal,
  ) {
    const bitDepth = nativeOptimizationBitDepth(timing.pixelFormat)
    if (!bitDepth) throw new Error('Residual measurement requires native 8/10-bit 4:2:0')
    const layoutFilter = fullRangePlanar420Filter(timing.pixelFormat, timing.colorRange)
    const prefix = `trim=duration=${window.durationSeconds},settb=AVTB,setpts=N,${layoutFilter ? layoutFilter + ',' : ''}`
    const graph = `[0:V:0]${prefix}format=pix_fmts=${timing.pixelFormat}[a];[1:V:0]${prefix}${rightFilter ? rightFilter + ',' : ''}format=pix_fmts=${timing.pixelFormat}[b];[a][b]psnr=shortest=1:repeatlast=0,metadata=print:file=-:direct=1`
    const input = (args: string[]) => [...args, '-ss', String(window.startSeconds), '-noautorotate', '-i', PathUtils.sanitizeAbsolutePath(file)]
    const output = await this.processRunner.run(binary, [
      '-v', 'error', ...input(leftArgs), ...input(rightArgs), '-noauto_conversion_filters',
      '-filter_complex', graph, '-fps_mode', 'passthrough', '-an', '-sn', '-f', 'null', '-',
    ], signal)
    signal?.throwIfAborted()
    return parseNativeResidualMse(output, timing.frames, bitDepth)
  }

  private async inspectNativeAv1Synthesis(binary: string, file: string, window: SampleWindow,
    output: SampleTimingEvidence, signal?: AbortSignal): Promise<Av1SynthesisEvidence> {
    try {
      const displayed = await this.inspectWindow(binary, file, window, signal, undefined, AV1_DISPLAYED_ARGS, true)
      verifySampleFrameAlignment(output, displayed)
      const base = await this.inspectWindow(binary, file, window, signal, undefined, AV1_BASE_ARGS, true)
      return { status: 'measured', ...compareAv1DecodedGrain(displayed, base) }
    } catch (error) {
      signal?.throwIfAborted()
      if (error instanceof MediaProcessExitError && error.code !== null &&
          /(?:unknown decoder|decoder not found).*libdav1d|libdav1d.*(?:decoder not found|not available)/i.test(error.stderr)) {
        return { status: 'unavailable', reason: 'decoder-unavailable' }
      }
      throw error
    }
  }

  /** Multi-scene grain diagnostics share the completed-output disjoint window planner.
   * Per-scene P5 is retained rather than incorrectly averaging percentiles. */
  async assessGrainWindows(binary: string, reference: string, distorted: string, directory: string,
    durationMs: number, signal?: AbortSignal, av1 = true,
    positions: readonly number[] = APP_CONFIG.transcoding.samplePositions) {
    const { windows, windowCoverage } = planDisjointAssessmentWindows(durationMs, positions, APP_CONFIG.transcoding.searchSampleDurationSeconds)
    const scenes: Array<Awaited<ReturnType<MeasuredOptimizationService['compareGrainVmaf']>>> = []
    for (const window of windows) {
      signal?.throwIfAborted()
      scenes.push(await this.compareGrainVmaf(binary, reference, distorted, directory,
        window.startSeconds, signal, av1, window.durationSeconds))
    }
    const frames = scenes.reduce((sum, scene) => sum + scene.frames, 0)
    const scores = scenes[0].scores.map(({ comparison }) => {
      const rows = scenes.map(scene => {
        const score = scene.scores.find(row => row.comparison === comparison)
        if (!score) throw new Error('Grain diagnostic comparison changed across windows')
        return { ...score, frames: scene.frames }
      })
      return { comparison, vmafMean: rows.reduce((sum, row) => sum + row.vmafMean * row.frames, 0) / frames,
        worstWindowVmafP5: Math.min(...rows.map(row => row.vmafP5)),
        cambiMean: rows.reduce((sum, row) => sum + row.cambiMean * row.frames, 0) / frames }
    })
    return { evidenceKind: 'multi-scene-grain-vmaf-diagnostic' as const, model: SDR_VMAF_V1_MODEL,
      structuralFilter: GRAIN_REMOVAL_FILTER, windows: scenes, windowCoverage, sampleCount: scenes.length, frames,
      scores, acceptanceEvaluated: false as const, matchedGrain: false as const, grainSimilarityEvaluated: false as const }
  }

  /** Research-only grain assessment. Symmetric denoising measures structure;
   * native residuals are separate evidence. Neither certifies perceptual grain fidelity. */
  async compareGrainVmaf(binary: string, reference: string, distorted: string, directory: string, start: number, signal?: AbortSignal, av1 = true, durationSeconds = APP_CONFIG.transcoding.searchSampleDurationSeconds) {
    if (!Number.isFinite(start) || start < 0 || !Number.isFinite(durationSeconds) || durationSeconds <= 0) throw new Error('Grain assessment requires a finite non-negative start and positive duration')
    signal?.throwIfAborted()
    requireFfmpegFilters(await this.getFilterListing(binary, signal), [...this.frameMetricScorer.requiredFilters, GRAIN_REMOVAL_FILTER_NAME, 'psnr', 'metadata'])
    const window = { startSeconds: start, durationSeconds }
    const original = await this.inspectWindow(binary, reference, window, signal)
    const denoised = await this.inspectWindow(binary, reference, window, signal, GRAIN_REMOVAL_FILTER)
    const displayedArgs = av1 ? AV1_DISPLAYED_ARGS : []
    const baseArgs = AV1_BASE_ARGS
    const displayed = await this.inspectWindow(binary, distorted, window, signal, undefined, displayedArgs, av1)
    const base = av1 ? await this.inspectWindow(binary, distorted, window, signal, undefined, baseArgs, true) : undefined
    const filtered = await this.inspectWindow(binary, distorted, window, signal, GRAIN_REMOVAL_FILTER, displayedArgs)
    const metricBasis = resolveOptimizationMetricBasis(original)
    for (const video of [denoised, displayed, filtered, ...(base ? [base] : [])]) {
      if (resolveOptimizationMetricBasis(video).model !== metricBasis.model) throw new Error('Grain assessment requires one SDR VMAF v1 scoring domain')
    }
    const scorer = { ...fullWindowScorer(metricBasis, original, displayed), threads: 1 as const }
    verifySampleFrameAlignment(original, denoised)
    verifySampleFrameAlignment(original, displayed, true)
    verifySampleFrameAlignment(displayed, filtered)
    verifySampleFrameAlignment(denoised, filtered, true)
    const grainEvidence = base ? compareAv1DecodedGrain(displayed, base) : undefined
    const comparisons = [
      { kind: 'displayed-vs-original', inputArgs: displayedArgs, referenceFilter: undefined, distortedFilter: undefined },
      { kind: 'displayed-vs-denoised-reference', inputArgs: displayedArgs, referenceFilter: GRAIN_REMOVAL_FILTER, distortedFilter: undefined },
      ...(base ? [{ kind: 'grain-disabled-vs-denoised-reference', inputArgs: baseArgs, referenceFilter: GRAIN_REMOVAL_FILTER, distortedFilter: undefined }] : []),
      { kind: 'denoised-vs-denoised', inputArgs: displayedArgs, referenceFilter: GRAIN_REMOVAL_FILTER, distortedFilter: GRAIN_REMOVAL_FILTER },
    ]
    const scores = []
    for (const comparison of comparisons) {
      signal?.throwIfAborted()
      const logPath = path.join(directory, 'grain-' + comparison.kind + '.json')
      try {
        const { vmafScores, cambiScores } = await this.measureFrameMetrics(binary, distorted, reference, logPath,
          original.frames, window, signal, undefined, start, comparison.referenceFilter, [],
          scorer, comparison.inputArgs, comparison.distortedFilter)
        scores.push({ comparison: comparison.kind, ...summarizeFrameScores(vmafScores, cambiScores) })
      } finally {
        await fs.rm(logPath, { force: true })
      }
    }
    const residualEnergy = {
      estimator: 'ffmpeg-psnr-native-plane-mse' as const,
      sourceRemoved: await this.measureNativeResidual(binary, reference, window, original, [], [], GRAIN_REMOVAL_FILTER, signal),
      ...(base ? {
        synthesized: await this.measureNativeResidual(binary, distorted, window, displayed, displayedArgs, baseArgs, undefined, signal),
        baseRemoved: await this.measureNativeResidual(binary, distorted, window, base, baseArgs, baseArgs, GRAIN_REMOVAL_FILTER, signal),
      } : {}),
      displayedRemoved: await this.measureNativeResidual(binary, distorted, window, displayed, displayedArgs, displayedArgs, GRAIN_REMOVAL_FILTER, signal),
    }
    return { evidenceKind: av1 ? 'av1-grain-vmaf-diagnostic' : 'grain-vmaf-diagnostic', model: metricBasis.model, metricBasis, scorer,
      ...(av1 ? { decoder: 'libdav1d' } : {}), residualEnergy,
      referenceFilter: GRAIN_REMOVAL_FILTER, structuralFilter: GRAIN_REMOVAL_FILTER,
      frames: original.frames, startSeconds: start, durationSeconds: window.durationSeconds,
      width: original.width, height: original.height, scores, grainEvidence, acceptanceEvaluated: false as const,
      matchedGrain: false as const, grainSimilarityEvaluated: false as const }
  }

  /** HDR10 diagnostic only. Upstream model owns PQ/BT.2020/ICtCp 16-bit conversion; no SDR fallback. */
  async measureHdrVmaf(binary: string, reference: string, distorted: string, directory: string, start: number, signal?: AbortSignal, removeGrain = false) {
    if (!Number.isFinite(start) || start < 0) throw new Error('HDR VMAF requires a non-negative finite sample start')
    const window = { startSeconds: start, durationSeconds: 1 }
    const source = await this.inspectWindow(binary, reference, window, signal)
    const sample = await this.inspectWindow(binary, distorted, window, signal)
    const referenceFilter = removeGrain ? GRAIN_REMOVAL_FILTER : undefined
    if (removeGrain) {
      if (source.pixelFormat !== 'yuv420p10le' || sample.pixelFormat !== 'yuv420p10le') {
        throw new Error('HDR grain reduction diagnostic requires native 10-bit 4:2:0')
      }
      requireFfmpegFilters(await this.getFilterListing(binary, signal), [GRAIN_REMOVAL_FILTER_NAME])
    }
    const transformed = removeGrain
      ? await this.inspectWindow(binary, reference, window, signal, referenceFilter)
      : source
    for (const video of [source, sample, transformed]) {
      try {
        if (video.colorTransfer !== 'smpte2084' || video.colorPrimaries !== 'bt2020' || video.colorSpace !== 'bt2020nc' ||
            !/^yuv420p(?:10|12|16)le$/.test(video.pixelFormat ?? '') || !['tv', 'pc'].includes(video.colorRange ?? '')) throw new Error('Non-HDR domain')
      } catch (error) {
        throw new Error('HDR VMAF requires fully tagged HDR10 PQ/BT.2020 inputs with explicit range and at least 10-bit 4:2:0', { cause: error })
      }
    }
    verifySampleFrameAlignment(source, sample)
    if (removeGrain) verifySampleFrameAlignment(source, transformed)
    const {model,geometry}=scoringViewingGeometry(source.width!,source.height!,source.sampleAspectRatio,'hdr10')
    const metricBasis={model,viewingGeometry:geometry,domain:'hdr10',vmafMaximum:100,qualityContract:'uncalibrated',colorEvidence:'embedded',rangeEvidence:'embedded'} as const
    const logPath = path.join(directory, metricBasis.model + '.json')
    try {
      const { vmafScores, cambiScores } = await this.measureFrameMetrics(
        binary, distorted, reference, logPath, source.frames, window, signal, undefined, start, referenceFilter, [],
        { ...fullWindowScorer(metricBasis, source, sample), threads: 1 },
      )
      return {
        model: metricBasis.model, vmafMaximum: VMAF_MAXIMUM, preprocessing: 'native-pq-bt2020-ictcp-16bit' as const,
        ...(referenceFilter ? { referenceFilter, grainPolicy: 'remove' as const } : {}),
        width: source.width, height: source.height, frames: source.frames, startSeconds: start, durationSeconds: window.durationSeconds,
        ...summarizeFrameScores(vmafScores, cambiScores), acceptanceEvaluated: false as const,
      }
    } finally {
      await fs.rm(logPath, { force: true })
    }
  }

  /** Read-only, independently selected completed-output measurements. A score is
   * evidence, not a calibrated publication contract or proof of grain fidelity. */
  async assessOutputQuality(request: OutputQualityVerificationRequest, sampleDurationSeconds = APP_CONFIG.transcoding.sampleDurationSeconds, structural = false) {
    const { assessment,vmaf,cambi,windows,structuralWindows }=await this.assessCompletedOutput(request,sampleDurationSeconds,structural,true)
    return {...assessment,...summarizeFrameScores(vmaf,cambi),windows,...(structural?{structuralWindows}:{})}
  }

  /** Research callers that use only symmetric denoised quality must not score raw video twice. */
  async assessStructuralOutputQuality(request: OutputQualityVerificationRequest, sampleDurationSeconds: number) {
    return (await this.assessCompletedOutput(request,sampleDurationSeconds,true,false)).assessment
  }

  private async assessCompletedOutput(request: OutputQualityVerificationRequest, sampleDurationSeconds: number, structural: boolean, raw: boolean) {
    if (structural && (request.referenceFilter || request.referenceInputArgs?.length)) throw new Error('Structural verification requires an untransformed source')
    if(request.referenceInputArgs?.length)throw new Error('Native output verification requires unmodified source decoder inputs')
    request.signal?.throwIfAborted()
    const binary = await this.environment.getFFmpegPath()
    requireFfmpegFilters(await this.getFilterListing(binary, request.signal), [
      ...this.frameMetricScorer.requiredFilters, ...(structural || request.referenceFilter?.includes(GRAIN_REMOVAL_FILTER_NAME) ? [GRAIN_REMOVAL_FILTER_NAME] : []),
      ...(request.referenceFilter?.includes('libplacebo') ? ['libplacebo'] : []),
    ])
    const positions = request.samplePositions ?? APP_CONFIG.transcoding.samplePositions
    const { windows, windowCoverage } = planDisjointAssessmentWindows(request.durationMs, positions, sampleDurationSeconds)
    const vmaf: number[] = [], cambi: number[] = []
    const evidence = []
    const structuralWindows: Array<{ frames: number } & QualityScores> = []
    const structuralScores: number[] = []
    let alignedFrames=0
    let basis: OptimizationMetricBasis | undefined
    // A private child directory avoids deleting or overwriting caller-owned logs.
    await fs.mkdir(request.outputDirectory, { recursive: true })
    const directory = await fs.mkdtemp(path.join(request.outputDirectory, 'output-assessment-'))
    let terminationUnconfirmed = false
    try {
      for (const [index, window] of windows.entries()) {
        request.signal?.throwIfAborted()
        await request.onProgress?.(`Assessing completed output window ${index + 1} of ${windows.length}`)
        const nativeReference = await this.inspectWindow(binary, request.sourcePath, window, request.signal)
        const referenceClip=path.join(directory,`reference-${index}.mkv`)
        await this.requireVerifiedReferenceClip(binary,request.sourcePath,referenceClip,window,nativeReference,request.signal,request.onProgress)
        const reference = request.referenceFilter ? await this.inspectWindow(binary, request.sourcePath, window, request.signal, request.referenceFilter, request.referenceInputArgs) : nativeReference
        const output = await this.inspectWindow(binary, request.outputPath, window, request.signal)
        const current = resolveOptimizationMetricBasis(reference)
        const allowSdrBitDepthChange = current.domain === 'sdr' && (!request.referenceFilter || request.referenceFilter === GRAIN_REMOVAL_FILTER)
        verifyReferenceBoundScoredOutput(reference, output, current, allowSdrBitDepthChange)
        if (basis && JSON.stringify(basis) !== JSON.stringify(current)) {
          throw new Error('Final output windows do not share one reference metric basis')
        }
        basis = current
        alignedFrames+=reference.frames
        const scoreWindow={startSeconds:0,durationSeconds:window.durationSeconds}
        const distortedPath=request.trustedStagedOutput?request.outputPath:path.join(directory,`distorted-${index}.mkv`)
        if(!request.trustedStagedOutput)await this.requireVerifiedReferenceClip(binary,request.outputPath,distortedPath,window,output,request.signal,request.onProgress)
        const distortedStart=request.trustedStagedOutput?window.startSeconds:0
        if(raw){
          const scores = await this.measureFrameMetrics(binary, distortedPath, referenceClip, path.join(directory, `window-${index}.json`),
            reference.frames, scoreWindow, request.signal, undefined, distortedStart, request.referenceFilter, [],
            fullWindowScorer(current, reference, output))
          if (scores.vmafScores.length !== reference.frames || scores.cambiScores.length !== reference.frames) {
            throw new Error('Completed-output assessment requires one score per aligned frame')
          }
          // A full-length window can exceed JavaScript's call-argument limit.
          for (const score of scores.vmafScores) vmaf.push(score)
          for (const score of scores.cambiScores) cambi.push(score)
          evidence.push({ ...window, frames: reference.frames, ...summarizeFrameScores(scores.vmafScores, scores.cambiScores) })
        }
        if (structural) {
          const filtered = await this.measureFrameMetrics(binary, distortedPath, referenceClip, path.join(directory, `structural-${index}.json`),
            reference.frames, scoreWindow, request.signal, undefined, distortedStart, GRAIN_REMOVAL_FILTER, [],
            fullWindowScorer(current, reference, output), [], GRAIN_REMOVAL_FILTER)
          if(filtered.vmafScores.length!==reference.frames||filtered.cambiScores.length!==reference.frames)
            throw new Error('Structural output assessment requires one score per aligned frame')
          for (const score of filtered.vmafScores) structuralScores.push(score)
          structuralWindows.push({ frames: reference.frames, ...summarizeFrameScores(filtered.vmafScores, filtered.cambiScores) })
        }
        await fs.rm(referenceClip,{force:true})
        if(!request.trustedStagedOutput)await fs.rm(distortedPath,{force:true})
      }
      const pooledStructuralVmaf=structural&&structuralScores.length===alignedFrames&&alignedFrames>0
        ? summarizePooledStructuralScores(structuralScores):undefined
      return {vmaf,cambi,windows:evidence,structuralWindows,assessment:{
        evidenceKind:'completed-output-assessment' as const,metricBasis:basis!,referenceFilter:request.referenceFilter,
        sampleCount:windows.length,frameCount:alignedFrames,...(structural?{pooledStructuralVmaf}:{}),
        measurementFingerprint:await this.getMeasurementFingerprint(request.signal),acceptanceEvaluated:false as const,
        publicationQualified:false as const,windowCoverage}}
    } catch (error) {
      terminationUnconfirmed = error instanceof OptimStreamTerminationError
      throw error
    } finally { if (!terminationUnconfirmed) await fs.rm(directory, { recursive: true, force: true }) }
  }

  async verifyOutputQuality(request: OutputQualityVerificationRequest): Promise<OutputQualityVerificationResult> {
    request.signal?.throwIfAborted()
    const approved = request.approvedFinalist
    if (!approved?.plan.independent || !approved.plan.windows.length ||
        approved.measurement.incompleteMeasurement || approved.measurement.qualityRejectedReason ||
        approved.measurement.playbackBlockers?.length ||
        !approved.measurement.metricBasis || !isNativeVmafModel(approved.measurement.metricBasis?.model) ||
        ![approved.measurement.vmafMean, approved.measurement.vmafP5].every(v => Number.isFinite(v) && v >= 0 && v <= 100) ||
        !Number.isFinite(approved.measurement.cambiMean) || approved.measurement.cambiMean < 0) {
      throw new Error('Missing complete independent approved native finalist; refusing output activation')
    }
    const duration = approved.plan.windows[0].durationSeconds
    const expected = planMeasuredSampleWindows(request.durationMs, approved.plan.positions, duration)
    if (JSON.stringify(expected) !== JSON.stringify(approved.plan.windows) ||
        !independentValidationPlan({ planMeasuredSampleWindows }, request.durationMs, approved.plan.positions, duration, []).independent) {
      throw new Error('Approved finalist window plan is inconsistent')
    }
    const approvedStructural = structuralVmafForRanking(approved.measurement)
    const matchedRequest = { ...request, samplePositions: approved.plan.positions }
    const approvedPooled=approved.measurement.pooledStructuralVmaf
    const matched = approvedStructural || approvedPooled
      ? await this.assessOutputQuality(matchedRequest, duration, true)
      : await this.assessOutputQuality(matchedRequest, duration)
    const delta = qualityScoreDelta(matched, approved.measurement)
    const metricContractMatches = sameOptimizationMetricContract(approved.measurement.metricBasis, matched.metricBasis)
    const matchedPooled = matched.pooledStructuralVmaf
    const pooledStatus = approvedPooled && metricContractMatches ? comparePooledStructuralOutput(approvedPooled, matchedPooled) : 'unavailable'
    const aligned = metricContractMatches && approved.measurement.qualityWindows?.length === expected.length &&
      matched.windows.length === expected.length && expected.every((window, i) => {
        const before = approved.measurement.qualityWindows![i], after = matched.windows[i]
        return [before, after].every(row => row.startSeconds === window.startSeconds && row.durationSeconds === window.durationSeconds) &&
          before.frames === after.frames && after.frames > 0
      }) && matched.windows.reduce((sum, window) => sum + window.frames, 0) === matched.frameCount
    const matchedEvidence: MatchedOutputAuditEvidence | undefined = aligned ? {
      metricBasis: matched.metricBasis,
      windows: matched.windows.map(({startSeconds,durationSeconds,frames})=>({startSeconds,durationSeconds,frames})),
      primary: { frames: matched.frameCount, approvedMean: approved.measurement.vmafMean,
        approvedP5: approved.measurement.vmafP5, outputMean: matched.vmafMean, outputP5: matched.vmafP5 },
      ...(approvedPooled && matchedPooled && pooledStatus !== 'unavailable' ? {
        pooledDenoised: { frames: matchedPooled.frames, approvedMean: approvedPooled.vmafMean,
          approvedP5: approvedPooled.vmafP5, outputMean: matchedPooled.vmafMean, outputP5: matchedPooled.vmafP5 },
      } : {}),
    } : undefined
    const pooledDetail = approvedPooled && matchedPooled && pooledStatus !== 'unavailable'
      ? `pooled denoised VMAF mean ${(matchedPooled.vmafMean - approvedPooled.vmafMean).toPrecision(4)}, P5 ${(matchedPooled.vmafP5 - approvedPooled.vmafP5).toPrecision(4)}`
      : approvedPooled ? 'comparable pooled denoised VMAF unavailable' : undefined
    const calibrated = request.calibratedOutput
    if (calibrated) {
      const signedScore = (v: number) => Number.isFinite(v) && v >= 0 && v <= VMAF_MAXIMUM
      if (!matchedEvidence?.pooledDenoised || !approvedPooled || !/^[a-f0-9]{64}$/.test(calibrated.fingerprint) ||
          calibrated.widths.length !== 4 || calibrated.floors.length !== 4 ||
          !calibrated.widths.every(signedScore) || !calibrated.floors.every(signedScore) ||
          !Number.isSafeInteger(calibrated.sourceFrames) || calibrated.sourceFrames < 1 ||
          calibrated.sourceFrames !== calibrated.outputFrames) {
        throw new CalibratedOutputQualityIncompleteError('Calibrated output requires aligned primary and denoised quality and complete frame counts')
      }
      const axes = ['primaryMean', 'primaryP5', 'denoisedMean', 'denoisedP5']
      const predicted = [approved.measurement.vmafMean, approved.measurement.vmafP5, approvedPooled.vmafMean, approvedPooled.vmafP5]
      const lowerBounds = predicted.map((score, i) => Math.max(0, score - calibrated.widths[i]))
      if (lowerBounds.some((score,i) => !signedScore(score) || score < calibrated.floors[i]))
        throw new CalibratedOutputQualityIncompleteError('Approved sample cannot support the calibrated whole-file quality policy')
      const whole = await this.assessOutputQuality({ ...request, samplePositions: [.5] }, request.durationMs / 1000, true)
      const pooled = whole.pooledStructuralVmaf
      if (!pooled || !sameOptimizationMetricContract(approved.measurement.metricBasis, whole.metricBasis) ||
          whole.frameCount !== calibrated.sourceFrames || pooled.frames !== calibrated.sourceFrames)
        throw new CalibratedOutputQualityIncompleteError('Calibrated output verification requires all aligned frames under the original score contract')
      const observed = [whole.vmafMean, whole.vmafP5, pooled.vmafMean, pooled.vmafP5]
      if(!observed.every(signedScore))
        throw new CalibratedOutputQualityIncompleteError('Calibrated output verification returned invalid quality values')
      const missed = axes.filter((_,i) => !signedScore(observed[i]) || observed[i] < lowerBounds[i])
      if (missed.length)
        throw new FullOutputQualityRegressionError(`Completed output fell below calibrated whole-file quality on ${missed.join(', ')}`, 'primary', matchedEvidence,
          {fingerprint:calibrated.fingerprint,frames:whole.frameCount,lowerBounds,observed},
          completedOutputQualityObservation({...whole,outputAssessment:outputAssessmentGeometry(whole,'all-aligned-frames')}))
      return {
        vmafModel:whole.metricBasis.model,vmafMaximum:VMAF_MAXIMUM,vmafMean:whole.vmafMean,vmafP5:whole.vmafP5,
        cambiMean:whole.cambiMean,sampleCount:whole.sampleCount,frameCount:whole.frameCount,
        pooledStructuralVmaf:pooled,matchedAuditEvidence:matchedEvidence,outputAssessment:outputAssessmentGeometry(whole,'all-aligned-frames'),
        comparison:'calibrated-full-file-quality',calibratedComparison:{fingerprint:calibrated.fingerprint,axes,lowerBounds,observed}
      }
    }
    // The approved native VMAF v1 model already integrates CAMBI; keep the
    // standalone score in diagnostics, not as an additional output gate.
    const failures = [ ...(!metricContractMatches ? ['scoring contract mismatch'] : []) ]
    if (failures.length) {
      const diagnostics = matched.windows.map(output => {
        const reference = approved.measurement.qualityWindows?.find(window =>
          window.startSeconds === output.startSeconds && window.durationSeconds === output.durationSeconds)
        return {
          output,
          ...(reference ? { approved: reference } : {}),
          ...(reference?.frames === output.frames ? { delta: qualityScoreDelta(output, reference) } : {}),
        }
      })
      this.environment.log?.error('[MeasuredOptimization]', 'Matched finalist quality rejected', {
        failures, delta, windows: diagnostics, pooledDetail,
        approvedMetricBasis: approved.measurement.metricBasis, outputMetricBasis: matched.metricBasis,
      })
      const primaryDetail = `primary VMAF mean ${delta.vmafMean.toPrecision(4)}, VMAF P5 ${delta.vmafP5.toPrecision(4)}, CAMBI mean ${delta.cambiMean.toPrecision(4)}`
      const detail = pooledDetail ? `${primaryDetail}; ${pooledDetail}` : primaryDetail
      const message = `Completed output regresses against approved finalist on matched scenes (${failures.join(', ')}; output minus finalist: ${detail}); refusing output activation`
      if (!metricContractMatches) throw new Error(message)
      throw new FullOutputQualityRegressionError(message, 'primary', matchedEvidence)
    }
    const reviewPolicy = optimizationQualityReviewPolicyFor(matched.metricBasis.model)
    const review = (meanDelta: number, p5Delta: number) => ({
      meanDelta, p5Delta,
      meanBand: uncalibratedQualityReviewBand(meanDelta, reviewPolicy?.bands),
      p5Band: uncalibratedQualityReviewBand(p5Delta, reviewPolicy?.bands),
    })
    const primaryReview = review(delta.vmafMean, delta.vmafP5)
    let structuralReview: ReturnType<typeof review> | undefined
    if (approvedStructural) {
      const windows = matched.structuralWindows
      const original = approved.measurement.grainDiagnostics!
      if (!windows || windows.length !== original.length || windows.length !== approved.plan.windows.length) {
        throw new Error('Missing matched structural quality evidence')
      }
      const structural = structuralVmafForRanking({ ...approved.measurement,
        grainDiagnostics: original.map((window, index) => ({ ...window, structural: windows[index] })),
      })
      if (!structural || structural.plan !== approvedStructural.plan) throw new Error('Matched structural quality evidence differs from the approved frame plan')
      structuralReview = review(structural.mean - approvedStructural.mean, structural.worstSceneP5 - approvedStructural.worstSceneP5)
      if (structuralReview.meanBand === 'inspect-scenes' || structuralReview.p5Band === 'inspect-scenes')
        this.environment.log?.error('[MeasuredOptimization]', 'Matched finalist structural quality requires scene review', { approved: approvedStructural, output: structural, qualityReview: structuralReview })
    }
    if(approvedPooled){
      if(pooledStatus==='unavailable')throw new Error('Missing aligned pooled structural output quality evidence')
      if(pooledStatus==='review')this.environment.log?.error('[MeasuredOptimization]', 'Matched finalist pooled quality requires scene review', { pooledDetail, approved: approvedPooled, output: matchedPooled })
    }
    const positions = request.samplePositions ?? COMPLETED_OUTPUT_VALIDATION_POSITIONS
    const plan = independentValidationPlan({ planMeasuredSampleWindows }, request.durationMs, positions,
      APP_CONFIG.transcoding.sampleDurationSeconds, approved.plan.windows.map((window,i)=>({ ...window, label: 'finalist-'+i })))
    if (!plan.independent) throw new Error('Additional output verification windows overlap approved finalist')
    const extra = approvedPooled?
      await this.assessOutputQuality({ ...request, samplePositions: positions },APP_CONFIG.transcoding.sampleDurationSeconds,true):
      await this.assessOutputQuality({ ...request, samplePositions: positions })
    if(approvedPooled&&!extra.pooledStructuralVmaf)throw new Error('Missing pooled structural quality on additional output windows')
    if (!sameOptimizationMetricContract(approved.measurement.metricBasis, extra.metricBasis))
      throw new Error('Additional output verification changed metric basis')
    return { vmafModel: extra.metricBasis.model, vmafMaximum: VMAF_MAXIMUM,
      vmafMean: extra.vmafMean, vmafP5: extra.vmafP5, cambiMean: extra.cambiMean,
      sampleCount: extra.sampleCount, frameCount: extra.frameCount,
      ...(extra.pooledStructuralVmaf?{pooledStructuralVmaf:extra.pooledStructuralVmaf}:{}),
      matchedFinalist: { vmafMean: matched.vmafMean, vmafP5: matched.vmafP5, cambiMean: matched.cambiMean,
        sampleCount: matched.sampleCount, frameCount: matched.frameCount,
        ...(matched.pooledStructuralVmaf?{pooledStructuralVmaf:matched.pooledStructuralVmaf}:{}) },
      ...(matchedEvidence?{matchedAuditEvidence:matchedEvidence}:{}),
      outputAssessment:outputAssessmentGeometry(extra,'held-out-windows'),
      comparison: 'observed-output-quality-review',
      qualityReview: { ...(reviewPolicy ? { policyVersion: reviewPolicy.version } : {}),
        primary: primaryReview, ...(structuralReview ? { structural: structuralReview } : {}) } }
  }

  async measure(request: MeasuredSampleRequest): Promise<MeasuredSampleResult> {
    request.signal?.throwIfAborted()
    const binary = await this.environment.getFFmpegPath()
    let tuningStageTimings: import('./OptimizationEngine').OptimizationStageTiming[] | undefined
    const recordStageTiming = (receipt: import('./OptimizationEngine').OptimizationStageTiming) => {
      tuningStageTimings?.push(receipt)
      request.onStageTiming?.(receipt)
    }
    const stageTiming = request.tuningWindows || request.onStageTiming ? recordStageTiming : undefined
    const stage = async <T>(kind: import('./OptimizationEngine').OptimizationMeasurementStage,
      gpuId: string | undefined, work: () => Promise<T>): Promise<T> => {
      if (request.stageScheduler) return request.stageScheduler.runStage(kind, gpuId, request.signal, work, stageTiming)
      if (!stageTiming) return work()
      const started = performance.now()
      let status: import('./OptimizationEngine').OptimizationStageTiming['status'] = 'failed'
      try {
        request.signal?.throwIfAborted()
        const value = await work()
        status = 'completed'
        return value
      } catch (error) {
        if (request.signal?.aborted && error === request.signal.reason) status = 'cancelled'
        throw error
      } finally {
        stageTiming({stage:kind,gpuId,queueMs:0,serviceMs:performance.now()-started,
          peakStages:1,peakScores:kind==='score'?1:0,status})
      }
    }
    const legacyAudit = request.metricMode === 'legacy-audit'
    let metricBasis: OptimizationMetricBasis | undefined
    const establishReferenceBasis = (source: SampleTimingEvidence, reference: SampleTimingEvidence) => {
      if (legacyAudit) { assertLegacySdrQualityBasis(source, reference); metricBasis = LEGACY_VMAF_AUDIT; return }
      const native = resolveOptimizationMetricBasis(source)
      const observed = resolveOptimizationMetricBasis(reference)
      if (native.model !== observed.model || (metricBasis && JSON.stringify(metricBasis) !== JSON.stringify(observed))) {
        throw new Error('Optimization windows must share one reference scoring basis')
      }
      metricBasis = observed
    }
    if (!request.candidates.length && !request.prepareOnly) throw new Error('At least one measured encoder candidate is required')
    if (request.prepareOnly && (request.candidates.length || !request.sourcePreparation || !request.sourceSha256))
      throw new Error('Preparation-only request requires a bound source and no candidates')
    if (request.onSampleSoftwareDecode && (request.retainSamples !== false || request.previouslyMeasuredSamples?.length || request.onSampleMeasured || request.onCandidateMeasured)) {
      throw new Error('Combined strict sample inspection requires fresh ephemeral samples')
    }
    if (request.maximumSampleOutputBytesPerSecond !== undefined &&
        (request.retainSamples !== false || request.onSampleMeasured || request.onCandidateMeasured || request.previouslyMeasuredSamples?.length)) {
      throw new Error('Unscored savings-proof observations cannot populate a scored sample cache')
    }
    if (request.tuningWindows && (legacyAudit || !request.sourceSha256 || !request.onSampleSoftwareDecode ||
        request.retainSamples !== false || request.validateSample || request.previouslyMeasuredSamples?.length))
      throw new Error('Tuning window receipts require ordinary strict ephemeral decode and a bound source')
    const filterListing = await this.getFilterListing(binary, request.signal)
    const availableFilters = new Set(parseFfmpegFilterNames(filterListing))
    const grainFiltersAvailable = [GRAIN_REMOVAL_FILTER_NAME, 'psnr', 'metadata'].every(name => availableFilters.has(name))
    const requiredFilters = [...this.frameMetricScorer.requiredFilters, ...(request.referenceFilter?.includes('libplacebo') ? ['libplacebo'] : []), ...(request.referenceFilter?.includes(GRAIN_REMOVAL_FILTER_NAME) ? [GRAIN_REMOVAL_FILTER_NAME] : [])]
    requireFfmpegFilters(filterListing, requiredFilters)
    request.signal?.throwIfAborted()
    const samplePositions = request.samplePositions ?? APP_CONFIG.transcoding.samplePositions
    const windowSeconds = request.sampleDurationSeconds ?? APP_CONFIG.transcoding.sampleDurationSeconds
    const standardWindows = planMeasuredSampleWindows(request.durationMs, samplePositions, windowSeconds)
    const windows = request.sampleWindows === undefined ? standardWindows :
      resolveMeasuredSampleWindows(request.durationMs, samplePositions, windowSeconds, request.sampleWindows)
    const alternativeWindows = windows.some((window, index) => window.startSeconds !== standardWindows[index].startSeconds)
    const length = windows[0].durationSeconds
    const starts = windows.map(window => window.startSeconds)
    await fs.mkdir(request.outputDirectory, { recursive: true })
    if (request.tuningWindows && (request.tuningWindows.slots.length !== windows.length ||
        new Set(request.tuningWindows.slots).size !== windows.length ||
        request.tuningWindows.slots.some(slot => !Number.isSafeInteger(slot) || slot < 0)))
      throw new Error('Tuning receipt slots must identify distinct frozen windows')
    const preparationFingerprint = request.sourceSha256 ? await this.fingerprintBinary(binary, request.signal) : undefined
    const physicalPreparation = request.sourceSha256 ? {
      sourceSha256: request.sourceSha256,
      measurement: preparationFingerprint!,
      metricMode: request.metricMode,
      durationMs: request.durationMs,
      referenceFilter: request.referenceFilter,
      referenceInputArgs: request.referenceInputArgs,
    } : undefined
    const physicalPreparationKeys = windows.map(window=>physicalPreparation && physicalWindowPreparationIdentity(physicalPreparation,window))
    const sourcePreparationKey = physicalPreparation && measurementSourcePreparationIdentity({
      ...physicalPreparation,
      samplePositions,
      sampleDurationSeconds: windowSeconds,
      windows: alternativeWindows ? windows : undefined,
    })
    const sourceSamples: Awaited<ReturnType<MeasuredOptimizationService['inspectWindow']>>[] = []
    const referenceSamples: Awaited<ReturnType<MeasuredOptimizationService['inspectWindow']>>[] = []
    const sdrV1Diagnostics: NonNullable<MeasuredSampleResult['sdrV1Diagnostics']> = []
    const sourceSelfVmafs: number[] = []
    const sourceCambiMeans: number[] = []
    const grainSources: GrainSourceEvidence[] = []
    const nativeReferenceClips=legacyAudit?undefined:request.referenceClips??createMeasurementReferenceCache(request.outputDirectory)
    const preparedWavelet = Boolean(nativeReferenceClips && request.referenceFilter === GRAIN_REMOVAL_FILTER)
    if(nativeReferenceClips&&request.referenceClips&&!sourcePreparationKey)throw new Error('Shared scoring reference cache requires an exact source identity')
    if(nativeReferenceClips&&request.referenceInputArgs?.length)throw new Error('Native scoring reference requires unmodified source decoder inputs')
    const ownedPaths = new Set<string>()
    const retainedPaths = new Set<string>()
    let failure: unknown
    let result: MeasuredSampleResult | undefined
    let cleanupFailure: Error | undefined
    let activeStrictWindow: { binding: TuningWindowBinding; started: number; fresh: boolean; completed: boolean; candidate: CandidateEncodingParameters; command: readonly string[] } | undefined
    let abortedAt: number | undefined
    const markAbort = () => { abortedAt = performance.now() }
    if (request.signal?.aborted) markAbort()
    else if (request.onTuningWindowRightCensored) request.signal?.addEventListener('abort', markAbort, { once: true })
    try {
      const { providedSourcePreparation, scoringReferences } = await stage('preparation', undefined, async () => {
      const preparationStartedAt = performance.now()
      const scoringReferences: Array<string | undefined> = []
      const prepareScoringReference = async (index: number, source: SampleTimingEvidence) => {
        if (!nativeReferenceClips) return undefined
        const physicalKey = physicalPreparationKeys[index] ?? 'request-local:' + index
        const clip = await nativeReferenceClips.get(preparedWavelet ? physicalKey + ':canonical-wavelet-ffv1' : physicalKey,
          file => this.requireVerifiedReferenceClip(binary, request.inputPath, file, windows[index], source,
            request.signal, request.onProgress, preparedWavelet ? GRAIN_REMOVAL_FILTER : undefined))
        if (!clip) throw new Error('Verified native scoring reference unavailable')
        scoringReferences[index] = clip.file
        return clip
      }
      const providedSourcePreparation = matchesMeasurementSourcePreparation(request.sourcePreparation, sourcePreparationKey, windows.length, legacyAudit)
      let reusedSources = 0
      const rememberPreparation=(key:string|undefined,sample:MeasurementSourcePreparation['samples'][number])=>{
        if(!key)return
        const existing=this.sourcePreparations.get(key)
        const maximumEntries=Math.max(MeasuredOptimizationService.MAX_SOURCE_PREPARATIONS,windows.length)
        // Caller-owned preparations are detached snapshots. Retain the existing
        // isolated physical evidence only when the complete sample and basis
        // are equal; a changed receipt still gets a new independent snapshot.
        const unchanged = existing !== undefined && isDeepStrictEqual(existing.metricBasis, metricBasis) &&
          isDeepStrictEqual(existing.samples[0], sample)
        this.sourcePreparations.delete(key)
        this.sourcePreparations.set(key,unchanged?existing:structuredClone({identity:key,metricBasis,samples:[sample]}))
        while(this.sourcePreparations.size>maximumEntries)
          this.sourcePreparations.delete(this.sourcePreparations.keys().next().value!)
      }
      for (const index of starts.keys()) {
        const window = windows[index], key=physicalPreparationKeys[index]
        const cached = key ? this.sourcePreparations.get(key) : undefined
        const sample = providedSourcePreparation ? request.sourcePreparation!.samples[index] :
          matchesMeasurementSourcePreparation(cached,key,1,legacyAudit)?cached.samples[0]:undefined
        if(sample){
          establishReferenceBasis(sample.source,sample.reference)
          if (legacyAudit && request.includeSdrV1Diagnostic) assertSdrV1Domain(sample.reference)
          const clip = await prepareScoringReference(index, sample.source)
          if (preparedWavelet && !isDeepStrictEqual(clip!.inspection, sample.reference))
            throw new Error('Cached wavelet inspection differs from verified reference')
          sourceSamples.push(sample.source)
          referenceSamples.push(sample.reference)
          sourceSelfVmafs.push(sample.sourceSelfVmaf)
          sourceCambiMeans.push(sample.sourceCambiMean)
          if (!sample.grainSource) throw new Error('Cached source preparation is missing grain evidence')
          grainSources.push(sample.grainSource)
          rememberPreparation(key,sample)
          reusedSources++
          continue
        }
        await request.onProgress?.(`Inspecting source frames ${index + 1} of ${starts.length}`)
        const source = await this.inspectWindow(binary, request.inputPath, window, request.signal)
        const prepared = await prepareScoringReference(index, source)
        const clip = prepared?.file
        const reference = preparedWavelet ? prepared!.inspection : request.referenceFilter
          ? await this.inspectWindow(binary, request.inputPath, window, request.signal, request.referenceFilter, request.referenceInputArgs)
          : source
        establishReferenceBasis(source, reference)
        if (legacyAudit && request.includeSdrV1Diagnostic) assertSdrV1Domain(reference)
        if (!sourceReferenceFrameCountsMatch(source, reference)) throw new Error('Reference transform changed the source frame count')
        sourceSamples.push(source)
        referenceSamples.push(reference)
        // Automatically collect a source-only residual once per exact sample plan.
        // Without a validated classifier, structural evidence is collected for
        // every eligible preserve-mode candidate rather than guessing at grain.
        const grainSource: GrainSourceEvidence = legacyAudit || !metricBasis || !['sdr','hdr10'].includes(metricBasis.domain) ||
            !nativeOptimizationBitDepth(source.pixelFormat)
          ? { status: 'unavailable', reason: 'unsupported-metric' }
          : request.referenceFilter || request.referenceInputArgs?.length
            ? { status: 'unavailable', reason: 'unsupported-reference-transform' }
            : !grainFiltersAvailable ? { status: 'unavailable', reason: 'unsupported-filter' }
              : { status: 'measured', sourceRemoved: await this.measureNativeResidual(binary, request.inputPath, window, source, [], [], GRAIN_REMOVAL_FILTER, request.signal) }
        // Use the same first-video stream and seek as the measured window.
        // The independent native probe is source evidence, never a removal
        // threshold; cache it with the existing preparation and observations.
        if (!legacyAudit && metricBasis?.domain === 'sdr' && !request.referenceFilter && !request.referenceInputArgs?.length) {
          grainSource.nativeNoise = await detectSourceNoise(this.processRunner, binary, request.inputPath, {
            width: source.width, height: source.height, pixelFormat: source.pixelFormat, colorRange: source.colorRange, durationMs: request.durationMs,
          }, request.signal, undefined, { startsMs: [window.startSeconds * 1000], primaryVideo: true })
        }
        if (source.signalledGrainFrames) grainSource.signalledFrames = source.signalledGrainFrames
        grainSources.push(grainSource)
        const sourceControlLogPath = path.join(request.outputDirectory, `source-${index}-self-control.json`)
        ownedPaths.add(sourceControlLogPath)
        // Explicit reduction measures the intended reference against itself,
        // rather than mixing an original-grain CAMBI baseline with a denoised target.
        const controlFilter = request.referenceFilter === GRAIN_REMOVAL_FILTER && !preparedWavelet ? request.referenceFilter : undefined
        const controlPath=clip??request.inputPath
        const controlWindow=clip?{startSeconds:0,durationSeconds:length}:window
        const controlInputArgs = clip?[]:controlFilter ? request.referenceInputArgs ?? [] : []
        const control = await this.measureFrameMetrics(binary, controlPath, controlPath, sourceControlLogPath,
          reference.frames, controlWindow, request.signal, undefined, controlWindow.startSeconds, controlFilter, controlInputArgs,
          fullWindowScorer(metricBasis!, request.referenceFilter === GRAIN_REMOVAL_FILTER ? reference : source,request.referenceFilter === GRAIN_REMOVAL_FILTER ? reference : source), controlInputArgs, controlFilter)
        sourceSelfVmafs.push(control.vmafScores.reduce((sum, score) => sum + score, 0) / control.vmafScores.length)
        sourceCambiMeans.push(control.cambiScores.reduce((sum, score) => sum + score, 0) / control.cambiScores.length)
        this.environment.log?.debug('[MeasuredOptimization]', 'Source sample control', { sampleIndex: index, window, source: sampleTimingSummary(source), reference: sampleTimingSummary(reference), selfVmaf: sourceSelfVmafs[index], cambiMean: sourceCambiMeans[index] })
        await fs.unlink(sourceControlLogPath)
        rememberPreparation(key,{source,reference,sourceSelfVmaf:sourceSelfVmafs[index],sourceCambiMean:sourceCambiMeans[index],grainSource})
      }
      if (request.sourcePreparation) {
        request.sourcePreparation.identity = sourcePreparationKey
        request.sourcePreparation.metricBasis = metricBasis
        request.sourcePreparation.samples = structuredClone(sourceSamples.map((source, index) => ({
          source,
          reference: referenceSamples[index],
          sourceSelfVmaf: sourceSelfVmafs[index],
          sourceCambiMean: sourceCambiMeans[index],
          grainSource: grainSources[index],
        })))
        if (!providedSourcePreparation) await request.onSourcePrepared?.(request.sourcePreparation)
      }
      this.environment.log?.info('[MeasuredOptimization]', `stage=source-preparation directory=${request.outputDirectory} reused=${reusedSources} samples=${sourceSamples.length} durationMs=${Math.round(performance.now() - preparationStartedAt)}`)
      return { providedSourcePreparation, scoringReferences }
      })
      const measured: MeasuredCandidate[] = []
      let partialTuning = false
      const sampledSavingsRejections: SampledSavingsRejection[] = []
      const plannedSampleDurationSeconds = sourceSamples.length === windows.length &&
        sourceSamples.every(sample => Number.isFinite(sample.durationSeconds) && sample.durationSeconds > 0)
        ? sourceSamples.reduce((total, sample) => total + sample.durationSeconds, 0) : Number.NaN
      const measuredSamples = (providedSourcePreparation ? request.previouslyMeasuredSamples ?? [] : []).filter(sample => metricBasis && sameOptimizationMetricContract(metricBasis, sample.metricBasis) &&
        sample.metricBasis?.colorEvidence === metricBasis.colorEvidence && sample.metricBasis?.rangeEvidence === metricBasis.rangeEvidence)
      for (const candidate of request.candidates) {
        const candidateSamples: MeasuredCandidateSample[] = []
        const playbackBlockers = new Set<string>()
        let qualityRejectedReason: string | undefined
        let savingsRejected = false
        let observedSampleBytes = 0
        let freshRecordedWindows = 0, verifiedStrictWindows = 0
        for (const index of starts.keys()) {
          request.signal?.throwIfAborted()
          tuningStageTimings = request.tuningWindows ? [] : undefined
          const windowStarted = performance.now()
          const binding = request.tuningWindows && tuningWindowBinding({sourceSha256:request.sourceSha256!,
            measurement:preparationFingerprint!, metricMode:request.metricMode, durationMs:request.durationMs,
            referenceFilter:request.referenceFilter, referenceInputArgs:request.referenceInputArgs},
            request.tuningWindows.slots[index], windows[index], sourceSamples[index], referenceSamples[index])
          activeStrictWindow = binding ? { binding, started: windowStarted, fresh: false, completed: false, candidate, command: candidate.ffmpegArgs } : undefined
          const cached = binding && await request.tuningWindows!.read(binding, candidate, metricBasis!, candidate.ffmpegArgs)
          if (cached && (!sameTuningWindowBinding(cached.binding, binding!) || cached.sample.sampleIndex !== binding!.slot ||
              candidateEncodingKey(cached.sample) !== candidateEncodingKey(candidate) ||
              !sameOptimizationMetricContract(metricBasis, cached.sample.metricBasis) || metricBasis?.colorEvidence !== cached.sample.metricBasis?.colorEvidence ||
              metricBasis?.rangeEvidence !== cached.sample.metricBasis?.rangeEvidence || cached.decodeStatus !== 'passed' || cached.sample.screeningOnly ||
              cached.sample.vmafScores.length !== binding!.referenceFrames ||
              cached.sample.sampledDurationSeconds !== binding!.sampledDurationSeconds || cached.sample.samplePath !== '' ||
              !cached.sample.grainDiagnostic || cached.sample.metricBasis?.cambiContract && !isCambiEncoding(cached.sample.cambiEncoding)))
            throw new Error('Cached tuning window differs from its prepared reference')
          const stem = measuredSampleStem(candidate, index)
          const outputPath = path.join(request.outputDirectory, `${stem}${request.outputExtension ?? '.mkv'}`)
          let decodeReceipt: { sampleIndex: number; status: 'passed' | 'failed'; wallMs: number; blocker?: string; identity: import('node:fs').BigIntStats } | undefined
          let sample = cached ? { ...reindexMeasuredWindowSample(cached.sample, index), ...(request.captureFidelityFrames && referenceSamples[index].frameChecksums ? {
            fidelityReference: { checksums: referenceSamples[index].frameChecksums!, timestamps: referenceSamples[index].timestamps,
              precision: referenceSamples[index].timestampPrecisionSeconds },
          } : {}) } : request.onSampleSoftwareDecode ? undefined : findReusableMeasuredSample(measuredSamples, candidate, index, referenceSamples[index].frames)
          if (sample && (!sample.grainDiagnostic||sample.metricBasis?.cambiContract&&!isCambiEncoding(sample.cambiEncoding))) sample = undefined
          const recordSizeProof = (outputBytes: number): boolean => {
            const maxBytesPerSecond = request.maximumSampleOutputBytesPerSecond
            if (maxBytesPerSecond === undefined || !isSampledSavingsImpossible(observedSampleBytes + outputBytes, plannedSampleDurationSeconds, maxBytesPerSecond)) return false
            const { encoder, gpuId, preset, quality, measuredRateControlMode, measuredTargetRateKbps, measuredBitDepth, measuredEncoderControl } = candidate
            const rejection: SampledSavingsRejection = { encoder, gpuId, preset, quality, measuredRateControlMode, measuredTargetRateKbps, measuredBitDepth, measuredEncoderControl,
              reason: 'sampled-projection-proven-no-savings', prefixOutputBytes: observedSampleBytes + outputBytes,
              plannedSampleDurationSeconds, maximumSampleOutputBytesPerSecond: maxBytesPerSecond,
              encodedWindows: index + 1, scoredWindows: candidateSamples.length }
            sampledSavingsRejections.push(rejection)
            this.environment.log?.info('[MeasuredOptimization]', 'Exact sampled-savings bound reached before scoring', { ...rejection })
            savingsRejected = true
            return true
          }
          if (cached && recordSizeProof(cached.sample.outputBytes)) break
          if (!sample && request.tuningWindows?.reassembleOnly) throw new Error('Committed tuning window missing during exact reassembly')
          if (!sample && request.tuningWindows?.pauseAfterFreshWindow && freshRecordedWindows > 0) {
            partialTuning = true
            break
          }
          if (!sample) {
            await request.onProgress?.(`Encoding sample ${index + 1} of ${starts.length} with ${candidate.encoder} (${candidate.quality})`)
            ownedPaths.add(outputPath)
            const encoding = { template: candidate.ffmpegArgs, inputPath: request.inputPath, window: preparedWavelet ? {startSeconds:0,durationSeconds:windows[index].durationSeconds} : windows[index] }
            const { args, encodingDurationMs } = await stage('encode', candidate.gpuId, () => {
              request.signal?.throwIfAborted()
              if (activeStrictWindow) { activeStrictWindow.fresh = true; activeStrictWindow.started = performance.now() }
              return this.sampleEncoder.encode({
              binary, candidate, ...encoding, outputPath, signal: request.signal,
              ...(preparedWavelet && scoringReferences[index]
                ? { preparedInput: { path: scoringReferences[index]!, appliedFilter: GRAIN_REMOVAL_FILTER } } : {}),
              })
            })
            this.environment.log?.info('[MeasuredOptimization]', `stage=encoding encoder=${candidate.encoder} preset=${candidate.preset} quality=${candidate.quality} sample=${index} durationMs=${Math.round(encodingDurationMs)}`)
            const inspectionStartedAt = performance.now()
            const sampleWindow = { startSeconds: 0, durationSeconds: length }
            let outputSample: Awaited<ReturnType<MeasuredOptimizationService['inspectWindow']>>
            if (request.onSampleSoftwareDecode) {
              const identity = await fs.lstat(outputPath, { bigint: true })
              const started = performance.now()
              try {
                outputSample = await stage('decode', undefined, () => this.inspectWindow(binary, outputPath, sampleWindow, request.signal, undefined, [], false, true))
                decodeReceipt = { sampleIndex: index, status: 'passed', wallMs: performance.now() - started, identity }
              } catch (error) {
                if (!isMediaDecodeFailure(error)) throw error
                decodeReceipt = { sampleIndex: index, status: 'failed', wallMs: performance.now() - started, identity,
                  blocker: 'Sample failed software decode: ' + error.stderr.trim() }
                // Preserve the old bounded scoring/rejection evidence when a
                // decode failure occurs outside the scored window.
                outputSample = await stage('decode', undefined, () => this.inspectWindow(binary, outputPath, sampleWindow, request.signal))
              }
            } else outputSample = await stage('decode', undefined, () => this.inspectWindow(binary, outputPath, sampleWindow, request.signal))
            this.environment.log?.debug('[MeasuredOptimization]', 'Sample inspection timing', {
              encoder: candidate.encoder, gpuId: candidate.gpuId, preset: candidate.preset, quality: candidate.quality,
              sampleIndex: index, wallMs: Math.round(performance.now() - inspectionStartedAt),
              reference: sampleTimingSummary(referenceSamples[index]), output: sampleTimingSummary(outputSample),
            })
            try {
              const allowSdrBitDepthChange = request.allowSdrBitDepthChange === true && metricBasis?.domain === 'sdr' && candidate.measuredBitDepth !== undefined
              if (candidate.measuredBitDepth !== undefined && !normalizeSamplePixelFormat(outputSample.pixelFormat)?.endsWith(String(candidate.measuredBitDepth))) {
                throw new Error('Encoded sample did not prove the requested native bit depth')
              }
              verifyReferenceBoundScoredOutput(referenceSamples[index], outputSample, metricBasis!, allowSdrBitDepthChange)
            } catch (error) {
              this.environment.log?.error('[MeasuredOptimization]', 'Encoded candidate sample alignment failed', {
                encoder: candidate.encoder, preset: candidate.preset, quality: candidate.quality,
                sampleIndex: index, startSeconds: starts[index], durationSeconds: length,
                reference: sampleTimingSummary(referenceSamples[index]), output: sampleTimingSummary(outputSample),
                ffmpegArgs: args, reason: getErrorMessage(error),
              })
              throw new CandidateMeasurementError(error)
            }
            const outputBytes = (await fs.stat(outputPath)).size
            if (recordSizeProof(outputBytes)) break
            const logPath = path.join(request.outputDirectory, `${stem}.json`)
            ownedPaths.add(logPath)
            const totalFrames = referenceSamples.reduce((sum, sample) => sum + sample.frames, 0)
            const screeningFrames = Math.min(referenceSamples[index].frames, Math.floor(totalFrames * VMAF_LOW_PERCENTILE) + 1)
            let screeningOnly = false
            let metrics: { vmafScores: number[]; cambiScores: number[] } | undefined
            // Only the legacy audit has a qualified preliminary rejection rule.
            // Native low-resolution scores cannot reject an upscaled scoring contract.
            if (!this.experiment.skipPreliminaryScoring && request.qualityProfile &&
                legacyAudit && screeningFrames < referenceSamples[index].frames) {
              await request.onProgress?.(`Screening sample ${index + 1} of ${starts.length} for impossible quality`)
              const screeningLogPath = path.join(request.outputDirectory, `${stem}.screening.json`)
              ownedPaths.add(screeningLogPath)
              const screeningStartedAt = performance.now()
              const screening = await stage('score', undefined, () => this.measureFrameMetrics(binary, outputPath, request.inputPath, screeningLogPath, screeningFrames, { startSeconds: starts[index], durationSeconds: length }, request.signal, screeningFrames, undefined, request.referenceFilter, request.referenceInputArgs, scorerForBasis(metricBasis!)))
              const reason = getImpossibleQualityReason(request.qualityProfile, [...candidateSamples.flatMap(sample => sample.vmafScores), ...screening.vmafScores], [...candidateSamples.flatMap(sample => sample.cambiScores), ...screening.cambiScores], totalFrames)
              this.environment.log?.info('[MeasuredOptimization]', `stage=preliminary-scoring encoder=${candidate.encoder} quality=${candidate.quality} sample=${index} frames=${screeningFrames} durationMs=${Math.round(performance.now() - screeningStartedAt)} rejected=${Boolean(reason)}`)
              await fs.unlink(screeningLogPath)
              if (reason) {
                metrics = screening
                screeningOnly = true
                qualityRejectedReason = reason
              }
            }
            if (!screeningOnly) await request.onProgress?.(`Scoring sample ${index + 1} of ${starts.length} with VMAF and CAMBI: ${candidate.encoder} ${candidate.preset} q${candidate.quality}`)
            this.environment.log?.debug('[MeasuredOptimization]', 'Sample scoring started', {
              encoder: candidate.encoder, gpuId: candidate.gpuId, preset: candidate.preset,
              quality: candidate.quality, sampleIndex: index, sampleCount: starts.length, screeningOnly,
            })
            const scoringStartedAt = performance.now()
            const validationFilter = preparedWavelet ? undefined : request.referenceFilter
            if(nativeReferenceClips&&!scoringReferences[index])throw new Error('Missing proved native scoring reference')
            const scoringReference = scoringReferences[index] ?? request.inputPath
            const scoringWindow = { startSeconds: scoringReferences[index] ? 0 : starts[index], durationSeconds: length }
            // Same-instance scoring reuse is only for the standard scorer
            // and a verified lossless reference. No encoded bytes are hashed.
            const scoreCache = !screeningOnly && !legacyAudit && !this.experiment.frameMetricScorer &&
              scoringReferences[index] && sourcePreparationKey ? request.referenceClips : undefined
            const grainSource = grainSources[index]
            const grainLog = path.join(request.outputDirectory, stem + '.structural.json')
            const expectedFrames = referenceSamples[index].frames
            const metric = fullWindowScorer(metricBasis!, referenceSamples[index],outputSample)
            if(metric.cambiEncoding&&candidate.measuredBitDepth!==undefined&&metric.cambiEncoding.bitDepth!==candidate.measuredBitDepth)throw new Error('Actual encoded bit depth differs from candidate CAMBI identity')
            const scorerKey = scoreCache ? JSON.stringify([sourcePreparationKey, index, scoringWindow,
              expectedFrames, metric, validationFilter, request.referenceInputArgs]) : undefined
            const scoreWindow = async <K extends keyof MeasurementScoreKinds>(kind: K, metricLogPaths: readonly string[],
              measure: () => Promise<MeasurementScoreKinds[K]>, alreadyScheduled = false) => {
              const fresh = async () => {
                const scores = alreadyScheduled ? await measure() : await stage('score', undefined, measure)
                request.signal?.throwIfAborted()
                for (const metricLogPath of metricLogPaths) await fs.unlink(metricLogPath)
                return scores
              }
              if (!scoreCache || scorerKey === undefined) return fresh()
              const receipt = await scoreCache.score(scorerKey, scoringReference, outputPath, kind, fresh, request.signal)
              this.environment.log?.debug('[MeasuredOptimization]', 'Sample score reuse', {
                encoder: candidate.encoder, gpuId: candidate.gpuId, preset: candidate.preset, quality: candidate.quality,
                sampleIndex: index, kind, reused: receipt.reused,
              })
              return receipt.scores
            }
            let pairedStructural: FrameScores | undefined
            let pairedScoringCapacity: 1 | 2 = 1
            let primary = metrics
            // Only the exact built-in VMAFx class, not injected subclasses or
            // arbitrary experimental scorers, enters canonical batch admission.
            const vmafxBatch = isBuiltinVmafxFrameMetricScorer(this.frameMetricScorer) && request.stageScheduler?.runScoringBatch
            // A combined scoring dispatch produces two inseparable cache
            // results. Claim both before dispatch, so a follower cannot
            // recompute the structural branch while the producer resumes.
            if (!primary && !legacyAudit && !screeningOnly && grainSource.status === 'measured' &&
                !request.referenceFilter && !request.referenceInputArgs?.length &&
                (!this.experiment.frameMetricScorer || vmafxBatch) && this.frameMetricScorer instanceof FfmpegFrameMetricScorer) {
              ownedPaths.add(grainLog)
              const scorer = this.frameMetricScorer
              const primaryRequest = { binary, distortedPath: outputPath, referencePath: scoringReference,
                logPath, expectedFrames, window: scoringWindow, signal: request.signal, distortedStartSeconds: 0,
                referenceInputArgs: [], distortedInputArgs: [], metric }
              const requests = [primaryRequest, { ...primaryRequest, logPath: grainLog, referenceFilter: GRAIN_REMOVAL_FILTER, distortedFilter: GRAIN_REMOVAL_FILTER }]
              const pair = await scoreWindow('paired', [logPath, grainLog], async () => {
                const started = performance.now()
                const score = async (capacity: 1 | 2) => {
                  pairedScoringCapacity = capacity
                  return scorer.scorePartitioned(requests, capacity)
                }
                const [raw, structural] = vmafxBatch ? await request.stageScheduler!.runScoringBatch!(
                  JSON.stringify([await this.getMeasurementFingerprint(request.signal), metric, referenceSamples[index].width,referenceSamples[index].height,
                    referenceSamples[index].pixelFormat,outputSample.width,outputSample.height,outputSample.pixelFormat,expectedFrames,scoringWindow.durationSeconds,GRAIN_REMOVAL_FILTER,
                    scoringReferences[index] ? NATIVE_SCORING_REFERENCE_CODEC : 'unverified-reference-decoder', ENCODER_PROBES[candidate.encoder]?.codec]),
                  request.signal, admission => score(admission.capacity), stageTiming) : await score(2)
                const validated = { primary: this.validateFrameScores(raw, expectedFrames),
                  structural: this.validateFrameScores(structural, expectedFrames) }
                this.environment.log?.debug('[MeasuredOptimization]', 'Primary and structural scoring batch timing', {
                  encoder: candidate.encoder, gpuId: candidate.gpuId, preset: candidate.preset, quality: candidate.quality,
                  sampleIndex: index, batchCapacity: pairedScoringCapacity, wallMs: Math.round(performance.now() - started),
                })
                return validated
              }, Boolean(vmafxBatch))
              primary = pair.primary
              pairedStructural = pair.structural
            }
            const { vmafScores, cambiScores } = primary ?? await scoreWindow('primary', [logPath], () =>
              this.measureFrameMetrics(binary, outputPath, scoringReference, logPath, expectedFrames, scoringWindow,
                request.signal, undefined, 0, validationFilter, scoringReferences[index]?[]:request.referenceInputArgs, metric))
            this.environment.log?.debug('[MeasuredOptimization]', 'Primary scoring timing', {
              encoder: candidate.encoder, gpuId: candidate.gpuId, preset: candidate.preset, quality: candidate.quality,
              sampleIndex: index, screeningOnly, combined: pairedScoringCapacity === 2, referenceClip: Boolean(scoringReferences[index]),
              wallMs: Math.round(performance.now() - scoringStartedAt),
            })
            let grainDiagnostic: GrainWindowEvidence | undefined
            let structuralVmafScores: number[] | undefined
            if (grainSource.status === 'unavailable') {
              grainDiagnostic = { sampleIndex: index, source: grainSource, acceptanceEvaluated: false }
            } else if (!screeningOnly) {
              ownedPaths.add(grainLog)
              const structuralStartedAt = performance.now()
              const structural = pairedStructural ?? await scoreWindow('structural', [grainLog], () =>
                this.measureFrameMetrics(binary, outputPath, scoringReference, grainLog,
                  referenceSamples[index].frames, scoringWindow,
                  request.signal, undefined, 0, GRAIN_REMOVAL_FILTER, [],
                  fullWindowScorer(metricBasis!, referenceSamples[index],outputSample), [], GRAIN_REMOVAL_FILTER))
              this.environment.log?.debug('[MeasuredOptimization]', 'Structural scoring timing', {
                encoder: candidate.encoder, gpuId: candidate.gpuId, preset: candidate.preset, quality: candidate.quality,
                sampleIndex: index, combined: pairedScoringCapacity === 2, wallMs: Math.round(performance.now() - structuralStartedAt),
              })
              structuralVmafScores = structural.vmafScores
              const synthesis = candidate.measuredEncoderControl && isNativeGrainControl(candidate.measuredEncoderControl)
                ? await stage('decode', undefined, () => this.inspectNativeAv1Synthesis(binary, outputPath, { startSeconds: 0, durationSeconds: length }, outputSample, request.signal))
                : undefined
              grainDiagnostic = { sampleIndex: index, source: grainSource,
                structural: { frames: structural.vmafScores.length, ...summarizeFrameScores(structural.vmafScores, structural.cambiScores) },
                ...(synthesis ? { synthesis } : {}),
                acceptanceEvaluated: false }
            }
            this.environment.log?.debug('[MeasuredOptimization]', 'Candidate sample evidence', { encoder: candidate.encoder, preset: candidate.preset, quality: candidate.quality, sampleIndex: index, sourcePath: request.inputPath, samplePath: outputPath, startSeconds: starts[index], durationSeconds: length, reference: sampleTimingSummary(referenceSamples[index]), output: sampleTimingSummary(outputSample), sourceSelfVmaf: sourceSelfVmafs[index], scoredFrames: vmafScores.length, vmafFirst: vmafScores.slice(0, 5), vmafLast: vmafScores.slice(-5), referenceFilter: request.referenceFilter, referenceInputArgs: request.referenceInputArgs, ffmpegArgs: args })
            this.environment.log?.info('[MeasuredOptimization]', 'Candidate quality window evidence', {
              encoder: candidate.encoder,
              gpuId: candidate.gpuId,
              preset: candidate.preset,
              quality: candidate.quality,
              sampleIndex: index,
              screeningOnly,
              longestContinuousLowVmafRun: legacyAudit && request.qualityProfile
                ? findLongestContinuousLowVmafRun(request.qualityProfile, vmafScores, referenceSamples[index].timestamps.slice(0, vmafScores.length))
                : undefined,
            })
            this.environment.log?.info('[MeasuredOptimization]', `stage=scoring encoder=${candidate.encoder} preset=${candidate.preset} quality=${candidate.quality} sample=${index} durationMs=${Math.round(performance.now() - scoringStartedAt)}`)
              sample = {
              metricBasis,
              ...(metric.cambiEncoding?{cambiEncoding:metric.cambiEncoding}:{}),
              ...(grainDiagnostic ? { grainDiagnostic } : {}),
              ...(structuralVmafScores ? { structuralVmafScores } : {}),
              ...(request.captureFidelityFrames && referenceSamples[index].frameChecksums ? {
                fidelityReference: { checksums: referenceSamples[index].frameChecksums!,
                  timestamps: referenceSamples[index].timestamps, precision: referenceSamples[index].timestampPrecisionSeconds },
              } : {}),
                encoder: candidate.encoder,
                gpuId: candidate.gpuId,
              preset: candidate.preset,
              quality: candidate.quality,
              sampleIndex: index,
              outputBytes,
              sampledDurationSeconds: sourceSamples[index].durationSeconds,
              encodingDurationMs,
              vmafScores,
              cambiScores,
              sourceSelfVmaf: sourceSelfVmafs[index],
              sourceCambiMean: sourceCambiMeans[index],
              samplePath: outputPath,
              ...(candidate.measuredRateControlMode ? { measuredRateControlMode: candidate.measuredRateControlMode } : {}), ...(candidate.measuredTargetRateKbps === undefined ? {} : { measuredTargetRateKbps: candidate.measuredTargetRateKbps }),
              ...(candidate.measuredBitDepth === undefined ? {} : { measuredBitDepth: candidate.measuredBitDepth }),
              ...(candidate.measuredEncoderControl ? { measuredEncoderControl: candidate.measuredEncoderControl } : {}),
              screeningOnly,
            }
            measuredSamples.push(sample)
            request.onSampleScored?.(structuredClone(sample))
            await request.onSampleMeasured?.(structuredClone(sample))
            if (request.onSampleMeasured && request.retainSamples !== false) retainedPaths.add(outputPath)
          }
          if (cached) {
            verifiedStrictWindows++
            request.onSampleScored?.(structuredClone(sample))
            request.onSampleSoftwareDecode?.({ sampleIndex: index, status: 'passed', wallMs: cached.decodeWallMs, reused: true })
          }
          observedSampleBytes += sample.outputBytes
          candidateSamples.push(sample)
          qualityRejectedReason = legacyAudit && request.qualityProfile ? getImpossibleQualityReason(request.qualityProfile, candidateSamples.flatMap(sample => sample.vmafScores), candidateSamples.flatMap(sample => sample.cambiScores), referenceSamples.reduce((sum, sample) => sum + sample.frames, 0)) : undefined
          if (!qualityRejectedReason) {
            const validationStartedAt = performance.now()
            if (decodeReceipt) {
              request.signal?.throwIfAborted()
              if (!sameOptimStreamSourceStat(decodeReceipt.identity, await fs.lstat(sample.samplePath, { bigint: true })))
                throw new Error('Encoded sample changed after strict software decode')
              const { sampleIndex, status, wallMs, blocker } = decodeReceipt
              request.onSampleSoftwareDecode?.({ sampleIndex, status, wallMs })
              if (blocker) playbackBlockers.add(blocker)
              if (binding && status === 'passed' && !sample.screeningOnly && sample.vmafScores.length === binding.referenceFrames) {
                const receipt = await request.tuningWindows!.record({ binding, sample: reindexMeasuredWindowSample(structuredClone(sample), binding.slot),
                  elapsedMs: performance.now() - windowStarted, decodeStatus: status, decodeWallMs: wallMs, stageTimings: tuningStageTimings! }, candidate.ffmpegArgs)
                if (!sameTuningWindowBinding(receipt.binding, binding)) throw new Error('Published tuning window binding changed')
                freshRecordedWindows++
                verifiedStrictWindows++
                if (activeStrictWindow) activeStrictWindow.completed = true
              }
            }
            if (request.validateSample) for (const blocker of await stage('playback', undefined, () => request.validateSample!(sample!.samplePath))) playbackBlockers.add(blocker)
            this.environment.log?.info('[MeasuredOptimization]', `stage=playback-validation encoder=${candidate.encoder} preset=${candidate.preset} quality=${candidate.quality} sample=${index} durationMs=${Math.round(performance.now() - validationStartedAt)}`)
          }
          const selectedPanelQuality = request.tuningWindows?.selectedPanelQuality
          if (!qualityRejectedReason && !playbackBlockers.size && selectedPanelQuality && selectedPanelQuality.gates.length &&
              verifiedStrictWindows === candidateSamples.length && candidateSamples.length < starts.length) {
            const upper = selectedPanelPrimaryUpperBound(candidateSamples,sourceSamples.map(s => s.durationSeconds),selectedPanelQuality.inclusionProbabilities)
            qualityRejectedReason = selectedPanelPrimaryRejection(upper,selectedPanelQuality.gates)
          }
          if (playbackBlockers.size || qualityRejectedReason) {
            this.environment.log?.info('[MeasuredOptimization]', `stage=candidate-rejected encoder=${candidate.encoder} preset=${candidate.preset} quality=${candidate.quality} measuredSamples=${candidateSamples.length}/${starts.length} reason=${qualityRejectedReason ?? [...playbackBlockers].join('; ')}`)
            break
          }
        }
        if (partialTuning) break
        if (savingsRejected) continue
        if (legacyAudit && request.includeSdrV1Diagnostic) {
          for (const sample of candidateSamples) {
            if (sample.screeningOnly) continue
            const index = sample.sampleIndex
            const logPath = path.join(request.outputDirectory, measuredSampleStem(candidate, index) + '.sdr-v1.json')
            ownedPaths.add(logPath)
            const encoded=await stage('decode',undefined,()=>this.inspectWindow(binary,sample.samplePath,{startSeconds:0,durationSeconds:length},request.signal))
            const { vmafScores, cambiScores } = await stage('score', undefined, () => this.measureFrameMetrics(
              binary, sample.samplePath, request.inputPath, logPath, referenceSamples[index].frames,
              { startSeconds: starts[index], durationSeconds: length }, request.signal, undefined, undefined,
              request.referenceFilter, request.referenceInputArgs,
              {...fullWindowScorer(resolveOptimizationMetricBasis(referenceSamples[index]),referenceSamples[index],encoded),threads:1},
            ))
            sdrV1Diagnostics.push({ candidateKey: candidateEncodingKey(candidate), sampleIndex: index, frames: vmafScores.length,
              model: SDR_VMAF_V1_MODEL_VERSION, ...summarizeFrameScores(vmafScores, cambiScores), acceptanceEvaluated: false })
            await fs.unlink(logPath)
          }
        }
        const scores = candidateSamples.flatMap(sample => sample.vmafScores)
        const banding = candidateSamples.flatMap(sample => sample.cambiScores)
        const pooledScores = summarizeFrameScores(scores, banding)
        const sampleResponseFingerprint = samplePanelResponseFingerprint(candidateSamples,metricBasis?.model)
        const cambiEncoding=candidateSamples[0]?.cambiEncoding
        if(metricBasis?.cambiContract&&(!isCambiEncoding(cambiEncoding)||candidateSamples.some(row=>!sameCambiEncoding(row.cambiEncoding,cambiEncoding))))throw new Error('Candidate windows disagree on actual encoded CAMBI metadata')
        const grainDiagnostics = candidateSamples.flatMap(sample => sample.grainDiagnostic ? [sample.grainDiagnostic] : [])
        const pooledStructuralVmaf = poolMeasuredStructuralVmaf(candidateSamples, referenceSamples.map(sample => sample.frames))
        const qualityWindows = request.captureQualityWindows ? candidateSamples.filter(sample => !sample.screeningOnly).map(sample => ({
          startSeconds: starts[sample.sampleIndex], durationSeconds: length, frames: sample.vmafScores.length,
          ...summarizeFrameScores(sample.vmafScores, sample.cambiScores),
        })) : undefined
        measured.push({ metricBasis, ...(cambiEncoding?{cambiEncoding}:{}), grainDiagnostics, ...(pooledStructuralVmaf ? { pooledStructuralVmaf } : {}), ...(qualityWindows ? { qualityWindows } : {}), ...(candidate.measuredEncoderControl ? { measuredEncoderControl: candidate.measuredEncoderControl } : {}), ...(candidate.measuredBitDepth === undefined ? {} : { measuredBitDepth: candidate.measuredBitDepth }), ...(candidate.measuredRateControlMode ? { measuredRateControlMode: candidate.measuredRateControlMode } : {}), ...(candidate.measuredTargetRateKbps === undefined ? {} : { measuredTargetRateKbps: candidate.measuredTargetRateKbps }), sampleResponseFingerprint, incompleteMeasurement: candidateSamples.reduce((sum, sample) => sum + sample.vmafScores.length, 0) < referenceSamples.reduce((sum, sample) => sum + sample.frames, 0), qualityRejectedReason, encoder: candidate.encoder, gpuId: candidate.gpuId, quality: candidate.quality, preset: candidate.preset, outputBytes: candidateSamples.reduce((sum, sample) => sum + sample.outputBytes, 0), sampledDurationSeconds: candidateSamples.reduce((sum, sample) => sum + sample.sampledDurationSeconds, 0), encodingDurationMs: candidateSamples.reduce((sum, sample) => sum + sample.encodingDurationMs, 0), ...pooledScores, ...poolSourceControlMetrics(candidateSamples.map(sample => ({ frames: sourceSamples[sample.sampleIndex].frames, sourceSelfVmaf: sample.sourceSelfVmaf, sourceCambiMean: sample.sourceCambiMean }))), samplePaths: request.retainSamples === false ? undefined : candidateSamples.map(sample => sample.samplePath), playbackBlockers: [...playbackBlockers] })
        await request.onCandidateMeasured?.(structuredClone(measured), measured.length === request.candidates.length)
        if (request.retainSamples === false) {
          for (const sample of candidateSamples) {
            if (sample.samplePath) {
              await fs.rm(sample.samplePath, { force: true })
              request.referenceClips?.releaseArtifactScores(sample.samplePath)
            }
            retainedPaths.delete(sample.samplePath)
            ownedPaths.delete(sample.samplePath)
          }
        } else if (request.onCandidateMeasured) for (const sample of candidateSamples) retainedPaths.add(sample.samplePath)
      }
      if (!request.onCandidateMeasured) for (const candidate of measured) for (const samplePath of candidate.samplePaths ?? []) retainedPaths.add(samplePath)
      result = { metricBasis: metricBasis!, candidates: measured, vmafAvailable: true, cambiAvailable: true,
        ...(partialTuning ? { partialTuning: true as const } : {}),
        ...(legacyAudit && request.includeSdrV1Diagnostic ? { sdrV1Diagnostics } : {}),
        ...(sampledSavingsRejections.length ? { sampledSavingsRejections } : {}) }
    } catch (error) {
      const active = activeStrictWindow
      failure = error
      if (active?.fresh && !active.completed && abortedAt !== undefined && abortedAt > active.started && request.signal?.aborted &&
          (error === request.signal.reason || (error instanceof Error && error.cause === request.signal.reason)) && request.onTuningWindowRightCensored) {
        await request.onTuningWindowRightCensored({ binding: active.binding, candidate: active.candidate, command: active.command, elapsedMs: abortedAt - active.started })
      }
    } finally {
      request.signal?.removeEventListener('abort', markAbort)
      const cleanup = failure instanceof OptimStreamTerminationError ? [] : await Promise.allSettled([...ownedPaths].filter(filePath => !retainedPaths.has(filePath)).map(async filePath => {
        await fs.rm(filePath, { force: true })
        request.referenceClips?.releaseArtifactScores(filePath)
      }))
      if(nativeReferenceClips&&!request.referenceClips&&!(failure instanceof OptimStreamTerminationError))
        cleanup.push(...await Promise.allSettled([nativeReferenceClips.dispose()]))
      const errors = cleanup.filter((result): result is PromiseRejectedResult => result.status === 'rejected').map(result => result.reason)
      if (errors.length) cleanupFailure = new Error(`Measured optimization artifact cleanup failed: ${errors.map(getErrorMessage).join('; ')}`)
    }
    if (failure !== undefined && cleanupFailure) throw new Error(`Measured optimization failed: ${getErrorMessage(failure)}; ${cleanupFailure.message}`)
    if (failure !== undefined) throw failure
    if (cleanupFailure) throw cleanupFailure
    if (!result) throw new Error('Measured optimization completed without a result')
    return result
  }
}
