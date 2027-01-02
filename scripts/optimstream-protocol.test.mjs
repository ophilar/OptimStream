import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { optimStreamCommandFingerprint } from '../src/main/services/transcoding/OptimStreamSourceIdentity.mjs'
import { selectionApprovalBinding } from '../src/main/services/OptimizationFinalistValidation.mjs'
import { protocolVersion, productionRequest, requestErrorEnvelope, qualifiedPanelSealedEvidence, anchoredRecommendationRoles, validateAnchoredDiscoveryReport, resolveProductionDiscoverySolver } from '../src/shared/optimstream-protocol.mjs'

const gpuGrainRequest={backend:"vulkan-nlmeans",gpuId:"gpu-1",strength:1,patchSize:7,researchSize:15,parallelism:8}
const gpuGrainResolved={...gpuGrainRequest,deviceName:"device",deviceUuid:"01234567-89ab-cdef-0123-456789abcdef",vendorId:"10de",deviceId:"abcd",driverVersion:"driver",pixelFormat:"yuv420p10le",ffmpegFingerprint:"a".repeat(64)}
const minimal = { protocolVersion, sourcePath: path.resolve('input.mkv') }

test('production discovery always uses the canonical anchored solver', () => {
  assert.equal(resolveProductionDiscoverySolver(productionRequest.parse(minimal)), 'anchored-replacement-experimental')
  assert.equal(resolveProductionDiscoverySolver(productionRequest.parse({ ...minimal, reviewDirectory: path.resolve('review'), expectedSourceKey: 'a'.repeat(64) })), 'anchored-replacement-experimental')
  assert.equal(resolveProductionDiscoverySolver({ ...minimal, operation: 'encode-selection' }), undefined)
})

test('minimal public request needs only the protocol and a source file', () => {
  assert.deepEqual(productionRequest.parse(minimal), minimal)
  assert.equal(productionRequest.safeParse({ ...minimal, sourceIdentityMode: 'content' }).success, false)
  assert.equal(productionRequest.safeParse({ ...minimal, expectedSourceSha256: 'a'.repeat(64) }).success, false)
  assert.deepEqual(productionRequest.parse({ ...minimal, expectedSourceKey: 'a'.repeat(64) }), { ...minimal, expectedSourceKey: 'a'.repeat(64) })
  for (const request of [{ ...minimal, protocolVersion: protocolVersion + 1 },
    { protocolVersion }, { ...minimal, sourcePath: 'relative.mkv' },
    { ...minimal, unknownOption: true }]) {
    assert.equal(productionRequest.safeParse(request).success, false)
  }
})

test('explicit media tools are paired and hardware selection is deliberate', () => {
  const tools = { ffmpegPath: 'ffmpeg', ffprobePath: 'ffprobe' }
  assert.deepEqual(productionRequest.parse({ ...minimal, ...tools }), { ...minimal, ...tools })
  assert.equal(productionRequest.safeParse({ ...minimal, ffmpegPath: 'ffmpeg' }).success, false)
  assert.equal(productionRequest.safeParse({ ...minimal, gpuId: 'gpu-1' }).success, false)
  assert.equal(productionRequest.safeParse({ ...minimal, encoderPolicy: 'hardware', gpuId: 'gpu-1' }).success, true)
})

test('production discovery retains supported Totality constraint inputs', () => {
  const request = { ...minimal, expectedSourceKey: 'a'.repeat(64), targetCodec: 'hevc',
    outputContainer: 'mkv', encoderPolicy: 'automatic', qualityProfile: 'balanced', grainPolicy: 'preserve' }
  assert.deepEqual(productionRequest.parse(request), request)
})

test('discovery accepts conversion plans that can be bound to measured producer evidence',()=>{
  const streamSelection={audio:'explicit',audioIndexes:[2],subtitle:'all',defaultSubtitle:'preserve'}
  const request={...minimal,streamSelection,audioConversions:[]}
  const parsed=productionRequest.parse(request)
  assert.deepEqual(parsed,request)
  assert.deepEqual(productionRequest.parse(minimal),minimal)
  const conversions=[{sourceIndex:2,codec:'aac',bitrateKbps:192,channels:2}]
  assert.deepEqual(productionRequest.parse({...request,audioConversions:conversions}),{...request,audioConversions:conversions})
  assert.equal(productionRequest.safeParse({...request,streamSelection:{...streamSelection,extra:true}}).success,false)
})

test('CPU grain removal is accepted and retired GPU transforms are rejected',()=>{
  const request={...minimal,grainPolicy:'remove',encoderPolicy:'software'}
  assert.deepEqual(productionRequest.parse(request),request)
  for(const grainRemoval of [gpuGrainRequest,gpuGrainResolved])
    assert.equal(productionRequest.safeParse({...request,grainRemoval}).success,false)
  const verify={...minimal,operation:'verify-output',measurementVersion:38,outputPath:path.resolve('out.mkv'),
    outputDirectory:path.resolve('scratch'),durationMs:10000,qualityProfile:'balanced',grainPolicy:'remove',
    ffmpegPath:'ffmpeg',ffprobePath:'ffprobe',
    approvedFinalist:{plan:{independent:true,positions:[.5],windows:[{startSeconds:4,durationSeconds:1}],overlaps:[]},
      measurement:{vmafMean:98,vmafP5:96,cambiMean:0,metricBasis:{model:'vmaf_v1.0.16_3d0h'}}}}
  assert.deepEqual(productionRequest.parse(verify),verify)
  assert.equal(productionRequest.safeParse({...verify,grainRemoval:gpuGrainRequest}).success,false)
  assert.equal(productionRequest.safeParse({...verify,approvedFinalist:{...verify.approvedFinalist,grainRemoval:gpuGrainResolved}}).success,false)
})

test('discovery rejects direct output and accepts review without user codec or rate constraints', () => {
  const outputPath = path.resolve('output.mkv')
  assert.equal(productionRequest.safeParse({ ...minimal, outputPath }).success, false)
  const review = { reviewDirectory: path.resolve('review'), expectedSourceKey: 'a'.repeat(64) }
  assert.equal(productionRequest.safeParse({ ...minimal, ...review }).success, true)
  assert.equal(productionRequest.safeParse({ ...minimal, reviewDirectory: review.reviewDirectory }).success, false)
})

test('discovery rejects direct encode budgets', () => {
  for (const field of ['encodeTimeoutSeconds', 'verificationTimeoutSeconds']) {
    for (const invalid of [0, 1.5, 86401, '600'])
      assert.equal(productionRequest.safeParse({ ...minimal, [field]: invalid }).success, false)
    assert.equal(productionRequest.safeParse({ ...minimal, [field]: 2400 }).success, false)
  }
})
test('identity-only operation accepts only source binding inputs', () => {
  const request = { ...minimal, operation: 'identify-source' }
  assert.deepEqual(productionRequest.parse(request), request)
  assert.equal(productionRequest.safeParse({ ...request, expectedSourceKey: 'a'.repeat(64) }).success, true)
  for (const invalid of [
    { ...request, expectedSourceKey: 'short' },
    { ...request, expectedSourceSha256: 'a'.repeat(64) },
    { ...request, sourceIdentityMode: 'content' },
    { ...request, outputPath: path.resolve('output.mkv') },
    { ...request, protocolVersion: 1 },
  ]) assert.equal(productionRequest.safeParse(invalid).success, false)
})


test('legacy explicit production solver choices are rejected', () => {
  for (const solverKind of ['current-adaptive','hybrid-adaptive-lexicographic','anchored-replacement-experimental'])
    assert.equal(productionRequest.safeParse({...minimal,solverKind}).success,false)
  assert.equal(productionRequest.safeParse({...minimal,solverKind:'unknown'}).success,false)
})


test('selected execution has a strict producer receipt and rejects incompatible requests',()=>{
  const h='a'.repeat(64),selection={version:1,sourceKey:h,measurementScope:h,auditScope:h,
    measurementVersion:33,searchVersion:76,capabilityFingerprint:h,measurementFingerprint:h,commandFingerprint:h,
    candidateKey:'candidate',tuningResponseFingerprint:h,auditResponseFingerprint:h,qualityProfile:'balanced',
    grainPolicy:'preserve',outputContainer:'mkv',encoderPolicy:'automatic',samplePositions:[.1],sampleDurationSeconds:1,
    auditPlan:{independent:true,positions:[.5],windows:[{startSeconds:4,durationSeconds:1}],overlaps:[]},
    qualification:'independently-measured-relative-recommendation'}
  const request={...minimal,operation:'encode-selection',expectedSourceKey:h,outputPath:path.resolve('output.mkv'),selection}
  const timed={...request,encodeTimeoutSeconds:900,verificationTimeoutSeconds:1200}
  assert.equal(productionRequest.safeParse(timed).success, false)
  for(const field of ['encodeTimeoutSeconds','verificationTimeoutSeconds'])
    for(const invalid of [0,1.5,86401,'600'])
      assert.equal(productionRequest.safeParse({...timed,[field]:invalid}).success,false)
  assert.equal(productionRequest.safeParse(request).success, false)
  const calibrated={...selection,qualification:'calibrated-full-file-recommendation',qualificationScope:h,
    calibrationFingerprint:h,qualificationObservationFingerprint:h,samplingPlanKey:h,qualificationTimingMode:'parallel-source-adaptive-pipeline-v1'}
  assert.deepEqual(productionRequest.parse({...request,selection:calibrated}).selection,calibrated)
  const paired={...request,selection:calibrated,ffmpegPath:'ffmpeg',ffprobePath:'ffprobe'}
  assert.deepEqual(productionRequest.parse(paired),paired)
  for(const field of ['ffmpegPath','ffprobePath']){
    const {[field]:omitted,...unpaired}=paired
    assert.equal(productionRequest.safeParse(unpaired).success,false)
  }
  const {calibrationFingerprint,...binding}=calibrated
  const staged={...binding,qualification:'audited-staging-recommendation'}
  assert.deepEqual(productionRequest.parse({...request,selection:staged}).selection,staged)
  const selectedStreams={...staged,
    streamSelection:{audio:'explicit',audioIndexes:[3],subtitle:'all',subtitleLanguageWhitelist:['eng'],
      defaultSubtitle:{language:'eng',forced:false,hearingImpaired:false,title:'Main'}},
    audioConversions:[{sourceIndex:3,codec:'aac',bitrateKbps:192,channels:2}]}
  const parsedSelectedStreams=productionRequest.parse({...request,selection:selectedStreams}).selection
  assert.deepEqual(parsedSelectedStreams.streamSelection,selectedStreams.streamSelection)
  assert.deepEqual(parsedSelectedStreams.audioConversions,selectedStreams.audioConversions)
  assert.notDeepEqual(selectionApprovalBinding(staged),selectionApprovalBinding(parsedSelectedStreams))
  assert.notDeepEqual(selectionApprovalBinding(parsedSelectedStreams),selectionApprovalBinding({...parsedSelectedStreams,
    streamSelection:{...parsedSelectedStreams.streamSelection,audioIndexes:[4]}}))
  assert.notDeepEqual(selectionApprovalBinding(parsedSelectedStreams),selectionApprovalBinding({...parsedSelectedStreams,
    audioConversions:[{...parsedSelectedStreams.audioConversions[0],bitrateKbps:256}]}))
  assert.notDeepEqual(selectionApprovalBinding(parsedSelectedStreams),selectionApprovalBinding({...parsedSelectedStreams,
    audioConversions:[{...parsedSelectedStreams.audioConversions[0],channels:1}]}))
  const reorderedPolicy={defaultSubtitle:{title:'Main',hearingImpaired:false,forced:false,language:'eng'},
    subtitleLanguageWhitelist:['eng'],subtitle:'all',audioIndexes:[3],audio:'explicit'}
  assert.deepEqual(selectionApprovalBinding(parsedSelectedStreams),selectionApprovalBinding({...staged,
    streamSelection:reorderedPolicy,audioConversions:selectedStreams.audioConversions}))
  assert.deepEqual(selectionApprovalBinding(staged),selectionApprovalBinding({...staged,
    streamSelection:undefined,audioConversions:[]}))
  for(const invalidReceipt of [
    {...selectedStreams,audioConversions:[...selectedStreams.audioConversions,{sourceIndex:3,codec:'ac3',bitrateKbps:256,channels:2}]},
    {...selectedStreams,audioConversions:[{sourceIndex:-1,codec:'aac',bitrateKbps:192,channels:2}]},
    {...selectedStreams,audioConversions:[{sourceIndex:3,codec:'opus',bitrateKbps:192,channels:2}]},
    {...selectedStreams,audioConversions:[{sourceIndex:3,codec:'aac',bitrateKbps:0,channels:2}]},
    {...selectedStreams,audioConversions:[{sourceIndex:3,codec:'aac',bitrateKbps:192,channels:0}]},
    {...selectedStreams,streamSelection:{...selectedStreams.streamSelection,unexpected:true}},
    {...selectedStreams,streamSelection:{audio:'explicit',audioIndexes:[-1],subtitle:'all'}},
  ]) assert.equal(productionRequest.safeParse({...request,selection:invalidReceipt}).success,false)
  assert.equal(productionRequest.safeParse({...request,streamSelection:selectedStreams.streamSelection}).success,false)
  assert.equal(productionRequest.safeParse({...request,audioConversions:selectedStreams.audioConversions}).success,false)
  const preview={...request,operation:'preview-selection',selection:staged,sampleIndex:0,timeoutSeconds:300}
  assert.deepEqual(productionRequest.parse(preview),preview)
  assert.equal(resolveProductionDiscoverySolver(preview),undefined)
  for(const invalid of [{...preview,sampleIndex:1},{...preview,sampleIndex:-1},
    {...preview,sampleIndex:0.5},{...preview,timeoutSeconds:0},{...preview,timeoutSeconds:undefined},
    {...preview,expectedSourceKey:'b'.repeat(64)},{...preview,outputPath:path.resolve('output.mp4')},
    {...preview,selection}, {...preview,encodeTimeoutSeconds:300},{...preview,ffmpegArgs:['-y']}])
    assert.equal(productionRequest.safeParse(invalid).success,false)
  assert.deepEqual(requestErrorEnvelope.parse({protocolVersion,operation:'preview-selection',
    error:{kind:'request-failed',message:'Source changed'}}).operation,'preview-selection')
  const removed={...staged,grainPolicy:'remove',encoderPolicy:'software'}
  assert.deepEqual(productionRequest.parse({...request,selection:removed}).selection,removed)
  for(const grainRemoval of [gpuGrainRequest,gpuGrainResolved])
    assert.equal(productionRequest.safeParse({...request,selection:{...removed,grainRemoval}}).success,false)
  const sealed={qualification:'audited-staging-recommendation',selectionReceipts:[staged],
    optimalityCertified:false,publicationQualified:false}
  const reviewReceipt={...staged,qualificationTimingMode:'desktop-review'}
  const reviewSeal=qualifiedPanelSealedEvidence.parse({...sealed,selectionReceipts:[reviewReceipt]})
  assert.deepEqual(productionRequest.parse({...request,selection:reviewSeal.selectionReceipts[0]}).selection,reviewReceipt)
  const emitted=qualifiedPanelSealedEvidence.parse(sealed)
  assert.deepEqual(productionRequest.parse({...request,selection:emitted.selectionReceipts[0]}).selection,staged)
  for(const invalid of [{...sealed,publicationQualified:true},{...sealed,optimalityCertified:true},
    {...sealed,selectionReceipts:[]},{...sealed,selectionReceipts:[staged,staged]},
    {...sealed,selectionReceipts:[staged,{...staged,candidateKey:'other',sourceKey:'b'.repeat(64)}]},
    {...sealed,selectionReceipts:[calibrated]},{...sealed,selectionReceipts:[selection]},
    {...sealed,selectionReceipts:Array.from({length:4},(_,i)=>({...staged,candidateKey:String(i)}))}])
    assert.equal(qualifiedPanelSealedEvidence.safeParse(invalid).success,false)
  assert.equal(productionRequest.safeParse({...request,selection:{...staged,calibrationFingerprint:h}}).success,false)
  assert.equal(productionRequest.safeParse({...request,selection:{...staged,qualificationObservationFingerprint:undefined}}).success,false)
  assert.equal(productionRequest.safeParse({...request,selection:{...selection,samplingPlanKey:h}}).success,false)
  for(const invalid of [{...request,expectedSourceKey:'b'.repeat(64)},
    {...request,outputPath:path.resolve('output.mp4')},{...request,selection:{...selection,ffmpegArgs:['-y']}},
    {...request,selection:{...selection,qualification:'provisional'}},{...request,selection:{...selection,gpuId:'x'}},
    {...request,selection:{...selection,auditPlan:{...selection.auditPlan,independent:false}}}])
    assert.equal(productionRequest.safeParse(invalid).success,false)
})


test('capability requests accept a paired tool override without source or publication inputs', () => {
  const request = { protocolVersion, operation: 'capabilities' }
  assert.deepEqual(productionRequest.parse(request), request)
  const tools = { ffmpegPath: path.resolve('ffmpeg'), ffprobePath: path.resolve('ffprobe') }
  for (const refreshCapabilities of [true, false]) {
    const full = { ...request, ...tools, refreshCapabilities }
    assert.deepEqual(productionRequest.parse(full), full)
  }
  for (const invalid of [
    { ...request, ffmpegPath: tools.ffmpegPath },
    { ...request, ffprobePath: tools.ffprobePath },
    { ...request, ffmpegPath: 'relative/ffmpeg', ffprobePath: tools.ffprobePath },
    { ...request, refreshCapabilities: 'true' },
    { ...request, sourcePath: minimal.sourcePath },
    { ...request, outputPath: path.resolve('output.mkv') },
    { ...request, protocolVersion: protocolVersion + 1 },
  ]) assert.equal(productionRequest.safeParse(invalid).success, false)
})


test('terminal error envelopes reject unknown operations and kinds', () => {
  const receipt = { protocolVersion, operation: 'request', error: { kind: 'invalid-request', message: 'Invalid request' } }
  assert.deepEqual(requestErrorEnvelope.parse(receipt), receipt)
  for (const invalid of [
    { ...receipt, protocolVersion: 1 },
    { ...receipt, operation: 'arbitrary' },
    { ...receipt, error: { ...receipt.error, kind: 'arbitrary' } },
    { ...receipt, error: { ...receipt.error, message: '' } },
    { ...receipt, report: {} },
  ]) assert.equal(requestErrorEnvelope.safeParse(invalid).success, false)
})


test('anchored discovery validates bounded recommendations, projection, source and receipt bindings',()=>{
  const h='a'.repeat(64),metricBasis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',vmafMaximum:100,qualityContract:'uncalibrated',
    colorEvidence:'embedded',rangeEvidence:'embedded'}
  const candidate={candidateKey:'["x265",null,"medium",24]',encoder:'x265',preset:'medium',quality:24,metricBasis,
    outputBytes:80,sampledDurationSeconds:1,vmafMean:97,vmafP5:95,cambiMean:0,estimatedOutputBytes:900,estimatedSavingsBytes:100,
    estimatedSavingsPercent:10,estimatedEncodingSeconds:1,projectionBasis:'sample estimate',
    recommendationQuality:{mean:98,p5:96,basis:'symmetric-filtered'},outputContainer:'mkv',ffmpegArgs:['-i','<input>','<output>'],
    qualification:'relative-sample-recommendation',qualificationReason:'incomplete-panel'}
  const report={sourceIdentity:{kind:'filesystem-v1',key:h,bytes:'1000'},sourceBytes:1000,durationSeconds:10,
    recommendationRoles:{quality:{candidateKey:candidate.candidateKey},
      balanced:{reason:'no-retained-measured-balanced-candidate'},
      spaceSaver:{reason:'no-dedicated-space-saver-in-selected-set'}},
    solverKind:'anchored-replacement-experimental',searchCompleteness:'incomplete',partial:true,decision:'sample-relative-recommendation',
    stopReason:'measurement-deadline',
    measurementScope:h,measurementFingerprint:h,hardwareSnapshotFingerprint:h,measurementVersion:1,searchVersion:1,scoringEvidence:metricBasis,
    recommendations:[candidate],recommendationSet:{keys:[candidate.candidateKey],qualityAnchorKeys:[candidate.candidateKey],axes:['mean','p5','savings'],utilityAxes:['quality','savings'],
      bounds:[1,2,3].map(k=>({k,lower:.1,upper:.1,gap:0}))},recommendationQualification:'relative-sample-recommendation'}
  assert.equal(validateAnchoredDiscoveryReport(report,h),report)
  assert.throws(()=>validateAnchoredDiscoveryReport({...report,recommendationSet:{...report.recommendationSet,utilityAxes:['mean','p5','savings']}}),/measured recommendation set binding/)
  assert.throws(()=>validateAnchoredDiscoveryReport({...report,qualityChoices:[]}),/duplicate quality tier choices/)
  assert.throws(()=>validateAnchoredDiscoveryReport({...report,recommendationRoles:{
    ...report.recommendationRoles,quality:{candidateKey:'not-selected'}}}),/recommendation roles/)
  assert.throws(()=>validateAnchoredDiscoveryReport({...report,recommendationSet:{
    ...report.recommendationSet,qualityAnchorKeys:'invalid'}}),/measured recommendation set binding/)
  assert.throws(()=>validateAnchoredDiscoveryReport({...report,recommendationSet:{
    ...report.recommendationSet,qualityAnchorKeys:[]}}),/quality anchor recommendation role/)
  const calibratedReceipt={version:1,sourceKey:h,measurementScope:h,auditScope:h,
    measurementVersion:1,searchVersion:1,capabilityFingerprint:h,measurementFingerprint:h,
    commandFingerprint:optimStreamCommandFingerprint(candidate.ffmpegArgs),candidateKey:candidate.candidateKey,
    tuningResponseFingerprint:h,auditResponseFingerprint:h,qualityProfile:'balanced',grainPolicy:'preserve',
    outputContainer:'mkv',encoderPolicy:'automatic',samplePositions:[.1],sampleDurationSeconds:1,
    auditPlan:{independent:true,positions:[.5],windows:[{startSeconds:4,durationSeconds:1}],overlaps:[]},
    qualification:'calibrated-full-file-recommendation',qualificationScope:h,
    qualificationObservationFingerprint:h,calibrationFingerprint:h}
  const calibratedSet={...report.recommendationSet,qualityAnchorKeys:['original-audited-anchor']}
  const calibratedReport={...report,fullFileQualificationScope:h,recommendationSet:calibratedSet,
    recommendationRoles:{quality:{reason:'no-retained-measured-quality-anchor'},
      balanced:{reason:'no-retained-measured-balanced-candidate'},
      spaceSaver:{reason:'no-dedicated-space-saver-in-selected-set'}},
    recommendations:[{...candidate,sampleResponseFingerprint:h,qualification:calibratedReceipt.qualification,
      selectionReceipt:calibratedReceipt}],selectionReceipts:[calibratedReceipt],
    recommendationQualification:calibratedReceipt.qualification}
  assert.equal(validateAnchoredDiscoveryReport(calibratedReport,h),calibratedReport)
  assert.throws(()=>validateAnchoredDiscoveryReport({...calibratedReport,recommendationRoles:{
    ...calibratedReport.recommendationRoles,quality:{candidateKey:candidate.candidateKey}}}),/recommendation roles/)
  const completeReport={...report,searchCompleteness:'catalogue-exhausted',partial:false}
  assert.equal(validateAnchoredDiscoveryReport(completeReport,h),completeReport)
  assert.throws(()=>validateAnchoredDiscoveryReport({...report,stopReason:undefined,catalogueCoverage:undefined}),/stop reason/)
  const modify=fields=>({...report,recommendations:[{...candidate,...fields}]})
  assert.throws(()=>validateAnchoredDiscoveryReport(modify({estimatedSavingsBytes:99})),/whole-file projection/)
  assert.throws(()=>validateAnchoredDiscoveryReport(modify({candidateKey:'stale'})),/candidate coordinate/)
  assert.throws(()=>validateAnchoredDiscoveryReport(modify({estimatedEncodingSeconds:undefined})),/encoding time/)
  assert.throws(()=>validateAnchoredDiscoveryReport(modify({selectionReceipt:{}})),/unqualified/)
  assert.throws(()=>validateAnchoredDiscoveryReport({...report,recommendations:[candidate,candidate]}),/candidate coordinate/)
  assert.throws(()=>validateAnchoredDiscoveryReport({...report,recommendationSet:undefined}),/lack measured set/)
  assert.throws(()=>validateAnchoredDiscoveryReport(report,'b'.repeat(64)),/source identity/)
  const empty={...report,recommendations:[],recommendationSet:undefined,recommendationUnavailableReason:'unknown-source-size-ceiling',
    recommendationRoles:anchoredRecommendationRoles(undefined,'unknown-source-size-ceiling'),
    recommendationQualification:'calibrated-qualification-pending'}
  assert.equal(validateAnchoredDiscoveryReport(empty),empty)
  assert.throws(()=>validateAnchoredDiscoveryReport({...empty,recommendationUnavailableReason:undefined}),/availability/)
  const noQualifierReason='no-observed-quality-gate-pass'
  const exhausted={...empty,decision:'observed-no-qualification',searchCompleteness:'catalogue-exhausted',partial:false,
    jointSearchCompletion:{status:'catalogue-exhausted',reason:'declared-action-domain-exhausted',coordinateStatus:'exhausted',optimalityCertified:false},
    acquisitionEconomics:{complete:true,adequate:true,reason:'declared-action-domain-exhausted'},
    catalogueCoverage:{total:1,resolved:1,stop:'configured-catalogue-exhausted'},
    maximumOutputBytesPerSecond:100,measurements:[candidate],
    recommendationUnavailableReason:noQualifierReason,recommendationRoles:anchoredRecommendationRoles(undefined,noQualifierReason),
    finalistValidation:{status:'not-started-no-observed-qualifier',reason:noQualifierReason}}
  const failedQuality={...candidate,vmafMean:91,vmafP5:85}
  exhausted.measurements=[failedQuality]
  assert.equal(validateAnchoredDiscoveryReport(exhausted),exhausted)
  assert.throws(()=>validateAnchoredDiscoveryReport({...exhausted,partial:true,searchCompleteness:'incomplete'}),/completed no-qualification evidence/)
  assert.throws(()=>validateAnchoredDiscoveryReport({...exhausted,catalogueCoverage:{total:2,resolved:1}}),/completed no-qualification evidence/)
  assert.throws(()=>validateAnchoredDiscoveryReport({...exhausted,measurements:[]}),/completed no-qualification evidence/)
  assert.throws(()=>validateAnchoredDiscoveryReport({...exhausted,measurements:[failedQuality,
    {...failedQuality,metricBasis:{...metricBasis,qualityContract:'calibrated'}}]}),/completed no-qualification evidence/)
  const auditReason='completed-independent-panel-no-qualifier'
  const auditPlan={independent:true,windows:[{startSeconds:3,durationSeconds:1},{startSeconds:7,durationSeconds:1}]}
  const recommendationPanel={status:'panel-observed',prefixes:[{blocks:2}],recommendations:[],
    replacementPool:{keys:[candidate.candidateKey]},observations:auditPlan.windows.map((_,block)=>({
      candidate:{encoder:candidate.encoder,preset:candidate.preset,quality:candidate.quality},block,status:'observed',
      measurement:{...failedQuality,sampleResponseFingerprint:h,qualityWindows:[{...auditPlan.windows[block],frames:30}]}}))}
  const audited={...exhausted,recommendationUnavailableReason:auditReason,recommendationRoles:anchoredRecommendationRoles(undefined,auditReason),
    recommendationPanel,finalistValidation:{status:'no-audited-qualifier',reason:auditReason,completedBlocks:2,plannedBlocks:2,plan:auditPlan}}
  assert.equal(validateAnchoredDiscoveryReport(audited),audited)
  assert.throws(()=>validateAnchoredDiscoveryReport({...audited,recommendationPanel:{
    ...recommendationPanel,observations:recommendationPanel.observations.slice(0,1)}}),/completed no-qualification evidence/)
  const firstBlock=recommendationPanel.observations[0]
  assert.throws(()=>validateAnchoredDiscoveryReport({...audited,recommendationPanel:{
    ...recommendationPanel,observations:[firstBlock,{...firstBlock,block:1}]}}),/completed no-qualification evidence/)
  assert.throws(()=>validateAnchoredDiscoveryReport({...audited,finalistValidation:{...audited.finalistValidation,completedBlocks:1}}),/completed no-qualification evidence/)
  const unsupported={...empty,decision:'unsupported-scoring-domain',scoringEligibility:{code:'unsupported-hlg',message:'HLG requires a separate domain'}}
  assert.equal(validateAnchoredDiscoveryReport(unsupported),unsupported)
})

test('anchored recommendation roles preserve a coincident quality and speed key without inventing a third setting',()=>{
  const shared='high',saver='saver'
  const keys=[shared,saver]
  const roles=anchoredRecommendationRoles({keys,qualityAnchorKeys:[shared,'not-retained'],
    balancedKey:shared,spaceSaverKey:saver})
  assert.deepEqual(roles,{quality:{candidateKey:shared},balanced:{candidateKey:shared},spaceSaver:{candidateKey:saver}})
  assert.deepEqual(keys,[shared,saver])
  assert.deepEqual(anchoredRecommendationRoles({keys:[saver],qualityAnchorKeys:[],spaceSaverKey:saver}),{
    quality:{reason:'no-high-tier-recommendation'},balanced:{reason:'no-retained-measured-balanced-candidate'},spaceSaver:{candidateKey:saver}})
  assert.deepEqual(anchoredRecommendationRoles({keys:[saver],qualityAnchorKeys:[saver],balancedKey:saver,spaceSaverKey:saver}),{
    quality:{candidateKey:saver},balanced:{candidateKey:saver},spaceSaver:{candidateKey:saver}})
  assert.deepEqual(anchoredRecommendationRoles({keys:['retained-high'],qualityAnchorKeys:['excluded-anchor'],
    axes:['mean','p5','savings','encode-effort'],balancedKey:'retained-high'}),{
    quality:{reason:'no-retained-measured-quality-anchor'},balanced:{candidateKey:'retained-high'},
    spaceSaver:{reason:'no-dedicated-space-saver-in-selected-set'}})
  assert.deepEqual(anchoredRecommendationRoles(undefined,'measurement-deadline'),{
    quality:{reason:'measurement-deadline'},balanced:{reason:'measurement-deadline'},spaceSaver:{reason:'measurement-deadline'}})
})
