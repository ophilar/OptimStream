import { measuredRecommendationSet, selectRecommendationPointSet, qualityAnchorValue, compareQualityAnchorValues, selectAnchoredRecommendationSet, recommendationUtilityAxes, prepareJointQualityDiscovery, isFeasibleAnchoredRecommendation, provisionalRecommendationSet, summarizeRecommendationProjection, recommendationQuality, measuredFidelityPair, matchedFidelityFrameEvidence, estimateFidelityAction, estimateJointFidelityAction, estimateIncrementalFidelitySeconds, fidelityTransferGeometry, fidelityPairSupport, historicalFidelityPairs, nominateConcurrentRefinement, buildMixedMeasuredActionPanel, summarizeMixedConcurrentDomain, summarizeProbeMeasuredConcurrentDomain, combineConcurrentActionDomains, summarizeConcurrentActionDomain, measuredAuditPair, nominateAuditReplacementPool, selectRecommendationAction, accumulatePairedDiscrepancy, completedOutputDiscrepancies, modelMatchedOutputErrors, stagedOutputScenarios, priceStagedOutputAction, evaluateOutputContinuation, linkedFidelityOutputEvidence, priceAuditCompletion, priceProbeAuditCompletion, priceRefinementAuditCompletion, refinementContinuationHistory, priceJointAuditReveal, priceJointAcquisitionCompletion, priceAdaptiveAuditReveal, shadowQualificationChoice, outputRevealUtility, estimateOutputOpportunityRate, recommendationVideoRate, recommendationEncodeEffort, evaluateJointActionEconomics, jointEconomicStopReceipt, jointSearchCompletion, createNestedFidelityProgression, collapseEquivalentRecommendationPoints, estimateTitleMarginalUtilityRate, createMeasuredSubsetRefinement, measuredRecommendationPoints, compatibleRefinedKeys, summarizeMeasuredActionDomain } from '../src/main/services/OptimStreamRecommendationSet.mjs'
import { independentComparisonPlan, independentValidationPlan, validateFrozenSamplingPlan, resolveFrozenSamplingPlanIdentity, freezeSamplingRevealOrder, weightedTuningMeasurementScope, orderIndependentAuditPlan, isAbortFrom, createOptimizationTimeBudget, estimateFinalistPanelMs, planActionableFinalistReserve, approvedAuditScope, approvedTuningScope, coldAuditBlockSeconds, planProgressiveReserve, prospectiveFinalistReserveAdmission, nextActionFitsRetainedReserve, initialIndependentPanelHandoff, retainCompletedFinalistPanel, hasSealedFinalistPanel, selectSealedFinalistUnion, persistQualifiedSelectionApprovals, progressiveAuditHasPendingWork, recycleProgressiveAuditReserve, finalistPanelMayStart, FINALIST_VALIDATION_POSITIONS, FINALIST_VALIDATION_WINDOW_SECONDS, COMPLETED_OUTPUT_VALIDATION_POSITIONS, createIndependentFinalistPanel, selectIndependentPanelFinalist, evaluateFinalistMeasurement, validateSelectionBindings, selectionApprovalBinding, qualifiedObservationFingerprint, chooseProgressiveAuditBatch, auditProgressiveRecommendationSet, captureMatchedCataloguePanels, createProgressiveAuditReceiptCache } from '../src/main/services/OptimizationFinalistValidation.mjs'
import { link, lstat, mkdir, mkdtemp, open, readFile, readdir, rmdir, stat, statfs, unlink } from 'node:fs/promises'
import { randomInt, randomUUID } from 'node:crypto'
import { createOptimStreamScratch, createOptimStreamOutputStage, pruneOptimStreamScratch, cleanOptimStreamScratch } from '../src/main/services/transcoding/OptimStreamScratch.mjs'
import path from 'node:path'
import { admitCompletedReviewCheckpoint } from './optimstream-review-resume.mjs'
import { protocolVersion, qualifiedPanelSealedEvidence, anchoredRecommendationRoles, anchoredSearchExhausted, completedObservedNoQualification, completeObservedAuditPanelKeys, comparableRowsInMetricContract } from '../src/shared/optimstream-protocol.mjs'
import { hashOptimStreamSourceIdentity, resolveOptimStreamSourceIdentity, optimStreamSourceKey, sameOptimStreamSourceStat, optimStreamMeasurementKey, optimStreamMeasurementScope, optimStreamCommandFingerprint, candidateDeviceKey, candidateEncodingKey, validMeasuredRateControl } from '../src/main/services/transcoding/OptimStreamSourceIdentity.mjs'
import { createOptimizationOutcomeResolution, describeQualityOutcomeTopology } from '../src/main/services/OptimizationOutcomeResolution.mjs'
import { optimizationQualityReviewPolicyFor } from '../src/main/config/OptimizationQualityReviewPolicy.mjs'
import { sameOptimizationMetricContract, vmafIncludesCambi, isNativeVmafModel } from '../src/main/services/OptimizationMetricContract.mjs'
import { selectedPanelPrimaryUpperBound, selectedPanelPrimaryRejection, selectedPanelPrimaryPrefixSupport } from '../src/main/services/transcoding/MeasuredSamplePlan.ts'

/** Nonpublishing research uses the same stat-bound packet identity as discovery. */
export function isTemporalContextPacketStudy(sourceIdentity,options){
  return options.captureContextEvidence===true&&options.anchoredSearch===true&&
    sourceIdentity.kind==='filesystem-v1'&&typeof sourceIdentity.key==='string'
}

/** Transfer scope, not a source-specific exact batch timing/cache key. */
export function jointAuditContinuationScope(outputFeedbackScope,jointDecisionScope,maxScoreCapacity){
  return optimStreamMeasurementKey(['joint-final-audit-reveal-v2',outputFeedbackScope,jointDecisionScope,maxScoreCapacity])
}

/** Metadata-based video-rate projection, not a full-container size certificate. */
export function projectedVideoRateCeiling(sourceBytes, durationMs, retainedBytesPerSecond, requestedCeiling = Infinity) {
  if (!Number.isFinite(sourceBytes) || sourceBytes <= 0 || !Number.isFinite(durationMs) || durationMs <= 0 ||
      !Number.isFinite(retainedBytesPerSecond) || retainedBytesPerSecond < 0) return undefined
  if (!(requestedCeiling > 0)) throw new Error('Requested video rate ceiling must be positive')
  return Math.max(0, Math.min(requestedCeiling, sourceBytes * 1000 / durationMs - retainedBytesPerSecond))
}

class UnsupportedLocalVideoInput extends Error {}

/** Classify actual playable streams independently of static attached artwork. */
export function selectStandalonePrimaryVideo(streams) {
  const videoStreams=Array.isArray(streams)?streams.filter(stream=>stream.codec_type==='video'):[]
  const primary=videoStreams.filter(stream=>!stream.disposition?.attached_pic)
  if(primary.length!==1)throw new UnsupportedLocalVideoInput('Standalone measurement requires one playable video stream')
  return primary[0]
}

/** Demuxer aliases alone do not identify the exact container variant. */
export function sourceContainerMatchesTarget(formatName,outputExtension,ebmlDocType) {
  return outputExtension==='.mkv'?(formatName==='matroska'||formatName==='matroska,webm'&&ebmlDocType==='matroska'):
    outputExtension==='.mp4'&&formatName==='mp4'
}

/** RFC 8794: EBML header elements use at most four ID octets and eight
 * size octets. Read only their headers and the recognized DocType payload;
 * skip other payloads within the declared header, never scan media data. */
export async function readEbmlDocType(sourcePath,input,signal) {
  const file=await open(sourcePath,'r')
  try {
    if(!sameOptimStreamSourceStat(input,await file.stat({bigint:true})))
      throw new Error('Source changed before reading EBML header')
    const length=Number(input.size)
    if(!Number.isSafeInteger(length)||length<5)return undefined
    const read=async(position,count)=>{
      signal?.throwIfAborted()
      const bytes=Buffer.alloc(count)
      const {bytesRead}=await file.read(bytes,0,count,position)
      return bytesRead===count?bytes:undefined
    }
    const vint=(bytes,offset,maxLength,keepMarker)=>{
      const first=bytes[offset]
      if(!first)return undefined
      let marker=128,width=1
      while(!(first&marker)){marker>>=1;width++}
      if(width>maxLength||offset+width>bytes.length)return undefined
      let value=BigInt(keepMarker?first:first&(marker-1))
      for(let i=1;i<width;i++)value=(value<<8n)|BigInt(bytes[offset+i])
      if(!keepMarker&&value===(1n<<BigInt(7*width))-1n)return undefined
      return {value,width}
    }
    const element=async(position,boundary)=>{
      const bytes=await read(position,Math.min(12,boundary-position))
      if(!bytes)return undefined
      const id=vint(bytes,0,4,true)
      const size=id&&vint(bytes,id.width,8,false)
      if(!size)return undefined
      const start=position+id.width+size.width
      if(size.value>BigInt(boundary-start))return undefined
      return {id:id.value,start,end:start+Number(size.value)}
    }
    const header=await element(0,length)
    if(header?.id!==0x1a45dfa3n)return undefined
    let docType,seenDocType=false
    for(let position=header.start;position<header.end;){
      const child=await element(position,header.end)
      if(!child)return undefined
      position=child.end
      if(child.id!==0x4282n)continue
      if(seenDocType)return undefined
      seenDocType=true
      const size=child.end-child.start
      if(size!==8&&size!==4)continue
      const bytes=await read(child.start,size)
      if(bytes?.equals(Buffer.from('matroska')))docType='matroska'
      else if(bytes?.equals(Buffer.from('webm')))docType='webm'
    }
    return docType
  }finally{await file.close()}
}

/** A complete packet scan measures copied payload even when container
 * bitrate tags are missing. The source container residual is an observed
 * mux allowance, not a deterministic bound on a different output muxer.
 * Video-only sample artifacts already include their own mux overhead; the
 * additional source residual is deliberately a conservative point proxy. */
export function projectRetainedPacketBudget({sourceBytes,durationMs,videoIndex,retainedIndexes,sourceStreamIndexes=retainedIndexes,fixedRetainedBytes=0,streamBytes,incompleteStreamIndexes=[],sameContainer}) {
  if(!Number.isSafeInteger(sourceBytes)||sourceBytes<=0||!Number.isFinite(durationMs)||durationMs<=0||
    !Number.isSafeInteger(videoIndex)||videoIndex<0||!Array.isArray(retainedIndexes)||
    retainedIndexes.some(i=>!Number.isSafeInteger(i)||i<0||i===videoIndex)||
    new Set(retainedIndexes).size!==retainedIndexes.length||!Number.isSafeInteger(fixedRetainedBytes)||fixedRetainedBytes<0||!streamBytes||typeof streamBytes!=='object'||
    !Array.isArray(incompleteStreamIndexes)||!Array.isArray(sourceStreamIndexes)||sourceStreamIndexes.some(i=>!Number.isSafeInteger(i)||i<0||i===videoIndex)||new Set(sourceStreamIndexes).size!==sourceStreamIndexes.length)throw new Error('Invalid retained packet budget')
  const sourceIndexes=new Set([videoIndex,...sourceStreamIndexes])
  if(incompleteStreamIndexes.some(i=>sourceIndexes.has(i)))return {status:'insufficient-packet-bytes'}
  const entries=Object.entries(streamBytes)
  if(entries.some(([i,n])=>!sourceIndexes.has(Number(i))||!Number.isSafeInteger(n)||n<0)||retainedIndexes.some(i=>!sourceIndexes.has(i)))
    return {status:'incompatible-packet-stream-domain'}
  const videoBytes=streamBytes[videoIndex]
  if(!Number.isSafeInteger(videoBytes)||videoBytes<=0)return {status:'missing-video-packet-bytes'}
  // A successful scan to EOF can contain an empty subtitle track. Its
  // absence is zero payload only when no size-incomplete packet was seen.
  const retainedPayloadBytes=retainedIndexes.reduce((sum,i)=>sum+(streamBytes[i]??0),fixedRetainedBytes)
  const sourcePacketBytes=[...sourceIndexes].reduce((sum,i)=>sum+(streamBytes[i]??0),0)
  if(!Number.isSafeInteger(sourcePacketBytes))return {status:'incompatible-container-byte-accounting'}
  // Demuxed bytes can exceed physical source size (e.g. Matroska track
  // compression). Do not infer a source mux residual or an admissible
  // retained-rate projection; require independently matched target mux.
  if(sourcePacketBytes+fixedRetainedBytes>sourceBytes)return {status:'target-mux-measurement-required',
    retainedPayloadBytes,sourcePacketBytes:sourcePacketBytes+fixedRetainedBytes,sourceContainerBytes:sourceBytes,
    muxEvidence:'target-mux-overhead-unmeasured',statisticalCoverage:false}
  const sourceContainerResidualBytes=sourceBytes-sourcePacketBytes-fixedRetainedBytes
  const additionalMuxAllowanceBytes=sameContainer&&(retainedIndexes.length||fixedRetainedBytes)?sourceContainerResidualBytes:undefined
  const effectiveRetainedBytesPerSecond=(retainedPayloadBytes+(additionalMuxAllowanceBytes??0))*1000/durationMs
  return {status:'observed-packet-budget',retainedPayloadBytes,sourceContainerResidualBytes,
    ...(additionalMuxAllowanceBytes!==undefined?{additionalMuxAllowanceBytes}:{}),
    effectiveRetainedBytesPerSecond,retainedRateEvidence:'complete-source-packet-scan',
    muxEvidence:!retainedIndexes.length&&!fixedRetainedBytes?'video-only-sample-container':sameContainer?'source-container-residual-allowance':'target-mux-overhead-unmeasured',
    statisticalCoverage:false}
}

/** The canonical FFmpeg plan copies timed audio/subtitles and Matroska
 * attachments. Attachment data lives in stream extradata, not packets. */
export function retainedStreamAccounting(streams,outputExtension) {
  const timed=[],attachments=[],artwork=[]
  for(const stream of streams){
    if(stream.codec_type==='video'){if(stream.disposition?.attached_pic===1)artwork.push(stream.index);continue}
    if(['audio','subtitle'].includes(stream.codec_type))timed.push(stream.index)
    else if(stream.codec_type==='attachment'&&outputExtension==='.mkv')attachments.push(stream)
    else throw new Error('Unsupported retained stream for target container: '+(stream.codec_type??'unknown'))
  }
  let fixedBytes=0
  for(const stream of attachments){
    if(!Number.isSafeInteger(stream.extradata_size)||stream.extradata_size<=0)
      throw new Error('Retained attachment byte count is unavailable')
    fixedBytes+=stream.extradata_size
  }
  if(!Number.isSafeInteger(fixedBytes))throw new Error('Invalid retained attachment byte count')
  return {timed,fixedBytes,...(artwork.length?{artwork}:{})}
}

export function retainedAttachmentSignature(streams) {
  return streams.filter(stream=>stream.codec_type==='attachment').map(stream=>{
    if(!/^SHA256:[a-f0-9]{64}$/i.test(stream.extradata_hash??''))
      throw new Error('Retained attachment payload hash is unavailable')
    return [stream.codec_name,stream.extradata_size,stream.extradata_hash,
      stream.tags?.filename,stream.tags?.mimetype,stream.tags?.title,
      Object.keys(stream.disposition??{}).filter(flag=>stream.disposition[flag]===1).sort()]
  })
}

/** A retained payload count is diagnostic until the target mux is measured. */
export function resolveTargetMuxPacketBudget(packetBudget, projection, durationMs, failure, comparisonFailure) {
  if (!projection) {
    const { effectiveRetainedBytesPerSecond, retainedRateEvidence, ...evidence } = packetBudget
    return { ...evidence, status: 'target-mux-measurement-required',
      muxProjectionReason: failure ?? 'unmatched-packet-sample',
      ...(comparisonFailure?{muxComparisonFailure:comparisonFailure}:{}) }
  }
  return { ...packetBudget, ...projection, status: 'observed-packet-budget',
    effectiveRetainedBytesPerSecond: (packetBudget.retainedPayloadBytes + projection.additionalMuxAllowanceBytes) * 1000 / durationMs,
    retainedRateEvidence: 'complete-source-packet-scan-with-matched-target-mux' }
}

/** Measured incremental target-container overhead for the declared sample
 * panel. The video-only encoded sample already includes its own overhead;
 * charge only the extra residual observed with copied retained streams.
 * Repeated clip headers and source-codec packetization make this a point
 * forecast, not a bound or an actual completed-file size. */
export function estimateIncrementalMuxOverhead(pairs,durationSeconds,onInvalid,expectedTimedStreams,expectedArtworkStreams=[]){
  const clipReceipt=clip=>clip&&typeof clip==='object'?{
    bytes:clip.bytes,streamBytes:clip.streamBytes,incompleteStreamIndexes:clip.incompleteStreamIndexes,
    videoStartTicks:clip.videoStartTicks,videoDurationTicks:clip.videoDurationTicks,videoTimeBase:clip.videoTimeBase,
    orderedVideoPacketIdentity:clip.orderedVideoPacketIdentity,timedStreams:clip.timedStreams,
    ...(clip.artworkStreams?{artworkStreams:clip.artworkStreams}:{})
  }:undefined
  const reject=(reason,pairIndex,pair)=>{
    onInvalid?.({reason,...(pairIndex===undefined?{}:{pairIndex,
      durationSeconds:pair?.durationSeconds,inclusionProbability:pair?.inclusionProbability,plannedTimedStreams:pair?.plannedTimedStreams,
      ...(pair?.plannedArtworkStreams?{plannedArtworkStreams:pair.plannedArtworkStreams}:{}),
      videoOnly:clipReceipt(pair?.videoOnly),withRetained:clipReceipt(pair?.withRetained)})})
    return undefined
  }
  if(!Array.isArray(pairs)||!pairs.length||!Number.isFinite(durationSeconds)||durationSeconds<=0)
    return reject('invalid-paired-mux-panel')
  let weightedBytes=0,weightedSeconds=0,weightedConvertedAudioBytes=0
  const videoOriginOffsets=[]
  const validPacketIdentity=identity=>identity?.version===1&&Number.isSafeInteger(identity.packetCount)&&identity.packetCount>0&&
    Number.isSafeInteger(identity.firstPtsTicks)&&Number.isSafeInteger(identity.knownDtsCount)&&identity.knownDtsCount>0&&
    identity.knownDtsCount<=identity.packetCount&&/^[a-f0-9]{64}$/.test(identity.contentSha256??'')&&
    /^[a-f0-9]{64}$/.test(identity.relativeTimingSha256??'')
  const summarize=clip=>{
    if(!clip||!Number.isSafeInteger(clip.bytes)||clip.bytes<=0||!clip.streamBytes||
      !Array.isArray(clip.incompleteStreamIndexes)||clip.incompleteStreamIndexes.length||
      !Number.isSafeInteger(clip.streamBytes[0])||clip.streamBytes[0]<=0)return undefined
    const payload=Object.values(clip.streamBytes)
    if(payload.some(n=>!Number.isSafeInteger(n)||n<0))return undefined
    const total=payload.reduce((sum,n)=>sum+n,0)
    if(!Number.isSafeInteger(total)||total>clip.bytes)return undefined
    return {video:clip.streamBytes[0],residual:clip.bytes-total}
  }
  for(const [pairIndex,pair] of pairs.entries()){
    const {videoOnly,withRetained}=pair??{}
    const a=summarize(videoOnly),b=summarize(withRetained)
    if(!a||!b)return reject('invalid-container-packet-accounting',pairIndex,pair)
    if(Object.keys(videoOnly.streamBytes).length!==1)return reject('video-only-arm-retains-other-packets',pairIndex,pair)
    if(a.video!==b.video)return reject('video-packet-byte-mismatch',pairIndex,pair)
    const planned=pair.plannedTimedStreams
    if(!Array.isArray(planned)||!planned.length||planned.some((stream,index)=>!stream||stream.index!==index||
      (index===0?stream.codecType!=='video':!['audio','subtitle'].includes(stream.codecType))||
      typeof stream.codecName!=='string'||!stream.codecName))return reject('invalid-planned-timed-streams',pairIndex,pair)
    if(expectedTimedStreams!==undefined&&JSON.stringify(planned)!==JSON.stringify(expectedTimedStreams))
      return reject('planned-timed-stream-contract-mismatch',pairIndex,pair)
    const staticArtwork=pair.plannedArtworkStreams??[]
    if(JSON.stringify(staticArtwork)!==JSON.stringify(expectedArtworkStreams)||JSON.stringify(videoOnly.artworkStreams??[])!=='[]'||
      JSON.stringify(withRetained.artworkStreams??[])!==JSON.stringify(staticArtwork)||staticArtwork.some(row=>
        !(Number.isSafeInteger(row.index)&&row.index>=planned.length&&Number.isSafeInteger(row.bytes)&&row.bytes>0&&
          Number.isSafeInteger(row.packetCount)&&row.packetCount>0&&/^[a-f0-9]{64}$/.test(row.contentSha256??''))||
        withRetained.streamBytes[row.index]!==row.bytes))return reject('retained-artwork-packet-mismatch',pairIndex,pair)
    if(JSON.stringify(videoOnly.timedStreams)!==JSON.stringify(planned.slice(0,1))||
      JSON.stringify(withRetained.timedStreams)!==JSON.stringify(planned)||
      Object.keys(withRetained.streamBytes).some(index=>![...planned,...staticArtwork].some(stream=>stream.index===Number(index)))||
      planned.some(stream=>stream.codecType==='audio'&&!(withRetained.streamBytes[stream.index]>0)))
      return reject('retained-timed-stream-mismatch',pairIndex,pair)
    const x=videoOnly.orderedVideoPacketIdentity,y=withRetained.orderedVideoPacketIdentity
    if(!validPacketIdentity(x)||!validPacketIdentity(y))return reject('missing-ordered-video-packet-identity',pairIndex,pair)
    if(x.packetCount!==y.packetCount||x.contentSha256!==y.contentSha256)
      return reject('ordered-video-packet-content-mismatch',pairIndex,pair)
    // Identical verified rational time bases make relative integer tick
    // comparisons exact, including DTS/PTS reorder and every duration.
    const timeBase=/^([1-9][0-9]*)\/([1-9][0-9]*)$/.exec(videoOnly.videoTimeBase??'')
    if(!timeBase||videoOnly.videoTimeBase!==withRetained.videoTimeBase)return reject('video-time-base-mismatch',pairIndex,pair)
    if(x.knownDtsCount!==y.knownDtsCount||x.relativeTimingSha256!==y.relativeTimingSha256)
      return reject('ordered-video-relative-timing-mismatch',pairIndex,pair)
    if(!Number.isSafeInteger(videoOnly.videoStartTicks)||!Number.isSafeInteger(withRetained.videoStartTicks)||
      BigInt(videoOnly.videoStartTicks)-BigInt(x.firstPtsTicks)!==BigInt(withRetained.videoStartTicks)-BigInt(y.firstPtsTicks))
      return reject('video-relative-stream-start-mismatch',pairIndex,pair)
    if(!Number.isSafeInteger(videoOnly.videoDurationTicks)||videoOnly.videoDurationTicks<=0||
      videoOnly.videoDurationTicks!==withRetained.videoDurationTicks)
      return reject('video-duration-tick-mismatch',pairIndex,pair)
    // Absolute mux origin is not packet identity. Record the exact rational
    // offset separately; do not alter final-file A/V sync verification.
    videoOriginOffsets.push({pairIndex,ticks:(BigInt(withRetained.videoStartTicks)-BigInt(videoOnly.videoStartTicks)).toString(),
      timeBase:videoOnly.videoTimeBase})
    if(!Number.isFinite(pair.durationSeconds)||pair.durationSeconds<=0||
      !Number.isFinite(pair.inclusionProbability)||pair.inclusionProbability<=0||pair.inclusionProbability>1)
      return reject('invalid-sample-design',pairIndex,pair)
    const numerator=Number(timeBase[1]),denominator=Number(timeBase[2])
    if(!Number.isSafeInteger(numerator)||!Number.isSafeInteger(denominator))return reject('invalid-time-base',pairIndex,pair)
    const spanSeconds=videoOnly.videoDurationTicks*numerator/denominator
    if(!Number.isFinite(spanSeconds)||spanSeconds<=0)return reject('invalid-video-packet-span',pairIndex,pair)
    // An input seek with stream copy can start before the requested
    // window. Normalize its extra mux bytes by observed coverage, then
    // weight that rate by the declared sample window and its design weight.
    const designWeight=pair.durationSeconds/pair.inclusionProbability
    weightedBytes+=Math.max(0,b.residual-a.residual)/spanSeconds*designWeight
    const convertedIndexes=planned.filter(stream=>stream.codecType==='audio'&&stream.convertedAudio).map(stream=>stream.index)
    weightedConvertedAudioBytes+=convertedIndexes.reduce((sum,index)=>sum+withRetained.streamBytes[index],0)/pair.durationSeconds*designWeight
    weightedSeconds+=designWeight
  }
  const additionalMuxAllowanceBytes=Math.ceil(weightedBytes/weightedSeconds*durationSeconds)
  if(!Number.isSafeInteger(additionalMuxAllowanceBytes)||additionalMuxAllowanceBytes<0)return reject('invalid-projected-mux-allowance')
  const convertedAudioBytesPerSecond=weightedConvertedAudioBytes/weightedSeconds
  if(!Number.isFinite(convertedAudioBytesPerSecond)||convertedAudioBytesPerSecond<0)return reject('invalid-converted-audio-packet-rate')
  return {additionalMuxAllowanceBytes,convertedAudioBytesPerSecond,muxEvidence:'matched-target-mux-packet-sample',samplePairs:pairs.length,
    weightedSampleSeconds:weightedSeconds,videoOriginOffsets,statisticalCoverage:false}
}

/** Verify the actual final action domain without dispatching or valuing
 * new work. The caller uses this only at physical catalogue exhaustion. */
export async function ordinaryTerminalActionEconomics(policy,{catalogue,resolvedKeys,measured,nominationCandidates,
  nominationAdmission,tuningRecommendationSet,fidelityProgress,qualificationReceipts,progressiveBlockCount,poolBlocks,
  probeWallMsByCandidate,fidelityOptions,metricBasis,concurrentProbes,automaticPipeline,maxScoreCapacity,signal}){
  signal?.throwIfAborted()
  const pendingProbes=catalogue.filter(row=>!resolvedKeys.has(candidateEncodingKey(row)))
  const probeDomain=summarizeMeasuredActionDomain('probe',pendingProbes.map(candidateEncodingKey),[])
  // This is terminal inventory only, never a new dispatcher. A surviving
  // physical action or unknown inventory cannot certify exhaustion.
  if(!catalogue.length||!probeDomain.complete||probeDomain.pending)return undefined
  const domainRows=comparableRowsInMetricContract(measured,metricBasis)
  const nominations=comparableRowsInMetricContract(nominationCandidates,metricBasis)
  if(!domainRows||!nominations||!tuningRecommendationSet||!Array.isArray(tuningRecommendationSet.keys)||
    !Array.isArray(tuningRecommendationSet.bounds))return undefined
  const fidelityActions=await fidelityProgress.inventory(domainRows,key=>probeWallMsByCandidate.get(key),signal)
  const paired=fidelityProgress.pairedFrozenSlots(domainRows,fidelityOptions,policy.candidateFamilyKey)
  const allFidelity=[...fidelityActions,...paired]
  const fidelityDomain=summarizeMeasuredActionDomain('fidelity',allFidelity.map(row=>row.key),allFidelity)
  const eligible=nominations.filter(nominationAdmission)
  const eligibleKeys=new Set(eligible.map(candidateEncodingKey))
  const selectedKeys=tuningRecommendationSet.keys
  if(Boolean(eligible.length)!==Boolean(selectedKeys.length)||selectedKeys.some(key=>!eligibleKeys.has(key))||
    eligible.length&&(!Number.isSafeInteger(progressiveBlockCount)||progressiveBlockCount<=0))return undefined
  const qualificationActions=eligible.map(row=>{
    const progress=qualificationReceipts.progress(row,progressiveBlockCount,poolBlocks)
    return {key:candidateEncodingKey(row),status:progress.complete||progress.rejected?'resolved':
      !progress.usable||!progressiveBlockCount?'unresolved':'pending'}
  })
  const qualificationDomain=summarizeMeasuredActionDomain('qualification',qualificationActions.map(row=>row.key),qualificationActions)
  const bounds=tuningRecommendationSet.bounds
  const modelResolved=tuningRecommendationSet.keys.length?bounds.length===3&&bounds.every(b=>b.gap===0):bounds.length===0
  const modelDomain=summarizeMeasuredActionDomain('model-refinement',['measured-recommendation-subset'],
    [{key:'measured-recommendation-subset',status:modelResolved?'resolved':'unresolved'}])
  if([probeDomain,fidelityDomain,qualificationDomain,modelDomain].some(domain=>!domain.complete||domain.pending))return undefined
  // With no pending physical singleton actions there can be no legal pair:
  // use the existing concurrent inventory on the actual empty lane domain.
  const concurrentDomain=summarizeConcurrentActionDomain(pendingProbes,new Map(),maxScoreCapacity,concurrentProbes,false,automaticPipeline)
  const domains=[probeDomain,fidelityDomain,qualificationDomain,concurrentDomain,modelDomain]
  const economics=evaluateJointActionEconomics({domains})
  return economics.reason==='declared-action-domain-exhausted'?{...economics,
    actionDomains:domains.map(({kind,complete,pending,priced})=>({kind,complete,pending,priced})),
    measuredActionDomains:{fidelity:fidelityDomain,qualification:qualificationDomain}}:undefined
}

/** A completed negative result is limited to observed, comparable evidence.
 * Require every admitted nominee's actual planned audit blocks; a prefix
 * marked panel-observed after early rejection is not a complete panel. */
export function completedNoQualificationEvidence(policy,{completion,economics,total,resolved,partial,measured,
  nominationCandidates,nominationAdmission,qualityProfile,maximumVideoRate,spaceSaverProjection,panel,auditPlan,metricBasis}){
  if(!anchoredSearchExhausted(completion,economics,total,resolved,partial)||
    !Number.isFinite(maximumVideoRate)||maximumVideoRate<=0||
    qualityProfile!=='transparent'&&!spaceSaverProjection||!auditPlan||
    !comparableRowsInMetricContract(measured,metricBasis))return undefined
  const comparable=comparableRowsInMetricContract(nominationCandidates,metricBasis)
  if(!comparable||comparable.some(row=>{
    const rate=recommendationVideoRate(row)
    return !(Number.isFinite(rate)&&rate>0)
  }))return undefined
  const admitted=new Set(comparable.filter(nominationAdmission).map(candidateEncodingKey))
  if(!admitted.size){
    // A candidate passing an individual tier but missing matched nomination
    // authority is unresolved evidence, not proof of size or quality rejection.
    if(comparable.some(row=>policy.optimStreamRecommendationTier(row,qualityProfile,maximumVideoRate,spaceSaverProjection)!==undefined))
      return undefined
    const highProfile=policy.optimStreamRecommendationQualityProfile(qualityProfile)
    const anyQuality=comparable.some(row=>policy.meetsConfiguredQualityGate(row,highProfile)||
      qualityProfile!=='transparent'&&policy.meetsConfiguredQualityGate(row,'maximum_savings'))
    return {status:'not-started-no-observed-qualifier',reason:anyQuality?
      'observed-size-or-space-saver-margin-unmet':'no-observed-quality-gate-pass'}
  }
  const observed=completeObservedAuditPanelKeys(panel,auditPlan,metricBasis)
  if(!observed||[...admitted].some(key=>!observed.has(key)))return undefined
  return {status:'no-audited-qualifier',reason:'completed-independent-panel-no-qualifier'}
}

/** Ordinary staging cannot nominate a size-saving finalist without a
 * measured positive video budget. Explicit research may still score quality. */
export function ordinaryStagingSizeAuthorityBlock(stagingDiscovery,selection,maximumVideoRate) {
  return stagingDiscovery&&!selection&&!(Number.isFinite(maximumVideoRate)&&maximumVideoRate>0)
    ? 'missing-measured-positive-video-budget' : undefined
}

export function optimStreamReportBinding(report, trace) {
  const complete = record => /^[a-f0-9]{64}$/.test(optimStreamSourceKey(record?.sourceIdentity) ?? '') &&
    /^[1-9]\d*$/.test(record?.sourceIdentity?.bytes ?? '') &&
    /^[a-f0-9]{64}$/.test(record?.measurementScope ?? '')
  if (!complete(report) || !complete(trace)) return 'unbound'
  if (optimStreamSourceKey(report.sourceIdentity) !== optimStreamSourceKey(trace.sourceIdentity) ||
      report.sourceIdentity.kind !== trace.sourceIdentity.kind ||
      report.sourceIdentity.bytes !== trace.sourceIdentity.bytes ||
      report.measurementScope !== trace.measurementScope) return 'mismatch'
  return 'exact'
}

/** Schema-2 traces retain replay metrics while omitting recursive reports and
 * raw per-frame grain vectors. The full candidate remains in the report. */
function compactTraceCandidate(candidate) {
  const { samplePaths: _samplePaths, finalistValidation: _finalistValidation,
    grainDiagnostics: _grainDiagnostics, ...compact } = candidate
  return compact
}

const forecastAxes = Object.freeze(['logRate', 'mean', 'p5', 'logEncodeEffort'])

/** Capture only the forecast attached to the accepted, exact dispatch. */
export function traceDispatchedTuningForecast({ id, point, decision, scope, windows, commandFingerprint,
  metricBasis, maximumVideoRate, timingMode, solverKind, searchVersion, reusedSamples }) {
  const coordinate = candidateEncodingKey(point)
  const prediction = decision?.point && candidateEncodingKey(decision.point) === coordinate ? decision.prediction : undefined
  const vector = Object.fromEntries(forecastAxes.flatMap(axis => Number.isFinite(prediction?.jointCenter?.[axis])
    ? [[axis, prediction.jointCenter[axis]]] : []))
  const status = reusedSamples ? 'reused-samples' : !prediction?.jointCenter ? 'no-dispatch-forecast' :
    forecastAxes.every(axis => Object.hasOwn(vector, axis)) &&
    ['primary-reference', 'symmetric-filtered'].includes(prediction.qualityBasis) && metricBasis &&
    Number.isFinite(maximumVideoRate) && maximumVideoRate > 0 ? 'available' : 'incomplete-forecast'
  return { version: 1, id, phase: 'tuning', coordinate, scope, commandFingerprint,
    windows: windows.map(({ startSeconds, durationSeconds }) => ({ startSeconds, durationSeconds })),
    metricBasis, maximumVideoRate, timingMode, solverKind, searchVersion, status,
    qualityBasis: prediction?.qualityBasis, support: prediction?.support, calibration: prediction?.calibration,
    provenance: prediction?.jointCenter ? 'anchored-posterior-marginal-centers-at-dispatch' : undefined,
    axisUnits: ['ln(video byte rate / video rate ceiling)', 'VMAF mean / 100', 'VMAF P5 / 100', 'ln(1 + encode seconds / sample second)'],
    stage: decision?.acquisitionScope?.stage, vector,
    ...(prediction?.fittedMarginals?{fittedMarginals:prediction.fittedMarginals}:{}),
    ...(prediction?.firstAdmissionForecast?{firstAdmissionForecast:prediction.firstAdmissionForecast}:{}) }
}

/** Link complete fresh measured tuning evidence, not cache, audit or censored work. */
export function settleDispatchedTuningForecast(forecast, { phase, scope, point, samples, result,
  sourceUnchanged, comparable }) {
  const base = { version: forecast.version, id: forecast.id }
  const status = reason => ({ ...base, status: reason })
  if (forecast.status !== 'available') return status(forecast.status)
  if (phase !== forecast.phase || scope !== forecast.scope || candidateEncodingKey(point) !== forecast.coordinate)
    return status('scope-mismatch')
  if (!result.candidates.length) return status(result.sampledSavingsRejections?.length ? 'size-censored' : 'unmeasured')
  if (result.tuningWindowEvidence?.reusedSlots > 0) return status('reused-samples')
  if (!sourceUnchanged) return status('source-changed')
  if (result.candidates.length !== 1 || candidateEncodingKey(result.candidates[0]) !== forecast.coordinate)
    return status('coordinate-mismatch')
  const [row] = result.candidates
  if (!sameOptimizationMetricContract(forecast.metricBasis, result.metricBasis) ||
      !sameOptimizationMetricContract(forecast.metricBasis, row.metricBasis)) return status('metric-mismatch')
  if (!forecast.windows.length || samples.length !== forecast.windows.length ||
      !forecast.windows.every(({ startSeconds, durationSeconds }, index) => {
        const sample = samples[index]
        return sample?.sampleIndex === index && sample.coordinate === forecast.coordinate &&
          sample.startSeconds === startSeconds && sample.durationSeconds === durationSeconds && sample.frames > 0 && !sample.screeningOnly &&
          sameOptimizationMetricContract(forecast.metricBasis, sample.metricBasis)
      })) return status('incomplete-window-evidence')
  if (!comparable(row) || !row.sampleResponseFingerprint) return status('incomparable-measurement')
  const quality = recommendationQuality(row, forecast.qualityBasis)
  const rate = recommendationVideoRate(row)
  const effort = recommendationEncodeEffort(row)
  if (!quality || !Number.isFinite(rate) || rate <= 0 ||
      !Number.isFinite(effort) || effort <= 0) return status('incomplete-observation')
  const observed = { logRate: Math.log(rate / forecast.maximumVideoRate), mean: quality.mean / 100,
    p5: quality.p5 / 100, logEncodeEffort: Math.log1p(effort) }
  return { ...base, status: 'matched-fresh-tuning', responseFingerprint: row.sampleResponseFingerprint,
    sampleFrames: samples.map(sample => sample.frames), observed,
    residual: Object.fromEntries(forecastAxes.map(axis => [axis, observed[axis] - forecast.vector[axis]])) }
}

/** Keep comparison checkpoints replayable without copying run-local media
 * paths or recursive per-frame diagnostics into every arm. Scores, timing,
 * provenance and the measured candidate settings remain intact. */
export function compactComparisonReport(report) {
  const compactMeasurements = Array.isArray(report?.measurements)
    ? report.measurements.map(candidate => compactTraceCandidate(candidate))
    : report?.measurements
  const compact = { ...report, ...(compactMeasurements ? { measurements: compactMeasurements } : {}) }
  if (compact.sampleSoftwareDecode?.byProbe) {
    compact.sampleSoftwareDecode = { ...compact.sampleSoftwareDecode }
    delete compact.sampleSoftwareDecode.byProbe
  }
  delete compact.finalistValidation
  delete compact.observedBest
  delete compact.validatedWinner
  return compact
}

function compactComparisonCheckpointReport(report, catalogue) {
  const compact = compactComparisonReport(report)
  if (Array.isArray(catalogue)) {
    compact.comparisonCataloguePacked = packReplayCatalogue(catalogue)
    delete compact.comparisonCatalogue
  }
  return compact
}

import { planColdTemporalContextPilot, observeMatchedContextCorpus, pairTemporalContextTrial, parseTemporalContextFrameHashes, sameTemporalContextFrames, fullFileCalibrationPolicyScope, boundFullFileQualificationScope, adaptiveCalibrationScope, adaptiveCatalogueDigest, prepareAdaptiveCalibration, calibrateJointDecisionResolution, evaluateLiveJointEpoch, createJointReferenceObserver, usesIsolatedJointEvidence, calibratedPanelEconomicHeadroom, evaluateFullFileApproval, evaluateAuditedStagingApproval, captureFullFileReference, createFullFileReferenceObserver, canonicalPriorSourceKeys, assertReferenceTrainingContext, evaluateResearchAuditStop, collectFullFileCalibrationTrajectory, qualifyTuningTimingEnvelope, prepareRegisteredSearchCalibration,tuningQualificationCohortIdentity } from './optimstream-adaptive-calibration.mjs'
import { calibratedOutputQualityBinding, resolveSelectedOutputQuality } from './optimstream-adaptive-calibration.mjs'

const localInput = ['-protocol_whitelist','fd']

/** Lossless trace dictionary. Store each non-quality setting once, with
 * the original coordinate order independent of catalogue sort/group order. */
export function packReplayCatalogue(catalogue) {
  const catalogueRuns = [], catalogueOrder = [], byPoint = new Map()
  for (const { quality, ...point } of catalogue) {
    const key = JSON.stringify(point)
    let index = byPoint.get(key)
    if (index === undefined) {
      index = catalogueRuns.length
      byPoint.set(key, index)
      catalogueRuns.push({ point, qualities: [] })
    }
    catalogueRuns[index].qualities.push(quality)
    catalogueOrder.push(index)
  }
  return { catalogueRuns, catalogueOrder }
}

/** Historical replay seeds stored contiguous runs without an order vector.
 * Both representations reconstruct exactly the original coordinate sequence. */
export function unpackReplayCatalogue({ catalogueRuns, catalogueOrder }) {
  if (catalogueOrder === undefined)
    return catalogueRuns.flatMap(({ point, qualities }) => qualities.map(quality => ({ ...point, quality })))
  if (!Array.isArray(catalogueOrder)) throw new Error('Invalid replay catalogue order')
  const cursors = catalogueRuns.map(() => 0)
  const catalogue = catalogueOrder.map(index => {
    if (!Number.isSafeInteger(index) || index < 0 || index >= catalogueRuns.length)
      throw new Error('Invalid replay catalogue order index')
    const { point, qualities } = catalogueRuns[index]
    const cursor = cursors[index]++
    if (cursor >= qualities.length) throw new Error('Replay catalogue order exceeds stored qualities')
    return { ...point, quality: qualities[cursor] }
  })
  if (cursors.some((count, i) => count !== catalogueRuns[i].qualities.length))
    throw new Error('Replay catalogue order omits stored qualities')
  return catalogue
}

export function resolveBenchmarkCapturePoints(policy, catalogue, points, nativeBitDepth) {
  const legal = new Map(catalogue.map(point => [policy.candidateEncodingKey(point), point]))
  const requested = points.map(point => policy.candidateEncodingKey({ measuredBitDepth: nativeBitDepth, ...point }))
  if (new Set(requested).size !== requested.length) {
    throw new Error('Benchmark capture requires unique settings in the verified encoder catalogue')
  }
  const unverified = points.filter((_point, index) => !legal.has(requested[index]))
  if (unverified.length) {
    const summary = unverified.slice(0, 4).map(point =>
      [point.encoder, point.preset, 'q' + point.quality, point.measuredEncoderControl].filter(Boolean).join('/'))
    throw new Error('Benchmark capture settings are not in the verified encoder catalogue: ' + summary.join(', '))
  }
  const selected = requested.map(key => legal.get(key))
  const firstGpu = selected.findIndex(point => point.gpuId !== undefined)
  if (firstGpu > 0) selected.unshift(...selected.splice(firstGpu, 1))
  return selected
}

async function readProbeMetadata(measurement, binary, args, signal) {
  const { stdout, stderr } = await measurement.runOptimStreamMediaProcess(binary, args, signal)
  if (stderr.trim()) throw new Error(stderr.trim())
  return JSON.parse(stdout)
}

export async function probeSourceMetadata(measurement,modules,sourcePath,signal){
  try{return await readProbeMetadata(measurement,modules.ffprobe,
    ['-v','error',...localInput,'-show_format','-show_streams','-show_data_hash','sha256','-of','json',sourcePath],signal)}
  catch(error){
    if(measurement.isMediaDecodeFailure(error)||error instanceof measurement.MediaProcessExitError&&error.code!==null&&
      /Protocol .* not on whitelist|Unsafe file name|Unknown format|Invalid data found/i.test(error.stderr))
      throw new UnsupportedLocalVideoInput('Input is not a recognized self-contained decodable video',{cause:error})
    throw error
  }
}

function inspectSourceAdmission(measurement,modules,sourcePath,metadata,outputExtension='.'+(modules.options.outputContainer??'mkv')){
  const video=selectStandalonePrimaryVideo(metadata.streams),analysis=modules.parser.parseFFprobeOutput(sourcePath,metadata)
  try{modules.command.assertRetainedArtworkTarget(analysis,outputExtension)}catch(error){throw new UnsupportedLocalVideoInput(error.message,{cause:error})}
  const nativeBitDepth=measurement.nativeOptimizationBitDepth(analysis.video?.pixelFormat)
  if(!nativeBitDepth)throw new UnsupportedLocalVideoInput('Standalone measurement requires a native 8-bit or 10-bit 4:2:0 video stream')
  if(!Number.isFinite(analysis.durationMs)||analysis.durationMs<=0||!analysis.video?.frameRate||analysis.video.bitDepth!==nativeBitDepth)
    throw new UnsupportedLocalVideoInput('Standalone measurement requires positive duration, known frame rate, and verified native bit depth')
  if(analysis.video.dolbyVisionProfile!==undefined||analysis.video.hdrFormat&&!['SDR','HDR10','PQ'].includes(analysis.video.hdrFormat))
    throw new UnsupportedLocalVideoInput('Standalone measurement does not encode Dolby Vision, HDR10+, HLG, or unrecognized HDR formats')
  const legacyCapture=modules.options.capture?.metric==='legacy-audit'
  if(legacyCapture&&(nativeBitDepth!==8||['smpte2084','arib-std-b67'].includes(video.color_transfer)))
    throw new UnsupportedLocalVideoInput('Legacy benchmark capture is limited to 8-bit SDR evidence')
  let metricBasis,scoringEligibility
  if(!legacyCapture)try{
    metricBasis=measurement.resolveOptimizationMetricBasis({width:video.width,height:video.height,sampleAspectRatio:video.sample_aspect_ratio,
      pixelFormat:analysis.video.pixelFormat,colorTransfer:video.color_transfer,colorPrimaries:video.color_primaries,colorSpace:video.color_space,colorRange:analysis.video.colorRange})
  }catch(error){
    if(error?.name!=='OptimizationMetricEligibilityError'||!error.reason?.code)throw error
    scoringEligibility=error.reason
  }
  return {video,analysis,nativeBitDepth,metricBasis,scoringEligibility}
}

async function countCalibrationVideoFrames(measurement,binary,file,inputArgs,signal){
  const info=await readProbeMetadata(measurement,binary,
    ['-v','error',...inputArgs,'-count_frames','-select_streams','V:0','-show_streams','-of','json',file],signal)
  const count=Number(info.streams?.[0]?.nb_read_frames)
  if(!Number.isSafeInteger(count)||count<1)throw new Error('Full-frame count unavailable')
  return count
}

/** Replay two policies against the same measured points. No outcome is
 * invented for an unrecorded point, and an unavailable timer stays unknown. */
/** Qualification-only synthetic transfer and evaluator scope. The target
 * oracle stays inside the evaluator; only allowlisted prior rows are admitted
 * to proposal state. Real-media provenance belongs to bound capture replay. */
const qualificationCoordinate=point=>Object.freeze(Object.fromEntries(
  ['encoder','gpuId','preset','quality','measuredBitDepth','measuredRateControlMode','measuredTargetRateKbps','measuredEncoderControl']
    .filter(name=>point[name]!==undefined).map(name=>[name,point[name]])))
const denseArray=rows=>Array.isArray(rows)&&Array.from(rows,(_,i)=>Object.hasOwn(rows,i)).every(Boolean)
function checkedReplayQualification(qualification, native, probeLimit, policy){
  if(qualification===undefined)return undefined
  const {effortReference,referenceBasis,checkpoints,transfer}=qualification
  if(!native||!Number.isFinite(effortReference)||effortReference<=0||
    !['training-only','declared-source'].includes(referenceBasis)||!denseArray(checkpoints)||!checkpoints.length||
    new Set(checkpoints).size!==checkpoints.length||checkpoints.some(n=>!Number.isSafeInteger(n)||n<1||n>probeLimit))
    throw new Error('Qualification requires native objective, frozen effort reference and distinct budget checkpoints')
  if(!transfer)return {effortReference,referenceBasis,checkpoints:[...checkpoints],history:[]}
  const {evidenceKind,tier,target,trainingSources,history}=transfer
  const source=s=>s&&/^[a-f0-9]{64}$/.test(s.sourceSha256??'')&&typeof s.group==='string'&&s.group.length>0
  if(evidenceKind!=='synthetic-fixture'||!['none','cross-group','partial-same-group'].includes(tier)||!source(target)||
    !denseArray(trainingSources)||trainingSources.some(s=>!source(s))||!denseArray(history)||
    new Set(trainingSources.map(s=>s.sourceSha256)).size!==trainingSources.length||
    trainingSources.some(s=>s.sourceSha256===target.sourceSha256)||
    tier==='none'&&(trainingSources.length||history.length)||
    tier!=='none'&&!history.length||
    tier==='cross-group'&&trainingSources.some(s=>s.group===target.group)||
    tier==='partial-same-group'&&!trainingSources.some(s=>s.group===target.group))
    throw new Error('Synthetic transfer requires an independent target and tier-compatible frozen training-source allowlist')
  const allowed=new Set(trainingSources.map(s=>s.sourceSha256)),keys=new Set()
  const rows=history.map(row=>{
    if(!row||!allowed.has(row.sourceSha256)||!row.point||!Number.isFinite(row.rateRatio)||row.rateRatio<=0||
      !Number.isFinite(row.sourceRateRatio)||row.sourceRateRatio<=0)throw new Error('Transfer observation outside qualified training scope')
    const key=JSON.stringify([row.sourceSha256,policy.candidateEncodingKey(row.point)])
    if(keys.has(key))throw new Error('Duplicate transfer observation')
    keys.add(key)
    // Only canonical model fields pass into the solver; an evaluator cannot
    // accidentally embed sealed outcomes or extra metadata on a coordinate.
    const point=qualificationCoordinate(row.point)

    const quality=['p5','mean','structuralP5','structuralMean']
    if(quality.some(name=>row[name]!==undefined&&!(Number.isFinite(row[name])&&row[name]>=0&&row[name]<=100))||
      row.censored!==undefined&&row.censored!==true||row.cambi!==undefined&&!(Number.isFinite(row.cambi)&&row.cambi>=0)||
      ['probeSecondsPerSampleSecond','encodeSecondsPerSampleSecond'].some(name=>row[name]!==undefined&&!(Number.isFinite(row[name])&&row[name]>0)))
      throw new Error('Invalid synthetic transfer outcome')
    const fields=['censored',...quality,'cambi','probeSecondsPerSampleSecond','encodeSecondsPerSampleSecond']
    return {point,sourceSha256:row.sourceSha256,rateRatio:row.rateRatio,sourceRateRatio:row.sourceRateRatio,
      ...Object.fromEntries(fields.filter(name=>row[name]!==undefined).map(name=>[name,row[name]]))}
  })
  if(tier==='partial-same-group'&&!history.some(row=>trainingSources.some(s=>s.sourceSha256===row.sourceSha256&&s.group===target.group)))
    throw new Error('Partial transfer requires actual distinct-source same-group observations')
  return {effortReference,referenceBasis,checkpoints:[...checkpoints],history:Object.freeze(rows.map(row=>Object.freeze(row))),
    transfer:{evidenceKind,tier,target:{...target},trainingSources:trainingSources.map(s=>({...s})),observations:rows.length}}
}

export async function compareOptimStreamReplay(policy, { catalogue, measurements, sizeLowerBounds = [], qualityProfile, maximumOutputBytesPerSecond, probeLimit, encodeBudgetMs, costBasis = 'encode', solverModule, solverKinds, objectiveMode = 'legacy-non-production', nativeObjective, qualification }) {
  const native = objectiveMode === 'native-anchored'
  if (!['legacy-non-production','native-anchored'].includes(objectiveMode) || native !== Boolean(nativeObjective))
    throw new Error('Native-anchored replay requires explicit native objective and source geometry; legacy replay is non-production')
  if(native){
    const {metricModel,qualityBasis,sourceBytes,sourceRate,retainedRate,sourceDurationSeconds}=nativeObjective
    if(!vmafIncludesCambi(metricModel)||!['primary-reference','symmetric-filtered'].includes(qualityBasis)||
      !Number.isFinite(sourceRate)||sourceRate<=0||!Number.isFinite(retainedRate)||retainedRate<0||
      sourceRate-retainedRate!==maximumOutputBytesPerSecond||!Number.isFinite(sourceDurationSeconds)||sourceDurationSeconds<=0||
      !Number.isSafeInteger(sourceBytes)||sourceBytes<=0||sourceRate!==sourceBytes/sourceDurationSeconds)
      throw new Error('Native-anchored replay requires matching metric and source geometry')
    if(!solverModule||costBasis!=='probe-wall')throw new Error('Native-anchored replay requires registered solvers and recorded probe-wall costs')
    if(sizeLowerBounds.length)throw new Error('Native-anchored replay requires scored observations, not censored sampled-rate bounds')
    const comparable=measurements.filter(policy.isComparableOptimStreamObservation)
    if(new Set(comparable.map(row=>row.stratifiedPanelEvidence!==undefined)).size>1||
      measurements.some(row=>!policy.isOptimizationMetricBasis(row.metricBasis)||row.metricBasis.model!==metricModel||
        !sameOptimizationMetricContract(measurements[0].metricBasis,row.metricBasis)||!Number.isFinite(row.probeWallMs)||row.probeWallMs<=0)||
      comparable.some(row=>!recommendationQuality(row,qualityBasis)||!Number.isFinite(recommendationVideoRate(row))||
        !Number.isFinite(recommendationEncodeEffort(row))||recommendationEncodeEffort(row)<=0))
      throw new Error('Native-anchored replay requires matching scored structural or weighted projection and encode effort')
  }
  const qualificationScope=checkedReplayQualification(qualification,native,probeLimit,policy)
  const evaluateFrozenSet=(points,selection,effortReference)=>{
    const selected=new Set(selection.keys)
    const measured=selectAnchoredRecommendationSet(points.filter(point=>selected.has(point.key)),{effortReference})
    return {axes:['mean','p5','savings','encode-effort'],effortReference,
      selectedKeys:selection.keys,utility:measured.bounds.at(-1)?.lower??0}
  }
  const nativeProjection=native?{
    qualityBasis:nativeObjective.qualityBasis,sourceBytes:nativeObjective.sourceBytes,
    durationSeconds:nativeObjective.sourceDurationSeconds,retainedBytesPerSecond:nativeObjective.retainedRate,
    maximumVideoRate:maximumOutputBytesPerSecond,candidateKey:policy.candidateEncodingKey,comparable:policy.isComparableOptimStreamObservation}:undefined
  const replayAdmission=policy.createOptimStreamRecommendationAdmission(qualityProfile,maximumOutputBytesPerSecond)
  const replayTier=row=>policy.optimStreamRecommendationTier(row,qualityProfile,maximumOutputBytesPerSecond,nativeProjection)
  const nativeEvidence=(rows,oracle=false)=>{
    if(!native)return undefined
    const qualityPoints=measuredRecommendationPoints(rows,nativeProjection)
    const points=measuredRecommendationPoints(rows.filter(row=>replayTier(row)!==undefined),{...nativeProjection,recommendationTier:replayTier})
    const discovery=prepareJointQualityDiscovery(qualityPoints)
    const recommendationSet=selectAnchoredRecommendationSet(points)
    const commonEvaluation=qualificationScope?evaluateFrozenSet(points,oracle?
      selectAnchoredRecommendationSet(points,{effortReference:qualificationScope.effortReference}):recommendationSet,
      qualificationScope.effortReference):undefined
    return {feasible:qualityPoints.length,admitted:points.length,qualityFrontier:discovery.frontier,qualityHypervolume:discovery.baseline,
      recommendationSet,...(commonEvaluation?{commonEvaluation}:{})}
  }
  const kinds = solverKinds ?? solverModule?.optimizationSolverKinds ?? []
  if (solverKinds !== undefined && (!solverModule || !kinds.length ||
      new Set(kinds).size !== kinds.length || kinds.some(kind => !solverModule.optimizationSolverKinds.includes(kind))))
    throw new Error('Replay requires distinct registered solver kinds')
  // Qualification candidate inputs contain coordinates only, never oracle
  // scores embedded on a point by a synthetic fixture generator.
  if(qualificationScope)catalogue=Object.freeze(catalogue.map(qualificationCoordinate))
  const byKey = new Map(catalogue.map(point => [policy.candidateEncodingKey(point), point]))
  if(qualificationScope?.history.some(row=>!byKey.has(policy.candidateEncodingKey(row.point))))
    throw new Error('Synthetic transfer coordinates must belong to the pinned catalogue')
  const observed = new Map(measurements.map(point => [policy.candidateEncodingKey(point), point]))
  const censored = new Map(sizeLowerBounds.map(point => [policy.candidateEncodingKey(point), point]))
  if (!catalogue.length || byKey.size !== catalogue.length || observed.size !== measurements.length || censored.size !== sizeLowerBounds.length ||
      [...observed.keys()].some(key => !byKey.has(key)) || [...censored].some(([key, bound]) =>
        !byKey.has(key) || observed.has(key) || bound.maximumSampleOutputBytesPerSecond !== maximumOutputBytesPerSecond ||
        !(bound.prefixOutputBytes / bound.plannedSampleDurationSeconds > maximumOutputBytesPerSecond)))
    throw new Error('Replay requires unique evidence and valid size bounds inside one pinned catalogue')
  const select = rows => {
    try { return policy.selectMeasuredCandidate(qualityProfile, rows, maximumOutputBytesPerSecond) }
    catch (error) { if (!(error instanceof policy.MeasuredQualityError)) throw error }
  }
  const qualityAcceptanceEvaluated = measurements.length > 0 && !measurements.some(row => row.metricBasis?.qualityContract === 'uncalibrated')
  const qualified = rows => qualityAcceptanceEvaluated
    ? select(rows.filter(replayAdmission)) : undefined
  const budgetStop = costBasis === 'probe-wall' ? 'recorded-probe-wall-budget' : 'recorded-encode-budget'
  const best = rows => qualityAcceptanceEvaluated ? qualified(rows) : policy.bestInBudgetOptimStreamObservation(rows, maximumOutputBytesPerSecond)
  const bestKnown = best(measurements)
  const bestKey = bestKnown && policy.candidateEncodingKey(bestKnown)
  const run = async propose => {
    const seen = new Set(), rows = [], bounds = [], trace = []
    const probeWallMs = new Map(), budgetDeferred = new Set()
    let candidateKeys
    let encodeMs = 0, selectionMs = 0
    let stop = 'probe-limit'
    let missing
    let firstBestProbe, firstFeasibleProbe, lastDecision, lastPhase, lastForecast; const checkpoints=[]
    const forecastScores={scored:0,missing:0,positive:0,negative:0,brier:0,logLoss:0,infiniteLosses:0}
    const forecastReport=()=>({scope:'prequential-dispatched-rate-feasibility',scored:forecastScores.scored,missing:forecastScores.missing,
      positive:forecastScores.positive,negative:forecastScores.negative,
      brier:forecastScores.scored?forecastScores.brier/forecastScores.scored:null,
      logLoss:forecastScores.scored&&!forecastScores.infiniteLosses?forecastScores.logLoss/forecastScores.scored:null,
      infiniteLosses:forecastScores.infiniteLosses,calibration:'unvalidated'})
    while (trace.length < probeLimit) {
      if (encodeMs >= encodeBudgetMs) { stop = budgetStop; break }
      const selectionStarted = performance.now()
      lastDecision=undefined;lastPhase=undefined;lastForecast=undefined
      const point = await propose(rows, seen, probeWallMs, encodeBudgetMs - encodeMs, bounds, candidateKeys,
        decision=>{lastDecision={reason:decision.reason,pending:decision.pending}
          const p=decision.prediction?.sizeFeasibility
          if(qualificationScope&&decision.point&&Number.isFinite(p)&&p>=0&&p<=1)
            lastForecast={key:policy.candidateEncodingKey(decision.point),probability:p}},
        phase=>{lastPhase={phase:phase.phase,coverage:phase.coverage,blocking:phase.blocking,total:phase.total}})
      selectionMs += performance.now() - selectionStarted
      if (!point) { stop = budgetDeferred.size ? budgetStop : 'policy-stopped'; break }
      const key = policy.candidateEncodingKey(point)
      if (!byKey.has(key) || seen.has(key) || budgetDeferred.has(key)) { stop = 'out-of-catalogue-or-repeat'; missing = point; break }
      const measured = observed.get(key)
      const bound = censored.get(key)
      const outcome = measured ?? bound
      if (!outcome) { stop = 'missing-measurement'; missing = point; break }
      const work = costBasis === 'probe-wall' ? outcome.probeWallMs : measured?.encodingDurationMs
      if (!Number.isFinite(work) || work < 0) {
        stop = costBasis === 'probe-wall' ? 'missing-probe-wall-time' : 'missing-encode-time'; missing = point; break
      }
      if (encodeMs + work > encodeBudgetMs) {
        // A revealed dispatch cost cannot fit now or later in this run. Do not
        // reveal its response, spend time, or train on the unexecuted probe.
        budgetDeferred.add(key)
        candidateKeys ??= new Set(byKey.keys())
        candidateKeys.delete(key)
        continue
      }
      seen.add(key)
      if (Number.isFinite(outcome.probeWallMs) && outcome.probeWallMs > 0) probeWallMs.set(key, outcome.probeWallMs)
      if (measured) rows.push(qualificationScope?structuredClone(measured):measured)
      else bounds.push(bound)
      encodeMs += work
      if (key === bestKey) firstBestProbe = trace.length + 1
      if(native&&measured&&firstFeasibleProbe===undefined&&isFeasibleAnchoredRecommendation(measured,nativeProjection))firstFeasibleProbe=trace.length+1
      if(qualificationScope){
        const rate=measured&&recommendationVideoRate(measured)
        if(lastForecast?.key===key&&Number.isFinite(rate)&&rate>0){
          const actual=Number(rate<maximumOutputBytesPerSecond),p=lastForecast.probability
          forecastScores.scored++;forecastScores[actual?'positive':'negative']++
          forecastScores.brier+=(p-actual)**2
          const loss=actual?-Math.log(p):-Math.log1p(-p)
          if(Number.isFinite(loss))forecastScores.logLoss+=loss;else forecastScores.infiniteLosses++
        }else forecastScores.missing++
      }
      const leader = qualified(rows)
      trace.push({ candidateKey: key, encoder: point.encoder, preset: point.preset, quality: point.quality, encodeMs, selectionMs,
        ...(bound ? { outcome: 'size-censored' } : {}), feasible: leader ? policy.candidateEncodingKey(leader) : undefined,
        ...(lastDecision?{decision:lastDecision}:{}),...(lastPhase?{recommendationPhase:lastPhase}:{}) })
      if(qualificationScope?.checkpoints.includes(trace.length))checkpoints.push({probes:trace.length,probeMs:encodeMs,selectionMs,evidence:nativeEvidence(rows),forecast:forecastReport()})
    }
    return { stop, missing, encodeMs, selectionMs, firstBestProbe, firstFeasibleProbe, trace, best: best(rows),...(qualificationScope?{checkpoints,forecast:forecastReport()}:{}),
      ...(lastDecision?{lastDecision}:{}),...(lastPhase?{lastPhase}:{}),
      ...(native?{nativeEvidence:nativeEvidence(rows)}:{}) }
  }
  // A solver instance owns its whole trajectory, as in the live engine.
  // Proposal time is separate from the historical encode/probe cost.
  const runSolver = async kind => {
    const solver = solverModule.createOptimizationSolver(kind)
    const posteriorCache = policy.createOptimStreamPosteriorCache()
    return run((rows, seen, probeWallMs, remainingMs, bounds, candidateKeys, onDecision,onRecommendationPhase) => solver.nextProbe(undefined, {
      catalogue, measurements: rows, attempted: seen, profile: qualityProfile, maximumOutputBytesPerSecond,
      probeOptions: { posteriorCache, probeWallMs, sizeLowerBounds: bounds, candidateKeys,onDecision,
        ...(native?{feasibilityPolicy:{history:qualificationScope?.history??[],activateStopping:false,metricModel:nativeObjective.metricModel,
          recommendationAdmission:replayAdmission,
          recommendationQualityBasis:nativeObjective.qualityBasis,
          recommendationSource:{sourceRate:nativeObjective.sourceRate,retainedRate:nativeObjective.retainedRate},
          economics:policy.optimStreamEconomicSearch(nativeObjective.sourceDurationSeconds),
          liveObservationOrder:new Map(rows.map((row,i)=>[policy.candidateEncodingKey(row),i])),onRecommendationPhase}}:{}),
        ...(costBasis === 'probe-wall' ? { timeBudget: { remainingMs } } : {}) },
    }))
  }
  const legacyAdaptiveCache = solverKinds === undefined && !native ? policy.createOptimStreamPosteriorCache() : undefined
  const result = {
    catalogueCount: catalogue.length, recordedCount: measurements.length, censoredCount: sizeLowerBounds.length,
    oracleScope: measurements.length + sizeLowerBounds.length === catalogue.length ? 'entire-pinned-catalogue' : 'recorded-points-only',
    probeLimit, encodeBudgetMs, costBasis, bestKnown, qualityAcceptanceEvaluated,
    objectiveMode, productionEngineReproduced:false,
    ...(native?{nativeObjective,nativeOracle:nativeEvidence(measurements,true),legacyProfileDiagnosticsOnly:true}:{}),
    ...(qualificationScope?{qualification:{effortReference:qualificationScope.effortReference,referenceBasis:qualificationScope.referenceBasis,
      checkpoints:qualificationScope.checkpoints,transfer:qualificationScope.transfer}}:{}),
    ...(solverKinds === undefined && !native ? {
      legacy: await run((rows, seen, _probeWallMs, _remainingMs, _bounds, candidateKeys) =>
        policy.nextCandidateSearch(catalogue, rows, qualityProfile, undefined, undefined, seen, undefined, candidateKeys)[0]),
      optimStream: await run((rows, seen, probeWallMs, remainingMs, bounds, candidateKeys) => policy.nextOptimStreamProbeAsync(
        undefined, catalogue, rows, seen, {
          maximumOutputBytesPerSecond, posteriorCache: legacyAdaptiveCache, probeWallMs, sizeLowerBounds: bounds, candidateKeys,
          ...(costBasis === 'probe-wall' ? { timeBudget: { remainingMs } } : {}),
        },
      )),
    } : {}),
  }
  if (solverModule) {
    const strategies = {}
    // Serial proposals avoid CPU contention between compared strategies.
    for (const kind of kinds) strategies[kind.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = await runSolver(kind)
    return { ...result, strategies }
  }
  return result
}

/** Counterfactual stopping on a chronological, recorded-coordinate subset.
 * Only coordinate identities are known in advance. Each observation becomes
 * available after its historical dispatch. Never treat this retrospective
 * subset as the complete legal catalogue or an independent-title certificate.
 * Cached and cross-title evidence are omitted when their original timing and
 * arrival provenance cannot be reconstructed. */
export async function replayEconomicStopping(policy, report, events) {
  const starts = events.filter(event => event.event === 'search-start')
  if (starts.length !== 1 || optimStreamReportBinding(report, starts[0]) !== 'exact')
    throw new Error('Economic replay requires one exactly source-bound report and search trace')
  if (report.executionMode === 'throughput-capture' || report.executionMode === 'parallel-device-search')
    throw new Error('Economic replay requires isolated probe timing')
  const cap = report.maximumOutputBytesPerSecond
  const duration = report.samplePlan?.durationMs / 1000
  if (!(Number.isFinite(cap) && cap > 0 && Number.isFinite(duration) && duration > 0))
    throw new Error('Economic replay requires the whole-source duration and sampled video-rate ceiling')
  const catalogue = [], outcomes = [], seenKeys = new Set()
  const positive = value => Number.isFinite(value) && value > 0
  for (const event of events) {
    if (event.event !== 'probe-result' || event.phase !== 'tuning') continue
    const point = event.point
    if (!point) throw new Error('Missing recorded probe coordinate')
    const key = policy.candidateEncodingKey(point)
    if (seenKeys.has(key)) throw new Error('Duplicate recorded probe coordinate')
    seenKeys.add(key)
    const score = event.scores?.length === 1 ? event.scores[0] : undefined
    const bound = event.savingsRejections?.length === 1 ? event.savingsRejections[0] : undefined
    if (score && policy.candidateEncodingKey(score) !== key ||
        bound && policy.candidateEncodingKey(bound) !== key)
      throw new Error('Recorded probe evidence coordinate mismatch')
    const complete = score && !score.incompleteMeasurement && !score.qualityRejectedReason && !score.playbackBlockers?.length &&
      positive(score.outputBytes) && positive(score.sampledDurationSeconds) &&
      [score.vmafP5, score.vmafMean].every(value => Number.isFinite(value) && value >= 0 && value <= 100) &&
      Number.isFinite(score.cambiMean) && score.cambiMean >= 0
    const oversized = bound && positive(bound.prefixOutputBytes) && positive(bound.plannedSampleDurationSeconds) &&
      bound.prefixOutputBytes / bound.plannedSampleDurationSeconds > cap
    catalogue.push(point)
    outcomes.push({ key, score: complete ? score : undefined, bound: oversized ? bound : undefined,
      probeMs: positive(event.dispatchWallMs) ? event.dispatchWallMs : positive(event.probeWallMs) ? event.probeWallMs : undefined })
  }
  if (catalogue.length < 2) throw new Error('Economic replay requires at least two recorded tuning coordinates')
  if (new Set(outcomes.flatMap(row => row.score ? [row.score.metricBasis?.model ?? 'legacy'] : [])).size > 1)
    throw new Error('Economic replay cannot mix scoring models')
  const observed = [], bounds = [], attempted = new Set(), probeWallMs = new Map()
  const economics = policy.optimStreamEconomicSearch(duration)
  const choices = rows => policy.inBudgetOptimStreamChoices(rows, cap, {
    sourceDurationSeconds: duration, sourceSizeBytes: Number(report.sourceIdentity.bytes),
    bytesPerComputeSecond: economics.bytesPerComputeSecond,
  })
  const trace = []
  let firstEconomicStop, firstRecordedStop, cumulativeProbeMs = 0, unknownProbeCosts = 0
  // Keep the original order instead of simulating a different acquisition
  // trajectory for which the next requested measurement may not exist.
  for (const outcome of outcomes) {
    attempted.add(outcome.key)
    if (outcome.score) observed.push(outcome.score)
    if (outcome.bound) bounds.push(outcome.bound)
    if (outcome.probeMs === undefined) unknownProbeCosts++
    else { cumulativeProbeMs += outcome.probeMs; probeWallMs.set(outcome.key, outcome.probeMs) }
    let decision
    if (attempted.size < catalogue.length) await policy.nextOptimStreamProbeAsync(undefined, catalogue, observed, attempted, {
      maximumOutputBytesPerSecond: cap, probeWallMs, sizeLowerBounds: bounds,
      feasibilityPolicy: { history: [], economics },
      firstProbe: false,
      onDecision: value => { decision = value },
    })
    const resolvedCount = policy.countResolvedOptimizationCoordinates(catalogue, observed, bounds)
    const stopping = policy.decideOptimizationStopping({
      catalogueSize: catalogue.length, resolvedCount, searchTimedOut: false, noProbeFitsRemainingBudget: false,
      economicStop: decision?.economicStop,
    })
    const entry = { probes: attempted.size, resolvedCount, recordedProbeMs: cumulativeProbeMs,
      unknownProbeCosts, stopping, economicAssessment: decision?.economicAssessment, choices: choices(observed) }
    trace.push(entry)
    if (stopping.shouldStop && firstRecordedStop === undefined) firstRecordedStop = entry
    if (stopping.reason === 'estimated-economic-stop' && firstEconomicStop === undefined) firstEconomicStop = entry
  }
  const finalChoices = choices(observed)
  const roleKeys = values => Object.fromEntries(values.flatMap(choice => choice.objectives.map(role =>
    [role, policy.candidateEncodingKey(choice.candidate)])))
  const finalKeys = roleKeys(finalChoices)
  const stoppedKeys = firstEconomicStop ? roleKeys(firstEconomicStop.choices) : undefined
  return {
    evidenceKind: 'recorded-evidence', scope: 'chronological; recorded tuning coordinates only',
    sourceBinding: 'exact', sourceDurationSeconds: duration, recordedCoordinates: catalogue.length,
    fullCatalogueSize: starts[0].catalogueSize, recordedCacheReused: events.find(event => event.event === 'measurement-cache')?.reused,
    cachedAndTransferEvidenceIncluded: false, onlineResidualIncluded: false, productionStoppingReproduced: false,
    runtimeMeasured: false, optimalityCertified: false,
    firstEconomicStop, firstRecordedStop, finalChoices,
    sameFinalChoices: stoppedKeys ? ['highest-quality', 'balanced', 'smallest-file'].every(role =>
      stoppedKeys[role] !== undefined && stoppedKeys[role] === finalKeys[role]) : undefined,
    trace,
  }
}

/** Counterfactual replay of the actual production engine. The oracle may
 * reveal a recorded result only after the engine requests that coordinate.
 * An unavailable result stops replay, never becomes a simulated measurement. */
export async function replaySeededSearch(policy, engineModule, events, lookaheadRefinement) {
  if (lookaheadRefinement !== undefined) {
    const keys = ['initialFantasyCount', 'maxFantasyCount', 'absoluteTolerance']
    const coverageOnly = lookaheadRefinement?.requireCoverage === true && Object.keys(lookaheadRefinement).length === 1
    if (!coverageOnly && (!lookaheadRefinement || typeof lookaheadRefinement !== 'object' ||
        Object.keys(lookaheadRefinement).some(key => !keys.includes(key) && key !== 'requireCoverage') ||
        (Object.hasOwn(lookaheadRefinement, 'requireCoverage') && typeof lookaheadRefinement.requireCoverage !== 'boolean') ||
        keys.some(key => !Object.hasOwn(lookaheadRefinement, key)) ||
        !Number.isSafeInteger(lookaheadRefinement.initialFantasyCount) ||
        lookaheadRefinement.initialFantasyCount < 2 || lookaheadRefinement.initialFantasyCount % 2 ||
        !Number.isSafeInteger(lookaheadRefinement.maxFantasyCount) ||
        lookaheadRefinement.maxFantasyCount < 4 * lookaheadRefinement.initialFantasyCount ||
        !Number.isInteger(Math.log2(lookaheadRefinement.maxFantasyCount / lookaheadRefinement.initialFantasyCount)) ||
        !Number.isFinite(lookaheadRefinement.absoluteTolerance) || lookaheadRefinement.absoluteTolerance <= 0))
      throw new Error('Invalid explicit lookahead refinement options')
  }
  const starts = events.filter(row => row.event === 'search-start')
  const seeds = events.filter(row => row.event === 'search-replay-seed')
  const seed = seeds[0], start = starts[0]
  if (starts.length !== 1 || seeds.length !== 1 || optimStreamReportBinding(seed, start) !== 'exact')
    throw new Error('Require one exactly source-bound search replay seed; older interrupted traces lack it')
  if (seed.measurementVersion !== policy.MEASUREMENT_VERSION ||
      seed.timingMode !== 'isolated' || seed.ordered !== false ||
      seed.solverKind !== 'current-adaptive' || seed.searchBudgetMs !== null || seed.explicitFirstProbe)
    throw new Error('Replay requires a compatible ordinary unbounded isolated search seed')
  const cap = seed.maximumOutputBytesPerSecond, duration = seed.sourceDurationSeconds
  if (!(Number.isFinite(cap) && cap > 0 && Number.isFinite(duration) && duration > 0))
    throw new Error('Missing replay source economics')
  const catalogue = unpackReplayCatalogue(seed)
  const keyOf = policy.candidateEncodingKey
  const legal = new Set(catalogue.map(keyOf))
  if (catalogue.length !== start.catalogueSize || legal.size !== catalogue.length)
    throw new Error('Replay catalogue is incomplete or contains duplicate coordinates')
  const measured = [...seed.measurements], attempted = new Set(seed.attempted)
  const bounds = [...seed.sizeLowerBounds], timings = new Map(seed.probeWallMs)
  const initial = [...measured.map(keyOf), ...bounds.map(keyOf)]
  if (attempted.size !== seed.attempted.length || initial.some(key => !attempted.has(key)) ||
      [...attempted].some(key => !legal.has(key)) || new Set(initial).size !== initial.length ||
      attempted.size !== initial.length)
    throw new Error('Replay seed contains unmatched or unresolved initial evidence')
  const economics = { sourceDurationSeconds: duration, bytesPerComputeSecond: seed.bytesPerComputeSecond ?? undefined,
    ...(lookaheadRefinement === undefined ? {} : { lookaheadRefinement }) }
  if (seed.bytesPerComputeSecond !== null && (!Number.isFinite(seed.bytesPerComputeSecond) || seed.bytesPerComputeSecond < 0))
    throw new Error('Missing captured compute valuation')
  const oracle = new Map()
  for (const event of events) {
    if (event.event !== 'probe-result' || event.phase !== 'tuning') continue
    const key = keyOf(event.point)
    if (!legal.has(key) || oracle.has(key) || attempted.has(key)) throw new Error('Duplicate or out-of-domain replay outcome')
    const scores = event.scores ?? [], rejections = event.savingsRejections ?? []
    if ([...scores,...rejections].some(row => keyOf(row) !== key)) throw new Error('Replay outcome coordinate mismatch')
    const ms = event.dispatchWallMs ?? event.probeWallMs
    if (Number.isFinite(ms) && ms > 0 && scores.length + rejections.length === 1 &&
        scores.every(row => !row.incompleteMeasurement && !row.qualityRejectedReason && !row.playbackBlockers?.length) &&
        rejections.every(row => row.prefixOutputBytes / row.plannedSampleDurationSeconds > cap))
      oracle.set(key, { scores, rejections, ms })
  }
  const search = engineModule.createOptimizationEngine(Infinity)
  let liveCount = 0, missing, recordedProbeMs = 0
  const unavailable = new Error('Requested coordinate has no recorded outcome')
  const decisions = []
  const began = performance.now()
  try {
    await search.run({
      catalogue, measurements: measured, attempted, profile: seed.qualityProfile,
      maximumOutputBytesPerSecond: cap, nativeBitDepth: seed.nativeBitDepth,
      ordered: false, enforceBudget: false, probeWallMs: timings, sizeLowerBounds: bounds,
      warmStarts: seed.warmStarts, feasibilityPolicy: { history: seed.transferHistory, economics },
      admission: {
        get firstProbe() { return liveCount === 0 },
        get liveProbeCount() { return liveCount },
        hasMeasurementSlot(limit) { return initial.length + liveCount < limit },
        unsupportedReason() { return undefined },
        async admit(point) {
          if (!oracle.has(keyOf(point))) { missing = point; throw unavailable }
          liveCount++
          return true
        },
      },
      onDecision: decision => decisions.push(decision),
      async measure(point) {
        const outcome = oracle.get(keyOf(point))
        measured.push(...outcome.scores)
        bounds.push(...outcome.rejections)
        timings.set(keyOf(point), outcome.ms)
        recordedProbeMs += outcome.ms
      },
    })
  } catch (error) {
    if (error !== unavailable) throw error
    attempted.delete(keyOf(missing))
  }
  const resolvedCount = policy.countResolvedOptimizationCoordinates(catalogue, measured, bounds)
  const stopping = search.stoppingEvidence(catalogue.length, resolvedCount, false)
  const replayComplete = !missing && (policy.isOptimizationSearchComplete(stopping) || stopping.reason === 'estimated-economic-stop')
  return {
    evidenceKind: 'recorded-evidence', sourceBinding: 'exact', recordedSearchVersion: seed.searchVersion,
    searchVersion: policy.OPTIMIZATION_SEARCH_VERSION, catalogueSize: catalogue.length,
    ...(lookaheadRefinement === undefined ? {} : { lookaheadRefinement }),
    initialMeasurements: seed.measurements.length, availableOutcomes: oracle.size, consumedOutcomes: liveCount,
    replayStop: missing ? 'missing-recorded-outcome' : stopping.reason, replayComplete, missing,
    recordedProbeMs, replayWallMs: performance.now() - began, stopping,
    optimalityCertified: false, independentValidationPerformed: false,
    decisions, choices: policy.inBudgetOptimStreamChoices(measured, cap, economics),
  }
}

/** Compare the same recorded evidence with independent solver state.
 * A common prefix has identical requested actions and revealed outcomes.
 * Beyond divergence the timing and quality are not matched comparisons. */
export async function compareSeededSearchPolicies(policy, engineModule, events, lookaheadRefinement) {
  if (!lookaheadRefinement) throw new Error('Require explicit comparison refinement options')
  const baseline = await replaySeededSearch(policy, engineModule, events)
  const experimental = await replaySeededSearch(policy, engineModule, events, lookaheadRefinement)
  const key = row => row.point ? policy.candidateEncodingKey(row.point) : null
  const a = baseline.decisions, b = experimental.decisions
  let prefix = 0
  while (prefix < Math.min(a.length,b.length) &&
    key(a[prefix]) === key(b[prefix]) && a[prefix].reason === b[prefix].reason) prefix++
  const timing = rows => {
    const timed = rows.filter(row => Number.isFinite(row.selectionTiming?.totalMs))
    return { count: timed.length, totalMs: timed.reduce((sum,row)=>sum+row.selectionTiming.totalMs,0),
      objectiveMs: timed.reduce((sum,row)=>sum+row.selectionTiming.objectiveMs,0) }
  }
  return { evidenceKind: 'matched-recorded-search-comparison', sourceBinding: 'exact',
    comparisonComplete: baseline.replayComplete && experimental.replayComplete,
    commonDecisionPrefix: prefix, commonPrefixTiming: { baseline: timing(a.slice(0,prefix)), experimental: timing(b.slice(0,prefix)) },
    firstDivergence: prefix<a.length || prefix<b.length ? { baseline: a[prefix] ?? null, experimental: b[prefix] ?? null } : null,
    baseline, experimental, optimalityCertified: false, independentValidationPerformed: false }
}

export function compareSameFamilyCatalogue(policy, { catalogue, measurements, qualityProfile, maximumOutputBytesPerSecond }) {
  const familyKeys = new Set(catalogue.map(policy.candidateFamilyKey))
  const sorted = [...catalogue].sort((a, b) => a.quality - b.quality)
  const domainKeys = new Set(sorted.map(policy.candidateEncodingKey))
  const observations = new Map(measurements.map(row => [policy.candidateEncodingKey(row), row]))
  if (familyKeys.size !== 1 || domainKeys.size !== sorted.length || observations.size !== measurements.length ||
      [...observations.keys()].some(key => !domainKeys.has(key))) {
    throw new Error('Comparison requires one exact family and unique observations in its pinned catalogue')
  }
  const qualify = rows => {
    try {
      return { decision: 'qualified-in-sampled-evidence', selected: policy.selectMeasuredCandidate(qualityProfile, rows, maximumOutputBytesPerSecond) }
    } catch (error) {
      if (!(error instanceof policy.MeasuredQualityError)) throw error
      return { decision: error.decisionStatus }
    }
  }
  const maxProbes = policy.MAX_MEASURED_CANDIDATES_PER_PRESET
  const get = point => observations.get(policy.candidateEncodingKey(point))
  const arm = (rows, missing = []) => ({
    sequence: rows.map(row => row.quality),
    observedEncodeMs: rows.length > 0 && rows.every(row => row.encodingDurationMs !== undefined)
      ? rows.reduce((total, row) => total + row.encodingDurationMs, 0) : null,
    ...(missing.length ? { decision: 'missing-catalogue-evidence', missing } : qualify(rows)),
  })

  // Traditional discrete binary boundary baseline only. An assumed ordering
  // guides its next probe, never asserts anything about skipped points.
  const binary = []
  let lower = 0, upper = sorted.length - 1
  let binaryMissing
  while (lower <= upper && binary.length < maxProbes) {
    const middle = Math.floor((lower + upper) / 2)
    const point = get(sorted[middle])
    if (!point) { binaryMissing = sorted[middle]; break }
    binary.push(point)
    if (qualify([point]).selected) lower = middle + 1
    else upper = middle - 1
  }

  const adaptiveAtBudget = (max, choose = proposals => proposals) => {
    const adaptive = []
    let missing
    while (adaptive.length < max) {
      const proposals = choose(policy.nextCandidateSearch(sorted, adaptive, qualityProfile, max), adaptive)
      if (!proposals.length) break
      for (const proposal of proposals) {
        const point = get(proposal)
        if (!point) { missing = proposal; break }
        adaptive.push(point)
      }
      if (missing) break
    }
    return arm(adaptive, missing ? [missing] : [])
  }

  const denseMissing = sorted.filter(point => !get(point))
  const exhaustive = arm(sorted.map(get).filter(Boolean), denseMissing)
  const fixedBinary = arm(binary, binaryMissing ? [binaryMissing] : [])
  const currentAdaptive = adaptiveAtBudget(maxProbes)
  const reducedAdaptive = adaptiveAtBudget(Math.min(3, maxProbes))
  // Experimental, one-proposal replacement only: leave the last probe to
  // canonical range coverage, and never cut the budget based on a trend.
  const responseAdaptive = adaptiveAtBudget(maxProbes, (proposals, observed) => {
    if (observed.length !== 3 || maxProbes < 5 || !proposals.length) return proposals
    const ordered = observed.toSorted((left, right) => left.quality - right.quality)
    if (ordered[0].quality !== sorted[0].quality || ordered.at(-1).quality !== sorted.at(-1).quality ||
        ordered.some(point => !qualify([point]).selected || !(point.encodingDurationMs > 0))) return proposals
    const rate = point => point.outputBytes / point.sampledDurationSeconds
    if (ordered.slice(1).some((row, index) => rate(row) >= rate(ordered[index]) ||
        row.vmafMean >= ordered[index].vmafMean || row.vmafP5 > ordered[index].vmafP5)) return proposals
    const endpoint = ordered.at(-1)
    // A neighbor tests the observed storage/quality trade-off near the current
    // least-byte winner. It is not a prediction about that unmeasured setting.
    const neighbor = sorted.find(row => row.quality === endpoint.quality - 1)
    return neighbor && !observed.some(row => row.quality === neighbor.quality) ? [neighbor] : proposals
  })
  const feasible = measurements.filter(row => qualify([row]).selected)
  const frontier = measurements.every(row => row.encodingDurationMs !== undefined)
    ? policy.getNonDominatedMeasuredCandidates(qualityProfile, measurements, maximumOutputBytesPerSecond) : null
  const coverage = armResult => ({
    unseenFeasible: feasible.filter(row => !armResult.sequence.includes(row.quality)).map(row => row.quality),
    unseenNonDominated: frontier?.filter(row => !armResult.sequence.includes(row.quality)).map(row => row.quality) ?? null,
  })
  const agreement = (left, right) => left.selected && right.selected
    ? policy.candidateEncodingKey(left.selected) === policy.candidateEncodingKey(right.selected) : null
  return {
    family: [...familyKeys][0], pinnedQualities: sorted.map(row => row.quality), maxProbes,
    observedWorkScope: 'sample encode durations only; not separate live arm elapsed time',
    exhaustive, fixedBinary, adaptive: currentAdaptive,
    observedFrontier: frontier,
    exploratoryBudgetComparison: denseMissing.length || currentAdaptive.missing || reducedAdaptive.missing ? null : {
      reduced: { ...reducedAdaptive, ...coverage(reducedAdaptive), matchesDense: agreement(reducedAdaptive, exhaustive) },
      current: { ...currentAdaptive, ...coverage(currentAdaptive), matchesDense: agreement(currentAdaptive, exhaustive) },
    },
    responseAdaptiveComparison: denseMissing.length || responseAdaptive.missing || currentAdaptive.missing ? null : {
      experimental: {
        ...responseAdaptive, ...coverage(responseAdaptive), matchesDense: agreement(responseAdaptive, exhaustive),
        horizonComplete: responseAdaptive.sequence.length === sorted.length,
        stop: responseAdaptive.sequence.length === sorted.length ? 'dense-domain-measured' :
          responseAdaptive.sequence.length === maxProbes ? 'candidate-budget-incomplete' : 'unresolved-policy-stop',
      },
      current: { ...currentAdaptive, ...coverage(currentAdaptive), matchesDense: agreement(currentAdaptive, exhaustive) },
    },
    comparison: denseMissing.length || binaryMissing || currentAdaptive.missing ? null : {
      binaryMatchesDense: agreement(fixedBinary, exhaustive),
      adaptiveMatchesDense: agreement(currentAdaptive, exhaustive),
    },
  }
}


export async function measureSyntheticCatalogue(policy, measurement, fixture = 'simple') {
  if (fixture !== 'simple' && fixture !== 'mixed') throw new Error('Unknown synthetic measurement fixture')
  const mixed = fixture === 'mixed'
  const directory = await createOptimStreamScratch({ mode: 'system' })
  const signal = AbortSignal.timeout(30_000)
  let phase = 'fixture generation'
  const worker = new measurement.ChildProcessMeasurementRunner()
  const run = (binary, args, abortSignal = signal, cwd, onDiagnosticChunk) => worker.run(binary, args, abortSignal, cwd, onDiagnosticChunk)
  try {
    const inputPath = path.join(directory, 'synthetic.mkv')
    const generator = mixed ? 'two seconds static color bars, two seconds moving testsrc2 with seeded noise, 320x180 12fps FFV1' : 'four-second testsrc2 320x180 12fps FFV1'
    const inputArgs = mixed ? [
      '-f', 'lavfi', '-i', 'smptebars=size=320x180:rate=12:duration=2',
      '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=12:duration=2',
      '-filter_complex_threads', '1', '-filter_complex',
      '[1:v]noise=alls=14:allf=t+u:all_seed=1234[n];[0:v][n]concat=n=2:v=1:a=0[v]', '-map', '[v]',
    ] : ['-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=12']
    await run('ffmpeg', ['-v', 'error', ...inputArgs, '-t', '4', '-c:v', 'ffv1', '-threads', '1', inputPath])
    const durationMs = 4000, samplePositions = [0.25, 0.75], sampleDurationSeconds = 1
    const { sha256: sourceSha256 } = await hashOptimStreamSourceIdentity(inputPath, undefined, signal)
    const qualityProfile = 'balanced'
    const maximumOutputBytesPerSecond = (await stat(inputPath)).size / 4
    const ladder = policy.buildCandidateLadder('hevc', 'software')
    const preset = 'medium'
    const domain = ladder.filter(row => row.preset === preset)
    if (!domain.length) throw new Error('Synthetic smoke has no matching production-policy candidates')
    const low = Math.min(...domain.map(row => row.quality)), high = Math.max(...domain.map(row => row.quality))
    if (high - low > 8) throw new Error('Synthetic fixture budget exceeded')
    // The extended catalogue includes canonical search midpoints between the declared anchors.
    const catalogue = Array.from({ length: high - low + 1 }, (_, index) => ({ ...domain[0], quality: low + index }))
    const buildCandidates = rows => rows.map(row => ({ ...row, ffmpegArgs: [
      '-v', 'error', '-filter_threads', '1', '-threads', '1', '-i', '<input>', '-map', '0:v:0',
      '-c:v', 'libx265', '-preset', row.preset, '-crf', String(row.quality), '-pix_fmt', 'yuv420p',
      '-x265-params', 'pools=1:frame-threads=1:log-level=error', '<output>',
    ] }))
    const service = new measurement.MeasuredOptimizationService({ getFFmpegPath: () => 'ffmpeg' }, {
      run(binary, args, abortSignal, cwd, onDiagnosticChunk) {
        return run(binary, ['-filter_threads', '1', '-filter_complex_threads', '1', ...args], abortSignal, cwd, onDiagnosticChunk)
      },
    })
    const windows = []
    const denseStartedAt = performance.now()
    const measure = (rows, windowEvidence, sourcePreparation) => service.measure({
      metricMode: 'legacy-audit',
      inputPath, outputDirectory: directory, durationMs, qualityProfile, signal,
      samplePositions, sampleDurationSeconds, retainSamples: false, candidates: buildCandidates(rows), sourcePreparation, sourceSha256,
      async onSampleMeasured(sample) {
        windowEvidence.push({
          quality: sample.quality, sampleIndex: sample.sampleIndex, frames: sample.vmafScores.length, screeningOnly: sample.screeningOnly,
          ...measurement.summarizeFrameScores(sample.vmafScores, sample.cambiScores),
          outputBytes: sample.outputBytes, encodingDurationMs: sample.encodingDurationMs,
        })
      },
      async validateSample(filePath) {
        try {
          await run('ffmpeg', ['-v', 'error', '-xerror', '-threads', '1', '-i', filePath, '-map', '0:v:0', '-f', 'null', '-'])
          return []
        } catch {
          signal.throwIfAborted()
          return ['Synthetic sample failed software decode']
        }
      },
    })
    // Reuse immutable source evidence, not encoded candidates or their scores.
    const sourcePreparation = { samples: [] }
    phase = 'dense catalogue'
    const result = await measure(catalogue, windows, sourcePreparation)
    const catalogueElapsedMs = Math.round(performance.now() - denseStartedAt)
    const arms = compareSameFamilyCatalogue(policy, { catalogue, measurements: result.candidates, qualityProfile, maximumOutputBytesPerSecond })

    let online
    if (!mixed) {
      const measured = [], onlineWindows = []
      phase = 'online search'
      const onlineStartedAt = performance.now()
      await measurement.runMeasuredSearchRounds({
        signal,
        nextRound: () => policy.nextCandidateSearch(catalogue, measured, qualityProfile, policy.MAX_MEASURED_CANDIDATES_PER_PRESET),
        async measureRound(rows) { measured.push(...(await measure(rows, onlineWindows, sourcePreparation)).candidates) },
      })
      const onlineElapsedMs = Math.round(performance.now() - onlineStartedAt)
      const selected = policy.selectMeasuredCandidate(qualityProfile, measured, maximumOutputBytesPerSecond)
      const exactMetrics = ({ outputBytes, sampledDurationSeconds, vmafMean, vmafP5, cambiMean, playbackBlockers, incompleteMeasurement }) =>
        [outputBytes, sampledDurationSeconds, vmafMean, vmafP5, cambiMean, playbackBlockers, incompleteMeasurement]
      online = {
        sequence: measured.map(candidate => candidate.quality), selected, onlineElapsedMs,
        matchesReplayTrace: JSON.stringify(measured.map(candidate => candidate.quality)) === JSON.stringify(arms.adaptive.sequence),
        sameSelectedCandidate: !!arms.adaptive.selected && policy.candidateEncodingKey(selected) === policy.candidateEncodingKey(arms.adaptive.selected),
        matchesDenseSampleMetrics: measured.every(candidate => {
          const fromDense = result.candidates.find(row => policy.candidateEncodingKey(row) === policy.candidateEncodingKey(candidate))
          return !!fromDense && JSON.stringify(exactMetrics(candidate)) === JSON.stringify(exactMetrics(fromDense))
        }),
        measurements: measured, windows: onlineWindows,
      }
    }

    phase = 'result fingerprint'
    return {
      evidenceKind: 'measured-synthetic-cpu', syntheticCase: fixture, runtimeMeasured: true, hardwareMeasured: false,
      playbackScope: 'ffmpeg software decode only; no device compatibility measured',
      qualityProfile, source: generator, maximumOutputBytesPerSecond,
      measurementFingerprint: await service.getMeasurementFingerprint(signal),
      catalogueElapsedMs,
      samplePlan: { durationMs, sourceSha256, sourceGenerator: generator, samplePositions, sampleDurationSeconds,
        startsSeconds: measurement.planMeasuredSampleWindows(durationMs, samplePositions, sampleDurationSeconds).map(window => window.startSeconds) },
      policyVersions: { measurement: policy.MEASUREMENT_VERSION, search: policy.OPTIMIZATION_SEARCH_VERSION },
      measurements: result.candidates, windows, ...arms, online,
      sameSelectedCandidate: arms.comparison?.adaptiveMatchesDense ?? null,
    }
  } catch (error) {
    if (isAbortFrom(error, signal)) throw new Error('Synthetic FFmpeg smoke timed out during ' + phase, { cause: error })
    throw error
  } finally {
    await cleanMeasurementDirectory(directory)
  }
}

const cleanMeasurementDirectory = cleanOptimStreamScratch

/** Bind diagnostic scores to the same local file instances observed before
 * assessment. This is not byte equality, copy identity, or publication proof. */
export async function assessmentArtifactReceipt(reference, distorted, before, signal) {
  const files = [reference, distorted]
  const [sourceIdentity, encodedIdentity] = await Promise.all(files.map((file, i) =>
    resolveOptimStreamSourceIdentity(file, { expectedStat: before[i], signal })))
  const after = await Promise.all(files.map(file => lstat(file, { bigint: true })))
  signal?.throwIfAborted()
  if (before.some((previous, i) => !sameOptimStreamSourceStat(previous, after[i])))
    throw new Error('Assessment input changed before recording diagnostic evidence')
  return { artifactIdentityContract: 'filesystem-conditioned-assessment-v1', byteEqualityCertified: false,
    sourceIdentity, encodedIdentity, sourceBytes: Number(sourceIdentity.bytes), encodedBytes: Number(encodedIdentity.bytes) }
}

export async function calibrateLocalVmaf(measurement, modules, reference, distorted, start, hdr = false, grain = false, outputGrainPolicy, hdrGrainRemoval = false) {
  for (const input of [reference, distorted]) {
    if (!path.isAbsolute(input) || /^[/\\]{2}/.test(input) || !(await lstat(input)).isFile()) {
      throw new Error('VMAF calibration requires two absolute local regular video paths')
    }
  }
  if (!(grain && start === 'auto') && (!Number.isFinite(start) || start < 0)) throw new Error('Calibration start must be a nonnegative number of seconds or auto for grain assessment')
  const identities = grain || outputGrainPolicy || hdrGrainRemoval ? await Promise.all([reference, distorted].map(input => lstat(input, { bigint: true }))) : undefined
  const dir = await createOptimStreamScratch()
  try {
    const worker = new measurement.ChildProcessMeasurementRunner(true)
    const service = new measurement.MeasuredOptimizationService({ getFFmpegPath: () => modules.ffmpeg }, {
      run(binary, args, signal, cwd, onDiagnosticChunk) {
        return worker.run(binary, ['-filter_threads', '1', '-filter_complex_threads', '1', ...args.flatMap(arg =>
          arg === '-i' ? ['-threads', '1', arg] : [arg])], signal, cwd, onDiagnosticChunk)
      },
    })
    const signal = AbortSignal.timeout(grain && start === 'auto' ? 360_000 : outputGrainPolicy || hdrGrainRemoval || grain ? 120_000 : 20_000)
    if (outputGrainPolicy) {
      const analyses = []
      for (const input of [reference, distorted]) {
        const metadata = await readProbeMetadata(measurement, modules.ffprobe, [
          '-v', 'error', ...localInput,
          '-show_streams', '-show_format', '-of', 'json', input,
        ], signal)
        const streams = metadata.streams.filter(stream => stream.codec_type === 'video')
        if (streams.length !== 1 || streams[0].disposition?.attached_pic) throw new Error('Completed-output assessment requires a single video stream')
        analyses.push(modules.parser.parseFFprobeOutput(input, metadata))
      }
      const [source, encoded] = analyses
      if (!source.success || !encoded.success || !source.video || !encoded.video || !Number.isFinite(source.durationMs) || source.durationMs <= 0) {
        throw new Error('Completed-output assessment requires valid media analysis')
      }
      const grainOptions = { grainPolicy: outputGrainPolicy }
      modules.grain.assertGrainPolicySource(grainOptions, source.video)
      const result = await service.assessOutputQuality({
        sourcePath: reference, outputPath: distorted, outputDirectory: dir, durationMs: source.durationMs,
        qualityProfile: 'balanced', referenceFilter: modules.grain.grainReferenceFilter(grainOptions), signal,
      }, 1)
      return { ...result, grainPolicy: outputGrainPolicy, ...await assessmentArtifactReceipt(reference, distorted, identities, signal) }
    }
    if (grain) {
      let av1 = false, sourceDurationMs
      for (const input of new Set([reference, distorted])) {
        const metadata = await readProbeMetadata(measurement, modules.ffprobe, [
          '-v', 'error', ...localInput,
          '-show_streams', '-show_format', '-of', 'json', input,
        ], signal)
        const streams = metadata.streams.filter(stream => stream.codec_type === 'video')
        if (streams.length !== 1 || streams[0].disposition?.attached_pic) {
          throw new Error('Grain assessment requires a single video stream')
        }
        if (input === distorted) av1 = streams[0].codec_name === 'av1'
        if (input === reference && start === 'auto') {
          const analysis = modules.parser.parseFFprobeOutput(input, metadata)
          if (!analysis.success || !Number.isFinite(analysis.durationMs) || analysis.durationMs <= 0) throw new Error('Automatic grain assessment requires known source duration')
          sourceDurationMs = analysis.durationMs
        }
      }
      const result = start === 'auto'
        ? await service.assessGrainWindows(modules.ffmpeg, reference, distorted, dir, sourceDurationMs, signal, av1)
        : await service.compareGrainVmaf(modules.ffmpeg, reference, distorted, dir, start, signal, av1)
      const measurementFingerprint = await service.getMeasurementFingerprint(signal)
      return { ...result, measurementFingerprint, ...await assessmentArtifactReceipt(reference, distorted, identities, signal) }
    }
    if (hdr) {
      for (const input of new Set([reference, distorted])) {
        const metadata = await readProbeMetadata(measurement, modules.ffprobe, [
          '-v', 'error', ...localInput,
          '-show_streams', '-show_format', '-of', 'json', input,
        ], signal)
        const videoStreams = metadata.streams.filter(stream => stream.codec_type === 'video')
        const analysis = modules.parser.parseFFprobeOutput(input, metadata)
        if (videoStreams.length !== 1 || videoStreams[0].disposition?.attached_pic ||
          analysis.video?.hdrFormat !== 'HDR10' || analysis.video.dolbyVisionProfile !== undefined) {
          throw new Error('HDR VMAF calibration requires a single HDR10 video stream and excludes Dolby Vision, HDR10+, and HLG')
        }
      }
      const result = await service.measureHdrVmaf(modules.ffmpeg, reference, distorted, dir, start, signal, hdrGrainRemoval)
      if (!hdrGrainRemoval) return result
      return { ...result, ...await assessmentArtifactReceipt(reference, distorted, identities, signal) }
    }
    return await service.compareSdrVmafModels(modules.ffmpeg, reference, distorted, dir, start, signal)
  } finally {
    await cleanMeasurementDirectory(dir)
  }
}

/** Time from the existing sample check, not decoder throughput or target playback. */
export function summarizeSoftwareDecodeChecks(checks) {
  const passed = checks.filter(check => check.status === 'passed')
  const fresh = passed.filter(check => !check.reused), reused = passed.filter(check => check.reused)
  const successfulCheckWallMs = fresh.reduce((total, check) => total + check.wallMs, 0)
  const successfulPlannedSampleSeconds = fresh.reduce((total, check) => total + check.plannedSampleSeconds, 0)
  return {
    completed: checks.length, passed: passed.length, failed: checks.length - passed.length,
    ...(reused.length ? { reused:reused.length,historicalSuccessfulCheckWallMs:reused.reduce((total,check)=>total+check.wallMs,0) } : {}),
    successfulCheckWallMs, successfulPlannedSampleSeconds,
    ...(successfulPlannedSampleSeconds > 0 ? { wallMsPerPlannedSampleSecond: successfulCheckWallMs / successfulPlannedSampleSeconds } : {}),
  }
}

/** Minimum possible weighted rate from distinct durable physical slots. */
export function weightedPanelRateLowerBound(windows, slots, durations, probabilities) {
  if(!Array.isArray(slots)||!Array.isArray(durations)||!Array.isArray(probabilities)||
    !slots.length||slots.length!==durations.length||slots.length!==probabilities.length||
    new Set(slots).size!==slots.length)return undefined
  if(!durations.every(d=>Number.isFinite(d)&&d>0)||
    !probabilities.every(p=>Number.isFinite(p)&&p>0&&p<=1))return undefined
  const denominator=durations.reduce((sum,d,index)=>sum+d/probabilities[index],0)
  let bytes=0
  const seen=new Set()
  for(const [slot,row] of windows){
    const index=slots.indexOf(slot)
    if(index<0||seen.has(slot)||!Number.isSafeInteger(row.outputBytes)||row.outputBytes<0)return undefined
    seen.add(slot)
    bytes+=row.outputBytes/probabilities[index]
  }
  const rate=bytes/denominator
  return seen.size&&Number.isFinite(denominator)&&denominator>0&&Number.isFinite(rate)?rate:undefined
}

/** Project only source/command-validated, decoded complete physical slots. */
export function qualifiedSelectedPanelReceiptSample(receipt,slots){
  const sampleIndex=slots.indexOf(receipt.binding.slot)
  if(sampleIndex<0||receipt.sample.sampleIndex!==receipt.binding.slot||receipt.decodeStatus!=='passed'||receipt.sample.screeningOnly||
      receipt.sample.sampledDurationSeconds!==receipt.binding.sampledDurationSeconds||
      receipt.sample.vmafScores.length!==receipt.binding.referenceFrames)return undefined
  return {sampleIndex,sampledDurationSeconds:receipt.sample.sampledDurationSeconds,
    vmafScores:receipt.sample.vmafScores,screeningOnly:receipt.sample.screeningOnly}
}

/** One ordinary strict tuning receipt adapter. The store owns immutable raw
 * evidence; this run-local accounting keeps only timing/reuse flags, not a
 * second sample cache. Scope is the physical window, never its panel order. */
export function createTuningWindowReceiptAuthority({sourceKey,windows,slots,scopeForWindows,timingMode,observationStore,sourceUnchanged,newlyRecordedBindings=new Set(),screeningBound,panelSample,panelSupport}) {
  if(!Array.isArray(windows)||!windows.length||!Array.from(windows).every(w=>w&&Number.isFinite(w.startSeconds)&&w.startSeconds>=0&&Number.isFinite(w.durationSeconds)&&w.durationSeconds>0)||
    !Array.isArray(slots)||slots.length!==windows.length||new Set(slots).size!==slots.length||!Array.from(slots).every(slot=>Number.isSafeInteger(slot)&&slot>=0))
    throw new Error('Invalid strict tuning window slots')
  const bySlot=new Map(slots.map((slot,index)=>[slot,windows[index]])),observed=new Map()
  const scope=binding=>{
    const window=bySlot.get(binding?.slot)
    if(!window||binding.sourceKey!==sourceKey||binding.startSeconds!==window.startSeconds||binding.durationSeconds!==window.durationSeconds)
      throw new Error('Strict tuning window differs from its source-bound plan')
    return scopeForWindows([window],'tuning-window-v1')
  }
  const screening=receipt=>receipt.binding.slot===slots[0]?screeningBound?.(receipt):undefined
  const receiptKey=(identity,candidate,command)=>JSON.stringify([identity,candidateEncodingKey(candidate),optimStreamCommandFingerprint(command),timingMode])
  const remember=(receipt,reused,external)=>{
    const primaryPanelSample=panelSample?.(receipt)
    observed.set(receipt.binding.slot,{binding:receipt.binding,reused,external,elapsedMs:receipt.elapsedMs,
      outputBytes:receipt.sample.outputBytes,screening:screening(receipt),...(primaryPanelSample?{primaryPanelSample}:{})})
  }
  return {
    slots,
    async read(binding,candidate,metricBasis,command){
      const identity=scope(binding)
      const receipt=await observationStore.readTuningWindow(identity,binding,candidate,metricBasis,timingMode,command)
      if(receipt) remember(receipt,true,!newlyRecordedBindings.has(receiptKey(identity,candidate,command)))
      return receipt
    },
    async record(receipt,command){
      const identity=scope(receipt.binding)
      if(!await sourceUnchanged())throw new Error('Source changed before recording strict tuning window')
      const saved=await observationStore.recordTuningWindow(identity,receipt,timingMode,command)
      const key=receiptKey(identity,receipt.sample,command)
      if(saved.newlyRecorded)newlyRecordedBindings.add(key)
      remember(saved,!saved.newlyRecorded,!newlyRecordedBindings.has(key))
      return saved
    },
    async recordRightCensored(receipt){
      const identity=scope(receipt.binding)
      if(!await sourceUnchanged())throw new Error('Source changed before recording censored strict tuning window')
      return observationStore.recordTuningWindowRightCensored(identity,{sourceKey, candidateKey:candidateEncodingKey(receipt.candidate), commandFingerprint:optimStreamCommandFingerprint(receipt.command), timingMode, binding:receipt.binding, elapsedMs:receipt.elapsedMs, reason:receipt.reason})
    },
    wasReused(localIndex){return observed.get(slots[localIndex])?.reused===true},
    async hydrate(binding,metricBasis,commandFor){
      return observationStore.readTuningWindows(scope(binding),binding,metricBasis,timingMode,commandFor,screeningBound,panelSample)
    },
    async hydrateRightCensored(binding,resolve){
      return observationStore.readTuningWindowRightCensored(scope(binding),binding,timingMode,resolve)
    },
    summary(){
      const rows=[...observed.values()]
      return {plannedSlots:slots.length,recordedSlots:rows.length,reusedSlots:rows.filter(row=>row.reused).length,
        externallyReusedSlots:rows.filter(row=>row.external).length,
        recordedWindowElapsedMs:rows.reduce((sum,row)=>sum+row.elapsedMs,0),
        ...(panelSupport?{panelSupport:panelSupport(observed)}:{}),
        bindings:slots.flatMap(slot=>observed.has(slot)?[observed.get(slot).binding]:[]),
        timingRows:rows.map(row=>({slot:row.binding.slot,durationSeconds:row.binding.sampledDurationSeconds,elapsedMs:row.elapsedMs,outputBytes:row.outputBytes,reused:row.reused,...(row.screening?{screening:row.screening}:{})})),
        }
    }
  }
}

/** Price the full planned panel using the same observed/forecast per-media-second rate. */
export function scaleRemainingTuningCost(costMs, measuredSeconds, fullPanelSeconds){
  if(!Number.isFinite(costMs)||costMs<=0||!Number.isFinite(measuredSeconds)||measuredSeconds<=0||!Number.isFinite(fullPanelSeconds)||fullPanelSeconds<measuredSeconds)return undefined
  return costMs/measuredSeconds*fullPanelSeconds
}
/** Price untouched tuning panels once; observed candidates retain ordered slot accounting. */
export function createTuningWindowPricing(slots,durations){
  const untouchedPanelSeconds=durations?.reduce((sum,duration)=>sum+duration,0)
  const remainingSeconds=present=>{
    if(!present?.size||!durations)return untouchedPanelSeconds
    return durations.reduce((sum,duration,index)=>sum+(present.has(slots[index])?0:duration),0)
  }
  const nextWindowSeconds=present=>{
    if(!durations)return undefined
    if(!present?.size)return slots.length?durations[0]:undefined
    const index=slots.findIndex(slot=>!present.has(slot))
    return index<0?undefined:durations[index]
  }
  const price=present=>({remainingSeconds:remainingSeconds(present),nextWindowSeconds:nextWindowSeconds(present)})
  return {remainingSeconds,nextWindowSeconds,
    snapshot(states){
      // Use the exact same ordered physical-slot accounting, but only price
      // recorded coordinates once per awaited selector invocation.
      return {untouched:price(undefined),byKey:new Map(Array.from(states,([key,state])=>[key,price(state.windows)]))}
    }
  }
}
/** Capture only the physical slots this action intends to measure, before dispatch.
 * The rate is diagnostic, including outside-bracket extrapolation; no admission or rank changes. */
export function tuningTimingCompatibilityIdentity({scope,family,timingMode,durations,contentContract}){
  return optimStreamMeasurementKey(['tuning-timing-compatibility-v1',scope,family,timingMode,durations,contentContract])
}
export function causalTuningTimingQualification({point,decision,scope,family,timingMode,plannedSlots,durations,contentContract,present,pauseAfterFreshWindow}) {
  const timing=decision?.point && candidateEncodingKey(decision.point)===candidateEncodingKey(point) ? decision.timingTrace : undefined
  if(!timing||!['bracket-supported','extrapolation-shadow'].includes(timing.predictionClass)||
    !Number.isFinite(timing.cqBracketDistance)||timing.cqBracketDistance<0||!Number.isFinite(timing.expectedMsPerSourceSecond)||
    timing.expectedMsPerSourceSecond<=0||durations?.length!==plannedSlots.length||!durations.every(d=>Number.isFinite(d)&&d>0))return undefined
  const missing=plannedSlots.flatMap((slot,index)=>present?.has(slot.slot)?[]:[{...slot,expectedIncrementalMs:durations[index]*timing.expectedMsPerSourceSecond}])
  const pricedSlots=pauseAfterFreshWindow?missing.slice(0,1):missing
  if(!pricedSlots.length||!pricedSlots.every(slot=>Number.isFinite(slot.expectedIncrementalMs)&&slot.expectedIncrementalMs>0))return undefined
  const qualified=timing.qualifiedSupport
  const qualifiedClass=timing.predictionClass==='extrapolation-shadow'?'independently-qualified-extrapolation':'independently-qualified-bracket'
  return {version:1,availability:'available',origin:'pre-dispatch',
    ...(qualified?{qualification:qualifiedClass,predictionClass:qualifiedClass,upperMultiplier:qualified.upperMultiplier,
      verifiedIndependentTitleGroups:qualified.verifiedIndependentTitleGroups,supportEvidenceIdentity:qualified.supportEvidenceIdentity}:
      {qualification:'unqualified',predictionClass:timing.predictionClass}),
    cqBracketDistance:timing.cqBracketDistance,compatibilityIdentity:tuningTimingCompatibilityIdentity({scope,family,timingMode,durations,contentContract}),pricedSlots}
}
/** Index one immutable completedTimings() snapshot for repeated audit-action pricing. */
export function createAuditTimingPricingIndex(timings){
  if(!Array.isArray(timings))throw new Error('Audit timing pricing requires completed timings')
  const ratesByDevice=new Map(),compatibleByCandidate=new Map()
  for(const {candidate,elapsedMs} of timings){
    if(!Number.isFinite(elapsedMs)||elapsedMs<=0)continue
    const device=candidateDeviceKey(candidate),seconds=candidate.sampledDurationSeconds
    const rate=elapsedMs/1000/seconds
    if(Number.isFinite(rate)&&rate>0){
      const rates=ratesByDevice.get(device)??[]
      rates.push(rate);ratesByDevice.set(device,rates)
    }
    if(!Number.isNaN(Number(seconds))){
      // The canonical device key already includes the encoder and GPU.
      let byBitDepth=compatibleByCandidate.get(device)
      if(!byBitDepth){byBitDepth=new Map();compatibleByCandidate.set(device,byBitDepth)}
      const rows=byBitDepth.get(candidate.measuredBitDepth)??[]
      rows.push({seconds,elapsedMs});byBitDepth.set(candidate.measuredBitDepth,rows)
    }
  }
  for(const rates of ratesByDevice.values())rates.sort((a,b)=>a-b)
  for(const byBitDepth of compatibleByCandidate.values())for(const rows of byBitDepth.values()){
    rows.sort((a,b)=>b.seconds-a.seconds)
    let maximum=0
    for(const row of rows){
      maximum=Math.max(maximum,row.elapsedMs)
      row.maximum=maximum
    }
  }
  return Object.freeze({
    medianRate(candidate){
      const rates=ratesByDevice.get(candidateDeviceKey(candidate))
      return rates?.length?rates[Math.floor(rates.length/2)]:undefined
    },
    maximumCompatibleElapsedMs(candidate,durationSeconds){
      const rows=compatibleByCandidate.get(candidateDeviceKey(candidate))?.get(candidate.measuredBitDepth)
      if(!rows)return undefined
      let low=0,high=rows.length
      while(low<high){const middle=(low+high)>>>1;if(rows[middle].seconds>=durationSeconds)low=middle+1;else high=middle}
      return rows[low-1]?.maximum
    },
  })
}
/** Trace each export stage separately, without permitting publication after cancellation. */
/** Exercise the actual atomic no-overwrite delivery operation before an encode.
 * Do not substitute a copy that exposes an incompletely written destination. */
export async function preflightOptimStreamOutputDelivery(outputDirectory) {
  const scratch = await mkdtemp(path.join(outputDirectory, '.totality-delivery-'))
  const source = path.join(scratch, 'probe')
  const destination = scratch + '.link'
  let sourceCreated = false, linked = false
  try {
    const handle = await open(source, 'wx')
    sourceCreated = true
    try { await handle.writeFile('probe') } finally { await handle.close() }
    try {
      await link(source, destination)
      linked = true
    } catch (cause) {
      const code = cause?.code ?? 'unknown'
      throw Object.assign(new Error(`Output delivery preflight failed: atomic hardlink unavailable (${code}); no encode was started`, { cause }), { code })
    }
  } finally {
    try { if (linked) await unlink(destination) }
    finally {
      try { if (sourceCreated) await unlink(source) }
      finally { await rmdir(scratch) }
    }
  }
}

/** One aggregate allowance per export stage across all attempts. Without an
 * explicit total, the child operation retains its configured progress/stall
 * or opaque-process supervision, rather than acquiring a hidden job cap. */
export function createExportStageBudget({encodeTimeoutMs,verificationTimeoutMs,parentSignal,deadlineSignal,now=()=>performance.now()}){
  const remaining={encoding:encodeTimeoutMs,verification:verificationTimeoutMs}
  const cancellation=parentSignal??new AbortController().signal
  return async (kind,work,trace)=>{
    const allowance=remaining[kind]
    if(allowance!==null&&allowance<1)throw new DOMException(`OptimStream ${kind} budget exhausted`,'TimeoutError')
    const started=now()
    const timeoutMs=allowance===null?null:Math.floor(allowance)
    const signal=timeoutMs===null?cancellation:deadlineSignal(timeoutMs,parentSignal)
    trace?.('export-budget',{stage:kind,timeoutMs})
    try{signal.throwIfAborted();return await work(signal)}
    finally{if(allowance!==null)remaining[kind]-=now()-started}
  }
}
export async function runLocalExportStage(stage, signal, trace, work) {
  const startedAt = performance.now()
  trace?.('export-stage-start', { stage })
  try {
    signal.throwIfAborted()
    const result = await work()
    signal.throwIfAborted()
    trace?.('export-stage-end', { stage, status: 'completed', wallMs: Math.round(performance.now() - startedAt) })
    return result
  } catch (error) {
    trace?.('export-stage-end', { stage, status: error?.name === 'TimeoutError' ? 'timed-out' : 'failed',
      wallMs: Math.round(performance.now() - startedAt), reason: error?.message ?? String(error) })
    throw error
  }
}


/** FFV1 declares a default video range when input range is unknown. Preserve
 * the native metadata of those research windows with a rawvideo carrier. */
export function temporalCropCarrier(colorRange){
  return colorRange==='tv'||colorRange==='pc'?{codec:'ffv1',extension:'.mkv'}:{codec:'rawvideo',extension:'.mkv'}
}

/** One explicitly requested smoke trial, never a calibration or a selection. */
export async function captureLocalTemporalContext({trial,sourcePath,sourceBytes,workDirectory,signal,sourceUnchanged,contentSha256,sourceIdentityKind,
  measureRows,measureFrames,matchedFrames,cutCenter,scoreCenter,encodeFull,checkpoint,contract,sampleOnly=false,resumeContinuous=false}) {
  if(!trial)return {status:'unavailable',reason:'no-fresh-matched-context-extension',publicationQualified:false}
  const clock=performance.now(),scratch=await mkdtemp(path.join(workDirectory,'context-study-'))
  let terminationUnconfirmed=false,addedVerificationWallMs,incrementalProbeWallMs,actualEncodeWallMs,researchProbeWallMs
  const researchStatus=(status,extra={})=>({status,...extra,publicationQualified:false,
    addedVerificationWallMs,incrementalProbeWallMs,actualEncodeWallMs,researchProbeWallMs,totalWallMs:performance.now()-clock})
  const checkSource=async()=>{
    signal?.throwIfAborted()
    if(!await sourceUnchanged())throw new Error('Source changed during context study')
  }
  try{
    const canonicalContract={...contract,reservedAuditWindows:contract.reservedAuditWindows?.toSorted((a,b)=>
      a.startSeconds-b.startSeconds||a.durationSeconds-b.durationSeconds)}
    const key=optimStreamMeasurementKey([sourceIdentityKind==='filesystem-v1'?'context-study-filesystem-v2':'context-study-v1',contentSha256,canonicalContract,trial.parentScope,trial.childScope])
    const checkpointKey=sampleOnly?optimStreamMeasurementKey(['context-study-sample-pair-v1',key]):key
    const previous=await checkpoint.read(checkpointKey)
    await checkSource()
    if(previous?.evidenceKind==='matched-context-size-censor-v1'&&previous.contentSha256===contentSha256&&
      previous.trialRole==='research-smoke'&&previous.publicationQualified===false)
      return {status:'size-censored',reused:true,receipt:previous,publicationQualified:false}
    if(previous?.evidenceKind==='matched-context-transition-v1'&&previous.contentSha256===contentSha256&&
      previous.scoredPanelFingerprint&&previous.trialRole==='research-smoke'&&previous.publicationQualified===false)
      return {status:'observed',reused:true,receipt:previous,publicationQualified:false}
    if(sampleOnly&&previous?.evidenceKind==='matched-context-sample-pair-v1'&&
      previous.contentSha256===contentSha256&&previous.publicationQualified===false&&previous.fitEligible===false)
      return {status:'samples-observed',reused:true,receipt:previous,publicationQualified:false}
    if(resumeContinuous){
      const pairKey=optimStreamMeasurementKey(['context-study-sample-pair-v1',key])
      const pair=await checkpoint.read(pairKey)??await checkpoint.findExactSamplePair?.(contract.nominationFingerprint,contentSha256)
      const window=trial.parentWindows[0],saved=pair?.windows?.[0]
      if(pair?.evidenceKind!=='matched-context-sample-pair-v1'||pair.fitEligible!==false||
        pair.publicationQualified!==false||pair.contentSha256!==contentSha256||pair.sourceIdentityKind!==sourceIdentityKind||
        pair.candidateKey!==contract.candidateKey||pair.commandFingerprint!==contract.commandFingerprint||
        pair.nominationFingerprint!==contract.nominationFingerprint||pair.parentScope!==trial.parentScope||
        pair.childScope!==trial.childScope||pair.windows.length!==1||saved?.startSeconds!==window.startSeconds||
        saved?.durationSeconds!==window.durationSeconds||!Array.isArray(saved?.frames)||saved.frames.length<2||
        !Number.isFinite(pair.childCost?.wallMs)||pair.childCost.wallMs<=0||pair.timingMode!=='isolated'||
        pair.warmContextQualified!==false||pair.fullFileStatus!=='not-attempted')
        return researchStatus('unavailable',{reason:'missing-exact-sample-pair',pairDiagnostic:{present:!!pair,
          pairKey,candidateKey:contract.candidateKey,commandFingerprint:contract.commandFingerprint,
          parentScope:trial.parentScope,childScope:trial.childScope,window}})
      incrementalProbeWallMs=pair.childCost.wallMs
      const expected={timeBase:pair.timeBase,sequence:saved.frames},n=saved.frames.length
      const bindSource=async()=>sameTemporalContextFrames(expected,await measureFrames(sourcePath,window.startSeconds,0,n,true),true,true)
      if(!await bindSource())return researchStatus('unavailable',{reason:'persisted-sample-source-identity-mismatch'})
      const shared={contentSha256,candidateKey:contract.candidateKey,commandFingerprint:contract.commandFingerprint,
        metricFingerprint:pair.metricFingerprint,scorerContextFingerprint:pair.scorerContextFingerprint,
        timeBase:pair.timeBase,windows:pair.windows}
      const evidence=(truth)=>pairTemporalContextTrial({
        parent:{...shared,scope:trial.parentScope,denoised:pair.shortDenoised},
        child:{...shared,scope:trial.childScope,denoised:pair.refinedDenoised},
        full:{...shared,sourceBytes,...truth},kind:'context-extension',
        cost:{timingMode:'isolated',reused:false,incrementalProbeWallMs}
      },{trainingSources:[contentSha256],heldOutSources:[],reservedAuditWindows:contract.reservedAuditWindows})
      const save=async(row,status,extra={})=>{
        if(!row)return researchStatus('unavailable',{reason:'matched-context-contract-unavailable'})
        await checkSource()
        const receipt=await checkpoint.write(key,{...row,...extra,fitEligible:false,trialRole:'research-smoke',sourceIdentityKind,
          wholeFileQualityAccepted:false,publicationQualified:false,nominationFingerprint:contract.nominationFingerprint,
          scoringGeometry:pair.scoringGeometry,warmContextQualified:false,reusedExactSamplePair:true,
          parentCost:pair.parentCost,childCost:pair.childCost,actualEncodeWallMs,addedVerificationWallMs})
        return researchStatus(status,{receipt})
      }
      if(!evidence({byteStatus:'size-censored',outcome:'rejected',lowerBoundBytes:sourceBytes}))
        return researchStatus('unavailable',{reason:'matched-context-contract-unavailable'})
      const available=await statfs(scratch,{bigint:true})
      if(available.bavail*available.bsize<BigInt(sourceBytes))
        return researchStatus('unavailable',{reason:'insufficient-scratch-for-capped-continuous-encode'})
      const terminal=path.join(scratch,'continuous'+contract.outputExtension),started=performance.now()
      const encoded=await encodeFull(trial.anchor,terminal,sourceBytes,signal)
      actualEncodeWallMs=performance.now()-started
      if(!encoded.completed){
        return Number.isSafeInteger(encoded.lowerBoundBytes)&&encoded.lowerBoundBytes>=sourceBytes
          ? await save(evidence({byteStatus:'size-censored',outcome:'rejected',lowerBoundBytes:encoded.lowerBoundBytes}),'size-censored',
            {observedMeasure:'full-container-lower-bound'})
          :researchStatus('incomplete',{reason:'continuous-encoder-incomplete'})
      }
      const verifyStarted=performance.now(),actualOutputBytes=Number((await stat(terminal,{bigint:true})).size)
      const outputClock=await measureFrames(terminal,window.startSeconds,0,n,true)
      if(!sameTemporalContextFrames(expected,outputClock,false,true))
        return researchStatus('unavailable',{reason:'continuous-native-source-pts-mismatch'})
      const source=await cutCenter(sourcePath,window.startSeconds,0,n,path.join(scratch,'reference.mkv'),expected)
      const full=await cutCenter(terminal,window.startSeconds,0,n,path.join(scratch,'score-continuous.mkv'),outputClock)
      if(!sameTemporalContextFrames(expected,source.frames)||!sameTemporalContextFrames(source.frames,full.frames,false))
        return researchStatus('unavailable',{reason:'cropped-score-cadence-mismatch'})
      const s=await scoreCenter(source.file,full.file,window.durationSeconds*1000,n)
      if(s.pooledStructuralVmaf?.frames!==n||
        optimStreamMeasurementKey([s.measurementFingerprint,s.metricBasis])!==pair.metricFingerprint||
        optimStreamMeasurementKey(['center-reset-v1',s.measurementFingerprint])!==pair.scorerContextFingerprint)
        return researchStatus('unavailable',{reason:'persisted-sample-metric-contract-mismatch'})
      const denoised={mean:s.pooledStructuralVmaf.vmafMean,p5:s.pooledStructuralVmaf.vmafP5}
      const qualityRegressed=denoised.mean<pair.shortDenoised.mean||denoised.p5<pair.shortDenoised.p5
      addedVerificationWallMs=performance.now()-verifyStarted
      return await save(evidence({byteStatus:'complete',outcome:qualityRegressed||actualOutputBytes>=sourceBytes?'rejected':'verified',
        actualOutputBytes,denoised}),'observed',{centerOutcome:qualityRegressed?'center-quality-regression':'no-center-quality-regression',
        observedMeasure:'full-container-actual-bytes'})
    }
    const probesStarted=performance.now()
    const short=await measureRows(trial.anchor,trial.parentWindows,path.join(scratch,'short'))
    const childStarted=performance.now()
    const child=await measureRows(trial.anchor,trial.childWindows,path.join(scratch,'refined'))
    incrementalProbeWallMs=performance.now()-childStarted
    researchProbeWallMs=performance.now()-probesStarted
    let frameMatchDiagnostic
    const match=matchedFrames(short.frames,child.frames,value=>{frameMatchDiagnostic=value})
    // A research-only center-reset pair can use an intentional left extension
    // with the exact same right edge. This does not establish warm-context
    // parity, and never bypasses native source SHA and absolute PTS below.
    const sharedRightEdge=sampleOnly&&match?.matches?.length===trial.parentWindows.length&&
      trial.childWindows.length===trial.parentWindows.length&&
      match.matches.every((row,i)=>{
        const a=trial.parentWindows[i],b=trial.childWindows[i]
        return row.sampleIndex===i&&Number.isSafeInteger(row.frames)&&row.frames>0&&
          Number.isSafeInteger(row.leadingFrames)&&row.leadingFrames>0&&
          Number.isSafeInteger(row.trailingFrames)&&row.trailingFrames>=0&&
          b.startSeconds<a.startSeconds&&b.durationSeconds>a.durationSeconds&&
          b.startSeconds+b.durationSeconds===a.startSeconds+a.durationSeconds
      })&&match.matches.some(row=>row.trailingFrames===0)
    if(!match?.matchedInterior&&!sharedRightEdge)return researchStatus('unavailable',{reason:'center-frame-identity-ambiguous',
      frameMatchDiagnostic,parentWindows:trial.parentWindows,childWindows:trial.childWindows,
      ...(sampleOnly?{unpairedProbeTiming:{parent:{measuredMediaSeconds:short.measuredMediaSeconds,stages:short.stageTimings},
        child:{measuredMediaSeconds:child.measuredMediaSeconds,stages:child.stageTimings},fitEligible:false}}:{})})
    const first=match.matches[0],scoredWindow=trial.parentWindows[0],refinedWindow=trial.childWindows[0]
    const terminal=path.join(scratch,'continuous'+contract.outputExtension)
    let actualOutputBytes
    if(!sampleOnly){
      const available=await statfs(scratch,{bigint:true})
      if(available.bavail*available.bsize<BigInt(sourceBytes))
        return researchStatus('unavailable',{reason:'insufficient-scratch-for-capped-continuous-encode'})
      const encodeStarted=performance.now()
      const encoded=await encodeFull(trial.anchor,terminal,sourceBytes,signal)
      actualEncodeWallMs=performance.now()-encodeStarted
      if(!encoded.completed){
        if(Number.isSafeInteger(encoded.lowerBoundBytes)&&encoded.lowerBoundBytes>=sourceBytes){
          await checkSource()
          const receipt=await checkpoint.write(key,{evidenceKind:'matched-context-size-censor-v1',trialRole:'research-smoke',sourceIdentityKind,
            contentSha256,candidateKey:contract.candidateKey,commandFingerprint:contract.commandFingerprint,
            parentScope:trial.parentScope,childScope:trial.childScope,sourceBytes,lowerBoundBytes:encoded.lowerBoundBytes,
            incrementalProbeWallMs,actualEncodeWallMs,nominationFingerprint:contract.nominationFingerprint,byteStatus:'size-censored',outcome:'rejected',
            observedMeasure:'full-container-lower-bound',fitEligible:false,publicationQualified:false})
          return researchStatus('size-censored',{receipt})
        }
        return researchStatus('incomplete',{reason:'continuous-encoder-incomplete'})
      }
      actualOutputBytes=Number((await stat(terminal,{bigint:true})).size)
      if(!Number.isSafeInteger(actualOutputBytes)||actualOutputBytes<=0)return researchStatus('incomplete',{reason:'continuous-output-missing'})
    }
    const verificationStarted=performance.now()
    const sourceClock=await measureFrames(sourcePath,scoredWindow.startSeconds,0,first.frames,true)
    const sourceFromChild=await measureFrames(sourcePath,refinedWindow.startSeconds,first.leadingFrames,first.frames,true)
    if(sourceClock?.sequence?.length!==first.frames||!sameTemporalContextFrames(sourceClock,sourceFromChild,true,true))
      return researchStatus('unavailable',{reason:'native-source-frame-identity-mismatch'})
    if(!sampleOnly){
      const continuousClock=await measureFrames(terminal,scoredWindow.startSeconds,0,first.frames,true)
      if(!sameTemporalContextFrames(sourceClock,continuousClock,false,true))
        return researchStatus('unavailable',{reason:'continuous-native-source-pts-mismatch'})
    }
    const source=await cutCenter(sourcePath,scoredWindow.startSeconds,0,first.frames,path.join(scratch,'reference.mkv'),sourceClock)
    if(!sameTemporalContextFrames(sourceClock,source.frames))
      return researchStatus('unavailable',{reason:'source-crop-clock-or-frame-mismatch'})
    const baseline=await cutCenter(short.paths[0],0,0,first.frames,path.join(scratch,'score-short.mkv'))
    const refined=await cutCenter(child.paths[0],0,first.leadingFrames,first.frames,path.join(scratch,'score-child.mkv'))
    const outputs=[baseline,refined]
    if(!sampleOnly)outputs.push(await cutCenter(terminal,scoredWindow.startSeconds,0,first.frames,path.join(scratch,'score-continuous.mkv')))
    const durationMs=scoredWindow.durationSeconds*1000
    if(!outputs.every(result=>sameTemporalContextFrames(source.frames,result.frames,false)))
      return researchStatus('unavailable',{reason:'cropped-score-cadence-mismatch'})
    const scores=[]
    const scoringStarted=performance.now()
    for(const output of outputs) scores.push(await scoreCenter(source.file,output.file,durationMs,first.frames))
    const [a,b,f]=scores
    if(!scores.every(s=>s.measurementFingerprint===a.measurementFingerprint&&
      contract.sameMetric(a.metricBasis,s.metricBasis)&&s.pooledStructuralVmaf?.frames===first.frames))throw new Error('Context score contract differs')
    const shared={contentSha256,candidateKey:contract.candidateKey,commandFingerprint:contract.commandFingerprint,
      metricFingerprint:optimStreamMeasurementKey([a.measurementFingerprint,a.metricBasis]),
      scorerContextFingerprint:optimStreamMeasurementKey(['center-reset-v1',a.measurementFingerprint]),
      timeBase:sourceClock.timeBase,windows:[{...scoredWindow,frames:sourceClock.sequence}]}
    const score=s=>({mean:s.pooledStructuralVmaf.vmafMean,p5:s.pooledStructuralVmaf.vmafP5})
    const aScore=score(a),bScore=score(b)
    if(sampleOnly){
      const cost=(result,windows,wallMs)=>{
        if(!Number.isFinite(result.measuredMediaSeconds)||result.measuredMediaSeconds<=0)return undefined
        const stages=result.stageTimings?.filter(({status,stage,serviceMs})=>status==='completed'&&
          ['preparation','encode','decode','score'].includes(stage)&&Number.isFinite(serviceMs)&&serviceMs>=0)
        if(!['preparation','encode','score'].every(stage=>stages?.some(row=>row.stage===stage)))return undefined
        return {wallMs,plannedMediaSeconds:windows.reduce((sum,w)=>sum+w.durationSeconds,0),
          measuredMediaSeconds:result.measuredMediaSeconds,scoredCenterFrames:first.frames,stages}
      }
      const parentCost=cost(short,trial.parentWindows,researchProbeWallMs-incrementalProbeWallMs)
      const childCost=cost(child,trial.childWindows,incrementalProbeWallMs)
      if(!parentCost||!childCost)return researchStatus('unavailable',{reason:'isolated-sample-stage-timings-unavailable'})
      addedVerificationWallMs=performance.now()-verificationStarted
      await checkSource()
      const receipt=await checkpoint.write(checkpointKey,{...shared,evidenceKind:'matched-context-sample-pair-v1',
        trialRole:'research-smoke',sourceIdentityKind,parentScope:trial.parentScope,childScope:trial.childScope,
        shortDenoised:aScore,refinedDenoised:bScore,nominationFingerprint:contract.nominationFingerprint,
        timingMode:'isolated',parentCost,childCost,addedVerificationWallMs,centerScoringWallMs:performance.now()-scoringStarted,
        scoringGeometry:sharedRightEdge?'shared-right-edge-center-reset':'interior-center-reset',
        warmContextQualified:false,fullFileStatus:'not-attempted',fitEligible:false,publicationQualified:false})
      return researchStatus('samples-observed',{reused:false,receipt})
    }
    const fScore=score(f)
    const qualityRegressed=fScore.mean<aScore.mean||fScore.p5<aScore.p5
    const outcome=actualOutputBytes>=sourceBytes||qualityRegressed?'rejected':'verified'
    const receipt=pairTemporalContextTrial({
      parent:{...shared,scope:trial.parentScope,denoised:aScore},child:{...shared,scope:trial.childScope,denoised:bScore},
      full:{...shared,byteStatus:'complete',outcome,sourceBytes,actualOutputBytes,denoised:fScore},
      kind:'context-extension',cost:{timingMode:'isolated',reused:false,incrementalProbeWallMs},
    },{trainingSources:[contentSha256],heldOutSources:[],reservedAuditWindows:contract.reservedAuditWindows})
    addedVerificationWallMs=performance.now()-verificationStarted
    if(!receipt)return researchStatus('unavailable',{reason:'matched-context-contract-unavailable'})
    await checkSource()
    const recorded=await checkpoint.write(key,{...receipt,fitEligible:false,trialRole:'research-smoke',sourceIdentityKind,
      centerOutcome:qualityRegressed?'center-quality-regression':'no-center-quality-regression',
      wholeFileQualityAccepted:false,observedMeasure:'full-container-actual-bytes',nominationFingerprint:contract.nominationFingerprint,actualEncodeWallMs,addedVerificationWallMs})
    return researchStatus('observed',{reused:false,receipt:recorded})
  }catch(error){
    terminationUnconfirmed=contract.isTerminationError(error)
    if(terminationUnconfirmed)throw error
    if(signal?.aborted||error?.name==='TimeoutError')return researchStatus('incomplete',{reason:'context-study-budget-or-cancellation'})
    return researchStatus('incomplete',{reason:error.message})
  }finally{
    if(!terminationUnconfirmed) await cleanMeasurementDirectory(scratch)
  }
}

/** Explicit append-only evidence file. Never replace an earlier capture;
 * records are provisional until the final source identity is rechecked.
 * Sync each completed arm before starting the next one. */
export async function withComparisonCheckpoint(file, work, contract) {
  if (file === undefined) return work(async () => {})
  if (!path.isAbsolute(file) || /^[/\\]{2}/.test(file))
    throw new Error('Comparison checkpoint requires an absolute local file')
  let previous
  const handle = await open(file, 'wx').catch(async error => {
    if (!contract || error.code !== 'EEXIST') throw error
    previous = await lstat(file, { bigint: true })
    if (!previous.isFile() || previous.nlink !== 1n) throw new Error('Invalid comparison checkpoint file')
    return open(file, 'r+')
  })
  try {
    let records = []
    if (previous) {
      if (!sameOptimStreamSourceStat(previous, await handle.stat({ bigint: true }))) throw new Error('Checkpoint changed')
      const content = await handle.readFile('utf8')
      if (!content.endsWith('\n')) throw new Error('Incomplete comparison checkpoint record')
      const [start, ...rows] = content.slice(0, -1).split('\n').map(JSON.parse)
      if (start.event !== 'comparison-start' || start.sourceIdentity?.kind !== contract.sourceIdentity.kind ||
          optimStreamSourceKey(start.sourceIdentity) !== optimStreamSourceKey(contract.sourceIdentity) ||
          start.sourceIdentity?.bytes !== contract.sourceIdentity.bytes ||
          JSON.stringify(start.plannedArms) !== JSON.stringify(contract.plannedArms) ||
          start.fullSampleEvidence !== contract.fullSampleEvidence ||
          JSON.stringify(start.matchedMux) !== JSON.stringify(contract.matchedMux) ||
          (start.searchBudgetMs !== undefined && (start.searchBudgetMs !== contract.searchBudgetMs ||
            start.searchVersion !== contract.searchVersion || start.measurementVersion !== contract.measurementVersion)))
        throw new Error('Incompatible comparison checkpoint')
      const [firstCompleted] = rows.filter(row => row.event === 'comparison-arm-completed')
      records = rows.map(({ event, solverKind, sampling, report }, index) => {
        const arm = contract.plannedArms[index]
        if (event !== 'comparison-arm-completed' || !arm || solverKind !== arm.solverKind || sampling !== arm.sampling ||
            report?.solverKind !== solverKind || report.experiment?.sampling !== sampling ||
            report.searchBudgetMs !== contract.searchBudgetMs || report.searchVersion !== contract.searchVersion ||
            report.measurementVersion !== contract.measurementVersion ||
            optimStreamReportBinding(report, { ...contract, measurementScope: report.measurementScope }) !== 'exact' ||
            (start.searchBudgetMs !== undefined && (!report.comparisonCatalogueKey ||
              report.comparisonCatalogueKey !== firstCompleted?.report.comparisonCatalogueKey)) ||
            (!Array.isArray(report.comparisonCatalogue) && !report.comparisonCataloguePacked) ||
            (report.comparisonCataloguePacked && JSON.stringify(report.comparisonCataloguePacked) !== JSON.stringify(firstCompleted?.report.comparisonCataloguePacked)) ||
            (report.comparisonCatalogue && JSON.stringify(report.comparisonCatalogue) !== JSON.stringify(firstCompleted?.report.comparisonCatalogue)) ||
            !report.comparisonSeed ||
            JSON.stringify(report.comparisonSeed) !== JSON.stringify(firstCompleted?.report.comparisonSeed) ||
            (sampling === 'native' && report.measurementScope !== firstCompleted?.report.measurementScope) ||
            (contract.matchedMux && (!report.matchedMuxEvidence ||
              JSON.stringify(report.matchedMuxEvidence) !== JSON.stringify(firstCompleted?.report.matchedMuxEvidence))))
          throw new Error('Invalid or terminal comparison checkpoint receipt')
        const hydratedReport = report.comparisonCataloguePacked && !report.comparisonCatalogue
          ? { ...report, comparisonCatalogue: unpackReplayCatalogue(report.comparisonCataloguePacked) }
          : report
        return { solverKind, sampling, report: hydratedReport }
      })
    }
    let size = previous?.size ?? 0n
    const append = async record => {
      if ((await handle.stat({ bigint: true })).size !== size) throw new Error('Checkpoint changed during comparison')
      const line = JSON.stringify(record) + '\n'
      await handle.writeFile(line, 'utf8')
      await handle.sync()
      size += BigInt(Buffer.byteLength(line))
    }
    if (contract && !previous) await append({ event: 'comparison-start', ...contract, sourceVerification: 'provisional' })
    return await work(append, records)
  } finally {
    await handle.close()
  }
}

/** Persistence scope is determined by measurement provenance, not the scorer
 * implementation. The measurement fingerprint already identifies the scorer. */
export function usesMeasurementObservationScope(capture, experimentalMeasurement, nativeComparison) {
  return !capture && (!experimentalMeasurement || nativeComparison)
}

/** Ordinary economic history is scoped by measurement compatibility, not a
 * special grain-policy branch. Isolated comparisons never share trajectories. */
export function marginalUtilityHistoryScope({ warmSource, session, capture, reviewDirectory, isolatedJointEvidence,
  solverKind, sourceIdentity, sourceKey, searchVersion, timingMode, samplingPlanKey, sampling,
  samplePositions, sampleDurationSeconds, catalogueDigest, qualityProfile }) {
  if (!warmSource || session || capture || reviewDirectory || isolatedJointEvidence ||
      solverKind !== 'anchored-replacement-experimental') return undefined
  const identityContract = sourceIdentity.sha256 === sourceKey ? 'content-title' : 'local-filesystem-source'
  return optimStreamMeasurementKey(['marginal-utility-title-prefix-v10-measured-actions', identityContract, warmSource.compatibility,
    searchVersion, timingMode, qualityProfile, samplingPlanKey ? 'frozen-stratified-content-panel-v1' : sampling ?? 'native',
    samplePositions, sampleDurationSeconds, catalogueDigest])
}

/** A fixed, isolated grouped capture is measurement-only and binds its
 * actual scorer fingerprint before probing. Legacy capture, experiments and
 * publication retain their existing restrictions. */
export function assertLocalMeasurementMode({ experimentalMeasurement, configuredFrameMetricScorer, capture,
  output, anchoredSelection, qualification, calibrationPath }) {
  const pinnedGroupedCapture = capture?.groupedQualification === true && capture.metric === 'v1' &&
    capture.positions?.length === 1 && /^[a-f0-9]{64}$/.test(capture.expectedCapabilityFingerprint ?? '') &&
    /^[a-f0-9]{64}$/.test(capture.expectedMeasurementFingerprint ?? '') && !output
  if ((experimentalMeasurement && (capture || output || qualification || calibrationPath)) ||
      (configuredFrameMetricScorer && ((capture && !pinnedGroupedCapture) || (output && !anchoredSelection) || qualification || calibrationPath))) {
    throw new Error('Alternate frame scoring and experimental measurement components are restricted to measurement-only search')
  }
}

export function canPersistComparisonTuning(measurementKey, matchedMux) {
  return Boolean(measurementKey && !matchedMux)
}

export function matchedMuxArms(order) {
  if (order !== 'adaptive-first' && order !== 'anchored-first') throw new Error('Invalid matched mux comparison order')
  const kinds = ['current-adaptive', 'anchored-replacement-experimental']
  return (order === 'adaptive-first' ? kinds : kinds.reverse()).map(solverKind => ({ solverKind, sampling: 'native' }))
}

export function readFrozenComparisonEvidence(evidence, key) {
  if (!evidence) return undefined
  if (evidence.key !== key || evidence.digest !== optimStreamMeasurementKey([key, evidence.value]))
    throw new Error('Matched mux comparison evidence changed or is invalid')
  return structuredClone(evidence.value)
}

export function freezeComparisonEvidence(key, value) {
  return { key, digest: optimStreamMeasurementKey([key, value]), value: structuredClone(value) }
}

/** One comparison operation, not a persistent mutable-file digest cache.
 * Every arm has an independent search budget and isolated observations. */
export async function compareLocalSolvers(policy, measurement, modules, sourcePath) {
  const started = performance.now()
  if (!path.isAbsolute(sourcePath))
    throw new Error('Solver comparison requires an absolute local video path')
  const input = await lstat(sourcePath, { bigint: true })
  if (!input.isFile()) throw new Error('Solver comparison requires a regular source file')
  const identityStarted = performance.now()
  const identity = await resolveOptimStreamSourceIdentity(sourcePath, { expectedStat: input, expectedSourceKey: modules.options.expectedSourceKey })
  const initialIdentityWallMs = performance.now() - identityStarted
  const solverKinds = modules.options.comparisonSolverKinds ?? modules.solver.optimizationSolverKinds
  const matchedMux = modules.options.matchedMuxOrder ? { version: 1, order: modules.options.matchedMuxOrder,
    seedPolicy: modules.options.comparisonSeedPolicy } : undefined
  const session = { sourcePath, input, identity, matchedMux, requirePooledSeed: Boolean(matchedMux) || solverKinds.includes('anchored-replacement-experimental') }
  const researchAblation = modules.options.comparisonQualityNeighborhood === true
  if (researchAblation && !matchedMux) throw new Error('Quality-neighborhood ablation requires the matched native scope')
  const arms = researchAblation
    ? ['off', 'on'].map(qualityNeighborhood => ({ solverKind: 'anchored-replacement-experimental', sampling: 'native', qualityNeighborhood }))
    : matchedMux ? matchedMuxArms(matchedMux.order) : [...solverKinds.map(solverKind => ({ solverKind, sampling: 'native' })),
    ...(modules.options.comparisonIncludeEqualGap === false ? [] : [{ solverKind: 'current-adaptive', sampling: 'equal-gap' }]),
    ...(solverKinds.includes('anchored-replacement-experimental') ? [{solverKind:'anchored-replacement-experimental',sampling:'content-aware'}] : [])]
  const checkpointFile = modules.options.comparisonCheckpoint
  const contract = { sourceIdentity: identity, plannedArms: arms, searchBudgetMs: modules.options.timeoutSeconds * 1000,
    ...(session.requirePooledSeed ? { fullSampleEvidence: true } : {}), ...matchedMux && { matchedMux },
    searchVersion: policy.OPTIMIZATION_SEARCH_VERSION, measurementVersion: policy.MEASUREMENT_VERSION }
  return withComparisonCheckpoint(checkpointFile, async (checkpoint, results = []) => {
    const resumedArms = results.length
    session.nativeScope = results[0]?.report.measurementScope
    session.catalogueKey = results[0]?.report.comparisonCatalogueKey
    session.catalogue = results[0]?.report.comparisonCatalogue
    session.seed = results[0]?.report.comparisonSeed
    session.sourceContent = results[0]?.report.samplePlan?.sourceContent
    session.seedKey = results[0]?.report.measurementCache?.seedKey
    session.cold = results[0]?.report.measurementCache?.status === 'disabled'
    session.packet = results[0]?.report.matchedMuxEvidence?.packet ?? undefined
    session.mux = results[0]?.report.matchedMuxEvidence?.mux ?? undefined
    session.projectionKey = results[0]?.report.matchedMuxEvidence?.projectionKey
    let failure
    for (const arm of arms.slice(resumedArms)) {
      const trace = modules.options.trace && (event => modules.options.trace({ ...event, arm }))
      let report
      try {
        report = await measureLocalVideo(policy, measurement, {
          ...modules, comparisonSession: session,
          options: { ...modules.options, solverKind: arm.solverKind, experiment: arm, trace,
            ...(researchAblation && modules.options.comparisonOutcomeTopologyPolicy ?
              { outcomeTopologyPolicy: arm.qualityNeighborhood === 'on' ? modules.options.comparisonOutcomeTopologyPolicy : undefined } : {}) },
          measurementExperiment: arm.sampling === 'equal-gap' ? { tuningWindowPlanner: modules.equalGapPlanner } : {},
        }, sourcePath)
      } catch (error) {
        failure = { arm, name: error?.name, reason: error?.message ?? String(error),
          ...(error instanceof measurement.MediaProcessExitError ? { code: error.code, signal: error.signal } : {}) }
        await checkpoint({ event: 'comparison-arm-failed', ...failure, sourceVerification: 'provisional' })
        // Do not continue a failed comparison or convert a process failure
        // into candidate-local evidence. Unconfirmed termination and other
        // integrity failures still propagate to the caller.
        if (!(error instanceof measurement.MediaProcessExitError)) throw error
        break
      }
      if (report.decision === 'unsupported-scoring-domain') {
        failure = { arm, reason: report.decision, scoringEligibility: report.scoringEligibility }
        await checkpoint({ event: 'comparison-arm-failed', ...failure, sourceVerification: 'provisional' })
        break
      }
      const row = { ...arm, report: { ...compactComparisonReport(report), comparisonCatalogueKey: session.catalogueKey,
        comparisonCatalogue: session.catalogue, comparisonSeed: session.seed } }
      results.push(row)
      await checkpoint({ event: 'comparison-arm-completed', ...arm,
        report: compactComparisonCheckpointReport(matchedMux ? row.report : report, session.catalogue), sourceVerification: 'provisional' })
    }
    if (!sameOptimStreamSourceStat(input, await lstat(sourcePath, { bigint: true })))
      throw new Error('Source metadata changed during solver comparison; discard all arm results')
    // The immutable catalogue and seed are comparison-level evidence. Keep one
    // copy in the durable result instead of repeating them in every arm.
    const resultRows = results.map(({ report, ...arm }) => {
      const { comparisonCatalogue: _comparisonCatalogue, comparisonSeed: _comparisonSeed, ...compactReport } = report
      return { ...arm, report: compactReport }
    })
    const result = { evidenceKind: 'live-solver-comparison', sourceIdentity: identity, sourceHashReads: 0,
      initialIdentityWallMs, resumedArms, totalWallMs: performance.now() - started,
      executionMode: 'serial-independent-searches', catalogueKey: session.catalogueKey, partial: Boolean(failure) || results.some(row => row.report.partial),
      ...(session.catalogue ? { comparisonCatalogue: session.catalogue } : {}),
      ...(session.seed ? { comparisonSeed: session.seed } : {}),
      ...(failure ? { failure } : {}), results: resultRows }
    await checkpoint({ event: 'comparison-end', sourceIdentity: identity, sourceVerification: 'verified-by-stat',
      completedArms: results.length, plannedArms: arms.length, partial: result.partial })
    return result
  }, contract)
}

/** Preserve exact per-family report evidence, using one grouping pass
 * and one coordinate scan instead of rescanning every observation per family. */
export function summarizeSolverDomains(policy, encoders, families, measured, rejections, unsupportedKeys) {
  const group = rows => {
    const result = new Map()
    for (const row of rows) {
      const key = policy.candidateFamilyKey(row)
      const qualities = result.get(key) ?? new Set()
      qualities.add(row.quality)
      result.set(key, qualities)
    }
    return result
  }
  const observed = group(measured), oversized = group(rejections)
  const hasUnsupported = unsupportedKeys.size > 0
  return [...families].map(([family, rows]) => {
    const { encoder, gpuId, preset, measuredRateControlMode, measuredTargetRateKbps, measuredBitDepth, measuredEncoderControl } = rows[0]
    const tested = observed.get(family) ?? new Set(), provenOversized = oversized.get(family) ?? new Set()
    const unsupportedQualityCoordinates = [], unmeasuredQualityCoordinates = []
    for (const point of rows) {
      if (hasUnsupported && unsupportedKeys.has(policy.candidateEncodingKey(point))) unsupportedQualityCoordinates.push(point.quality)
      else if (!tested.has(point.quality) && !provenOversized.has(point.quality)) unmeasuredQualityCoordinates.push(point.quality)
    }
    return {
      targetCodec: encoders[encoder].codec, encoder, gpuId, preset, measuredRateControlMode, ...(measuredTargetRateKbps === undefined ? {} : { measuredTargetRateKbps }), measuredBitDepth, measuredEncoderControl,
      measuredQualities: [...tested],
      ...(provenOversized.size ? { sampledSavingsRejectedQualities: [...provenOversized] } : {}),
      unsupportedQualityCoordinates, unmeasuredQualityCoordinates,
      stop: unmeasuredQualityCoordinates.length ? 'unscored-coordinates' : 'configured-family-exhausted',
    }
  })
}

/** All coordinates of a family share its encoder (and therefore codec).
 * Reuse the already frozen family grouping; preserve first-occurrence order. */
export function summarizeCatalogueFamilies(families, catalogueSize, codecOf) {
  const codecs = new Set()
  for (const points of families.values()) codecs.add(codecOf(points[0]))
  return { codecs, explorationInterval: Math.max(1, Math.ceil(catalogueSize / Math.max(1, families.size))) }
}

/** Reuse the pure catalogue expansion within a batch for the same eligible domain.
 * The array is copied only when a caller changes order; candidate coordinates are read-only. */
export function buildLocalSearchCatalogue(policy, modules, { targetCodecs, snapshot, fingerprint,
    encoderPolicy, selectedGpuId, nativeBitDepth, metricDomain, grainPolicy, legacyCapture, capturePoints }) {
  const cache = capturePoints === undefined ? modules.searchCatalogues : undefined
  const key = JSON.stringify([fingerprint, policy.OPTIMIZATION_SEARCH_VERSION, targetCodecs, encoderPolicy,
    encoderPolicy === 'hardware' ? selectedGpuId : null, nativeBitDepth, metricDomain, grainPolicy, Boolean(legacyCapture)])
  const previous = cache?.get(key)
  if (previous) return previous
  let catalogue = targetCodecs.flatMap(codec => {
    const devices = modules.eligibility.verifiedOptimizationDevices(codec, snapshot)
      .filter(device => modules.grain.supportsGrainPolicyEncoder(device.encoder, grainPolicy))
      .filter(device => encoderPolicy === 'automatic' || (encoderPolicy === 'software'
        ? device.gpuId === undefined : device.gpuId !== undefined && device.gpuId === selectedGpuId))
    const eligible = policy.buildJointComparisonLadder(codec, devices, true)
    return policy.buildMeasuredSearchCatalogue(eligible.map(point => ({ ...point, measuredBitDepth: nativeBitDepth })))
  })
  if (!catalogue.length) {
    const diagnostics=modules.capabilityDiagnostics?.map(row=>row.message).filter(Boolean)??[]
    throw new Error(['No verified encoder supports a legal target codec for this source',...diagnostics].join(': '))
  }
  if (!legacyCapture && capturePoints) {
    const native = new Set(catalogue.map(policy.candidateEncodingKey))
    for (const point of capturePoints.filter(p => p.measuredRateControlMode === 'libaom-constrained-quality')) {
      const base = { ...point, measuredBitDepth: nativeBitDepth, measuredRateControlMode: undefined, measuredTargetRateKbps: undefined }
      if (point.measuredBitDepth !== undefined && point.measuredBitDepth !== nativeBitDepth ||
          !validMeasuredRateControl(point) || !native.has(policy.candidateEncodingKey(base)))
        throw new Error('Constrained capture coordinate is outside the verified native encoder catalogue')
      catalogue.push({ ...point, measuredBitDepth: nativeBitDepth })
    }
  }
  if (!legacyCapture) catalogue = policy.buildOptimStreamControlCatalogue(catalogue, nativeBitDepth, metricDomain === 'sdr', grainPolicy,
    capturePoints?.map(point => ({ measuredBitDepth: nativeBitDepth, ...point })))
  cache?.set(key, catalogue)
  return catalogue
}

/** A censored sample rate is a bound on that panel, not on whole-file
 * savings. Anchored discovery needs complete scored evidence even above
 * the sampled cap. Matched comparisons use the same admission policy. */
export function sampleProjectionCutoff(maximumRate, { solverKind, sharedAnchoredComparison } = {}) {
  return solverKind === 'anchored-replacement-experimental' || sharedAnchoredComparison ? undefined : maximumRate
}

// A cold run has no extent until comparable measured efforts differ.
// The engine and both measured projections must see the same live value.
export function createRunRecommendationProjection({sourceBytes,retainedBytesPerSecond},durationMs) {
  let effortReference
  const observe=projection=>{
    if(effortReference===undefined&&projection?.axes?.includes('encode-effort')&&
      Number.isFinite(projection.effortReference)&&projection.effortReference>0)
      effortReference=projection.effortReference
  }
  return {
    observe,
    source:{sourceBytes,sourceRate:sourceBytes*1000/durationMs,retainedRate:retainedBytesPerSecond,
      get effortReference(){return effortReference}},
    select(points,options){
      const set=selectRecommendationPointSet(points,{...options,effortReference})
      observe(set)
      return set
    }
  }
}

/** The cold selector distinguishes unmeasured cost from malformed evidence. */
export function recommendationProbe(decision, gainPerSecond) {
  if (!decision?.point) return undefined
  const predicted = decision.prediction?.probeWallMs
  const costMs = predicted === undefined ? decision.expectedProbeMs : predicted
  if (costMs !== undefined && !Number.isFinite(costMs)) throw new Error('Invalid predicted probe cost')
  return { kind: 'probe', costSeconds: costMs === undefined ? undefined : costMs / 1000, gainPerSecond }
}

/** Ask the canonical selector whether this exact engine nomination may use its
 * bounded unresolved-timing allowance. The engine remains the authority for
 * protected-candidate existence, the deadline and the local censor. */
export function selectBoundedUnknownTimingAction({decision,probeNomination,refinements=[],qualification=[],
  modelRefinement=[],cold=[],remainingSeconds,candidateKey}) {
  const timing=decision?.boundedUnknownTiming
  const nominated=decision?.point
  const keyOf=typeof candidateKey==='function'?candidateKey:undefined
  const protectedProbe=timing?.protectedAction
  const hasPositiveValue=Number.isFinite(protectedProbe?.gainPerSecond)&&protectedProbe.gainPerSecond>0||
    decision?.recommendationPhase?.phase==='quality-discovery'&&
      compareQualityAnchorValues(protectedProbe?.qualityGainPerSecond,[0,0,0])>0
  if(!timing||!nominated||!keyOf||protectedProbe?.kind!=='probe'||
     !Array.isArray(probeNomination?.points)||probeNomination.points.length!==1||
     keyOf(probeNomination.points[0])!==keyOf(nominated)||
     typeof protectedProbe.candidateKey!=='string'||protectedProbe.candidateKey===keyOf(nominated)||
     !Number.isFinite(protectedProbe.costSeconds)||protectedProbe.costSeconds<=0||
     !Number.isFinite(protectedProbe.dispatchReservationSeconds)||protectedProbe.dispatchReservationSeconds<protectedProbe.costSeconds||
     !hasPositiveValue||!Number.isFinite(remainingSeconds))return undefined
  const selectionProbe=protectedProbe
  const actions=[...refinements,...qualification,...modelRefinement]
  const allowUnpricedObservation=Number.isFinite(decision.unresolvedObservationAllowanceMs)&&
    decision.unresolvedObservationAllowanceMs>0&&remainingSeconds>protectedProbe.dispatchReservationSeconds
  const choice=selectRecommendationAction({probe:selectionProbe,refinements,qualification,modelRefinement,cold,
    unresolvedTiming:{kind:'unresolved-timing',candidateKey:keyOf(nominated)},allowUnpricedObservation,remainingSeconds,
    ...(decision.recommendationPhase?.phase==='quality-discovery'?{phase:'quality-discovery'}:{})})
  if(choice===selectionProbe)return 'reselect-probe'
  if(choice?.kind!=='unresolved-timing'||choice.candidateKey!==keyOf(nominated))return choice
  if(choice.protectedAction===selectionProbe)return choice
  return actions.includes(choice.protectedAction)?choice.protectedAction:undefined
}

export function comparableQualityDiscoveryProbe(decision, points, qualityBasis) {
  const receipt = decision?.prediction?.qualityDiscoveryAcquisition
  if (decision?.recommendationPhase?.phase !== 'quality-discovery' || decision.reason !== 'objective-improvement' ||
      !decision.point || !receipt || receipt.qualityBasis !== qualityBasis ||
      !Number.isFinite(receipt.costSeconds) || receipt.costSeconds <= 0 || !points) return undefined
  const frontierKey=JSON.stringify(prepareJointQualityDiscovery(points).frontier)
  if(receipt.qualityGainPerSecond!==undefined){
    if(!(compareQualityAnchorValues(receipt.qualityGainPerSecond,[0,0,0])>0)||
       compareQualityAnchorValues(receipt.baselineQualityAnchor,qualityAnchorValue(points))!==0)return undefined
    return {kind:'probe',costSeconds:receipt.costSeconds,qualityGainPerSecond:receipt.qualityGainPerSecond,
      baselineQualityAnchor:receipt.baselineQualityAnchor,qualityProjection:{frontierKey,baselineQualityAnchor:receipt.baselineQualityAnchor}}
  }
  if(!Number.isFinite(receipt.gainPerSecond)||receipt.gainPerSecond<0||frontierKey!==receipt.frontierKey)return undefined
  return {kind:'probe',costSeconds:receipt.costSeconds,gainPerSecond:receipt.gainPerSecond,qualityProjection:{frontierKey}}
}

// Only the actual frozen size-feasible quality frontier prices a tuning
// continuation. Admission to a final recommendation is a different gate.
export function matchedQualityFidelityContext(decision, qualityRows, options) {
  if (options.outcomeResolution) return undefined // meaningful-payoff evidence is a different projection
  const points = measuredRecommendationPoints(qualityRows, options)
  const probe = points && comparableQualityDiscoveryProbe(decision, points, options.qualityBasis)
  if (!probe) return undefined
  return { probe, modelRows: qualityRows, valuation: { qualityDiscoveryProjection: probe.qualityProjection } }
}

export function controlContrastAuditProgress(decision, projectionMatches, probe, qualityProjectionMatches = false) {
  const phase = decision?.recommendationPhase?.phase
  const recommendationPhase = ['quality-discovery', 'recommendation-search', 'estimated-economic-stop', 'fallback'].includes(phase)
    ? phase : null
  const blockers = [
    decision?.acquisitionScope?.stage !== 'control-contrast' && 'not-control-contrast',
    !decision?.point && 'missing-probe',
    phase !== 'recommendation-search' && phase !== 'estimated-economic-stop' &&
      !(phase === 'quality-discovery' && qualityProjectionMatches) && 'incomparable-recommendation-phase',
    !(projectionMatches || qualityProjectionMatches) && 'projection-not-matched',
    !(Number.isFinite(probe?.costSeconds) && probe.costSeconds > 0) && 'missing-positive-probe-cost',
    !(Number.isFinite(probe?.gainPerSecond) && probe.gainPerSecond >= 0 ||
      compareQualityAnchorValues(probe?.qualityGainPerSecond,[0,0,0])>0) && 'missing-nonnegative-probe-value',
  ].filter(Boolean)
  return { recommendationPhase, blockers }
}

// The coordinate key represents encoder settings, not the source, its path,
// the candidate's evidence, or the FFmpeg command and its local arguments.
export function acquisitionCoordinateToken(coordinateKey) {
  return optimStreamMeasurementKey(['acquisition-coordinate-v1', coordinateKey]).slice(0, 12)
}

/** Completed selector disposition also governs dispatch and compact progress.
 * A declined nomination must not be dispatched. Only an actual pending or
 * sealed finalist authorizes a handoff; otherwise the search is incomplete. */
export function recommendationDispatchDisposition(choice, probe, completed, finalistAvailable) {
  if(completed===false&&choice&&choice.kind!=='probe'||!choice&&probe)
    return finalistAvailable?'defer-to-finalists':'unresolved-action-selection'
  return choice?.kind ?? 'none'
}

export function auditAcquisitionProgress({ qualificationDomain, eligible, unpricedReasons = {}, opportunityRate, probe, qualification = [], choice, finalistAvailable, economicStop = false }) {
  const value = action => ({
    costSeconds: Number.isFinite(action?.costSeconds) ? action.costSeconds : null,
    gainPerSecond: Number.isFinite(action?.gainPerSecond) ? action.gainPerSecond : null,
  })
  const bestPricedAudit=qualification.reduce((best,action)=>Number.isFinite(action.gainPerSecond)&&
    (!best||action.gainPerSecond>best.gainPerSecond)?action:best,undefined)
  return {
    auditEligible: eligible,
    auditPending: qualificationDomain.pending,
    auditPriced: qualificationDomain.priced,
    auditUnpriced: qualificationDomain.pending - qualificationDomain.priced,
    unpricedEligibleAuditsByReason: unpricedReasons,
    opportunityRate: Number.isFinite(opportunityRate) ? opportunityRate : null,
    probe: value(probe),
    bestPricedAudit: value(bestPricedAudit),
    selected: {
      kind: economicStop ? 'economic-stop' : recommendationDispatchDisposition(choice, probe, undefined, finalistAvailable),
      ...(choice?.actionKind ? { actionKind: choice.actionKind } : {}),
      ...value(choice),
    },
  }
}

const finiteProgressValue = value => Number.isFinite(value) ? value : null

export function searchDecisionProgress(decision, { catalogue, attempted, measured }) {
  const phase = decision?.recommendationPhase
  const scope = decision?.acquisitionScope
  const timing = decision?.selectionTiming
  return { reason: decision?.reason ?? null, recommendationPhase: phase?.phase ?? null, coverage: phase?.coverage ?? null,
    catalogue, attempted, measured, unresolvedAttempted: decision?.resolution?.unresolvedAttempted.length ?? null,
    acquisitionScope: scope?.stage ?? null, eligibleCoordinates: scope?.eligible ?? null, pendingCoordinates: scope?.pending ?? null,
    ...(decision?.terminalAcquisitionBound?{terminalAcquisitionBound:decision.terminalAcquisitionBound}:{}),
    ...(scope?.observationalCoverage ? {observationalCoverage:scope.observationalCoverage} : {}),
    ...(phase?.boundaryCoverage?{boundaryCoverage:phase.boundaryCoverage}:{}),
    ...(phase?.firstAdmissibleDiscovery?{firstAdmissibleDiscovery:{...phase.firstAdmissibleDiscovery,
      gainPerSecond:finiteProgressValue(decision?.prediction?.qualityDiscoveryAcquisition?.gainPerSecond),
      qualityGainPerSecond:Array.isArray(decision?.prediction?.qualityDiscoveryAcquisition?.qualityGainPerSecond)
        ? decision.prediction.qualityDiscoveryAcquisition.qualityGainPerSecond.map(finiteProgressValue) : undefined,
      feasibleProbability:finiteProgressValue(decision?.prediction?.qualityDiscoveryAcquisition?.jointPayoffShadow?.feasibleProbability)}}:{}),
    proposalCostSeconds: finiteProgressValue((decision?.prediction?.probeWallMs ?? decision?.expectedProbeMs) / 1000),
    preparationMs: finiteProgressValue(timing?.preparationMs), objectiveMs: finiteProgressValue(timing?.objectiveMs),
    selectorMs: finiteProgressValue(decision?.optimizerWallMs ?? timing?.totalMs),
    ...(phase?.objectiveTiming ? { objectiveTiming: Object.fromEntries(
      Object.entries(phase.objectiveTiming).map(([key,value])=>[key,finiteProgressValue(value)])) } : {}) }
}

export function summarizeConvergenceDiagnostics({ recommendationSet, decision, measuredCount, attemptedCount,
  unsupportedCount = 0, unresolvedCount = null, qualityBasis, previousConvergence }) {
  const bound = recommendationSet?.bounds?.at(-1)
  const finite = value => Number.isFinite(value) ? value : null
  const axes = recommendationSet?.axes
  const effortReference = recommendationSet?.effortReference
  const validAxes = axes?.join(',') === 'mean,p5,savings'
    ? effortReference === undefined
    : axes?.join(',') === 'mean,p5,savings,encode-effort' && Number.isFinite(effortReference) && effortReference > 0
  const anchoredHypervolumeProjection = validAxes && ['primary-reference','symmetric-filtered'].includes(qualityBasis)
    ? { axes: [...axes], effortReference: effortReference ?? null, qualityBasis,
      units: 'normalized-anchored-recommendation-hypervolume',
      basis: Number.isFinite(recommendationSet.meaningfulAnchoredHypervolume) ? 'meaningful-neighborhood' : 'raw' }
    : null
  const sameProjection = anchoredHypervolumeProjection !== null &&
    JSON.stringify(anchoredHypervolumeProjection) === JSON.stringify(previousConvergence?.projection)
  const predictedGainPerSecond = finite(decision?.priority)
  const predictedProbeCostSeconds = finite(decision?.expectedProbeMs === undefined ? undefined : decision.expectedProbeMs / 1000)
  return {
    anchoredHypervolume: finite(bound?.lower),
    anchoredHypervolumeProjection,
    anchoredHypervolumeGain: sameProjection && Number.isFinite(bound?.lower) && Number.isFinite(previousConvergence?.value)
      ? bound.lower - previousConvergence.value : null,
    rawAnchoredHypervolume: finite(recommendationSet?.rawAnchoredHypervolume ?? bound?.lower),
    meaningfulAnchoredHypervolume: finite(recommendationSet?.meaningfulAnchoredHypervolume),
    anchoredHypervolumeUpper: finite(bound?.upper),
    anchoredHypervolumeGap: finite(bound?.gap),
    predictedGainPerSecond,
    predictedProbeCostSeconds,
    predictedGain: predictedGainPerSecond !== null && predictedProbeCostSeconds !== null
      ? predictedGainPerSecond * predictedProbeCostSeconds : null,
    // A product of separately forecast gain and materiality is not an
    // expectation of meaningful payoff under a joint outcome distribution.
    meaningfulPredictedGainFraction: null,
    materialGainBasis: decision?.prediction?.materialGainBasis??'unresolved-joint-outcome',
    heuristicMaterialPredictedPositiveFraction: null,
    largestPlausibleRemainingGain: finite(decision?.economicAssessment?.optimisticAdditionalBytes),
    measuredCount: Number.isSafeInteger(measuredCount) ? measuredCount : null,
    attemptedCount: Number.isSafeInteger(attemptedCount) ? attemptedCount : null,
    unsupportedCount: Number.isSafeInteger(unsupportedCount) ? unsupportedCount : null,
    unresolvedCount: Number.isSafeInteger(unresolvedCount) ? unresolvedCount : null,
    neighborhoodRepresentativeCount: Number.isSafeInteger(recommendationSet?.neighborhoodRepresentativeCount)
      ? recommendationSet.neighborhoodRepresentativeCount : null,
  }
}

/** Record only the audit facts available at this decision. A geometric
 * sampling plan and the prior reserve estimate do not attest the current
 * nominated panel's independent receipts or complete priced funding. */
export function acquisitionDecisionProgress({ acquisitionScope, continuation, auditAcquisition,
  auditPlan, plannedBlocksPerCandidate, reservePlan, retainedReserveMs, remainingMs }) {
  return { acquisitionScope, continuation, auditAcquisition, shadowAuditState: {
    planIndependent: auditPlan?.independent === true,
    plannedBlocksPerCandidate: finiteProgressValue(plannedBlocksPerCandidate),
    priorReserveStatus: reservePlan?.status ?? null,
    priorReservePendingBlocks: finiteProgressValue(reservePlan?.blocks),
    priorEstimatedReserveMs: finiteProgressValue(reservePlan?.reserveMs),
    retainedReserveMs: finiteProgressValue(retainedReserveMs),
    remainingMs: finiteProgressValue(remainingMs),
    unavailableReason: auditPlan?.independent === true ? 'decision-time-panel-binding-unavailable' : 'no-decision-time-independent-audit-plan',
  } }
}

export function continuationEconomicsProgress({ economics, domains, controlContrast, qualityDiscovery, projectionMatches,
  axes, effortReference, remainingUtility, opportunityRate, valuation, convergence }) {
  const knownUnpricedReasons = new Set(['failed-refinement', 'missing-compatible-refinement-price',
    'reserved-for-independent-validation', 'incomplete-audit-receipt', 'missing-compatible-audit-price',
    'missing-compatible-frozen-slot-value-and-cost','incompatible-frozen-slot-prefix','unverified-frozen-slot-prefix','unpriced-frozen-slot-value','frozen-slot-pair-unaffordable','failed-frozen-slot-receipt'])
  const domain = (name, i) => {
    const state = domains[i]
    const pending = finiteProgressValue(state?.pending), priced = finiteProgressValue(state?.priced)
    const unpricedReasons = {}
    for (const item of Array.isArray(state?.unresolved) ? state.unresolved : []) {
      const reason = knownUnpricedReasons.has(item?.reason) ? item.reason : 'other'
      unpricedReasons[reason] = (unpricedReasons[reason] ?? 0) + 1
    }
    return { kind: name, complete: state?.complete === true, pending, priced,
      unpriced: pending !== null && priced !== null ? pending - priced : null,
      minimumCostSeconds: finiteProgressValue(state?.minimumCostSeconds),
      ...(state?.pairedFrozenSlots?.length?{nextFrozenSlotPair:state.pairedFrozenSlots[0]}:{}),
      ...(Object.keys(unpricedReasons).length ? { unpricedReasons } : {}) }
  }
  const coverage = ['probe', 'fidelity', 'qualification', 'concurrent', 'model-refinement'].map(domain)
  return {
    stoppingBlockers: [
      controlContrast && 'restricted-control-contrast',
      qualityDiscovery && 'quality-discovery',
      !projectionMatches && 'projection-not-matched',
      !(Number.isFinite(remainingUtility)&&remainingUtility>=0&&remainingUtility<=1) && 'unknown-remaining-utility',
      !(Number.isFinite(opportunityRate)&&opportunityRate>0) &&
        economics?.reason!=='declared-action-domain-exhausted' && 'unknown-opportunity-rate',
      ...coverage.filter(row=>!row.complete||row.pending===null||row.pending<0||row.priced!==row.pending||
        row.pending>0&&!(row.minimumCostSeconds>0)).map(row=>'incomplete-'+row.kind+'-coverage'),
      economics?.reason==='additional-utility-not-excluded' && economics.reason,
    ].filter(Boolean),
    reason: controlContrast ? 'restricted-control-contrast' : qualityDiscovery ? 'quality-discovery' : economics?.reason ?? 'not-evaluated',
    comparisonComplete: economics?.complete === true,
    estimatedStopSupported: economics?.reason === 'estimated-global-economic-bound' && economics?.adequate === true,
    utilityBasis: economics?.utilityBasis ?? null,
    costUnits: 'incremental-search-seconds',
    utilityUnits: qualityDiscovery ? 'feasible-joint-quality-frontier-area' : 'normalized-recommendation-set-utility',
    frozenAxes: (axes ?? []).filter(axis => ['mean', 'p5', 'savings', 'encode-effort'].includes(axis)),
    projectionMatches: Boolean(projectionMatches),
    effortReference: finiteProgressValue(effortReference),
    optimisticRemainingUtility: finiteProgressValue(remainingUtility),
    minimumContinuationCostUtility: finiteProgressValue(economics?.minimumCost),
    opportunity: {
      ratePerSecond: finiteProgressValue(opportunityRate),
      historyEvidence: valuation?.evidence === 'observed-title-prefixes' ? valuation.evidence : null,
      historicalTitles: finiteProgressValue(valuation?.historicalTitles),
      incompleteTitles: finiteProgressValue(valuation?.incompleteTitles),
      currentTitleIncluded: valuation?.currentTitle ?? false,
      samples: finiteProgressValue(valuation?.samples),
    },
    domains: coverage,
    ...(convergence ? { convergence } : {}),
  }
}

export function usesOrdinaryPacketAccounting({sourceIdentity,capture,session,reviewDirectory,
  experimentalMeasurement,qualification,calibrationPath,anchoredSelection,knownRetainedRates,options}) {
  return sourceIdentity.kind==='filesystem-v1'&&!capture&&!session&&
    !experimentalMeasurement&&!qualification&&!calibrationPath&&
    (anchoredSelection||options.solverKind==='anchored-replacement-experimental'||
      (!knownRetainedRates&&!options.experiment&&!options.qsvDiagnostic))
}

export function admitOrdinaryOutputFeedback({outputFeedbackScope,referenceRun,session,isolatedJointEvidence,
  configuredFullFileCalibration,experimentalMeasurement,configuredFrameMetricScorer,reviewDirectory,capture,
  isBuiltinVmafxFrameMetricScorer}) {
  return outputFeedbackScope&&!referenceRun&&!session&&!isolatedJointEvidence&&
    !configuredFullFileCalibration&&!experimentalMeasurement&&!reviewDirectory&&!capture&&
    (!configuredFrameMetricScorer||isBuiltinVmafxFrameMetricScorer(configuredFrameMetricScorer))
}

/** Apply the existing measured-candidate admission authority to independent
 * output quality. Review labels remain diagnostic; activation still requires
 * the configured tier gate for uncalibrated SDR evidence. */
export function outputQualityPassesConfiguredGate(policy, selected, quality, qualityProfile, recommendationTier) {
  const metricBasis = quality?.metricBasis ?? quality?.matchedAuditEvidence?.metricBasis ?? selected?.metricBasis
  if (!quality) return false
  if(recommendationTier==='space-saver'&&(qualityProfile==='transparent'||metricBasis?.qualityContract!=='uncalibrated'))return false
  if (metricBasis?.qualityContract !== 'uncalibrated') return true
  // Output verification is a new measurement. Never reuse the selected
  // sample panel's weighted quality in place of the actual output scores.
  const {stratifiedPanelEvidence:unusedSamplePanel,...selectedWithoutPanel}=selected
  return policy.meetsConfiguredQualityGate({
    ...selectedWithoutPanel,
    metricBasis,
    vmafMean: quality.vmafMean,
    vmafP5: quality.vmafP5,
    cambiMean: quality.cambiMean,
    incompleteMeasurement: false,
    qualityRejectedReason: undefined,
    playbackBlockers: [],
    ...(quality.pooledStructuralVmaf ? { pooledStructuralVmaf: quality.pooledStructuralVmaf } : {}),
    ...(quality.stratifiedPanelEvidence ? {stratifiedPanelEvidence:quality.stratifiedPanelEvidence}:{}),
  }, recommendationTier==='space-saver'?'maximum_savings':policy.optimStreamRecommendationQualityProfile(qualityProfile))
}

/** Read the already validated immutable approval/observation join. Legacy
 * diagnostic rows without authoritative pins cannot block a new approval. */
export async function linkedRejectedOutputs(store,rejections,sourceKey) {
  const linked=[]
  for(const feedback of rejections){
    if(feedback.sourceKey!==sourceKey||feedback.stage!=='primary'||!feedback.outputObservation)continue
    const link=await store.readLinkedOutputObservations(feedback)
    if(link?.receipt)linked.push({feedback,approval:link.receipt})
  }
  return linked
}

/** A durable rejection may prevent another identical execution, not predict a
 * different setting or downgrade its tier. Search-only version/scope are not
 * physical encode bindings; all measured and independent geometry still bind. */
export function exactRejectedOutput(policy, candidate, receipt, plan, linkedRejections) {
  if(receipt?.qualification!=='audited-staging-recommendation'||!plan?.independent)return undefined
  const binding=JSON.stringify(selectionApprovalBinding(receipt,{executionOnly:true}))
  return linkedRejections.find(({feedback,approval})=>{
    const actual=feedback.outputObservation
    if(feedback.stage!=='primary'||!['matched-quality-only','independent-quality-only'].includes(feedback.completeness)||
      !actual||actual.coverage!=='held-out-windows'||!policy.sameOptimizationMetricContract(candidate.metricBasis,actual.metricBasis)||
      !approval||JSON.stringify(selectionApprovalBinding(approval,{executionOnly:true}))!==binding||
      actual.windows.length!==plan.windows.length||
      !actual.windows.every((window,index)=>window.startSeconds===plan.windows[index].startSeconds&&
        window.durationSeconds===plan.windows[index].durationSeconds&&window.frames>0))return false
    return !outputQualityPassesConfiguredGate(policy,candidate,actual,receipt.qualityProfile,receipt.recommendationTier)
  })?.feedback
}

/** The configured gate is shared by selected execution and protocol verification;
 * score inspection and calibrated whole-file verification remain distinct. */
export function requireConfiguredOutputQuality(policy, measurement, selected, quality, qualityProfile, recommendationTier) {
  if (!outputQualityPassesConfiguredGate(policy, selected, quality, qualityProfile,recommendationTier))
    throw new measurement.FullOutputQualityRegressionError(
      `Completed output failed the configured ${recommendationTier??qualityProfile} quality gate`,
      'primary', quality?.matchedAuditEvidence,undefined,quality?measurement.completedOutputQualityObservation(quality):undefined,
    )
}

/** Explicit grouped benchmark evidence only: one stable exact content read,
 * separate from the usual filesystem identity and reusable in report and trace. */
export async function groupedCaptureContentSha256(capture, sourcePath, sourceIdentity, input, expectedSourceKey, signal) {
  if (capture?.groupedQualification !== true) return undefined
  if (capture.metric !== 'v1' || capture.positions?.length !== 1 ||
      sourceIdentity?.kind !== 'filesystem-v1' || !expectedSourceKey || optimStreamSourceKey(sourceIdentity) !== expectedSourceKey) {
    throw new Error('Grouped qualification requires a single-window v1 capture of an explicitly selected filesystem source')
  }
  await resolveOptimStreamSourceIdentity(sourcePath, { expectedStat: input, expectedSourceKey, signal })
  const receipt = await hashOptimStreamSourceIdentity(sourcePath, input, signal)
  if (receipt.bytes !== sourceIdentity.bytes) throw new Error('Grouped qualification content byte count differs from filesystem identity')
  return receipt.sha256
}

/** The scheduler only distinguishes zero, one, or multiple GPU identities.
 * Stop when the requested decision has enough evidence; never materialize the
 * hardware coordinate subset or a parallel array of its GPU identifiers. */
export function catalogueGpuCount(catalogue, distinguishMultiple) {
  const limit = distinguishMultiple ? 2 : 1
  const ids = new Set()
  for (const point of catalogue) {
    const gpuId = point.gpuId
    if (gpuId === undefined) continue
    ids.add(gpuId)
    if (ids.size >= limit) break
  }
  return ids.size
}

export async function measureLocalVideo(policy, measurement, modules, sourcePath) {
  const parentSignal = modules.options.signal
  if (modules.options.measurementVersion !== undefined && modules.options.measurementVersion !== policy.MEASUREMENT_VERSION)
    throw new Error('Requested measurement version differs from installed OptimStream')
  if (modules.options.searchVersion !== undefined && modules.options.searchVersion !== policy.OPTIMIZATION_SEARCH_VERSION)
    throw new Error('Requested search version differs from installed OptimStream')
  const within = timeout => parentSignal ? AbortSignal.any([parentSignal, timeout]) : timeout
  parentSignal?.throwIfAborted()
  if (typeof sourcePath !== 'string' || !path.isAbsolute(sourcePath) || /^[/\\]{2}/.test(sourcePath)) {
    throw new Error('--measure-file requires an absolute local file path')
  }
  const traceStarted = performance.now()
  const trace = modules.options.trace && ((event, details) => modules.options.trace({
    traceSchema: 2, event, file: path.basename(sourcePath), elapsedMs: Math.round(performance.now() - traceStarted), ...details,
  }))
  const progress = modules.options.onProgress
  progress?.('source-probe')
  trace?.('preflight', { stage: 'source-probe' })
  const input = await lstat(sourcePath, { bigint: true }).catch(error => {
    if (error.code === 'ENOENT') throw new Error('The input file does not exist')
    throw error
  })
  if (!input.isFile()) throw new Error('The input must be an existing regular file, not a link or directory')
  const sourceUnchanged = async () => sameOptimStreamSourceStat(input, await lstat(sourcePath, { bigint: true }))
  const output = modules.options.encodeTo
  const selection = modules.options.selectedExecution
  const anchoredSelection=['calibrated-full-file-recommendation','audited-staging-recommendation'].includes(selection?.qualification)
  const reviewRoot = modules.options.reviewDirectory
  if (reviewRoot && (!path.isAbsolute(reviewRoot) || !(await lstat(reviewRoot)).isDirectory() ||
      !modules.options.expectedSourceKey || !modules.options.reviewEvent)) {
    throw new Error('Review requires an existing local directory, source filesystem identity and event receiver')
  }
  if (output && !anchoredSelection) throw new Error('Output requires a qualified selectedExecution receipt')
  if (reviewRoot && output) throw new Error('Review cannot deliver an output file')
  const outputExtension = output ? path.extname(output).toLowerCase() : '.' + (modules.options.outputContainer ?? 'mkv')
  if (output) {
    if (!path.isAbsolute(output) || /^[/\\]{2}/.test(output) || !['.mkv', '.mp4'].includes(outputExtension)) {
      throw new Error('--encode-to requires a new absolute local MKV or MP4 file path')
    }
    if (!(await lstat(path.dirname(output))).isDirectory()) throw new Error('Output parent must be an existing directory, not a link')
    const existing = await lstat(output).catch(error => { if (error.code !== 'ENOENT') throw error })
    if (existing) throw new Error('Output already exists; refusing to overwrite')
  }
  trace?.('preflight', { stage: 'source-identity' })
  const identityStartedAt = performance.now()
  const session = modules.comparisonSession
  const sampleCutoff = rate => sampleProjectionCutoff(rate, { solverKind: anchoredSelection?'anchored-replacement-experimental':modules.options.solverKind,
    sharedAnchoredComparison: session?.requirePooledSeed })
  if (session && (session.sourcePath !== sourcePath || !sameOptimStreamSourceStat(session.input, input)))
    throw new Error('Source changed between solver arms')
  if((modules.options.fullFileReference&&modules.options.fullFileReference.evidenceKind!=='full-file-dual-reference-capture-v1')||
      modules.options.jointReference||modules.options.jointCalibrationShadow||
      process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_QUALIFICATION==='1'||process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_CALIBRATION)
    throw new Error('Live statistical qualification requires independent content identity; historical evidence is offline only')
  const sourceIdentity = await resolveOptimStreamSourceIdentity(sourcePath, {
    expectedStat: input,expectedSourceKey: modules.options.expectedSourceKey,
    sessionIdentity: session?.identity,signal: parentSignal,
  })
  const sourceKey = optimStreamSourceKey(sourceIdentity)
  trace?.('preflight', { stage: 'source-identity-complete', reused: Boolean(session), identityKind: sourceIdentity.kind ?? 'content-sha256',
    wallMs: Math.round(performance.now() - identityStartedAt), bytes: sourceIdentity.bytes })
  let signal = within(AbortSignal.timeout(10_000))
  const ffmpegRunner = new measurement.ChildProcessMeasurementRunner(true)
  const probe = file => readProbeMetadata(measurement, modules.ffprobe,
    ['-v', 'error', ...localInput, '-show_format', '-show_streams', '-show_data_hash', 'sha256', '-of', 'json', file], signal)
  const metadataStartedAt = performance.now()
  const preflight=modules.sourcePreflight
  if(preflight&&(preflight.sourcePath!==sourcePath||!sameOptimStreamSourceStat(preflight.input,input)))throw new Error('Source changed after folder input preflight')
  const metadata = session?.metadata ?? preflight?.metadata ?? await probeSourceMetadata(measurement,modules,sourcePath,signal)
  if (session) session.metadata = metadata
  trace?.('preflight', { stage: 'source-metadata-complete', wallMs: Math.round(performance.now() - metadataStartedAt) })
  const {video,analysis,nativeBitDepth,metricBasis,scoringEligibility}=preflight?.admission??inspectSourceAdmission(measurement,modules,sourcePath,metadata,outputExtension)
  const streamSelection=selection?.streamSelection??modules.options.streamSelection
  const audioConversions=selection?.audioConversions??modules.options.audioConversions
  const streamPlan=modules.verify.buildStreamSelectionPlan(analysis,streamSelection?{streamSelection}:{})
  if(audioConversions?.some(conversion=>!streamPlan.audioStreamIndexes.includes(conversion.sourceIndex)))
    throw new Error('Audio conversion plan references an unselected source stream')
  const mappedAudio=streamPlan.audioStreamIndexes
  const mappedSubtitles=streamPlan.subtitleStreamIndexes
  const retainedPlan=retainedStreamAccounting(metadata.streams,outputExtension)
  retainedPlan.timed=[...mappedAudio,...mappedSubtitles]
  const artworkIndexes=retainedPlan.artwork??[],retainedPacketIndexes=[...retainedPlan.timed,...artworkIndexes]
  const qualityProfile = modules.options.qualityProfile ?? 'balanced'
  const grainPolicy = modules.grain.grainPolicy(modules.options)
  modules.grain.assertGrainPolicySource({ grainPolicy }, analysis.video)
  const capture = modules.options.capture
  const legacyCapture = capture?.metric === 'legacy-audit'
  if (legacyCapture && grainPolicy === 'remove') throw new Error('Legacy capture cannot change the original grain reference')
  const metricMode = legacyCapture ? 'legacy-audit' : 'automatic'
  // Explicit diagnostics have their own bounded execution, outside search.
  // Native encoder grain estimation is exercised by measured candidates.
  const sourceNoise = modules.options.noiseDiagnostics
    ? await modules.noise.detectSourceNoise(ffmpegRunner, modules.ffmpeg, sourcePath,
      { width: video.width, height: video.height, durationMs: analysis.durationMs,
        pixelFormat: analysis.video.pixelFormat, colorRange: analysis.video.colorRange, index: video.index }, undefined, modules.options.libaomNoiseModel ? {
        executable: modules.options.libaomNoiseModel, fps: video.avg_frame_rate,
      } : undefined)
    : undefined
  if(scoringEligibility){
    if(!await sourceUnchanged())throw new Error('The input changed during source analysis')
    trace?.('source-not-scored',{reason:scoringEligibility})
    return {evidenceKind:'local-file-samples',decision:'unsupported-scoring-domain',scoringEligibility,
      sourceIdentity,...(sourceNoise?{sourceNoise}:{}),qualityAcceptance:{evaluated:false},measurements:[],
      ...(modules.options.solverKind==='anchored-replacement-experimental'?{sourceBytes:Number(input.size),durationSeconds:analysis.durationMs/1000,
        recommendations:[],recommendationUnavailableReason:scoringEligibility.code,
        recommendationRoles:anchoredRecommendationRoles(undefined,scoringEligibility.code)}:
        (!selection?{qualityChoices:policy.summarizeMeasuredOptimizationQualityChoices({candidates:[],complete:false,unavailableReason:'unsupported-scoring-domain'})}:{})),
      ...(output?{encoding:{status:'not-qualified'}}:{})}
  }
  if (metricBasis && (metricBasis.domain === 'hdr10') !== (['HDR10', 'PQ'].includes(analysis.video.hdrFormat))) {
    throw new Error('Encoded input HDR signaling and the scoring route disagree')
  }
  // Keep the existing profile-based production route SDR-only. Native
  // HDR discovery and reference collection use the anchored policy, and
  // publication requires its independently calibrated selected receipt.
  if(metricBasis?.domain==='hdr10'&&!anchoredSelection&&modules.options.solverKind!=='anchored-replacement-experimental'){
    return {evidenceKind:'local-file-samples',decision:'unsupported-scoring-domain',
      scoringEligibility:{domain:'hdr10',code:'unsupported-hdr10-domain',message:'Native HDR10 requires anchored discovery and calibrated selected execution'},
      sourceIdentity,qualityAcceptance:{evaluated:false},measurements:[],
      ...(!selection?{qualityChoices:policy.summarizeMeasuredOptimizationQualityChoices({candidates:[],complete:false,unavailableReason:'unsupported-scoring-domain'})}:{}),
      ...(output?{encoding:{status:'not-qualified'}}:{})}
  }
  const nativeMetric= isNativeVmafModel(metricBasis?.model)
  const absoluteQualityUnestablished = metricBasis?.qualityContract === 'uncalibrated'
  const targetCodecs = modules.codec.measuredOptimizationTargetCodecs(analysis.video.codec, modules.options.targetCodec)
  progress?.('encoder-capabilities')
  trace?.('preflight', { stage: 'encoder-capabilities', targetCodecs })
  const { snapshot, fingerprint } = await modules.capabilities()
  parentSignal?.throwIfAborted()
  if (modules.options.expectedCapabilityFingerprint && modules.options.expectedCapabilityFingerprint !== fingerprint)
    throw new Error('Requested encoder capability fingerprint differs from installed OptimStream')
  if (Object.hasOwn(modules.options, 'grainRemoval') || Object.hasOwn(selection ?? {}, 'grainRemoval'))
    throw new Error('Retired GPU grain transform is not supported')
  modules.grain.assertGrainPolicySource({ grainPolicy }, analysis.video)
  const referenceFilter = modules.grain.grainReferenceFilter({ grainPolicy })
  const encoderPolicy = modules.options.encoderPolicy ?? 'automatic'
  const selectedGpuId = modules.options.gpuId ?? snapshot.selectedGpuId
  let catalogue = buildLocalSearchCatalogue(policy, modules, { targetCodecs, snapshot, fingerprint,
    encoderPolicy, selectedGpuId, nativeBitDepth, metricDomain: metricBasis?.domain, grainPolicy, legacyCapture, capturePoints: capture?.points })
  if (capture) catalogue = resolveBenchmarkCapturePoints(policy, catalogue, capture.points, nativeBitDepth)
  if (capture?.groupedQualification && modules.configuredFrameMetricScorer) {
    // Native scoring consumes the verified stock-decoded lossless reference,
    // never the original container/codec. Its distorted side is the actual
    // candidate target codec; source decoding remains the stock authority.
    const requiredDecoders = [...new Set([measurement.NATIVE_SCORING_REFERENCE_CODEC,
      ...catalogue.map(point => modules.registry.ENCODER_PROBES[point.encoder].codec)])]
    await modules.configuredFrameMetricScorer.requireVideoDecoders(modules.ffmpeg, requiredDecoders, signal)
    trace?.('preflight', { stage: 'scorer-decoder-inventory', requiredDecoders, qualification: 'inventory-only' })
  }
  if(selection){
    if(!output||sourceIdentity.kind!=='filesystem-v1'||modules.options.solverKind==='anchored-replacement-experimental')
      throw new Error('Selected execution requires local qualified evidence and a distinct output')
    const point=catalogue.find(row=>policy.candidateEncodingKey(row)===selection.candidateKey)
    if(!point)throw new Error('Selected configuration is unavailable in the current capability catalogue')
    // A selected execution can never discover or fall back to another coordinate.
    catalogue=[point]
  }
  // A standalone anchored search owns its stage scheduler. Folder workers
  // already share an admission authority; do not create a competing scheduler.
  const gpuCount=catalogueGpuCount(catalogue,Boolean(modules.options.parallelSearch&&!modules.deviceScheduler))
  const automaticPipeline=Boolean(!selection&&!output&&!reviewRoot&&!capture&&!session&&!modules.deviceScheduler&&
    sourceIdentity.kind==='filesystem-v1'&&modules.options.solverKind==='anchored-replacement-experimental'&&
    !modules.options.anchoredSearch&&!modules.options.experiment&&!modules.measurementExperiment&&
    !modules.options.jointPanelCapture&&!modules.options.jointReference&&!modules.options.jointCalibrationShadow&&
    !modules.options.qsvDiagnostic&&!process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_QUALIFICATION&&!process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_CALIBRATION&&
    gpuCount>0&&catalogue.length>1)
  const concurrentProbes=automaticPipeline||Boolean(modules.options.parallelSearch&&!modules.deviceScheduler&&
    gpuCount>1)
  if(concurrentProbes){
    // Automatic operation begins with one host scorer, not an assumption
    // that available RAM/CPU can support two simultaneous VMAF processes.
    const scoreCapacity=automaticPipeline||!modules.options.parallelScoring?1:2
    modules={...modules,deviceScheduler:modules.engine.createOptimizationDeviceScheduler(scoreCapacity, modules.scoringResources)}
    modules.deviceScheduler.setScoreCapacity(scoreCapacity)
  }
  // The ordinary isolated measurement owns one stage scheduler too. Keep
  // the shared parallel-search owner when present; do not change mode identity.
  const measurementStageScheduler = modules.deviceScheduler ?? modules.engine.createOptimizationDeviceScheduler(1, modules.scoringResources)
  const qualification = process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_QUALIFICATION === '1'
  const calibrationPath = process.env.TOTALITY_OPTIMSTREAM_ADAPTIVE_CALIBRATION
  const experimentalMeasurement = modules.measurementExperiment
  const configuredFrameMetricScorer = modules.configuredFrameMetricScorer
  assertLocalMeasurementMode({ experimentalMeasurement, configuredFrameMetricScorer, capture, output,
    anchoredSelection, qualification, calibrationPath })
  if (qualification || calibrationPath) {
    if (qualification && calibrationPath || capture || output || modules.deviceScheduler ||
      modules.options.timeoutSeconds !== undefined || modules.options.solverKind || grainPolicy !== 'preserve') {
      throw new Error('Adaptive qualification/calibration requires isolated fresh default CLI search, preserve grain, no output, no time cap or explicit solver/seed')
    }
    // Freeze the candidate order for both qualification replay and live use.
    catalogue = [...catalogue].sort((a,b) => policy.candidateEncodingKey(a).localeCompare(policy.candidateEncodingKey(b)))
  }
  // A comparison must use one immutable candidate catalogue across arms and
  // process restarts. Cache growth may otherwise add controls between arms.
  if (session) {
    session.catalogue ??= structuredClone(catalogue)
    catalogue = structuredClone(session.catalogue)
  }
  // Catalogue coordinates are primitive immutable values and the final order
  // has been chosen above. This enables compact ordinal prediction identities
  // only after the existing selector census proves unique canonical keys.
  for (const point of catalogue) Object.freeze(point)
  Object.freeze(catalogue)
  const controlPreflight = []
  const retainedStreams = metadata.streams.filter(stream => stream.index!==video.index)
  const timedStreams = retainedStreams.filter(stream => retainedPlan.timed.includes(stream.index))
  const knownRetainedRates = !artworkIndexes.length&&timedStreams.every(stream => Number(stream.bit_rate) > 0 && Number.isFinite(Number(stream.bit_rate)))
  let retainedBytesPerSecond = knownRetainedRates
    ? timedStreams.reduce((sum, stream) => sum + Number(stream.bit_rate) / 8, retainedPlan.fixedBytes * 1000 / analysis.durationMs) : undefined
  let retainedRateEvidence = knownRetainedRates ? 'stream-metadata' : 'unmeasured'
  // Legacy capture and comparisons retain their original projection policy.
  // Local discovery can resolve missing retained stream rates from
  // authoritative packet accounting before tuning begins.
  let maximumOutputBytesPerSecond = projectedVideoRateCeiling(Number(input.size), analysis.durationMs,
    capture ? 0 : retainedBytesPerSecond, modules.options.videoRateCeiling)
  if ((qualification || calibrationPath) && !(maximumOutputBytesPerSecond > 0))
    throw new Error('Adaptive qualification requires a known positive projected video-rate ceiling')
  const searchBudgetMs = modules.options.timeoutSeconds === undefined
    ? capture ? policy.OPTIMSTREAM_DEFAULT_SEARCH_BUDGET_MS : undefined
    : modules.options.timeoutSeconds * 1_000
  const captureBudget = capture ? createOptimizationTimeBudget(searchBudgetMs, { reserveFinalist: false, parentSignal }) : undefined
  signal = captureBudget?.validationSignal ?? within(AbortSignal.timeout(10_000))
  const contentSha256 = await groupedCaptureContentSha256(capture, sourcePath, sourceIdentity, input, modules.options.expectedSourceKey, signal)
  // Solver comparisons use a wider, fixed panel so a title-level result does
  // not depend on the production three-window sample. This is automatic for
  // comparisons and remains part of the measurement scope and cache key.
  const samplePositions = capture?.positions ?? modules.options.samplePositions ?? (modules.options.compareSolvers
    ? Object.freeze([0.10, 0.30, 0.50, 0.70, 0.90])
    : modules.config.transcoding.samplePositions)
  const sampleDurationSeconds = capture?.durationSeconds ?? modules.options.sampleDurationSeconds ?? modules.config.transcoding.searchSampleDurationSeconds
  const sourcePreparation = { samples: [] }
  const workspaceMode = capture || qualification || calibrationPath ? 'system' : modules.options.experiment?.workspace ?? 'auto'
  const minimumFreeBytes = Math.ceil(Math.max(0, maximumOutputBytesPerSecond ?? Number(input.size) * 1000 / analysis.durationMs) *
    Math.min(analysis.durationMs / 1000, sampleDurationSeconds * samplePositions.length) * (concurrentProbes ? 2 : 1))
  const directory = await createOptimStreamScratch({ mode: workspaceMode, minimumFreeBytes })
  const workspaceDevice = String((await stat(directory, { bigint: true })).dev)
  trace?.('preflight', { stage: 'scratch-workspace', mode: workspaceMode, device: workspaceDevice })
  const referenceClips = capture ? undefined : measurement.createMeasurementReferenceCache(directory)
  let terminationUnconfirmed = false
  let reviewDirectory, reviewSampleCount = 0
  const resumedPartialSamples = new Map()
  try {
    if (reviewRoot) {
      if (capture || session || experimentalMeasurement || qualification || calibrationPath || modules.deviceScheduler)
        throw new Error('Review artifacts require the ordinary isolated production search')
      reviewDirectory = await mkdtemp(path.join(reviewRoot, 'optimstream-review-'))
      await mkdir(path.join(reviewDirectory, 'audit'))
    }
    const runner = {
      run(binary, args, requestSignal, cwd, onDiagnosticChunk) {
        const scopedArgs = [...args]
        // Only fixed captures retain the isolated single-thread experimental
        // configuration. Normal CLI and desktop use the same native CPU budget.
        const executionArgs = capture ? ['-filter_threads', '1', '-filter_complex_threads', '1',
          ...measurement.withSingleThreadX265Pool(scopedArgs.map((arg, index) => scopedArgs[index - 1] === '-threads' ? '1' : arg))] : scopedArgs
        return ffmpegRunner.run(binary, executionArgs, requestSignal ?? signal, cwd, onDiagnosticChunk)
      },
    }
    // Forward the existing measurement authority's diagnostics to the local trace.
    // Do not collect or serialize them when tracing is disabled.
    const measurementLog = level => (source, message, ...details) =>
      trace('measurement-diagnostic', { level, source, message, details })
    const service = new measurement.MeasuredOptimizationService({ getFFmpegPath: () => modules.ffmpeg,
      ...(trace ? { log: { debug: measurementLog('debug'), info: measurementLog('info'), error: measurementLog('error') } } : {}),
    }, runner, configuredFrameMetricScorer
      ? { frameMetricScorer: configuredFrameMetricScorer, ...experimentalMeasurement }
      : experimentalMeasurement)
    trace?.('preflight', { stage: 'measurement-fingerprint' })
    const { fingerprint: measurementFingerprint, ffmpegVersion } = await service.getMeasurementToolEvidence(signal)
    let sourcePacketMetrics,sourceSizeProjection
    const comparisonMux = session?.matchedMux
    const matchedMuxPreflightMs = {}
    const contextPacketAccounting=isTemporalContextPacketStudy(sourceIdentity,modules.options)
    let contextPacketReceipt,contextTargetMuxReceipt
    const authoritativeSourceKey = sourceKey
    const packetAccounting=usesOrdinaryPacketAccounting({sourceIdentity,capture,session,reviewDirectory,
      experimentalMeasurement,qualification,calibrationPath,anchoredSelection,knownRetainedRates,options:modules.options})
    if(artworkIndexes.length&&!packetAccounting)throw new UnsupportedLocalVideoInput('Attached artwork requires ordinary measured retained-packet accounting')
    // A final qualification needs exact ordered retained packet identity.
    // Existing discovery byte-only receipts keep their original scope. Read
    // the stronger source receipt once (or scan once on its exact cache miss),
    // then reuse it for duration and payload checks.
    const completeSourcePacketMetrics=async requestSignal=>{
      if(sourcePacketMetrics&&retainedPacketIndexes.every(index=>sourcePacketMetrics.orderedRetainedPacketIdentities?.[index]))
        return sourcePacketMetrics
      const packetOptions={signal:requestSignal,inputArgs:localInput,
        ...(retainedPacketIndexes.length?{orderedRetainedStreamIndexes:retainedPacketIndexes}:{})}
      const bound=await modules.packetScanner.bindSourcePacketMetricsScan(modules.ffprobe,sourceKey,packetOptions)
      let metrics=await modules.observationStore?.readSourcePacketMetrics(bound.key)
      if(metrics===undefined){
        metrics=await modules.packetScanner.scanFFprobePacketMetrics(bound.executable,sourcePath,packetOptions)
        await bound.verifyTool()
        if(!await sourceUnchanged())throw new Error('Source changed during retained packet accounting')
        await modules.observationStore?.recordSourcePacketMetrics(bound.key,metrics)
      }
      if(!await sourceUnchanged())throw new Error('Source changed during retained packet accounting')
      sourcePacketMetrics=metrics
      return metrics
    }
    // A missing container AC3 declaration is resolved only after ordered
    // source/output payload equality, using one stream-only intrinsic proof.
    const sourceAc3Proof=async(index,identity,requestSignal)=>{
      const packetOptions={signal:requestSignal,inputArgs:localInput,orderedRetainedStreamIndexes:[index],ac3HeaderStreamIndex:index}
      const bound=await modules.packetScanner.bindSourcePacketMetricsScan(modules.ffprobe,sourceKey,packetOptions)
      const key=optimStreamMeasurementKey(['retained-ac3-proof-v1',bound.key,identity.packetCount,identity.bytes,identity.contentSha256])
      let metrics=await modules.observationStore?.readSourcePacketMetrics(key)
      if(metrics===undefined){
        metrics=await modules.packetScanner.scanFFprobePacketMetrics(bound.executable,sourcePath,packetOptions)
        await bound.verifyTool()
        if(!await sourceUnchanged())throw new Error('Source changed during intrinsic AC3 proof')
        const proof=metrics.orderedRetainedPacketIdentities?.[index]
        if(proof?.packetCount===identity.packetCount&&proof.bytes===identity.bytes&&proof.contentSha256===identity.contentSha256){
          await modules.observationStore?.recordSourcePacketMetrics(key,metrics)
          metrics=await modules.observationStore?.readSourcePacketMetrics(key)??metrics
        }
      }
      if(!await sourceUnchanged())throw new Error('Source changed during intrinsic AC3 proof')
      return metrics.orderedRetainedPacketIdentities?.[index]
    }
    const completedOutputPacketMetrics=(file,metadata,requestSignal)=>modules.packetScanner.scanFFprobePacketMetrics(
      modules.ffprobe,file,{signal:requestSignal,inputArgs:localInput,
        ...(retainedPacketIndexes.length?{orderedRetainedStreamIndexes:metadata.streams
          .filter(stream=>['audio','subtitle'].includes(stream.codec_type)||stream.codec_type==='video'&&stream.disposition?.attached_pic===1).map(stream=>stream.index)}:{})})
    if(packetAccounting || comparisonMux || contextPacketAccounting){
      // A streaming packet scan is not a ten-second metadata probe. Use
      // the caller's operational budget/cancellation rather than a stale
      // preflight timeout for subsequent source-only sampling work.
      signal=searchBudgetMs===undefined?(parentSignal??new AbortController().signal):within(AbortSignal.timeout(searchBudgetMs))
      if(retainedStreams.length){
        const started=performance.now()
        const packetOptions = { signal, inputArgs: localInput }
        const packetScan = await modules.packetScanner.bindSourcePacketMetricsScan(modules.ffprobe, authoritativeSourceKey, packetOptions)
        const key = packetScan.key
        const comparisonKey = optimStreamMeasurementKey(['comparison-packets-v2',sourceKey,key])
        sourcePacketMetrics=(comparisonMux && readFrozenComparisonEvidence(session.packet,comparisonKey)) ??
          await modules.observationStore.readSourcePacketMetrics(key)
        const reused=sourcePacketMetrics!==undefined
        if(!reused){
          // When an actual execution lacks its ordinary byte receipt, its
          // stronger final-verification scan supplies the same byte view.
          // The original key and matched-comparison scopes remain unchanged.
          if((selection||output||modules.options.fullFileReferenceCapture||artworkIndexes.length)&&retainedPacketIndexes.length&&
              !comparisonMux&&!contextPacketAccounting)
            sourcePacketMetrics=await completeSourcePacketMetrics(signal)
          else sourcePacketMetrics=await modules.packetScanner.scanFFprobePacketMetrics(packetScan.executable,sourcePath,packetOptions)
          await packetScan.verifyTool()
        }
        if(artworkIndexes.length&&!artworkIndexes.every(index=>sourcePacketMetrics.orderedRetainedPacketIdentities?.[index]))
          sourcePacketMetrics=await completeSourcePacketMetrics(signal)
        if(artworkIndexes.some(index=>{const art=sourcePacketMetrics.orderedRetainedPacketIdentities?.[index];
          return !art||!(art.packetCount>0&&art.bytes>0)||art.bytes!==sourcePacketMetrics.streamBytes[index]||
            !/^[a-f0-9]{64}$/.test(art.contentSha256??'')||art.unsupportedSideData?.length}))
          throw new UnsupportedLocalVideoInput('Attached artwork has no complete retained packet identity')
        if(!await sourceUnchanged())throw new Error('Source changed during packet accounting')
        if(!reused){
          const {orderedRetainedPacketIdentities:unused,...byteMetrics}=sourcePacketMetrics
          await modules.observationStore.recordSourcePacketMetrics(key,byteMetrics)
        }
        if(comparisonMux) session.packet ??= freezeComparisonEvidence(comparisonKey, sourcePacketMetrics)
        if(contextPacketAccounting)contextPacketReceipt={key,fingerprint:freezeComparisonEvidence(key,sourcePacketMetrics).digest,reused}
        const formatName=metadata.format?.format_name
        const ebmlDocType=outputExtension==='.mkv'&&formatName==='matroska,webm'
          ? await readEbmlDocType(sourcePath,input,signal) : undefined
        if(ebmlDocType&&!await sourceUnchanged())throw new Error('Source changed during EBML header inspection')
        sourceSizeProjection=projectRetainedPacketBudget({sourceBytes:Number(input.size),durationMs:analysis.durationMs,
          videoIndex:video.index,retainedIndexes:retainedPacketIndexes,sourceStreamIndexes:retainedStreams.filter(stream=>stream.codec_type!=='attachment').map(stream=>stream.index),fixedRetainedBytes:retainedPlan.fixedBytes,
          ...sourcePacketMetrics,sameContainer:sourceContainerMatchesTarget(formatName,outputExtension,ebmlDocType)})
        if(ebmlDocType)sourceSizeProjection={...sourceSizeProjection,ebmlDocType}
        if(sourceSizeProjection.status==='observed-packet-budget'){
          retainedBytesPerSecond=sourceSizeProjection.effectiveRetainedBytesPerSecond
          retainedRateEvidence=sourceSizeProjection.retainedRateEvidence
        }else{
          retainedBytesPerSecond=undefined
          retainedRateEvidence=sourceSizeProjection.status
        }
        if(comparisonMux) matchedMuxPreflightMs.sourcePackets=performance.now()-started
        trace?.('source-size-projection',{...sourceSizeProjection,reused,wallMs:performance.now()-started})
      } else if(comparisonMux||contextPacketAccounting) {
        retainedBytesPerSecond=0
        retainedRateEvidence='no-retained-streams'
      }
      maximumOutputBytesPerSecond=projectedVideoRateCeiling(Number(input.size),analysis.durationMs,retainedBytesPerSecond,modules.options.videoRateCeiling)
    }
    if (modules.options.expectedMeasurementFingerprint && modules.options.expectedMeasurementFingerprint !== measurementFingerprint)
      throw new Error('Requested measurement fingerprint differs from installed OptimStream')
    const optionsFor = row => {
      if (legacyCapture && row.measuredBitDepth !== nativeBitDepth) throw new Error('The candidate depth is outside the verified native-depth lane')
      return modules.command.TranscodeCommandFactory.resolveMeasuredCandidateOptions(row, snapshot.gpus, {
        grainPolicy, targetContainer: outputExtension.slice(1), optimizationMode: 'transcode',
        ...(streamSelection?{streamSelection}:{}), ...(audioConversions?.length?{audioConversions}:{}),
        encoderPolicy: row.gpuId === undefined ? 'software' : 'hardware',
      })
    }
    const planningStarted = performance.now()
    const planningRequest = { inputPath: sourcePath, durationMs: analysis.durationMs,
      positions: samplePositions, windowSeconds: sampleDurationSeconds, signal }
    let searchWindows = await service.planTuningWindows(planningRequest)
    let contentSampling, contentAuditPlan, contentPanelDescriptor, samplingPlanKey
    if (session && !session.auditPlan) {
      const nativeWindows = measurement.planMeasuredSampleWindows(analysis.durationMs, samplePositions, sampleDurationSeconds)
      const equalGapWindows = await modules.equalGapPlanner.plan({ inputPath: sourcePath, durationMs: analysis.durationMs,
        positions: samplePositions, windowSeconds: sampleDurationSeconds, signal })
      const excluded = [...nativeWindows.map((window, i) => ({ ...window, label: `native-tuning-${i + 1}` })),
        ...equalGapWindows.map((window, i) => ({ ...window, label: `equal-gap-tuning-${i + 1}` }))]
      session.auditPlan = independentComparisonPlan(measurement, analysis.durationMs, FINALIST_VALIDATION_POSITIONS,
        FINALIST_VALIDATION_WINDOW_SECONDS, excluded)
      if (!session.auditPlan.independent) throw new Error('No independent common solver-comparison holdout fits the declared sample budget')
    }
    // The source-only panel is frozen in the authoritative store before
    // scoring. Legacy receipts and matched research arms keep their original
    // native geometry; ordinary anchored discovery needs no sampling flag.
    const automaticContentSampling = !selection && sourceIdentity.kind==='filesystem-v1' &&
      modules.options.solverKind==='anchored-replacement-experimental' && !capture && !session &&
      !qualification && !calibrationPath && !experimentalMeasurement &&
      !modules.options.jointPanelCapture && !modules.options.jointReference &&
      !modules.options.jointCalibrationShadow && !modules.options.anchoredSearch
    if(automaticContentSampling||selection?.samplingPlanKey){
      const count=samplePositions.length,poolCount=3*count
      const outputWindows=measurement.planMeasuredSampleWindows(analysis.durationMs,
        COMPLETED_OUTPUT_VALIDATION_POSITIONS,modules.config.transcoding.sampleDurationSeconds)
      const planIdentity=resolveFrozenSamplingPlanIdentity({sourceKey,measurementFingerprint,measurementVersion:policy.MEASUREMENT_VERSION,
        durationMs:analysis.durationMs,samplePositions,sampleDurationSeconds,outputWindows},selection?.samplingPlanKey)
      const {key,version,legacyKey}=planIdentity
      const contract={version,durationSeconds:analysis.durationMs/1000,count,poolCount,
        auditCount:FINALIST_VALIDATION_POSITIONS.length,reservedOutputWindows:outputWindows}
      let frozen=await modules.observationStore.readSamplingPlan(key)
      if(frozen===undefined&&selection)throw new Error('Authoritative frozen selection sampling plan is missing')
      if(frozen===undefined){
        let candidate
        // Migrate only the exact existing source-bound plan, not its scores.
        // Unseen order is fresh and source-independent; initial measurements
        // remain exactly compatible, without another feature probe or draw.
        const historical=await modules.observationStore.readSamplingPlan(legacyKey)
        if(historical!==undefined)candidate=freezeSamplingRevealOrder(historical,contract,size=>randomInt(size),'historical-plan-upgrade')
        else {
          const outputExclusions=outputWindows.map((w,i)=>({...w,label:'output-'+i}))
          const audit=independentComparisonPlan(measurement,analysis.durationMs,FINALIST_VALIDATION_POSITIONS,
            FINALIST_VALIDATION_WINDOW_SECONDS,[...searchWindows.map(w=>({...w,label:'native-tuning'})),...outputExclusions])
          const positions=Array.from({length:poolCount},(_,i)=>(i+.5)/poolCount)
          const outputIndependent=outputWindows.every((w,i)=>!outputWindows.slice(0,i).some(other=>
            w.startSeconds<other.startSeconds+other.durationSeconds&&other.startSeconds<w.startSeconds+w.durationSeconds))
          const pool=outputIndependent&&audit.independent&&independentComparisonPlan(measurement,analysis.durationMs,
            positions,searchWindows[0].durationSeconds,[...outputExclusions,...audit.windows.map(w=>({...w,label:'reserved-audit'}))])
          if(pool?.independent&&pool.windows.every(w=>w.durationSeconds===searchWindows[0].durationSeconds)){
            const result=await service.planContentTuningWindows(planningRequest,pool.windows)
            const {windows,sourceContent:descriptor,...evidence}=result
            if(windows&&evidence.strata&&descriptor){
              const initial={version:1,windows,auditPlan:orderIndependentAuditPlan(audit,size=>randomInt(size)),
                sourceContent:descriptor,contentSampling:{...evidence,candidateWindows:pool.windows,featureVersion:1,
                  axes:['luma-mean','luma-contrast','luma-temporal-difference'],probabilitySampling:true,inferenceTarget:'declared-finite-panel'}}
              candidate=freezeSamplingRevealOrder(initial,contract,size=>randomInt(size),'before-initial-scoring')
            }else contentSampling={status:'insufficient-source-features',probabilitySampling:false}
          }else contentSampling={status:'insufficient-disjoint-candidate-windows',probabilitySampling:false}
        }
        if(candidate){
          if(!await sourceUnchanged())throw new Error('Source changed before freezing content sampling plan')
          frozen=await modules.observationStore.recordSamplingPlan(key,candidate)
        }
      }
      if(frozen!==undefined){
        const plan=validateFrozenSamplingPlan(frozen,contract)
        samplingPlanKey=key
        searchWindows=plan.windows
        contentSampling=plan.contentSampling
        contentAuditPlan=plan.auditPlan
        contentPanelDescriptor=plan.sourceContent
      }
      trace?.('content-sampling',{...contentSampling,samplingPlanKey})
    } else if (modules.options.experiment?.sampling === 'content-aware') {
      // Reserve the independent audit before revealing any content features.
      contentAuditPlan = session?.auditPlan ?? independentComparisonPlan(measurement, analysis.durationMs,
        FINALIST_VALIDATION_POSITIONS, FINALIST_VALIDATION_WINDOW_SECONDS, searchWindows.map(w=>({...w,label:'native-tuning'})))
      const count=samplePositions.length
      // Three candidate slots per requested representative: bounded research
      // budget, not a fitted convergence threshold. Report actual feature cost.
      const positions=Array.from({length:3*count},(_,i)=>(i+.5)/(3*count))
      const pool=contentAuditPlan.independent && independentComparisonPlan(measurement,analysis.durationMs,
        positions,searchWindows[0].durationSeconds,contentAuditPlan.windows.map(w=>({...w,label:'reserved-audit'})))
      if (pool?.independent && pool.windows.every(w=>w.durationSeconds===searchWindows[0].durationSeconds)) {
        const result=await service.planContentTuningWindows(planningRequest,pool.windows)
        const {windows,sourceContent:descriptor,...evidence}=result
        contentPanelDescriptor=descriptor
        contentSampling={...evidence, candidateWindows:pool.windows, featureVersion:1,
          axes:['luma-mean','luma-contrast','luma-temporal-difference'], probabilitySampling:Boolean(windows&&evidence.strata),
          inferenceTarget:'declared-finite-panel'}
        if(windows)searchWindows=windows
      } else contentSampling={status:'insufficient-disjoint-candidate-windows',probabilitySampling:false}
      trace?.('content-sampling',contentSampling)
    }
    const needsSourceContent = !capture && !qualification && !calibrationPath &&
      (session ? session.requirePooledSeed && modules.options.experiment.sampling === 'native' : modules.options.solverKind === 'anchored-replacement-experimental')
    // The full finite source-feature panel has a different descriptor
    // contract from native sampling. Do not overwrite the comparison's
    // common native descriptor or borrow it for a stratified panel.
    let sourceContent = contentPanelDescriptor ?? (needsSourceContent ? session?.sourceContent : undefined)
    if (needsSourceContent && !sourceContent) {
      sourceContent = await service.describeSourceContent(planningRequest, searchWindows)
      if (session&&!contentSampling?.probabilitySampling) session.sourceContent = sourceContent
    }
    const samplingPlanWallMs = performance.now() - planningStarted
    if(sourceSizeProjection?.muxEvidence==='target-mux-overhead-unmeasured'||audioConversions?.length){
      // Reuse the canonical stream mapping builder: two target-container
      // packet-copy artifacts, with identical video scope, differ only in
      // the retained stream plan. No candidate encoding is duplicated.
      const probabilities=contentSampling?.probabilitySampling?contentSampling.strata.map(s=>s.inclusionProbability):searchWindows.map(()=>1)
      const remuxTemplate=(analysis,options={})=>modules.command.TranscodeCommandFactory.buildCommandTemplate(undefined,
        {optimizationMode:'remux_only',...options},analysis,outputExtension)
      const templates=[remuxTemplate({...analysis,audioTracks:[],subtitleTracks:[],embeddedArtwork:undefined}),
        remuxTemplate(analysis,{...(streamSelection?{streamSelection}:{}),...(audioConversions?.length?{audioConversions}:{})})]
      // Actual source mapping is the authority for retained stream identity.
      const timedStream=(stream,index=stream.index)=>({index,codecType:stream.codec_type,codecName:stream.codec_name,
        ...(stream.convertedAudio?{convertedAudio:true}:{})})
      const plannedTimedStreams=templates[1].flatMap((arg,index)=>{
        const mapped=arg==='-map'&&/^0:(\d+)$/.exec(templates[1][index+1]??'')
        if(!mapped)return []
        const stream=metadata.streams.find(row=>row.index===Number(mapped[1]))
        if(!stream)throw new Error('Target mux template has no mapped source stream')
        const conversion=audioConversions?.find(row=>row.sourceIndex===stream.index)
        return [{...stream,...(conversion?{codec_name:conversion.codec,convertedAudio:true}:{})}]
      }).map((stream,index)=>timedStream(stream,index))
      const artworkSignature=(stream,metrics,index=stream.index)=>{
        const identity=metrics.orderedRetainedPacketIdentities?.[stream.index]
        return {index,codecType:'artwork',codecName:stream.codec_name,packetCount:identity?.packetCount,
          bytes:identity?.bytes,contentSha256:identity?.contentSha256}
      }
      const plannedArtworkStreams=artworkIndexes.map((index,position)=>artworkSignature(
        metadata.streams.find(stream=>stream.index===index),sourcePacketMetrics,plannedTimedStreams.length+position))
      const key=optimStreamMeasurementKey([artworkIndexes.length?'target-mux-paired-projection-artwork-v1':'target-mux-paired-projection-v3',authoritativeSourceKey,measurementFingerprint,modules.ffprobe,
        outputExtension,templates,searchWindows,probabilities])
      const started=performance.now()
      const comparisonKey=optimStreamMeasurementKey(['comparison-target-mux-v1',sourceKey,key,localInput])
      const frozen=comparisonMux&&readFrozenComparisonEvidence(session.mux,comparisonKey)
      let failed=frozen?.failed
      let pairs=frozen ? frozen.pairs : await modules.observationStore.readMuxProjection(key)
      const reused=frozen ? frozen.reused : pairs!==undefined
      let projection,comparisonFailure
      const evaluatePairs=rows=>estimateIncrementalMuxOverhead(rows,analysis.durationMs/1000,
        witness=>{comparisonFailure=witness},plannedTimedStreams,plannedArtworkStreams)
      if(!frozen&&pairs===undefined){
        pairs=[]
        let muxScratch
        try{
          muxScratch=await mkdtemp(path.join(directory,'mux-accounting-'))
          for(const [index,window] of searchWindows.entries()){
            const clips=[]
            for(const [arm,template] of templates.entries()){
              const file=path.join(muxScratch,'clip-'+index+'-'+arm+outputExtension)
              const args=template.map(arg=>arg==='<input>'?sourcePath:arg==='<output>'?file:arg)
              args.splice(args.indexOf('-i'),0,'-ss',String(window.startSeconds))
              args.splice(args.length-1,0,'-t',String(window.durationSeconds))
              await runner.run(modules.ffmpeg,args,signal)
              const timing=await readProbeMetadata(measurement,modules.ffprobe,
                ['-v','error',...localInput,'-show_entries','stream=index,codec_type,codec_name,start_pts,time_base:stream_disposition=attached_pic','-of','json',file],signal)
              const video=selectStandalonePrimaryVideo(timing.streams)
              const artwork=timing.streams.filter(row=>row.codec_type==='video'&&row.disposition?.attached_pic===1)
              const metrics=await modules.packetScanner.scanFFprobePacketMetrics(modules.ffprobe,file,{signal,inputArgs:localInput,
                orderedVideoStreamIndex:video?.index,...(artwork.length?{orderedRetainedStreamIndexes:artwork.map(row=>row.index)}:{})})
              clips.push({bytes:Number((await stat(file,{bigint:true})).size),streamBytes:metrics.streamBytes,
                incompleteStreamIndexes:metrics.incompleteStreamIndexes??[],videoDurationTicks:metrics.streamDurationTicks?.[video?.index],
                videoStartTicks:video?.start_pts,videoTimeBase:video?.time_base,orderedVideoPacketIdentity:metrics.orderedVideoPacketIdentity,
                timedStreams:timing.streams?.filter(row=>['video','audio','subtitle'].includes(row.codec_type)&&!(row.codec_type==='video'&&row.disposition?.attached_pic===1))
                  .map((row,index)=>timedStream({...row,...(plannedTimedStreams[index]?.convertedAudio?{convertedAudio:true}:{})})),
                ...(artworkIndexes.length?{artworkStreams:artwork.map(row=>artworkSignature(row,metrics))}:{})})
            }
            pairs.push({durationSeconds:window.durationSeconds,inclusionProbability:probabilities[index],plannedTimedStreams,
              ...(artworkIndexes.length?{plannedArtworkStreams}:{}),
              videoOnly:clips[0],withRetained:clips[1]})
          }
        }catch(error){
          terminationUnconfirmed ||= error instanceof measurement.OptimStreamTerminationError
          if(audioConversions?.length)throw error
          if(terminationUnconfirmed||signal.aborted||!(error instanceof measurement.MediaProcessExitError)||error.code===null||
            /no space left|disk quota|permission denied|input\/output error|failed to allocate|out of memory/i.test(error.stderr)||
            !/codec.*not (?:currently )?supported|could not find tag for codec|tag .* incompatible|unsupported codec|subtitle codec.*not supported/i.test(error.stderr))throw error
          failed='target-mux-incompatible-stream'
        }finally{if(muxScratch&&!terminationUnconfirmed)await cleanMeasurementDirectory(muxScratch)}
        if(failed){
          pairs=undefined
        }else {
          projection=evaluatePairs(pairs)
          if(projection){
            if(!await sourceUnchanged())throw new Error('Source changed during target mux measurement')
            const recorded=await modules.observationStore.recordMuxProjection(key,pairs)
            // Concurrent insertion can return a different canonical winner.
            // Revalidate only when the returned evidence actually differs.
            if(JSON.stringify(recorded)!==JSON.stringify(pairs)){
              projection=evaluatePairs(recorded)
              if(!projection)throw new Error('Invalid stored target mux projection')
            }
            pairs=recorded
          }
        }
      }else if(!failed)projection=evaluatePairs(pairs)
      if(comparisonMux) session.mux ??= freezeComparisonEvidence(comparisonKey, { reused, ...(failed ? { failed } : {}), ...(pairs ? { pairs } : {}) })
      if(reused&&!projection)throw new Error('Invalid stored target mux projection')
      sourceSizeProjection = resolveTargetMuxPacketBudget(sourceSizeProjection, projection, analysis.durationMs, failed, comparisonFailure)
      if(projection&&audioConversions?.length){
        const sourceConvertedBytes=audioConversions.reduce((sum,conversion)=>sum+(sourcePacketMetrics.streamBytes[conversion.sourceIndex]??0),0)
        sourceSizeProjection.retainedPayloadBytes+=Math.ceil(projection.convertedAudioBytesPerSecond*analysis.durationMs/1000)-sourceConvertedBytes
        if(sourceSizeProjection.retainedPayloadBytes<0)throw new Error('Converted audio packet accounting is negative')
        sourceSizeProjection.convertedAudioBytesPerSecond=projection.convertedAudioBytesPerSecond
        sourceSizeProjection.effectiveRetainedBytesPerSecond=(sourceSizeProjection.retainedPayloadBytes+projection.additionalMuxAllowanceBytes)*1000/analysis.durationMs
      }
      progress?.('target-mux-projection',{...sourceSizeProjection,reused,wallMs:performance.now()-started})
      retainedBytesPerSecond = sourceSizeProjection.effectiveRetainedBytesPerSecond
      retainedRateEvidence = sourceSizeProjection.retainedRateEvidence ?? sourceSizeProjection.status
      maximumOutputBytesPerSecond = projectedVideoRateCeiling(Number(input.size), analysis.durationMs,
        retainedBytesPerSecond, modules.options.videoRateCeiling)
      if(contextPacketAccounting&&projection)contextTargetMuxReceipt={key,fingerprint:freezeComparisonEvidence(key,pairs).digest,reused}
      if(comparisonMux) matchedMuxPreflightMs.targetMux=performance.now()-started
      trace?.('target-mux-projection',{...sourceSizeProjection,reused,wallMs:performance.now()-started})
    }
    const contextMuxEvidence=contextPacketAccounting?{
      packet:contextPacketReceipt??null,targetMux:contextTargetMuxReceipt??null,
      fieldBasis:retainedRateEvidence,retainedBytesPerSecond:retainedBytesPerSecond??null,
      maximumVideoBytesPerSecond:maximumOutputBytesPerSecond??null,projection:sourceSizeProjection??null,
      fingerprint:optimStreamMeasurementKey(['context-mux-v1',sourceKey,authoritativeSourceKey,
        measurementFingerprint,modules.ffprobe,outputExtension,contextPacketReceipt?.fingerprint??null,
        contextTargetMuxReceipt?.fingerprint??null,sourceSizeProjection??null,retainedRateEvidence,
        maximumOutputBytesPerSecond??null]),
    }:undefined
    const matchedMuxEvidence = comparisonMux ? { packet: session.packet ?? null, mux: session.mux ?? null,
      projectionKey: optimStreamMeasurementKey([sourceKey,authoritativeSourceKey,measurementFingerprint,modules.ffprobe,
        outputExtension,localInput,retainedStreams.map(r=>[r.index,r.codec_type]),searchWindows,session.auditPlan?.windows??null,sourceSizeProjection??null,
        retainedRateEvidence,retainedBytesPerSecond??null,maximumOutputBytesPerSecond??null]) } : undefined
    if (matchedMuxEvidence) {
      if (session.projectionKey && session.projectionKey !== matchedMuxEvidence.projectionKey)
        throw new Error('Matched comparison whole-file projection changed')
      session.projectionKey = matchedMuxEvidence.projectionKey
    }
    const controlWindow = searchWindows[0]
    const smokeControl = (point, requestSignal) => {
      const options = optionsFor(point)
      const verify = () => service.verifyEncoderFrameProduction(point,
        modules.command.TranscodeCommandFactory.buildMeasuredAdmissionTemplate({...options,streamSelection:undefined}, analysis),
        sourcePath, controlWindow, requestSignal)
      return measurementStageScheduler.run(point.gpuId, requestSignal, verify)
    }
    const families = Map.groupBy(catalogue, policy.candidateFamilyKey)
    const commandFor = row => {
      const options = optionsFor(row)
      return modules.command.TranscodeCommandFactory.buildMeasuredCandidateTemplate(options, analysis, outputExtension)
    }
    const observableCandidate = candidate => {
      const evidence = { ...candidate }
      delete evidence.samplePaths
      return evidence
    }
    if (modules.options.qsvDiagnostic) {
      const { point: requested, startSeconds, durationSeconds } = modules.options.qsvDiagnostic
      const [point] = resolveBenchmarkCapturePoints(policy, catalogue, [requested], nativeBitDepth)
      if (metricBasis?.domain !== 'sdr' || startSeconds + durationSeconds > analysis.durationMs / 1000)
        throw new Error('QSV diagnostic requires an in-bounds SDR sample window')
      const diagnosticSignal = AbortSignal.timeout(searchBudgetMs)
      const windows = [{ startSeconds, durationSeconds }]
      const preparation = { samples: [] }
      const arms = []
      for (const softwareDecode of [false, true]) {
        diagnosticSignal.throwIfAborted()
        const route = softwareDecode ? 'software-decode-upload' : 'qsv-hardware-decode'
        const template = modules.command.TranscodeCommandFactory.buildMeasuredCandidateTemplate(
          { ...optionsFor(point), qsvDiagnosticSoftwareDecode: softwareDecode }, analysis, outputExtension)
        const decoded = [], samples = []
        const started = performance.now()
        trace?.('qsv-diagnostic-start', { route, point, windows, template })
        const result = await service.measure({
          metricMode: 'automatic', sourceSha256: sourceKey, sourcePreparation: preparation,
          inputPath: sourcePath, outputDirectory: directory, outputExtension, durationMs: analysis.durationMs,
          signal: diagnosticSignal, retainSamples: false, samplePositions: [.5], sampleDurationSeconds: durationSeconds,
          sampleWindows: windows, allowSdrBitDepthChange: true, candidates: [{ ...point, ffmpegArgs: template }],
          onSampleSoftwareDecode: receipt => decoded.push(receipt),
          onSampleScored: ({ sampleIndex, outputBytes, vmafScores, cambiScores, encodingDurationMs, grainDiagnostic }) =>
            samples.push({ sampleIndex, outputBytes, vmafScores, cambiScores, encodingDurationMs, grainDiagnostic }),
        })
        const candidates = result.candidates.map(observableCandidate)
        const arm = { route, template, samples, candidates, decoded, wallMs: performance.now() - started }
        arms.push(arm)
        trace?.('qsv-diagnostic-result', arm)
      }
      if (!await sourceUnchanged()) throw new Error('The input changed during QSV diagnosis')
      return { evidenceKind: 'qsv-decode-route-diagnostic', sourceIdentity, point, windows, measurementFingerprint,
        metricBasis, capabilityFingerprint: fingerprint, referenceRoute: 'direct-source', arms,
        qualityAcceptance: { evaluated: false }, publicationQualified: false }
    }
    const traceScores = (phase, point, result, wallMs, dispatchWallMs, forecastPair) => {
      trace?.('probe-result', { phase, point, probeWallMs: wallMs, dispatchWallMs,
        ...(result.tuningWindowEvidence?{tuningWindowEvidence:result.tuningWindowEvidence}:{}),scores: result.candidates.map(candidate => compactTraceCandidate(observableCandidate(candidate))), savingsRejections: result.sampledSavingsRejections ?? [],
        ...(forecastPair ? { forecastPair } : {}) })
    }
    const validateReviewPlayback = async (filePath, phase, requestSignal, targetCodec, record = () => {}) => {
      try {
        await runner.run(modules.ffmpeg, ['-v', 'error', '-xerror', '-threads', '1', '-i', filePath, '-map', '0:V:0', '-f', 'null', '-'], requestSignal)
        record('passed')
      } catch (error) {
        if (!measurement.isMediaDecodeFailure(error)) throw error
        record('failed')
        return ['Sample failed software decode: ' + error.stderr.trim()]
      }
      if (reviewDirectory || modules.options.previewSampleIndex!==undefined) {
        const sampleMetadata = await readProbeMetadata(measurement, modules.ffprobe,
          ['-v', 'error', ...localInput, '-show_format', '-show_streams', '-of', 'json', filePath], requestSignal)
        const sampleAnalysis = modules.parser.parseFFprobeOutput(filePath, sampleMetadata)
        try { modules.verify.verifyPlannedVideo(sampleAnalysis, { optimizationMode: 'transcode', targetCodec }) }
        catch (error) { return [error.message] }
      }
      if (reviewDirectory) {
        const before = await lstat(filePath, { bigint: true })
        const identity = await hashOptimStreamSourceIdentity(filePath, before, requestSignal)
        const blockers = await reviewEvent('review-validate-sample', { phase, samplePath: filePath, sha256: identity.sha256 })
        requestSignal?.throwIfAborted()
        if (!sameOptimStreamSourceStat(before, await lstat(filePath, { bigint: true })))
          throw new Error('Review sample changed during application playback validation')
        return blockers ?? []
      }
      return []
    }
    const softwareDecodeByProbe = []
    const newlyRecordedTuningBindings = new Set()
    const strictTuningWindowEligible=()=>!selection&&stagingDiscovery&&!modules.options.parallelSearch&&
      (!concurrentProbes||automaticPipeline)&&sourceIdentity.kind==='filesystem-v1'&&
      canPersistComparisonTuning(measurementKey,comparisonMux)
    const measureRows = async (rows, { positions, durationSeconds, preparation, requestSignal, localTimeout, maximumSampleRate, onSourcePrepared, phase = 'tuning', sampleWindows, onFidelityFrames, onScoredSample, contextDirectory, prepareOnly, pauseAfterFreshWindow, reassembleOnly, frozenSlot, reuseWindowReceipts=false }) => {
      // Local search and audit both submit a single coordinate and visit its windows in planner order.
      const windows = sampleWindows ?? (phase === 'tuning' ? searchWindows :
        measurement.planMeasuredSampleWindows(analysis.durationMs, positions, durationSeconds))
      const checks = [],stageTimings=[]
      const panelSamples=[]
      const weightedPanel=phase==='tuning'&&frozenSlot===undefined&&contentSampling?.probabilitySampling===true
      const retainReview = Boolean(reviewDirectory && phase === 'tuning')
      const keepSamples=Boolean(retainReview||contextDirectory)
      const tuningWindowAuthority=(phase==='tuning'||phase==='refinement'&&reuseWindowReceipts)&&!keepSamples&&rows.length===1&&strictTuningWindowEligible()
        ?createTuningWindowReceiptAuthority({sourceKey,windows,slots:frozenSlot!==undefined?[frozenSlot]:phase==='tuning'&&samplingPlanKey?
          contentSampling.strata.map(row=>row.selected):windows.map((_,index)=>index),scopeForWindows,timingMode,
          observationStore:modules.observationStore,sourceUnchanged,newlyRecordedBindings:newlyRecordedTuningBindings,
          ...(weightedPanel&&strictWindowCosts&&screeningEnabled?{screeningBound,panelSample,panelSupport}:{})}):undefined
      // Each concurrent request owns its sample and control-log paths.
      // Reference clips remain shared and independently managed.
      const probeDirectory = concurrentProbes ? await mkdtemp(path.join(directory,'probe-')) : undefined
      let preserveProbeDirectory=false
      try {
        const selectedPanelQuality=tuningWindowAuthority&&weightedPanel&&samplingPlanKey&&stagingDiscovery&&!selection
          ?{inclusionProbabilities:contentSampling.strata.map(row=>row.inclusionProbability),gates:selectedPanelGates}:undefined
        const result = await service.measure({
          metricMode, referenceFilter, sourceSha256: sourceKey, stageScheduler: measurementStageScheduler,
          ...(tuningWindowAuthority?{tuningWindows:{...tuningWindowAuthority,...(selectedPanelQuality?{selectedPanelQuality}:{}),...(pauseAfterFreshWindow?{pauseAfterFreshWindow:true}:{}),...(reassembleOnly?{reassembleOnly:true}:{})}}:{}),
          ...(prepareOnly?{prepareOnly:true}:{}),
          onStageTiming: receipt => { stageTimings.push(receipt); trace?.('stage-timing',{phase,...(rows.length?{point:policy.candidateEncodingKey(rows[0])}:{}),...receipt}) },
          inputPath: sourcePath, outputDirectory: contextDirectory??(retainReview ? reviewDirectory : reviewDirectory ? path.join(reviewDirectory, 'audit') : probeDirectory ?? directory), durationMs: analysis.durationMs,
          outputExtension, sourcePreparation: preparation, referenceClips, signal: requestSignal,
          previouslyMeasuredSamples: retainReview ? resumedPartialSamples.get(policy.candidateEncodingKey(rows[0])) : undefined,
          onSourcePrepared: async evidence => {
            trace?.('source-preparation', { phase, identity: evidence.identity, samples: evidence.samples.length })
            await onSourcePrepared?.(evidence)
            if (retainReview) await reviewEvent('review-source-prepared', { preparation: evidence })
          },
          onSampleMeasured: retainReview ? async sample => {
            const artifact = await lstat(sample.samplePath, { bigint: true })
            if (!artifact.isFile() || artifact.size !== BigInt(sample.outputBytes) || path.dirname(sample.samplePath) !== reviewDirectory)
              throw new Error('Review sample artifact differs from its measured receipt')
            const identity = await hashOptimStreamSourceIdentity(sample.samplePath, artifact, requestSignal)
            if (!await sourceUnchanged()) throw new Error('Source changed before review sample checkpoint')
            await reviewEvent('review-sample-scored', { sample, sha256: identity.sha256 })
            reviewSampleCount++
          } : undefined,
          onProgress: (trace || reviewDirectory || progress) ? async stage => {
            progress?.(phase + ': ' + stage)
            trace?.('probe-stage', { phase, ...(rows.length?{point:policy.candidateEncodingKey(rows[0])}:{}), stage })
            if (reviewDirectory) await reviewEvent('review-progress', { phase, stage })
          } : undefined,
          allowSdrBitDepthChange: metricBasis?.domain === 'sdr',
          captureQualityWindows: phase === 'audit',
          captureFidelityFrames: Boolean(onFidelityFrames),
          onTuningWindowRightCensored: tuningWindowAuthority ? async receipt => {
            const reason = parentSignal?.aborted ? undefined : localTimeout?.aborted && requestSignal?.reason===localTimeout.reason ? 'local-action-expiry' : searchSignal.aborted && requestSignal?.reason===searchSignal.reason ? 'global-deadline' : undefined
            if (!reason) return
            const receiptIdentity=await tuningWindowAuthority.recordRightCensored({...receipt,reason})
            if (strictWindowCosts && rows.length === 1) {
              const key=policy.candidateEncodingKey(rows[0]), state=censoredWindowCosts.get(key)??{point:rows[0],rows:new Map()}
              const prior=state.rows.get(receiptIdentity); if(!prior||receipt.elapsedMs>prior.elapsedMs) state.rows.set(receiptIdentity,{...receipt,receiptIdentity})
              censoredWindowCosts.set(key,state)
            }
          } : undefined,
          onSampleScored: (trace || onFidelityFrames || onScoredSample || weightedPanel) ? sample => {
            onScoredSample?.(sample, windows[sample.sampleIndex])
            if(weightedPanel)panelSamples[sample.sampleIndex]=sample
            if (onFidelityFrames && sample.fidelityReference && !sample.screeningOnly) {
              const scores = grainPolicy === 'remove' ? sample.vmafScores : sample.structuralVmafScores
              if (scores) onFidelityFrames(sample.sampleIndex, { ...windows[sample.sampleIndex], ...sample.fidelityReference, scores })
            }
            if (!trace) return
            const { sampleIndex, metricBasis, outputBytes, encodingDurationMs, screeningOnly, vmafScores, cambiScores,
              sourceSelfVmaf, sourceCambiMean, grainDiagnostic } = sample
            const scoreSummary = measurement.summarizeFrameScores(vmafScores, cambiScores)
            trace('sample-scores', { phase, point: policy.candidateEncodingKey(rows[0]), sampleIndex, window: windows[sampleIndex],
              model: metricBasis?.model, outputBytes, encodingDurationMs, screeningOnly, frames: vmafScores.length,
              ...(tuningWindowAuthority?.wasReused(sampleIndex)?{reused:true}:{}), ...scoreSummary, sourceSelfVmaf, sourceCambiMean,
              ...(grainDiagnostic?.structural ? { structural: grainDiagnostic.structural } : {}) })
          } : undefined,
          samplePositions: positions, sampleDurationSeconds: durationSeconds, sampleWindows: windows, qualityProfile, retainSamples: keepSamples,
          maximumSampleOutputBytesPerSecond: keepSamples || weightedPanel || frozenSlot!==undefined ? undefined : sampleCutoff(maximumSampleRate),
          candidates: rows.map(row => ({ ...row, ffmpegArgs: commandFor(row) })),
          onSampleSoftwareDecode: ({ sampleIndex, status, wallMs, reused }) => {
            const window = windows[sampleIndex]
            if (window) checks.push({ status, wallMs, plannedSampleSeconds: window.durationSeconds, mode: 'combined-inspection',...(reused?{reused:true}:{}) })
          },
          /* Retained artifacts use separate validation; the combined path
           * is deliberately restricted to fresh ephemeral samples. */
          ...(capture || reviewDirectory || contextDirectory ? { onSampleSoftwareDecode: undefined, async validateSample(filePath) {
            const started = performance.now()
            const record = status => {
              const window = windows[checks.length]
              if (window) checks.push({ status, wallMs: performance.now() - started, plannedSampleSeconds: window.durationSeconds })
            }
            const reused = retainReview && resumedPartialSamples.get(policy.candidateEncodingKey(rows[0]))?.some(sample => sample.samplePath === filePath)
            return validateReviewPlayback(filePath, reused ? 'resume' : phase, requestSignal, codecOf(rows[0]), record)
          } } : {}),
        })
        if (metricBasis && !policy.sameOptimizationMetricContract(metricBasis, result.metricBasis)) {
          throw new Error('Decoded sample measurement basis differs from the expected scoring route')
        }
        const weightedEvidence=weightedPanel&&result.candidates.length===1&&panelSamples.length===windows.length
          ?measurement.summarizeStratifiedPanel(panelSamples,contentSampling.strata.map(row=>row.inclusionProbability),
            samplingPlanKey?{candidateWindows:contentSampling.candidateWindows,selected:contentSampling.strata.map(row=>row.selected),
              windows,complete:result.candidates[0].incompleteMeasurement===false}:undefined):undefined
        const tuningWindowEvidence=tuningWindowAuthority?.summary()
        if(tuningWindowEvidence&&result.candidates.some(row=>policy.isComparableOptimStreamObservation(row))&&
          tuningWindowEvidence.recordedSlots!==tuningWindowEvidence.plannedSlots)
          throw new Error('Complete ordinary tuning lacks strict durable window receipts')
        // Use one observation representation for live decisions, traces and
        // durable receipts. Never persist an unweighted substitute.
        return {...result,stageTimings,...(tuningWindowEvidence?{tuningWindowEvidence,...(weightedEvidence?{frozenPrefixSamples:panelSamples}:{})}:{}),candidates:weightedPanel?result.candidates.map(row=>({
          ...row,stratifiedPanelEvidence:weightedEvidence??null
        })):result.candidates}
      } catch(error) {
        if(error instanceof measurement.OptimStreamTerminationError){
          preserveProbeDirectory=true
          terminationUnconfirmed=true
        }
        throw error
      } finally {
        // Same-run writes remain economically eligible even if a later
        // interleaved action reads their durable receipt. Only pre-execution
        // store hydration is historical reuse for timing attribution.
        const reusedSlots=tuningWindowAuthority?.summary().externallyReusedSlots??0
        if(phase==='tuning'&&reusedSlots>0)resumedTuningKeys.set(policy.candidateEncodingKey(rows[0]),reusedSlots)
        if(probeDirectory&&!preserveProbeDirectory)await cleanMeasurementDirectory(probeDirectory)
        if (checks.length) {
          const { encoder, preset, quality, gpuId, measuredRateControlMode, measuredTargetRateKbps, measuredBitDepth } = rows[0]
          softwareDecodeByProbe.push({ phase, candidate: { encoder, preset, quality, gpuId, measuredRateControlMode, measuredTargetRateKbps, measuredBitDepth },
            windows: checks, ...summarizeSoftwareDecodeChecks(checks) })
        }
      }
    }
    const measured = []
    const sampledSavingsRejections = []
    const timingMode = reviewDirectory ? 'desktop-review' : concurrentProbes ? automaticPipeline?'parallel-source-adaptive-pipeline-v1':'parallel-source-adaptive-score-v2' : modules.deviceScheduler ? modules.deviceScheduler.scoreCapacity === 2 ? 'parallel-stages-score2-v1' : 'parallel-stages-v1' : 'isolated'
    const evidenceTimingMode=selection?.qualificationTimingMode??timingMode
    const outputQualityBinding=calibratedOutputQualityBinding({
      measurementVersion:policy.MEASUREMENT_VERSION,searchVersion:policy.OPTIMIZATION_SEARCH_VERSION,
      qualificationTimingMode:evidenceTimingMode,capabilityFingerprint:fingerprint,measurementFingerprint,grainPolicy,qualityProfile,
      outputContainer:outputExtension.slice(1),samplePositions,sampleDurationSeconds
    },metricBasis)
    const measurementCache = { status: 'disabled', reused: 0, reusedWithoutCompatibleTiming: 0, saved: 0 }
    let measurementKey, warmSource, sizeRejectionSource
    let warmStarts = []
    let transferHistory = []
    let marginalUtilityScope, marginalUtilityHistory = []
    const baseScopeForWindows = (windows, purpose = 'tuning', identity = sourceKey) => optimStreamMeasurementScope({
      sourceSha256: identity, measurementVersion: policy.MEASUREMENT_VERSION,
      capabilityFingerprint: fingerprint, measurementFingerprint, metricBasis, windows,
      outputExtension, grainPolicy, referenceFilter, purpose,
    })
    const selectionIntent=streamSelection||audioConversions?.length?{
      ...(streamSelection?{streamSelection}:{}),...(audioConversions?.length?{audioConversions}:{})}:undefined
    const scopeForWindows=(windows,purpose='tuning',identity=sourceKey)=>{
      const scope=baseScopeForWindows(windows,purpose,identity)
      return selectionIntent?optimStreamMeasurementKey(['stream-selection-scope-v1',scope,selectionIntent]):scope
    }
    const nativeMeasurementScope = scopeForWindows(searchWindows,modules.options.jointPanelCapture?'joint-panel-tuning':'tuning')
    const weightedSampling = contentSampling?.probabilitySampling === true
    const measurementScope = weightedSampling ? weightedTuningMeasurementScope(nativeMeasurementScope,contentSampling) : nativeMeasurementScope
    // Qualification requires exact pinned observations, not access to the discovery cache.
    const canBindQualifiedObservations = Boolean(modules.observationStore && measurementScope &&
      sourceIdentity.kind === 'filesystem-v1')
    const catalogueDigest=adaptiveCatalogueDigest(catalogue)
    const jointDecisionScope = optimStreamMeasurementKey(['joint-decision-shadow-v29-output-feedback',policy.MEASUREMENT_VERSION,
      policy.OPTIMIZATION_SEARCH_VERSION,fingerprint,measurementFingerprint,metricBasis,outputExtension,grainPolicy,
      timingMode,catalogueDigest,samplePositions,sampleDurationSeconds,
      ...(modules.options.solverKind==='anchored-replacement-experimental'?['branching-context-policy-v1']:[]),
      ...(weightedSampling?[samplingPlanKey?'frozen-stratified-content-panel-v1':'research-stratified-content-panel-v1']:[])])
    const fullFilePolicyScope=fullFileCalibrationPolicyScope({jointDecisionScope,
      muxEvidence:sourceSizeProjection?.muxEvidence??((packetAccounting||comparisonMux||contextPacketAccounting)?'packet-budget-unavailable-or-video-only':'legacy-stream-metadata'),
      encoderPolicy,targetCodec:modules.options.targetCodec,qualityProfile,videoRateCeiling:modules.options.videoRateCeiling})
    const referenceRun=Boolean(modules.options.fullFileReferenceCapture||modules.options.fullFileReference)
    // Calibration artifacts are research/reference inputs. Ordinary discovery
    // must remain title-local and continue through audited staging.
    const calibrationResearchMode=referenceRun||modules.options.jointReference||modules.options.jointPanelCapture||
      experimentalMeasurement||session||capture||modules.options.anchoredSearch
    const anchoredSolver = modules.options.solverKind === 'anchored-replacement-experimental' && !capture
    const stagingDiscovery=anchoredSolver&&!calibrationResearchMode&&!modules.options.jointCalibrationShadow
    const registeredCohort=stagingDiscovery&&!selection&&modules.observationStore?
      await modules.observationStore.readFullFileCalibrationPlan(fullFilePolicyScope):undefined
    const cohortPlan=registeredCohort?.plan
    const cohortAssigned=cohortPlan?[...cohortPlan.training,...cohortPlan.calibration,...cohortPlan.validation]:[]
    const cohortGroups=cohortPlan?.independentTitleGroups
    const assignedGroups=new Set(cohortAssigned.map(key=>cohortGroups?.[key]))
    const timingCohortIdentity=registeredCohort?.state==='collecting'&&cohortPlan.seedPolicy==='cache'&&cohortAssigned.includes(sourceKey)&&
      cohortGroups&&assignedGroups.size===cohortAssigned.length&&!assignedGroups.has(undefined)&&
      cohortPlan.priorEvidence.sourceKeys.every(key=>cohortGroups[key]&&!assignedGroups.has(cohortGroups[key]))&&
      await modules.observationStore.trainingPriorFingerprint(cohortPlan.priorEvidence.sourceKeys)===cohortPlan.priorEvidence.fingerprint?
      tuningQualificationCohortIdentity(registeredCohort):undefined
    let qualifiedSearchCalibration
    if(registeredCohort?.state==='installed'){
      const receipt=await modules.observationStore.readActiveFullFileCalibration(fullFilePolicyScope)
      const prepared=prepareRegisteredSearchCalibration(receipt,registeredCohort,sourceKey)
      if(prepared.status==='available'&&prepared.seedPolicy==='cache'&&await modules.observationStore.trainingPriorFingerprint(prepared.priorEvidence.sourceKeys)===prepared.priorEvidence.fingerprint)
        qualifiedSearchCalibration=prepared
      trace?.('registered-search-calibration',{status:qualifiedSearchCalibration?'available':'unavailable',reason:prepared.reason??(!qualifiedSearchCalibration?(prepared.seedPolicy!=='cache'?'ordinary-cache-policy-mismatch':'training-prior-changed'):undefined)})
    }
    const sizeAuthorityBlock=ordinaryStagingSizeAuthorityBlock(stagingDiscovery,selection,maximumOutputBytesPerSecond)
    const spaceSaverProjection=(stagingDiscovery&&!selection||selection?.recommendationTier==='space-saver')&&
      modules.options.videoRateCeiling===undefined&&(sourceSizeProjection?.status==='observed-packet-budget'||retainedStreams.length===0&&retainedBytesPerSecond===0)
      ?{sourceBytes:Number(input.size),durationSeconds:analysis.durationMs/1000,retainedBytesPerSecond}:undefined
    const selectedPanelGates=[policy.optimStreamRecommendationPrimaryGate(qualityProfile),
      ...(spaceSaverProjection?[policy.optimStreamSpaceSaverAdmission(qualityProfile,spaceSaverProjection.sourceBytes)?.qualityGate].filter(Boolean):[])]
    const effectiveStateFor=row=>{
      const key=policy.candidateEncodingKey(row)
      const origin=measured.find(tuning=>policy.candidateEncodingKey(tuning)===key)
      return origin&&fidelityProgress.read(origin,probeWallMsByCandidate.get(key))
    }
    const recommendationTier=row=>policy.optimStreamRecommendationTier(row,qualityProfile,maximumOutputBytesPerSecond,spaceSaverProjection,
      effectiveStateFor(row)?.row)
    // Acquisition classification is evaluated on the actual/scenario row. The
    // predecessor-aware classifier remains authoritative for audit approval.
    const acquisitionTier=row=>policy.optimStreamRecommendationTier(row,qualityProfile,maximumOutputBytesPerSecond,spaceSaverProjection)
    const highAdmission=row=>policy.optimStreamRecommendationTier(row,qualityProfile,maximumOutputBytesPerSecond,undefined,
      effectiveStateFor(row)?.row)==='high'
    const pairedTier=(row,tuning)=>tuning?policy.optimStreamRecommendationTier(row,qualityProfile,maximumOutputBytesPerSecond,spaceSaverProjection,tuning):undefined
    const linkedOutputRejections=[]
    const auditTier=row=>{
      const tuning=effectiveStateFor(row)?.row
      const tier=pairedTier(row,tuning)
      if(tier&&stagingDiscovery&&!selection&&row.sampleResponseFingerprint&&tuning?.sampleResponseFingerprint&&linkedOutputRejections.length&&exactRejectedOutput(
        policy,row,selectionBinding(row,tuning,qualityProfile,{scope:fullFilePolicyScope,qualification:'audited-staging-recommendation'}),
        currentFinalOutputPlan(),linkedOutputRejections))return undefined
      return tier
    }
    const auditAdmission=row=>auditTier(row)!==undefined
    const declaredReferenceSeedPolicy=qualifiedSearchCalibration?.seedPolicy??modules.options.referenceSeedPolicy??modules.options.fullFileReference?.referenceSeedPolicy??'cold'
    if(referenceRun&&!['cold','cache'].includes(declaredReferenceSeedPolicy))throw new Error('Invalid reference seed policy')
    const freshReference=referenceRun&&declaredReferenceSeedPolicy==='cold'
    const calibrationFile=process.env.OPTIMSTREAM_FULL_FILE_CALIBRATION
    let configuredFullFileCalibration
    if(calibrationResearchMode&&!selection&&modules.options.solverKind==='anchored-replacement-experimental'&&
      sourceIdentity.kind==='filesystem-v1'){
      if(calibrationFile){
        if(!path.isAbsolute(calibrationFile))throw new Error('OPTIMSTREAM_FULL_FILE_CALIBRATION requires an absolute local path')
        const info=await lstat(calibrationFile)
        if(!info.isFile()||info.size>64*1024*1024)throw new Error('Invalid local full-file calibration artifact')
        configuredFullFileCalibration=JSON.parse(await readFile(calibrationFile,'utf8'))
      }
    }
    const trainingSources=qualifiedSearchCalibration?.priorEvidence.sourceKeys??(timingCohortIdentity?cohortPlan.priorEvidence.sourceKeys:undefined)??(referenceRun?canonicalPriorSourceKeys(modules.options.referencePriorSources??
      modules.options.fullFileReference?.referencePriorEvidence?.sourceKeys??[]):
      configuredFullFileCalibration?.priorEvidence?canonicalPriorSourceKeys(configuredFullFileCalibration.priorEvidence.sourceKeys):undefined)
    if(referenceRun&&trainingSources.includes(sourceKey))throw new Error('Reference title belongs to training prior corpus')
    const referencePriorEvidence=trainingSources===undefined?undefined:{contract:'training-prior-corpus-v1',sourceKeys:trainingSources,
      fingerprint:await modules.observationStore.trainingPriorFingerprint(trainingSources)}
    const reviewEvent = (event, details) => modules.options.reviewEvent({
      protocolVersion, event, sourceIdentity, measurementScope, measurementVersion: policy.MEASUREMENT_VERSION,
      searchVersion: policy.OPTIMIZATION_SEARCH_VERSION, directory: reviewDirectory, ...details,
    })
    if (reviewDirectory) await reviewEvent('review-started', { windows: searchWindows })
    if (session) {
      const catalogueKey = optimStreamMeasurementKey(catalogue)
      session.catalogueKey ??= catalogueKey
      if (session.catalogueKey !== catalogueKey) throw new Error('Solver comparison candidate catalogue changed')
      if (modules.options.experiment.sampling === 'native') {
        session.nativeScope ??= measurementScope
        if (measurementScope !== session.nativeScope) throw new Error('Native solver measurement scope changed')
      }
    }
    // Compatible cached metrics may seed search and posterior reuse. Finalist
    // selection still requires the independent validation panel below, so a
    // reused observation never approves a published output by itself.
    const nativeComparison = session && modules.options.experiment.sampling === 'native' && !session.cold
    // The ordinary native route uses the same source-bound measurement store
    // for configured scorers. Their executable/backend/model fingerprint is
    // already part of both exact and cross-title compatibility identities.
    if (usesMeasurementObservationScope(capture, experimentalMeasurement, nativeComparison) && modules.observationStore) {
      trace?.('preflight', { stage: 'measurement-cache-identity' })
      try {
        if (!await sourceUnchanged()) throw new Error('source changed after identity resolution')
        // Keep the source-rate baseline independent of the job's retained-stream cap.
        // Denoised size proofs have their own scope and are not preserve-grain priors.
        sizeRejectionSource = modules.optimStreamWarmSource(authoritativeSourceKey, analysis.video,
          [policy.MEASUREMENT_VERSION, fingerprint, measurementFingerprint, metricBasis, outputExtension,
            ...(grainPolicy === 'remove' ? [grainPolicy, referenceFilter] : []),
            ...(weightedSampling ? ['stratified-content-panel-v1'] : [])],
          Number(input.size) * 1000 / analysis.durationMs, sourceContent)
        warmSource = !modules.options.jointPanelCapture ? sizeRejectionSource : undefined
        measurementKey = comparisonMux ? scopeForWindows(searchWindows, 'tuning', authoritativeSourceKey) : measurementScope
        measurementCache.status = 'ready'
      } catch (error) {
        throw new Error('Could not establish OptimStream measurement identity: ' + error.message, { cause: error })
      }
    }
    let searchTimedOut = false
    const probeWallMsByCandidate = new Map()
    const costWindowSlots=samplingPlanKey?contentSampling.strata.map(row=>row.selected):searchWindows.map((_,index)=>index)
    const strictWindowCosts=strictTuningWindowEligible()&&!reviewDirectory&&!capture&&!qualification&&!session&&!modules.options.jointPanelCapture
    // Ordinary diagnostic history deliberately has no readership in acquisition.
    const tuningForecastScope=strictWindowCosts&&searchBudgetMs!==undefined&&sizeRejectionSource&&metricBasis&&maximumOutputBytesPerSecond>0&&measurement.isBuiltinVmafxFrameMetricScorer(configuredFrameMetricScorer)&&
      !referenceRun&&!experimentalMeasurement&&!modules.options.captureContextEvidence&&!modules.options.compareSolvers
      ?optimStreamMeasurementKey(['ordinary-tuning-forecast-diagnostic-v1',sizeRejectionSource.compatibility,policy.MEASUREMENT_VERSION,measurementFingerprint,timingMode]):undefined
    const windowCosts=new Map(), censoredWindowCosts=new Map()
    let costCatalogueIndex, costWindowDurations, costWindowPricing
    let timingQualificationByFamily, timingQualificationLoaded=false
    const screeningEnabled=strictWindowCosts&&Boolean(samplingPlanKey)&&costWindowSlots.length>1&&contentSampling?.probabilitySampling===true&&stagingDiscovery&&!selection
    const screeningProbabilities=screeningEnabled?contentSampling.strata.map(row=>row.inclusionProbability):undefined
    const panelSample=receipt=>screeningEnabled?qualifiedSelectedPanelReceiptSample(receipt,costWindowSlots):undefined
    const panelSupport=rows=>screeningEnabled&&costWindowDurations
      ?selectedPanelPrimaryPrefixSupport(costWindowSlots,costWindowDurations,screeningProbabilities,rows)
      :{status:'unavailable',reason:'missing-verified-prefix'}
    const screeningBound=receipt=>{
      if(!screeningEnabled||!costWindowDurations||receipt.binding.slot!==costWindowSlots[0])return undefined
      const sample=panelSample(receipt)
      if(!sample)return undefined
      const upper=selectedPanelPrimaryUpperBound([sample],costWindowDurations,screeningProbabilities)
      return upper?{upperMean:upper.vmafMean,upperP5:upper.vmafP5,qualityRejectedReason:selectedPanelPrimaryRejection(upper,selectedPanelGates)}:undefined
    }
    const rememberWindowTiming=(point,row)=>{
      const key=policy.candidateEncodingKey(point),state=windowCosts.get(key)??{point,windows:new Map(),settled:false}
      state.windows.set(row.slot,{durationSeconds:row.durationSeconds,elapsedMs:row.elapsedMs,...(row.outputBytes!==undefined?{outputBytes:row.outputBytes}:{}),...(row.binding?{binding:row.binding}:{}),
        ...(row.screening?{screening:row.screening}:{}),...(row.primaryPanelSample?{primaryPanelSample:row.primaryPanelSample}:{})})
      windowCosts.set(key,state)
    }
    const resolveWeightedPanelSize=(state)=>{
      if(!screeningEnabled||!state)return undefined
      const rate=weightedPanelRateLowerBound(state.windows,costWindowSlots,costWindowDurations,screeningProbabilities)
      if(rate===undefined||!(rate>maximumOutputBytesPerSecond))return undefined
      const key=policy.candidateEncodingKey(state.point),proof={...state.point,weightedPanelRateLowerBound:rate}
      const existing=sampledSavingsRejections.findIndex(row=>policy.candidateEncodingKey(row)===key)
      if(existing<0)sampledSavingsRejections.push(proof)
      else if(sampledSavingsRejections[existing].weightedPanelRateLowerBound!==undefined&&
        sampledSavingsRejections[existing].weightedPanelRateLowerBound<rate)sampledSavingsRejections[existing]=proof
      state.settled=true
      attempted.add(key)
      return proof
    }
    const tuningWindowCosts={
      qualifiedTimingSupport(point,predictionClass,distance){
        const envelope=timingQualificationByFamily?.get(policy.candidateFamilyKey(point))?.get(predictionClass)
        if(!envelope||distance>envelope.maximumCqBracketDistance||distance>envelope.maximumObservedCqBracketDistance)return undefined
        return {upperMultiplier:envelope.multiplier,verifiedIndependentTitleGroups:envelope.calibrationGroups,
          supportEvidenceIdentity:envelope.supportEvidenceIdentity}
      },
      *observations(){for(const state of windowCosts.values()){
        const values=[...state.windows.values()]
        if(values.length)yield {point:state.point,elapsedMs:values.reduce((sum,row)=>sum+row.elapsedMs,0),
          durationSeconds:values.reduce((sum,row)=>sum+row.durationSeconds,0)}
      }},
      *rightCensoredObservations(){for(const [key,state] of censoredWindowCosts)for(const row of state.rows.values())
        if(!windowCosts.get(key)?.windows.has(row.binding.slot))yield {point:state.point,elapsedMs:row.elapsedMs,durationSeconds:row.binding.sampledDurationSeconds,receiptIdentity:row.receiptIdentity}},
      snapshotPricing(){return costWindowPricing?.snapshot(windowCosts)},
      remainingSeconds(key){return costWindowPricing?.remainingSeconds(windowCosts.get(key)?.windows)},
      nextWindowSeconds(key){return costWindowPricing?.nextWindowSeconds(windowCosts.get(key)?.windows)},
      isPending(key){const state=windowCosts.get(key);return Boolean(state?.windows.size&&!state.settled)},
      ...(screeningEnabled?{screening:{gates:selectedPanelGates,windowSeconds:()=>costWindowDurations?.[0],*observations(){
        for(const state of windowCosts.values()){
          const row=state.windows.get(costWindowSlots[0])
          if(row?.screening){
            const videoRateLowerBound=weightedPanelRateLowerBound(state.windows,costWindowSlots,costWindowDurations,screeningProbabilities)
            yield {point:state.point,...row.screening,elapsedMs:row.elapsedMs,durationSeconds:row.durationSeconds,
              panelSupport:state.panelSupport??{status:'unavailable',reason:'missing-verified-prefix'},
              ...(videoRateLowerBound!==undefined?{videoRateLowerBound}:{})}
          }
        }
      }}}:{})
    }

    const resumedTuningKeys = new Map()
    const attempted = new Set()
    const probeFailures = []
    const codecOf = point => modules.registry.ENCODER_PROBES[point.encoder].codec
    const catalogueFamilies = summarizeCatalogueFamilies(families, catalogue.length, codecOf)
    let adaptiveQualification
    let calibratedPolicy
    if (qualification || calibrationPath) {
      if (!warmSource || grainPolicy === 'remove' || !measurementKey) throw new Error('Adaptive calibration requires a preserved-grain source-bound compatible observation scope')
      const scope = adaptiveCalibrationScope(warmSource, timingMode, samplePositions, sampleDurationSeconds)
      if (qualification) adaptiveQualification = { scope, catalogueDigest: adaptiveCatalogueDigest(catalogue) }
      else calibratedPolicy = prepareAdaptiveCalibration(JSON.parse(await readFile(calibrationPath, 'utf8')), {
        scope, catalogue, sourceSha256: sourceKey, cap: maximumOutputBytesPerSecond,
      })
    }
    // Compare native solvers on the same starting evidence. A raw-only
    // receipt remains durable and usable by legacy callers, but must not
    // mark a coordinate resolved for a pooled-quality comparison.
    const isolatedJointEvidence=usesIsolatedJointEvidence(modules.options)
    const requirePooledSeed = grainPolicy !== 'remove' && (session?.requirePooledSeed ||
      anchoredSelection||modules.options.solverKind === 'anchored-replacement-experimental')
    const acceptsSeedEvidence = row => (!weightedSampling || Boolean(row.stratifiedPanelEvidence)) &&
      (!requirePooledSeed || Boolean(recommendationQuality(row, 'symmetric-filtered')))
    if (nativeComparison && session.seed) {
      const seed = structuredClone(session.seed)
      if (seed.measured.some(row => !acceptsSeedEvidence(row)))
        throw new Error('Comparison checkpoint lacks pooled structural evidence; start a fresh comparison')
      measured.push(...seed.measured)
      sampledSavingsRejections.push(...seed.sizeLowerBounds)
      for (const row of [...measured, ...sampledSavingsRejections]) attempted.add(policy.candidateEncodingKey(row))
      for (const [key, ms] of seed.costs) probeWallMsByCandidate.set(key, ms)
      warmStarts = seed.warmStarts
      transferHistory = seed.transferHistory
      Object.assign(measurementCache, seed.cache)
    } else if (measurementKey && !selection && !qualification && !calibratedPolicy && !isolatedJointEvidence) {
      // Pathless exact receipts are valid search observations but cannot
      // substitute for a retained review artifact. Reuse their same-source
      // priors below, and remeasure coordinates that need actual samples.
      const comparisonCold = comparisonMux?.seedPolicy === 'cold'
      const exact = reviewDirectory || comparisonCold ? { measurements: [], sizeLowerBounds: [], insufficientEvidence: 0 }
        : freshReference?{measurements:[],sizeLowerBounds:[],insufficientEvidence:0}
        : await modules.observationStore.readExact(measurementKey, catalogue, metricBasis, evidenceTimingMode,
          weightedSampling ? undefined : sampleCutoff(maximumOutputBytesPerSecond), commandFor, new Set(), acceptsSeedEvidence).catch(error => {
          throw new Error('Could not read OptimStream observations: ' + error.message, { cause: error })
        })
      if (exact.insufficientEvidence) measurementCache.insufficientEvidence = exact.insufficientEvidence
      for (const { candidate, dispatchWallMs } of exact.measurements) {
        const key = policy.candidateEncodingKey(candidate)
        measured.push(candidate)
        attempted.add(key)
        if (dispatchWallMs !== undefined) probeWallMsByCandidate.set(key, dispatchWallMs)
        else measurementCache.reusedWithoutCompatibleTiming++
        measurementCache.reused++
      }
      for (const bound of exact.sizeLowerBounds) {
        sampledSavingsRejections.push(bound)
        attempted.add(policy.candidateEncodingKey(bound))
      }
      if (sizeRejectionSource && maximumOutputBytesPerSecond > 0&&!freshReference&&!comparisonCold) {
        warmStarts = await modules.observationStore.readSameSourceWarmStarts(sizeRejectionSource, maximumOutputBytesPerSecond)
      }
      // Ordinary adaptive search admits only same-source warm starts.
      // Other titles enter the hierarchical posterior through transfer evidence.
      if (warmSource && maximumOutputBytesPerSecond > 0 && !comparisonCold)
        transferHistory = await modules.observationStore.readTransferObservations(warmSource, timingMode, maximumOutputBytesPerSecond, trainingSources)
      if (nativeComparison) {
        const seed = { measured, sizeLowerBounds: sampledSavingsRejections, costs: [...probeWallMsByCandidate], warmStarts, transferHistory, cache: measurementCache }
        const key = optimStreamMeasurementKey([measurementScope, seed])
        if (session.seedKey && session.seedKey !== key) throw new Error('Comparison starting observations changed')
        measurementCache.seedKey = key
        session.seed = structuredClone(seed)
      }
    }
    if(isolatedJointEvidence)trace?.('measurement-cache',{...measurementCache,readsSkipped:'isolated-joint-evidence'})
    else if (measurementKey && !selection && !qualification && !calibratedPolicy) {
      trace?.('measurement-cache', { ...measurementCache, compatibleWarmStarts: warmStarts.length, transferObservations: transferHistory.length, reusedSizeRejections: sampledSavingsRejections.length })
      progress?.('measurement-cache', { exactReused: measurementCache.reused,
        exactWithoutCompatibleTiming: measurementCache.reusedWithoutCompatibleTiming,
        sizeRejectionsReused: sampledSavingsRejections.length })
    }
    else if (experimentalMeasurement) trace?.('measurement-cache', { ...measurementCache, readsSkipped: 'isolated-measurement-experiment' })
    // Keep historical timing contracts unchanged for reference and capture; review reserves the ordinary independent panel.
    const evidenceDrivenReserve = Boolean(comparisonMux || (!session && !referenceRun && !experimentalMeasurement &&
      !capture && !qualification && !calibrationPath && !isolatedJointEvidence))
    const budget = captureBudget ?? createOptimizationTimeBudget(searchBudgetMs, { parentSignal, evidenceDrivenReserve })
    let { searchSignal } = budget
    signal = budget.validationSignal
    const startedAt = performance.now()
    if (modules.options.reviewResume) {
      if (!reviewDirectory || !modules.cacheEvidence) throw new Error('Review resume has no qualified workspace')
      const preparationIdentity = measurement.measurementSourcePreparationIdentity({
        sourceSha256: sourceKey, measurement: measurementFingerprint,
        metricMode, durationMs: analysis.durationMs, referenceFilter, samplePositions, sampleDurationSeconds,
      })
      const resumed = await admitCompletedReviewCheckpoint(modules.options.reviewResume, {
        root: reviewRoot, measurementScope, sourceSha256: sourceKey,
        preparationIdentity, windows: searchWindows, catalogue, commandFor,
        assertCacheEvidence: modules.cacheEvidence.assertCurrentMeasurementCacheEvidence, signal: searchSignal,
      })
      Object.assign(sourcePreparation, resumed.sourcePreparation)
      await reviewEvent('review-source-prepared', { preparation: sourcePreparation })
      for (const sample of resumed.partialSamples) {
        const key = policy.candidateEncodingKey(sample)
        const saved = resumedPartialSamples.get(key) ?? []
        saved.push(sample)
        resumedPartialSamples.set(key, saved)
      }
      await reviewEvent('review-resume-admitted', { candidateCount: resumed.candidates.length, sampleCount: resumed.sampleCount,
        partialSampleCount: resumed.partialSamples.length })
      reviewSampleCount += resumed.sampleCount
      for (const candidate of resumed.candidates) {
        searchSignal.throwIfAborted()
        const blockers = new Set(candidate.playbackBlockers ?? [])
        if (!candidate.qualityRejectedReason && !candidate.incompleteMeasurement) {
          for (const file of candidate.samplePaths) {
            for (const blocker of await validateReviewPlayback(file, 'resume', searchSignal, codecOf(candidate))) blockers.add(blocker)
          }
        }
        const row = { ...candidate, playbackBlockers: [...blockers] }
        measured.push(row)
        attempted.add(policy.candidateEncodingKey(row))
        await reviewEvent('review-candidates-measured', { candidates: [row], resumed: true })
      }
      if (!await sourceUnchanged()) throw new Error('Source changed during review resumption')
    }
    if(!sizeAuthorityBlock)progress?.(modules.options.previewSampleIndex!==undefined?'selection-proof':'search-start')
    if(!sizeAuthorityBlock)trace?.('search-start', { searchBudgetMs: searchBudgetMs ?? null, finalistValidationReserveMs: budget.reserveMs, model: metricBasis?.model ?? measurement.VMAF_MODEL_VERSION,
      sourceIdentity, ...(contentSha256 ? { contentSha256 } : {}), measurementScope, qualityAcceptanceEvaluated: !absoluteQualityUnestablished, catalogueSize: catalogue.length, targetCodecs, windows: searchWindows,
      ...(adaptiveQualification ? { adaptiveQualification } : {}),
      ...(modules.options.experiment ? { experiment: modules.options.experiment, samplingPlanWallMs } : {}),
      families: [...families].map(([key, points]) => ({ key, coordinates: points.length })) })
    // Private trace-only seed: exact chronological replay inputs even if the
    // process is interrupted before the final report is written.
    if (trace&&!sizeAuthorityBlock) {
      const catalogueReceipt = packReplayCatalogue(catalogue)
      trace('search-replay-seed', {
        measurementVersion: policy.MEASUREMENT_VERSION, searchVersion: policy.OPTIMIZATION_SEARCH_VERSION,
        sourceIdentity, measurementScope, maximumOutputBytesPerSecond, sourceDurationSeconds: analysis.durationMs / 1000,
        qualityProfile, nativeBitDepth, timingMode, ...catalogueReceipt, measurements: measured.map(observableCandidate),
        ordered: Boolean(capture) || qualification || Boolean(modules.options.jointPanelCapture), solverKind: modules.options.solverKind ?? 'current-adaptive',
        searchBudgetMs: searchBudgetMs ?? null,
        bytesPerComputeSecond: policy.configuredOptimStreamComputeValue() ?? null,
        attempted: [...attempted], probeWallMs: [...probeWallMsByCandidate],
        warmStarts, transferHistory, sizeLowerBounds: sampledSavingsRejections,
      })
    }
    if (modules.options.replaySeedOnly) return { decision: 'replay-seed-only', catalogueSize: catalogue.length, initialMeasurements: measured.length }
    const requiresIndependentValidation = !capture && !qualification
    const tuningEvidence = searchWindows.map((window, i) => ({ ...window, label: `tuning-${i + 1}` }))
    const currentFinalOutputPlan=()=>auditPlan?.independent?independentValidationPlan(measurement,analysis.durationMs,
      COMPLETED_OUTPUT_VALIDATION_POSITIONS,modules.config.transcoding.sampleDurationSeconds,
      [...tuningEvidence,...auditPlan.windows.map((window,i)=>({...window,label:'audit-'+i}))]):undefined
    const anchoredAudit=anchoredSelection||modules.options.solverKind==='anchored-replacement-experimental'
    const reservedOutputWindows=anchoredAudit?measurement.planMeasuredSampleWindows(analysis.durationMs,
      COMPLETED_OUTPUT_VALIDATION_POSITIONS,modules.config.transcoding.sampleDurationSeconds).map((w,i)=>({...w,label:'output-'+i})):[]
    const reservedAuditPlan = !capture && !qualification ? contentAuditPlan ?? session?.auditPlan ??
      (anchoredAudit?independentComparisonPlan:independentValidationPlan)(
        measurement, analysis.durationMs, FINALIST_VALIDATION_POSITIONS, FINALIST_VALIDATION_WINDOW_SECONDS,
        [...tuningEvidence,...reservedOutputWindows],
      ) : undefined
    // Draw once before any live tuning/audit dispatch. The reference replay
    // uses the geometry-only order frozen in the capture, never its outcomes.
    const auditPlan=anchoredAudit&&!comparisonMux?
      orderIndependentAuditPlan(reservedAuditPlan,size=>randomInt(size),anchoredSelection?selection.auditPlan.windows:
        samplingPlanKey?contentAuditPlan.windows:modules.options.fullFileReference?.auditWindows??modules.options.jointReference?.jointCataloguePanels?.auditWindows):
      reservedAuditPlan
    const currentFrontier = () => policy.getNonDominatedMeasuredCandidates(qualityProfile, measured, maximumOutputBytesPerSecond)
    const auditPreparation = { samples: [] }
    const auditMeasurementScope = auditPlan?.independent ? scopeForWindows(auditPlan.windows,
      anchoredAudit?'anchored-qualified-audit-v1':'finalist-audit') : undefined
    const auditTargetScope=tuningForecastScope&&auditPlan?.independent&&auditMeasurementScope?
      optimStreamMeasurementKey(['ordinary-audit-target-diagnostic-v1',tuningForecastScope]):undefined
    const batchCostScope=concurrentProbes&&measurementKey&&!isolatedJointEvidence?
      optimStreamMeasurementKey(['concurrent-batch-cost-v1',measurementScope,auditMeasurementScope??null,
        timingMode,catalogueDigest,modules.deviceScheduler.maxScoreCapacity]):undefined
    const initialBatchCosts=batchCostScope&&!freshReference?
      await modules.observationStore.readConcurrentBatchCosts(batchCostScope):[]
    const historyForKind=kind=>{
      const history=new Map()
      for(const row of initialBatchCosts.filter(row=>row.kind===kind)){
        const key=JSON.stringify([...row.deviceIds].sort())
        const rows=history.get(key)??[]
        rows.push(row);history.set(key,rows)
      }
      return history
    }
    const persistBatchCost=async(kind,receipt)=>{
      if(!batchCostScope)return
      if(receipt.keys.some((key,index)=>(kind==='probe'||receipt.actionKinds?.[index]==='probe')&&resumedTuningKeys.has(key))){
        trace?.('historical-cost-unavailable',{kind,keys:receipt.keys,reason:'resumed-tuning-window-receipts'});return
      }
      if(!await sourceUnchanged())throw new Error('Source changed before recording concurrent timing')
      const {keys,deviceIds,elapsedMs,predictedMaxMs,individualPredictedMs,scoreCapacity}=receipt
      await modules.observationStore.recordConcurrentBatchCost(batchCostScope,
        optimStreamMeasurementKey(['batch-replicate-v1',randomUUID()]),
        {kind,keys,deviceIds,elapsedMs,predictedMaxMs,individualPredictedMs,scoreCapacity})
    }
    const exactQualificationObservation=qualifiedObservationFingerprint
    const selectionBinding=(candidate,tuning,profile=qualityProfile,approval,pinsTuning=Boolean(approval))=>{
      const {targetCodec}=modules.options
      const observation=approval?exactQualificationObservation(candidate,tuning):undefined
      const tier=approval?.qualification==='audited-staging-recommendation'?pairedTier(candidate,tuning):undefined
      return {version:1,...(tier==='space-saver'?{recommendationTier:tier,minimumSavingsFraction:policy.SPACE_SAVER_MINIMUM_SAVINGS_FRACTION}:{}),qualification:approval?.qualification??'independently-measured-relative-recommendation',
        ...(approval?{qualificationScope:approval.scope,...(approval.calibrationFingerprint?{calibrationFingerprint:approval.calibrationFingerprint}:{}),
          qualificationObservationFingerprint:observation,
          ...(samplingPlanKey?{samplingPlanKey}:{}),
          ...(evidenceTimingMode!=='isolated'?{qualificationTimingMode:evidenceTimingMode}:{})}:{}),
        sourceKey,measurementScope,auditScope:approvedAuditScope(auditMeasurementScope,observation,pinsTuning),measurementVersion:policy.MEASUREMENT_VERSION,
        searchVersion:policy.OPTIMIZATION_SEARCH_VERSION,capabilityFingerprint:fingerprint,measurementFingerprint,
        candidateKey:policy.candidateEncodingKey(candidate),commandFingerprint:optimStreamCommandFingerprint(commandFor(candidate)),
        ...(selectionIntent?selectionIntent:{}),
        tuningResponseFingerprint:tuning?.sampleResponseFingerprint,auditResponseFingerprint:candidate.sampleResponseFingerprint,
        qualityProfile:profile,grainPolicy,outputContainer:outputExtension.slice(1),targetCodec,encoderPolicy,
        ...(encoderPolicy==='hardware'?{gpuId:selectedGpuId}:{}),samplePositions:[...samplePositions],sampleDurationSeconds,auditPlan}
    }
    let selectedAudit,selectedTuningAnchor
    if(selection){
      if(!nativeMetric||metricBasis?.domain==='hdr10'&&!anchoredSelection)
        throw new Error('Selected output verification is not qualified for the current scoring model')
      if(!canBindQualifiedObservations||!auditMeasurementScope||!(maximumOutputBytesPerSecond>0))
        throw new Error('Selected execution requires exact tuning and independent audit observations')
      // Existing receipts are routed by their explicit audit-scope version,
      // never by retrying a missing immutable observation in the working cache.
      const oldAuditScope=approvedAuditScope(auditMeasurementScope,selection.qualificationObservationFingerprint)
      const pinnedAuditScope=approvedAuditScope(auditMeasurementScope,selection.qualificationObservationFingerprint,true)
      const pinsTuning=anchoredSelection&&selection.auditScope===pinnedAuditScope
      if(selection.auditScope!==(pinsTuning?pinnedAuditScope:oldAuditScope))
        throw new Error('Stale selection binding: auditScope')
      const tuningScope=pinsTuning?approvedTuningScope(measurementScope,pinnedAuditScope):measurementScope
      const tuningRead=await modules.observationStore.readExact(tuningScope,catalogue,metricBasis,evidenceTimingMode,
        weightedSampling?undefined:sampleCutoff(maximumOutputBytesPerSecond),commandFor,new Set(),
        row=>acceptsSeedEvidence(row)&&row.sampleResponseFingerprint===selection.tuningResponseFingerprint)
      if(tuningRead.measurements.length!==1)throw new Error('Authoritative selected tuning observation is missing; renew qualification')
      const {candidate:tuning,compatibleTiming,dispatchWallMs}=tuningRead.measurements[0]
      measured.push(tuning)
      attempted.add(policy.candidateEncodingKey(tuning))
      if(dispatchWallMs!==undefined)probeWallMsByCandidate.set(policy.candidateEncodingKey(tuning),dispatchWallMs)
      measurementCache.reused++
      if(!compatibleTiming)measurementCache.reusedWithoutCompatibleTiming++
      progress?.('measurement-cache', { exactReused: measurementCache.reused,
        exactWithoutCompatibleTiming: measurementCache.reusedWithoutCompatibleTiming, sizeRejectionsReused: 0 })
      const cached=await modules.observationStore.readExact(selection.auditScope,catalogue,metricBasis,evidenceTimingMode,
        maximumOutputBytesPerSecond,commandFor,new Set(),row=>row.sampleResponseFingerprint===selection.auditResponseFingerprint)
      selectedAudit=cached.measurements[0]?.candidate
      if(!selectedAudit)throw new Error('Authoritative selected audit observation is missing; renew qualification')
      validateSelectionBindings(selection,selectionBinding(selectedAudit,measured[0],qualityProfile,
        anchoredSelection?{scope:selection.qualificationScope,qualification:selection.qualification,calibrationFingerprint:selection.calibrationFingerprint}:undefined,pinsTuning))
      if(anchoredSelection){
        const selectionApprovalIdentity=optimStreamMeasurementKey(selectionApprovalBinding(selection))
        if(!await modules.observationStore.hasSelectionApproval(selectionApprovalIdentity))
          throw new Error('Selected anchored configuration has no authoritative local staging or calibrated approval')
        const durableSelection=await modules.observationStore.readSelectionApproval(selectionApprovalIdentity)
        selectedTuningAnchor={scope:selection.measurementScope,responseFingerprint:selection.tuningResponseFingerprint,selectionApprovalIdentity,
          ...(pinsTuning&&durableSelection?{pinned:{tuningScope,auditScope:selection.auditScope,auditBaseScope:auditMeasurementScope,
            tuningTimingMode:tuningRead.measurements[0].observation.timingMode??'isolated',
            auditTimingMode:cached.measurements[0].observation.timingMode??'isolated'}}:{})}
      }
      if(anchoredSelection){
        if(!pairedTier(selectedAudit,tuning)||
          !isFeasibleAnchoredRecommendation(selectedAudit,{
          sourceBytes:Number(input.size),durationSeconds:analysis.durationMs/1000,retainedBytesPerSecond,
          maximumVideoRate:maximumOutputBytesPerSecond,candidateKey:policy.candidateEncodingKey,
          comparable:policy.isComparableOptimStreamObservation,qualityBasis:grainPolicy==='remove'?'primary-reference':'symmetric-filtered'}))
          throw new Error('Selected audit observation no longer passes anchored feasibility')
      }else{
        const admission=evaluateFinalistMeasurement(policy,qualityProfile,maximumOutputBytesPerSecond,{candidates:[selectedAudit]})
        if(admission.status!=='passed')throw new Error('Selected audit observation no longer passes finalist policy')
      }
      if(!await sourceUnchanged())throw new Error('Source changed before selected execution')
      trace?.('selection-admitted',{candidate:selection.candidateKey,measurementScope,auditMeasurementScope})
      // Explicit preview is deliberately outside discovery, scoring and
      // production-output qualification. The same durable admission above
      // binds the candidate, source, capability, command and frozen windows.
      if(modules.options.previewSampleIndex!==undefined){
        const sampleIndex=modules.options.previewSampleIndex
        const window=selection.auditPlan.windows[sampleIndex]
        if(!Number.isSafeInteger(sampleIndex)||sampleIndex<0||!window||!modules.PreviewSampleEncoder)
          throw new Error('Preview requires an admitted frozen audit window and native sample encoder')
        if(await modules.recheckCapabilities()!==fingerprint)
          throw new Error('Encoder capability changed before preview rendering')
        const stage=await createOptimStreamOutputStage(path.dirname(output))
        const staged=stage.candidatePath(outputExtension)
        try {
          const report=await stage.run(async()=>{
            parentSignal?.throwIfAborted()
            if(!await sourceUnchanged())throw new Error('Source changed before preview rendering')
            progress?.('preview-encode')
            const encoder=new modules.PreviewSampleEncoder(runner)
            const rendered=await encoder.encode({binary:modules.ffmpeg,candidate:selectedAudit,
              template:commandFor(selectedAudit),inputPath:sourcePath,window,outputPath:staged,signal:parentSignal})
            progress?.('preview-decode')
            const blockers=await validateReviewPlayback(staged,'audit',parentSignal,codecOf(selectedAudit))
            if(blockers.length)throw new Error('Preview failed software decode: '+blockers.join('; '))
            const info=await lstat(staged,{bigint:true})
            if(!info.isFile()||info.size<=0n||info.size>BigInt(Number.MAX_SAFE_INTEGER))
              throw new Error('Preview is not a nonempty regular sample')
            const artifact=await hashOptimStreamSourceIdentity(staged,info,parentSignal)
            parentSignal?.throwIfAborted()
            if(!await sourceUnchanged())throw new Error('Source changed during preview rendering')
            // Same exclusive hard-link delivery as selected output, but this
            // is only a presentation artifact (never a verified full output).
            await stage.deliver(outputExtension,output,parentSignal)
            return {evidenceKind:'selection-preview-v1',sourceIdentity,
              preview:{status:'decoded-sample',output,outputBytes:Number(info.size),sha256:artifact.sha256,
                candidateKey:selection.candidateKey,sampleIndex,window,encodingDurationMs:rendered.encodingDurationMs,
                measurementScope:selection.measurementScope,auditScope:selection.auditScope,
                auditResponseFingerprint:selection.auditResponseFingerprint,commandFingerprint:selection.commandFingerprint,
                publicationQualified:false,qualityMeasured:false}}
          },error=>error instanceof measurement.OptimStreamTerminationError)
          return report
        } catch(error) {
          terminationUnconfirmed ||= error instanceof measurement.OptimStreamTerminationError
          throw error
        } finally {
          if(!terminationUnconfirmed&&!await stage.cleanup()){
            terminationUnconfirmed=true
            throw new measurement.OptimStreamTerminationError(new Error('Preview stage ownership cleanup could not be confirmed'))
          }
        }
      }

    }
    const auditCache = { saved: 0 }
    const measureFinalist = async (candidate, auditSignal, block) => {
        const auditCoordinate = progress ? { coordinate: acquisitionCoordinateToken(policy.candidateEncodingKey(candidate)),
          block: block?.index === undefined ? null : block.index + 1 } : undefined
        progress?.('audit-measurement-start', auditCoordinate)
          const measure = async () => {
            const started = performance.now()
            let auditSample
            const result = await measureRows([candidate], {
          positions: block?.positions ?? auditPlan.positions, durationSeconds: block?.windows[0].durationSeconds ?? FINALIST_VALIDATION_WINDOW_SECONDS,
          preparation: block?.preparation ?? auditPreparation, requestSignal: auditSignal, phase: 'audit',
          sampleWindows: block?.windows ?? auditPlan.windows, maximumSampleRate: block ? undefined : maximumOutputBytesPerSecond,
          onScoredSample: block?.onScoredSample ? sample=>{
            const {samplePath,grainDiagnostic,fidelityReference,...compact}=sample
            auditSample=compact
            block.onScoredSample(sample)
          }:undefined,
        })
            const probeWallMs = performance.now() - started
            // Persist completed audit measurements under their actual panel.
            // Do not expose them as tuning or historical-transfer evidence,
            // or reuse revealed holdouts as fresh independent validation.
            const scope = block?.scope ?? auditMeasurementScope
            let auditBlockStatus
            if (measurementKey && scope && !session && result.candidates.length) {
              if (!await sourceUnchanged()) throw new Error('Source changed before persisting finalist evidence')
              for (const row of result.candidates) {
                const evidence={probeWallMs,timingMode,stageTimings:result.stageTimings,
                  ...(block?.scope&&auditSample&&row.sampleResponseFingerprint?{auditSample}:{})}
                if(auditTargetScope&&block?.scope&&auditSample){
                  auditBlockStatus=await modules.observationStore.recordIndependentAuditBlock(scope,row,evidence,()=>commandFor(row))
                  if(auditBlockStatus==='stored')auditCache.saved++
                }else if(await modules.observationStore.upsertMeasured(scope,row,evidence,()=>commandFor(row)))auditCache.saved++
              }
            }
            return auditBlockStatus===undefined?result:{...result,auditBlockStatus}
          }
        const result = await measure().catch(error => {
          if (auditSignal.aborted || !(error instanceof measurement.CandidateMeasurementError)) throw error
          trace?.('probe-end', { phase: 'audit', point: candidate, reason: error.message, outcome: 'candidate-unscored' })
          return undefined
        })
        if (result) traceScores('audit', candidate, result)
        progress?.('audit-measurement-end', { ...auditCoordinate, scored: result?.candidates.length ?? 0 })
        return result
    }
    const finalistPanel = auditPlan?.independent && maximumOutputBytesPerSecond !== undefined
      ? createIndependentFinalistPanel(signal, candidate => measureFinalist(candidate, budget.validationSignal)) : undefined
    const audit = requiresIndependentValidation && Boolean(finalistPanel)
    const progressiveBlocks = modules.options.solverKind==='anchored-replacement-experimental'&&auditPlan?.independent
      ? auditPlan.windows.map((window,index)=>({index,windows:[window],positions:[auditPlan.positions[index]],
        preparation:{samples:[]},scope:scopeForWindows([window],stagingDiscovery?'reserved-finalist-v1':'finalist-audit')})) : []
    // Only the reserved post-nomination scope can supply reusable staging blocks.
    const reusableAuditCache=measurementKey&&!session&&!isolatedJointEvidence&&!referenceRun&&!configuredFullFileCalibration&&!reviewDirectory
    // Diagnostic run-local identities only; the existing audit cache owns measurements.
    const auditTargetRuns=new Map()
    const settleAuditTarget=async(state,status)=>{
      if(!state||state.settled)return
      state.settled=true
      await modules.observationStore.recordAuditTargetSettlement(auditTargetScope,{
        sourceKey,dispatchIdentity:state.identity,status,elapsedMs:performance.now()-state.started,
        ...(status==='paired-complete-audit'?{blocks:state.blocks}:{})
      })
    }
    const qualificationReceipts=createProgressiveAuditReceiptCache(async(candidate,index,requestSignal)=>{
      const coordinate=policy.candidateEncodingKey(candidate)
      let diagnostic=auditTargetRuns.get(coordinate)
      if(auditTargetScope&&!diagnostic){
        // Same base authority as sealing the final selection; a refined
        // nominee's response does not replace the original tuning panel.
        const baseTuning=measured.find(row=>policy.candidateEncodingKey(row)===coordinate)
        const known=windowCosts.get(coordinate)?.windows
        const bindings=costWindowSlots.map(slot=>known?.get(slot)?.binding)
        if(bindings.every(Boolean)&&baseTuning?.sampleResponseFingerprint&&Number.isFinite(baseTuning.encodingDurationMs)&&baseTuning.encodingDurationMs>0){
          if(!await sourceUnchanged())throw new Error('Source changed before independent audit forecast')
          const slots=bindings.map(binding=>({scope:scopeForWindows([{startSeconds:binding.startSeconds,durationSeconds:binding.durationSeconds}],'tuning-window-v1'),binding}))
          const started=performance.now()
          const dispatch=await modules.observationStore.recordAuditTargetDispatch(auditTargetScope,{
            sourceKey,runIdentity:tuningForecastRunIdentity,responseFingerprint:baseTuning.sampleResponseFingerprint,
            nominationResponseFingerprint:candidate.sampleResponseFingerprint,slots,
            tuning:{forecast:{coordinate,scope:measurementScope,commandFingerprint:optimStreamCommandFingerprint(commandFor(candidate)),
              metricBasis,timingMode,windows:searchWindows},sourceDurationSeconds:analysis.durationMs/1000,
              ...(samplingPlanKey?{samplingPlanKey}:{}),plannedSlots:slots.map(s=>({scope:s.scope,slot:s.binding.slot}))},
            auditScope:auditMeasurementScope,auditPlan,auditBlocks:progressiveBlocks.map(b=>({scope:b.scope,...b.windows[0]})),maximumVideoRate:maximumOutputBytesPerSecond})
          diagnostic={identity:dispatch.identity,started,blocks:[]}
          auditTargetRuns.set(coordinate,diagnostic)
          if(dispatch.disposition!=='ready')await settleAuditTarget(diagnostic,dispatch.disposition)
        }else{
          trace?.('audit-target-unavailable',{coordinate,reason:!Number.isFinite(baseTuning?.encodingDurationMs)||!(baseTuning.encodingDurationMs>0)?'incompatible-base-timing':'missing-exact-tuning-slot-lineage'})
        }
      }
      let sample,result
      try{
        result=await measureFinalist(candidate,requestSignal,{...progressiveBlocks[index],onScoredSample:row=>{sample=row}})
      }catch(error){
        await settleAuditTarget(diagnostic,'interrupted-or-failed')
        throw error
      }
      if(diagnostic&&!diagnostic.settled){
        const row=result?.candidates[0]
        if(result?.auditBlockStatus!=='stored'||!sample||!row?.sampleResponseFingerprint)
          await settleAuditTarget(diagnostic,result?.auditBlockStatus==='retained-existing'?'reused-block':'unmeasured')
        else if(index!==diagnostic.blocks.length)
          await settleAuditTarget(diagnostic,'prior-audit-exposure')
        else{
          diagnostic.blocks.push({scope:progressiveBlocks[index].scope,responseFingerprint:row.sampleResponseFingerprint})
          if(diagnostic.blocks.length===progressiveBlocks.length)await settleAuditTarget(diagnostic,'paired-complete-audit')
        }
      }
      return {candidate:result?.candidates[0],sample}
    },async(candidate,index)=>{
      if(!reusableAuditCache||!stagingDiscovery)return undefined
      const previous=await modules.observationStore.readProgressiveAuditBlock(progressiveBlocks[index].scope,
        candidate,metricBasis,timingMode,commandFor(candidate))
      if(!previous||!recommendationQuality(previous.result.candidate,grainPolicy==='remove'?'primary-reference':'symmetric-filtered'))return undefined
      auditCache.reused=(auditCache.reused??0)+1
      progress?.('audit-cache-hit', { coordinate: acquisitionCoordinateToken(policy.candidateEncodingKey(candidate)), block: index + 1 })
      return previous
    },measurement.poolProgressiveAuditCandidate)
    const qualificationHistory=[], qualificationAttempted=new Set()
    let cachedAuditPairs
    const prefixScope=count=>scopeForWindows(auditPlan.windows.slice(0,count),'finalist-audit-prefix')
    const measurementPairOptions={candidateKey:policy.candidateEncodingKey,
      comparable:policy.isComparableOptimStreamObservation,sameMetricContract:policy.sameOptimizationMetricContract,
      qualityBasis:grainPolicy==='remove'?'primary-reference':'symmetric-filtered'}
    const fidelityDiscrepancies=new Map(),auditDiscrepancies=new Map()
    const outputFeedbackScopeFor=(tier,minimumSavingsFraction)=>measurementKey&&sizeRejectionSource&&(anchoredSelection||modules.options.solverKind==='anchored-replacement-experimental')
      ?optimStreamMeasurementKey(['verified-output-feedback-v1',sizeRejectionSource.compatibility,evidenceTimingMode,
        sourceSizeProjection?.muxEvidence??'retained-stream-metadata',
        ...(tier==='space-saver'?[tier,minimumSavingsFraction]:[])]):undefined
    const outputFeedbackScope=outputFeedbackScopeFor(selection?.recommendationTier,selection?.minimumSavingsFraction)
    // Keep the frozen reference/calibration trajectory free of changing
    // production feedback; ordinary discovery learns without a campaign.
    // Exact same-source completed-output reporting is also valid for the
    // pinned native scorer: compatibility includes the actual measurement
    // fingerprint. The ordinary receipt scope remains exact and cross-title
    // discrepancies are descriptive, not calibrated coverage.
    const admitOutputFeedback=admitOrdinaryOutputFeedback({outputFeedbackScope,referenceRun,session,
      isolatedJointEvidence,configuredFullFileCalibration,experimentalMeasurement,configuredFrameMetricScorer,
      reviewDirectory,capture,isBuiltinVmafxFrameMetricScorer:measurement.isBuiltinVmafxFrameMetricScorer})
    const completedVerifiedHistory=admitOutputFeedback?await modules.observationStore.readVerifiedOutputFeedback(outputFeedbackScope):[]
    const completedRejectedHistory=admitOutputFeedback?await modules.observationStore.readRejectedOutputFeedback(outputFeedbackScope):[]
    if(admitOutputFeedback&&(stagingDiscovery||anchoredSelection)){
      const saverScope=!selection&&spaceSaverProjection?outputFeedbackScopeFor('space-saver',policy.SPACE_SAVER_MINIMUM_SAVINGS_FRACTION):undefined
      const rejections=saverScope?[...completedRejectedHistory,...await modules.observationStore.readRejectedOutputFeedback(saverScope)]:completedRejectedHistory
      linkedOutputRejections.push(...await linkedRejectedOutputs(modules.observationStore,rejections,sourceKey))
    }
    const verifiedOutputHistory=completedVerifiedHistory
    const rejectedOutputHistory=completedRejectedHistory
    const outputFeedback=completedOutputDiscrepancies(verifiedOutputHistory,sourceKey)
    const compatibleFeedbackTiming=timingMode==='isolated'||automaticPipeline&&timingMode==='parallel-source-adaptive-pipeline-v1'
    const matchedOutputErrors=admitOutputFeedback&&compatibleFeedbackTiming&&grainPolicy==='preserve'&&!selection&&auditPlan?.independent&&
      modules.options.solverKind==='anchored-replacement-experimental'
      ?modelMatchedOutputErrors(verifiedOutputHistory,rejectedOutputHistory,{
        excludedSource:sourceKey,metricBasis,windows:auditPlan.windows,sameMetricContract:policy.sameOptimizationMetricContract})
      :new Map()
    let latestJointEconomics
    let qualifiedAlternativeCoverage
    let previousConvergence
    const probeAdmission = policy.createOptimStreamControlVerification(smokeControl, measured, nativeBitDepth, ({ point, ...outcome }) => {
      const row = { ...point, ...outcome }
      controlPreflight.push(row)
      trace?.('control-preflight', row)
    })
    marginalUtilityScope = marginalUtilityHistoryScope({ warmSource, session, capture, reviewDirectory, isolatedJointEvidence,
      solverKind: modules.options.solverKind, sourceIdentity, sourceKey, searchVersion: policy.OPTIMIZATION_SEARCH_VERSION,
      timingMode, samplingPlanKey, sampling: modules.options.experiment?.sampling,
      samplePositions, sampleDurationSeconds, catalogueDigest, qualityProfile })
    if (marginalUtilityScope)
      marginalUtilityHistory = await modules.observationStore.readMarginalUtilityHistory(marginalUtilityScope,sourceKey,trainingSources)
    progress?.('marginal-utility-history', { scope: marginalUtilityScope, loadedTitles: marginalUtilityHistory.length })
    const referenceSeedPolicy=referenceRun?declaredReferenceSeedPolicy:
      measured.length||sampledSavingsRejections.length||warmStarts.length||initialBatchCosts.length?'cache':'cold'
    const referenceInitialEvidenceFingerprint=optimStreamMeasurementKey(['initial-reference-evidence-v2',measured,
      sampledSavingsRejections,[...probeWallMsByCandidate],warmStarts,initialBatchCosts])
    const priorSnapshotStable=referencePriorEvidence===undefined||
      referencePriorEvidence.fingerprint===await modules.observationStore.trainingPriorFingerprint(trainingSources)
    if((referenceRun||qualifiedSearchCalibration||timingCohortIdentity)&&!priorSnapshotStable)throw new Error('Training prior corpus changed while reading evidence')
    const referenceTrainingContext={referencePriorEvidence,referenceSeedPolicy,referenceInitialEvidenceFingerprint}
    if(modules.options.fullFileReference)assertReferenceTrainingContext(modules.options.fullFileReference,referenceTrainingContext)
    const fullFileQualificationScope=boundFullFileQualificationScope(fullFilePolicyScope,referencePriorEvidence,referenceSeedPolicy)
    let fullFileCalibration
    if(modules.options.fullFileReferenceCapture){
      const { resolveFullFileReferencePilot } = await import('./optimstream-adaptive-calibration.mjs')
      const pilot=resolveFullFileReferencePilot(modules.options.fullFileReferenceCapture,sourceKey,catalogue)
      if(sourceIdentity.kind!=='filesystem-v1'||!nativeMetric||grainPolicy!=='preserve'||
        !auditPlan?.independent||!(maximumOutputBytesPerSecond>0))
        throw new Error('Full-file reference capture requires a supported native scoring model, known retention rates and an independent audit plan')
      const pilotSignal=pilot&&AbortSignal.timeout(pilot.timeoutSeconds*1000)
      const referenceSignal=pilotSignal?(parentSignal?AbortSignal.any([parentSignal,pilotSignal]):pilotSignal):parentSignal
      const countFrames=file=>countCalibrationVideoFrames(measurement,modules.ffprobe,file,localInput,referenceSignal)
      const sourceFrames=await countFrames(sourcePath)
      const referenceContentSha256=contentSha256??(await hashOptimStreamSourceIdentity(sourcePath,input,referenceSignal)).sha256
      const sourceMetrics=await completeSourcePacketMetrics(referenceSignal)
      const timingAnalysis=modules.packetScanner.applyPacketMetricsToAnalysis(analysis,sourceMetrics)
      const dispositionSignature=(streams,source)=>streams.filter(stream=>source?stream.codec_type==='audio'&&mappedAudio.includes(stream.index)||stream.codec_type==='subtitle'&&mappedSubtitles.includes(stream.index):['audio','subtitle'].includes(stream.codec_type))
        .map(stream=>[stream.codec_type,Object.keys(stream.disposition??{}).filter(flag=>stream.disposition[flag]===1&&(flag!=='default'||stream.codec_type!=='subtitle'||streamPlan.defaultSubtitle==='preserve')).sort()])
      // One private full encode at a time. Do not prune oversized reference
      // coordinates, since their signed savings are part of the truth domain.
      const reference=await captureFullFileReference({catalogue:pilot?.points??catalogue,sourceFrames,scope:fullFileQualificationScope,sourceKey,
        sourceIdentityKind:sourceIdentity.kind,contentSha256:referenceContentSha256,signal:referenceSignal,metricBasis,sameMetricContract:policy.sameOptimizationMetricContract,
        commandFingerprint:point=>optimStreamCommandFingerprint(commandFor(point)),
        readCoordinate:identity=>modules.observationStore.readFullFileReferenceCoordinate(identity),
        async recordCoordinate(identity,row){
          if(!await sourceUnchanged())throw new Error('Source changed before checkpointing full-file reference')
          return modules.observationStore.recordFullFileReferenceCoordinate(identity,row)
        },
        async measure(point){
          referenceSignal?.throwIfAborted()
          if(!await sourceUnchanged())throw new Error('Source changed before full-file reference encoding')
          const scratch=await mkdtemp(path.join(directory,'full-reference-'))
          try{
            const staged=path.join(scratch,'reference'+outputExtension)
            const options=optionsFor(point),template=commandFor(point)
            const started=performance.now()
            const encoded=await modules.fullFileEncoder.encode({binary:modules.ffmpeg,inputPath:sourcePath,outputPath:staged,
              template,outputMode:'new',inputArgs:localInput,durationMs:analysis.durationMs,signal:referenceSignal})
            const actualEncodeWallMs=performance.now()-started
            if(!encoded)throw new Error('Incomplete full-file reference encoding')
            const actualOutputBytes=Number((await stat(staged,{bigint:true})).size)
            const outputFrameCount=await countFrames(staged)
            // A single whole-source interval pools actual aligned frames,
            // rather than extrapolating held-out sample quality.
            const quality=await service.assessOutputQuality({sourcePath,outputPath:staged,outputDirectory:scratch,
              durationMs:analysis.durationMs,samplePositions:[.5],qualityProfile,signal:referenceSignal},
              analysis.durationMs/1000,true)
            if(!policy.sameOptimizationMetricContract(metricBasis,quality.metricBasis))
              throw new Error('Full-file reference metric contract changed')
            const stagedMetadata=await readProbeMetadata(measurement,modules.ffprobe,
              ['-v','error',...localInput,'-show_format','-show_streams','-show_data_hash','sha256','-of','json',staged],referenceSignal)
            const outputMetrics=await completedOutputPacketMetrics(staged,stagedMetadata,referenceSignal)
            const outputAnalysis=modules.packetScanner.applyPacketMetricsToAnalysis(modules.parser.parseFFprobeOutput(staged,stagedMetadata),outputMetrics)
            const {streamPlan}=await modules.verify.verifyCompletedOutputStreams({sourceAnalysis:analysis,timingAnalysis,outputAnalysis,options,
              params:{encoder:point.encoder,expectedAudioCount:mappedAudio.length,expectedSubtitleCount:mappedSubtitles.length,sourceHdrFormat:analysis.video?.hdrFormat},
              runner,binary:modules.ffmpeg,outputPath:staged,signal:referenceSignal})
            if(JSON.stringify(retainedAttachmentSignature(metadata.streams))!==JSON.stringify(retainedAttachmentSignature(stagedMetadata.streams)))
              throw new Error('Retained attachment evidence differs in full-file reference')
            if(retainedPacketIndexes.length){
              if(JSON.stringify(dispositionSignature(metadata.streams,true))!==JSON.stringify(dispositionSignature(stagedMetadata.streams,false)))
                throw new Error('Retained stream dispositions differ in full-file reference')
              await modules.verify.verifyRetainedPacketPayloads(streamPlan,{metadata,metrics:sourceMetrics},
                {metadata:stagedMetadata,metrics:outputMetrics},(index,identity)=>sourceAc3Proof(index,identity,referenceSignal),audioConversions??[])
            }
            if(!await sourceUnchanged())throw new Error('Source changed during full-file reference')
            const row={...point,metricBasis:quality.metricBasis,actualOutputBytes,actualEncodeWallMs,
              frameCount:quality.frameCount,outputFrameCount,vmafMean:quality.vmafMean,vmafP5:quality.vmafP5,
              cambiMean:quality.cambiMean,pooledStructuralVmaf:quality.pooledStructuralVmaf,
              streamsVerified:true,commandFingerprint:optimStreamCommandFingerprint(template)}
            trace?.('full-file-reference-coordinate',row)
            return row
          }catch(error){
            terminationUnconfirmed ||= error instanceof measurement.OptimStreamTerminationError
            throw error
          }finally{if(!terminationUnconfirmed)await cleanMeasurementDirectory(scratch)}
        }})
      if(!await sourceUnchanged())throw new Error('Source changed during full-file reference capture')
      return {evidenceKind:pilot?'bounded-full-file-reference-pilot-v1':'full-file-dual-reference-capture-v1',
        statisticalCoverage:false,sourceIdentity,fullFilePolicyScope,fullFileQualificationScope,...referenceTrainingContext,
        reference:pilot?{...reference,status:'selected-full-files-observed',
          fullFileEvidence:{...reference.fullFileEvidence,catalogueComplete:false}}:reference,
        sourceBytes:Number(input.size),durationSeconds:analysis.durationMs/1000,
        retainedBytesPerSecond,maximumVideoRate:maximumOutputBytesPerSecond,measurementFingerprint,
        capabilityFingerprint:fingerprint,tuningWindows:searchWindows,auditWindows:auditPlan.windows,
        publicationQualified:false}
    }
    if(configuredFullFileCalibration) fullFileCalibration={status:'insufficient-calibration',
      reason:'historical-content-qualification-not-compatible-with-filesystem-identity'}
    const jointInput=modules.options.jointCalibrationShadow
    let jointEnvelope, jointExcludedSources, latestJointDecision, latestJointPanelDecision
    const jointNumericalError=qualifiedSearchCalibration?.numericalError??jointInput?.numericalError
    const jointEvaluationScope=qualifiedSearchCalibration?.envelope.scope??jointDecisionScope
    if(qualifiedSearchCalibration){
      jointEnvelope=qualifiedSearchCalibration.envelope
      jointExcludedSources=qualifiedSearchCalibration.excludedSources
    }
    if(jointInput){
      if(modules.options.jointAuditStop&&(jointInput.evidenceKind!=='joint-reference-calibration'||jointInput.target!=='terminal-reserved-panel'||
        jointInput.shadowOnly!==true||jointInput.liveQualification!==false||jointInput.numericalErrorEvidence!=='supplied-bound'||
        !Number.isFinite(jointInput.numericalError)||jointInput.numericalError<0))
        throw new Error('Research audit stopping requires an assembled reference calibration and explicit numerical bound')
      jointEnvelope=calibrateJointDecisionResolution(jointInput.calibration)
      if(modules.options.jointAuditStop&&(!jointEnvelope.auditWidths||jointEnvelope.status!=='finite-joint-decision-envelope'))
        throw new Error('Research audit stopping requires finite simultaneous audit-prefix calibration')
      jointExcludedSources=[...jointInput.calibration.training,...jointInput.calibration.calibration].map(t=>t.sourceSha256)
      if(jointEnvelope.scope!==jointDecisionScope||jointExcludedSources.includes(sourceKey)||sourceIdentity.sha256!==sourceKey)
        throw new Error('Joint shadow calibration is incompatible with this source or measurement policy')
    }
    const referenceOptions={sourceBytes:Number(input.size),durationSeconds:analysis.durationMs/1000,retainedBytesPerSecond,
      maximumVideoRate:maximumOutputBytesPerSecond,candidateKey:policy.candidateEncodingKey,
      comparable:policy.isComparableOptimStreamObservation,qualityBasis:'symmetric-filtered'}
    const referenceObserver=modules.options.fullFileReference?createFullFileReferenceObserver(modules.options.fullFileReference,{
      scope:fullFileQualificationScope,sourceKey,catalogue,tuningWindows:searchWindows,auditWindows:auditPlan?.windows,
      contentSha256:contentSha256??(await hashOptimStreamSourceIdentity(sourcePath,input,parentSignal)).sha256,
      options:referenceOptions,sameMetricContract:policy.sameOptimizationMetricContract,metricBasis,
      measurementFingerprint,capabilityFingerprint:fingerprint,outputQualityBinding,
      commandFingerprint:point=>optimStreamCommandFingerprint(commandFor(point))}):
      modules.options.jointReference?createJointReferenceObserver(modules.options.jointReference,{
      scope:jointDecisionScope,sourceSha256:sourceKey,catalogue,tuningWindows:searchWindows,auditWindows:auditPlan?.windows,
      options:referenceOptions,sameMetricContract:policy.sameOptimizationMetricContract}):undefined
    const jointForecasts=new Map()
    let nextProbeTraceId = 0, nextJointBatchTraceId = 0, activeJointBatchTraceId
    let lastJointEpoch
    const search = modules.engine.createOptimizationEngine(() => budget.tuningDeadline, modules.options.solverKind)
    const completeProbeMs = []
    let coldPreparationMs = 0
    // The first learning action uses the existing sample length as the
    // refinement unit. No inferred fidelity benefit or convergence claim.
    // Keep the baseline catalogue and the paired refinement receipt separate.
    let fidelityLearning
    const recommendationRefinement={},modelRefinementHistory=[]
    let subsetState,subsetSignature,subsetCostSeconds
    const fidelityHistory = [], baselineFrameReceipts=new Map()
    const fidelityHistoryScope=admitOutputFeedback&&compatibleFeedbackTiming&&!selection&&
      sourceIdentity.kind==='filesystem-v1'&&!modules.options.captureContextEvidence&&!modules.options.compareSolvers&&
      modules.options.solverKind==='anchored-replacement-experimental'
      ?optimStreamMeasurementKey(['ordinary-fidelity-transitions-v1',outputFeedbackScope,policy.MEASUREMENT_VERSION]):undefined
    const historicalFidelityHistory=fidelityHistoryScope
      ?await modules.observationStore.readFidelityTransitions(fidelityHistoryScope,sourceKey):[]
    const terminalAuditScope=fidelityHistoryScope&&grainPolicy==='preserve'&&progressiveBlocks.length>0
      ?optimStreamMeasurementKey(['ordinary-final-audit-reveal-v1',fidelityHistoryScope]):undefined
    const terminalAuditHistory=terminalAuditScope?await modules.observationStore.readAuditRevealTransitions(terminalAuditScope,sourceKey):[]
    const probeRevealScope=terminalAuditScope?optimStreamMeasurementKey(['ordinary-probe-reveal-v1',terminalAuditScope]):undefined
    const probeRevealHistory=probeRevealScope?await modules.observationStore.readTuningProbeReveals(probeRevealScope,sourceKey):[]
    const refinementRevealScope=terminalAuditScope?optimStreamMeasurementKey(['ordinary-refinement-reveal-v1',terminalAuditScope]):undefined
    const refinementRevealHistory=refinementRevealScope?refinementContinuationHistory(historicalFidelityHistory,
      await modules.observationStore.readAuditRevealTransitions(refinementRevealScope,sourceKey)):[]
    const continuationRunIdentity=fidelityHistoryScope?optimStreamMeasurementKey(['ordinary-continuation-run-v1',randomUUID()]):undefined
    const tuningForecastRunIdentity=tuningForecastScope?(continuationRunIdentity??optimStreamMeasurementKey(['ordinary-continuation-run-v1',randomUUID()])):undefined
    const jointAuditRevealScope=admitOutputFeedback&&concurrentProbes&&grainPolicy==='preserve'&&!selection&&
      sourceIdentity.kind==='filesystem-v1'&&!modules.options.captureContextEvidence&&!modules.options.compareSolvers&&
      modules.options.solverKind==='anchored-replacement-experimental'&&progressiveBlocks.length>1&&batchCostScope
      ?jointAuditContinuationScope(outputFeedbackScope,jointDecisionScope,modules.deviceScheduler.maxScoreCapacity):undefined
    const jointAuditRevealHistory=jointAuditRevealScope?await modules.observationStore.readJointAuditReveals(jointAuditRevealScope,sourceKey):[]
    const jointAuditRunIdentity=jointAuditRevealScope?optimStreamMeasurementKey(['joint-audit-run-v1',randomUUID()]):undefined
    const terminalAuditShadow=[]
    let continuationProjection
    let contextTrial
    const contextAcquisition=modules.options.captureContextEvidence?{gates:{},maxNominated:0}:undefined
    const contextGate=(reason,evidence)=>{
      if(contextAcquisition)contextAcquisition.gates[reason]=(contextAcquisition.gates[reason]??0)+1
      if (!reason.startsWith('selected-')) progress?.('acquisition-gate', { gate: reason, wholeDomainStop: 'not-evaluated', ...evidence })
      return false
    }
    const measuredBatchHistory={refine:historyForKind('refine'),qualify:historyForKind('qualify'),mixed:historyForKind('mixed'),'probe-refine':historyForKind('probe-refine'),'probe-qualify':historyForKind('probe-qualify')},measuredActionBatches=[]
    const rememberFrames=(key,frames)=>{
      baselineFrameReceipts.delete(key)
      baselineFrameReceipts.set(key,frames)
      // Retain at most the latest concurrent pair's frame vectors.
      while(baselineFrameReceipts.size>2)baselineFrameReceipts.delete(baselineFrameReceipts.keys().next().value)
    }
    const fidelityProgress=createNestedFidelityProgression({
      candidateKey:policy.candidateEncodingKey,baseWindows:searchWindows,baseScope:measurementScope,
      ...(samplingPlanKey&&!reviewDirectory&&strictTuningWindowEligible()&&contentSampling?.strata?.every(row=>Array.isArray(row.revealOrder))?{
        frozenPanel:{identity:samplingPlanKey,sourceKey,strata:contentSampling.strata,candidateWindows:contentSampling.candidateWindows,
          sameBinding:measurement.sameTuningWindowBinding,validBounds:measurement.isFinitePanelBounds,bounds:measurement.finitePanelBounds,
          sameBase:(row,samples)=>measurement.sameFrozenPanelBase(row,samples,{candidateWindows:contentSampling.candidateWindows,selected:costWindowSlots,windows:searchWindows,complete:true})}}:{}),
      async planNext(previous){
        const windowSeconds=previous[0].durationSeconds*2
        const reserved=[...auditPlan.windows]
        if(output||anchoredAudit)reserved.push(...measurement.planMeasuredSampleWindows(analysis.durationMs,
          COMPLETED_OUTPUT_VALIDATION_POSITIONS,modules.config.transcoding.sampleDurationSeconds))
        const request={inputPath:sourcePath,durationMs:analysis.durationMs,
          positions:previous.map(w=>(w.startSeconds+w.durationSeconds/2)*1000/analysis.durationMs),
          windowSeconds,signal:searchSignal,refinement:{previous,reserved}}
        let windows
        try{
          windows=measurement.planNextRefinedTuningWindows(request,1/analysis.video.frameRate)
        }catch(error){
          if(!/^(Refinement requires|Previous tuning window overlaps|Requested refinement)/.test(error.message))throw error
        }
        const expanded=measurement.planExpandedTuningWindows(request)
        return [[windows,'context-extension'],[expanded,'temporal-expansion']].flatMap(([panel,kind])=>
          panel?[{windows:panel,kind,scope:scopeForWindows(panel,'refinement')}]:[])
      }
    })
    const frozenSlotPreparations=new Map()
    const frozenSlotEvidence=async(slot)=>{
      if(frozenSlotPreparations.has(slot))return frozenSlotPreparations.get(slot)
      const window=contentSampling.candidateWindows[slot],baseIndex=costWindowSlots.indexOf(slot)
      const argumentsForWindow={positions:[(window.startSeconds+window.durationSeconds/2)*1000/analysis.durationMs],
        durationSeconds:window.durationSeconds,sampleWindows:[window],frozenSlot:slot,requestSignal:searchSignal}
      const preparation=baseIndex>=0?sourcePreparation:{samples:[]}
      let basis=preparation.metricBasis
      if(baseIndex<0)return undefined
      if(!await sourceUnchanged())throw new Error('Source changed before frozen-slot receipt inspection')
      const {source,reference}=preparation.samples[baseIndex>=0?baseIndex:0]
      const binding=measurement.tuningWindowBinding({sourceSha256:sourceKey,measurement:measurementFingerprint,metricMode,
          durationMs:analysis.durationMs,referenceFilter},slot,window,source,reference)
      const authority=createTuningWindowReceiptAuthority({sourceKey,windows:[window],slots:[slot],scopeForWindows,timingMode,
        observationStore:modules.observationStore,sourceUnchanged})
      const evidence={binding,basis,authority,preparation,argumentsForWindow}
      frozenSlotPreparations.set(slot,evidence)
      return evidence
    }
    // Numerical high-tier payoff and real lower-tier staging eligibility are distinct.
    const nominationAdmission = row=>recommendationTier(row)!==undefined
    const initialRecommendationOptions = { sourceBytes:Number(input.size),durationSeconds:analysis.durationMs/1000,
      retainedBytesPerSecond,maximumVideoRate:maximumOutputBytesPerSecond,
      candidateKey:policy.candidateEncodingKey,comparable:policy.isComparableOptimStreamObservation,
      qualityBasis:grainPolicy === 'remove' ? 'primary-reference' : 'symmetric-filtered', recommendationTier:acquisitionTier }
    const projectionRun=createRunRecommendationProjection(initialRecommendationOptions,analysis.durationMs)
    projectionRun.select(measuredRecommendationPoints(fidelityProgress.project(measured),initialRecommendationOptions),initialRecommendationOptions)
    // Historical four-axis sensitivity is explicit research, never a
    // default or a consequence of the approved VMAF review bands.
    const qualifiedWidths=qualifiedSearchCalibration?.empiricalResolution.widths
    const outcomeTopologyPolicy = qualifiedWidths?{qualityMean:qualifiedWidths.qualityMean,qualityP5:qualifiedWidths.qualityP5,
      savingsRelative:qualifiedWidths.savingsRelative,savingsAbsoluteBytes:qualifiedWidths.savingsRelative*Number(input.size),
      encodeTimeRelative:qualifiedWidths.encodeTimeRelative,encodeTimeAbsoluteSeconds:qualifiedWidths.encodeEffortSecondsPerSourceSecond*analysis.durationMs/1000,
      policyId:qualifiedSearchCalibration.fingerprint}:modules.options.outcomeTopologyPolicy
    const outcomeResolution = outcomeTopologyPolicy
      ? createOptimizationOutcomeResolution({
        policy: outcomeTopologyPolicy,
        sourceBytes: Number(input.size), sourceDurationSeconds: analysis.durationMs / 1000,
      })
      : undefined
    const spaceSaverAdmission=spaceSaverProjection?policy.optimStreamSpaceSaverAdmission(qualityProfile,Number(input.size)):undefined
    const terminalPolicy=anchoredAudit&&!modules.options.jointPayoffIntegration&&(!outcomeResolution||qualifiedSearchCalibration)&&
      Math.abs((maximumOutputBytesPerSecond+retainedBytesPerSecond)*analysis.durationMs/1000/Number(input.size)-1)<=1e-12
    const fidelityOptions={...initialRecommendationOptions,
      ...(spaceSaverAdmission?{spaceSaverAdmission}:{}),
      get effortReference(){return projectionRun.source.effortReference},
      ...(outcomeResolution?{outcomeResolution}:{})}
    let reentryState
    const finalistAvailable=()=>Boolean(committedAuditPanel?.pendingWork||protectedAuditPanel?.pendingWork||hasSealedFinalistPanel(reentryState))
    const learnFidelity = async (decision,probeNomination) => {
      continuationProjection=undefined
      latestJointEconomics=undefined
      qualifiedAlternativeCoverage=undefined
      latestJointPanelDecision=undefined
      const boundedTiming=decision?.boundedUnknownTiming
      if (decision?.reason === 'objective-no-time-fit'&&!boundedTiming) return contextGate('new-coordinate-time-boundary')
      // An optimistic terminal bound is an unpriced nomination, not a
      // supported payoff. The common selector can consider it only after
      // comparable priced actions, subject to independent audit reserves.
      // A raw structural frontier cannot price recourse on the empty
      // first-admissible gate projection. Retain the existing audit reserve
      // and wait for comparable action value rather than mixing objectives.
      if (decision?.recommendationPhase?.firstAdmissibleDiscovery && decision?.recommendationPhase?.phase !== 'recommendation-search'&&!boundedTiming)
        return contextGate('unpriced-first-admissible-recourse')
      if (decision?.acquisitionScope?.observationalCoverage?.selectedPending&&
          (!terminalPolicy&&!boundedTiming)) return contextGate('unpriced-observational-coverage')
      const stage = decision?.acquisitionScope?.stage
      const controlContrast = stage === 'control-contrast'
      if (stage && stage !== 'unrestricted' && !controlContrast) return contextGate('restricted-'+stage)
      if (search.solverKind !== 'anchored-replacement-experimental' || capture || !auditPlan?.independent)
        return contextGate('ineligible-research-mode-or-audit')
      if (!(maximumOutputBytesPerSecond > 0)) return contextGate('missing-measured-positive-video-budget')
      const options=fidelityOptions
      const qualityBasis=options.qualityBasis
      const modelStarted=performance.now()
      const qualityRows=fidelityProgress.project(measured)
      const decisionRows=qualityRows.filter(row=>acquisitionTier(row)!==undefined)
      const rawPoints=measuredRecommendationPoints(decisionRows,options)
      const initialSet=projectionRun.select(rawPoints,options)
      if(!initialSet||!rawPoints||!measured.length){
        if(boundedTiming){
          const choice=selectBoundedUnknownTimingAction({decision,probeNomination,remainingSeconds:
            Math.max(0,(budget.tuningDeadline-performance.now())/1000),candidateKey:policy.candidateEncodingKey})
          if(choice?.kind==='unresolved-timing'){
            contextGate('selected-bounded-unknown-timing')
            return false
          }
          if(choice==='reselect-probe')return choice
          return finalistAvailable()?'defer-to-finalists':'unresolved-action-selection'
        }
        return contextGate('missing-comparable-measured-projection')
      }
      const points=collapseEquivalentRecommendationPoints(rawPoints,options)
      const coldQualityDiscovery=initialSet.keys.length===0
      const signature=JSON.stringify(points)
      if(subsetSignature!==signature){
        subsetSignature=signature
        subsetState=undefined
        recommendationRefinement.current=undefined
      }
      const preferredKeys=terminalPolicy?undefined:compatibleRefinedKeys(points,recommendationRefinement.current,initialSet)
      const set=preferredKeys?selectRecommendationPointSet(rawPoints,{...options,preferredKeysByCardinality:preferredKeys}):initialSet
      // Reuse the acquisition's actual frozen projection. A diagnostic
      // must not solve the same measured recommendation set again.
      if(probeRevealScope&&!controlContrast)continuationProjection={axes:set.axes,effortReference:set.effortReference,
        measuredCount:measured.length}
      const selectorSeconds=(performance.now()-modelStarted)/1000
      const pool=coldQualityDiscovery?undefined:nominateAuditReplacementPool(decisionRows,set,options)
      // Include oversized but scored coordinates: their sampled size is
      // not a proof of whole-file infeasibility. Missing quality remains
      // unresolved. Expand beyond the replacement shortlist at the end of
      // new-coordinate search, or when evaluating convergence.
      const domainRows=measured.filter(policy.isComparableOptimStreamObservation)
      const domainKeys=domainRows.map(policy.candidateEncodingKey)
      const auditProgress=new Map(domainRows.map(row=>[policy.candidateEncodingKey(row),
        qualificationReceipts.progress(row,progressiveBlocks.length,measurement.poolProgressiveAuditCandidate)]))
      // Capture the actual tuning-time audit exposure as well as the final
      // audit loop. A prefix envelope must cover every eligible adaptive
      // decision in the reference trajectory, not only the last panel.
      if(!controlContrast&&(jointEnvelope||referenceObserver)&&lastJointEpoch?.measuredCount===measured.length&&
          lastJointEpoch?.attemptedCount===attempted.size){
        const auditRows=domainRows.flatMap(row=>{
          const progress=auditProgress.get(policy.candidateEncodingKey(row))
          return progress?.usable&&!progress.rejected&&progress.pooled?[progress.pooled]:[]
        })
        if(auditRows.length){
          referenceObserver?.observe({measured,forecasts:lastJointEpoch.forecasts,auditRows,effortReference:set.effortReference})
          const auditSet=measuredRecommendationSet(auditRows.filter(highAdmission),{...options,effortReference:set.effortReference,
            includeEffort:set.axes.includes('encode-effort')})
          if(jointEnvelope&&auditSet?.keys.length&&JSON.stringify(auditSet.axes)===JSON.stringify(set.axes))
            latestJointPanelDecision=evaluateLiveJointEpoch({envelope:jointEnvelope,excludedSources:jointExcludedSources,
              scope:jointEvaluationScope,sourceSha256:sourceKey,catalogue,measured,forecasts:lastJointEpoch.forecasts,
              ...options,numericalError:jointNumericalError,auditRows,auditSelectedKeys:auditSet.keys,
              effortReference:set.effortReference})
        }
      }
      const calibratedPanel=calibratedPanelEconomicHeadroom(latestJointPanelDecision,modules.options.jointAuditStop===true)
      const qualityContext=terminalPolicy&&decision?.recommendationPhase?.phase==='quality-discovery'&&
        !decision.prediction?.qualityDiscoveryAcquisition?.qualityGainPerSecond
        ? undefined : matchedQualityFidelityContext(decision,qualityRows,options)
      const qualityProbe=qualityContext?.probe
      // The selected terminal quality action already carries its solver
      // quote. A mismatched fidelity projection cannot price recourse on
      // its geometry, but must not erase that ordinary action's value.
      const qualityReceipt=decision?.prediction?.qualityDiscoveryAcquisition
      const terminalQualityPhase=terminalPolicy&&decision?.recommendationPhase?.phase==='quality-discovery'
      const qualityOnlyProbe=terminalQualityPhase&&!qualityContext&&
        qualityReceipt?.qualityBasis===qualityBasis&&compareQualityAnchorValues(qualityReceipt.qualityGainPerSecond,[0,0,0])>0
        ? {...recommendationProbe(decision,undefined),qualityGainPerSecond:qualityReceipt.qualityGainPerSecond} : undefined
      const fullActions=terminalPolicy||Boolean(qualityContext)||coldQualityDiscovery||!decision?.point||latestJointDecision?.statisticallyAdequate===true||calibratedPanel!==undefined||
        decision?.recommendationPhase?.economicBound?.stop===true
      const nominatedKeys=new Set(pool?.keys??set.keys)
      const alternatives=domainRows.filter(row=>recommendationQuality(row,qualityBasis)&&
        (fullActions||nominatedKeys.has(policy.candidateEncodingKey(row))))
      const fidelityActions=await fidelityProgress.inventory(domainRows,
        key=>probeWallMsByCandidate.get(key),searchSignal)
      const alternativeKeys=new Set(alternatives.map(policy.candidateEncodingKey))
      const candidates=fidelityActions.filter(({state,status})=>status==='pending'&&
        alternativeKeys.has(policy.candidateEncodingKey(state.origin)))
      const fidelityModelRows=qualityContext?.modelRows??qualityRows
      const lane = row => policy.candidateDeviceKey(row)
      const primaryAdmission=typeof options.recommendationTier==='function'
      const pairSupport=pairs=>fidelityPairSupport(pairs,{qualityBasis,primaryAdmission})
      const compatiblePairs = ({state,plan}) => {
        const local=fidelityHistory.filter(entry=>entry.pair&&!entry.reused&&
          entry.executionContext==='single-action'&&entry.transitionKey===plan.transitionKey&&
          entry.lane===lane(state.origin)).map(entry=>entry.pair)
        if(pairSupport(local)>=2)return local
        const prior=historicalFidelityPairs(historicalFidelityHistory,{sourceKey,
          candidateKey:policy.candidateEncodingKey(state.origin),geometry:fidelityTransferGeometry(state,plan)})
        return prior.length?prior:local
      }
      const phase=decision?.recommendationPhase?.phase
      const prediction=decision?.prediction?.recommendationAcquisition
      const valuation=decision?.recommendationPhase?.marginalValuation
      // A priced new coordinate and a paired refinement must share the
      // same phase and frozen utility axes. Never compare coverage or
      // unrelated quality-discovery scores to replacement utility.
      const comparablePhase=phase==='recommendation-search'||phase==='estimated-economic-stop'
      const utilityPhase=comparablePhase?'recommendation-search':phase==='quality-discovery'||coldQualityDiscovery?'quality-discovery':undefined
      const projection=prediction??(comparablePhase?{axes:set.axes,effortReference:set.effortReference}:undefined)
      const projectionMatches=projection&&JSON.stringify(projection.axes)===JSON.stringify(set.axes)&&projection.effortReference===set.effortReference
      const probe=qualityProbe??recommendationProbe(decision,
        comparablePhase&&projectionMatches&&prediction?prediction.gainPerSecond:undefined)
      const rawProposedAcquisition=qualityOnlyProbe??probe
      const proposedAcquisition=rawProposedAcquisition&&decision?.point
        ?{...rawProposedAcquisition,candidateKey:policy.candidateEncodingKey(decision.point)}:rawProposedAcquisition
      // Restricted probing must not imply evidence that the whole domain is
      // exhausted. It may compete with an already measured candidate's
      // independent audit using the same comparable utility and elapsed cost.
      if (controlContrast&&!terminalPolicy) {
        const readiness = controlContrastAuditProgress(decision, projectionMatches, proposedAcquisition, Boolean(qualityProbe))
        if (readiness.blockers.length) return contextGate('control-contrast-no-comparable-probe', {
          controlContrast: { ...readiness, projectionPresent: Boolean(projection), measuredCandidates: measured.length },
        })
      }
      if(contextAcquisition)contextAcquisition.maxNominated=Math.max(contextAcquisition.maxNominated,candidates.length)
      const incrementalPrices=new Map()
      const estimates=(qualityContext||comparablePhase&&projectionMatches)?candidates.flatMap(candidate=>{
        const {state,plan,key}=candidate
        const coordinate=policy.candidateEncodingKey(state.origin)
        const known=[...(windowCosts.get(coordinate)?.windows.values()??[])].flatMap(row=>row.binding?[row.binding]:[])
        const reusedSlots=plan.kind==='temporal-expansion'?plan.windows.flatMap((window,index)=>known.some(binding=>
          binding.sourceKey===sourceKey&&binding.startSeconds===window.startSeconds&&binding.durationSeconds===window.durationSeconds)?[index]:[]):[]
        const pairs=compatiblePairs(candidate)
        if(reusedSlots.length){
          const exactLocal=fidelityHistory.filter(entry=>entry.key===coordinate&&entry.transitionKey===plan.transitionKey&&entry.pair&&!entry.reused&&entry.executionContext==='single-action').map(entry=>entry.pair)
          const exactHistorical=historicalFidelityPairs(historicalFidelityHistory,{sourceKey,candidateKey:coordinate,geometry:fidelityTransferGeometry(state,plan)})
          const price=estimateIncrementalFidelitySeconds(exactLocal,plan.windows.length,reusedSlots)??
            estimateIncrementalFidelitySeconds(exactHistorical,plan.windows.length,reusedSlots)
          if(price===undefined)return []
          incrementalPrices.set(key,price)
        }
        const estimate=estimateFidelityAction(fidelityModelRows,state.row,pairs,{...options,
          ...(qualityContext?qualityContext.valuation:{effortReference:projection.effortReference,expectedAxes:projection.axes}),
          canContinue:()=>!searchSignal.aborted&&performance.now()<budget.tuningDeadline,
          baselineWallMs:state.wallMs,incrementalCostSeconds:incrementalPrices.get(key),primaryAdmission})
        return estimate?[{...estimate,kind:'refine',row:state.origin,actionKey:key}]:[]
      }):[]
      const opportunityRate=valuation?.phase==='recommendation-search'&&projectionMatches&&
        valuation.effortReference===projection.effortReference?valuation.rate:
        qualityProbe&&valuation?.phase==='quality-discovery'&&valuation.effortReference===undefined?valuation.rate:undefined
      // Price the next reserved qualification block on the same projection.
      // It remains separate evidence, not a fresh independent test after
      // adaptive use. Subsequent matched blocks are owned by the final audit.
      // Ordinary staging freezes the replacement pool before any holdout reveal.
      const qualificationCandidates=!stagingDiscovery&&!coldQualityDiscovery&&progressiveBlocks.length?alternatives.flatMap(row=>{
        const key=policy.candidateEncodingKey(row),progress=auditProgress.get(key),block=progress.nextBlock
        if(progress.rejected||progress.complete||!progress.usable||
          qualificationAttempted.has(JSON.stringify([key,block])))return []
        const baseline=progress.pooled??row
        const baselineWallMs=block?progress.elapsedMs:probeWallMsByCandidate.get(key)
        return [{row,block,baseline,baselineWallMs}]
      }):[]
      // A priced continuation uses the actually revealed pooled prefix.
      // This mixed-fidelity panel is model evidence only, not qualification.
      shadowQualificationEpoch(decision?.point,qualificationCandidates,set,phase)
      const qualificationModelRows=measured.map(row=>auditProgress.get(policy.candidateEncodingKey(row))?.pooled??row)
      // Reuse already-exposed first-block measurements as model evidence, not
      // as a newly revealed prefix or independent validation. Later blocks need
      // their actual pooled parent, not an isolated audit measurement.
      if(!cachedAuditPairs&&qualificationCandidates.some(candidate=>candidate.block===0)&&reusableAuditCache){
        const hits=await modules.observationStore.readProgressiveAuditBlocks(progressiveBlocks[0].scope,
          domainRows,metricBasis,timingMode,row=>commandFor(row))
        cachedAuditPairs=domainRows.flatMap(row=>{
          const key=policy.candidateEncodingKey(row),receipt=hits.get(key)
          const result=receipt?.result
          if(!result?.sample||result.sample.screeningOnly)return []
          const pooled=measurement.poolProgressiveAuditCandidate([result])
          const pair=pooled&&measuredAuditPair(row,pooled,{...measurementPairOptions,baselineScope:measurementScope,
            refinedScope:prefixScope(1),baselineWallMs:probeWallMsByCandidate.get(key),refinedWallMs:receipt.elapsedMs})
          return pair&&Number.isFinite(pair.baselineWallMs)&&Number.isFinite(pair.refinedWallMs)?[{lane:lane(row),pair}]:[]
        })
        trace?.('cached-audit-pair-support',{block:0,cachedBlocks:hits.size,compatiblePairs:cachedAuditPairs.length})
      }
      const auditPairs=({row,block})=>{
        const matching=entry=>entry.pair&&entry.lane===lane(row)
        const current=qualificationHistory.filter(entry=>entry.block===block&&matching(entry))
        const prior=block===0?cachedAuditPairs?.filter(matching)??[]:[]
        return [...new Map([...prior,...current].map(entry=>[entry.pair.key,entry.pair])).values()]
      }
      const unpricedAuditReasons={}
      const recordUnpricedAudit=(reason,details)=>{
        unpricedAuditReasons[reason]=(unpricedAuditReasons[reason]??0)+1
        if(details)trace?.('audit-valuation-unpriced',{reason,...details})
      }
      const frozenQualityTargets=qualityProbe?new Map(decisionRows.map(row=>[policy.candidateEncodingKey(row),row])):undefined
      const qualificationTarget=({row,baseline})=>{
        if(!frozenQualityTargets)return baseline
        const target=frozenQualityTargets.get(policy.candidateEncodingKey(row))
        return target?.sampleResponseFingerprint&&target.sampleResponseFingerprint===baseline.sampleResponseFingerprint?target:undefined
      }
      const qualificationEstimates=(comparablePhase&&projectionMatches||qualityProbe)?qualificationCandidates.flatMap(candidate=>{
        const {row,block,baselineWallMs}=candidate
        // Only replace the response on which the quality probe was priced.
        // An existing audit prefix or a refined tuning response is a different
        // comparison unless its actual nomination is in that frozen panel.
        const target=qualificationTarget(candidate)
        if(!target){
          recordUnpricedAudit('frozen-target-evidence-mismatch')
          return []
        }
        const pairs=auditPairs(candidate)
        const estimate=estimateFidelityAction(qualityProbe?qualityRows:qualificationModelRows,target,pairs,{...options,
          ...(qualityProbe?{qualityDiscoveryProjection:qualityProbe.qualityProjection,
            canContinue:()=>!searchSignal.aborted&&performance.now()<budget.tuningDeadline}:
            {effortReference:projection.effortReference,expectedAxes:projection.axes}),actionKind:'qualify',baselineWallMs,primaryAdmission,onUnpriced:recordUnpricedAudit})
        return estimate?[{...estimate,kind:'qualify',row,block}]:[]
      }):[]
      if(!(comparablePhase&&projectionMatches||qualityProbe)&&qualificationCandidates.length)
        unpricedAuditReasons['incomparable-qualification-phase-or-projection']=qualificationCandidates.length
      const modelSnapshot=subsetState?.snapshot()
      const numericalGap=Math.max(0,...(modelSnapshot?.bounds??set.bounds).map(b=>b.gap))
      const modelCost=subsetCostSeconds??selectorSeconds
      const previousModel=modelRefinementHistory.filter(row=>row.signature===signature)
      const modelGain=previousModel.length?previousModel.reduce((sum,row)=>sum+row.gain,0)/previousModel.length:undefined
      const modelAction=!terminalPolicy&&!controlContrast&&comparablePhase&&projectionMatches&&numericalGap>0&&Number.isFinite(modelCost)&&modelCost>0&&
        !modelSnapshot?.complete
        ?{kind:'model-refinement',costSeconds:modelCost,
          gainPerSecond:modelGain===undefined?undefined:Math.min(numericalGap,modelGain)/modelCost}:undefined
      const modelPriced=modelAction&&Number.isFinite(modelAction.gainPerSecond)?[modelAction]:[]
      const pricing=decision?.recommendationPhase?.probePricing
      // The shadow calibration epoch can precede a fidelity or audit reveal.
      // Economic stopping uses only the current frozen projection.
      const remainingUtility=projectionMatches?(calibratedPanel?.remainingUtility??
        decision?.recommendationPhase?.remainingUtility):undefined
      const fidelityPrices=new Map(estimates.map(row=>[row.actionKey,row]))
      const qualificationPrices=new Map(qualificationEstimates.map(row=>[policy.candidateEncodingKey(row.row),row]))
      const pairedFrozenSlots=fidelityProgress.pairedFrozenSlots(domainRows,options,policy.candidateFamilyKey)
      const remainingTuning=()=>Math.max(0,(budget.tuningDeadline-performance.now())/1000)
      const coldActions=candidates.filter(candidate=>(qualityContext||comparablePhase&&projectionMatches)&&fidelityPairSupport(compatiblePairs(candidate),{qualityBasis:options.qualityBasis})<2&&
        (fullActions||set.keys.includes(policy.candidateEncodingKey(candidate.state.origin))))
        .map(({state,plan,key})=>({kind:'refine',row:state.origin,actionKey:key,costSeconds:state.wallMs/1000,
          pairSupport:fidelityPairSupport(compatiblePairs({state,plan,key}),{qualityBasis:options.qualityBasis}),pairGeometry:fidelityTransferGeometry(state,plan)&&plan.transitionKey,evidence:'cold-start-paired-learning'}))
      if(strictWindowCosts&&pairedFrozenSlots.length){
        const rows=new Map(domainRows.map(row=>[policy.candidateEncodingKey(row),row]))
        const rateFor=(key,window)=>{
          const values=windowCosts.get(key)?.windows
          const timings=costWindowSlots.flatMap((slot,index)=>searchWindows[index].durationSeconds===window.durationSeconds&&values?.has(slot)?[values.get(slot)]:[])
          return timings.length?Math.max(...timings.map(row=>row.elapsedMs/1000/row.durationSeconds)):undefined
        }
        const next=pairedFrozenSlots.find(action=>action.observedSlots&&action.reason!=='failed-frozen-slot-receipt'&&action.candidates.every(key=>Number.isFinite(rateFor(key,action.window))))
        if(next&&remainingTuning()>0){
          const cache=new Map(),readReceipt=async(key,slot)=>{const id=JSON.stringify([key,slot]);if(!cache.has(id)){const current=await frozenSlotEvidence(slot),row=rows.get(key);cache.set(id,current&&await current.authority.read(current.binding,row,current.basis,commandFor(row)))}return cache.get(id)}
          const evidence=await frozenSlotEvidence(next.slot)
          if(evidence){
            const action=await fidelityProgress.priceFrozenPair(next,readReceipt,key=>rateFor(key,next.window)*evidence.binding.sampledDurationSeconds)
            if(action.missing?.length===0&&await fidelityProgress.advanceFrozenPair(action,readReceipt)){
              if(!tuningEvidence.some(w=>w.startSeconds===next.window.startSeconds&&w.durationSeconds===next.window.durationSeconds))tuningEvidence.push({...next.window,label:'frozen-refinement'})
            }else if(action.kind==='frozen-slot-pair'&&action.costSeconds<=remainingTuning())coldActions.push(action)
          }
        }
      }
      const fidelityDomain=summarizeMeasuredActionDomain('fidelity',[...fidelityActions,...pairedFrozenSlots].map(row=>row.key),[...fidelityActions.map(({key,status})=>{
        const price=fidelityPrices.get(key)
        return {key,status,costSeconds:price?.costSeconds,gainPerSecond:price?.gainPerSecond,
          reason:status==='unresolved'?'failed-refinement':price?undefined:'missing-compatible-refinement-price'}
      }),...pairedFrozenSlots])
      if(pairedFrozenSlots.length)fidelityDomain.pairedFrozenSlots=pairedFrozenSlots
      const qualificationDomain=summarizeMeasuredActionDomain('qualification',domainKeys,domainRows.map(row=>{
        const key=policy.candidateEncodingKey(row),progress=auditProgress.get(key),price=qualificationPrices.get(key)
        // A rejected audit coordinate is resolved in that audit scope only.
        const status=progress.complete||progress.rejected?'resolved':
          !progress.usable||qualificationAttempted.has(JSON.stringify([key,progress.nextBlock]))?'unresolved':'pending'
        return {key,status,costSeconds:price?.costSeconds,gainPerSecond:price?.gainPerSecond,
          reason:stagingDiscovery?'reserved-for-independent-validation':status==='unresolved'?'incomplete-audit-receipt':price?undefined:'missing-compatible-audit-price'}
      }))
      const measuredPairDomain=(kind,rows,domain,prices)=>{
        const unresolved=new Set(domain.unresolved.map(row=>row.key)),devices=new Map()
        for(const {key,row} of rows){
          const price=prices.get(key)
          if(!price&&!unresolved.has(key))continue
          const gpuId=row.gpuId??null
          if(gpuId===null&&!automaticPipeline)continue
          const d=devices.get(gpuId)??{gpuId,pending:0,priced:0}
          d.pending++
          if(price?.costSeconds>0){d.priced++;d.minimumCostSeconds=Math.min(d.minimumCostSeconds??Infinity,price.costSeconds)}
          devices.set(gpuId,d)
        }
        return summarizeConcurrentActionDomain([...devices.values()],measuredBatchHistory[kind],
          modules.deviceScheduler?.maxScoreCapacity??1,concurrentProbes,true,automaticPipeline)
      }
      const mixedPanel=buildMixedMeasuredActionPanel(measured,fidelityModelRows,
        domainRows.flatMap(row=>{const pooled=auditProgress.get(policy.candidateEncodingKey(row))?.pooled;return pooled?[pooled]:[]}),
        policy.candidateEncodingKey)
      const mixedByKey=new Map(mixedPanel.map(row=>[policy.candidateEncodingKey(row),row]))
      const describeRefine=action=>{
        const candidate=candidates.find(row=>row.key===action.actionKey)
        const {state}=candidate
        return {target:state.row,pairs:compatiblePairs(candidate),baselineWallMs:state.wallMs,
          incrementalCostSeconds:incrementalPrices.get(action.actionKey)}
      }
      const describeQualify=action=>{
        const candidate=qualificationCandidates.find(row=>policy.candidateEncodingKey(row.row)===policy.candidateEncodingKey(action.row)&&row.block===action.block)
        return {target:candidate.baseline,pairs:auditPairs(candidate),baselineWallMs:candidate.baselineWallMs}
      }
      const describeMixed=action=>action.kind==='refine'?describeRefine(action):describeQualify(action)
      const mixedCompatible=action=>mixedByKey.get(policy.candidateEncodingKey(action.row))===describeMixed(action).target
      // Only exact baseline matches can be priced jointly. Pending
      // incompatible/omitted actions retain unresolved cost coverage.
      const fidelityDomainRows=fidelityActions.map(({key,state})=>({key,row:state.origin}))
      const auditDomainRows=domainRows.map(row=>({key:policy.candidateEncodingKey(row),row}))
      const mixedActions=(rows,domain,prices)=>{
        const byCoordinate=new Map(),unresolved=new Set(domain.unresolved.map(item=>item.key))
        for(const {key,row} of rows){
          const price=prices.get(key)
          if(!price&&!unresolved.has(key))continue
          const coordinate=policy.candidateEncodingKey(row)
          const current=byCoordinate.get(coordinate)
          const cost=price&&mixedCompatible(price)?price.costSeconds:Infinity
          byCoordinate.set(coordinate,{key:coordinate,gpuId:row.gpuId??null,
            costSeconds:Math.min(current?.costSeconds??Infinity,cost)})
        }
        // Only one branch can participate per coordinate. The singleton
        // domain still inventories every missing/failed branch individually.
        return [...byCoordinate.values()]
      }
      const probeMeasuredDomain=(kind,rows,domain,prices)=>summarizeProbeMeasuredConcurrentDomain(pricing?.devices,
        mixedActions(rows,domain,prices),measuredBatchHistory[kind],1,concurrentProbes,false,automaticPipeline)
      // Batch ratios learned only by device are scheduling priors. They
      // cannot certify exact action geometry for the new refinement domain.
      const experimentalRefinements=concurrentProbes&&fidelityActions.some(({plan,status})=>plan&&status!=='excluded')
      const concurrentDomain=controlContrast?undefined:combineConcurrentActionDomains([
        ...(experimentalRefinements?[{kind:'concurrent',complete:false,pending:0,priced:0,
          reason:'exact-refinement-batch-cost-coverage-unverified'}]:[]),
        decision?.concurrentPricing??{kind:'concurrent',complete:!concurrentProbes,pending:concurrentProbes?undefined:0,priced:concurrentProbes?undefined:0},
        measuredPairDomain('refine',fidelityDomainRows,fidelityDomain,fidelityPrices),
        measuredPairDomain('qualify',auditDomainRows,qualificationDomain,qualificationPrices),
        summarizeMixedConcurrentDomain(mixedActions(fidelityDomainRows,fidelityDomain,fidelityPrices),
          mixedActions(auditDomainRows,qualificationDomain,qualificationPrices),measuredBatchHistory.mixed,
          modules.deviceScheduler?.maxScoreCapacity??1,concurrentProbes,automaticPipeline),
        probeMeasuredDomain('probe-refine',fidelityDomainRows,fidelityDomain,fidelityPrices),
        probeMeasuredDomain('probe-qualify',auditDomainRows,qualificationDomain,qualificationPrices)])
      const actionDomains=[
        {kind:'probe',complete:pricing!==undefined&&decision?.acquisitionScope?.stage==='unrestricted'&&
          decision?.recommendationPhase?.coverage==='model-covered'&&
          decision?.resolution?.unresolvedAttempted.length===0,
          pending:pricing?.total,priced:pricing?.priced,minimumCostSeconds:pricing?.minimumCostSeconds},
        fidelityDomain,qualificationDomain,
        concurrentDomain,
        {kind:'model-refinement',
          complete:modelSnapshot?.complete===true||numericalGap===0||modelPriced.length===1,
          pending:modelSnapshot?.complete===true||numericalGap===0?0:1,
          priced:modelSnapshot?.complete===true||numericalGap===0?0:modelPriced.length,
          minimumCostSeconds:modelPriced[0]?.costSeconds},
      ]
      if(qualifiedSearchCalibration&&latestJointPanelDecision?.statisticallyAdequate&&latestJointPanelDecision.provisional===false&&
        decision?.recommendationPhase?.phase==='recommendation-search'&&actionDomains[0].complete===true&&
        actionDomains.slice(1).every(domain=>domain?.complete===true&&domain.pending===0)&&
        !committedAuditPanel?.pendingWork&&!protectedAuditPanel?.pendingWork&&!pendingAuditExpansion?.pendingWork){
        const resolved=policy.resolvedOptimizationCoordinateKeys(measured,sampledSavingsRejections,search.unsupportedKeys)
        const pendingKeys=catalogue.map(policy.candidateEncodingKey).filter(key=>!resolved.has(key))
        const covered=new Set(latestJointPanelDecision.coveredCoordinateKeys)
        if(pendingKeys.length>0&&pendingKeys.length===pricing.total&&pendingKeys.every(key=>covered.has(key)))
          qualifiedAlternativeCoverage={measuredCount:measured.length,attemptedCount:attempted.size,
            evaluation:latestJointPanelDecision,coveredEvidenceActionKeys:pendingKeys.map(key=>`probe:${key}`)}
      }
      latestJointEconomics=controlContrast||qualityProbe?undefined:evaluateJointActionEconomics({
        remainingUtility,domains:actionDomains,
      })
      if (latestJointEconomics) {
        latestJointEconomics.measuredActionDomains={fidelity:fidelityDomain,qualification:qualificationDomain}
        latestJointEconomics.utilityBasis=projectionMatches&&calibratedPanel?calibratedPanel.basis:'model-estimated-utility'
      }
      const logContinuation = () => {
        const convergence = summarizeConvergenceDiagnostics({ recommendationSet: set, decision,
          measuredCount: measured.length, attemptedCount: attempted.size, unsupportedCount: search.unsupportedKeys.size,
          unresolvedCount: Math.max(0, attempted.size - measured.length - search.unsupportedKeys.size),
          qualityBasis, previousConvergence })
        previousConvergence = { value: convergence.anchoredHypervolume, projection: convergence.anchoredHypervolumeProjection }
        return continuationEconomicsProgress({
        economics: latestJointEconomics, domains: actionDomains, controlContrast, qualityDiscovery: Boolean(qualityProbe),
        projectionMatches: projectionMatches||Boolean(qualityProbe), axes: qualityProbe?['mean','p5']:set.axes,
        effortReference: qualityProbe?undefined:set.effortReference, remainingUtility, opportunityRate, valuation,
        convergence,
      })}
      const logAcquisitionDecision = auditAcquisition => progress?.('acquisition-decision', acquisitionDecisionProgress({
        acquisitionScope: stage, continuation: logContinuation(), auditAcquisition, auditPlan,
        plannedBlocksPerCandidate: progressiveBlocks.length, reservePlan: lastFinalistReserve,
        retainedReserveMs: budget.reserveMs, remainingMs: Math.max(0,budget.totalDeadline-performance.now()),
      }))
      const concurrentMeasured=[]
      if(!controlContrast&&concurrentProbes&&projectionMatches&&comparablePhase){
        const bestRate=Math.max(0,proposedAcquisition?.gainPerSecond??0,
          ...estimates.map(a=>a.gainPerSecond),...qualificationEstimates.map(a=>a.gainPerSecond))
        const pricePair=(kind,actions,modelRows,describe)=>{
          const pair=nominateConcurrentRefinement(actions,{candidateKey:policy.candidateEncodingKey,history:measuredBatchHistory[kind],
            pipelinedPairs:automaticPipeline,scoreCapacity:modules.deviceScheduler.scoreCapacity,mixedKinds:kind==='mixed',
            remainingSeconds:searchBudgetMs===undefined?Infinity:Math.max(0,(budget.tuningDeadline-performance.now())/1000)})
          if(!pair)return
          const started=performance.now()
          const available=searchBudgetMs===undefined?Infinity:Math.max(0,(budget.tuningDeadline-started)/1000)
          const economic=bestRate>0?1/bestRate-pair.costSeconds:Infinity
          const planningSeconds=Math.min(pair.costSeconds,available-pair.costSeconds,economic)
          if(!(planningSeconds>0))return
          const estimate=estimateJointFidelityAction(modelRows,pair.actions.map(describe),{...options,
            effortReference:projection.effortReference,expectedAxes:projection.axes,batchCostSeconds:pair.costSeconds,
            canContinue:()=>!searchSignal.aborted&&performance.now()-started<planningSeconds*1000})
          const planningCostSeconds=(performance.now()-started)/1000
          if(!estimate)return
          const costSeconds=estimate.costSeconds+planningCostSeconds
          concurrentMeasured.push({...pair,...estimate,kind:'measured-pair',actionKind:kind,costSeconds,
            planningCostSeconds,gainPerSecond:estimate.gain/costSeconds})
        }
        pricePair('refine',estimates,fidelityModelRows,describeRefine)
        pricePair('qualify',qualificationEstimates,qualificationModelRows,describeQualify)
        // Reprice each eligible action on the exact same frozen panel
        // before nominating a heterogeneous pair. A stage-specific rate
        // cannot rank a pair on a different decision state.
        const mixedPrices=[...estimates,...qualificationEstimates].filter(mixedCompatible).flatMap(action=>{
          const description=describeMixed(action)
          const estimate=estimateFidelityAction(mixedPanel,description.target,description.pairs,{...options,
            effortReference:projection.effortReference,expectedAxes:projection.axes,baselineWallMs:description.baselineWallMs,incrementalCostSeconds:description.incrementalCostSeconds})
          return estimate?[{...action,...estimate}]:[]
        })
        pricePair('mixed',mixedPrices,mixedPanel,describeMixed)
      }
      // A quality-only quote and a different recourse payoff cannot be
      // compared. All supported comparable actions use the same selector;
      // an optimistic bound enters as an unpriced ordinary nomination.
      const selectionOptions={probe:proposedAcquisition,
        ...(terminalQualityPhase?{phase:'quality-discovery'}:{}),
        refinements:qualityOnlyProbe?[]:[...estimates,...concurrentMeasured],
        qualification:qualityOnlyProbe?[]:qualificationEstimates,
        modelRefinement:qualityOnlyProbe?[]:modelPriced,cold:coldActions,
        remainingSeconds:searchBudgetMs===undefined?Infinity:Math.max(0,(budget.tuningDeadline-performance.now())/1000)}
      const choice=boundedTiming
        ?selectBoundedUnknownTimingAction({decision,probeNomination,
          refinements:selectionOptions.refinements,qualification:selectionOptions.qualification,
          modelRefinement:selectionOptions.modelRefinement,cold:coldActions,
          remainingSeconds:selectionOptions.remainingSeconds,candidateKey:policy.candidateEncodingKey})
        :selectRecommendationAction(selectionOptions)
      if(choice==='reselect-probe')return choice
      const dispatch=recommendationDispatchDisposition(choice,proposedAcquisition,undefined,finalistAvailable())
      shadowConcurrentQualificationEpoch(probeNomination,qualificationCandidates,
        concurrentMeasured.find(row=>row.actionKind==='qualify'),set,phase,pricing?.total)
      // An explicit decline of the priced nomination is not a request to
      // dispatch it anyway. Unpriced/omitted actions still prohibit a
      // whole-domain economic stop; proceed to independent finalists.
      contextGate('selected-'+dispatch)
      if(progress)logAcquisitionDecision(auditAcquisitionProgress({
        qualificationDomain, eligible: qualificationCandidates.length, unpricedReasons: unpricedAuditReasons, opportunityRate, probe: proposedAcquisition, qualification:qualificationEstimates, choice, finalistAvailable:finalistAvailable(),
      }))
      if(dispatch==='defer-to-finalists'||dispatch==='unresolved-action-selection')return dispatch
      if(dispatch==='unresolved-timing'){
        contextGate('selected-bounded-unknown-timing')
        return false
      }
      if(choice?.kind==='model-refinement'){
        const started=performance.now()
        subsetState??=createMeasuredSubsetRefinement(points,{effortReference:set.effortReference})
        const before=subsetState.snapshot(),after=subsetState.step()
        const costSeconds=(performance.now()-started)/1000
        subsetCostSeconds=costSeconds>0?costSeconds:undefined
        recommendationRefinement.current={coordinateKeys:points.map(row=>row.key),axes:after.axes,
          effortReference:after.effortReference,keysByCardinality:after.keysByCardinality}
        const gain=Math.max(...after.bounds.map((b,i)=>b.lower-before.bounds[i].lower))
        const receipt={signature,units:after.units,costSeconds,gain,complete:after.complete,
          bounds:after.bounds,evidence:after.evidence,optimalityCertified:false}
        modelRefinementHistory.push(receipt)
        trace?.('model-refinement',{...receipt,signature:undefined})
        return true
      }
      const observeActionUtility=async (beforeRows,afterRows,costSeconds)=>{
        if(!utilityPhase||utilityPhase==='recommendation-search'&&!projectionMatches)return
        const before=measuredRecommendationPoints(beforeRows,options),after=measuredRecommendationPoints(afterRows,options)
        if(!before||!after)return
        const utility=await search.recordMeasuredMarginalUtility(before,after,{
          phase:utilityPhase,effortReference:utilityPhase==='recommendation-search'?projection.effortReference:undefined,
          costSeconds})
        if(utility) trace?.('measured-action-marginal-utility',utility)
      }
      const actionCostSeconds=()=> (performance.now()-modelStarted+(decision?.optimizerWallMs??0))/1000
      const executeMeasuredAction=async(choice,executionContext='single-action')=>{
      if(choice?.kind==='frozen-slot-pair'){
        const rows=new Map(domainRows.map(row=>[policy.candidateEncodingKey(row),row]))
        const receiptCache=new Map()
        const readReceipt=async(key,slot)=>{const id=JSON.stringify([key,slot]);if(!receiptCache.has(id)){const current=await frozenSlotEvidence(slot),row=rows.get(key);receiptCache.set(id,await current.authority.read(current.binding,row,current.basis,commandFor(row)))}return receiptCache.get(id)}
        const writeReceipt=async(key,slot)=>{const current=await frozenSlotEvidence(slot),row=rows.get(key);await measureRows([row],{...current.argumentsForWindow,preparation:current.preparation,phase:'refinement',reuseWindowReceipts:true});receiptCache.delete(JSON.stringify([key,slot]));return readReceipt(key,slot)}
        return fidelityProgress.executeFrozenPair(choice,readReceipt,writeReceipt,remainingTuning)
      }
      if(choice?.kind==='qualify'){
        const candidate=choice.row,key=policy.candidateEncodingKey(candidate),block=choice.block
        const previous=qualificationCandidates.find(row=>policy.candidateEncodingKey(row.row)===key&&row.block===block)
        if(!previous)throw new Error('Qualification action lost its frozen prefix')
        qualificationAttempted.add(JSON.stringify([key,block]))
        const {row:unusedRow,kind:unusedKind,...action}=choice
        const receipt=executionContext==='single-action'
          ?await measureAuditReveal(candidate,block,searchSignal,projection??set)
          :await qualificationReceipts.measure(candidate,block,searchSignal)
        const progress=qualificationReceipts.progress(candidate,progressiveBlocks.length,measurement.poolProgressiveAuditCandidate)
        const audited=progress.nextBlock===block+1?progress.pooled:undefined
        const pair=audited&&measuredAuditPair(previous.baseline,audited,{...measurementPairOptions,
          baselineScope:block?prefixScope(block):measurementScope,refinedScope:prefixScope(block+1),
          baselineWallMs:previous.baselineWallMs,refinedWallMs:receipt.elapsedMs})
        const fromTuning=audited&&measuredAuditPair(candidate,audited,{...measurementPairOptions,
          baselineScope:measurementScope,refinedScope:prefixScope(block+1),
          baselineWallMs:probeWallMsByCandidate.get(key),refinedWallMs:progress.elapsedMs})
        const evidence={key,lane:lane(candidate),block,action,pair,fromTuning,status:pair?'paired':progress.rejected?'rejected':'unresolved',
          elapsedMs:receipt.elapsedMs,reused:receipt.reused,executionContext,adaptiveExposure:true}
        qualificationHistory.push(evidence)
        if(receipt.reused) transferablePrefix = false
        if(pair&&!receipt.reused&&executionContext==='single-action'){
          const before=qualityProbe?decisionRows:qualificationModelRows
          const after=before.map(row=>policy.candidateEncodingKey(row)===key?audited:row)
          await observeActionUtility(before,after,actionCostSeconds())
        }
        if(fromTuning)auditDiscrepancies.set(lane(candidate),accumulatePairedDiscrepancy(auditDiscrepancies.get(lane(candidate)),fromTuning))
        trace?.('qualification-action',evidence)
        return true
      }
      if(choice?.kind!=='refine')return false
      const anchor=choice.row,anchorKey=policy.candidateEncodingKey(anchor)
      const candidate=candidates.find(row=>row.key===choice.actionKey)
      if(!candidate)throw new Error('Refinement action lost its frozen evidence')
      const {state,plan}=candidate
      const {row:unusedRow,kind:unusedKind,...action}=choice
      searchSignal.throwIfAborted()
      const refinementStarted=performance.now()
      const continuationRefinement=executionContext==='single-action'?shadowRefinementCompletion(anchor,state,plan,projection??set):undefined
      const record=async(receipt,refinedRow)=>{
        fidelityProgress.settle(state,{row:refinedRow,plan,wallMs:receipt.pair?.refinedWallMs,paired:Boolean(receipt.pair)})
        if(receipt.pair){
          // New decision evidence invalidates earlier utility bounds.
          recommendationRefinement.current=undefined
          latestJointDecision=undefined
          lastJointEpoch=undefined
        }
        fidelityLearning={...receipt,level:state.level,transitionKey:plan.transitionKey,lane:lane(anchor),key:anchorKey,action,executionContext}
        fidelityHistory.push(fidelityLearning)
        const pair=receipt.pair,geometry=fidelityTransferGeometry(state,plan)
        const persistPair=fidelityHistoryScope&&geometry&&pair&&!receipt.reused&&executionContext==='single-action'&&
          state.row.sampleResponseFingerprint&&refinedRow?.sampleResponseFingerprint
        const after=continuationRefinement&&pair?continuationPoint(refinedRow):undefined
        const pairIdentity=persistPair?optimStreamMeasurementKey(['fidelity-transition-v1',sourceKey,anchorKey,
          pair.baselineScope,pair.refinedScope,state.row.sampleResponseFingerprint,refinedRow.sampleResponseFingerprint]):undefined
        const continuation=pairIdentity&&continuationRefinement&&after?{
          pairIdentity,runIdentity:continuationRunIdentity,lane:lane(anchor),auditScope:auditMeasurementScope,
          geometry:continuationRefinement.geometry,before:continuationRefinement.prefix,after}:undefined
        if(persistPair){
          if(!await sourceUnchanged())throw new Error('Source changed before persisting fidelity transition')
          await modules.observationStore.recordFidelityTransition(fidelityHistoryScope,{
            identity:optimStreamMeasurementKey(['fidelity-replicate-v1',pairIdentity,continuationRunIdentity]),
            pairIdentity,sourceKey,candidateKey:anchorKey,geometry,pair,
            ...(anchor.sampleResponseFingerprint?{lineage:{anchorScope:measurementScope,
              anchorResponseFingerprint:anchor.sampleResponseFingerprint,baselineResponseFingerprint:state.row.sampleResponseFingerprint,
              refinedResponseFingerprint:refinedRow.sampleResponseFingerprint,
              commandFingerprint:optimStreamCommandFingerprint(commandFor(anchor))}}:{}),
            ...(continuation?{continuation}:{})})
        }
        if(continuationRefinement&&!receipt.reused&&!receipt.reusedWindowCount&&!continuation){
          if(!await sourceUnchanged())throw new Error('Source changed before recording refinement reveal')
          const commandFingerprint=optimStreamCommandFingerprint(commandFor(anchor))
          await modules.observationStore.recordAuditRevealTransition(refinementRevealScope,{
            identity:optimStreamMeasurementKey(['refinement-reveal-v1',continuationRunIdentity,anchorKey,plan.transitionKey,
              continuationRefinement.prefix.responseFingerprint]),
            sourceKey,runIdentity:continuationRunIdentity,candidateKey:anchorKey,lane:lane(anchor),
            geometry:continuationRefinement.geometry,auditScope:auditMeasurementScope,commandFingerprint,
            anchorResponseFingerprint:anchor.sampleResponseFingerprint,before:continuationRefinement.prefix,
            ...(after?{after}:{}),outcome:after?'completed':'unresolved',
            costSeconds:(receipt.refinedWallMs??(performance.now()-refinementStarted))/1000})
        }
        if(receipt.reusedWindowCount || receipt.reused) transferablePrefix = false
        if(receipt.pair&&!receipt.reused&&executionContext==='single-action')
          await observeActionUtility(fidelityModelRows,fidelityProgress.project(measured),actionCostSeconds())
        if(receipt.fromBaseline)fidelityDiscrepancies.set(lane(anchor),accumulatePairedDiscrepancy(fidelityDiscrepancies.get(lane(anchor)),receipt.fromBaseline))
        trace?.('fidelity-learning',fidelityLearning)
        return true
      }
      const {windows,scope:refinedScope}=plan
      const baselineWallMs=state.wallMs,windowSeconds=windows[0].durationSeconds
      const positions=windows.map(w=>(w.startSeconds+w.durationSeconds/2)*1000/analysis.durationMs)
      // Exclude actual revealed windows (including cached evidence) from an
      // independent output panel; a denied action does not expose frames.
      const recordExposedWindows=()=>{
        for(const window of windows)if(!tuningEvidence.some(w=>w.startSeconds===window.startSeconds&&w.durationSeconds===window.durationSeconds))
          tuningEvidence.push({...window,label:'refinement'})
      }
      const started = performance.now()
      let refined, refinedWallMs, reused = false, reusedWindowCount = 0, incrementalTiming
      const refinedFrames = []
      if (measurementKey && !session && !isolatedJointEvidence&&!freshReference) {
        const cached = await modules.observationStore.readExact(refinedScope, [anchor], metricBasis, timingMode,
          sampleCutoff(maximumOutputBytesPerSecond), commandFor, new Set(), row => Boolean(recommendationQuality(row, qualityBasis)))
        refined = cached.measurements[0]?.candidate
        refinedWallMs = cached.measurements[0]?.dispatchWallMs
        reused = Boolean(refined)
        if (!refined && cached.sizeLowerBounds.length) {
          recordExposedWindows()
          return record({ status: 'sample-size-rejected', baselineScope: state.scope, refinedScope,
            windows, sizeLowerBounds: cached.sizeLowerBounds, reused: true })
        }
      }
      if (!refined) {
        const estimate = action.costSeconds*1000
        if (searchBudgetMs !== undefined && (estimate === undefined || estimate > budget.tuningDeadline - performance.now())) return false
        recordExposedWindows()
        const preparation = { samples: [] }
        const measure = () => measureRows([anchor], { positions, durationSeconds: windowSeconds,
          preparation, requestSignal: searchSignal, phase: 'refinement', sampleWindows: windows,
          reuseWindowReceipts:plan.kind==='temporal-expansion',
          onFidelityFrames: (index, row) => { refinedFrames[index] = row },
          maximumSampleRate: maximumOutputBytesPerSecond })
        let result
        try {
          result = await measure()
        } catch (error) {
          if (searchSignal.aborted || !(error instanceof measurement.CandidateMeasurementError)) throw error
          return record({ status: 'unresolved', reason: error.message, baselineScope: state.scope, refinedScope, windows })
        }
        refinedWallMs = performance.now() - started
        refined = result.candidates[0]
        reusedWindowCount = result.tuningWindowEvidence?.reusedSlots ?? 0
        if(reusedWindowCount>0&&reusedWindowCount<windows.length&&plan.kind==='temporal-expansion'&&
          result.tuningWindowEvidence.recordedSlots===windows.length){
          incrementalTiming={elapsedMs:refinedWallMs,windowCount:windows.length,
            reusedSlots:result.tuningWindowEvidence.timingRows.filter(row=>row.reused).map(row=>row.slot).sort((a,b)=>a-b)}
        }
        if (measurementKey && !session) {
          if (!await sourceUnchanged()) throw new Error('Source changed before persisting refinement evidence')
          if (refined) await modules.observationStore.upsertMeasured(refinedScope, refined,
            { ...(reusedWindowCount>0?{probeWallMs:result.tuningWindowEvidence.recordedWindowElapsedMs}:
              {probeWallMs:refinedWallMs,dispatchWallMs:refinedWallMs,stageTimings:result.stageTimings}),timingMode }, () => commandFor(refined))
          for (const rejection of result.sampledSavingsRejections ?? []) {
            if (sizeRejectionSource && measurement.isSampledSavingsImpossible(rejection.prefixOutputBytes,
              rejection.plannedSampleDurationSeconds, sizeRejectionSource.maximumVideoRate))
              await modules.observationStore.upsertSizeRejection(refinedScope, sizeRejectionSource, rejection, timingMode, commandFor(rejection))
          }
        }
        if (!refined) {
          return record({ status: result.sampledSavingsRejections?.length ? 'sample-size-rejected' : 'unresolved',
            baselineScope: state.scope, refinedScope, windows, sampledSavingsRejections: result.sampledSavingsRejections, refinedWallMs })
        }
      }
      if(reused)recordExposedWindows()
      // A mixed reused/fresh panel supplies exact quality evidence and the actual
      // incremental action wall time, not an uninterrupted full-panel timing pair.
      const refinementPairOptions={...measurementPairOptions,refinedScope,refinedWallMs:reusedWindowCount>0?undefined:refinedWallMs}
      const measuredPair=measuredFidelityPair(state.row,refined,{...refinementPairOptions,baselineScope:state.scope,baselineWallMs})
      const pair=measuredPair&&incrementalTiming?{...measuredPair,incrementalTiming}:measuredPair
      const fromBaseline=pair&&measuredFidelityPair(anchor,refined,{...refinementPairOptions,baselineScope:measurementScope,
        baselineWallMs:probeWallMsByCandidate.get(anchorKey)})
      const previousFrames=baselineFrameReceipts.get(anchorKey)
      const matchedFrames=pair&&previousFrames?matchedFidelityFrameEvidence(previousFrames,refinedFrames):undefined
      if(modules.options.captureContextEvidence&&!contextTrial&&!reused&&executionContext==='single-action'&&
        plan.kind==='context-extension'&&matchedFrames?.matchedInterior)
        contextTrial={anchor,parentScope:state.scope,childScope:plan.scope,parentWindows:state.windows,childWindows:windows}
      baselineFrameReceipts.delete(anchorKey)
      if(pair&&refinedFrames.length)rememberFrames(anchorKey,refinedFrames)
      return record({status:pair?'paired':'insufficient-evidence',windows,reused,pair,fromBaseline,matchedFrames,refinedWallMs,
        ...(reusedWindowCount>0?{reusedWindowCount,timingBasis:'incremental-window-reuse'}:{}),
        refinementKind:plan.kind,probabilitySampling:false,
        matchedFrameStatus:matchedFrames?'observed':'unavailable-or-ambiguous',baselineScope:state.scope,refinedScope},refined)
      }
      // For an overlapping batch use one actual elapsed cost and one
      // joint outcome on the same model panel, never its individual gains.
      const actualMixedPanel=()=>buildMixedMeasuredActionPanel(measured,fidelityProgress.project(measured),
        measured.flatMap(row=>{const pooled=qualificationReceipts.progress(row,progressiveBlocks.length,
          measurement.poolProgressiveAuditCandidate).pooled;return pooled?[pooled]:[]}),policy.candidateEncodingKey)
      const acquisitionActions=actions=>actions.map(action=>action.kind==='refine'?
        {...action,...candidates.find(row=>row.key===action.actionKey),row:action.row}:action)
      if(choice?.kind==='probe-measured-pair'){
        const jointAcquisition=beginJointAcquisition(acquisitionActions([choice.probeAction,choice.action]),projection??set)
        const history=choice.action.kind==='refine'?fidelityHistory:qualificationHistory,before=history.length
        return {probeKey:policy.candidateEncodingKey(choice.probeAction.row),
          execute:()=>executeMeasuredAction(choice.action,'concurrent-probe-measured-pair'),
          async settle({probeResolved,companionCompleted,elapsedMs}){
            const evidence=history.slice(before)
            await settleJointAcquisition(jointAcquisition,evidence,elapsedMs,probeResolved)
            const usable=probeResolved&&companionCompleted&&evidence.length===1&&evidence[0].status==='paired'&&!evidence[0].reused
            const compatibleTiming=usable&&!evidence[0].reusedWindowCount
            const freshProbe=!resumedTuningKeys.has(policy.candidateEncodingKey(choice.probeAction.row))
            const receipt={actionKind:choice.actionKind,actionKinds:choice.actions.map(a=>a.kind),
              keys:choice.actions.map(a=>policy.candidateEncodingKey(a.row)),deviceIds:choice.actions.map(a=>a.row.gpuId??null),
              individualPredictedMs:choice.actions.map(a=>a.costSeconds*1000),elapsedMs,predictedMaxMs:choice.predictedMaxMs,
              scoreCapacity:1,planningCostSeconds:choice.planningCostSeconds,estimatedJointGain:choice.gain,
              scenarios:choice.scenarios,compatibleTiming:compatibleTiming&&freshProbe,statisticalCoverage:false,
              ...(!freshProbe||usable&&!compatibleTiming?{timingUnavailableReason:'resumed-tuning-window-receipts'}:{})}
            if(usable){
              if(freshProbe&&compatibleTiming){
                const rows=measuredBatchHistory[choice.actionKind].get(choice.key)??[]
                rows.push(receipt);measuredBatchHistory[choice.actionKind].set(choice.key,rows)
                await persistBatchCost(choice.actionKind,receipt)
              }
              if(!freshProbe || !compatibleTiming) transferablePrefix = false
              await observeActionUtility(mixedPanel,actualMixedPanel(),elapsedMs/1000+(choice.planningCostSeconds??0))
            }
            measuredActionBatches.push(receipt);trace?.('concurrent-probe-measured-action-batch',receipt)
          }}
      }
      if(choice?.kind!=='measured-pair'){
        const completed=await executeMeasuredAction(choice)
        // A selected refinement which became unaffordable must not dispatch
        // the losing original probe after the decision.
        if(completed)return true
        const disposition=recommendationDispatchDisposition(choice,proposedAcquisition,false,finalistAvailable())
        return disposition==='probe'||disposition==='none'?false:disposition
      }
      const beforeFidelity=fidelityHistory.length,beforeQualification=qualificationHistory.length
      const jointReveal=choice.actions.every(action=>action.kind==='qualify')
        ?beginAuditReveal(choice.actions.map(action=>({candidate:action.row,block:action.block})),projection??set):undefined
      const jointAcquisition=jointReveal?undefined:beginJointAcquisition(acquisitionActions(choice.actions),projection??set)
      const started=performance.now(),results=new Array(choice.actions.length)
      await modules.engine.runOptimizationProbeBatch(choice.actions.map((action,index)=>({action,index})),async({action,index})=>{
        results[index]=await executeMeasuredAction(action,'concurrent-measured-pair')
      })
      const elapsedMs=performance.now()-started,receipts=[...fidelityHistory.slice(beforeFidelity),...qualificationHistory.slice(beforeQualification)]
      if(jointReveal)await settleAuditReveal(jointReveal,choice.actions.map(action=>
        qualificationHistory.slice(beforeQualification).find(row=>row.key===policy.candidateEncodingKey(action.row)&&row.block===action.block)),elapsedMs)
      await settleJointAcquisition(jointAcquisition,receipts,elapsedMs)
      const usable=results.every(Boolean)&&receipts.length===choice.actions.length&&receipts.every(row=>row.status==='paired'&&!row.reused)
      const compatibleTiming=usable&&receipts.every(row=>!row.reusedWindowCount)
      const receipt={actionKind:choice.actionKind,actionKinds:choice.actions.map(a=>a.kind),keys:choice.actions.map(a=>policy.candidateEncodingKey(a.row)),
        deviceIds:choice.actions.map(a=>a.row.gpuId??null),individualPredictedMs:choice.actions.map(a=>a.costSeconds*1000),
        elapsedMs,predictedMaxMs:choice.predictedMaxMs,scoreCapacity:choice.scoreCapacity,
        planningCostSeconds:choice.planningCostSeconds,estimatedJointGain:choice.gain,
        scenarios:choice.scenarios,compatibleTiming,statisticalCoverage:false,
        ...(usable&&!compatibleTiming?{timingUnavailableReason:'resumed-tuning-window-receipts'}:{})}
      if(compatibleTiming){
        const rows=measuredBatchHistory[choice.actionKind].get(choice.key)??[]
        rows.push(receipt);measuredBatchHistory[choice.actionKind].set(choice.key,rows)
        await persistBatchCost(choice.actionKind,receipt)
      }
      if(!compatibleTiming) transferablePrefix = false
      if(usable)await observeActionUtility(mixedPanel,actualMixedPanel(),actionCostSeconds())
      measuredActionBatches.push(receipt);trace?.('concurrent-measured-action-batch',receipt)
      const completed=results.some(Boolean)
      return completed||recommendationDispatchDisposition(choice,proposedAcquisition,false,finalistAvailable())
    }
    const recommendationOptions = { ...initialRecommendationOptions, recommendationTier,
      get effortReference(){return projectionRun.source.effortReference},
      retainedBytesPerSecond,maximumVideoRate:maximumOutputBytesPerSecond,
      candidateKey:policy.candidateEncodingKey,comparable:policy.isComparableOptimStreamObservation,
      qualityBasis:grainPolicy === 'remove' ? 'primary-reference' : 'symmetric-filtered',
      ...(outcomeResolution ? { outcomeResolution } : {}) }
    // Shadow only: an individually complete, feasible independent audit is
    // a potential staging coordinate, not an issued execution approval.
    // Use the actual progressive receipt path; never dispatch extra work.
    const auditProgressFor=row=>qualificationReceipts.progress(row,progressiveBlocks.length,measurement.poolProgressiveAuditCandidate)
    const continuationPrice=(row,key,effortReference,{quality,projectedBytes,excludedSource,excludedSources=[]}={})=>{
      if(!row)return {key,status:'unpriced',reason:'insufficient-compatible-staged-output-evidence'}
      const q=quality??recommendationQuality(row,'symmetric-filtered')
      const durationSeconds=analysis.durationMs/1000,sourceBytes=Number(input.size)
      const bytes=projectedBytes??(recommendationVideoRate(row)+retainedBytesPerSecond)*durationSeconds
      const excluded=new Set([excludedSource,...excludedSources].filter(Boolean))
      const allowed=rows=>excluded.size?rows.filter(r=>!excluded.has(r.sourceKey)):rows
      const model=stagedOutputScenarios(allowed(verifiedOutputHistory),allowed(rejectedOutputHistory),{
        sourceKey,candidateKey:key,lane:policy.candidateDeviceKey(row),metricBasis,windows:auditPlan.windows,
        sameMetricContract:policy.sameOptimizationMetricContract,durationSeconds,sourceBytes,projectedBytes:bytes,quality:q})
      const result=priceStagedOutputAction(model,effortReference)
      return {key,...(result?{status:'priced',...result}:{status:'unpriced',reason:'insufficient-compatible-staged-output-evidence'})}
    }
    const continuationTerminals=effortReference=>measured.flatMap(row=>{
      const p=auditProgressFor(row)
      return p.complete&&p.pooled&&isFeasibleAnchoredRecommendation(p.pooled,recommendationOptions)
        ?[continuationPrice(p.pooled,policy.candidateEncodingKey(row),effortReference)]:[]
    })
    const probeRevealGeometry=()=>JSON.stringify([auditPlan.positions,auditPlan.windows.map(w=>w.durationSeconds),
      samplePositions,searchWindows.map(w=>w.durationSeconds)])
    const continuationState=(history,effortReference)=>{
      const axes=recommendationUtilityAxes(effortReference)
      return {axes,effortReference,terminal:continuationTerminals(effortReference),
        opportunity:estimateOutputOpportunityRate(history,{sourceKey,axes,effortReference})}
    }
    const reportContinuation=(state,action,actionKey,details,reason,event,alternatives=[])=>{
      const {terminal,axes,opportunity}=state
      const continuation=evaluateOutputContinuation({terminal,measurements:[action??{key:actionKey},...alternatives],axes,
        opportunityRate:opportunity?.rate,remainingSeconds:Math.max(0,(budget.totalDeadline-performance.now())/1000)})
      const shadow={...details,opportunity,continuation,measurementPriced:Boolean(action),
        ...(action?{}:{reason}),changesSearch:false,stagingConditional:true}
      terminalAuditShadow.push(shadow);trace?.(event,shadow)
    }
    const revealValuation=(state)=>{
      const {terminal,axes,effortReference}=state
      const before=outputRevealUtility(terminal,axes),after=outputRevealUtility(continuationTerminals(effortReference),axes)
      return before!==undefined&&after!==undefined?{axes,effortReference,before,after}:undefined
    }
    const shadowProbeCompletion=point=>{
      if(!probeRevealScope||!(maximumOutputBytesPerSecond>0))return
      const projection=continuationProjection?.measuredCount===measured.length?continuationProjection:undefined
      // Before the first comparable measured projection, the empty
      // incumbent has only the three quality/savings axes. On a later
      // unbound dispatch retain its evidence, but don't invent a new
      // projection or repeat the selector just for a shadow report.
      if(!projection&&measured.length)return
      const effortReference=projection?.effortReference,state=continuationState(terminalAuditHistory,effortReference)
      const key=policy.candidateEncodingKey(point),geometry=probeRevealGeometry(),{terminal}=state
      const action=priceProbeAuditCompletion(probeRevealHistory,terminalAuditHistory,{
        sourceKey,candidateKey:key,lane:policy.candidateDeviceKey(point),geometry,remainingBlocks:progressiveBlocks.length,
        terminal,sourceBytes:Number(input.size),durationSeconds:analysis.durationMs/1000,retainedRate:retainedBytesPerSecond,
        terminalPrice:scenario=>continuationPrice(point,key,effortReference,scenario)})
      reportContinuation(state,action,JSON.stringify(['probe-audit-completion',key,geometry]),
        {key,kind:'probe-audit-completion'},'insufficient-complete-same-run-probe-audit-evidence','probe-audit-continuation-shadow')
    }
    const continuationPoint=row=>{
      const q=row&&recommendationQuality(row,'symmetric-filtered'),videoRate=row&&recommendationVideoRate(row)
      return q&&row.sampleResponseFingerprint&&Number.isFinite(videoRate)&&videoRate>0
        ?{...q,videoRate,responseFingerprint:row.sampleResponseFingerprint}:undefined
    }
    const shadowRefinementCompletion=(anchor,state,plan,projection)=>{
      if(!refinementRevealScope||!anchor.sampleResponseFingerprint)return undefined
      const audit=auditProgressFor(anchor)
      if(audit.nextBlock!==0||audit.rejected)return undefined
      const prefix=continuationPoint(state.row),transfer=fidelityTransferGeometry(state,plan)
      if(!prefix||!transfer)return undefined
      const auditGeometry=probeRevealGeometry(),geometry=JSON.stringify([transfer,auditGeometry])
      const key=policy.candidateEncodingKey(anchor),effortReference=projection?.effortReference
      const valuationState=continuationState(terminalAuditHistory,effortReference),{terminal}=valuationState
      const action=priceRefinementAuditCompletion(refinementRevealHistory,terminalAuditHistory,{
        sourceKey,candidateKey:key,lane:policy.candidateDeviceKey(anchor),geometry,auditGeometry,
        remainingBlocks:progressiveBlocks.length,prefix,terminal,sourceBytes:Number(input.size),
        durationSeconds:analysis.durationMs/1000,retainedRate:retainedBytesPerSecond,
        terminalPrice:scenario=>continuationPrice(anchor,key,effortReference,scenario)})
      reportContinuation(valuationState,action,JSON.stringify(['refinement-audit-completion',key,geometry]),
        {key,kind:'refinement-audit-completion'},'insufficient-exact-refinement-audit-trajectory','refinement-audit-continuation-shadow')
      return {prefix,geometry}
    }
    const persistProbeReveal=async(point,row,costSeconds)=>{
      if(!probeRevealScope||!(maximumOutputBytesPerSecond>0)||!Number.isFinite(costSeconds)||costSeconds<=0)return
      if(!await sourceUnchanged())throw new Error('Source changed before recording tuning probe reveal')
      const key=policy.candidateEncodingKey(point),commandFingerprint=optimStreamCommandFingerprint(commandFor(point))
      const responseFingerprint=row&&policy.isComparableOptimStreamObservation(row)&&row.sampleResponseFingerprint
      await modules.observationStore.recordTuningProbeReveal(probeRevealScope,{
        identity:optimStreamMeasurementKey(['tuning-probe-reveal-v1',continuationRunIdentity,key,commandFingerprint]),
        sourceKey,runIdentity:continuationRunIdentity,candidateKey:key,lane:policy.candidateDeviceKey(point),geometry:probeRevealGeometry(),
        auditScope:auditMeasurementScope,commandFingerprint,...(responseFingerprint?{responseFingerprint}:{}),
        costSeconds,maximumVideoRate:maximumOutputBytesPerSecond})
    }
    // The progressive receipt cache owns every actual observation. Capture
    // the same frozen prefix and settle the same reveal for both timing
    // regimes; persist each in its existing compatible history scope.
    const auditRevealGeometry=(block,durations,joint)=>JSON.stringify([auditPlan.positions,auditPlan.windows.map(w=>w.durationSeconds),
      joint?durations:durations[0],block,...(block===0?[[samplePositions,searchWindows.map(w=>w.durationSeconds)]]:[])])
    const shadowQualificationEpoch=(point,candidates,set,phase)=>{
      if(!probeRevealScope||!point||!candidates.length||!set.keys.length)return
      const {effortReference}=set,state=continuationState(terminalAuditHistory,effortReference),{terminal,axes,opportunity}=state
      if(JSON.stringify(axes)!==JSON.stringify(set.axes))return
      const probeKey=policy.candidateEncodingKey(point),probeGeometry=probeRevealGeometry()
      const context={sourceKey,terminal,sourceBytes:Number(input.size),durationSeconds:analysis.durationMs/1000,retainedRate:retainedBytesPerSecond}
      const price=(row,key)=>scenario=>continuationPrice(row,key,effortReference,scenario)
      const probe=opportunity?priceProbeAuditCompletion(probeRevealHistory,terminalAuditHistory,{
        ...context,candidateKey:probeKey,lane:policy.candidateDeviceKey(point),geometry:probeGeometry,
        remainingBlocks:progressiveBlocks.length,terminalPrice:price(point,probeKey)}):undefined
      const actions=[{...(probe??{key:JSON.stringify(['probe-audit-completion',probeKey,probeGeometry])}),kind:'probe'}]
      const selected=new Set(set.keys)
      // Reuse the current shortlist. Other coordinates and batches remain
      // omitted, and this counterfactual never enters dispatch or stopping.
      for(const {row,baseline,block} of candidates){
        const key=policy.candidateEncodingKey(row)
        if(!selected.has(key))continue
        const geometry=auditRevealGeometry(block,[baseline.sampledDurationSeconds],false)
        const args={...context,candidateKey:key,lane:policy.candidateDeviceKey(row),geometry,
          prefix:continuationPoint(baseline),remainingBlocks:progressiveBlocks.length-block,terminalPrice:price(row,key)}
        const action=opportunity?priceAuditCompletion(terminalAuditHistory,args):undefined
        actions.push({...(action??{key:JSON.stringify(['audit-completion',key,geometry])}),kind:'audit'})
      }
      if(actions.length<2)return
      const decision=shadowQualificationChoice({terminal,measurements:actions,axes,opportunityRate:opportunity?.rate,
        remainingSeconds:Math.max(0,(budget.totalDeadline-performance.now())/1000)})
      if(!decision)return
      const receipt={...decision,phase,omittedAuditCoordinates:candidates.length-(actions.length-1)}
      // Persist the single-output shadow separately from recommendation-set
      // acquisition and do not dispatch any extra measurement.
      terminalAuditShadow.push({kind:'same-state-probe-audit',...receipt})
      trace?.('qualification-action-shadow',receipt)
    }
    const captureAuditReveal=(actions,projection)=>{
      const joint=Boolean(jointAuditRevealScope),scope=joint?jointAuditRevealScope:terminalAuditScope
      if(!scope||!actions.length||!joint&&actions.length!==1||actions.some(a=>a.block!==actions[0].block)||
        actions[0].block<0||actions[0].block>=progressiveBlocks.length)return undefined
      const effortReference=projection?.effortReference
      if(!joint&&projection?.axes?.join(',')!==(effortReference===undefined?'mean,p5,savings':'mean,p5,savings,encode-effort'))
        return undefined
      const block=actions[0].block,remainingBlocks=progressiveBlocks.length-block
      const ordered=actions.map((a,index)=>({a,index,key:policy.candidateEncodingKey(a.candidate),
        lane:policy.candidateDeviceKey(a.candidate),progress:auditProgressFor(a.candidate)}))
        .sort((a,b)=>a.key.localeCompare(b.key))
      if(ordered.some(m=>m.progress.nextBlock!==block||m.progress.rejected))return undefined
      const members=ordered.map(m=>{
        const baseline=block===0?m.a.candidate:m.progress.pooled
        return {key:m.key,lane:m.lane,commandFingerprint:optimStreamCommandFingerprint(commandFor(m.a.candidate)),
          prefix:continuationPoint(baseline),sampledDurationSeconds:baseline?.sampledDurationSeconds,
          nominationResponseFingerprint:block===0?fidelityProgress.read(m.a.candidate,
            probeWallMsByCandidate.get(m.key)).row.sampleResponseFingerprint:undefined}
      })
      if(members.some(m=>!m.prefix))return undefined
      const geometry=auditRevealGeometry(block,members.map(m=>m.sampledDurationSeconds),joint)
      return {joint,scope,ordered,members,geometry,remainingBlocks}
    }
    const auditContinuationOptions=({ordered,members,geometry,remainingBlocks},{terminal,effortReference})=>({
      sourceKey,geometry,terminal,remainingBlocks,sourceBytes:Number(input.size),members,
      durationSeconds:analysis.durationMs/1000,retainedRate:retainedBytesPerSecond,
      terminalPrice:({key,...scenario})=>continuationPrice(ordered.find(m=>m.key===key).a.candidate,key,effortReference,scenario),
    })
    const jointAuditKey=({members,geometry})=>JSON.stringify(['joint-audit-reveal',
      JSON.stringify(members.map(m=>[m.key,m.lane])),geometry])
    const beginAuditReveal=(actions,projection)=>{
      const capture=captureAuditReveal(actions,projection)
      if(!capture)return
      const {joint,ordered,members,geometry,remainingBlocks}=capture
      const block=actions[0].block,first=members[0],effortReference=projection?.effortReference
      const history=joint?jointAuditRevealHistory:terminalAuditHistory
      const state=continuationState(history,effortReference),options=auditContinuationOptions(capture,state)
      const alternatives=remainingBlocks>1?[priceAdaptiveAuditReveal(history,options)??
        {key:JSON.stringify(['adaptive-audit-reveal',members.map(m=>[m.key,m.lane]),geometry])}]:[]
      if(joint){
        const action=priceJointAuditReveal(history,options)
        reportContinuation(state,action,jointAuditKey(capture),
          {kind:'joint-audit-reveal',keys:members.map(m=>m.key),remainingBlocks},
          'insufficient-compatible-joint-audit-suffix-evidence','joint-audit-continuation-shadow',alternatives)
      }else{
        const {key,lane,prefix}=first
        const action=priceAuditCompletion(history,{...options,candidateKey:key,lane,prefix,
          terminalPrice:scenario=>continuationPrice(ordered[0].a.candidate,key,effortReference,scenario)})
        reportContinuation(state,action,JSON.stringify(['audit-completion',key,geometry]),
          {key,block,remainingBlocks,serialSuffix:true},'insufficient-compatible-audit-suffix-evidence','audit-continuation-shadow',alternatives)
      }
      return {...capture,state}
    }
    const settleAuditReveal=async(capture,receipts,elapsedMs)=>{
      if(!capture||!Number.isFinite(elapsedMs)||elapsedMs<=0)return
      const {joint,scope,ordered,members,geometry,state,remainingBlocks}=capture
      // Cache replays have different cost semantics. Fresh unresolved
      // measurements remain explicit; neither a cache hit nor a missing
      // response is a completed terminal reveal.
      if(ordered.some(m=>receipts[m.index]?.reused))return
      const revealed=ordered.map((m,i)=>{
        const progress=auditProgressFor(m.a.candidate)
        const after=progress.nextBlock===m.a.block+1&&!progress.rejected?continuationPoint(progress.pooled):undefined
        const {key,lane,commandFingerprint,prefix,nominationResponseFingerprint}=members[i]
        return {key,lane,commandFingerprint,before:prefix,...(after?{after}:{}),
          ...(nominationResponseFingerprint?{nominationResponseFingerprint}:{}),
          outcome:after?'completed':progress.rejected?'rejected':'unresolved'}
      })
      const valuation=remainingBlocks===1&&revealed.every(m=>m.outcome!=='unresolved')?revealValuation(state):undefined
      if(!await sourceUnchanged())throw new Error('Source changed before recording audit reveal')
      const survivors=ordered.filter((_,i)=>revealed[i].outcome==='completed')
      const durations=survivors.map(m=>auditProgressFor(m.a.candidate).pooled?.sampledDurationSeconds)
      const nextGeometry=remainingBlocks>1&&survivors.length&&revealed.every(m=>m.outcome!=='unresolved')&&
        durations.every(d=>Number.isFinite(d)&&d>0)?auditRevealGeometry(ordered[0].a.block+1,durations,joint):undefined
      const common={sourceKey,geometry,auditScope:auditMeasurementScope,costSeconds:elapsedMs/1000,
        ...(valuation?{valuation}:{}),...(nextGeometry?{nextGeometry}:{})}
      if(joint){
        await modules.observationStore.recordJointAuditReveal(scope,{
          ...common,identity:optimStreamMeasurementKey(['joint-audit-reveal-v2',jointAuditRunIdentity,randomUUID()]),
          runIdentity:jointAuditRunIdentity,members:revealed})
      }else{
        const {key:candidateKey,...member}=revealed[0]
        await modules.observationStore.recordAuditRevealTransition(scope,{
          ...common,...member,candidateKey,identity:optimStreamMeasurementKey(['audit-reveal-v2',continuationRunIdentity,
            sourceKey,candidateKey,auditMeasurementScope,member.commandFingerprint,member.before.responseFingerprint,
            member.after?.responseFingerprint??member.outcome,randomUUID()]),runIdentity:continuationRunIdentity})
      }
    }
    // Reuse the existing joint receipt relation and terminal evaluator for
    // probe/refinement/qualification mixtures. No second dispatch or cost.
    const captureJointAcquisition=(actions,scoreCapacity)=>{
      if(!jointAuditRevealScope||actions.length<2||!(maximumOutputBytesPerSecond>0))return
      const ordered=actions.map(a=>{
        const row=a.row,key=policy.candidateEncodingKey(row),kind=a.kind
        const progress=auditProgressFor(row),parent=kind==='refine'?a.state?.row:
          kind==='qualify'?(a.block===0?row:progress.pooled):undefined
        return {a,row,key,kind,lane:policy.candidateDeviceKey(row),block:kind==='qualify'?a.block:undefined,
          prefix:continuationPoint(parent),duration:parent?.sampledDurationSeconds,
          transfer:kind==='refine'&&a.state&&a.plan?fidelityTransferGeometry(a.state,a.plan):undefined,
          anchorResponseFingerprint:row.sampleResponseFingerprint,
          commandFingerprint:optimStreamCommandFingerprint(commandFor(row)),progress}
      }).sort((a,b)=>a.key.localeCompare(b.key))
      if(ordered.some(m=>m.kind==='refine'&&(!m.transfer||m.progress.nextBlock!==0||m.progress.rejected)||
        m.kind==='qualify'&&(m.progress.nextBlock!==m.block||m.progress.rejected)||
        m.kind!=='probe'&&!m.prefix))return
      const members=ordered.map(({key,lane,kind,block,prefix})=>({key,lane,kind,block,prefix}))
      const geometry=JSON.stringify([auditPlan.positions,auditPlan.windows.map(w=>w.durationSeconds),
        ordered.map(m=>[m.key,m.lane,m.kind,m.block??null,m.transfer??null,m.duration??null]),
        [samplePositions,searchWindows.map(w=>w.durationSeconds)],scoreCapacity])
      return {ordered,members,geometry}
    }
    const jointAcquisitionKey=({geometry})=>JSON.stringify(['joint-acquisition-completion',geometry])
    const priceCapturedJointAcquisition=({ordered,members,geometry},{terminal,effortReference})=>
      priceJointAcquisitionCompletion(jointAuditRevealHistory,{sourceKey,members,geometry,
        terminal,remainingBlocks:progressiveBlocks.length,sourceBytes:Number(input.size),
        durationSeconds:analysis.durationMs/1000,retainedRate:retainedBytesPerSecond,
        terminalPrice:({key,...scenario})=>continuationPrice(ordered.find(m=>m.key===key).row,key,effortReference,scenario)})
    const beginJointAcquisition=(actions,projection,scoreCapacity=modules.deviceScheduler?.scoreCapacity)=>{
      const capture=captureJointAcquisition(actions,scoreCapacity)
      if(!capture)return
      const state=continuationState(jointAuditRevealHistory,projection?.effortReference)
      const action=priceCapturedJointAcquisition(capture,state)
      reportContinuation(state,action,jointAcquisitionKey(capture),
        {kind:'joint-acquisition-completion',keys:capture.members.map(m=>m.key)},'insufficient-complete-joint-acquisition-trajectory','joint-acquisition-continuation-shadow')
      return capture
    }
    const shadowConcurrentQualificationEpoch=(probeNomination,candidates,auditPair,set,phase,totalProbeCoordinates)=>{
      if(!jointAuditRevealScope||searchSignal.aborted||!probeNomination||!candidates.length||!set.keys.length)return
      const state=continuationState(jointAuditRevealHistory,set.effortReference),{axes,terminal,opportunity}=state
      if(JSON.stringify(axes)!==JSON.stringify(set.axes))return
      const {points,scoreCapacity}=probeNomination
      const batch=captureJointAcquisition(points.map(row=>({kind:'probe',row})),scoreCapacity)
      const probe=batch&&opportunity?priceCapturedJointAcquisition(batch,state):undefined
      const actions=[{...(probe??{key:batch?jointAcquisitionKey(batch):
        JSON.stringify(['unsupported-concurrent-probe',points.map(policy.candidateEncodingKey),scoreCapacity])}),kind:'probe'}]
      const selected=new Set(set.keys),included=new Set()
      const audit=(members)=>{
        const capture=captureAuditReveal(members,set)
        const action=capture&&opportunity?priceJointAuditReveal(jointAuditRevealHistory,auditContinuationOptions(capture,state)):undefined
        for(const {candidate} of members)included.add(policy.candidateEncodingKey(candidate))
        actions.push({...(action??{key:capture?jointAuditKey(capture):
          JSON.stringify(['unsupported-concurrent-audit',members.map(({candidate,block})=>[policy.candidateEncodingKey(candidate),block])])}),
          kind:'audit'})
      }
      for(const {row,block} of candidates)if(selected.has(policy.candidateEncodingKey(row)))audit([{candidate:row,block}])
      if(auditPair)audit(auditPair.actions.map(({row,block})=>({candidate:row,block})))
      if(actions.length<2)return
      const decision=shadowQualificationChoice({terminal,measurements:actions,axes,opportunityRate:opportunity?.rate,
        remainingSeconds:Math.max(0,(budget.totalDeadline-performance.now())/1000),scope:'nominated-concurrent-subset'})
      if(!decision)return
      const receipt={...decision,phase,omittedAlternatives:'unpriced',
        omittedAuditCoordinates:candidates.length-included.size,
        omittedProbeCoordinates:Number.isSafeInteger(totalProbeCoordinates)?Math.max(0,totalProbeCoordinates-points.length):'unknown'}
      terminalAuditShadow.push({kind:'same-state-concurrent-probe-audit',...receipt})
      trace?.('qualification-concurrent-action-shadow',receipt)
    }
    const settleJointAcquisition=async(capture,receipts,elapsedMs,probeResolved=true,completedKeys)=>{
      if(!capture||!Number.isFinite(elapsedMs)||elapsedMs<=0||receipts.some(r=>r.reused||r.reusedWindowCount>0))return
      if(capture.ordered.some(m=>m.kind==='probe'&&resumedTuningKeys.has(m.key))){
        trace?.('historical-cost-unavailable',{kind:'joint-acquisition',keys:capture.ordered.map(m=>m.key),reason:'resumed-tuning-window-receipts'});return
      }
      const members=capture.ordered.map(m=>{
        const {key,lane,kind,block,commandFingerprint,prefix,anchorResponseFingerprint}=m
        const receipt=receipts.find(r=>r.key===key)
        let after,rejected=false,anchor=anchorResponseFingerprint
        if(kind==='probe'){
          const row=probeResolved&&(!completedKeys||completedKeys.has(key))
            ?measured.find(r=>policy.candidateEncodingKey(r)===key):undefined
          after=continuationPoint(row);anchor=after?.responseFingerprint
        }else if(kind==='refine'){
          if(receipt?.status==='paired')after=continuationPoint(fidelityProgress.read(m.row,probeWallMsByCandidate.get(key)).row)
        }else{
          const progress=auditProgressFor(m.row)
          rejected=progress.rejected
          if(receipt&&progress.nextBlock===block+1&&!rejected)after=continuationPoint(progress.pooled)
        }
        return {key,lane,kind,commandFingerprint,...(block===undefined?{}:{block}),
          ...(prefix?{before:prefix}:{}),...(after?{after}:{}),...(anchor?{anchorResponseFingerprint:anchor}:{}),
          outcome:after?'completed':rejected?'rejected':'unresolved'}
      })
      if(!await sourceUnchanged())throw new Error('Source changed before recording joint acquisition reveal')
      await modules.observationStore.recordJointAuditReveal(jointAuditRevealScope,{
        identity:optimStreamMeasurementKey(['joint-acquisition-reveal-v1',jointAuditRunIdentity,randomUUID()]),
        sourceKey,runIdentity:jointAuditRunIdentity,auditScope:auditMeasurementScope,acquisition:true,
        maximumVideoRate:maximumOutputBytesPerSecond,geometry:capture.geometry,members,costSeconds:elapsedMs/1000})
    }
    const measureAuditReveal=async(candidate,index,requestSignal,projection)=>{
      const capture=beginAuditReveal([{candidate,block:index}],projection)
      const started=performance.now()
      const receipt=await qualificationReceipts.measure(candidate,index,requestSignal)
      await settleAuditReveal(capture,[receipt],capture?.joint?performance.now()-started:receipt.elapsedMs)
      return receipt
    }
    const buildTuningRecommendationSet = rows => {
      const admittedRows = rows.filter(nominationAdmission)
      if(capture || !isNativeVmafModel(metricBasis?.model))return undefined
      const points = measuredRecommendationPoints(admittedRows,recommendationOptions)
      const initial = projectionRun.select(points,recommendationOptions)
      const keys = points && compatibleRefinedKeys(points,recommendationRefinement.current,initial)
      return keys ? selectRecommendationPointSet(points,{...recommendationOptions,preferredKeysByCardinality:keys}) : initial
    }
    const auditBatchHistory=historyForKind('audit'),auditBatches=[]
    // A continuation dispatch estimate prices only unseen windows. Audit reserve
    // needs a distinct full-panel projection in the same actual timing units.
    const strictWindowFullPanelMs=(key,dispatchMs)=>{
      if(!costWindowDurations)return undefined
      const total=costWindowPricing.remainingSeconds(undefined)
      const remaining=tuningWindowCosts.remainingSeconds(key)
      if(Number.isFinite(dispatchMs)&&dispatchMs>0&&remaining>0)return scaleRemainingTuningCost(dispatchMs,remaining,total)
      const rows=[...(windowCosts.get(key)?.windows.values()??[])]
      const observed=rows.reduce((sum,row)=>sum+row.durationSeconds,0)
      return observed>0?scaleRemainingTuningCost(rows.reduce((sum,row)=>sum+row.elapsedMs,0),observed,total):undefined
    }

    const auditActionPrice=(action,timingIndex)=>{
      const progress=qualificationReceipts.progress(action.candidate,progressiveBlocks.length,measurement.poolProgressiveAuditCandidate)
      if(progress.rejected||progress.nextBlock>action.block)return undefined // replay existing receipt first
      const key=policy.candidateEncodingKey(action.candidate)
      const strictMs=strictWindowFullPanelMs(key),strictDuration=costWindowPricing?.remainingSeconds(undefined)
      const rate=timingIndex.medianRate(action.candidate)??(Number.isFinite(strictMs)&&strictDuration>0?strictMs/1000/strictDuration:(action.probeMs??probeWallMsByCandidate.get(key))/1000/action.candidate.sampledDurationSeconds)
      return rate*action.window.durationSeconds
    }
    const reserveAuditActionPrice = (action,timingIndex) => {
      const compatibleMs=timingIndex.maximumCompatibleElapsedMs(action.candidate,action.window.durationSeconds)
      if (compatibleMs!==undefined) return compatibleMs/1000
      const key=policy.candidateEncodingKey(action.candidate)
      const probeMs = action.probeMs ?? probeWallMsByCandidate.get(key) ?? strictWindowFullPanelMs(key)
      return coldAuditBlockSeconds(probeMs, action.tuningWindows ?? searchWindows, action.window.durationSeconds)
    }
    const priceReserveOptions=options=>{
      const timingIndex=createAuditTimingPricingIndex(qualificationReceipts.completedTimings())
      return {...options,price:action=>reserveAuditActionPrice(action,timingIndex)}
    }
    let lastFinalistReserve
    let committedAuditPanel, pendingAuditExpansion, protectedAuditPanel
    let initialPanelHandoff=false, retainedCompletedPanel=false, prospectiveAuditDeferralReason, unresolvedActionSelection=false
    let acquisitionWallMs = 0
    let completedProbeWallMs = 0
    // Freeze the refinement coordinates with the actual projected rows.
    // Array identity says nothing about whether a candidate was refined.
    const projectFinalistPanel=()=>anchoredSolver?fidelityProgress.project(measured,{nominationEvidence:true}):
      {rows:measured,refinedNominationEvidence:undefined}
    const reconcileFinalistReserve = async reason => {
      if (!evidenceDrivenReserve || searchSignal.aborted || searchBudgetMs===undefined&&!stagingDiscovery) return
      const {rows,refinedNominationEvidence}=projectFinalistPanel()
      const byKey = new Map(rows.map(row=>[policy.candidateEncodingKey(row),row]))
      let keys = []
      let replacementKeys = []
      let tuningSet, admittedRows, nominatedKeys
      const progressForKey=key=>auditProgressFor(byKey.get(key))
      if (audit && anchoredSolver) {
        tuningSet = buildTuningRecommendationSet(rows)
        admittedRows = rows.filter(nominationAdmission)
        const auditPool = tuningSet ? nominateAuditReplacementPool(admittedRows, tuningSet, recommendationOptions,
          {includeOmittedKeys:stagingDiscovery}) : undefined
        nominatedKeys=auditPool?.keys ?? tuningSet?.keys ?? []
        keys = nominatedKeys.filter(key=>!progressForKey(key).rejected)
        if (auditPool?.omittedKeys?.length && (!reentryState || progressiveAuditHasPendingWork({
          keys:nominatedKeys,nominationCandidates:admittedRows,tuningSet,options:recommendationOptions,progressForKey,nominationAdmission,auditAdmission
        }))) {
          // Use the same measured feasible domain and frozen projection as the
          // actual audit replacement selector, not an extra ranking or gate.
          replacementKeys = auditPool.omittedKeys.filter(key=>{
              const state=auditProgressFor(byKey.get(key))
              return !state.complete&&!state.rejected
            })
        }
      }
      if (audit && !anchoredSolver) {
        const economics = { sourceDurationSeconds:analysis.durationMs/1000,sourceSizeBytes:Number(input.size),
          bytesPerComputeSecond:policy.configuredOptimStreamComputeValue() }
        keys = policy.inBudgetOptimStreamChoices(rows,maximumOutputBytesPerSecond,economics)
          .map(choice=>policy.candidateEncodingKey(choice.candidate))
        const fallback = policy.rankAlternativeMeasuredFinalists(rows,maximumOutputBytesPerSecond,qualityProfile,economics)[0]
        if(fallback) keys.push(policy.candidateEncodingKey(fallback))
      }
      // Hydrate only nominated audit prefixes before pricing their remaining
      // blocks. The receipt cache validates source-bound identity,
      // metric contract, timing mode and command fingerprint; missing or
      // incompatible prefixes remain cold actions.
      const hydrateKeys = [...new Set([...keys, ...(reentryState ? replacementKeys : [])])]
      if (reusableAuditCache && stagingDiscovery && progressiveBlocks.length && hydrateKeys.length) {
        await Promise.all(hydrateKeys.map(key => {
          const candidate = byKey.get(key)
          return candidate ? qualificationReceipts.hydratePrefix(candidate, progressiveBlocks.length, searchSignal) : undefined
        }))
      }
      if(anchoredSolver) {
        keys=keys.filter(key=>!progressForKey(key).rejected)
        replacementKeys=replacementKeys.filter(key=>{
          const state=progressForKey(key)
          return !state.complete&&!state.rejected
        })
      }
      const pendingWork=searchBudgetMs===undefined&&Boolean(tuningSet)&&
        (!reentryState||!hasSealedFinalistPanel(reentryState))&&progressiveAuditHasPendingWork({
          keys:nominatedKeys,nominationCandidates:admittedRows,tuningSet,options:recommendationOptions,
          progressForKey,nominationAdmission,auditAdmission
        })
      const reserveRole = key=>{
        const baseMs = probeWallMsByCandidate.get(key)
        const candidate = byKey.get(key)
        const state = anchoredSolver ? fidelityProgress.read(candidate,baseMs) : undefined
        return {key,probeMs:state?.wallMs ?? baseMs ?? strictWindowFullPanelMs(key),tuningWindows:state?.windows,
          ...(anchoredSolver?{candidate,nextBlock:auditProgressFor(candidate).nextBlock}:{})}
      }
      const roles = [...new Set(keys)].map(reserveRole)
      const reserveOptions = {coldPreparationMs,
        // Replacement catch-up is only actionable after a complete finalist
        // panel. Before that point, reserving every omitted alternative can
        // consume the remaining search budget without producing evidence.
        replacements:reentryState ? replacementKeys.map(reserveRole) : [],
        history:concurrentProbes?auditBatchHistory:undefined,pipelinedPairs:automaticPipeline}
      const plan = anchoredSolver ? planProgressiveReserve(roles,auditPlan?.windows??[],priceReserveOptions(reserveOptions))
        : planActionableFinalistReserve(roles,{completeProbeMs,coldPreparationMs,
          tuningWindowSeconds:searchWindows.reduce((sum,w)=>sum+w.durationSeconds,0),
          auditWindowSeconds:auditPlan?.windows.reduce((sum,w)=>sum+w.durationSeconds,0)??0})
      const previousMs = budget.reserveMs
      const remainingMs=Math.max(0,budget.totalDeadline-performance.now())
      if(stagingDiscovery&&pendingAuditExpansion&&(plan.status==='unpriced-finalist'||plan.reserveMs>remainingMs)) {
        // An unexpected expansion or price overrun cannot displace the panel
        // whose independent measurement was committed before probe dispatch.
        protectedAuditPanel=pendingAuditExpansion
        pendingAuditExpansion=undefined
        budget.reconcileFinalistReserve(remainingMs)
        lastFinalistReserve={...protectedAuditPanel.plan,reason:'prospective-audit-overrun-protected-panel',
          keys:protectedAuditPanel.roles.map(role=>role.key),previousMs,retainedMs:budget.reserveMs,expandedReserveMs:plan.reserveMs,availableMs:0}
        trace?.('finalist-reserve-protected',lastFinalistReserve)
        return
      }
       if(stagingDiscovery&&tuningSet&&(pendingWork||
         ['eligible-finalists','no-eligible-finalist'].includes(plan.status)&&plan.reserveMs<=remainingMs&&roles.length))
        committedAuditPanel={rows:[...rows],refinedNominationEvidence,tuningRows:[...measured],tuningSet,roles,plan,reserveOptions,pendingWork}
       else if(stagingDiscovery&&plan.status==='no-eligible-finalist'&&!roles.length)committedAuditPanel=undefined
      pendingAuditExpansion=undefined
      // If the only actionable finalist has no measured price, spend the
      // actual remaining operational budget on its audit, not a fictional
      // estimated-cost tuning action. This is never economic convergence.
      const amountMs = plan.status === 'unpriced-finalist' ? Math.max(0,budget.totalDeadline-performance.now()) : plan.reserveMs
      if(searchBudgetMs!==undefined){
        if (plan.status === 'unpriced-finalist') budget.reserveForFinalists(searchBudgetMs)
        else budget.reconcileFinalistReserve(amountMs)
      }
      lastFinalistReserve = {...plan,reason,keys:[...new Set(keys)],previousMs,retainedMs:budget.reserveMs,
        releasedMs:Math.max(0,previousMs-budget.reserveMs),availableMs:Math.max(0,budget.tuningDeadline-performance.now())}
      trace?.('finalist-reserve-planned',lastFinalistReserve)
    }
    const prepareWindowCosts=async()=>{
      if(!strictWindowCosts)return
      const started=performance.now()
      const prepared=await measureRows([], {positions:samplePositions,durationSeconds:sampleDurationSeconds,preparation:sourcePreparation,
        requestSignal:searchSignal,prepareOnly:true})
      coldPreparationMs=Math.max(coldPreparationMs,performance.now()-started)
      if(!await sourceUnchanged())throw new Error('Source changed during tuning window hydration')
      costCatalogueIndex=policy.indexActiveOptimStreamSearchCatalogue(catalogue)
      costWindowDurations=sourcePreparation.samples.map(row=>row.source.durationSeconds)
      costWindowPricing=createTuningWindowPricing(costWindowSlots,costWindowDurations)
      if(tuningForecastScope&&!timingQualificationLoaded){
        timingQualificationLoaded=true
        const cohort=registeredCohort
        if(cohort?.plan?.policyScope===fullFilePolicyScope&&cohort.plan.independentTitleGroups?.[sourceKey]&&cohort.plan.timingPolicies?.length){
          const timingEvidence=await modules.observationStore.readTuningTimingEvidence(tuningForecastScope,sourceKey)
          const qualified=new Map()
          for(const family of families.keys()){
            const compatibilityIdentity=tuningTimingCompatibilityIdentity({scope:tuningForecastScope,family,timingMode,
              durations:costWindowDurations,contentContract:sourceContent?.contract})
            const byClass=new Map()
            for(const predictionClass of ['bracket-supported','extrapolation-shadow']){
              const declared=cohort.plan.timingPolicies.filter(p=>p.compatibilityIdentity===compatibilityIdentity&&p.predictionClass===predictionClass)
              if(declared.length!==1)continue
              const envelope=qualifyTuningTimingEnvelope({timingEvidence,cohort,currentSourceKey:sourceKey,
                timingEvidenceScope:tuningForecastScope,compatibilityIdentity,predictionClass,maximumCqBracketDistance:declared[0].maximumCqBracketDistance,alpha:cohort.plan.alpha})
              trace?.('timing-qualification',{family,predictionClass,status:envelope.status,reason:envelope.reason})
              if(envelope.status==='available'&&envelope.qualification==='qualified-independent-timing-reserve'&&
                Number.isFinite(envelope.maximumObservedCqBracketDistance))byClass.set(predictionClass,envelope)
            }
            if(byClass.size)qualified.set(family,byClass)
          }
          if(qualified.size)timingQualificationByFamily=qualified
        }
      }
      const authority=createTuningWindowReceiptAuthority({sourceKey,windows:searchWindows,slots:costWindowSlots,scopeForWindows,timingMode,
        observationStore:modules.observationStore,sourceUnchanged,...(screeningEnabled?{screeningBound,panelSample,panelSupport}:{})})
      const resolvePoint=key=>{const position=costCatalogueIndex.exactPositions(key)[0];return position===undefined?undefined:catalogue[position]}
      const resolved=policy.resolvedOptimizationCoordinateKeys(measured,sampledSavingsRejections,new Set())
      for(const [index,window] of searchWindows.entries()){
        searchSignal.throwIfAborted()
        const {source,reference}=sourcePreparation.samples[index]
        const binding=measurement.tuningWindowBinding({sourceSha256:sourceKey,measurement:measurementFingerprint,metricMode,
          durationMs:analysis.durationMs,referenceFilter},costWindowSlots[index],window,source,reference)
        for(const receipt of await authority.hydrate(binding,prepared.metricBasis,point=>{const legal=resolvePoint(policy.candidateEncodingKey(point));return legal&&commandFor(legal)})){
          const point=resolvePoint(receipt.candidateKey)
          if(point){
            rememberWindowTiming(point,{slot:receipt.binding.slot,durationSeconds:receipt.binding.sampledDurationSeconds,elapsedMs:receipt.elapsedMs,outputBytes:receipt.outputBytes,binding:receipt.binding,screening:receipt.screening,primaryPanelSample:receipt.primaryPanelSample})
            if(receipt.rejectedCandidate&&!resolved.has(receipt.candidateKey)){
              measured.push(receipt.rejectedCandidate);resolved.add(receipt.candidateKey);attempted.add(receipt.candidateKey)
            }
          }
        }
        for(const row of await authority.hydrateRightCensored(binding,key=>{const point=resolvePoint(key);return point&&{point,command:commandFor(point)}})){
          const point=resolvePoint(row.candidateKey)
          if(!point || windowCosts.get(row.candidateKey)?.windows.has(binding.slot))continue
          const state=censoredWindowCosts.get(row.candidateKey)??{point,rows:new Map()}
          const prior=state.rows.get(row.receiptIdentity)
          if(!prior||row.elapsedMs>prior.elapsedMs)state.rows.set(row.receiptIdentity,{...row,binding})
          censoredWindowCosts.set(row.candidateKey,state)
        }
      }
      // All hydrated receipts have passed the existing source/binding/command
      // checks. Reduce the ordered prefix once, then release raw score vectors.
      if(screeningEnabled)for(const state of windowCosts.values()){
        state.panelSupport=panelSupport(state.windows)
        for(const row of state.windows.values())delete row.primaryPanelSample
      }
      for(const row of measured){
        if(!policy.isComparableOptimStreamObservation(row))continue
        const saved=windowCosts.get(policy.candidateEncodingKey(row))?.windows
        const bindings=costWindowSlots.map(slot=>saved?.get(slot)?.binding)
        if(bindings.every(Boolean))fidelityProgress.recordFrozenPrefix(row,{plannedSlots:costWindowSlots.length,recordedSlots:bindings.length,bindings},probeWallMsByCandidate.get(policy.candidateEncodingKey(row)))
      }
      for(const [key,state] of windowCosts){
        if(!resolved.has(key)&&resolveWeightedPanelSize(state))resolved.add(key)
        state.settled=resolved.has(key)
        if(!state.settled){attempted.add(key);probeAdmission.restoreStrictWindow(state.point)}
      }
      trace?.('strict-window-cost-hydration',{coordinates:windowCosts.size,pending:[...windowCosts.keys()].filter(tuningWindowCosts.isPending).length,
        sharedPreparationMs:coldPreparationMs})
    }
    // Hydrate exact strict timings before reserving a prior complete parent's
    // independent audit. Otherwise a resumed parent with no uninterrupted
    // dispatch timing could reserve away the entire preparation allowance.
    if (!sizeAuthorityBlock && !selection) {
      try { await prepareWindowCosts() }
      catch(error){if(!isAbortFrom(error,searchSignal))throw error;parentSignal?.throwIfAborted();searchTimedOut=true}
    }
    await reconcileFinalistReserve('initial-evidence')
    const admitProspectiveAuditExpansion = (decision,nomination) => {
      if(!stagingDiscovery||!evidenceDrivenReserve||searchBudgetMs===undefined||!committedAuditPanel||!nomination.points.length)return true
      // A nominal ceiling prices only the next physical action, not a
      // hypothetical full-panel/audit cost. Preserve the current reserve.
      if(decision?.terminalAcquisitionBound||decision?.acquisitionScope?.observationalCoverage?.selectedPending){
        const estimate=nomination.dispatchEstimates[0],remainingMs=Math.max(0,budget.totalDeadline-performance.now())
        const admitted=nextActionFitsRetainedReserve(nomination,remainingMs,budget.reserveMs,Boolean(reentryState))
        if(!admitted)prospectiveAuditDeferralReason='next-action-does-not-fit-retained-reserve'
        trace?.('prospective-finalist-reserve-admission',{status:admitted?'admitted':'deferred',reason:'retained-reserve-next-action-only',reserveMs:budget.reserveMs,dispatchMs:estimate,remainingMs})
        return admitted
      }
      const prospective=nomination.points.map((candidate,index)=>({key:policy.candidateEncodingKey(candidate),candidate,nextBlock:0,
        probeMs:strictWindowCosts?strictWindowFullPanelMs(policy.candidateEncodingKey(candidate),nomination.dispatchEstimates[index]):nomination.dispatchEstimates[index],tuningWindows:searchWindows}))
      const estimates=nomination.dispatchEstimates
      const dispatchMs=estimates.every(ms=>Number.isFinite(ms)&&ms>0)?
        estimates.reduce((sum,ms)=>sum+ms,0):undefined
      const admission=prospectiveFinalistReserveAdmission({roles:committedAuditPanel.roles,prospective,windows:auditPlan.windows,
        remainingMs:Math.max(0,budget.totalDeadline-performance.now()),dispatchMs,retainedMs:budget.reserveMs,
        options:priceReserveOptions(committedAuditPanel.reserveOptions)})
      trace?.('prospective-finalist-reserve-admission',admission)
      progress?.('prospective-finalist-reserve-admission',{status:admission.status,reason:admission.reason,reserveMs:admission.reserveMs,
        dispatchMs:admission.dispatchMs,requiredMs:admission.requiredMs,remainingMs:admission.remainingMs})
      if(admission.status!=='admitted'){ prospectiveAuditDeferralReason=admission.reason; return false }
      // Reserve before the probe starts so an overrun cannot consume this
      // allocation; reconcile against exact outcomes after it completes.
      pendingAuditExpansion=committedAuditPanel
      budget.reconcileFinalistReserve(admission.reserveMs)
      return true
    }
    const runTemporalContextStudy=async(trial,nominationFingerprint,sampleOnly=false)=>{
      const contextSignal=budget.validationSignal
      if(!trial||!nativeMetric||!sourceKey||!auditPlan?.independent||grainPolicy!=='preserve'||
        referenceFilter||timingMode!=='isolated')
        return {status:'unavailable',reason:'requires-fresh-native-isolated-matched-extension',publicationQualified:false}
      else {
        const identityPrefix=['-v','error','-xerror','-noauto_conversion_filters']
        const cropArgs=(file,start,offset,n,keepPts=false)=>[...identityPrefix,...(keepPts?['-copyts']:[]),'-ss',String(start),'-i',file,
          '-map','0:V:0','-vf','trim=start_frame='+offset+':end_frame='+(offset+n)+(keepPts?'':',setpts=PTS-STARTPTS'),
          '-fps_mode','passthrough','-frames:v',String(n),'-an','-sn','-dn']
        const measureFrames=async(file,start,offset,n,keepPts=false)=>parseTemporalContextFrameHashes(await runner.run(modules.ffmpeg,
          [...cropArgs(file,start,offset,n,keepPts),'-c:v','rawvideo','-threads','1','-enc_time_base','demux',
            '-f','framehash','-hash','sha256','-'],contextSignal))
        const tags=async file=>{
          const info=await readProbeMetadata(measurement,modules.ffprobe,['-v','error','-select_streams','V:0',
            '-show_entries','stream=width,height,pix_fmt,color_range,color_space,color_transfer,color_primaries','-of','json',file],contextSignal)
          const stream=info.streams?.[0]
          if(!stream?.pix_fmt||!(stream.width>0)||!(stream.height>0))throw new Error('Missing native crop video properties')
          return ['width','height','pix_fmt','color_range','color_space','color_transfer','color_primaries'].map(key=>stream[key])
        }
        const cutCenter=async(file,start,offset,n,cut,verifiedFrames)=>{
          // Reuse native frame hashes already measured for this exact input and window.
          const expected=verifiedFrames??await measureFrames(file,start,offset,n)
          if(expected.sequence.length!==n)throw new Error('Short native crop source')
          const before=await tags(file)
          const carrier=temporalCropCarrier(before[3])
          const target=path.join(path.dirname(cut),path.parse(cut).name+carrier.extension)
          await runner.run(modules.ffmpeg,[...cropArgs(file,start,offset,n),'-n','-c:v',carrier.codec,'-threads','1','-enc_time_base','demux',target],contextSignal)
          const [frames,after]=await Promise.all([measureFrames(target,0,0,n),tags(target)])
          if(JSON.stringify(before)!==JSON.stringify(after))
            throw new Error('Native lossless crop changed color metadata')
          if(!sameTemporalContextFrames(expected,frames))
            throw new Error('Native lossless crop changed pixels or frame cadence')
          return {file:target,frames}
        }
        return captureLocalTemporalContext({
          trial,sourcePath,sourceBytes:Number(input.size),workDirectory:directory,signal:contextSignal,sourceUnchanged,
          contentSha256:sourceKey,sourceIdentityKind:sourceIdentity.kind,measureFrames,matchedFrames:matchedFidelityFrameEvidence,cutCenter,sampleOnly,resumeContinuous:!sampleOnly&&modules.options.resumeContextContinuous===true,
          async measureRows(anchor,windows,contextDirectory){
            const frames=[]
            const measured=await measureRows([anchor],{positions:windows.map(w=>(w.startSeconds+w.durationSeconds/2)*1000/analysis.durationMs),
              durationSeconds:windows[0].durationSeconds,preparation:{samples:[]},requestSignal:contextSignal,
              phase:'context-study',sampleWindows:windows,contextDirectory,onFidelityFrames:(i,row)=>{frames[i]=row}})
            const candidate=measured.candidates[0],paths=candidate?.samplePaths
            if(!candidate||candidate.incompleteMeasurement||candidate.qualityRejectedReason||
                !paths||paths.length!==windows.length||frames.length!==windows.length)throw new Error('Incomplete context study probes')
            return {frames,paths,stageTimings:measured.stageTimings,measuredMediaSeconds:candidate.sampledDurationSeconds}
          },
          async encodeFull(point,outputPath,maxOutputBytes,signal){
            let lowerBoundBytes
            try{
              const completed=await modules.fullFileEncoder.encode({binary:modules.ffmpeg,inputPath:sourcePath,outputPath,
                template:commandFor(point),outputMode:'new',inputArgs:localInput,durationMs:analysis.durationMs,maxOutputBytes,signal,
                onOutputSizeLimit:bytes=>{lowerBoundBytes=bytes}})
              return {completed,lowerBoundBytes}
            }catch(error){
              if(!signal.aborted&&!(error instanceof measurement.OptimStreamTerminationError)&&lowerBoundBytes>maxOutputBytes&&
                error?.message==='FFmpeg output exceeded the configured maximum of '+maxOutputBytes+' bytes')
                return {completed:false,lowerBoundBytes}
              throw error
            }
          },
          async scoreCenter(sourcePath,outputPath,durationMs,frames){
            const result=await service.assessStructuralOutputQuality({sourcePath,outputPath,outputDirectory:path.dirname(outputPath),
              durationMs,samplePositions:[.5],qualityProfile,signal:contextSignal},durationMs/1000)
            if(result.frameCount!==frames)throw new Error('Context scorer clipped or repeated input frames')
            return result
          },
          checkpoint:{read:key=>modules.observationStore.readFullFileReferenceCoordinate(key),
            findExactSamplePair:(nomination,source)=>modules.observationStore.readContextPairByNomination(nomination,source),
            write:(key,row)=>modules.observationStore.recordFullFileReferenceCoordinate(key,row)},
          contract:{candidateKey:policy.candidateEncodingKey(trial.anchor),commandFingerprint:optimStreamCommandFingerprint(commandFor(trial.anchor)),
            measurementFingerprint,timingMode,nominationFingerprint,muxEvidence:contextMuxEvidence?.fingerprint??null,reservedAuditWindows:auditPlan.windows,
            outputExtension,sameMetric:policy.sameOptimizationMetricContract,
            isTerminationError:error=>error instanceof measurement.OptimStreamTerminationError},
        })
      }
    }


    // Cold rehearsal consumes already observed, exact tuning receipts before
    // this invocation starts acquisition or opens any reserved audit result.
    if(modules.options.captureContextEvidence&&measured.length){
      const scopedCandidates=[]
      try{
        for(const anchor of measured){
          if(!policy.isComparableOptimStreamObservation(anchor)||!recommendationQuality(anchor,'symmetric-filtered'))continue
          const key=policy.candidateEncodingKey(anchor)
          const state=fidelityProgress.read(anchor,probeWallMsByCandidate.get(key))
          for(const plan of await fidelityProgress.alternatives(state)){
            if(plan.kind!=='context-extension')continue
            scopedCandidates.push({anchor,key,kind:plan.kind,lane:policy.candidateDeviceKey(anchor),
              parentScope:state.scope,childScope:plan.scope,parentWindows:state.windows,childWindows:plan.windows,
              commandFingerprint:optimStreamCommandFingerprint(commandFor(anchor)),timingMode,
              probeWallMs:state.wallMs,encodeSecondsPerSourceSecond:recommendationEncodeEffort(anchor)})
          }
        }
      }catch(error){
        if(!budget.validationSignal.aborted&&!searchSignal.aborted)throw error
      }
      if(scopedCandidates.length||budget.validationSignal.aborted||!(maximumOutputBytesPerSecond>0)){
        const {sampleTrial,...nomination}=planColdTemporalContextPilot({contentSha256:sourceKey,
          muxFingerprint:maximumOutputBytesPerSecond>0?contextMuxEvidence?.fingerprint:undefined,sourceDurationSeconds:analysis.durationMs/1000,
          ceilingMs:searchBudgetMs,remainingMs:budget.totalDeadline-performance.now(),candidates:scopedCandidates})
        const temporalContextStudy=sampleTrial&&!budget.validationSignal.aborted
          ?await runTemporalContextStudy(sampleTrial,nomination.nominationFingerprint,!modules.options.resumeContextContinuous)
          :{status:'unavailable',reason:nomination.reason??'research-deadline',publicationQualified:false}
        return {evidenceKind:'bounded-context-study',sourceIdentity,sourceBytes:Number(input.size),
          temporalContextStudy,nomination,contextMuxEvidence,measurementCache,
          partial:!['observed','size-censored'].includes(temporalContextStudy.status),publicationQualified:false}
      }
    }

    const concurrentBatches = []
    let transferablePrefix = true
    const checkpointMarginalUtility = async complete => {
      if (!marginalUtilityScope || !transferablePrefix || resumedTuningKeys.size) return
      const receipts = search.recommendationMarginalUtility
      if (!receipts.length) return
      if (!await sourceUnchanged()) throw new Error('Source changed before persisting marginal utility evidence')
      const result = await modules.observationStore.upsertMarginalUtilityTrajectory(marginalUtilityScope, {
        sourceKey, complete, receipts
      })
      if (result.disposition === 'incompatible') transferablePrefix = false
      progress?.('marginal-utility-checkpoint', { disposition: result.disposition, count: receipts.length, complete })
    }
    let dispatchedProbeBatch
    // The exact window receipt is the only pending-coordinate and timing authority.
    // The run-local view contains only catalogue references and original slot timings.
    const runSearch=()=>search.run({
      ...(qualifiedSearchCalibration?{
        lowInnovationScope:()=>{
          if(!qualifiedAlternativeCoverage||qualifiedAlternativeCoverage.measuredCount!==measured.length||
            qualifiedAlternativeCoverage.attemptedCount!==attempted.size)return undefined
          const resolved=policy.resolvedOptimizationCoordinateKeys(measured,sampledSavingsRejections,search.unsupportedKeys)
          const activeKeys=catalogue.map(policy.candidateEncodingKey),actions=activeKeys.filter(key=>!resolved.has(key)).map(key=>`probe:${key}`)
          return {title:sourceKey,group:qualifiedSearchCalibration.group,policyScope:fullFilePolicyScope,
            qualificationIdentity:qualifiedSearchCalibration.fingerprint,evidenceActionKeys:actions,
            rawJointQualityKeys:activeKeys,sizeCapActionKeys:actions,protectedFinalistActionKeys:[]}
        },
        lowInnovationEvidence:scope=>{
          const coverage=qualifiedAlternativeCoverage
          if(!coverage)return undefined
          const evaluation=coverage.evaluation
          return {scope:{title:scope.title,group:scope.group,epoch:scope.epoch,phase:scope.phase,
            policyScope:scope.policyScope,qualificationIdentity:scope.qualificationIdentity},alpha:.05,
            lower:evaluation.bounds.lower,upper:evaluation.bounds.upper,numericalError:evaluation.numericalError,
            epsilonH:evaluation.envelope.utilityResolution,coveredCoordinateKeys:evaluation.coveredCoordinateKeys,
            coveredRawJointQualityKeys:evaluation.coveredRawJointQualityKeys,coveredEvidenceActionKeys:coverage.coveredEvidenceActionKeys}
        }
      }:{}),
      resumeAfterFinalistAudit:Boolean(reentryState),
      deviceScheduler: modules.deviceScheduler, concurrentProbes, pipelinedPairs:automaticPipeline,
      initialConcurrentBatchCosts:historyForKind('probe'),
      onConcurrentBatchStart: (points,scoreCapacity)=>{
        activeJointBatchTraceId = ++nextJointBatchTraceId
        dispatchedProbeBatch=beginJointAcquisition(points.map(row=>({kind:'probe',row})),
          continuationProjection?.measuredCount===measured.length?continuationProjection:undefined,scoreCapacity)
      },
      onConcurrentBatch: async receipt => {
        if(!receipt.compatibleTiming) transferablePrefix = false
        const capture=dispatchedProbeBatch
        dispatchedProbeBatch=undefined
        await settleJointAcquisition(capture,[],receipt.elapsedMs,true,new Set(receipt.completedKeys))
        concurrentBatches.push(receipt);trace?.('concurrent-batch',{...receipt,scope:measurementScope,batchId:activeJointBatchTraceId})
        activeJointBatchTraceId=undefined
        if(receipt.utility&&receipt.predictedMaxMs!==undefined)await persistBatchCost('probe',receipt)
      },
      onMarginalUtilityReceipt: () => checkpointMarginalUtility(false),
      catalogue, measurements: measured, attempted, admission: probeAdmission,
      ...(costCatalogueIndex?{activeCatalogueIndex:costCatalogueIndex}:{}),
      profile: qualityProfile, maximumOutputBytesPerSecond, nativeBitDepth,
      signal: searchSignal, ordered: Boolean(capture) || qualification || Boolean(modules.options.jointPanelCapture), enforceBudget: searchBudgetMs !== undefined,
      probeWallMs: probeWallMsByCandidate, sizeLowerBounds: sampledSavingsRejections, warmStarts,
      stratifiedExploration: { seed: measurementFingerprint,
        interval: catalogueFamilies.explorationInterval },
      // One cost-aware authority governs every solver comparison. Solver
      // strategies may nominate coordinates, while the shared posterior and
      // economic stop decide whether another measurement is worthwhile.
      feasibilityPolicy: calibrationPath
        ? { ...calibratedPolicy, activateStopping: false, ...(outcomeResolution ? { outcomeResolution } : {}) }
        : { activateStopping: false, history: transferHistory, metricModel: metricBasis?.model, sourceContent, marginalUtilityHistory,
          ...(strictWindowCosts?{tuningWindowCosts,...(stagingDiscovery?{boundaryCoverageBrackets:rows=>fidelityProgress.adjacentMeasuredBoundaryBrackets(rows,
            {...initialRecommendationOptions,sameMetricContract:policy.sameOptimizationMetricContract,resolution:outcomeResolution},policy.candidateFamilyKey)}:{})}:{}),
          traceDispatchedForecasts: Boolean(trace||tuningForecastScope),
          fidelityDiscrepancies,auditDiscrepancies,completedOutputDiscrepancies:outputFeedback,matchedOutputErrors,recommendationRefinement,
          recommendationEvidence:rows=>fidelityProgress.project(rows),
          recommendationAdmission:row=>acquisitionTier(row)!==undefined,
          recommendationTier:acquisitionTier,
          ...(spaceSaverAdmission?{spaceSaverAdmission}:{}),
          recommendationQualityBasis: grainPolicy === 'remove' ? 'primary-reference' : 'symmetric-filtered',
          recommendationSource: projectionRun.source,
          ...(modules.options.jointPayoffIntegration ? { jointPayoffIntegration: modules.options.jointPayoffIntegration } : {}),
          ...(outcomeResolution ? { outcomeResolution } : {}),
          ...(qualifiedSearchCalibration?{qualifiedOutcomeResolution:true}:{}),
          economics: qualification || capture ? undefined : policy.optimStreamEconomicSearch(analysis.durationMs / 1000),
          ...((jointEnvelope||referenceObserver)?
            {onForecast:forecast=>jointForecasts.set(policy.candidateEncodingKey(forecast.point),forecast.jointCenter)}:{}) },
      onOrderedChoice: point => trace?.('search-choice', { reason: point ? 'capture-order' : 'no-eligible-coordinate', point, attempted: attempted.size }),
      onDecision: choice => {
        projectionRun.observe(choice.prediction?.recommendationAcquisition)
        continuationProjection=undefined
        acquisitionWallMs += choice.optimizerWallMs ?? 0
        progress?.('search-decision', searchDecisionProgress(choice, { catalogue: catalogue.length, attempted: attempted.size, measured: measured.length }))
        trace?.('search-choice', { ...choice, attempted: attempted.size, remainingMs: Math.max(0, budget.tuningDeadline - performance.now()) })
        if(jointEnvelope||referenceObserver){
          const eligible=!choice.restrictedNomination&&choice.acquisitionScope?.stage==='unrestricted'
          if(eligible){
            lastJointEpoch={forecasts:new Map(jointForecasts),measuredCount:measured.length,attemptedCount:attempted.size}
          }
          referenceObserver?.observe({measured,forecasts:jointForecasts,eligible})
          if(jointEnvelope&&eligible)latestJointDecision=evaluateLiveJointEpoch({envelope:jointEnvelope,excludedSources:jointExcludedSources,
            scope:jointEvaluationScope,sourceSha256:sourceKey,catalogue,measured,forecasts:jointForecasts,
            sourceBytes:Number(input.size),durationSeconds:analysis.durationMs/1000,retainedBytesPerSecond,
            maximumVideoRate:maximumOutputBytesPerSecond,numericalError:jointNumericalError,
            ...(qualifiedSearchCalibration?{effortReference:projectionRun.source.effortReference}:{}),
            comparable:policy.isComparableOptimStreamObservation,qualityBasis:grainPolicy==='remove'?'primary-reference':'symmetric-filtered'})
          jointForecasts.clear()
          if(jointEnvelope&&eligible)trace?.('joint-shadow-decision',{status:latestJointDecision.status,reason:latestJointDecision.reason,
            bounds:latestJointDecision.bounds,shadowOnly:true})
        }
      },
      onDispatchBlocked: (point, reason, remainingMs, dispatchEstimateMs) => trace?.('probe-dispatch-blocked', { reason, point, remainingMs, dispatchEstimateMs }),
      onProbeStart: (point, remainingMs) => {
        trace?.('probe-start', { point, attempt: attempted.size, remainingBudgetMs: Math.floor(remainingMs) })
        progress?.('tuning-probe-start', { coordinate: acquisitionCoordinateToken(policy.candidateEncodingKey(point)), attempt: attempted.size })
      },
      refineBeforeProbe: modules.options.jointPanelCapture ? undefined : async (decision,probeNomination) => {
        prospectiveAuditDeferralReason=undefined
        unresolvedActionSelection=false
        if(initialIndependentPanelHandoff({stagingDiscovery,evidenceDrivenReserve,reenteringAfterPanel:Boolean(reentryState),
          panel:committedAuditPanel,auditPlan,remainingMs:Math.max(0,budget.totalDeadline-performance.now()),
          validationAborted:budget.validationSignal.aborted})){
          initialPanelHandoff=true
          protectedAuditPanel=committedAuditPanel
          const handoff={reason:'initial-independent-panel',reserveMs:committedAuditPanel.plan.reserveMs,
            pendingBlocks:committedAuditPanel.plan.blocks,nomineeCount:committedAuditPanel.roles.length,
            optimalityCertified:false}
          progress?.('initial-finalist-panel-handoff',handoff)
          trace?.('initial-finalist-panel-handoff',handoff)
          return 'defer-to-finalists'
        }
        const learned = await learnFidelity(decision,probeNomination)
        if(learned==='reselect-probe')return learned
        if (learned === true) await reconcileFinalistReserve('measured-fidelity-or-qualification')
        if(learned==='unresolved-action-selection'){
          unresolvedActionSelection=true
          return learned
        }
        const action=learned
        // A mixed companion has no complete prospective dispatch price here.
        // Keep the committed audit intact rather than spend an unpriced action.
        if(!action&&!admitProspectiveAuditExpansion(decision,probeNomination))return 'defer-to-finalists'
        if(typeof action==='object'&&stagingDiscovery&&committedAuditPanel&&searchBudgetMs!==undefined){
          prospectiveAuditDeferralReason='unpriced-prospective-audit-or-dispatch'
          return 'defer-to-finalists'
        }
        return action
      },
      jointEconomicStop:()=>jointEconomicStopReceipt(latestJointEconomics,Number(input.size)),
      async afterMeasurement() {
        if (evidenceDrivenReserve) { await reconcileFinalistReserve('measured-probe'); return }
        if (modules.options.jointPanelCapture || !audit || searchBudgetMs === undefined || !completeProbeMs.length) return
        // Reserve all objective roles, even if today's provisional winners
        // coincide: subsequent tuning may separate them. Use the canonical
        // profile enumeration rather than an independent finalist count.
        const estimatedMs = estimateFinalistPanelMs({ completeProbeMs, coldPreparationMs,
          finalistCount: policy.OPTIMIZATION_QUALITY_PROFILES.length,
          tuningWindowSeconds: searchWindows.reduce((sum, window) => sum + window.durationSeconds, 0),
          auditWindowSeconds: auditPlan.windows.reduce((sum, window) => sum + window.durationSeconds, 0) })
        const previousMs = budget.reserveMs
        if (estimatedMs !== undefined && budget.reserveForFinalists(estimatedMs)) trace?.('finalist-reserve-adjusted', {
          previousMs, reserveMs: budget.reserveMs, estimatedMs, coldPreparationMs,
          longestCompleteProbeMs: Math.max(...completeProbeMs), completeProbeCount: completeProbeMs.length,
          remainingTuningMs: Math.max(0, budget.tuningDeadline - performance.now()),
        })
      },
      onAdmissionRejected: (point, status) => {
        trace?.('admission-rejected', { point, status })
        if (status === 'unverified') probeFailures.push({ point, reason: 'encoder-admission-unverified' })
      },
      async measure(point, dispatchStartedAt, dispatchDecision, actionSignal, localTimeout) {
        const rows = [point]
        const forecast = (trace||tuningForecastScope) && traceDispatchedTuningForecast({ id: ++nextProbeTraceId, point, decision: dispatchDecision,
          scope: measurementScope, windows: searchWindows, commandFingerprint: optimStreamCommandFingerprint(commandFor(point)),
          metricBasis, maximumVideoRate: maximumOutputBytesPerSecond, timingMode,
          solverKind: search.solverKind, searchVersion: policy.OPTIMIZATION_SEARCH_VERSION,
          reusedSamples: reviewDirectory && resumedPartialSamples.get(policy.candidateEncodingKey(point))?.length })
        const scored = []
        let forecastSettled = false
        if (forecast) trace?.('probe-forecast', forecast)
        if(forecast&&tuningForecastScope&&!await sourceUnchanged())throw new Error('Source changed before tuning forecast dispatch')
        const coordinate=policy.candidateEncodingKey(point)
        const pauseAfterFreshWindow=strictWindowCosts&&(screeningEnabled||Boolean(dispatchDecision?.terminalAcquisitionBound)||
          dispatchDecision?.acquisitionScope?.observationalCoverage?.selectedPending===true||
          !Number.isFinite(dispatchDecision?.prediction?.probeWallMs??dispatchDecision?.expectedProbeMs))
        const plannedSlots=tuningForecastScope?searchWindows.map((window,index)=>({
          scope:scopeForWindows([window],'tuning-window-v1'),slot:costWindowSlots[index]})):undefined
        const timingQualification=plannedSlots&&causalTuningTimingQualification({point,decision:dispatchDecision,scope:tuningForecastScope,
          family:policy.candidateFamilyKey(point),timingMode,plannedSlots,durations:costWindowDurations,contentContract:sourceContent?.contract,
          present:windowCosts.get(coordinate)?.windows,pauseAfterFreshWindow})
        const durableDispatch=forecast&&tuningForecastScope?await modules.observationStore.recordTuningForecastDispatch(tuningForecastScope,{
          runIdentity:tuningForecastRunIdentity,sourceKey,forecast,sourceDurationSeconds:analysis.durationMs/1000,
          ...(samplingPlanKey?{samplingPlanKey}:{}),...(timingCohortIdentity?{cohortIdentity:timingCohortIdentity}:{}),plannedSlots,...(timingQualification?{timingQualification}:{})}):undefined
        let durableSettlementStarted=false
        let actionCensorReason
        const settleDurable=async(status,elapsedMs,result)=>{
          if(!durableDispatch||durableSettlementStarted)return
          durableSettlementStarted=true
          const matched=status==='matched-fresh-tuning'
          const slots=matched?result.tuningWindowEvidence?.bindings.map(binding=>({
            scope:scopeForWindows([{startSeconds:binding.startSeconds,durationSeconds:binding.durationSeconds}],'tuning-window-v1'),binding})):undefined
          const freshSlots=timingQualification&&result?.tuningWindowEvidence?result.tuningWindowEvidence.bindings.flatMap(binding=>{
            const scope=scopeForWindows([{startSeconds:binding.startSeconds,durationSeconds:binding.durationSeconds}],'tuning-window-v1')
            return timingQualification.pricedSlots.some(slot=>slot.slot===binding.slot&&slot.scope===scope)&&
              result.tuningWindowEvidence.timingRows.some(row=>row.slot===binding.slot&&!row.reused)?[{scope,binding,newlyObserved:true}]:[]
          }):undefined
          await modules.observationStore.recordTuningForecastSettlement(tuningForecastScope,{
            sourceKey,dispatchIdentity:durableDispatch,status,elapsedMs,
            ...(timingQualification?{stage:'tuning',...(result?{censorReason:'completed'}:actionCensorReason?{censorReason:actionCensorReason}:{}),
              timingCompatibility:timingQualification.compatibilityIdentity,...(freshSlots?.length?{timingWindowSlots:freshSlots}:{})}:
              actionCensorReason?{stage:'tuning',censorReason:actionCensorReason,timingCompatibility:timingMode}:{}),
            ...(matched?{responseFingerprint:result.candidates[0].sampleResponseFingerprint,slots}:{}),
          })
        }
        const acquisition=dispatchDecision?.prediction?.recommendationAcquisition
        const qualityAcquisition=dispatchDecision?.prediction?.qualityDiscoveryAcquisition
        const jointPayoff=acquisition?.jointPayoffShadow ?? qualityAcquisition?.jointPayoffShadow
        const approximationExpectedGain=acquisition?.expectedGainLower ?? qualityAcquisition?.expectedGain
        const jointDispatch=forecast&&jointPayoff&&Number.isFinite(approximationExpectedGain)&&
          dispatchDecision?.point&&policy.candidateEncodingKey(dispatchDecision.point)===forecast.coordinate
          ? {checkpointId:forecast.id,scope:forecast.scope,batchId:activeJointBatchTraceId,
            candidateKey:forecast.coordinate,approximationExpectedGain,jointPayoff,
            shadowOnly:jointPayoff.replayInputs?.mode!=='acquisition'} : undefined
        if(jointDispatch) trace?.('joint-payoff-shadow',jointDispatch)
        shadowProbeCompletion(point)
        try {
          const preparationStarted = performance.now()
          let probeStarted = preparationStarted
          const frames = []
          const collectFidelityFrames = search.solverKind === 'anchored-replacement-experimental' && auditPlan?.independent
          const result = await measureRows(rows, {
            positions: samplePositions, durationSeconds: sampleDurationSeconds, preparation: sourcePreparation, requestSignal: actionSignal ?? searchSignal, localTimeout,
            maximumSampleRate: !capture && !modules.options.jointPanelCapture ? maximumOutputBytesPerSecond : undefined,
            pauseAfterFreshWindow,
            reassembleOnly:strictWindowCosts&&tuningWindowCosts.isPending(policy.candidateEncodingKey(point))&&tuningWindowCosts.remainingSeconds(policy.candidateEncodingKey(point))===0,
            onFidelityFrames: collectFidelityFrames ? (index, row) => { frames[index] = row } : undefined,
            onScoredSample: forecast?.status === 'available' ? (sample, window) => scored.push({
              coordinate: policy.candidateEncodingKey(sample), sampleIndex: sample.sampleIndex,
              startSeconds: window?.startSeconds, durationSeconds: window?.durationSeconds, frames: sample.vmafScores.length,
              screeningOnly: sample.screeningOnly, metricBasis: sample.metricBasis,
            }) : undefined,
            onSourcePrepared: async () => {
              probeStarted = performance.now()
              // Source preparation is part of the shared finalist reserve even
              // when the probe later fails eligibility or is interrupted.
              if (audit) coldPreparationMs = Math.max(coldPreparationMs, probeStarted - preparationStarted)
            },
          })
          const probeWallMs = performance.now() - probeStarted
          const dispatchWallMs = performance.now() - dispatchStartedAt
          let weightedSizeRejected
          if(strictWindowCosts&&result.tuningWindowEvidence){
            for(const row of result.tuningWindowEvidence.timingRows)rememberWindowTiming(point,{...row,binding:result.tuningWindowEvidence.bindings.find(b=>b.slot===row.slot)})
            const state=windowCosts.get(policy.candidateEncodingKey(point))
            if(state){
              state.settled=!result.partialTuning
              if(screeningEnabled)state.panelSupport=result.tuningWindowEvidence.panelSupport??{status:'unavailable',reason:'missing-verified-prefix'}
            }
            if(result.partialTuning)weightedSizeRejected=resolveWeightedPanelSize(state)
          }
          if(weightedSizeRejected){
            completedProbeWallMs+=dispatchWallMs
            trace?.('weighted-panel-size-rejected',{point,proof:weightedSizeRejected,windowEvidence:result.tuningWindowEvidence,dispatchWallMs})
            progress?.('weighted-panel-size-rejected',{coordinate:acquisitionCoordinateToken(policy.candidateEncodingKey(point)),weightedPanelRateLowerBound:weightedSizeRejected.weightedPanelRateLowerBound})
            if(forecast)trace?.('probe-end',{point,forecastPair:{version:forecast.version,id:forecast.id,status:'size-censored'}})
            await settleDurable('size-censored',dispatchWallMs,result)
            return {reusedWindowCount:result.tuningWindowEvidence.externallyReusedSlots}
          }
          if(result.partialTuning){
            completedProbeWallMs+=dispatchWallMs
            trace?.('partial-tuning',{point,windowEvidence:result.tuningWindowEvidence,dispatchWallMs})
            progress?.('partial-tuning',{coordinate:acquisitionCoordinateToken(policy.candidateEncodingKey(point)),recordedSlots:result.tuningWindowEvidence.recordedSlots,
              plannedSlots:result.tuningWindowEvidence.plannedSlots})
            if(forecast)trace?.('probe-end',{point,forecastPair:{version:forecast.version,id:forecast.id,status:'incomplete-tuning-samples'}})
            await settleDurable('incomplete-tuning-samples',dispatchWallMs,result)
            return {reusedWindowCount:result.tuningWindowEvidence.externallyReusedSlots,partialTuning:true}
          }
          const resumedTuning=result.tuningWindowEvidence?.reusedSlots>0
          if (!resumedTuning&&audit && result.candidates.some(row => !row.incompleteMeasurement && !row.qualityRejectedReason && !row.playbackBlockers?.length)) {
            completeProbeMs.push(probeWallMs)
          }
          if(!resumedTuning)probeWallMsByCandidate.set(policy.candidateEncodingKey(point), dispatchWallMs)
          measured.push(...result.candidates.map(row => capture ? { ...row, probeWallMs } : row))
          if (collectFidelityFrames) rememberFrames(policy.candidateEncodingKey(point),frames)
          sampledSavingsRejections.push(...result.sampledSavingsRejections ?? [])
          if (canPersistComparisonTuning(measurementKey,comparisonMux) && sizeRejectionSource && result.sampledSavingsRejections?.length) {
            if (!await sourceUnchanged()) throw new Error('Source changed before persisting size rejections')
            for (const rejection of result.sampledSavingsRejections) {
              // A cutoff under a stricter export cap is valid for this job, but
              // may not prove oversize against the shared source-rate baseline.
              if (measurement.isSampledSavingsImpossible(rejection.prefixOutputBytes, rejection.plannedSampleDurationSeconds,
                sizeRejectionSource.maximumVideoRate)) {
                await modules.observationStore.upsertSizeRejection(measurementKey, sizeRejectionSource, rejection, timingMode, commandFor(rejection))
              }
            }
          }
          completedProbeWallMs += dispatchWallMs
          const checkForPersistence = canPersistComparisonTuning(measurementKey,comparisonMux) && result.candidates.length
          const sourceMatches = checkForPersistence || forecast?.status === 'available' && result.candidates.length
            ? await sourceUnchanged() : undefined
          const forecastPair = forecast && settleDispatchedTuningForecast(forecast, { phase: 'tuning', scope: measurementScope,
            point, samples: scored, result, sourceUnchanged: sourceMatches, comparable: policy.isComparableOptimStreamObservation })
          traceScores('tuning', point, result, probeWallMs, dispatchWallMs, forecastPair)
          // Reuse the exact fresh tuning evidence binding, never an audit,
          // reused sample, superseded nomination, or another title's result.
          if(jointDispatch&&forecastPair?.status==='matched-fresh-tuning'){
            const {mean,p5,logRate,logEncodeEffort}=forecastPair.observed
            const axes=jointPayoff.replayInputs?.axes
            const primary=axes?.includes('primary-mean')?recommendationQuality(result.candidates[0],'primary-reference'):undefined
            trace?.('joint-payoff-observed',{...jointDispatch,observedOutcome:{mean,p5,logRate,
              ...(primary?{primaryMean:primary.mean/100,primaryP5:primary.p5/100}:{}),
              ...((axes?axes.includes('log1p-effort'):jointPayoff.replayInputs?.channels?.length===4)?{log1pEffort:logEncodeEffort}:{})}})
          }
          forecastSettled = Boolean(forecastPair)
          if (checkForPersistence && !sourceMatches) {
            throw new Error('The input changed before OptimStream could store measurements')
          }
          if(sourceMatches&&result.tuningWindowEvidence)for(const row of result.candidates){
            if(policy.isComparableOptimStreamObservation(row))fidelityProgress.recordFrozenPrefix(row,result.tuningWindowEvidence,
              resumedTuning?undefined:dispatchWallMs,result.frozenPrefixSamples)
          }
          if (canPersistComparisonTuning(measurementKey,comparisonMux)) for (const candidate of result.candidates) {
            try {
              // Reassembled windows retain their measured encode/score evidence,
              // but the resumed dispatch is not a cold uninterrupted timing.
              const costReceipt=resumedTuning?{probeWallMs:result.tuningWindowEvidence.recordedWindowElapsedMs}:
                {probeWallMs,dispatchWallMs,stageTimings:result.stageTimings}
              if (await modules.observationStore.upsertMeasured(measurementKey, candidate, { ...costReceipt, timingMode, warmSource },
                () => commandFor(candidate))) measurementCache.saved++
            } catch (error) {
              throw new Error('Could not persist OptimStream observations: ' + error.message, { cause: error })
            }
          }
          if(forecastPair)await settleDurable(forecastPair.status,dispatchWallMs,result)
          if(!resumedTuning)await persistProbeReveal(point,result.candidates.find(row=>policy.candidateEncodingKey(row)===policy.candidateEncodingKey(point)),dispatchWallMs/1000)
          if (reviewDirectory) {
            if (!await sourceUnchanged()) throw new Error('Source changed before review candidate checkpoint')
            await reviewEvent('review-candidates-measured', { candidates: result.candidates })
          }
          return result.tuningWindowEvidence?{reusedWindowCount:result.tuningWindowEvidence.externallyReusedSlots}:undefined
        } catch (error) {
          if (localTimeout?.aborted && (error === localTimeout.reason || error?.cause === localTimeout.reason) && !parentSignal?.aborted && !searchSignal.aborted) {
            actionCensorReason='local-action-expiry'
            await settleDurable('incomplete-tuning-samples',performance.now()-dispatchStartedAt)
            throw error
          }
          if (signal.aborted || !(error instanceof measurement.CandidateMeasurementError)) {
            if(parentSignal?.aborted)actionCensorReason='external-cancellation'
            else if(searchSignal.aborted)actionCensorReason='global-deadline'
            if (forecast && !forecastSettled) trace?.('probe-end', { point, forecastPair: { version: forecast.version, id: forecast.id, status: 'interrupted-or-failed' } })
            await settleDurable('interrupted-or-failed',performance.now()-dispatchStartedAt)
            throw error
          }
          await settleDurable('unmeasured',performance.now()-dispatchStartedAt)
          if(!resumedTuningKeys.has(policy.candidateEncodingKey(point)))await persistProbeReveal(point,undefined,(performance.now()-dispatchStartedAt)/1000)
          const state=windowCosts.get(policy.candidateEncodingKey(point))
          if(state)state.settled=true
          const failure = { point, reason: error.message }
          probeFailures.push(failure)
          trace?.('probe-end', { ...failure, outcome: 'candidate-unscored',
            ...(forecast ? { forecastPair: { version: forecast.version, id: forecast.id, status: 'unmeasured' } } : {}) })
          const reusedWindowCount=resumedTuningKeys.get(policy.candidateEncodingKey(point))
          return reusedWindowCount===undefined?undefined:{reusedWindowCount}
        }
      },
    }).catch(error => {
      if (!isAbortFrom(error, searchSignal)) throw error
      parentSignal?.throwIfAborted()
      searchTimedOut = true
    })
    if(sizeAuthorityBlock)progress?.('acquisition-gate',{gate:sizeAuthorityBlock,wholeDomainStop:'not-evaluated'})
    else if(!selection&&!searchTimedOut)await runSearch()
    let tuningElapsedMs = Math.round(performance.now() - startedAt)
    parentSignal?.throwIfAborted()
    // All distinct profile choices share one held-out panel; publication
    // checks reuse the observations rather than encode the same coordinate again.
    // Paired higher-fidelity observations can nominate a finalist even
    // when the base panel projected oversize. Keep the original tuning
    // receipts for calibrated centers, matched residuals and execution.
    // If a speculative probe was censored before reconciliation, retain the
    // last committed panel rather than silently replace it at audit handoff.
    protectedAuditPanel??=pendingAuditExpansion
    let {rows:nominationCandidates,refinedNominationEvidence}=protectedAuditPanel??projectFinalistPanel()
    let tuningRecommendationSet = protectedAuditPanel?.tuningSet??buildTuningRecommendationSet(nominationCandidates)
    // Reuse run-local full block receipts; adaptive exposure is disclosed.
    const jointCataloguePanels = modules.options.jointPanelCapture
      ? await captureMatchedCataloguePanels({catalogue,tuning:measured,options:recommendationOptions,
        plan:auditPlan,tuningWindows:searchWindows,signal:budget.validationSignal,
        async measureAuditBlock(candidate,index,window){
          let sample
          const result=await measureFinalist(candidate,budget.validationSignal,{
            ...progressiveBlocks[index],scope:scopeForWindows([window],'joint-panel-audit-block'),
            onScoredSample:row=>{sample=row}})
          return {candidate:result?.candidates[0],sample}
        },poolBlocks:measurement.poolProgressiveAuditCandidate}) : undefined
    const auditTuningPanel = async () => !modules.options.jointPanelCapture && anchoredSolver && finalistPanel && tuningRecommendationSet
      ? await auditProgressiveRecommendationSet({tuningCandidates:protectedAuditPanel?.tuningRows??measured,
        nominationCandidates,
        tuningSet:tuningRecommendationSet,
        options:recommendationOptions,windows:auditPlan.windows,signal:budget.validationSignal,includeReplacements:true,
        nominationAdmission,auditAdmission,auditTier,
        allowAdaptiveStop:modules.options.jointAuditStop===true,
        ...(concurrentProbes?{
          selectBatch:pending=>{
            const timingIndex=createAuditTimingPricingIndex(qualificationReceipts.completedTimings())
            return chooseProgressiveAuditBatch(pending,{price:action=>auditActionPrice(action,timingIndex),history:auditBatchHistory,
              remainingSeconds:Math.max(0,(budget.totalDeadline-performance.now())/1000),pipelinedPairs:automaticPipeline})
          },
          async measureBatch(actions){
            const jointReveal=beginAuditReveal(actions,tuningRecommendationSet)
            const timingIndex=createAuditTimingPricingIndex(qualificationReceipts.completedTimings())
            const prices=actions.map(action=>auditActionPrice(action,timingIndex)),started=performance.now(),receipts=new Array(actions.length)
            await modules.engine.runOptimizationProbeBatch(actions.map((action,index)=>({action,index})),async({action,index})=>{
              receipts[index]=await qualificationReceipts.measure(action.candidate,action.block,budget.validationSignal)
            })
            const elapsedMs=performance.now()-started,deviceKey=JSON.stringify(actions.map(a=>a.candidate.gpuId??null).sort())
            await settleAuditReveal(jointReveal,receipts,elapsedMs)
            const predictedMaxMs=Math.max(...prices)*1000
            const usable=receipts.every(r=>!r.reused&&r.result?.sample&&r.result?.candidate&&policy.isComparableOptimStreamObservation(r.result.candidate))
            if(usable&&Number.isFinite(predictedMaxMs)&&predictedMaxMs>0){
              const history=auditBatchHistory.get(deviceKey)??[]
              history.push({elapsedMs,predictedMaxMs})
              auditBatchHistory.set(deviceKey,history)
            }
            const receipt={keys:actions.map(a=>policy.candidateEncodingKey(a.candidate)),blocks:actions.map(a=>a.block),
              elapsedMs,predictedMaxMs,compatibleTiming:usable,statisticalCoverage:false}
            if(usable&&Number.isFinite(predictedMaxMs)&&predictedMaxMs>0)
              await persistBatchCost('audit',{...receipt,deviceIds:actions.map(a=>a.candidate.gpuId??null),
                individualPredictedMs:prices.map(price=>price*1000),scoreCapacity:1})
            auditBatches.push(receipt);trace?.('audit-batch',receipt)
            return receipts.map(r=>r.result)
          }}:{}),
        onPrefix:(jointEnvelope||referenceObserver)?({rows,set})=>{
          // Never reuse a forecast from before the last observation or
          // from a restricted nomination. Audit exposure is adaptive.
          const forecasts=lastJointEpoch?.measuredCount===measured.length&&lastJointEpoch.attemptedCount===attempted.size
            ? lastJointEpoch.forecasts:new Map()
          referenceObserver?.observe({measured,forecasts,auditRows:rows,effortReference:tuningRecommendationSet.effortReference})
          if(!jointEnvelope)return undefined
          const evaluation=evaluateLiveJointEpoch({envelope:jointEnvelope,excludedSources:jointExcludedSources,
            scope:jointEvaluationScope,sourceSha256:sourceKey,catalogue,measured,forecasts,
            ...recommendationOptions,numericalError:jointNumericalError,
            auditRows:rows,auditSelectedKeys:set.keys,effortReference:tuningRecommendationSet.effortReference})
          const laneRates=new Map()
          for(const receipt of qualificationReceipts.completedTimings()){
            if(!policy.isComparableOptimStreamObservation(receipt.candidate))continue
            const lane=policy.candidateDeviceKey(receipt.candidate),seconds=receipt.candidate.sampledDurationSeconds
            const rate=receipt.elapsedMs/1000/seconds
            if(Number.isFinite(rate)&&rate>0)laneRates.set(lane,Math.min(laneRates.get(lane)??Infinity,rate))
          }
          // Price the entire measured audit domain, including un-nominated
          // replacement coordinates. Unknown lane costs block early exit.
          const pendingCosts=measured.filter(row=>policy.isComparableOptimStreamObservation(row)&&recommendationQuality(row,recommendationOptions.qualityBasis))
            .flatMap(row=>{
              const progress=qualificationReceipts.progress(row,progressiveBlocks.length,measurement.poolProgressiveAuditCandidate)
              if(progress.rejected||progress.complete)return []
              if(!progress.usable)return [undefined]
              const rate=laneRates.get(policy.candidateDeviceKey(row))
              return progressiveBlocks.slice(progress.nextBlock).map(block=>rate===undefined?undefined:rate*block.windows[0].durationSeconds)
            })
          const valuation=estimateTitleMarginalUtilityRate(search.recommendationMarginalUtility,[],
            'recommendation-search',tuningRecommendationSet.effortReference)?.rate
          const auditStop=evaluateResearchAuditStop({evaluation,valuation,pendingCosts})
          return {status:evaluation.status,reason:evaluation.reason,bounds:evaluation.bounds,
            gapWithNumericalError:evaluation.gapWithNumericalError,statisticallyAdequate:evaluation.statisticallyAdequate,
            auditStop,shadowOnly:!modules.options.jointAuditStop,liveQualification:false}
        }:undefined,
        async measureBlock(candidate,index) {
          return (await measureAuditReveal(candidate,index,budget.validationSignal,tuningRecommendationSet)).result
        },poolBlocks:measurement.poolProgressiveAuditCandidate}) : undefined
    let reachedTuningDeadline=performance.now()>=budget.tuningDeadline
    let reserveReentry
    if(stagingDiscovery&&evidenceDrivenReserve&&budget.reserveMs)trace?.('finalist-audit-handoff',{
      tuningElapsedMs,reserveMs:budget.reserveMs,attempted:attempted.size,measured:measured.length,
      reason:initialPanelHandoff?'initial-independent-panel':searchTimedOut||search.noProbeFits||reachedTuningDeadline?'measurement-deadline':
        search.deferredToFinalists?(prospectiveAuditDeferralReason??'deferred-to-finalists'):'tuning-ended'})
    // Once the total operational deadline has expired, do not start a new
    // finalist panel. The run is already incomplete; beginning more audit
    // work here only delays the explicit incomplete report.
    const auditDeadlineAvailable = () => finalistPanelMayStart({ validationAborted: budget.validationSignal.aborted, totalDeadline: budget.totalDeadline })
    // One approval authority for both the immediate handoff and final receipt
    // assembly. Reevaluate the output plan only if actual tuning evidence changes.
    const evaluatePanelApproval=panel=>{
      const qualifiedOutputPlan=anchoredSolver?currentFinalOutputPlan():undefined
      const cachedAuditExposure=!stagingDiscovery&&qualificationReceipts.hasPersistedExposure()
      const freshCompleteAudit=!cachedAuditExposure&&!qualificationHistory.length&&panel?.status==='panel-observed'&&
        panel.prefixes.at(-1)?.blocks===auditPlan?.windows.length
      const stagingApproval=stagingDiscovery
        ?evaluateAuditedStagingApproval({scope:fullFilePolicyScope,selectedKeys:panel?.set?.keys,
          auditComplete:freshCompleteAudit,outputPlanIndependent:qualifiedOutputPlan?.independent===true,
          eligible:Boolean(nativeMetric&&canBindQualifiedObservations&&modules.options.videoRateCeiling===undefined&&
            panel?.recommendations.every(row=>auditAdmission(row)&&isFeasibleAnchoredRecommendation(row,recommendationOptions)))})
        :undefined
      return {qualifiedOutputPlan,cachedAuditExposure,freshCompleteAudit,stagingApproval}
    }
    // Seal exact qualified selection pins and approvals once, before optional work.
    const sealQualifiedPanel=async(panel,approval)=>{
      if(approval?.status!=='validated'||selection||output)return []
      const prepared=[]
      for(const candidate of panel.recommendations){
        const key=policy.candidateEncodingKey(candidate)
        const effectiveState=effectiveStateFor(candidate)
        if(!effectiveState)continue
        const effectiveScope=effectiveState.scope
        const tuning=effectiveState.row
        const progress=qualificationReceipts.progress(candidate,progressiveBlocks.length,measurement.poolProgressiveAuditCandidate)
        if(!tuning?.sampleResponseFingerprint||!candidate.sampleResponseFingerprint||!progress.complete||
          progress.pooled?.sampleResponseFingerprint!==candidate.sampleResponseFingerprint||
          !auditAdmission(candidate)||!isFeasibleAnchoredRecommendation(candidate,recommendationOptions))continue
        parentSignal?.throwIfAborted()
        if(!await sourceUnchanged())throw new Error('Source changed before persisting qualified audit')
        const scope=approvedAuditScope(auditMeasurementScope,exactQualificationObservation(candidate,tuning),true)
        const saved=await modules.observationStore.upsertMeasured(scope,candidate,
          {probeWallMs:progress.elapsedMs,timingMode},()=>commandFor(candidate))
        const tuningScope=approvedTuningScope(measurementScope,scope)
        if(!saved)continue
        if(configuredFrameMetricScorer&&!measurementKey){
          const probeWallMs=effectiveState.wallMs
          if(!Number.isFinite(probeWallMs)||probeWallMs<=0||
            !await modules.observationStore.upsertMeasured(tuningScope,tuning,{probeWallMs,timingMode},()=>commandFor(tuning)))continue
        }else{
          const tuningRead=await modules.observationStore.readExact(effectiveScope,[candidate],metricBasis,timingMode,
            weightedSampling?undefined:sampleCutoff(maximumOutputBytesPerSecond),commandFor,new Set(),
            row=>acceptsSeedEvidence(row)&&row.sampleResponseFingerprint===tuning.sampleResponseFingerprint)
          if(!tuningRead.measurements[0])continue
          // Do not add the pin as a second example to the historical prior.
          const {warmSource:unusedWarmSource,...tuningPin}=tuningRead.measurements[0].observation
          await modules.observationStore.upsert(tuningScope,tuningPin)
        }
        const auditRead=await modules.observationStore.readExact(scope,[candidate],metricBasis,timingMode,
          maximumOutputBytesPerSecond,commandFor,new Set(),row=>row.sampleResponseFingerprint===candidate.sampleResponseFingerprint)
        const tuningRead=await modules.observationStore.readExact(tuningScope,[candidate],metricBasis,timingMode,
          weightedSampling?undefined:sampleCutoff(maximumOutputBytesPerSecond),commandFor,new Set(),
          row=>acceptsSeedEvidence(row)&&row.sampleResponseFingerprint===tuning.sampleResponseFingerprint)
        const storedAudit=auditRead.measurements[0]?.candidate,storedTuning=tuningRead.measurements[0]?.candidate
        if(storedAudit&&storedTuning&&
          exactQualificationObservation(storedAudit,storedTuning)===exactQualificationObservation(candidate,tuning)){
          prepared.push(selectionBinding(storedAudit,storedTuning,qualityProfile,approval))
        }
      }
      if(prepared.length!==approval.keys.length)return []
      parentSignal?.throwIfAborted()
      if(!await sourceUnchanged())throw new Error('Source changed before recording calibrated approvals')
      return persistQualifiedSelectionApprovals(modules.observationStore,approval,prepared,
        stagingDiscovery&&approval.qualification==='audited-staging-recommendation'?selectionReceipts=>{
        // A supervised caller may disconnect during optional continuation.
        // Deliver the already sealed, portable receipts before that can occur.
        const evidence=qualifiedPanelSealedEvidence.parse({qualification:'audited-staging-recommendation',
          selectionReceipts,optimalityCertified:false,publicationQualified:false})
        progress?.('qualified-panel-sealed',evidence)
      }:undefined)
    }
    let recommendationPanel = !sizeAuthorityBlock&&auditDeadlineAvailable() ? await auditTuningPanel() : undefined
    let panelApproval=evaluatePanelApproval(recommendationPanel)
    let sealedReceipts=stagingDiscovery?await sealQualifiedPanel(recommendationPanel,panelApproval.stagingApproval):[]
    const qualifiedAlternativePanels=[]
    const alternativeKeys=new Set()
    const retainQualifiedAlternative=state=>{
      if(!hasSealedFinalistPanel(state))return
      const identity=optimStreamMeasurementKey(state.sealedReceipts.map(selectionApprovalBinding))
      if(alternativeKeys.has(identity))return
      alternativeKeys.add(identity)
      qualifiedAlternativePanels.push({scope:state.stagingApproval.scope,set:state.panel.set,
        recommendations:state.panel.recommendations.map(candidate=>({...observableCandidate(candidate),
          candidateKey:policy.candidateEncodingKey(candidate),...summarizeRecommendationProjection(candidate,recommendationOptions)})),
        selectionReceipts:state.sealedReceipts,reason:'separately-approved-optional-panel'})
    }
    // A completed canonical panel makes its original reserve available,
    // not a requirement to fill time. Reprice tuning on the same solver
    // and retain the receipt cache for exact independent-audit reuse.
    const reserveBoundary=()=>
      Boolean(searchTimedOut||search.noProbeFits||search.deferredToFinalists||reachedTuningDeadline||
        searchBudgetMs===undefined&&protectedAuditPanel?.pendingWork)
    if(!sizeAuthorityBlock&&!selection&&stagingDiscovery&&evidenceDrivenReserve){
      const last=await recycleProgressiveAuditReserve(budget,{panel:recommendationPanel,panelApproval,
        stagingApproval:panelApproval.stagingApproval,sealedReceipts,nominationCandidates,refinedNominationEvidence,tuningRecommendationSet,
        blockedByReserve:reserveBoundary(),settledAudits:qualificationReceipts.settledCount()},async (state,timing)=>{
        reentryState=state
        // Only a complete prior panel earns reentry. Its durable selections
        // and frozen objective projection are unaffected by optional probes.
        committedAuditPanel=undefined;pendingAuditExpansion=undefined;protectedAuditPanel=undefined
        searchSignal=budget.searchSignal
        searchTimedOut=false
        reserveReentry??={...timing,tuningElapsedMs:0,newMeasurements:0,refinements:0,cycles:[]}
        trace?.('finalist-reserve-reentry',{cycle:reserveReentry.cycles.length+1,...timing})
        const tuningResumedAt=performance.now(), priorMeasurements=measured.length,priorRefinements=fidelityHistory.length,
          priorModelRefinements=modelRefinementHistory.length
        if(searchBudgetMs===undefined)await reconcileFinalistReserve('rejected-panel-reentry')
        await runSearch()
        if(searchBudgetMs===undefined&&committedAuditPanel?.pendingWork&&auditDeadlineAvailable())
          protectedAuditPanel??=committedAuditPanel
        const cycle={...timing,tuningElapsedMs:Math.round(performance.now()-tuningResumedAt),
          newMeasurements:measured.length-priorMeasurements,refinements:fidelityHistory.length-priorRefinements}
        tuningElapsedMs+=cycle.tuningElapsedMs
        reachedTuningDeadline=performance.now()>=budget.tuningDeadline
        let settled=state
        if(cycle.newMeasurements||cycle.refinements||priorModelRefinements!==modelRefinementHistory.length||
          qualificationReceipts.settledCount()>state.settledAudits||protectedAuditPanel?.pendingWork){
          protectedAuditPanel??=pendingAuditExpansion
          ;({rows:nominationCandidates,refinedNominationEvidence}=protectedAuditPanel??projectFinalistPanel())
          tuningRecommendationSet=protectedAuditPanel?.tuningSet??buildTuningRecommendationSet(nominationCandidates)
          const panel=await auditTuningPanel(), candidateApproval=evaluatePanelApproval(panel)
          const next={panel,panelApproval:candidateApproval,stagingApproval:candidateApproval.stagingApproval,
            sealedReceipts:await sealQualifiedPanel(panel,candidateApproval.stagingApproval),
            nominationCandidates,refinedNominationEvidence,tuningRecommendationSet}
          const union=selectSealedFinalistUnion(state,next,{...recommendationOptions,recommendationTier:auditTier})
          if(union){
            // Preserve original audit histories; selecting from their union
            // does not create an additional independent panel or sampling claim.
            const combined={...next.panel,set:union.set,recommendations:union.recommendations,
              observations:[...new Map([...state.panel.observations,...next.panel.observations]
                .map(row=>[policy.candidateEncodingKey(row.candidate),row])).values()],
              qualifiedUnion:{previousKeys:state.panel.set.keys,successorKeys:next.panel.set.keys}}
            const combinedApproval=evaluatePanelApproval(combined)
            const merged={...next,panel:combined,panelApproval:combinedApproval,stagingApproval:combinedApproval.stagingApproval,
              sealedReceipts:union.sealedReceipts}
            // Select by the existing canonical selector (including its own
            // meaningful-equivalence policy and protected role rules).
            // Prior feasible subsets are candidates; there is no second
            // scalar stopping threshold or signed-displacement test.
            const canonicalChange=JSON.stringify(state.panel.set.keys)!==JSON.stringify(union.set.keys)
            if(hasSealedFinalistPanel(merged)&&canonicalChange){
              retainedCompletedPanel=false
              settled=merged
            }else settled={...state,retainedCompletedPanel:true}
          }else if(hasSealedFinalistPanel(state)){
            // Incompatible scope (or conflicting observations) cannot replace
            // an existing approved result by a scalar utility comparison.
            settled={...state,retainedCompletedPanel:true}
          }else settled=retainCompletedFinalistPanel(state,next,auditPlan.windows.length)
          for(const alternative of [state,next])
            if(hasSealedFinalistPanel(alternative)&&alternative!==settled&&
              alternative.sealedReceipts.some(receipt=>!settled.sealedReceipts?.some(kept=>
                kept.qualificationObservationFingerprint===receipt.qualificationObservationFingerprint&&kept.candidateKey===receipt.candidateKey)))
              retainQualifiedAlternative(alternative)
          if(settled.retainedCompletedPanel){
            retainedCompletedPanel=true
            cycle.optionalPanelDisposition=hasSealedFinalistPanel(next)?'approved-but-not-selected':next.panel?.reason??next.panel?.status??'unavailable'
          }
        }
        ;({nominationCandidates,refinedNominationEvidence,tuningRecommendationSet}=settled)
        const settledAudits=qualificationReceipts.settledCount()
        cycle.newAuditReceipts=settledAudits-state.settledAudits
        reserveReentry.tuningElapsedMs+=cycle.tuningElapsedMs
        reserveReentry.newMeasurements+=cycle.newMeasurements
        reserveReentry.refinements+=cycle.refinements
        reserveReentry.cycles.push(cycle)
        trace?.('finalist-reserve-cycle-end',cycle)
        // Retaining the prior sealed panel is a publication decision, not a
        // continuation authority. Fresh measured or settled-audit evidence
        // must still release any ordinary reserve; the recycle guard rejects
        // cache-only cycles when no exact receipt progress was made.
        return {...settled,settledAudits,blockedByReserve:reserveBoundary()}
      })
      ;({panel:recommendationPanel,panelApproval,sealedReceipts}=last)
      if(last.operationalTimeout){searchTimedOut=true;reachedTuningDeadline=true}
    }
    parentSignal?.throwIfAborted()
    const qualifiedPanelHandoff=!selection&&hasSealedFinalistPanel({panel:recommendationPanel,stagingApproval:panelApproval.stagingApproval,sealedReceipts})
    if(qualifiedPanelHandoff){
      const evidence={reason:'qualified-panel-handoff',qualifiedCandidates:panelApproval.stagingApproval.keys.length,
        continuationReason:retainedCompletedPanel?'retained-sealed-panel':
          budget.validationSignal.aborted||reachedTuningDeadline?'operational-budget':search.noProbeFits?'no-affordable-action':'existing-search-stop',
        optimalityCertified:false,publicationQualified:false}
      progress?.('qualified-panel-handoff',evidence)
      trace?.('qualified-panel-handoff',evidence)
    }
    const resolvedCount = policy.countResolvedOptimizationCoordinates(catalogue, measured, sampledSavingsRejections, search.unsupportedKeys)
    searchTimedOut ||= (resolvedCount < catalogue.length || search.solverKind==='anchored-replacement-experimental') &&
      reachedTuningDeadline
    // Coordinate exhaustion cannot qualify a missing size prerequisite.
    // This is a source preflight boundary, not a solver or budget stop.
    const completionBoundary=sizeAuthorityBlock??(qualifiedPanelHandoff?'qualified-panel-handoff':unresolvedActionSelection?'unresolved-action-selection':search.deferredToFinalists?prospectiveAuditDeferralReason:undefined)
    if(stagingDiscovery&&!selection&&!output&&!completionBoundary&&!retainedCompletedPanel&&!searchTimedOut&&
      !search.noProbeFits&&!searchSignal.aborted&&!budget.validationSignal.aborted&&resolvedCount===catalogue.length){
      let terminalEconomics
      try{
        terminalEconomics=await ordinaryTerminalActionEconomics(policy,{catalogue,
          resolvedKeys:policy.resolvedOptimizationCoordinateKeys(measured,sampledSavingsRejections,search.unsupportedKeys),
          measured,nominationCandidates,nominationAdmission,tuningRecommendationSet,fidelityProgress,qualificationReceipts,
          progressiveBlockCount:progressiveBlocks.length,poolBlocks:measurement.poolProgressiveAuditCandidate,probeWallMsByCandidate,
          fidelityOptions,metricBasis,concurrentProbes,automaticPipeline,
          maxScoreCapacity:modules.deviceScheduler?.maxScoreCapacity??1,signal:searchSignal})
      }catch(error){if(!isAbortFrom(error,searchSignal))throw error}
      parentSignal?.throwIfAborted()
      // No effect on probabilistic dispatch or admission. Use the actual
      // empty-domain certificate; otherwise keep any existing estimated bound.
      searchTimedOut ||= searchSignal.aborted||budget.validationSignal.aborted
      if(!searchSignal.aborted&&!budget.validationSignal.aborted&&terminalEconomics)
        latestJointEconomics=terminalEconomics
      else if(latestJointEconomics?.reason==='declared-action-domain-exhausted')latestJointEconomics=undefined
    }
    const stopping = completionBoundary?{shouldStop:true,reason:completionBoundary,optimalityCertified:false,certification:'not-available'}:
      search.stoppingEvidence(catalogue.length, resolvedCount, searchTimedOut)
    const jointCompletion = search.solverKind==='anchored-replacement-experimental'&&!capture&&!modules.options.jointPanelCapture
      ?jointSearchCompletion({economics:latestJointEconomics,catalogueExhausted:resolvedCount===catalogue.length,
        interrupted:retainedCompletedPanel||searchTimedOut||search.noProbeFits,economicStop:Boolean(search.economicStop),
        statisticalStop:stopping,blockedReason:completionBoundary}):undefined
    const partialSearch = retainedCompletedPanel||Boolean(completionBoundary)||(jointCompletion?jointCompletion.status==='incomplete':!policy.isOptimizationSearchComplete(stopping))
    if (!partialSearch) await checkpointMarginalUtility(true)
    const searchStop = completionBoundary??(retainedCompletedPanel?'optional-panel-incomplete-retained-completed-panel':stopping.reason === 'operational-budget' ? 'measurement-deadline'
      : search.deferredToFinalists ? (initialPanelHandoff&&!reentryState?'initial-independent-panel':'deferred-to-finalists')
      : stopping.reason === 'catalogue-exhausted' ? 'configured-catalogue-exhausted' : stopping.reason)
    progress?.('search-stop: ' + searchStop)
    trace?.('search-stop', { reason: searchStop, searchElapsedMs: tuningElapsedMs, finalistValidationReserveMs: budget.reserveMs, attempted: attempted.size, resolved: resolvedCount,
      measured: measured.length, probeFailures, catalogueSize: catalogue.length, stopping, economicStop: search.economicStop,
      unsupportedCount: search.unsupportedKeys.size, activeCatalogueSizes: search.activeCatalogueSizes })
    const economics = { sourceDurationSeconds: analysis.durationMs / 1000, sourceSizeBytes: Number(input.size),
      searchWallSeconds: tuningElapsedMs / 1000, verificationSeconds: budget.reserveMs / 1000,
      bytesPerComputeSecond: policy.configuredOptimStreamComputeValue() }
    const provisionalSet=anchoredSolver
      ? provisionalRecommendationSet(nominationCandidates.filter(nominationAdmission),
        tuningRecommendationSet,recommendationPanel,recommendationOptions) : undefined
    const {qualifiedOutputPlan,cachedAuditExposure,freshCompleteAudit,stagingApproval}=panelApproval
    const anchoredApproval=anchoredSolver&&!stagingDiscovery?evaluateFullFileApproval(fullFileCalibration,undefined,
      recommendationPanel?.set?.keys??[],{
        auditComplete:freshCompleteAudit,
        outputPlanIndependent:qualifiedOutputPlan?.independent===true}):undefined
    let executionApproval=stagingApproval
    if(recommendationPanel&&(qualificationHistory.length||cachedAuditExposure||reserveReentry?.newMeasurements||reserveReentry?.refinements)){
      recommendationPanel.adaptiveExposure=true
      if(cachedAuditExposure){
        recommendationPanel.cachedAuditExposure=true
        recommendationPanel.statisticalCoverage=false
      }
      if(recommendationPanel.qualification==='independent-panel-measured')recommendationPanel.qualification='adaptive-panel-measured'
    }
    const diagnosticChoices = capture || anchoredSolver || selection ? undefined : policy.inBudgetOptimStreamChoices(measured, maximumOutputBytesPerSecond, economics)
    const diagnostics = finalistPanel && diagnosticChoices ? await finalistPanel.auditProfiles(
      policy, maximumOutputBytesPerSecond, economics, measured, diagnosticChoices) : undefined
    const profileValidation = diagnostics?.panel
    const heldOutChoices = diagnostics?.heldOutChoices
    if (profileValidation) trace?.('profile-validation', { ...profileValidation, heldOutChoices })
    const ranked = audit && !anchoredSolver && !selection ? policy.rankAlternativeMeasuredFinalists(measured, maximumOutputBytesPerSecond, qualityProfile, economics) : []
    const auditOutcome = selectedAudit ? {status:'validated',winner:selectedAudit,observations:[{
      candidate:catalogue[0],status:'passed',measurement:selectedAudit}]} :
      anchoredSolver ? undefined : await finalistPanel?.qualify(policy, qualityProfile, maximumOutputBytesPerSecond, economics,
      profileValidation, () => ranked.length ? ranked : undefined)
    parentSignal?.throwIfAborted()
    const elapsedMs = Math.round(performance.now() - startedAt)
    const after = await lstat(sourcePath, { bigint: true })
    if (!sameOptimStreamSourceStat(input, after)) {
      throw new Error('The input changed during measurement; the result was discarded')
    }
    let selected, decision
    if (selectedAudit) {
      // The exact stored audit has already passed receipt binding and feasibility.
      // A tuning-only estimate cannot veto this explicitly selected coordinate.
      selected = auditOutcome.winner
      decision = absoluteQualityUnestablished ? 'independently-measured-relative-recommendation' : 'audit-qualified-unverified-playback'
    } else if (anchoredSolver) {
      selected = nominationCandidates.find(row => policy.candidateEncodingKey(row) === tuningRecommendationSet?.keys[0])
      decision = selected ? 'sample-relative-recommendation' : 'search-incomplete-no-sample-qualifier'
    } else try {
      selected = policy.selectMeasuredCandidate(qualityProfile, measured, maximumOutputBytesPerSecond, economics)
      decision = maximumOutputBytesPerSecond !== undefined ? (absoluteQualityUnestablished ? 'sample-relative-recommendation' : 'sample-qualified-unverified-playback') : 'sample-quality-only-unknown-savings'
    } catch (error) {
      if (!(error instanceof policy.MeasuredQualityError)) throw error
      decision = partialSearch ? 'search-incomplete-no-sample-qualifier'
        : sampledSavingsRejections.length ? 'no-quality-and-savings-qualifier-in-sample' : error.decisionStatus
    }
    const observedFrontier = currentFrontier()
    const observedBest = selected
    const bestInBudgetSample = policy.bestInBudgetOptimStreamObservation(measured, maximumOutputBytesPerSecond)
    let validation
    if (selectedAudit) {
      validation = auditOutcome
    } else if (anchoredSolver) {
      // Do not authorize export from an unqualified panel or substitute a legacy winner.
      selected = recommendationPanel?.recommendations[0]
      decision = selected ? recommendationPanel?.status==='panel-prefix-observed'?'research-prefix-relative-recommendation':
        recommendationPanel?.adaptiveExposure?'adaptively-audited-relative-recommendation':'independently-measured-relative-recommendation' : provisionalSet ? 'sample-relative-recommendation' : 'insufficient-validation'
      validation = executionApproval?.status==='validated'&&selected?
        {status:'validated',winner:selected,qualification:executionApproval,observations:recommendationPanel.observations}:
        {status:'insufficient-validation',reason:sizeAuthorityBlock??recommendationPanel?.reason??(!auditPlan?.independent?'audit-windows-overlap':
          !tuningRecommendationSet?.keys.length?'no-feasible-measured-recommendation':
          stagingApproval?.reason??anchoredApproval?.reason??'independent-audit-incomplete'),
          observations:recommendationPanel?.observations??[]}
      if(validation.status==='validated')decision=executionApproval.qualification
    } else if (requiresIndependentValidation && auditPlan) {
      validation = !observedBest ? { status: 'not-started-no-observed-qualifier', observations: [] }
        : !auditPlan.independent ? { status: 'insufficient-validation', reason: 'audit-windows-overlap', observations: [] }
        : !audit ? { status: 'insufficient-validation', reason: 'unknown-retained-stream-rate', observations: [] }
        : auditOutcome ?? { status: 'not-started-no-observed-qualifier', observations: [] }
      if (observedBest) {
        selected = validation.winner
        decision = selected ? (absoluteQualityUnestablished ? 'independently-measured-relative-recommendation' : 'audit-qualified-unverified-playback') : validation.status
      }
    }
    // Price only already qualified staging coordinates. A source-only
    // recommendation must not silently dispatch a full encode, and an
    // explicitly selected output must not be replaced by a different one.
    const stagedOutputPrices=admitOutputFeedback&&grainPolicy==='preserve'&&auditPlan?.independent&&
      executionApproval?.status==='validated'&&!selection&&!output
      ?executionApproval.keys.map(key=>continuationPrice(
        recommendationPanel?.recommendations.find(row=>policy.candidateEncodingKey(row)===key),
        key,recommendationPanel?.set?.effortReference)):undefined
    // Terminal valuation remains diagnostic, using only the compatible
    // single-output reveal history. Never borrow the recommendation-set
    // opportunity rate or spend a source-only search budget on encoding.
    const stagedOutputAxes=recommendationUtilityAxes(recommendationPanel?.set?.effortReference)
    const stagedOutputOpportunity=stagedOutputPrices?estimateOutputOpportunityRate(
      jointAuditRevealScope?jointAuditRevealHistory:terminalAuditHistory,{
        sourceKey,axes:stagedOutputAxes,effortReference:recommendationPanel?.set?.effortReference}):undefined
    const stagedOutputContinuation=stagedOutputPrices?evaluateOutputContinuation({
      terminal:stagedOutputPrices,axes:stagedOutputAxes,opportunityRate:stagedOutputOpportunity?.rate
    }):undefined
    const linkedOutputEvidence=stagedOutputPrices&&fidelityHistoryScope?linkedFidelityOutputEvidence(
      historicalFidelityHistory,verifiedOutputHistory,rejectedOutputHistory,{sourceKey}):undefined
    const postAuditSource = await lstat(sourcePath, { bigint: true })
    if (!sameOptimStreamSourceStat(input, postAuditSource)) {
      throw new Error('The input changed during validation; the result was discarded')
    }
    const finalOutputPlan = requiresIndependentValidation && output ? currentFinalOutputPlan() : undefined
    let encoding
    const outputRejections = []
    if (output) {
      const priorRejection=selection&&selected?exactRejectedOutput(policy,selected,selection,finalOutputPlan,linkedOutputRejections):undefined
      const block = localEncodeEvidenceBlocker({ finalOutputPlan, requiresIndependentValidation, validation, partialSearch,
        selected, maximumOutputBytesPerSecond, decision, metricBasis, priorRejection })
      if (block) {
        encoding = { status: 'not-qualified', ...block }
      } else {
        const capabilityRecheckStarted = performance.now()
        trace?.('export-capability-recheck-start', {})
        if (await modules.recheckCapabilities() !== fingerprint) {
          throw new Error('Encoder capability snapshot changed since measurement; repeat the search')
        }
        trace?.('export-capability-recheck-end', { wallMs: Math.round(performance.now() - capabilityRecheckStarted) })
        const outputDirectory = path.dirname(output)
        parentSignal?.throwIfAborted()
        progress?.('output-delivery-preflight')
        // Reclaim only abandoned owner-bound quiescent staging, before
        // deciding whether a new full-file candidate can fit on this volume.
        const abandonedOutputStages = await pruneOptimStreamScratch(outputDirectory, Date.now(), 'output')
        if (abandonedOutputStages) trace?.('export-abandoned-staging-reclaimed', { stages: abandonedOutputStages })
        await preflightOptimStreamOutputDelivery(outputDirectory)
        const space = await statfs(outputDirectory, { bigint: true })
        if (space.bavail * space.bsize < input.size) throw new Error('Not enough free space to stage a verified output')
        const encodeTimeoutMs = modules.options.encodeTimeoutSeconds===undefined?null:modules.options.encodeTimeoutSeconds*1000
        const verificationTimeoutMs = modules.options.verificationTimeoutSeconds===undefined?null:modules.options.verificationTimeoutSeconds*1000
        const exportBudget=createExportStageBudget({encodeTimeoutMs,verificationTimeoutMs,parentSignal,
          deadlineSignal:measurement.createMediaProcessDeadlineSignal})
        let activeBudget
        // The sealed selected receipt owns the only output attempt.
        const spend = (kind,work)=>{
          activeBudget=kind
          return exportBudget(kind,stageSignal=>{signal=stageSignal;return work()},trace)
        }
        selectedOutput: {
          const coordinate = policy.candidateEncodingKey(selected)
          const stageTimes = {}
          let activeStage,completedBytes,completedQuality,outputFeedbackPersistence
          const outputAttempt = randomUUID()
          // Only the already validated selected-execution receipt establishes this binding.
          const tuningAnchor=selectedTuningAnchor
          const recordRejection = async details => {
            const approved = validation?.winner
            if (!outputFeedbackScope || !approved?.sampleResponseFingerprint || !await sourceUnchanged()) return
            signal.throwIfAborted()
            const commandFingerprint = optimStreamCommandFingerprint(commandFor(selected))
            await modules.observationStore.recordRejectedOutputFeedback(outputFeedbackScope, {
              identity: optimStreamMeasurementKey(['rejected-output-v1', sourceKey, coordinate, commandFingerprint,
                approved.sampleResponseFingerprint, outputAttempt]),
              method: 'selected-output-v1', outcome: 'rejected', sourceKey, candidateKey: coordinate,
              auditResponseFingerprint: approved.sampleResponseFingerprint, commandFingerprint,
              lane:policy.candidateDeviceKey(selected), auditScope:auditMeasurementScope,
              ...(tuningAnchor?{tuningAnchor}:{}),
              sourceBytes: Number(input.size), durationSeconds:analysis.durationMs/1000, stageTimesMs: { ...stageTimes },
              ...(selection?.recommendationTier==='space-saver'?{recommendationTier:selection.recommendationTier,minimumSavingsFraction:selection.minimumSavingsFraction}:{}),
              ...details,
            })
          }
          const recordSizeRejection = (bytes, reason, censored = false) => recordRejection({
            reason, stage: 'size', completeness: censored ? 'censored-container-bytes' : 'completed-container-bytes',
            ...(censored ? { lowerBoundBytes: bytes } : { actualOutputBytes: bytes }),
          })
          const outputStage = await createOptimStreamOutputStage(outputDirectory)
          const exportStage = (stage, work) => runLocalExportStage(stage, signal, (event, details) => {
            if (event === 'export-stage-end') stageTimes[stage] = details.wallMs
            if (event === 'export-stage-start') { activeStage=stage; progress?.(stage) }
            trace?.(event, { coordinate, ...details })
          }, () => outputStage.run(work, error => error instanceof measurement.OptimStreamTerminationError))
          const encodeScratch = outputStage.directory
          const staged = outputStage.candidatePath(outputExtension)
          trace?.('export-candidate-start', { coordinate })
          let sizeLimitBytes, selectedSizeEvidence, qualityRejection
          try {
            const spaceSaverLimit=selection?.recommendationTier==='space-saver'?policy.spaceSaverOutputLimit(Number(input.size)):undefined
            if(selection?.recommendationTier==='space-saver'&&(spaceSaverLimit===undefined||selection.minimumSavingsFraction!==policy.SPACE_SAVER_MINIMUM_SAVINGS_FRACTION))
              throw new Error('Selected space-saver margin differs from installed policy')
            const outputCalibration=anchoredSelection?
              await resolveSelectedOutputQuality(selection,sourceKey,modules.observationStore,metricBasis,
                async()=>contentSha256??(await hashOptimStreamSourceIdentity(sourcePath,input,signal)).sha256):undefined
            const options = optionsFor(selected)
            const template = modules.command.TranscodeCommandFactory.buildMeasuredCandidateTemplate(options, analysis, outputExtension)
            await spend('encoding', () => exportStage('encoding', async () => {
              if (!await sourceUnchanged()) throw new Error('The input changed before encoding')
              const encoded = await modules.fullFileEncoder.encode({ binary: modules.ffmpeg, inputPath: sourcePath,
                outputPath: staged, template, outputMode: 'new', inputArgs: localInput,
                maxOutputBytes: spaceSaverLimit??Number(input.size), durationMs: analysis.durationMs, signal,
                onOutputSizeLimit: (bytes, reason) => {
                  sizeLimitBytes = bytes
                  if (anchoredSelection) selectedSizeEvidence = { bytes, reason, censored: true }
                } })
              if (!encoded) signal.throwIfAborted()
              if (!encoded) throw new Error('Full-file encoding did not complete')
              if (!await sourceUnchanged()) throw new Error('The input changed during encoding')
            }))
            await spend('verification', async () => {
              const stagedStat = await stat(staged, { bigint: true })
              completedBytes=Number(stagedStat.size)
              if (!hasPositiveCompletedSavings(input.size, stagedStat.size)||spaceSaverLimit!==undefined&&stagedStat.size>BigInt(spaceSaverLimit)) {
                const reason = new Error(spaceSaverLimit===undefined?'Encoded result is empty or does not reduce the original size':'Encoded result fails configured minimum total-file space-saver savings')
                if (stagedStat.size > 0n) {
                  const bytes = Number(stagedStat.size)
                  await recordSizeRejection(bytes, reason.message)
                  if (anchoredSelection) selectedSizeEvidence = { bytes, reason, censored: false }
                }
                throw reason
              }
              if (!finalOutputPlan?.independent) throw new Error('Completed output requires independent verification windows')
              const validationPositions = finalOutputPlan.positions
              const heldOutWindows = finalOutputPlan.windows
              const calibratedOutput=outputCalibration?await exportStage('calibrated-output-frame-count',async()=>({
                ...outputCalibration,sourceFrames:await countCalibrationVideoFrames(measurement,modules.ffprobe,sourcePath,localInput,signal),
                outputFrames:await countCalibrationVideoFrames(measurement,modules.ffprobe,staged,localInput,signal)
              })):undefined
              const quality = await exportStage('quality-verification', async () => {
                const verified=await service.verifyOutputQuality({
                sourcePath: sourcePath, outputPath: staged, outputDirectory: encodeScratch, ...(artworkIndexes.length?{}:{trustedStagedOutput:true}),
                durationMs: analysis.durationMs, samplePositions: validationPositions, qualityProfile, signal, referenceFilter,
                approvedFinalist: auditPlan && validation?.winner ? { plan: auditPlan, measurement: validation.winner } : undefined,
                calibratedOutput,
                })
                // Fresh independent output must pass its sealed tier before any publication.
                if (!calibratedOutput) requireConfiguredOutputQuality(policy, measurement, selected, verified, qualityProfile,selection?.recommendationTier)
                return verified
              }).catch(async error => {
                if (error instanceof measurement.FullOutputQualityRegressionError) {
                  qualityRejection = matchedOutputQualityRejection(error, Number(input.size), Number(stagedStat.size), stageTimes)
                  if (qualityRejection.completeness) await recordRejection(qualityRejection)
                }
                throw error
              })
              completedQuality={outputQuality:quality,outputQualityPlan:calibratedOutput?
                {heldOut:false,coverage:'all-aligned-frames',frames:calibratedOutput.sourceFrames}:
                {heldOut:true,windows:heldOutWindows}}
              const stagedMetadata = await exportStage('output-metadata', () => probe(staged))
              const outputAnalysis = modules.parser.parseFFprobeOutput(staged, stagedMetadata)
              if (!await sourceUnchanged()) throw new Error('The input changed before packet verification')
              const sourceRetainedMetrics=await exportStage('source-packet-timing',()=>completeSourcePacketMetrics(signal))
              if (!await sourceUnchanged()) throw new Error('The input changed during source packet verification')
              const timingAnalysis=modules.packetScanner.applyPacketMetricsToAnalysis(analysis,sourceRetainedMetrics)
              const outputMetrics=await exportStage('output-packet-timing',()=>completedOutputPacketMetrics(staged,stagedMetadata,signal))
              const completeOutputAnalysis=modules.packetScanner.applyPacketMetricsToAnalysis(outputAnalysis,outputMetrics)
              const {streamPlan}=await exportStage('stream-and-decode-verification', () => modules.verify.verifyCompletedOutputStreams({
                sourceAnalysis: analysis, timingAnalysis, outputAnalysis: completeOutputAnalysis, options,
                params: { encoder: selected.encoder, expectedAudioCount: mappedAudio.length, expectedSubtitleCount: mappedSubtitles.length, sourceHdrFormat: analysis.video?.hdrFormat },
                runner, binary: modules.ffmpeg, outputPath: staged, signal,
              }))
              if (JSON.stringify(retainedAttachmentSignature(metadata.streams)) !== JSON.stringify(retainedAttachmentSignature(stagedMetadata.streams))) {
                throw new modules.verify.RetainedStreamVerificationError('Retained attachment payload or metadata changed')
              }
              if (retainedPacketIndexes.length) {
                const dispositionSignature = (streams, source) => streams
                  .filter(stream => source ? stream.codec_type === 'audio' && mappedAudio.includes(stream.index) || stream.codec_type === 'subtitle' && mappedSubtitles.includes(stream.index) : stream.codec_type === 'audio' || stream.codec_type === 'subtitle')
                  .map(stream => [stream.codec_type, Object.keys(stream.disposition ?? {}).filter(flag => stream.disposition[flag] === 1 && (flag !== 'default' || stream.codec_type !== 'subtitle' || streamPlan.defaultSubtitle === 'preserve')).sort()])
                if (JSON.stringify(dispositionSignature(metadata.streams, true)) !== JSON.stringify(dispositionSignature(stagedMetadata.streams, false))) {
                  throw new modules.verify.RetainedStreamVerificationError('Retained audio or subtitle dispositions changed')
                }
                await exportStage('retained-packet-verification', async () => {
                  if(!await sourceUnchanged())throw new Error('Source changed before retained packet verification')
                  await modules.verify.verifyRetainedPacketPayloads(streamPlan,{metadata,metrics:sourceRetainedMetrics},
                    {metadata:stagedMetadata,metrics:outputMetrics},(index,identity)=>sourceAc3Proof(index,identity,signal),audioConversions??[])
                })
              }
              const finalSource = await lstat(sourcePath, { bigint: true })
              if (!sameOptimStreamSourceStat(input, finalSource)) throw new Error('The input changed during encoding; verification was discarded')
              signal.throwIfAborted()
              if(calibratedOutput&&!await modules.observationStore.readActiveFullFileCalibrationByFingerprint(calibratedOutput.fingerprint))
                throw new measurement.CalibratedOutputQualityIncompleteError('Output calibration was replaced during verification')
              if(outputFeedbackScope&&validation?.winner?.sampleResponseFingerprint){
                const approved=validation.winner,basis=grainPolicy==='remove'?'primary-reference':'symmetric-filtered'
                const auditQuality=recommendationQuality(approved,basis),outputQuality=recommendationQuality(quality,basis)
                const auditVideoRate=recommendationVideoRate(approved),effort=recommendationEncodeEffort(approved)
                const commandFingerprint=optimStreamCommandFingerprint(commandFor(selected))
                if(auditQuality&&outputQuality&&Number.isFinite(auditVideoRate)&&auditVideoRate>0&&
                  Number.isFinite(retainedBytesPerSecond)&&retainedBytesPerSecond>=0&&stageTimes.encoding>0){
                  outputFeedbackPersistence=await modules.observationStore.recordVerifiedOutputFeedback(outputFeedbackScope,{
                    identity:optimStreamMeasurementKey(['verified-output-v1',sourceKey,coordinate,commandFingerprint,approved.sampleResponseFingerprint]),
                    sourceKey,candidateKey:coordinate,lane:policy.candidateDeviceKey(selected),auditResponseFingerprint:approved.sampleResponseFingerprint,commandFingerprint,
                    ...(tuningAnchor?{tuningAnchor}:{}),
                    ...(quality.calibratedComparison?{fullFileQuality:{fingerprint:quality.calibratedComparison.fingerprint,
                      frames:quality.frameCount,lowerBounds:quality.calibratedComparison.lowerBounds,observed:quality.calibratedComparison.observed}}:{}),
                    sourceBytes:Number(input.size),actualOutputBytes:Number(stagedStat.size),durationSeconds:analysis.durationMs/1000,
                    ...(selection?.recommendationTier==='space-saver'?{recommendationTier:selection.recommendationTier,minimumSavingsFraction:selection.minimumSavingsFraction}:{}),
                    retainedRate:retainedBytesPerSecond,auditVideoRate,auditMean:auditQuality.mean,auditP5:auditQuality.p5,
                    outputMean:outputQuality.mean,outputP5:outputQuality.p5,
                    ...(Number.isFinite(effort)&&effort>0?{auditEffort:effort}:{}),actualEncodeWallMs:stageTimes.encoding,
                    stageTimesMs:{...stageTimes},outputObservation:measurement.completedOutputQualityObservation(quality),
                    ...(auditMeasurementScope&&quality.matchedAuditEvidence?{matchedAudit:{
                      scope:auditMeasurementScope,quality:quality.matchedAuditEvidence,stageTimesMs:{...stageTimes}
                    }}:{})})
                }
              }
              if(!await sourceUnchanged())throw new Error('Source changed before publication')
              if(calibratedOutput&&!await modules.observationStore.readActiveFullFileCalibrationByFingerprint(calibratedOutput.fingerprint))
                throw new measurement.CalibratedOutputQualityIncompleteError('Output calibration was replaced before publication')
              await outputStage.deliver(outputExtension, output, signal)
              encoding = { status: 'verified-output', encodeTimeoutMs, verificationTimeoutMs, stageTimesMs: stageTimes, output, outputBytes: Number(stagedStat.size), bytesSaved: Number(input.size - stagedStat.size),
                ...completedQuality, ...(outputFeedbackPersistence?{outputFeedbackPersistence}:{}), retainedAudio: analysis.audioTracks.length, retainedSubtitles: analysis.subtitleTracks.length }
            })
          } catch (error) {
            terminationUnconfirmed = error instanceof measurement.OptimStreamTerminationError
            if (isAbortFrom(error, signal) || error?.name === 'TimeoutError' ||
                error instanceof measurement.CalibratedOutputQualityIncompleteError) {
              trace?.('export-candidate-incomplete', { coordinate, reason: error.message, stageTimes })
              encoding = { status: activeBudget === 'encoding' ? 'encoding-incomplete' : 'verification-incomplete',
                reason: error.message, incompleteStage:activeStage, encodeTimeoutMs, verificationTimeoutMs, stageTimesMs: stageTimes,
                ...(completedBytes!==undefined?{stagedBytes:completedBytes}:{}),
                ...(completedQuality?.outputQuality.matchedAuditEvidence?{matchedAuditEvidence:completedQuality.outputQuality.matchedAuditEvidence}:{}) }
              break selectedOutput
            }
            if (!terminationUnconfirmed && !(error instanceof modules.verify.RetainedStreamVerificationError) &&
                sizeLimitBytes !== undefined && !signal.aborted)
              await recordSizeRejection(sizeLimitBytes, error.message, true)
            const rejectedSize = anchoredSelection && selectedOutputSizeRejection(error, selectedSizeEvidence, stageTimes, signal)
            if (rejectedSize) {
              outputRejections.push({ coordinate, reason: rejectedSize.reason,
                ...(rejectedSize.lowerBoundBytes === undefined
                  ? { actualOutputBytes: rejectedSize.actualOutputBytes } : { lowerBoundBytes: rejectedSize.lowerBoundBytes }) })
              trace?.('export-candidate-rejected', outputRejections.at(-1))
              encoding = rejectedSize
              break selectedOutput
            }
            const rejectedStreams=selection&&modules.verify.describeRetainedStreamRejection(error,{
              stagedBytes:completedBytes,completedQuality,stage:activeStage,stageTimesMs:stageTimes,signal})
            if(rejectedStreams){
              if(!await sourceUnchanged())throw new Error('Source changed during rejected output verification')
              signal.throwIfAborted()
              const observed=measurement.completedOutputQualityObservation(rejectedStreams.outputQuality)
              if(observed)await recordRejection({reason:rejectedStreams.reason,stage:'retained-stream',completeness:'completed-container-and-quality',
                actualOutputBytes:rejectedStreams.stagedBytes,outputObservation:observed,rejectedStage:rejectedStreams.rejectedStage,
                ...(rejectedStreams.outputQuality.calibratedComparison?{fullFileQuality:{fingerprint:rejectedStreams.outputQuality.calibratedComparison.fingerprint,
                  frames:rejectedStreams.outputQuality.frameCount,lowerBounds:rejectedStreams.outputQuality.calibratedComparison.lowerBounds,observed:rejectedStreams.outputQuality.calibratedComparison.observed}}:{}),
                ...(rejectedStreams.outputQuality.matchedAuditEvidence?{quality:rejectedStreams.outputQuality.matchedAuditEvidence}:{}),
                ...(rejectedStreams.retainedStreamMismatch?{retainedStreamMismatch:rejectedStreams.retainedStreamMismatch}:{})})
              outputRejections.push({coordinate,reason:rejectedStreams.reason,rejectedStage:rejectedStreams.rejectedStage})
              trace?.('export-candidate-rejected',outputRejections.at(-1))
              encoding=rejectedStreams
              break selectedOutput
            }
            if (!(error instanceof measurement.FullOutputQualityRegressionError)) throw error
            const rejection = qualityRejection ?? { reason: error.message }
            outputRejections.push({ coordinate, ...rejection })
            trace?.('export-candidate-rejected', outputRejections.at(-1))
            encoding={status:'no-verified-output',...rejection}
          } finally {
            if (!terminationUnconfirmed && !await outputStage.cleanup()) {
              terminationUnconfirmed = true
              throw new Error('Output stage ownership cleanup could not be confirmed')
            }
          }
        }
      }
    }
    if ((measurementKey || contentSha256 || experimentalMeasurement || configuredFrameMetricScorer || session) && !await sourceUnchanged()) throw new Error('The input changed during benchmark measurement')
    // Only producer-observed, independently admitted results may issue a
    // portable receipt. The local store remains the authority at execution.
    const selectionReceipts=[]
    const choiceOptions={candidates:measured,complete:!partialSearch,sourceSize:Number(input.size),
      sourceDurationSeconds:analysis.durationMs/1000,nonVideoBytesPerSecond:retainedBytesPerSecond,
      maximumVideoBytesPerSecond:maximumOutputBytesPerSecond}
    // The anchored recommendation set owns all ordinary discovery choices.
    // The isolated legacy review contract alone retains profile choices.
    let qualityChoices=anchoredSolver||selection?undefined:policy.summarizeMeasuredOptimizationQualityChoices(choiceOptions)
    if(executionApproval?.status==='validated'&&!selection&&!output){
      const prepared=stagingDiscovery?sealedReceipts:await sealQualifiedPanel(recommendationPanel,executionApproval)
      if(prepared.length===executionApproval.keys.length&&new Set(prepared.map(receipt=>receipt.candidateKey)).size===executionApproval.keys.length&&
        executionApproval.keys.every(key=>prepared.some(receipt=>receipt.candidateKey===key))){
        selectionReceipts.push(...prepared)
      }else{
        executionApproval={status:'insufficient-validation',reason:'qualified-selection-receipt-unavailable',liveQualification:false}
        validation={status:'insufficient-validation',reason:executionApproval.reason,observations:recommendationPanel.observations}
        decision='insufficient-validation'
      }
    }
    // Each profile winner must come from the existing shared independent
    // panel. Do not run three independent searches or present its tuning
    // winner as an approved configuration when the held-out winner differs.
    if(!selection&&!output&&!reviewDirectory&&!capture&&!experimentalMeasurement&&!anchoredSolver&&
      sourceIdentity.kind==='filesystem-v1'&&measurementKey&&auditPlan?.independent&&metricBasis?.model==='vmaf_v1.0.16_3d0h'&&
      modules.options.videoRateCeiling===undefined){
      qualityChoices=qualityChoices.map(choice=>{
        const outcome=choice.profile===qualityProfile&&validation?.status==='validated'?validation:
          profileValidation?selectIndependentPanelFinalist(policy,choice.profile,maximumOutputBytesPerSecond,economics,profileValidation):undefined
        if(outcome?.status!=='validated')return choice
        const candidate=outcome.winner,tuning=measured.find(row=>policy.candidateEncodingKey(row)===policy.candidateEncodingKey(candidate))
        if(!tuning?.sampleResponseFingerprint||!candidate.sampleResponseFingerprint)return choice
        const projected=policy.summarizeMeasuredOptimizationQualityChoices({...choiceOptions,candidates:[candidate],complete:true,
          searchedProfile:choice.profile}).find(row=>row.profile===choice.profile)
        if(projected?.status!=='available')return choice
        const receipt=selectionBinding(candidate,tuning,choice.profile)
        selectionReceipts.push(receipt)
        return {...projected,qualification:receipt.qualification,selectionReceipt:receipt}
      })
    }
    const reportedRecommendationSet=provisionalSet?.set??recommendationPanel?.set
    const reportedRecommendations=provisionalSet?.recommendations??recommendationPanel?.recommendations??[]
    if(stagingDiscovery&&!selection&&!output&&!selected&&!reportedRecommendations.length&&!selectionReceipts.length&&
      executionApproval?.status!=='validated'){
      const negative=completedNoQualificationEvidence(policy,{completion:jointCompletion,economics:latestJointEconomics,
        total:catalogue.length,resolved:resolvedCount,partial:partialSearch,measured,nominationCandidates,nominationAdmission,
        qualityProfile,maximumVideoRate:maximumOutputBytesPerSecond,spaceSaverProjection,panel:recommendationPanel,auditPlan,metricBasis})
      if(negative){
        decision='observed-no-qualification'
        validation={...validation,...negative}
      }
    }
    progress?.('result-assembly')
    trace?.('file-result', { decision, qualityAcceptanceEvaluated: !absoluteQualityUnestablished,
      finalistStatus: validation?.status, encodingStatus: encoding?.status, searchComplete: !partialSearch, stopping })
    const jointReferenceTrajectory=referenceObserver?.finish({
      auditCompleted:recommendationPanel?.status==='panel-observed'&&recommendationPanel.prefixes.at(-1)?.blocks===auditPlan?.windows.length,
      interrupted:searchTimedOut||budget.validationSignal.aborted})
    let automaticCalibrationUpdate
    if(modules.options.fullFileReference&&jointReferenceTrajectory&&modules.observationStore){
      if(!await sourceUnchanged())throw new Error('Source changed before registering reference trajectory')
      automaticCalibrationUpdate=await collectFullFileCalibrationTrajectory({
        sourceIdentity,fullFilePolicyScope,fullFileQualificationScope,...referenceTrainingContext,jointReferenceTrajectory
      },modules.observationStore)
    }
    // Report-time read only: no effect on candidate scheduling, valuation,
    // independent audits, output choice or release gates.
    const matchedContextShadow=trace&&typeof modules.observationStore?.readMatchedContextShadowCorpus==='function'&&measurementKey&&metricBasis&&measurementFingerprint&&measured.length&&timingMode==='isolated'&&
      grainPolicy==='preserve'&&!referenceRun&&!session&&!isolatedJointEvidence&&!configuredFullFileCalibration&&
      !experimentalMeasurement&&!reviewDirectory&&!modules.options.compareSolvers&&!modules.options.captureContextEvidence
      ?await observeMatchedContextCorpus({
        readCorpus:(metric,scorer)=>modules.observationStore.readMatchedContextShadowCorpus(metric,scorer),
        metricFingerprint:optimStreamMeasurementKey([measurementFingerprint,metricBasis]),
        scorerContextFingerprint:optimStreamMeasurementKey(['center-reset-v1',measurementFingerprint]),
        candidateKeys:measured.map(row=>policy.candidateEncodingKey(row)),excludedContentSha256:sourceIdentity.sha256
      }):undefined
    const temporalContextStudy=modules.options.captureContextEvidence
      ?await runTemporalContextStudy(contextTrial,undefined,true):undefined

    const qualityReviewPolicy = anchoredSolver && trace ? optimizationQualityReviewPolicyFor(metricBasis?.model) : undefined
    const summarizeQuality = rows => rows.flatMap(row => {
      const quality = recommendationQuality(row, recommendationOptions.qualityBasis)
      return row.metricBasis?.model === qualityReviewPolicy?.model && policy.isComparableOptimStreamObservation(row) && quality ? [quality] : []
    })
    const qualityTopology = qualityReviewPolicy ? {
      tuning: describeQualityOutcomeTopology(summarizeQuality(measured), qualityReviewPolicy),
      ...(recommendationPanel?.recommendations?.length ? { auditedFinalists: describeQualityOutcomeTopology(
        summarizeQuality(recommendationPanel.recommendations), qualityReviewPolicy) } : {}),
    } : undefined
    const savingsBasis = capture ? 'video-only benchmark ceiling; retained streams not included'
      : maximumOutputBytesPerSecond === undefined ? 'unknown; retained streams or target mux not measured'
      : sourceSizeProjection?.status === 'observed-packet-budget'
        ? 'sample video-only container rate plus measured retained packet payload and declared mux allowance; actual bytes require verified output'
        : 'sample video rate plus retained stream metadata; final mux not measured; actual savings require verified output'
    const recommendationUnavailableReason=reportedRecommendations.length?undefined:
      validation?.reason??(maximumOutputBytesPerSecond===undefined?'unknown-source-size-ceiling':'no-feasible-measured-recommendation')
    return {
      evidenceKind: 'local-file-sample', runtimeMeasured: true, hardwareMeasured: measured.some(row => row.gpuId !== undefined),
      executionMode: modules.options.throughputCapture ? 'throughput-capture' : modules.deviceScheduler ? 'parallel-device-search' : 'isolated-search',
      sourceIdentity, ...(contentSha256 ? { contentSha256 } : {}), grainPolicy, ...(referenceFilter ? { referenceFilter } : {}), ...(sourceNoise ? { sourceNoise } : {}), measurementScope,
      measurementVersion: policy.MEASUREMENT_VERSION, searchVersion: policy.OPTIMIZATION_SEARCH_VERSION,
      measurementFingerprint, ffmpegVersion,
      ...(modules.scoringBackend ? { scoringBackend: modules.scoringBackend } : {}),
      targetCodecs: [...catalogueFamilies.codecs],
      encoderPolicy, ...(encoderPolicy === 'hardware' ? { gpuId: selectedGpuId } : {}), hardwareSnapshotFingerprint: fingerprint, hardwareCapabilityQueries: modules.capabilityQueries(), hardwareCapabilityRechecks: modules.capabilityRechecks(),
      qualityProfile, elapsedMs, measurements: measured, selected, decision, stopReason: searchStop, encoding, partial: partialSearch,
      ...(temporalContextStudy?{temporalContextStudy,contextMuxEvidence,contextAcquisition}:{}),
      ...(matchedContextShadow?{matchedContextShadow}:{}),
      ...(stagedOutputPrices?{stagedOutputPrices,stagedOutputContinuation,stagedOutputOpportunity}:{}),
      ...(linkedOutputEvidence?{linkedOutputEvidence}:{}),
      ...(terminalAuditShadow.length?{terminalAuditShadow}:{}),
      ...(selection?{selectedExecution:{candidateKey:selection.candidateKey,discoveryRepeated:false,qualificationReused:true}}:{}),
      ...(selectionReceipts.length?{selectionReceipts}:{}),
      ...(qualifiedAlternativePanels.length?{qualifiedAlternativePanels}:{}),
      ...(reviewDirectory ? { reviewArtifacts: { directory: reviewDirectory, sampleCount: reviewSampleCount,
        playbackScope: 'software decode and target codec only; application playback qualification required' } } : {}),
      searchCompleteness: selection?'not-run-selected-execution':sizeAuthorityBlock?'incomplete':
        jointCompletion?.status??(partialSearch ? 'incomplete' : stopping.optimalityCertified ? 'calibrated' : 'catalogue-exhausted'),
      ...(jointCompletion?{jointSearchCompletion:jointCompletion}:{}),
      ...(outputRejections.length ? { outputRejections } : {}),
      ...(qualityChoices?{qualityChoices:qualityChoices.map(choice=>choice.candidate?{...choice,outputContainer:outputExtension.slice(1),
        ffmpegArgs:commandFor(choice.candidate),projectionBasis:savingsBasis}:choice)}:{}),
      ...(capture ? { benchmarkCapture: catalogue, benchmarkCaptureMetric: capture.metric } : {}),
      ...(adaptiveQualification ? { adaptiveQualification: { ...adaptiveQualification, catalogue } } : {}),
      ...(jointCataloguePanels ? { jointCataloguePanels: { ...jointCataloguePanels, catalogue, tuningWindows:searchWindows,
        auditWindows:auditPlan?.windows,probeWallMs:[...probeWallMsByCandidate],sourceBytes:Number(input.size),durationSeconds:analysis.durationMs/1000,
        retainedBytesPerSecond,maximumVideoRate:maximumOutputBytesPerSecond } } : {}),
      samplePlan: { durationMs: analysis.durationMs, sampleDurationSeconds, samplePositions,
        startsSeconds: searchWindows.map(window => window.startSeconds),
        windows:searchWindows,...(experimentalMeasurement ? { planningWallMs: samplingPlanWallMs } : {}),
        ...(contentSampling ? { contentSampling } : {}), ...(samplingPlanKey?{samplingPlanKey}:{}), ...(sourceContent ? { sourceContent, planningWallMs: samplingPlanWallMs } : {}) },
      ...(modules.options.experiment ? { experiment: { ...modules.options.experiment, solverKind: search.solverKind, workspace: workspaceMode }, workspaceDevice, totalWallMs: performance.now() - traceStarted } : {}),
      ...(contentSampling?.probabilitySampling===true?{stratifiedPanelEvidence:measured.flatMap(row=>
        row.stratifiedPanelEvidence?[{key:policy.candidateEncodingKey(row),...row.stratifiedPanelEvidence}]:[])}:{}),
      retainedRateEvidence,
      ...(sourceSizeProjection?{sourceSizeProjection}:{}),
      ...(matchedMuxEvidence ? { matchedMuxEvidence, matchedMuxPreflightMs, matchedAuditWindows:auditPlan?.windows, tuningElapsedMs } : {}),
      savingsBasis,
      maximumOutputBytesPerSecond,
      ...(sampledSavingsRejections.length ? { sampledSavingsRejections } : {}),
      observedFrontier,
      grainRankingBasis: policy.optimStreamGrainRankingBasis(policy.rankAlternativeMeasuredFinalists(measured, maximumOutputBytesPerSecond)),
      bestInBudgetSample,
      inBudgetTradeoffs: capture ? undefined : policy.inBudgetOptimStreamTradeoffs(measured, maximumOutputBytesPerSecond),
      diagnosticChoices,
      ...(qualityTopology ? { qualityTopology } : {}),
      ...(tuningRecommendationSet ? { experimentalRecommendationSet: tuningRecommendationSet,jointDecisionScope } : {}),
      ...(refinedNominationEvidence?{refinedNominationEvidence}:{}),
      ...(jointInput?{jointCalibrationShadow:latestJointDecision??{status:'not-evaluated',shadowOnly:true},
        jointAdaptivePanelDecision:latestJointPanelDecision??{status:'not-evaluated',liveQualification:false}}:{}),
      ...(referenceRun?referenceTrainingContext:{}),
      ...(jointReferenceTrajectory?{jointReferenceTrajectory}:{}),
      ...(automaticCalibrationUpdate?{automaticCalibrationUpdate}:{}),
      ...(concurrentProbes ? { concurrentAcquisition: { policy:automaticPipeline?'stage-pipeline-adaptive-pair-v1':'distinct-device-adaptive-score-pair-v3', pairProbePricing:'missing-compatible-joint-posterior',batches:concurrentBatches,auditBatches,measuredActionBatches, statisticalCoverage:false } } : {}),
      ...(anchoredSolver ? { sourceBytes:Number(input.size),durationSeconds:analysis.durationMs/1000,recommendationPanel,
        ...(recommendationUnavailableReason===undefined?{}:{recommendationUnavailableReason}),
        recommendationSet:reportedRecommendationSet,
        recommendationRoles:anchoredRecommendationRoles(reportedRecommendationSet,recommendationUnavailableReason),
        recommendations:reportedRecommendations.map(candidate=>{
          const candidateKey=policy.candidateEncodingKey(candidate),ffmpegArgs=commandFor(candidate)
          const receipt=selectionReceipts.find(row=>row.candidateKey===candidateKey)
          const tier=provisionalSet?recommendationTier(candidate):auditTier(candidate)
          return {...observableCandidate(candidate),candidateKey,...(tier==='space-saver'?{recommendationTier:tier,minimumSavingsFraction:policy.SPACE_SAVER_MINIMUM_SAVINGS_FRACTION}:{}),...summarizeRecommendationProjection(candidate,{...recommendationOptions,
              completedOutputTiming:admitOutputFeedback?{sourceKey,lane:policy.candidateDeviceKey(candidate),
                commandFingerprint:optimStreamCommandFingerprint(ffmpegArgs),verified:completedVerifiedHistory,rejected:completedRejectedHistory}:undefined,
              projectionBasis:sourceSizeProjection?.status==='observed-packet-budget'?
                'sample video-only container rate plus measured retained payload; '+sourceSizeProjection.muxEvidence:undefined}),
            ...(sourceSizeProjection?.status==='observed-packet-budget'?{retainedPayloadBytes:sourceSizeProjection.retainedPayloadBytes,
              additionalMuxAllowanceBytes:sourceSizeProjection.additionalMuxAllowanceBytes,muxEvidence:sourceSizeProjection.muxEvidence}:{}),
            outputContainer:outputExtension.slice(1),ffmpegArgs,
            qualification:receipt?.qualification??(provisionalSet?'relative-sample-recommendation':
              recommendationPanel?.status==='panel-prefix-observed'?'research-prefix-relative-recommendation':
              recommendationPanel?.adaptiveExposure?'adaptively-audited-relative-recommendation':'independently-measured-relative-recommendation'),
            ...(receipt?{selectionReceipt:receipt}:{}),
            ...(reportedRecommendationSet?.fastestObservedSampleKey===candidateKey?{fastestObservedSample:{
              scope:receipt?'audited-staging-recommendations':'measured-recommendations',notFullFileTiming:true,
              materiality:'not-established'}}:{}),
            ...(provisionalSet?{qualificationReason:provisionalSet.reason}:{})}
        }),
        fullFilePolicyScope,fullFileQualificationScope,outputQualityBinding,anchoredApproval,stagingApproval,
        recommendationQualification:executionApproval?.status==='validated'&&selectionReceipts.length?executionApproval.qualification:
          provisionalSet?'relative-sample-recommendation':
          recommendationPanel?.status==='panel-prefix-observed'?'research-prefix-adequate; full qualification pending':
          'independent-qualification-pending',
        fidelityLearning: fidelityLearning ?? { status: 'not-dispatched' }, fidelityHistory,qualificationHistory,modelRefinementHistory:modelRefinementHistory.map(({signature,...row})=>row),
        acquisitionEconomics:latestJointEconomics??{complete:false,reason:'not-evaluated'},
        newCoordinateEconomicStop:search.newCoordinateEconomicStop,
        pairedDiscrepancyEvidence:{fidelity:[...fidelityDiscrepancies],audit:[...auditDiscrepancies],verifiedOutputs:[...outputFeedback],matchedOutputErrors:[...matchedOutputErrors].map(([key,{scenarios,...model}])=>[key,model])} } : {}),
      ...(auditMeasurementScope ? { auditMeasurementScope, auditCache } : {}),
      ...(profileValidation ? { profileValidation: { plan: auditPlan, ...profileValidation, heldOutChoices } } : {}),
      ...(requiresIndependentValidation && auditPlan ? { finalistValidation: { plan: auditPlan, ...validation,
        ...(anchoredSolver?{completedBlocks:recommendationPanel?.prefixes.at(-1)?.blocks??0,
          plannedBlocks:auditPlan.windows.length,nomineeCount:recommendationPanel?.replacementPool?.keys.length??0}:{}) },
        observedBest, validatedWinner: validation?.winner } : {}),
      domains: summarizeSolverDomains(policy, modules.registry.ENCODER_PROBES, families, measured, sampledSavingsRejections, search.unsupportedKeys),
      algorithm: 'OptimStream', algorithmRevision: legacyCapture ? 1 : policy.OPTIMIZATION_SEARCH_VERSION, searchBudgetMs: searchBudgetMs ?? null, probeFailures, measurementCache,
      ...(capture ? {} : { solverKind: search.solverKind }),
      ...(search.solverKind === 'anchored-replacement-experimental' ? { marginalUtilityReceipts: search.recommendationMarginalUtility, marginalUtilityHistoryTitles: marginalUtilityHistory.length } : {}),
      toolSource: modules.toolSource, capabilityDiagnostics: [...modules.capabilityDiagnostics],
      sampledSavingsPruning: !selection && !contentSampling?.probabilitySampling && !reviewDirectory && !capture && Number.isFinite(maximumOutputBytesPerSecond) && maximumOutputBytesPerSecond > 0,
      ...(evidenceDrivenReserve ? { searchTimeline: { tuningElapsedMs, acquisitionWallMs, completedProbeWallMs,
        validationElapsedMs: Math.max(0,elapsedMs-tuningElapsedMs), finalistReserve: lastFinalistReserve, ...(reserveReentry?{reserveReentry}:{}), operationalReason: searchStop } } : {}),
      catalogueCoverage: {
        catalogueDigest,
        total: catalogue.length, attempted: attempted.size, resolved: resolvedCount, unsupportedCount: search.unsupportedKeys.size,
        unscoredCount: catalogue.length - resolvedCount,
        unavailableCodecs: targetCodecs.filter(codec => !catalogueFamilies.codecs.has(codec)),
        stop: searchStop,
        stopping,
      },
      searchScope: selection?'single previously selected coordinate; no discovery repeated':'observed feasible sample frontier only; not an exhaustive or full-file optimum',
      scoringEvidence: metricBasis ?? { model: measurement.VMAF_MODEL_VERSION, domain: '8-bit SDR 4:2:0', qualityContract: 'legacy-audit' },
      ...(absoluteQualityUnestablished ? {
        observationChart: measured.map(row => ({ candidate: policy.candidateEncodingKey(row), model: metricBasis.model,
          bytes: row.outputBytes, durationSeconds: row.sampledDurationSeconds, encodeMs: row.encodingDurationMs,
          vmafMean: row.vmafMean, vmafP5: row.vmafP5, cambiMean: row.cambiMean, partial: row.incompleteMeasurement === true })),
        qualityAcceptance: { evaluated: false, reason: 'absolute-perceptual-equivalence-not-established' },
      } : {}),
      ...(!capture ? { controlPreflight } : {}),
      candidateBitDepths: { nativeSampleDepth: nativeBitDepth, measured: [...new Set(measured.map(row => row.measuredBitDepth).filter(Boolean))], crossDepth: 'not-qualified' },
      sampleSoftwareDecode: {
        scope: 'FFmpeg software check: demux, decode and process overhead; not device playback or throughput',
        ...summarizeSoftwareDecodeChecks(softwareDecodeByProbe.flatMap(probe => probe.windows)), byProbe: softwareDecodeByProbe,
      },
      playbackScope: 'software sample decode only; no device or full-output validation',
      plexPlayback: { directPlay: 'unverified', serverTranscode: 'unverified', reason: 'no Plex server or client playback test' },
      executionScope: output ? 'read-only input; explicitly requested distinct verified output only'
        : reviewDirectory ? 'read-only input; retained tuning samples; no final transcode or publication'
        : 'read-only input; isolated temporary samples; no final transcode or publication',
    }
  } catch (error) {
    terminationUnconfirmed ||= error instanceof measurement.OptimStreamTerminationError
    if (error instanceof measurement.MediaProcessExitError) {
      trace?.('media-process-failure', { code: error.code, signal: error.signal, stdout: error.stdout,
        stderr: error.stderr, invocation: error.invocation })
      // The comparator needs the typed exit receipt, not a generic error.
      if (modules.comparisonSession) throw error
    }
    if (terminationUnconfirmed) throw error
    if (error instanceof Error && error.message.includes(sourcePath)) throw new Error(error.message.replaceAll(sourcePath, '<input>'), { cause: error })
    throw error
  } finally {
    if (!terminationUnconfirmed) {
      await referenceClips?.dispose()
      await cleanMeasurementDirectory(directory)
    }
  }
}

/** Search coverage is not output authority: independently validated evidence may outlive a partial search. */
/** A selected-output size failure is terminal evidence only for the same
 * confirmed measurement rejection, never a cancellation or I/O failure. */
export function selectedOutputSizeRejection(error, evidence, stageTimesMs, signal) {
  if (!evidence || signal.aborted || error !== evidence.reason) return undefined
  return { status: 'no-verified-output', reason: evidence.reason.message, stageTimesMs,
    ...(evidence.censored ? { lowerBoundBytes: evidence.bytes } : { actualOutputBytes: evidence.bytes }) }
}

/** Report only measured bytes, timings and matched quality on a confirmed
 * regression. Matched windows do not certify full decode or stream integrity. */
export function matchedOutputQualityRejection(error, sourceBytes, actualOutputBytes, stageTimesMs) {
  return {
    reason: error.message, stage: error.stage, sourceBytes, actualOutputBytes, stageTimesMs: { ...stageTimesMs },
    ...(error.evidence ? { completeness: 'matched-quality-only', quality: error.evidence } : error.outputObservation?{completeness:'independent-quality-only'}:{}),
    ...(error.outputObservation?{outputObservation:error.outputObservation}:{}),
    ...(error.fullFileQuality?{fullFileQuality:error.fullFileQuality}:{}),
  }
}

// A full-file result must be nonempty and actually smaller than the original.
export function hasPositiveCompletedSavings(sourceBytes, outputBytes) {
  return outputBytes > 0n && outputBytes < sourceBytes
}

export function localEncodeEvidenceBlocker({
  finalOutputPlan, requiresIndependentValidation, validation, partialSearch, selected, maximumOutputBytesPerSecond, decision, metricBasis, priorRejection,
}) {
  if(priorRejection)return {reason:'exact-prior-output-quality-rejected',rejectedOutputFeedbackIdentity:priorRejection.identity}
  if (metricBasis?.qualityContract === 'uncalibrated' && !requiresIndependentValidation) return { reason: 'missing-independent-native-finalist' }
  if (requiresIndependentValidation && !finalOutputPlan) return { reason: 'final-output-validation-plan-unavailable' }
  if (finalOutputPlan && !finalOutputPlan.independent) {
    return { reason: 'final-output-validation-windows-overlap', outputQualityPlan: finalOutputPlan }
  }
  if (!Number.isFinite(maximumOutputBytesPerSecond) || maximumOutputBytesPerSecond <= 0) {
    return { reason: 'unknown or nonpositive retained-stream savings ceiling' }
  }
  if (requiresIndependentValidation && (validation?.status !== 'validated' || !selected || validation.winner !== selected)) {
    return { reason: validation?.reason ?? decision ?? 'insufficient-validation' }
  }
  if (!requiresIndependentValidation && partialSearch) {
    return { reason: 'measurement deadline or probe timeout before search completion' }
  }
  if (!selected) return { reason: decision ?? 'no-measured-qualifier' }
}

/** Folder traversal is explicit, non-recursive and sequential. */
export async function measureLocalFolder(policy, measurement, modules, directory) {
  if (!path.isAbsolute(directory) || /^[/\\]{2}/.test(directory)) {
    throw new Error('--measure-folder requires an absolute local folder path')
  }
  const info = await lstat(directory).catch(error => {
    if (error.code === 'ENOENT') throw new Error('The input folder does not exist')
    throw error
  })
  if (!info.isDirectory()) throw new Error('The folder must be an existing directory, not a link')
  const entries = (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
  const results = []
  const fileLimit = modules.options.fileLimit ?? entries.length
  const snapshot = modules.options.parallelDevices ? (await modules.capabilities()).snapshot : undefined
  const verifiedGpuIds = snapshot ? [...new Set(
    modules.codec.OPTIMIZATION_VIDEO_CODECS.flatMap(({ value }) => modules.eligibility.verifiedOptimizationDevices(value, snapshot))
      .flatMap(device => device.gpuId === undefined ? [] : [device.gpuId]))] : []
  const workerCount = Math.max(1, verifiedGpuIds.length, modules.options.parallelScoring ? 2 : 1)
  const batchModules = { ...modules, searchCatalogues: new Map(),
    ...(workerCount > 1 ? { deviceScheduler: modules.engine.createOptimizationDeviceScheduler(modules.options.parallelScoring ? 2 : 1, modules.scoringResources) } : {}) }
  const jobs = []
  const startedAt = performance.now()
  let attempted = 0
  for (const entry of entries) {
    if (!entry.isFile()) {
      results.push({ name: entry.name, status: 'skipped', reason: 'not a regular top-level file' })
    } else if (attempted >= fileLimit) {
      results.push({ name: entry.name, status: 'skipped', reason: 'folder job limit reached' })
    } else {
      const source=path.join(directory,entry.name)
      let sourcePreflight
      try{
        const input=await lstat(source,{bigint:true})
        if(!input.isFile())throw new UnsupportedLocalVideoInput('Input is not a regular file')
        const timeout=AbortSignal.timeout(10000),signal=modules.options.signal?AbortSignal.any([modules.options.signal,timeout]):timeout
        const metadata=await probeSourceMetadata(measurement,modules,source,signal)
        const admission=inspectSourceAdmission(measurement,modules,source,metadata)
        if(!sameOptimStreamSourceStat(input,await lstat(source,{bigint:true})))throw new Error('Source changed during folder preflight')
        if(admission.scoringEligibility){results.push({name:entry.name,status:'skipped',reason:admission.scoringEligibility.code});continue}
        sourcePreflight={sourcePath:source,input,metadata,admission}
      }catch(error){
        if(error instanceof measurement.OptimStreamTerminationError||modules.options.signal?.aborted)throw error
        results.push({name:entry.name,status:error instanceof UnsupportedLocalVideoInput?'skipped':'failed',
          reason:error instanceof Error?error.message.replaceAll(source,'<input>'):'File input preflight failed'})
        continue
      }
      attempted++
      const resultIndex = results.length
      results.push(null)
      jobs.push(async () => {
      try {
        const result = await measureLocalVideo(policy, measurement, {...batchModules,sourcePreflight}, source)
        const status = result.decision === 'unsupported-scoring-domain' ? 'unsupported-scoring-domain' :
          result.decision === 'no-comparable-model-observations' ? 'insufficient-evidence' : 'measured'
        results[resultIndex] = { name: entry.name, status, result }
      } catch (error) {
        if (error instanceof measurement.OptimStreamTerminationError) throw error
        results[resultIndex] = { name: entry.name, status: 'failed', error: error instanceof Error ? error.message.replaceAll(source, '<input>') : 'File measurement failed' }
      }
      })
    }
  }
  let nextJob = 0
  let fatal
  const outcomes = await Promise.allSettled(Array.from({ length: Math.min(workerCount, jobs.length) }, async () => {
    while (!fatal && nextJob < jobs.length) {
      try { await jobs[nextJob++]() } catch (error) { fatal = error; throw error }
    }
  }))
  if (fatal) throw fatal
  if (outcomes.some(row => row.status === 'rejected')) throw new Error('OptimStream batch worker failed')
  const wallMs = performance.now() - startedAt
  const measuredCandidates = results.reduce((sum, row) => sum + (row.result?.measurements?.length ?? 0), 0)
  const reusedCandidates = results.reduce((sum, row) => sum + (row.result?.measurementCache?.reused ?? 0), 0)
  return { evidenceKind: 'local-folder-samples', fileLimit, attempted, results,
    execution: { mode: workerCount > 1 ? 'parallel-devices' : 'serial', throughputCapture: Boolean(modules.options.throughputCapture),
      workerCount, verifiedGpuIds, scoreCapacity: batchModules.deviceScheduler?.scoreCapacity ?? 1, wallMs, measuredCandidates, reusedCandidates, liveCandidatesPerSecond: (measuredCandidates - reusedCandidates) / Math.max(wallMs / 1000, Number.EPSILON) },
    hardwareCapabilityQueries: modules.capabilityQueries(), partial: results.some(entry => entry.status === 'failed' || entry.status === 'insufficient-evidence' ||
    entry.status==='unsupported-scoring-domain'||(entry.result?.decision==='observed-no-qualification'
      ? !completedObservedNoQualification(entry.result)
      : entry.result?.partial||entry.result?.finalistValidation?.status==='insufficient-validation')||
    entry.reason === 'folder job limit reached') ||
    (attempted > 0 && !results.some(entry => entry.status === 'measured')) }
}
