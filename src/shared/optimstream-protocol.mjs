import path from 'node:path'
import { z } from 'zod'
import { recommendationUtilityAxes } from '../main/services/OptimStreamRecommendationSet.mjs'
import { candidateEncodingKey, optimStreamCommandFingerprint } from '../main/services/transcoding/OptimStreamSourceIdentity.mjs'
import { isOptimizationMetricBasis, sameOptimizationMetricContract, isComparableOptimStreamObservation } from '../main/services/OptimizationMetricContract.mjs'

/** Authoritative public executable request contract. Keep runtime validation here. */
export const codec = z.enum(['hevc', 'av1'])
export const protocolVersion = 2
const absoluteLocalPath = z.string().refine(value => path.isAbsolute(value), 'Expected an absolute path')
const exportBudgetSeconds = z.number().int().min(1).max(86400).optional()
const digest = z.string().regex(/^[a-f0-9]{64}$/)
const ffmpegTool = z.union([absoluteLocalPath, z.literal('ffmpeg')])
const ffprobeTool = z.union([absoluteLocalPath, z.literal('ffprobe')])
const subtitleSelectionPolicy = z.strictObject({
  language: z.string().optional(), forced: z.boolean().optional(),
  hearingImpaired: z.boolean().optional(), title: z.string().optional(),
})
const streamSelectionPolicy = z.union([
  z.strictObject({
    audio: z.literal('all'), subtitle: z.literal('all'), subtitleLanguageWhitelist: z.array(z.string()).optional(),
    defaultSubtitle: z.union([z.enum(['preserve', 'none']), subtitleSelectionPolicy]).optional(),
  }),
  z.strictObject({
    audio: z.literal('original-and-protected'), originalLanguage: z.string(), subtitle: z.literal('all'),
    subtitleLanguageWhitelist: z.array(z.string()).optional(),
    defaultSubtitle: z.union([z.enum(['preserve', 'none']), subtitleSelectionPolicy]).optional(),
  }),
  z.strictObject({
    audio: z.literal('explicit'), audioIndexes: z.array(z.number().int().nonnegative()), subtitle: z.literal('all'),
    subtitleLanguageWhitelist: z.array(z.string()).optional(),
    defaultSubtitle: z.union([z.enum(['preserve', 'none']), subtitleSelectionPolicy]).optional(),
  }),
])
const audioConversion = z.strictObject({
  sourceIndex: z.number().int().nonnegative(), codec: z.enum(['aac', 'ac3', 'eac3']),
  bitrateKbps: z.number().finite().int().positive(),
})
const audioConversions = z.array(audioConversion).superRefine((conversions, ctx) => {
  const sourceIndexes = new Set()
  conversions.forEach((conversion, index) => {
    if (sourceIndexes.has(conversion.sourceIndex))
      ctx.addIssue({ code: 'custom', path: [index, 'sourceIndex'], message: 'Audio conversion source indexes must be unique' })
    sourceIndexes.add(conversion.sourceIndex)
  })
})
const mediaToolsPaired = (request, ctx) => {
  if (Boolean(request.ffmpegPath) !== Boolean(request.ffprobePath))
    ctx.addIssue({ code: 'custom', message: 'FFmpeg and FFprobe paths must be supplied together' })
}
export const optimizeRequest = z.strictObject({
  protocolVersion: z.literal(protocolVersion),
  sourcePath: absoluteLocalPath,
  expectedSourceKey: digest.optional(),
  reviewDirectory: absoluteLocalPath.optional(),
  reviewResume: z.strictObject({
    scope: digest,
    commands: z.array(z.tuple([z.string(), digest])),
    checkpoint: z.looseObject({
      version: z.number().int().positive(), searchVersion: z.number().int().positive(),
      cacheKey: digest, sourceSha256: digest,
      complete: z.boolean(), candidates: z.array(z.looseObject({ samplePaths: z.array(absoluteLocalPath) })),
      sampleHashes: z.array(z.array(digest)),
      sourcePreparation: z.looseObject({ identity: digest, samples: z.array(z.unknown()) }),
      partialSamples: z.array(z.looseObject({ samplePath: absoluteLocalPath, sampleIndex: z.number().int().nonnegative() })),
      partialSampleHashes: z.array(digest),
    }),
  }).optional(),
  measurementVersion: z.number().int().positive().optional(),
  searchVersion: z.number().int().positive().optional(),
  expectedCapabilityFingerprint: digest.optional(),
  expectedMeasurementFingerprint: digest.optional(),
  samplePositions: z.array(z.number().min(0).max(1)).min(1).optional(),
  sampleDurationSeconds: z.number().positive().optional(),
  streamSelection: streamSelectionPolicy.optional(),
  audioConversions: audioConversions.optional(),
  targetCodec: codec.optional(),
  encoderPolicy: z.enum(['automatic', 'hardware', 'software']).optional(),
  gpuId: z.string().min(1).optional(),
  qualityProfile: z.enum(['transparent', 'balanced', 'maximum_savings']).optional(),
  grainPolicy: z.enum(['preserve', 'remove']).optional(),
  outputContainer: z.enum(['mkv', 'mp4']).optional(),
  ffmpegPath: ffmpegTool.optional(),
  ffprobePath: ffprobeTool.optional(),
  timeoutSeconds: z.number().int().min(1).max(86400).optional(),
}).superRefine((request, ctx) => {
  if (request.reviewDirectory && !request.expectedSourceKey)
    ctx.addIssue({ code: 'custom', message: 'Review samples require a source filesystem identity key' })
  if (request.reviewResume && !request.reviewDirectory)
    ctx.addIssue({ code: 'custom', message: 'Resume evidence requires a review workspace' })
  if (request.gpuId && request.encoderPolicy !== 'hardware')
    ctx.addIssue({ code: 'custom', message: 'A GPU ID requires hardware encoder policy' })
  if (request.audioConversions?.length)
    ctx.addIssue({ code: 'custom', path: ['audioConversions'], message: 'Discovery audio conversions require measured producer proof' })
  mediaToolsPaired(request, ctx)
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
  grainPolicy: z.enum(['preserve', 'remove']).optional(),
  referenceFilter: z.string().optional(),
  referenceInputArgs: z.array(z.string()).optional(),
  recommendationTier: z.literal('space-saver').optional(),
  minimumSavingsFraction: z.number().finite().gt(0).lt(1).optional(),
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
  ffmpegPath: ffmpegTool,
  ffprobePath: ffprobeTool,
}).superRefine((request,ctx)=>{
  if(Boolean(request.recommendationTier)!==Boolean(request.minimumSavingsFraction)||request.recommendationTier&&request.qualityProfile==='transparent')
    ctx.addIssue({code:'custom',message:'Space-saver verification requires an explicit saving margin and non-transparent profile'})
})
export const identifySourceRequest = z.strictObject({
  protocolVersion: z.literal(protocolVersion),
  operation: z.literal('identify-source'),
  sourcePath: absoluteLocalPath,
  expectedSourceKey: digest.optional(),
})
/** Selected execution consumes producer evidence, not executable arguments.
 * The engine re-resolves every binding and loads exact authoritative rows. */
export const selectionReceipt = z.strictObject({
  version: z.literal(1),
  sourceKey: digest, measurementScope: digest, auditScope: digest,
  measurementVersion: z.number().int().positive(), searchVersion: z.number().int().positive(),
  capabilityFingerprint: digest, measurementFingerprint: digest, commandFingerprint: digest,
  candidateKey: z.string().min(1).max(2048), tuningResponseFingerprint: digest, auditResponseFingerprint: digest,
  qualityProfile: z.enum(['transparent','balanced','maximum_savings']),
  recommendationTier: z.literal('space-saver').optional(),
  minimumSavingsFraction: z.number().finite().gt(0).lt(1).optional(),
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
  qualification: z.enum(['independently-measured-relative-recommendation','calibrated-full-file-recommendation','audited-staging-recommendation']),
  qualificationScope: digest.optional(), calibrationFingerprint: digest.optional(), qualificationObservationFingerprint:digest.optional(),
  samplingPlanKey: digest.optional(),
  qualificationTimingMode: z.enum(['parallel-source-adaptive-score-v2','parallel-source-adaptive-pipeline-v1','parallel-stages-v1','parallel-stages-score2-v1','desktop-review']).optional(),
  streamSelection: streamSelectionPolicy.optional(),
  audioConversions: audioConversions.optional(),
}).superRefine((receipt,ctx)=>{
  const calibrated=receipt.qualification==='calibrated-full-file-recommendation'
  const staged=receipt.qualification==='audited-staging-recommendation'
  if(Boolean(receipt.recommendationTier)!==Boolean(receipt.minimumSavingsFraction)||receipt.recommendationTier&&(!staged||receipt.qualityProfile==='transparent'))
    ctx.addIssue({code:'custom',message:'Space-saver selection requires an audited staging receipt and explicit saving margin'})
  if((calibrated||staged)!==Boolean(receipt.qualificationScope&&receipt.qualificationObservationFingerprint)||
    calibrated!==Boolean(receipt.calibrationFingerprint)||
    (!calibrated&&!staged&&(receipt.qualificationScope||receipt.qualificationObservationFingerprint)))
    ctx.addIssue({code:'custom',message:'Anchored selections require a complete evidence binding; only calibrated selections carry a calibration fingerprint'})
  if((receipt.samplingPlanKey!==undefined||receipt.qualificationTimingMode!==undefined)&&!calibrated&&!staged)
    ctx.addIssue({code:'custom',message:'Frozen sampling and timing scope require anchored selection'})
})
/** A producer may publish exact durable staging receipts before optional work.
 * This progress evidence is not a terminal discovery or verified-output result. */
export const qualifiedPanelSealedEvidence = z.strictObject({
  qualification: z.literal('audited-staging-recommendation'),
  selectionReceipts: z.array(selectionReceipt).min(1).max(3),
  optimalityCertified: z.literal(false),
  publicationQualified: z.literal(false),
}).superRefine((evidence,ctx)=>{
  const receipts=evidence.selectionReceipts
  if(receipts.some(receipt=>receipt.qualification!==evidence.qualification||receipt.sourceKey!==receipts[0].sourceKey)||
    new Set(receipts.map(receipt=>receipt.candidateKey)).size!==receipts.length)
    ctx.addIssue({code:'custom',message:'Sealed panel receipts must be distinct audited staging selections for one source'})
})
const selectedMediaRequest = {
  protocolVersion: z.literal(protocolVersion),
  sourcePath: absoluteLocalPath, outputPath: absoluteLocalPath, expectedSourceKey: digest,
  selection: selectionReceipt,
  ffmpegPath: ffmpegTool.optional(), ffprobePath: ffprobeTool.optional(),
}
function validateSelectedMediaRequest(request,ctx) {
  if(request.selection.qualification==='independently-measured-relative-recommendation')
    ctx.addIssue({code:'custom',message:'Selected production execution requires an audited staging or calibrated full-file receipt'})
  if(request.expectedSourceKey!==request.selection.sourceKey)
    ctx.addIssue({code:'custom',message:'Selection source identity mismatch'})
  if(path.extname(request.outputPath).toLowerCase()!=='.'+request.selection.outputContainer)
    ctx.addIssue({code:'custom',message:'Selected output container mismatch'})
  if(request.selection.gpuId&&request.selection.encoderPolicy!=='hardware')
    ctx.addIssue({code:'custom',message:'Selected GPU requires hardware encoder policy'})
  mediaToolsPaired(request, ctx)
}
export const encodeSelectionRequest = z.strictObject({
  ...selectedMediaRequest, operation: z.literal('encode-selection'),
  encodeTimeoutSeconds: exportBudgetSeconds,
  verificationTimeoutSeconds: exportBudgetSeconds,
}).superRefine((request,ctx)=>{
  validateSelectedMediaRequest(request, ctx)
})
/** A caller explicitly requests one presentation-only sample from the frozen
 * audit plan. It never issues quality, selection or publication authority. */
export const previewSelectionRequest = z.strictObject({
  ...selectedMediaRequest, operation: z.literal('preview-selection'),
  sampleIndex: z.number().int().nonnegative(), timeoutSeconds: z.number().int().min(1).max(86400),
}).superRefine((request,ctx)=>{
  validateSelectedMediaRequest(request, ctx)
  if(request.sampleIndex>=request.selection.auditPlan.windows.length)
    ctx.addIssue({code:'custom',message:'Preview index is outside the frozen audit plan'})
})
export const capabilitiesRequest = z.strictObject({
  protocolVersion: z.literal(protocolVersion),
  operation: z.literal('capabilities'),
  refreshCapabilities: z.boolean().optional(),
  ffmpegPath: ffmpegTool.optional(),
  ffprobePath: ffprobeTool.optional(),
}).superRefine(mediaToolsPaired)
export const productionRequest = z.union([optimizeRequest, verifyOutputRequest, identifySourceRequest, encodeSelectionRequest, previewSelectionRequest, capabilitiesRequest])

/** All production discovery, including ordinary review, uses the canonical anchored engine. */
export function resolveProductionDiscoverySolver(request) {
  if (request.operation !== undefined) return undefined
  return 'anchored-replacement-experimental'
}


/** Stable terminal errors. Operation identifies the failed request; malformed inputs
 * use "request" because their claimed operation is not authoritative. */
export const requestErrorEnvelope = z.strictObject({
  protocolVersion: z.literal(protocolVersion),
  operation: z.enum(['request', 'identify-source', 'capabilities', 'discover', 'review', 'encode', 'encode-selection', 'preview-selection', 'verify-output']),
  error: z.strictObject({
    kind: z.enum(['invalid-request', 'request-failed', 'verification-failed', 'review-failed', 'quality-regression', 'cancelled', 'termination-unconfirmed']),
    message: z.string().min(1),
  }),
})

/** Display only: all role keys come from the one selected recommendation set.
 * Coincident roles refer to one row; absent roles never trigger a new selection. */
export function anchoredRecommendationRoles(set,unavailableReason){
  const keys=set?.keys??[]
  if(!keys.length)return {
    quality:{reason:unavailableReason},balanced:{reason:unavailableReason},
    spaceSaver:{reason:unavailableReason}
  }
  const qualityKey=keys.find(key=>set.qualityAnchorKeys?.includes(key))
  const balancedKey=keys.find(key=>key===set.balancedKey)
  const hasHigh=keys.some(key=>key!==set.spaceSaverKey||set.qualityAnchorKeys?.includes(key)||key===set.balancedKey)
  return {
    quality:qualityKey?{candidateKey:qualityKey}:{reason:hasHigh?'no-retained-measured-quality-anchor':'no-high-tier-recommendation'},
    balanced:balancedKey?{candidateKey:balancedKey}:{reason:'no-retained-measured-balanced-candidate'},
    spaceSaver:set.spaceSaverKey?{candidateKey:set.spaceSaverKey}:{reason:'no-dedicated-space-saver-in-selected-set'}
  }
}

/** Exhaustion of the configured physical catalogue and all declared priced
 * action domains is a finite-search fact, not source efficiency or optimality. */
export function anchoredSearchExhausted(completion,economics,total,resolved,partial){
  return partial===false&&Number.isSafeInteger(total)&&total>0&&resolved===total&&
    completion?.status==='catalogue-exhausted'&&completion.reason==='declared-action-domain-exhausted'&&
    completion.coordinateStatus==='exhausted'&&completion.optimalityCertified===false&&
    economics?.complete===true&&economics.adequate===true&&economics.reason===completion.reason
}

/** Consume the same completed-negative receipt at validation, folder and CLI
 * boundaries. Incomplete evidence or any output rejection stays nonzero. */
export function comparableRowsInMetricContract(rows,metricBasis){
  if(!Array.isArray(rows))return undefined
  const comparable=rows.filter(row=>row&&isComparableOptimStreamObservation(row))
  return comparable.length&&comparable.every(row=>sameOptimizationMetricContract(metricBasis,row.metricBasis))?
    comparable:undefined
}

export function completeObservedAuditPanelKeys(panel,plan,metricBasis){
  const windows=plan?.windows
  const count=windows?.length
  if(plan?.independent!==true||!Array.isArray(windows)||!count||
    windows.some((window,i)=>!Number.isFinite(window?.startSeconds)||window.startSeconds<0||
      !Number.isFinite(window.durationSeconds)||window.durationSeconds<=0||!Number.isFinite(window.startSeconds+window.durationSeconds)||
      windows.slice(0,i).some(prior=>window.startSeconds<prior.startSeconds+prior.durationSeconds&&prior.startSeconds<window.startSeconds+window.durationSeconds))||
    panel?.status!=='panel-observed'||
    panel.prefixes?.at(-1)?.blocks!==count||panel.recommendations?.length!==0||
    !Array.isArray(panel.replacementPool?.keys)||!panel.replacementPool.keys.length||
    !Array.isArray(panel.observations))return undefined
  const keys=new Set(panel.replacementPool.keys)
  for(const event of panel.replacementEvents??[])for(const key of event.nominated??[])keys.add(key)
  const blocksByKey=new Map([...keys].map(key=>[key,new Set()]))
  for(const row of panel.observations){
    if(!row?.candidate||!row.measurement||row.status!=='observed'||!isComparableOptimStreamObservation(row.measurement)||
      candidateEncodingKey(row.candidate)!==candidateEncodingKey(row.measurement)||
      !sameOptimizationMetricContract(metricBasis,row.measurement.metricBasis)||
      !Number.isSafeInteger(row.block)||row.block<0||row.block>=count)return undefined
    // Stored independent audit blocks already bind the approved scope.
    // The report's compact coordinate lacks metric metadata; its actual
    // one-window observation must bind the ordinal to the planned geometry.
    const actual=row.measurement.qualityWindows
    const expected=windows[row.block]
    if(!/^[a-f0-9]{64}$/.test(row.measurement.sampleResponseFingerprint??'')||
      !Array.isArray(actual)||actual.length!==1||actual[0]?.startSeconds!==expected.startSeconds||
      actual[0]?.durationSeconds!==expected.durationSeconds||!Number.isSafeInteger(actual[0]?.frames)||actual[0].frames<=0)return undefined
    const blocks=blocksByKey.get(candidateEncodingKey(row.candidate))
    if(!blocks||blocks.has(row.block))return undefined
    blocks.add(row.block)
  }
  return [...blocksByKey.values()].every(blocks=>blocks.size===count)?keys:undefined
}

export function completedObservedNoQualification(report){
  const validation=report?.finalistValidation
  const reason=report?.recommendationUnavailableReason
  const expectedStatus=reason==='completed-independent-panel-no-qualifier'?'no-audited-qualifier':
    ['no-observed-quality-gate-pass','observed-size-or-space-saver-margin-unmet'].includes(reason)?
      'not-started-no-observed-qualifier':undefined
  return report?.decision==='observed-no-qualification'&&report.searchCompleteness==='catalogue-exhausted'&&
    anchoredSearchExhausted(report.jointSearchCompletion,report.acquisitionEconomics,
      report.catalogueCoverage?.total,report.catalogueCoverage?.resolved,report.partial)&&
    comparableRowsInMetricContract(report.measurements,report.scoringEvidence)!==undefined&&
    Array.isArray(report.recommendations)&&report.recommendations.length===0&&
    Array.isArray(report.selectionReceipts??[])&&(report.selectionReceipts??[]).length===0&&
    report.selected===undefined&&report.encoding===undefined&&
    Number.isFinite(report.maximumOutputBytesPerSecond)&&report.maximumOutputBytesPerSecond>0&&
    expectedStatus!==undefined&&validation?.status===expectedStatus&&validation.reason===reason&&
    (expectedStatus!=='no-audited-qualifier'||
      Number.isSafeInteger(validation.plannedBlocks)&&validation.plannedBlocks>0&&
      validation.completedBlocks===validation.plannedBlocks&&validation.plan?.windows?.length===validation.plannedBlocks&&
      completeObservedAuditPanelKeys(report.recommendationPanel,validation.plan,report.scoringEvidence)!==undefined)
}

/** Stable anchored discovery result. Validate public fields and cross-field
 * evidence bindings without parsing large diagnostic arrays or duplicating
 * the existing producer-issued selection receipt schema. */
export function validateAnchoredDiscoveryReport(report,expectedSourceKey){
  const fail=reason=>{throw new Error('Invalid anchored discovery report: '+reason)}
  const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
  const positive=value=>Number.isFinite(value)&&value>0
  const nonempty=value=>typeof value==='string'&&value.length>0
  const quality=value=>Number.isFinite(value)&&value>=0&&value<=100
  if(report?.sourceIdentity?.kind!=='filesystem-v1'||!hash(report.sourceIdentity.key)||
    expectedSourceKey!==undefined&&report.sourceIdentity.key!==expectedSourceKey||
    !Number.isSafeInteger(report.sourceBytes)||report.sourceBytes<=0||
    String(report.sourceBytes)!==report.sourceIdentity.bytes||!positive(report.durationSeconds))fail('source identity or dimensions')
  if(!Array.isArray(report.recommendations)||report.recommendations.length>3)fail('recommendation cardinality')
  if(report.qualityChoices!==undefined)fail('duplicate quality tier choices')
  const receipts=report.selectionReceipts??[]
  if(!Array.isArray(receipts)||receipts.length>3)fail('selection receipts')
  if(report.decision==='unsupported-scoring-domain'){
    if(!nonempty(report.scoringEligibility?.code)||!nonempty(report.scoringEligibility?.message)||
      report.recommendations.length||receipts.length||report.recommendationSet!==undefined||
      !nonempty(report.recommendationUnavailableReason))fail('unsupported scoring outcome')
    if(JSON.stringify(report.recommendationRoles)!==JSON.stringify(anchoredRecommendationRoles(undefined,report.recommendationUnavailableReason)))
      fail('recommendation roles')
    return report
  }
  if(report.solverKind!=='anchored-replacement-experimental'||
    !['incomplete','catalogue-exhausted','estimated-convergence','calibrated-convergence'].includes(report.searchCompleteness)||
    typeof report.partial!=='boolean'||report.partial!==(report.searchCompleteness==='incomplete')||
    !nonempty(report.decision)||!hash(report.measurementScope)||!hash(report.measurementFingerprint)||
    !hash(report.hardwareSnapshotFingerprint)||!Number.isSafeInteger(report.measurementVersion)||report.measurementVersion<=0||
    !Number.isSafeInteger(report.searchVersion)||report.searchVersion<=0||!isOptimizationMetricBasis(report.scoringEvidence))
    fail('search or measurement scope')
  if(!nonempty(report.stopReason)&&!nonempty(report.catalogueCoverage?.stop))fail('stop reason')
  if(report.decision==='observed-no-qualification'&&!completedObservedNoQualification(report))
    fail('completed no-qualification evidence')
  const keys=new Set(),qualified=[]
  const allowed=['relative-sample-recommendation','research-prefix-relative-recommendation',
    'adaptively-audited-relative-recommendation','independently-measured-relative-recommendation','calibrated-full-file-recommendation','audited-staging-recommendation']
  for(const row of report.recommendations){
    const key=row?.candidateKey
    if(!nonempty(row?.encoder)||!nonempty(row?.preset)||!Number.isFinite(row?.quality)||
      !nonempty(key)||key!==candidateEncodingKey(row)||keys.has(key)||!sameOptimizationMetricContract(report.scoringEvidence,row.metricBasis)||
      !positive(row.outputBytes)||!positive(row.sampledDurationSeconds)||!quality(row.vmafMean)||!quality(row.vmafP5)||
      !Number.isFinite(row.cambiMean)||row.cambiMean<0||row.incompleteMeasurement===true||row.qualityRejectedReason||row.playbackBlockers?.length)
      fail('candidate coordinate or scoring evidence')
    keys.add(key)
    if(!Number.isSafeInteger(row.estimatedOutputBytes)||row.estimatedOutputBytes<=0||
      !Number.isSafeInteger(row.estimatedSavingsBytes)||row.estimatedSavingsBytes<=0||
      row.estimatedOutputBytes+row.estimatedSavingsBytes!==report.sourceBytes||
      row.estimatedSavingsPercent!==100*row.estimatedSavingsBytes/report.sourceBytes||
      !nonempty(row.projectionBasis)||!quality(row.recommendationQuality?.mean)||!quality(row.recommendationQuality?.p5)||
      !['primary-reference','symmetric-filtered'].includes(row.recommendationQuality?.basis))
      fail('whole-file projection')
    if(row.estimatedEncodingSeconds===undefined?!nonempty(row.estimatedEncodingSecondsUnavailableReason):
      !positive(row.estimatedEncodingSeconds)||row.estimatedEncodingSecondsUnavailableReason!==undefined)
      fail('encoding time availability')
    if(!['mkv','mp4'].includes(row.outputContainer)||!Array.isArray(row.ffmpegArgs)||
      row.ffmpegArgs.some(arg=>typeof arg!=='string')||row.ffmpegArgs.filter(arg=>arg==='<input>').length!==1||
      row.ffmpegArgs.at(-1)!=='<output>'||!allowed.includes(row.qualification))
      fail('command or qualification')
    if(['calibrated-full-file-recommendation','audited-staging-recommendation'].includes(row.qualification)){
      const receipt=selectionReceipt.parse(row.selectionReceipt)
      if(receipt.qualification!==row.qualification||receipt.sourceKey!==report.sourceIdentity.key||
        receipt.measurementScope!==report.measurementScope||receipt.measurementFingerprint!==report.measurementFingerprint||
        receipt.capabilityFingerprint!==report.hardwareSnapshotFingerprint||receipt.measurementVersion!==report.measurementVersion||
        receipt.searchVersion!==report.searchVersion||receipt.candidateKey!==key||receipt.outputContainer!==row.outputContainer||
        receipt.recommendationTier!==row.recommendationTier||receipt.minimumSavingsFraction!==row.minimumSavingsFraction||
        receipt.auditResponseFingerprint!==row.sampleResponseFingerprint||
        receipt.commandFingerprint!==optimStreamCommandFingerprint(row.ffmpegArgs)||
        receipt.qualificationScope!==(row.qualification==='audited-staging-recommendation'?report.fullFilePolicyScope:report.fullFileQualificationScope))
        fail('anchored selection receipt binding')
      qualified.push(row.selectionReceipt)
    }else if(row.selectionReceipt!==undefined)fail('unqualified candidate contains an execution receipt')
    if(row.recommendationTier!==undefined&&(row.recommendationTier!=='space-saver'||!positive(row.minimumSavingsFraction)||row.minimumSavingsFraction>=1||
      row.estimatedSavingsBytes<Math.ceil(report.sourceBytes*row.minimumSavingsFraction)))fail('space-saver projected margin')
    if(row.qualification==='relative-sample-recommendation'&&!nonempty(row.qualificationReason))
      fail('provisional reason')
  }
  const set=report.recommendationSet
  if(set!==undefined){
    if(!Array.isArray(set.keys)||JSON.stringify(set.keys)!==JSON.stringify([...keys])||
      !Array.isArray(set.qualityAnchorKeys)||set.qualityAnchorKeys.some(key=>!nonempty(key))||
      new Set(set.qualityAnchorKeys).size!==set.qualityAnchorKeys.length||
      (set.balancedKey!==undefined&&(!nonempty(set.balancedKey)||!set.keys.includes(set.balancedKey)))||
      ![['mean','p5','savings'],['mean','p5','savings','encode-effort']].some(axes=>JSON.stringify(axes)===JSON.stringify(set.axes))||
      (set.axes.length===4?!positive(set.effortReference):set.effortReference!==undefined)||
      JSON.stringify(set.utilityAxes)!==JSON.stringify(recommendationUtilityAxes(set.effortReference))||
      !Array.isArray(set.bounds)||set.bounds.length!==(set.keys.length?3:0)||
      set.bounds.some((b,i)=>b.k!==i+1||![b.lower,b.upper,b.gap].every(Number.isFinite)||
        b.lower<0||b.upper>1+Number.EPSILON*16||b.upper<b.lower||b.gap!==b.upper-b.lower))
      fail('measured recommendation set binding')
    const highRows=report.recommendations.filter(row=>row.recommendationTier!=='space-saver')
    // The ordinary selector protects its first measured quality anchor.
    // Explicit calibrated cardinality may retain a different audited high
    // coordinate under its existing simultaneous bound; do not relabel it.
    if(highRows.length&&report.recommendationQualification!=='calibrated-full-file-recommendation'&&
      !set.qualityAnchorKeys.includes(set.keys[0]))fail('quality anchor recommendation role')
    const saverRows=report.recommendations.filter(row=>row.recommendationTier==='space-saver')
    if(saverRows.length>1||saverRows.some(row=>set.qualityAnchorKeys?.includes(row.candidateKey)||set.balancedKey===row.candidateKey)||
      (set.spaceSaverKey!==undefined&&!set.keys.includes(set.spaceSaverKey))||
      (saverRows[0]&&set.spaceSaverKey!==saverRows[0].candidateKey))fail('space-saver recommendation role')
    if(set.fastestObservedSampleKey!==undefined&&(!set.keys?.includes(set.fastestObservedSampleKey)||set.axes?.length!==4||
      set.fastestEvidence!=='comparable-measured-sample-effort'))fail('fastest sample recommendation binding')
  }else if(keys.size)fail('recommendations lack measured set')
  if(keys.size?report.recommendationUnavailableReason!==undefined:!nonempty(report.recommendationUnavailableReason))
    fail('recommendation availability')
  if(JSON.stringify(report.recommendationRoles)!==JSON.stringify(anchoredRecommendationRoles(set,report.recommendationUnavailableReason)))
    fail('recommendation roles')
  const executable=['calibrated-full-file-recommendation','audited-staging-recommendation'].includes(report.recommendationQualification)
  if(!['calibrated-full-file-recommendation','audited-staging-recommendation','relative-sample-recommendation',
    'research-prefix-adequate; full qualification pending','calibrated-qualification-pending',
    'independent-qualification-pending'].includes(report.recommendationQualification)||
    executable!==(keys.size>0&&qualified.length===keys.size)||
    (!executable&&qualified.length)||qualified.some(row=>row.qualification!==report.recommendationQualification)||
    JSON.stringify(receipts)!==JSON.stringify(qualified))
    fail('report qualification or selection receipt list')
  return report
}
