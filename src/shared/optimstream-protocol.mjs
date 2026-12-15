import path from 'node:path'
import { z } from 'zod'

/** Authoritative public executable request contract. Keep runtime validation here. */
export const codec = z.enum(['hevc', 'av1'])
export const protocolVersion = 2
const absoluteLocalPath = z.string().refine(value => path.isAbsolute(value), 'Expected an absolute path')
export const optimizeRequest = z.strictObject({
  protocolVersion: z.literal(protocolVersion),
  sourcePath: absoluteLocalPath,
  expectedSourceKey: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  outputPath: absoluteLocalPath.optional(),
  reviewDirectory: absoluteLocalPath.optional(),
  reviewResume: z.strictObject({
    scope: z.string().regex(/^[a-f0-9]{64}$/),
    commands: z.array(z.tuple([z.string(), z.string().regex(/^[a-f0-9]{64}$/)])),
    checkpoint: z.looseObject({
      version: z.number().int().positive(), searchVersion: z.number().int().positive(),
      cacheKey: z.string().regex(/^[a-f0-9]{64}$/), sourceSha256: z.string().regex(/^[a-f0-9]{64}$/),
      complete: z.boolean(), candidates: z.array(z.looseObject({ samplePaths: z.array(absoluteLocalPath) })),
      sampleHashes: z.array(z.array(z.string().regex(/^[a-f0-9]{64}$/))),
      sourcePreparation: z.looseObject({ identity: z.string().regex(/^[a-f0-9]{64}$/), samples: z.array(z.unknown()) }),
      partialSamples: z.array(z.looseObject({ samplePath: absoluteLocalPath, sampleIndex: z.number().int().nonnegative() })),
      partialSampleHashes: z.array(z.string().regex(/^[a-f0-9]{64}$/)),
    }),
  }).optional(),
  measurementVersion: z.number().int().positive().optional(),
  searchVersion: z.number().int().positive().optional(),
  expectedCapabilityFingerprint: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  expectedMeasurementFingerprint: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  samplePositions: z.array(z.number().min(0).max(1)).min(1).optional(),
  sampleDurationSeconds: z.number().positive().optional(),
  targetCodec: codec.optional(),
  encoderPolicy: z.enum(['automatic', 'hardware', 'software']).optional(),
  gpuId: z.string().min(1).optional(),
  qualityProfile: z.enum(['transparent', 'balanced', 'maximum_savings']).optional(),
  /** Explicit opt-in to the cardinality-aware discovery strategy. */
  solverKind: z.enum(['current-adaptive', 'hybrid-adaptive-lexicographic', 'anchored-replacement-experimental']).optional(),
  grainPolicy: z.enum(['preserve', 'remove']).optional(),
  outputContainer: z.enum(['mkv', 'mp4']).optional(),
  videoRateCeiling: z.number().finite().positive().optional(),
  ffmpegPath: z.union([absoluteLocalPath, z.literal('ffmpeg')]).optional(),
  ffprobePath: z.union([absoluteLocalPath, z.literal('ffprobe')]).optional(),
  timeoutSeconds: z.number().int().min(1).max(86400).optional(),
}).superRefine((request, ctx) => {
  if (request.solverKind === 'anchored-replacement-experimental' && (request.outputPath || request.reviewDirectory))
    ctx.addIssue({ code: 'custom', message: 'Anchored discovery is available; selected output execution requires qualified evidence' })
  if (request.reviewDirectory && (request.outputPath || !request.targetCodec || !request.expectedSourceKey || request.videoRateCeiling === undefined))
    ctx.addIssue({ code: 'custom', message: 'Review samples require a source filesystem identity key, target codec and video-rate ceiling, without output publication' })
  if (request.reviewResume && !request.reviewDirectory)
    ctx.addIssue({ code: 'custom', message: 'Resume evidence requires a review workspace' })
  if (request.gpuId && request.encoderPolicy !== 'hardware')
    ctx.addIssue({ code: 'custom', message: 'A GPU ID requires hardware encoder policy' })
  if (Boolean(request.ffmpegPath) !== Boolean(request.ffprobePath))
    ctx.addIssue({ code: 'custom', message: 'FFmpeg and FFprobe paths must be supplied together' })
  if (request.outputPath && request.videoRateCeiling !== undefined)
    ctx.addIssue({ code: 'custom', message: 'A video-rate ceiling is a measurement-only constraint' })
  if (request.outputPath && request.outputContainer && path.extname(request.outputPath).toLowerCase() !== '.' + request.outputContainer)
    ctx.addIssue({ code: 'custom', message: 'Output container differs from output path extension' })
})
export const verifyOutputRequest = z.strictObject({
  protocolVersion: z.literal(protocolVersion),
  operation: z.literal('verify-output'),
  measurementVersion: z.number().int().positive(),
  sourcePath: absoluteLocalPath,
  outputPath: absoluteLocalPath,
  outputDirectory: absoluteLocalPath,
  durationMs: z.number().finite().positive(),
  qualityProfile: z.enum(['transparent', 'balanced', 'maximum_savings']),
  samplePositions: z.array(z.number().min(0).max(1)).min(1).optional(),
  referenceFilter: z.string().optional(),
  referenceInputArgs: z.array(z.string()).optional(),
  approvedFinalist: z.strictObject({
    plan: z.strictObject({
      independent: z.literal(true),
      positions: z.array(z.number().min(0).max(1)).min(1),
      windows: z.array(z.strictObject({ startSeconds: z.number().nonnegative(), durationSeconds: z.number().positive() })).min(1),
      overlaps: z.array(z.strictObject({ windowIndex: z.number().int().nonnegative(), with: z.string() })).length(0),
    }),
    // Preserve the complete receipt, including structural and per-window evidence.
    // Its metric semantics and the exact approved window plan are checked by the
    // existing MeasuredOptimizationService, not by a second quality policy.
    measurement: z.looseObject({
      vmafMean: z.number().min(0).max(100),
      vmafP5: z.number().min(0).max(100),
      cambiMean: z.number().nonnegative(),
      metricBasis: z.looseObject({ model: z.string() }),
    }),
  }),
  ffmpegPath: z.union([absoluteLocalPath, z.literal('ffmpeg')]),
  ffprobePath: z.union([absoluteLocalPath, z.literal('ffprobe')]),
})
export const identifySourceRequest = z.strictObject({
  protocolVersion: z.literal(protocolVersion),
  operation: z.literal('identify-source'),
  sourcePath: absoluteLocalPath,
  expectedSourceKey: z.string().regex(/^[a-f0-9]{64}$/).optional(),
})
/** Selected execution consumes producer evidence, not executable arguments.
 * The engine re-resolves every binding and loads exact authoritative rows. */
const digest = z.string().regex(/^[a-f0-9]{64}$/)
export const selectionReceipt = z.strictObject({
  version: z.literal(1),
  sourceKey: digest, measurementScope: digest, auditScope: digest,
  measurementVersion: z.number().int().positive(), searchVersion: z.number().int().positive(),
  capabilityFingerprint: digest, measurementFingerprint: digest, commandFingerprint: digest,
  candidateKey: z.string().min(1).max(2048), tuningResponseFingerprint: digest, auditResponseFingerprint: digest,
  qualityProfile: z.enum(['transparent','balanced','maximum_savings']),
  grainPolicy: z.enum(['preserve','remove']), outputContainer: z.enum(['mkv','mp4']),
  targetCodec: codec.optional(), encoderPolicy: z.enum(['automatic','hardware','software']),
  gpuId: z.string().min(1).optional(),
  samplePositions: z.array(z.number().min(0).max(1)).min(1),
  sampleDurationSeconds: z.number().finite().positive(),
  auditPlan: z.strictObject({
    independent: z.literal(true),
    positions: z.array(z.number().min(0).max(1)).min(1),
    windows: z.array(z.strictObject({startSeconds:z.number().finite().nonnegative(),durationSeconds:z.number().finite().positive()})).min(1),
    overlaps: z.array(z.strictObject({windowIndex:z.number().int().nonnegative(),with:z.string()})).length(0),
  }),
  qualification: z.enum(['independently-measured-relative-recommendation','calibrated-full-file-recommendation']),
  qualificationScope: digest.optional(), calibrationFingerprint: digest.optional(), qualificationObservationFingerprint:digest.optional(),
  samplingPlanKey: digest.optional(),
  qualificationTimingMode: z.enum(['parallel-source-adaptive-score-v2','parallel-source-adaptive-pipeline-v1','parallel-stages-v1','parallel-stages-score2-v1']).optional(),
}).superRefine((receipt,ctx)=>{
  const calibrated=receipt.qualification==='calibrated-full-file-recommendation'
  if(calibrated!==Boolean(receipt.qualificationScope&&receipt.calibrationFingerprint&&receipt.qualificationObservationFingerprint)||
    (!calibrated&&(receipt.qualificationScope||receipt.calibrationFingerprint||receipt.qualificationObservationFingerprint)))
    ctx.addIssue({code:'custom',message:'Calibrated selections require a complete calibration binding'})
  if((receipt.samplingPlanKey!==undefined||receipt.qualificationTimingMode!==undefined)&&!calibrated)
    ctx.addIssue({code:'custom',message:'Frozen sampling and timing scope require calibrated selection'})
})
export const encodeSelectionRequest = z.strictObject({
  protocolVersion: z.literal(protocolVersion), operation: z.literal('encode-selection'),
  sourcePath: absoluteLocalPath, outputPath: absoluteLocalPath, expectedSourceKey: digest,
  selection: selectionReceipt,
  ffmpegPath: z.union([absoluteLocalPath,z.literal('ffmpeg')]).optional(),
  ffprobePath: z.union([absoluteLocalPath,z.literal('ffprobe')]).optional(),
}).superRefine((request,ctx)=>{
  if(request.expectedSourceKey!==request.selection.sourceKey)
    ctx.addIssue({code:'custom',message:'Selection source identity mismatch'})
  if(path.extname(request.outputPath).toLowerCase()!=='.'+request.selection.outputContainer)
    ctx.addIssue({code:'custom',message:'Selected output container mismatch'})
  if(request.selection.gpuId&&request.selection.encoderPolicy!=='hardware')
    ctx.addIssue({code:'custom',message:'Selected GPU requires hardware encoder policy'})
  if(Boolean(request.ffmpegPath)!==Boolean(request.ffprobePath))
    ctx.addIssue({code:'custom',message:'FFmpeg and FFprobe paths must be supplied together'})
})
export const capabilitiesRequest = z.strictObject({
  protocolVersion: z.literal(protocolVersion),
  operation: z.literal('capabilities'),
  refreshCapabilities: z.boolean().optional(),
  ffmpegPath: z.union([absoluteLocalPath, z.literal('ffmpeg')]).optional(),
  ffprobePath: z.union([absoluteLocalPath, z.literal('ffprobe')]).optional(),
}).superRefine((request, ctx) => {
  if (Boolean(request.ffmpegPath) !== Boolean(request.ffprobePath))
    ctx.addIssue({ code: 'custom', message: 'FFmpeg and FFprobe paths must be supplied together' })
})
export const productionRequest = z.union([optimizeRequest, verifyOutputRequest, identifySourceRequest, encodeSelectionRequest, capabilitiesRequest])


/** Stable terminal errors. Operation identifies the failed request; malformed inputs
 * use "request" because their claimed operation is not authoritative. */
export const requestErrorEnvelope = z.strictObject({
  protocolVersion: z.literal(protocolVersion),
  operation: z.enum(['request', 'identify-source', 'capabilities', 'discover', 'review', 'encode', 'encode-selection', 'verify-output']),
  error: z.strictObject({
    kind: z.enum(['invalid-request', 'request-failed', 'verification-failed', 'review-failed', 'quality-regression', 'cancelled', 'termination-unconfirmed']),
    message: z.string().min(1),
  }),
})
