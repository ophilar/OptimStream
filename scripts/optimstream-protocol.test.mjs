import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { protocolVersion, productionRequest, requestErrorEnvelope } from '../src/shared/optimstream-protocol.mjs'

const minimal = { protocolVersion, sourcePath: path.resolve('input.mkv') }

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

test('output and retained review contracts preserve existing boundaries', () => {
  const outputPath = path.resolve('output.mkv')
  assert.equal(productionRequest.safeParse({ ...minimal, outputPath }).success, true)
  assert.equal(productionRequest.safeParse({ ...minimal, outputPath, outputContainer: 'mp4' }).success, false)
  assert.equal(productionRequest.safeParse({ ...minimal, outputPath, videoRateCeiling: 1000 }).success, false)
  const review = { reviewDirectory: path.resolve('review'), targetCodec: 'hevc',
    expectedSourceKey: 'a'.repeat(64), videoRateCeiling: 1000 }
  assert.equal(productionRequest.safeParse({ ...minimal, ...review }).success, true)
  assert.equal(productionRequest.safeParse({ ...minimal, ...review, outputPath }).success, false)
  assert.equal(productionRequest.safeParse({ ...minimal, reviewDirectory: review.reviewDirectory }).success, false)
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


test('explicit solver discovery preserves the production identity and publication boundaries', () => {
  for (const solverKind of ['current-adaptive','hybrid-adaptive-lexicographic','anchored-replacement-experimental']) {
    const request={...minimal,solverKind,expectedSourceKey:'a'.repeat(64)}
    assert.deepEqual(productionRequest.parse(request),request)
  }
  const anchored={...minimal,solverKind:'anchored-replacement-experimental'}
  assert.equal(productionRequest.safeParse({...anchored,outputPath:path.resolve('output.mkv')}).success,false)
  assert.equal(productionRequest.safeParse({...anchored,reviewDirectory:path.resolve('review'),targetCodec:'hevc',
    expectedSourceKey:'a'.repeat(64),videoRateCeiling:1000}).success,false)
  assert.equal(productionRequest.safeParse({...minimal,solverKind:'unknown'}).success,false)
  assert.equal(productionRequest.safeParse({...minimal,solverKind:'hybrid-adaptive-lexicographic',outputPath:path.resolve('output.mkv')}).success,true)
})


test('selected execution has a strict producer receipt and rejects incompatible requests',()=>{
  const h='a'.repeat(64),selection={version:1,sourceKey:h,measurementScope:h,auditScope:h,
    measurementVersion:33,searchVersion:76,capabilityFingerprint:h,measurementFingerprint:h,commandFingerprint:h,
    candidateKey:'candidate',tuningResponseFingerprint:h,auditResponseFingerprint:h,qualityProfile:'balanced',
    grainPolicy:'preserve',outputContainer:'mkv',encoderPolicy:'automatic',samplePositions:[.1],sampleDurationSeconds:1,
    auditPlan:{independent:true,positions:[.5],windows:[{startSeconds:4,durationSeconds:1}],overlaps:[]},
    qualification:'independently-measured-relative-recommendation'}
  const request={...minimal,operation:'encode-selection',expectedSourceKey:h,outputPath:path.resolve('output.mkv'),selection}
  assert.deepEqual(productionRequest.parse(request),request)
  const calibrated={...selection,qualification:'calibrated-full-file-recommendation',qualificationScope:h,
    calibrationFingerprint:h,qualificationObservationFingerprint:h,samplingPlanKey:h,qualificationTimingMode:'parallel-source-adaptive-pipeline-v1'}
  assert.deepEqual(productionRequest.parse({...request,selection:calibrated}).selection,calibrated)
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
