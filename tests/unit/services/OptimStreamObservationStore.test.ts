import { createProgressiveAuditReceiptCache, approvedAuditScope, approvedTuningScope, qualifiedObservationFingerprint, createOptimizationTimeBudget, persistQualifiedSelectionApprovals, recycleProgressiveAuditReserve, selectionApprovalBinding } from '@main/services/OptimizationFinalistValidation.mjs'
import Database from 'better-sqlite3'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp as createTempDirectory, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, test, vi } from 'vitest'
import { createOptimStreamObservationStore, optimStreamWarmSource, type OptimStreamObservation } from '@main/services/transcoding/OptimStreamObservationStore'
import { SDR_VMAF_V1_MODEL, sameOptimizationMetricContract, type OptimizationMetricBasis } from '@main/services/OptimizationMetricBasis'
import { sourcePacketMetricsCacheKey } from '@main/services/utils/ffprobePacketScanner'
import { GRAIN_REMOVAL_FILTER } from '@main/services/transcoding/GrainPolicy'
import { MEASUREMENT_VERSION, OPTIMIZATION_SEARCH_VERSION } from '@main/services/MeasuredOptimizationPolicy'
import { qualifiedPanelSealedEvidence } from '../../../src/shared/optimstream-protocol.mjs'
import { resolveOptimStreamSourceIdentity, optimStreamMeasurementKey, optimStreamMeasurementScope } from '@main/services/transcoding/OptimStreamSourceIdentity.mjs'


const identity = 'a'.repeat(64)
const candidate = {
  encoder: 'nvenc_h265', gpuId: 'gpu-0', preset: 'p6', quality: 18,
  measuredBitDepth: 10 as const,
  measuredEncoderControl: 'temporal-aq-off+spatial-aq-on' as const,
  metricBasis: { model: SDR_VMAF_V1_MODEL, domain: 'sdr', vmafMaximum: 100, qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' } as const,
  outputBytes: 1234, sampledDurationSeconds: 3, vmafMean: 97, vmafP5: 94, cambiMean: 2,
  encodingDurationMs: 40, sourceSelfVmaf: 100, sourceCambiMean: 0,
  playbackBlockers: [], incompleteMeasurement: false, sampleResponseFingerprint: 'b'.repeat(64),
  searchSummary: { measuredCount: 3, maximumCandidates: 10, budgetReached: false },
}
const observation: OptimStreamObservation = { candidate, probeWallMs: 42 }

const observationStoreDirectories = new Set<string>()

async function mkdtemp(prefix: string) {
  const directory = await createTempDirectory(prefix)
  observationStoreDirectories.add(directory)
  return directory
}

afterEach(async () => {
  await Promise.all([...observationStoreDirectories].map(directory => rm(directory, { recursive: true, force: true })))
  observationStoreDirectories.clear()
})

it('persists paired primary fidelity evidence atomically and rejects incomplete or invalid pairs',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-fidelity-evidence-'))
  const store=createOptimStreamObservationStore(directory),key='coordinate-a',scope='c'.repeat(64),sourceKey='d'.repeat(64)
  const receipt={identity,sourceKey,candidateKey:key,geometry:'nested',pair:{key,
    baselineScope:'e'.repeat(64),refinedScope:'f'.repeat(64),qualityBasis:'symmetric-filtered',
    baselineSeconds:1,refinedSeconds:2,baselineWallMs:500,refinedWallMs:800,
    deltaMean:3,deltaP5:2,primaryDeltaMean:-2,primaryDeltaP5:-4,logRateRatio:0,evidence:'paired-panel-aggregate'}}
  await store.recordFidelityTransition(scope,receipt)
  expect(await createOptimStreamObservationStore(directory).readFidelityTransitions(scope,'9'.repeat(64))).toEqual([receipt])
  for(const invalid of [{primaryDeltaMean:undefined},{primaryDeltaP5:101},{primaryDeltaMean:NaN}]){
    await expect(store.recordFidelityTransition(scope,{...receipt,identity:'b'.repeat(64),pair:{...receipt.pair,...invalid}})).rejects.toThrow('Invalid fidelity transition receipt')
  }
  expect(await createOptimStreamObservationStore(directory).readFidelityTransitions(scope,'9'.repeat(64))).toEqual([receipt])
})

it('durably reads quality fidelity evidence when timing is unavailable',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-untimed-fidelity-'))
  const store=createOptimStreamObservationStore(directory),scope='c'.repeat(64),sourceKey='d'.repeat(64),key='coordinate-a'
  const receipt={identity,sourceKey,candidateKey:key,geometry:'nested',pair:{key,
    baselineScope:'e'.repeat(64),refinedScope:'f'.repeat(64),qualityBasis:'primary-reference',
    baselineSeconds:1,refinedSeconds:2,deltaMean:3,deltaP5:2,logRateRatio:0,evidence:'paired-panel-aggregate'}}
  await store.recordFidelityTransition(scope,receipt)
  expect(await createOptimStreamObservationStore(directory).readFidelityTransitions(scope,'9'.repeat(64))).toEqual([receipt])
  await expect(store.recordFidelityTransition(scope,{...receipt,pair:{...receipt.pair,baselineWallMs:0}})).rejects.toThrow('Invalid fidelity transition receipt')
  const mixed={...receipt,identity:'8'.repeat(64),pair:{...receipt.pair,incrementalTiming:{elapsedMs:900,windowCount:2,reusedSlots:[0]}}}
  await store.recordFidelityTransition(scope,mixed)
  expect(await createOptimStreamObservationStore(directory).readFidelityTransitions(scope,'9'.repeat(64))).toEqual(expect.arrayContaining([mixed]))
  for(const invalid of [{...mixed.pair.incrementalTiming,reusedSlots:[0,1]}, {...mixed.pair.incrementalTiming,elapsedMs:0}, {...mixed.pair.incrementalTiming,reusedSlots:[2]}])
    await expect(store.recordFidelityTransition(scope,{...mixed,pair:{...mixed.pair,incrementalTiming:invalid}})).rejects.toThrow('Invalid incremental fidelity timing')
})

it('returns an incomplete prior panel on the exact local tuning timeout, not a failed request',async()=>{
  const budget=createOptimizationTimeBudget(1000,{evidenceDrivenReserve:true})
  budget.reserveForFinalists(100)
  const state={panel:{status:'panel-observed'},settledAudits:3,blockedByReserve:true}
  const result=await recycleProgressiveAuditReserve(budget,state,async()=>{
    budget.reconcileFinalistReserve(999)
    await new Promise(resolve=>setTimeout(resolve,10))
    budget.tuningTimeout.throwIfAborted()
  })
  expect(result).toEqual({...state,operationalTimeout:true})
  expect(budget.validationSignal.aborted).toBe(false)
})

it('retains actual SQLite selection approvals when optional continuation is cancelled',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-sealed-approval-'))
  const store=createOptimStreamObservationStore(directory)
  // Schema-valid fixture, not a claim of measured media qualification.
  const receipt={version:1,sourceKey:identity,measurementScope:identity,auditScope:identity,
    measurementVersion:MEASUREMENT_VERSION,searchVersion:OPTIMIZATION_SEARCH_VERSION,
    capabilityFingerprint:identity,measurementFingerprint:identity,commandFingerprint:identity,
    candidateKey:'coordinate-a',tuningResponseFingerprint:identity,auditResponseFingerprint:identity,
    qualityProfile:'balanced',grainPolicy:'preserve',outputContainer:'mkv',encoderPolicy:'software',
    samplePositions:[0.5],sampleDurationSeconds:1,auditPlan:{independent:true,
      positions:[0.5],windows:[{startSeconds:5,durationSeconds:1}],overlaps:[]},
    qualification:'audited-staging-recommendation',qualificationScope:identity,qualificationObservationFingerprint:identity}
  const approval={status:'validated',keys:[receipt.candidateKey]}
  const approvalIdentity=optimStreamMeasurementKey(selectionApprovalBinding(receipt))
  const emitted: unknown[]=[]
  const onSealed=async(selectionReceipts: typeof receipt[])=>{
    // Independent connection must observe the same committed receipt identity
    // before any caller sees the event or can cancel optional work.
    expect(await createOptimStreamObservationStore(directory).hasSelectionApproval(approvalIdentity)).toBe(true)
    expect(await createOptimStreamObservationStore(directory).readSelectionApproval(approvalIdentity)).toEqual(receipt)
    emitted.push(qualifiedPanelSealedEvidence.parse({qualification:'audited-staging-recommendation',
      selectionReceipts,optimalityCertified:false,publicationQualified:false}))
  }
  expect(await persistQualifiedSelectionApprovals(store,approval,[],onSealed)).toEqual([])
  expect(emitted).toEqual([])
  expect(await store.hasSelectionApproval(approvalIdentity)).toBe(false)
  const sealedReceipts=await persistQualifiedSelectionApprovals(store,approval,[receipt],onSealed)
  expect(sealedReceipts).toEqual([receipt])
  expect(emitted).toEqual([{qualification:'audited-staging-recommendation',selectionReceipts:[receipt],
    optimalityCertified:false,publicationQualified:false}])
  const controller=new AbortController()
  const budget=createOptimizationTimeBudget(10000,{evidenceDrivenReserve:true,parentSignal:controller.signal})
  budget.reserveForFinalists(1000)
  const state={panel:{status:'panel-observed',set:{keys:approval.keys}},stagingApproval:approval,
    sealedReceipts,settledAudits:3,blockedByReserve:true}
  const reason=new DOMException('caller cancelled optional search','AbortError')
  await expect(recycleProgressiveAuditReserve(budget,state,async()=>{
    controller.abort(reason)
    budget.validationSignal.throwIfAborted()
  })).rejects.toBe(reason)
  const recovered=qualifiedPanelSealedEvidence.parse(emitted[0]).selectionReceipts[0]
  const recoveredIdentity=optimStreamMeasurementKey(selectionApprovalBinding(recovered))
  expect(recoveredIdentity).toBe(approvalIdentity)
  expect(await createOptimStreamObservationStore(directory).hasSelectionApproval(recoveredIdentity)).toBe(true)
  // Non-staging approval retains its existing store-only publication path.
  const calibrated={...receipt,candidateKey:'coordinate-b',qualification:'calibrated-full-file-recommendation',calibrationFingerprint:identity}
  const calibratedIdentity=optimStreamMeasurementKey(selectionApprovalBinding(calibrated))
  expect(await persistQualifiedSelectionApprovals(store,{status:'validated',keys:[calibrated.candidateKey]},[calibrated])).toEqual([calibrated])
  expect(await createOptimStreamObservationStore(directory).hasSelectionApproval(calibratedIdentity)).toBe(true)
  expect(emitted).toHaveLength(1)
})
describe('OptimStreamObservationStore', () => {
  it('round-trips complete evidence and replaces the same candidate identity', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-observations-'))
    const store = createOptimStreamObservationStore(directory)
    await store.upsert(identity, observation)
    await store.upsert(identity, { ...observation, probeWallMs: 55 })
    const result = await store.read(identity)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ probeWallMs: 55, candidate: { outputBytes: 1234, measuredBitDepth: 10 } })
    expect(await store.read(identity)).toEqual(result)
  })

  it('requires the requested quality evidence without discarding legacy receipts', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-pooled-exact-'))
    const store = createOptimStreamObservationStore(directory)
    const command = () => ['-c:v', 'hevc_nvenc']
    const accepts = (row: OptimStreamObservation['candidate']) => row.pooledStructuralVmaf !== undefined
    await store.upsertMeasured(identity, candidate, { probeWallMs: 42, timingMode: 'isolated' }, command)
    const missing = await store.readExact(identity, [candidate], candidate.metricBasis, 'isolated', 500, command, new Set(), accepts)
    expect(missing.measurements).toEqual([])
    expect(missing.insufficientEvidence).toBe(1)
    expect(await store.read(identity)).toHaveLength(1)
    const pooled = { ...candidate, pooledStructuralVmaf: { frames: 72, vmafMean: 98, vmafP5: 96 } }
    await store.upsertMeasured(identity, pooled, { probeWallMs: 45, timingMode: 'parallel-devices' }, command)
    const exact = await store.readExact(identity, [candidate], candidate.metricBasis, 'isolated', 500, command, new Set(), accepts)
    expect(exact.insufficientEvidence).toBe(0)
    expect(exact.measurements).toHaveLength(1)
    expect(exact.measurements[0].candidate.pooledStructuralVmaf).toEqual(pooled.pooledStructuralVmaf)
    expect(exact.measurements[0].compatibleTiming).toBe(false)
    expect((await store.readExact(identity, [candidate], candidate.metricBasis, 'isolated', 500, command)).measurements[0].compatibleTiming).toBe(true)
  })

  it('reuses exact commands across callers but keeps timing context separate', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-exact-'))
    const store = createOptimStreamObservationStore(directory)
    const command = ['-c:v', 'hevc_nvenc']
    await store.upsertMeasured(identity, candidate, { probeWallMs: 42, dispatchWallMs: 50, timingMode: 'isolated' }, () => command)
    const result = await store.readExact(identity, [candidate], candidate.metricBasis, 'desktop-review', 500, () => command)
    expect(result.measurements).toHaveLength(1)
    expect(result.measurements[0]).toMatchObject({ compatibleTiming: false, candidate: { encodingDurationMs: undefined, vmafP5: 94 } })
    expect(result.measurements[0].dispatchWallMs).toBeUndefined()
    expect((await store.readExact(identity, [candidate], candidate.metricBasis, 'isolated', 500, () => ['different'])).measurements).toEqual([])
    const sameMode = await store.readExact(identity, [candidate], candidate.metricBasis, 'isolated', 500, () => command)
    expect(sameMode.measurements[0]).toMatchObject({ compatibleTiming: true, dispatchWallMs: 50, candidate: { encodingDurationMs: 40 } })
  })

  it('does no catalogue key work on an empty exact or progressive cache', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-cold-exact-'))
    const store = createOptimStreamObservationStore(directory)
    let keyReads = 0
    const catalogue = Array.from({ length: 2048 }, (_, quality) => ({
      ...candidate, get quality() { keyReads++; return quality },
    }))
    const command = vi.fn(() => ['-c:v', 'hevc_nvenc'])
    expect(await store.readExact(identity, catalogue, candidate.metricBasis, 'isolated', 500, command))
      .toEqual({ measurements: [], sizeLowerBounds: [], insufficientEvidence: 0 })
    expect(await store.readProgressiveAuditBlocks(identity, catalogue, candidate.metricBasis, 'isolated', command))
      .toEqual(new Map())
    expect(command).not.toHaveBeenCalled()
    expect(keyReads).toBe(0)
  })

  it('returns newest compatible measurements before newest incompatible measurements', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-exact-order-'))
    const store = createOptimStreamObservationStore(directory)
    const catalogue = [candidate, ...[19, 20, 21].map(quality => ({ ...candidate, quality }))]
    const command = () => ['-c:v', 'hevc_nvenc']
    const put = (quality: number, timingMode: OptimStreamObservation['timingMode'], vmafP5: number,
      commandFor = command) => store.upsertMeasured(identity, { ...candidate, quality, vmafP5 },
        { probeWallMs: 42, dispatchWallMs: 50, timingMode }, commandFor)
    await put(18, 'isolated', 94)
    await put(19, 'parallel-devices', 91)
    await put(20, 'isolated', 92)
    await put(20, 'isolated', 96, () => ['different'])
    await put(18, 'parallel-devices', 95)
    await put(21, 'parallel-devices', 93)
    const result = await store.readExact(identity, catalogue, candidate.metricBasis, 'isolated', 500, command)
    expect(result.measurements.map(row => [row.candidate.quality, row.candidate.vmafP5,
      row.compatibleTiming, row.candidate.encodingDurationMs, row.dispatchWallMs])).toEqual([
      [20, 92, true, 40, 50], [18, 94, true, 40, 50],
      [21, 93, false, undefined, undefined], [19, 91, false, undefined, undefined],
    ])
    expect(result.insufficientEvidence).toBe(0)
  })

  it('ranks the best under-cap hardware measurement from the closest compatible source', async () => {
    const store = createOptimStreamObservationStore(await mkdtemp(path.join(os.tmpdir(), 'optimstream-warm-')))
    const context = 'f'.repeat(64)
    const source = (id: string, rate: number) => ({
      sourceSha256: id.repeat(64), compatibility: context, maximumVideoRate: rate,
    })
    const put = (identity: string, warmSource: ReturnType<typeof source>, quality: number, vmafP5: number,
      outputBytes = 1200) => store.upsert(identity.repeat(64), {
      ...observation, warmSource, candidate: { ...candidate, quality, vmafP5, outputBytes },
    })
    await put('1', source('a', 500), 18, 90)
    await put('1', source('a', 500), 17, 95)
    await put('1', source('a', 500), 16, 100, 2000)
    await put('2', source('b', 900), 19, 98)
    await put('3', source('c', 510), 20, 99)
    await put('4', { ...source('d', 510), compatibility: 'e'.repeat(64) }, 21, 100)
    const result = await store.readWarmStarts(source('c', 510))
    const { candidateEncodingKey } = await import('@main/services/MeasuredOptimizationPolicy')
    expect(result.map(row => row.candidateKey)).toEqual([20, 17, 18, 19].map(quality =>
      candidateEncodingKey({ ...candidate, quality })))
  })

  it('rejects paths and invalid numeric or enum evidence', async () => {
    const store = createOptimStreamObservationStore(await mkdtemp(path.join(os.tmpdir(), 'optimstream-observations-')))
    await expect(store.upsert(identity, { ...observation, candidate: { ...candidate, samplePaths: ['secret.mkv'] } } as never)).rejects.toThrow()
    await expect(store.upsert(identity, { ...observation, probeWallMs: 0 })).rejects.toThrow()
    await expect(store.upsert(identity, { ...observation, candidate: { ...candidate, measuredBitDepth: 12 } } as never)).rejects.toThrow()
    await expect(store.read('not-a-sha256')).rejects.toThrow()
    for (const invalid of [{ ...candidate.metricBasis, model: 'unknown' }, { ...candidate.metricBasis, domain: 'hdr10' }, { ...candidate.metricBasis, vmafMaximum: 200 }, { ...candidate.metricBasis, qualityContract: 'invented' }]) {
      await expect(store.upsert(identity, { ...observation, candidate: { ...candidate, metricBasis: invalid } } as never)).rejects.toThrow()
    }
  })

  it('persists valid catalogue coverage without replacing it with impossible counts', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-observations-'))
    const store = createOptimStreamObservationStore(directory)
    const summary = { ...candidate.searchSummary, catalogueSize: 10, resolvedCount: 7 }
    const row = { ...observation, candidate: { ...candidate, searchSummary: summary } }
    await store.upsert(identity, row)
    for (const counts of [{ resolvedCount: 11 }, { resolvedCount: -1 }, { resolvedCount: 1.5 },
      { catalogueSize: -1 }, { catalogueSize: 10.5 }]) {
      await expect(store.upsert(identity, { ...row, candidate: { ...row.candidate,
        searchSummary: { ...summary, ...counts } } })).rejects.toThrow('Invalid or oversized')
    }
    expect((await store.read(identity))[0].candidate.searchSummary).toEqual(summary)
  })

  it('restores only exact pathless progressive audit blocks', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-audit-block-'))
    const { samplePanelResponseFingerprint, poolProgressiveAuditCandidate } = await import('@main/services/transcoding/SamplePanelResponse')
    const command = ['-c:v','hevc_nvenc']
    const sample = { encoder:candidate.encoder,gpuId:candidate.gpuId,preset:candidate.preset,quality:candidate.quality,
      measuredBitDepth:candidate.measuredBitDepth,measuredEncoderControl:candidate.measuredEncoderControl,
      metricBasis:candidate.metricBasis,sampleIndex:0,outputBytes:candidate.outputBytes,
      sampledDurationSeconds:candidate.sampledDurationSeconds,encodingDurationMs:candidate.encodingDurationMs,
      vmafScores:[94,100],cambiScores:[2,2],structuralVmafScores:[94,100],sourceSelfVmaf:100,sourceCambiMean:0 }
    const row={...candidate,pooledStructuralVmaf:{frames:2,vmafMean:97,vmafP5:94},
      sampleResponseFingerprint:samplePanelResponseFingerprint([sample],candidate.metricBasis.model)}
    const store=createOptimStreamObservationStore(directory)
    await store.upsertMeasured(identity,row,{probeWallMs:42,timingMode:'isolated'},()=>command)
    expect(await store.readProgressiveAuditBlock(identity,row,row.metricBasis,'isolated',command)).toBeUndefined()
    await store.upsertMeasured(identity,row,{probeWallMs:42,timingMode:'isolated',auditSample:sample},()=>command)
    const reopened=createOptimStreamObservationStore(directory)
    expect(await reopened.readProgressiveAuditBlock(identity,row,row.metricBasis,'isolated',command))
      .toMatchObject({elapsedMs:42,reused:true,result:{sample:{...sample,samplePath:''}}})
    // The actual reopened SQLite receipt enters the canonical cache.
    // Repeated hydration keeps the exact settled evidence and timing.
    const cache=createProgressiveAuditReceiptCache(
      async () => { throw new Error('Persisted hydration must not dispatch encoding') },
      (point,index) => reopened.readProgressiveAuditBlock(index===0?identity:'c'.repeat(64),point,row.metricBasis,'isolated',command),
      poolProgressiveAuditCandidate)
    await cache.hydratePrefix(row,2)
    const prefix=cache.progress(row,2,poolProgressiveAuditCandidate)
    await cache.hydratePrefix(row,2)
    expect(cache.progress(row,2,poolProgressiveAuditCandidate)).toEqual(prefix)
    expect(prefix).toMatchObject({nextBlock:1,persistedBlocks:1,elapsedMs:42,paidElapsedMs:0,complete:false,
      pooled:{vmafMean:97,vmafP5:94}})
    expect(cache.settledCount()).toBe(1)
    expect(cache.hasPersistedExposure()).toBe(true)
    expect(cache.completedTimings()).toEqual([{candidate:row,block:0,elapsedMs:42}])
    const missing={...row,quality:row.quality+1}
    const batch=await reopened.readProgressiveAuditBlocks(identity,[missing,row],row.metricBasis,'isolated',()=>command)
    expect([...batch.values()]).toMatchObject([{elapsedMs:42,reused:true,result:{sample:{samplePath:''}}}])
    expect((await reopened.readProgressiveAuditBlocks(identity,[row],row.metricBasis,'parallel-devices',()=>command)).size).toBe(0)
    expect((await reopened.readProgressiveAuditBlocks(identity,[row],row.metricBasis,'isolated',()=>['other'])).size).toBe(0)
    expect(await reopened.readProgressiveAuditBlock(identity,row,row.metricBasis,'parallel-devices',command)).toBeUndefined()
    expect(await reopened.readProgressiveAuditBlock(identity,row,row.metricBasis,'isolated',['other'])).toBeUndefined()
    await expect(store.upsertMeasured(identity,row,{probeWallMs:42,auditSample:{...sample,vmafScores:[1,2]}},()=>command)).rejects.toThrow(/Invalid or oversized/)
    // A valid raw-frame fingerprint alone cannot authenticate a separate summary.
    for(const incorrect of [{vmafMean:100},{vmafP5:100},{cambiMean:0}]){
      await expect(store.upsertMeasured(identity,{...row,...incorrect},{probeWallMs:42,auditSample:sample},()=>command)).rejects.toThrow(/Invalid or oversized/)
    }
    expect((await reopened.readProgressiveAuditBlock(identity,row,row.metricBasis,'isolated',command))?.result.candidate)
      .toMatchObject({vmafMean:97,vmafP5:94,cambiMean:2})
  })

  it('prices untouched tuning windows once without changing observed-slot accounting', async () => {
    const {createTuningWindowPricing}=await import('../../../scripts/optimization-measure-synthetic.mjs')
    const slots=[4,1,7],durations=[1.001,2.003,3.007]
    const pricing=createTuningWindowPricing(slots,durations)
    expect(pricing.remainingSeconds(undefined)).toBe(durations.reduce((sum,duration)=>sum+duration,0))
    expect(pricing.nextWindowSeconds(undefined)).toBe(durations[0])
    const states=new Map()
    for(let mask=0;mask<(1<<slots.length);mask++){
      const observed=new Map(slots.filter((_,index)=>mask&(1<<index)).map(slot=>[slot,{}]))
      expect(pricing.remainingSeconds(observed)).toBe(durations.reduce((sum,duration,index)=>sum+(observed.has(slots[index])?0:duration),0))
      states.set(String(mask),{windows:observed})
      const nextIndex=slots.findIndex(slot=>!observed.has(slot))
      expect(pricing.nextWindowSeconds(observed)).toBe(nextIndex<0?undefined:durations[nextIndex])
    }
    const snapshot=pricing.snapshot(states)
    expect(snapshot.byKey.size).toBe(8)
    expect(snapshot.untouched).toEqual({remainingSeconds:pricing.remainingSeconds(undefined),nextWindowSeconds:pricing.nextWindowSeconds(undefined)})
    for(const [key,state] of states)expect(snapshot.byKey.get(key)).toEqual({
      remainingSeconds:pricing.remainingSeconds(state.windows),nextWindowSeconds:pricing.nextWindowSeconds(state.windows)})
    expect(snapshot.byKey.get('7')).toEqual({remainingSeconds:0,nextWindowSeconds:undefined})
    states.get('0').windows.set(slots[0],{})
    expect(snapshot.byKey.get('0')).toEqual(snapshot.untouched)
    expect(pricing.snapshot(states).byKey.get('0')).not.toEqual(snapshot.untouched)
    expect(createTuningWindowPricing([],durations).nextWindowSeconds(undefined)).toBeUndefined()
    const unpriced=createTuningWindowPricing(slots,undefined)
    expect(unpriced.remainingSeconds(undefined)).toBeUndefined()
    expect(unpriced.nextWindowSeconds(undefined)).toBeUndefined()
    expect(unpriced.snapshot(states).byKey.get('7')).toEqual({remainingSeconds:undefined,nextWindowSeconds:undefined})
  })

  it('publishes strict pathless tuning windows exactly once without admitting them as full or audit observations', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-tuning-window-'))
    const command = ['-c:v','hevc_nvenc']
    const binding = {sourceKey:'a'.repeat(64), preparationIdentity:'b'.repeat(64), slot:2,
      startSeconds:10,durationSeconds:1,referenceFrames:2,sampledDurationSeconds:1}
    const sample = {encoder:candidate.encoder,gpuId:candidate.gpuId,preset:candidate.preset,quality:candidate.quality,
      measuredBitDepth:candidate.measuredBitDepth,measuredEncoderControl:candidate.measuredEncoderControl,
      metricBasis:candidate.metricBasis,sampleIndex:2,outputBytes:100,sampledDurationSeconds:1,encodingDurationMs:5,
      vmafScores:[94,100],cambiScores:[2,2],structuralVmafScores:[94,100],sourceSelfVmaf:100,sourceCambiMean:0,
      grainDiagnostic:{sampleIndex:2,source:{status:'unavailable' as const},acceptanceEvaluated:false as const},samplePath:'unused.mkv'}
    const receipt = {binding,sample,elapsedMs:42,decodeWallMs:4,decodeStatus:'passed' as const,
      stageTimings: (['encode','decode','score'] as const).map(stage=>({stage,queueMs:0,serviceMs:4,peakStages:1,peakScores:stage==='score'?1:0,status:'completed' as const}))}
    const store=createOptimStreamObservationStore(directory)
    const {createTuningWindowReceiptAuthority}=await import('../../../scripts/optimization-measure-synthetic.mjs')
    const window={startSeconds:binding.startSeconds,durationSeconds:binding.durationSeconds}
    const scopeForWindows=(windows:readonly {startSeconds:number;durationSeconds:number}[],purpose:string)=>optimStreamMeasurementScope({
      sourceSha256:binding.sourceKey,measurementVersion:MEASUREMENT_VERSION,capabilityFingerprint:'c'.repeat(64),measurementFingerprint:'d'.repeat(64),
      metricBasis:candidate.metricBasis,windows,outputExtension:'.mkv',grainPolicy:'preserve',purpose})
    const identity=scopeForWindows([window],'tuning-window-v1')
    let unchanged=true
    const newlyRecordedBindings=new Set<string>()
    const before=createTuningWindowReceiptAuthority({sourceKey:binding.sourceKey,windows:[window],slots:[2],scopeForWindows,
      timingMode:'isolated',observationStore:store,sourceUnchanged:async()=>unchanged,newlyRecordedBindings})
    const legal=()=>({point:sample,command})
    await before.recordRightCensored({binding,candidate:sample,command,elapsedMs:25,reason:'local-action-expiry'})
    await before.recordRightCensored({binding,candidate:sample,command,elapsedMs:30,reason:'global-deadline'})
    await before.recordRightCensored({binding,candidate:sample,command,elapsedMs:20,reason:'local-action-expiry'})
    await expect(before.recordRightCensored({binding,candidate:sample,command,elapsedMs:100,reason:'external-cancellation'})).rejects.toThrow(/Invalid censored/)
    const afterReopen=createTuningWindowReceiptAuthority({sourceKey:binding.sourceKey,windows:[window],slots:[2],scopeForWindows,
      timingMode:'isolated',observationStore:createOptimStreamObservationStore(directory),sourceUnchanged:async()=>unchanged})
    expect(await afterReopen.hydrateRightCensored(binding,legal)).toMatchObject([{binding,elapsedMs:30,reason:'global-deadline'}])
    expect(await afterReopen.hydrateRightCensored({...binding,preparationIdentity:'a'.repeat(64)},legal)).toEqual([])
    expect(await afterReopen.hydrateRightCensored(binding,()=>({point:sample,command:[...command,'different']}))).toEqual([])
    expect(afterReopen.summary()).toMatchObject({recordedSlots:0,bindings:[],timingRows:[]})
    const {newlyRecorded:firstRecorded,...firstReadback}=await before.record(receipt,command)
    expect(firstRecorded).toBe(true)
    expect(firstReadback).toMatchObject({binding,elapsedMs:42,sample:{sampleIndex:2,samplePath:''}})
    expect(await afterReopen.hydrateRightCensored(binding,legal)).toEqual([])
    expect(before.summary()).toEqual({plannedSlots:1,recordedSlots:1,reusedSlots:0,externallyReusedSlots:0,recordedWindowElapsedMs:42,bindings:[binding],timingRows:[{slot:2,durationSeconds:1,elapsedMs:42,outputBytes:100,reused:false}]})
    const reopened=createOptimStreamObservationStore(directory)
    expect(await reopened.readTuningWindow(identity,binding,sample,candidate.metricBasis,'isolated',command)).toEqual(firstReadback)
    const {candidateEncodingKey}=await import('@main/services/MeasuredOptimizationPolicy')
    const {selectedPanelPrimaryUpperBound,selectedPanelPrimaryRejection}=await import('@main/services/transcoding/MeasuredSamplePlan')
    const screeningBound=(saved:typeof receipt)=>{
      const upper=selectedPanelPrimaryUpperBound([{...saved.sample,sampleIndex:0}],[1,1],[1,1])!
      return {upperMean:upper.vmafMean,upperP5:upper.vmafP5,videoRateLowerBound:saved.sample.outputBytes/2}
    }
    const screened=createTuningWindowReceiptAuthority({sourceKey:binding.sourceKey,windows:[window],slots:[2],scopeForWindows,
      timingMode:'isolated',observationStore:reopened,sourceUnchanged:async()=>unchanged,screeningBound})
    const hydrated=await screened.hydrate(binding,candidate.metricBasis,()=>command)
    expect(hydrated).toEqual([{binding,candidateKey:candidateEncodingKey(candidate),elapsedMs:42,outputBytes:100,screening:{upperMean:98.5,upperP5:94,videoRateLowerBound:50}}])
    const {weightedPanelRateLowerBound}=await import('../../../scripts/optimization-measure-synthetic.mjs')
    const proofSlots=[0,2], proofDurations=[1,1], proofProbabilities=[1,.5]
    const freshBound=weightedPanelRateLowerBound(before.summary().timingRows.map(row=>[row.slot,row]),proofSlots,proofDurations,proofProbabilities)
    const hydratedBound=weightedPanelRateLowerBound(hydrated.map(row=>[row.binding.slot,row]),proofSlots,proofDurations,proofProbabilities)
    expect(freshBound).toBeCloseTo(200/3)
    expect(hydratedBound).toBe(freshBound)
    await screened.read(binding,sample,candidate.metricBasis,command)
    expect(screened.summary().timingRows).toEqual([{slot:2,durationSeconds:1,elapsedMs:42,outputBytes:100,reused:true,screening:{upperMean:98.5,upperP5:94,videoRateLowerBound:50}}])
    const rejected=await reopened.readTuningWindows(identity,binding,candidate.metricBasis,'isolated',()=>command,saved=>{
      const upper=selectedPanelPrimaryUpperBound([{...saved.sample,sampleIndex:0}],[1,1],[1,1])!
      return {upperMean:upper.vmafMean,upperP5:upper.vmafP5,qualityRejectedReason:selectedPanelPrimaryRejection(upper,[{vmafMean:97,vmafP5:95}])}
    })
    expect(rejected[0].rejectedCandidate).toMatchObject({outputBytes:100,incompleteMeasurement:true,stratifiedPanelEvidence:null,qualityRejectedReason:expect.stringContaining('perfect remaining scores')})
    const {candidateFamilyKey,isComparableOptimStreamObservation}=await import('@main/services/MeasuredOptimizationPolicy')
    expect(isComparableOptimStreamObservation(rejected[0].rejectedCandidate!)).toBe(false)
    const after=createTuningWindowReceiptAuthority({sourceKey:binding.sourceKey,windows:[{startSeconds:4,durationSeconds:1},window],
      slots:[0,2],scopeForWindows,timingMode:'isolated',observationStore:reopened,sourceUnchanged:async()=>unchanged})
    expect(await after.read(binding,sample,candidate.metricBasis,command)).toMatchObject({binding,elapsedMs:42,sample:{sampleIndex:2,samplePath:''}})
    expect(after.wasReused(1)).toBe(true);expect(after.wasReused(0)).toBe(false)
    const sameRun=createTuningWindowReceiptAuthority({sourceKey:binding.sourceKey,windows:[window],slots:[2],scopeForWindows,
      timingMode:'isolated',observationStore:reopened,sourceUnchanged:async()=>unchanged,newlyRecordedBindings})
    await sameRun.read(binding,sample,candidate.metricBasis,command)
    expect(sameRun.summary()).toMatchObject({reusedSlots:1,externallyReusedSlots:0})
    expect(await after.hydrate(binding,candidate.metricBasis,()=>command)).toMatchObject([{binding,elapsedMs:42}])
    expect(Object.keys((await after.hydrate(binding,candidate.metricBasis,()=>command))[0]).sort()).toEqual(['binding','candidateKey','elapsedMs','outputBytes'])
    expect(await after.hydrate(binding,candidate.metricBasis,()=>['other'])).toEqual([])
    expect(after.summary()).toEqual({plannedSlots:2,recordedSlots:1,reusedSlots:1,externallyReusedSlots:1,recordedWindowElapsedMs:42,bindings:[binding],timingRows:[{slot:2,durationSeconds:1,elapsedMs:42,outputBytes:100,reused:true}]})
    await expect(after.read({...binding,startSeconds:11},sample,candidate.metricBasis,command)).rejects.toThrow('source-bound plan')
    await expect(after.read({...binding,slot:1},sample,candidate.metricBasis,command)).rejects.toThrow('source-bound plan')
    unchanged=false
    await expect(after.record(receipt,command)).rejects.toThrow('Source changed before recording')
    unchanged=true
    expect(await reopened.recordTuningWindow(identity,{...receipt,elapsedMs:100},'isolated',command)).toEqual({...firstReadback,newlyRecorded:false})
    expect(await reopened.readTuningWindow(identity,binding,sample,candidate.metricBasis,'isolated',command)).toMatchObject({binding,sample:{vmafScores:[94,100]}})
    expect(await reopened.readTuningWindow(identity,binding,sample,candidate.metricBasis,'parallel-devices',command)).toBeUndefined()
    expect(await reopened.readTuningWindow(identity,binding,sample,candidate.metricBasis,'isolated',['other'])).toBeUndefined()
    // Slot is the current panel's ordinal, not durable physical evidence.
    const rebound={...binding,slot:1}
    expect(await reopened.readTuningWindow(identity,rebound,sample,candidate.metricBasis,'isolated',command))
      .toMatchObject({binding:rebound,elapsedMs:42,sample:{sampleIndex:1,samplePath:'',grainDiagnostic:{sampleIndex:1},vmafScores:[94,100]}})
    expect(await reopened.recordTuningWindow(identity,{...receipt,binding:rebound,
      sample:{...sample,sampleIndex:1,grainDiagnostic:{...sample.grainDiagnostic!,sampleIndex:1}}},'isolated',command))
      .toMatchObject({binding:rebound,elapsedMs:42,newlyRecorded:false})
    // A different logical ordinal may read the same immutable physical data;
    // altered preparation/frame identity or geometry cannot.
    for(const altered of [{...rebound,preparationIdentity:'f'.repeat(64)}, {...rebound,startSeconds:11},
      {...rebound,referenceFrames:3}, {...rebound,durationSeconds:2}, {...rebound,sourceKey:'f'.repeat(64)}])
      await expect(reopened.readTuningWindow(identity,altered,sample,candidate.metricBasis,'isolated',command)).rejects.toThrow(/binding/)
    expect(await reopened.readTuningWindow(scopeForWindows([{...window,durationSeconds:2}],'tuning-window-v1'),
      {...binding,durationSeconds:2},sample,candidate.metricBasis,'isolated',command)).toBeUndefined()
    const laterReceipt = { ...receipt, elapsedMs: 43,
      sample: { ...sample, quality: sample.quality + 1 } }
    await reopened.recordTuningWindow(identity, laterReceipt, 'isolated', command)
    expect((await reopened.readTuningWindows(identity, binding, candidate.metricBasis, 'isolated', () => command))
      .map(row => row.elapsedMs)).toEqual([42, 43])
    await expect(reopened.recordTuningWindow(identity,{...receipt,sample:{...sample,structuralVmafScores:[80,90]}},'isolated',command)).rejects.toThrow(/Conflicting/)
    await expect(reopened.recordTuningWindow(identity,{...receipt,decodeWallMs:100},'isolated',command)).rejects.toThrow(/Invalid/)
    expect(await reopened.readProgressiveAuditBlock(identity,sample,candidate.metricBasis,'isolated',command)).toBeUndefined()
    expect((await reopened.readExact(identity,[sample],candidate.metricBasis,'isolated',undefined,()=>command)).measurements).toEqual([])
    expect((await reopened.read(identity))).toHaveLength(2)
    // A resumed physical slot enters the canonical local sample order, not its
    // earlier reveal ordinal. Compare the shared aggregators against fresh data.
    const {reindexMeasuredWindowSample,samplePanelResponseFingerprint}=await import('@main/services/transcoding/SamplePanelResponse')
    const {poolMeasuredStructuralVmaf,isSampledSavingsImpossible,summarizeStratifiedPanel}=await import('@main/services/MeasuredOptimizationService')
    const saved=(await reopened.readTuningWindow(identity,binding,sample,candidate.metricBasis,'isolated',command))!
    const fresh={...sample,sampleIndex:0,outputBytes:60,vmafScores:[91,95],structuralVmafScores:[90,94]}
    const expected=[fresh,reindexMeasuredWindowSample(sample,1)]
    const resumed=[fresh,reindexMeasuredWindowSample(saved.sample,1)]
    expect(samplePanelResponseFingerprint(resumed,candidate.metricBasis.model)).toBe(samplePanelResponseFingerprint(expected,candidate.metricBasis.model))
    expect(poolMeasuredStructuralVmaf(resumed,[2,2])).toEqual(poolMeasuredStructuralVmaf(expected,[2,2]))
    expect(summarizeStratifiedPanel(resumed,[.5,.25])).toEqual(summarizeStratifiedPanel(expected,[.5,.25]))
    expect(summarizeStratifiedPanel([resumed[1]],[.5,.25])).toBeUndefined()
    // Both cached and fresh bytes enter the original whole-plan denominator.
    expect(isSampledSavingsImpossible(saved.sample.outputBytes,2,80)).toBe(false)
    const {scaleRemainingTuningCost}=await import('../../../scripts/optimization-measure-synthetic.mjs')
    expect(scaleRemainingTuningCost(56906,1,3)).toBe(170718)
    expect(scaleRemainingTuningCost(56906,0,3)).toBeUndefined()
    expect(scaleRemainingTuningCost(undefined,1,3)).toBeUndefined()
    // Both strict physical slots can be committed before the aggregate parent.
    const secondBinding={...binding,slot:0,startSeconds:4}
    const secondSaved=await after.record({...receipt,binding:secondBinding,sample:{...fresh,sampleIndex:0}},command)
    expect(secondSaved.binding).toEqual(secondBinding)
    const restartStore=createOptimStreamObservationStore(directory)
    expect((await restartStore.readExact(scopeForWindows([{startSeconds:4,durationSeconds:1},window],'tuning'),[sample],candidate.metricBasis,'isolated',undefined,()=>command)).measurements).toEqual([])
    // Forecast is committed before either new physical slot exists.
    const aggregateScope=scopeForWindows([{startSeconds:4,durationSeconds:1},window],'forecast-tuning')
    const diagnosticScope=optimStreamMeasurementKey(['fixture-ordinary-forecast'])
    const {optimStreamCommandFingerprint}=await import('@main/services/transcoding/OptimStreamSourceIdentity.mjs')
    const {summarizeFrameScores}=await import('@main/services/transcoding/SamplePanelResponse')
    const point={...sample,quality:sample.quality+2},forecastCommand=[...command,'-cq','20']
    const forecast={version:1 as const,id:1,phase:'tuning' as const,coordinate:candidateEncodingKey(point),
      scope:aggregateScope,commandFingerprint:optimStreamCommandFingerprint(forecastCommand),windows:[{startSeconds:4,durationSeconds:1},window],
      metricBasis:candidate.metricBasis,maximumVideoRate:200,timingMode:'isolated' as const,solverKind:'anchored-replacement-experimental',
      searchVersion:OPTIMIZATION_SEARCH_VERSION,status:'available',qualityBasis:'primary-reference',
      vector:{logRate:-.5,mean:.95,p5:.91,logEncodeEffort:.005}}
    const slots=[{scope:scopeForWindows([{startSeconds:4,durationSeconds:1}],'tuning-window-v1'),binding:secondBinding},{scope:identity,binding}]
    const dispatchInput={sourceKey:binding.sourceKey,runIdentity:'e'.repeat(64),forecast,sourceDurationSeconds:20,
      timingQualification:{version:1 as const,availability:'available' as const,origin:'pre-dispatch' as const,
        qualification:'unqualified' as const,predictionClass:'bracket-supported' as const,
        cqBracketDistance:0,compatibilityIdentity:'8'.repeat(64),pricedSlots:[{scope:slots[0].scope,slot:slots[0].binding.slot,
          expectedIncrementalMs:75}]},
      plannedSlots:slots.map(s=>({scope:s.scope,slot:s.binding.slot}))}
    const dispatchIdentity=await restartStore.recordTuningForecastDispatch(diagnosticScope,dispatchInput)
    const mismatchIdentity=await restartStore.recordTuningForecastDispatch(diagnosticScope,{...dispatchInput,
      forecast:{...forecast,id:10},timingQualification:{...dispatchInput.timingQualification,predictionClass:'extrapolation-shadow',
        cqBracketDistance:1,compatibilityIdentity:'7'.repeat(64)}})
    const {timingQualification:_timingQualification,...legacyDispatchInput}=dispatchInput
    const legacyIdentity=await restartStore.recordTuningForecastDispatch(diagnosticScope,{...legacyDispatchInput,forecast:{...forecast,id:11}})
    const partialIdentity=await restartStore.recordTuningForecastDispatch(diagnosticScope,{...dispatchInput,forecast:{...forecast,id:9}})
    expect(await restartStore.readTuningWindow(slots[0].scope,secondBinding,point,candidate.metricBasis,'isolated',forecastCommand)).toBeUndefined()
    const newFirst=await restartStore.recordTuningWindow(slots[0].scope,{...receipt,binding:secondBinding,sample:{...fresh,quality:point.quality,sampleIndex:0}},'isolated',forecastCommand)
    const newSecond=await restartStore.recordTuningWindow(identity,{...receipt,sample:point},'isolated',forecastCommand)
    expect([newFirst.newlyRecorded,newSecond.newlyRecorded]).toEqual([true,true])
    const firstTimingSlot=newFirst.newlyRecorded?{scope:slots[0].scope,binding:secondBinding,newlyObserved:true as const}:undefined
    if(!firstTimingSlot)throw new Error('Fresh timing window was not newly recorded')
    const ordered=[reindexMeasuredWindowSample(newFirst.sample,0),reindexMeasuredWindowSample(newSecond.sample,1)]
    const responseFingerprint=samplePanelResponseFingerprint(ordered,candidate.metricBasis.model)
    const settlement={sourceKey:binding.sourceKey,dispatchIdentity,status:'matched-fresh-tuning',elapsedMs:75,responseFingerprint,slots,
      timingWindowSlots:[firstTimingSlot],
      stage:'tuning' as const,censorReason:'completed' as const,timingCompatibility:'8'.repeat(64)}
    await expect(restartStore.recordTuningForecastSettlement(diagnosticScope,settlement)).rejects.toThrow(/aggregate/)
    const primary=summarizeFrameScores(ordered.flatMap(s=>s.vmafScores),ordered.flatMap(s=>s.cambiScores))
    const aggregate={...candidate,quality:point.quality,...primary,outputBytes:ordered.reduce((n,s)=>n+s.outputBytes,0),
      sampledDurationSeconds:2,encodingDurationMs:ordered.reduce((n,s)=>n+s.encodingDurationMs,0),
      pooledStructuralVmaf:poolMeasuredStructuralVmaf(ordered,[2,2]),sampleResponseFingerprint:responseFingerprint}
    const write=(row:typeof aggregate)=>restartStore.upsertMeasured(aggregateScope,row,{probeWallMs:75,timingMode:'isolated'},()=>forecastCommand)
    const wrong='d'.repeat(64)
    await write({...aggregate,sampleResponseFingerprint:wrong})
    await expect(restartStore.recordTuningForecastSettlement(diagnosticScope,{...settlement,responseFingerprint:wrong})).rejects.toThrow(/raw slot/)
    await write({...aggregate,vmafMean:aggregate.vmafMean-1})
    await expect(restartStore.recordTuningForecastSettlement(diagnosticScope,settlement)).rejects.toThrow(/raw slot/)
    await write(aggregate)
    await expect(restartStore.recordTuningForecastSettlement(diagnosticScope,{...settlement,slots:[...slots].reverse()})).rejects.toThrow(/geometry/)
    await restartStore.recordTuningForecastSettlement(diagnosticScope,settlement)
    await restartStore.recordTuningForecastSettlement(diagnosticScope,settlement)
    await restartStore.recordTuningForecastSettlement(diagnosticScope,{...settlement,dispatchIdentity:mismatchIdentity,
      timingCompatibility:'8'.repeat(64)})
    await restartStore.recordTuningForecastSettlement(diagnosticScope,{sourceKey:binding.sourceKey,dispatchIdentity:legacyIdentity,
      status:'matched-fresh-tuning',elapsedMs:75,responseFingerprint,slots})
    await restartStore.recordTuningForecastSettlement(diagnosticScope,{sourceKey:binding.sourceKey,dispatchIdentity:partialIdentity,
      status:'incomplete-tuning-samples',elapsedMs:75,stage:'tuning',censorReason:'completed',timingCompatibility:'8'.repeat(64),
      timingWindowSlots:[firstTimingSlot]})
    const timingEvidence=await createOptimStreamObservationStore(directory).readTuningTimingEvidence(diagnosticScope,'f'.repeat(64))
    expect(timingEvidence.completeMatchedEvidence).toBe(false)
    expect(timingEvidence.events).toContainEqual(expect.objectContaining({kind:'matched-window-timing',residual:expect.objectContaining({
      dispatch:expect.objectContaining({identity:dispatchIdentity,timingMode:'isolated',timingQualification:expect.objectContaining({
        cqBracketDistance:0,predictionClass:'bracket-supported',qualification:'unqualified'})}),
      pricedSlot:expect.objectContaining({scope:slots[0].scope,slot:slots[0].binding.slot,expectedIncrementalMs:75}),
      settlement:expect.objectContaining({actualPhysicalElapsedMs:42,newlyObserved:true,panelStatus:'matched-fresh-tuning'}),
      actualOverPredictedLogRatio:expect.closeTo(Math.log(42/75),12),statisticalCredit:'none-store-does-not-activate'})}))
    expect(timingEvidence.events).toContainEqual(expect.objectContaining({kind:'matched-window-timing',residual:expect.objectContaining({
      dispatch:expect.objectContaining({identity:partialIdentity}),
      settlement:expect.objectContaining({actualPhysicalElapsedMs:42,panelStatus:'incomplete-tuning-samples'}),
      statisticalCredit:'none-store-does-not-activate'})}))
    expect(timingEvidence.events.filter(event=>event.kind==='unresolved'&&event.dispatchIdentity===partialIdentity)).toEqual([])
    expect(timingEvidence.events).toContainEqual(expect.objectContaining({kind:'unresolved',dispatchIdentity:mismatchIdentity,
      reason:'timing-compatibility-mismatch',timingCompatibility:'7'.repeat(64),actualTimingCompatibility:'8'.repeat(64)}))
    expect(timingEvidence.events).toContainEqual(expect.objectContaining({kind:'unresolved',dispatchIdentity:legacyIdentity,
      reason:'legacy-or-unavailable-prediction'}))
    const reusedIdentity=await restartStore.recordTuningForecastDispatch(diagnosticScope,{...legacyDispatchInput,forecast:{...forecast,id:2}})
    await expect(restartStore.recordTuningForecastSettlement(diagnosticScope,{...settlement,dispatchIdentity:reusedIdentity,
      timingWindowSlots:undefined})).rejects.toThrow(/matched forecast geometry/)
    await restartStore.recordTuningForecastSettlement(diagnosticScope,{sourceKey:binding.sourceKey,dispatchIdentity:reusedIdentity,status:'reused-samples',elapsedMs:54930000})
    expect((await restartStore.readTuningTimingEvidence(diagnosticScope,'f'.repeat(64))).events).toContainEqual(expect.objectContaining({
      kind:'unresolved',dispatchIdentity:reusedIdentity,reason:'non-fresh-settlement',elapsedMs:54930000}))
    const preexistingIdentity=await restartStore.recordTuningForecastDispatch(diagnosticScope,{...dispatchInput,forecast:{...forecast,id:13}})
    await expect(restartStore.recordTuningForecastSettlement(diagnosticScope,{sourceKey:binding.sourceKey,dispatchIdentity:preexistingIdentity,
      status:'incomplete-tuning-samples',elapsedMs:42,stage:'tuning',timingCompatibility:'8'.repeat(64),
      timingWindowSlots:[firstTimingSlot]})).rejects.toThrow(/not priced as a fresh/)
    await restartStore.recordTuningForecastSettlement(diagnosticScope,{sourceKey:binding.sourceKey,dispatchIdentity:preexistingIdentity,
      status:'incomplete-tuning-samples',elapsedMs:42,stage:'tuning',timingCompatibility:'8'.repeat(64)})
    expect((await restartStore.readTuningTimingEvidence(diagnosticScope,'f'.repeat(64))).events).toContainEqual(expect.objectContaining({
      kind:'unresolved',dispatchIdentity:preexistingIdentity,reason:'preexisting-priced-slot'}))
    const censoredWindow={startSeconds:14,durationSeconds:1}
    const censoredWindowScope=scopeForWindows([censoredWindow],'tuning-window-v1')
    const censoredBinding={...binding,slot:5,startSeconds:censoredWindow.startSeconds,durationSeconds:censoredWindow.durationSeconds}
    const censoredForecastScope=scopeForWindows([censoredWindow],'forecast-tuning')
    const censoredIdentity=await restartStore.recordTuningForecastDispatch(diagnosticScope,{sourceKey:binding.sourceKey,
      runIdentity:'e'.repeat(64),forecast:{...forecast,id:12,scope:censoredForecastScope,windows:[censoredWindow]},sourceDurationSeconds:20,
      plannedSlots:[{scope:censoredWindowScope,slot:censoredBinding.slot}],timingQualification:{...dispatchInput.timingQualification,
        predictionClass:'extrapolation-shadow',cqBracketDistance:1,pricedSlots:[{scope:censoredWindowScope,slot:censoredBinding.slot,
          expectedIncrementalMs:75}]}})
    await restartStore.recordTuningWindowRightCensored(censoredWindowScope,{sourceKey:binding.sourceKey,candidateKey:forecast.coordinate,
      commandFingerprint:forecast.commandFingerprint,timingMode:'isolated',binding:censoredBinding,elapsedMs:100,reason:'local-action-expiry'})
    await restartStore.recordTuningForecastSettlement(diagnosticScope,{sourceKey:binding.sourceKey,dispatchIdentity:censoredIdentity,
      status:'incomplete-tuning-samples',elapsedMs:100,stage:'tuning',censorReason:'local-action-expiry',timingCompatibility:'8'.repeat(64)})
    expect((await restartStore.readTuningTimingEvidence(diagnosticScope,'f'.repeat(64))).events).toContainEqual(expect.objectContaining({
      kind:'unresolved',dispatchIdentity:censoredIdentity,reason:'right-censored',status:'incomplete-tuning-samples',
      censorReason:'local-action-expiry'}))
    const diagnostic=await createOptimStreamObservationStore(directory).readTuningForecastReceipts(diagnosticScope,'f'.repeat(64))
    expect(diagnostic).toHaveLength(14)
    const noForecastIdentity=await restartStore.recordTuningForecastDispatch(diagnosticScope,{...dispatchInput,forecast:{...forecast,id:3,status:'no-dispatch-forecast',vector:{}}})
    await restartStore.recordTuningForecastSettlement(diagnosticScope,{sourceKey:binding.sourceKey,dispatchIdentity:noForecastIdentity,status:'incomplete-tuning-samples',elapsedMs:10})
    expect(await createOptimStreamObservationStore(directory).readTuningForecastReceipts(diagnosticScope,'f'.repeat(64))).toContainEqual(expect.objectContaining({kind:'tuning-forecast-settlement',dispatchIdentity:noForecastIdentity,status:'incomplete-tuning-samples'}))
    await expect(restartStore.recordTuningForecastSettlement(diagnosticScope,{...settlement,dispatchIdentity:noForecastIdentity})).rejects.toThrow(/Conflicting/)
    expect(diagnostic).toContainEqual(expect.objectContaining({kind:'tuning-forecast-dispatch',identity:dispatchIdentity,forecast,preexistingSlots:0}))
    expect(diagnostic).toContainEqual(expect.objectContaining({kind:'tuning-forecast-dispatch',identity:reusedIdentity,preexistingSlots:2}))
    expect(diagnostic).toContainEqual(expect.objectContaining({kind:'tuning-forecast-settlement',dispatchIdentity,responseFingerprint,slots}))
    // A legacy receipt with a 5493x elapsed duration has no causal pre-dispatch
    // timing prediction and cannot turn fitted output extrapolation into a residual.
    expect(diagnostic.find(row=>row.kind==='tuning-forecast-dispatch'&&row.identity===reusedIdentity)).not.toHaveProperty('timingQualification')
    // Folder scheduler timing modes have their own exact compatible receipts.
    for(const [index,timingMode] of (['parallel-stages-v1','parallel-stages-score2-v1'] as const).entries()){
      const folderScope=optimStreamMeasurementKey(['fixture-folder-forecast',timingMode])
      const folderId=await restartStore.recordTuningForecastDispatch(folderScope,{...dispatchInput,forecast:{...forecast,id:4+index,timingMode}})
      await restartStore.recordTuningForecastSettlement(folderScope,{sourceKey:binding.sourceKey,dispatchIdentity:folderId,status:'unmeasured',elapsedMs:10})
      expect(await restartStore.readTuningForecastReceipts(folderScope,'f'.repeat(64))).toContainEqual(expect.objectContaining({kind:'tuning-forecast-dispatch',preexistingSlots:0}))
    }
    // Both audit forecasts refer to exact strict tuning panels already stored.
    const auditDiagnosticScope=optimStreamMeasurementKey(['fixture-ordinary-audit-target'])
    const auditWindows=[12,14,16].map(startSeconds=>({startSeconds,durationSeconds:1}))
    const auditScope=scopeForWindows(auditWindows,'audit-target-panel')
    const auditBlocks=auditWindows.map(window=>({scope:scopeForWindows([window],'audit-target-block'),...window}))
    const auditPlan={independent:true,positions:[.6,.7,.8],windows:auditWindows,overlaps:[]}
    const firstInput={sourceKey:binding.sourceKey,runIdentity:'e'.repeat(64),tuning:{forecast,plannedSlots:dispatchInput.plannedSlots,sourceDurationSeconds:20},
      responseFingerprint,nominationResponseFingerprint:'c'.repeat(64),slots,auditScope,auditPlan,auditBlocks,maximumVideoRate:200}
    // A nomination may refine the actual base; only base response binds this forecast.
    const overlapping=[auditWindows[0],{startSeconds:12.5,durationSeconds:1},auditWindows[2]]
    await expect(restartStore.recordAuditTargetDispatch(auditDiagnosticScope,{...firstInput,auditPlan:{...auditPlan,windows:overlapping},
      auditBlocks:overlapping.map((w,i)=>({...w,scope:auditBlocks[i].scope}))})).rejects.toThrow(/geometry/)
    await expect(restartStore.recordAuditTargetDispatch(auditDiagnosticScope,{...firstInput,auditPlan:{...auditPlan,windows:[...auditWindows].reverse()}})).rejects.toThrow(/geometry/)
    const frozenPlanKey=optimStreamMeasurementKey(['fixture-audit-frozen-plan'])
    const pool=[{startSeconds:4,durationSeconds:1},{startSeconds:0,durationSeconds:1},window,
      {startSeconds:2,durationSeconds:1},{startSeconds:6,durationSeconds:1},{startSeconds:8,durationSeconds:1}]
    const frozen={version:2,windows:forecast.windows,auditPlan,sourceContent:{version:1,contract:'fixture',values:[0,0,0,0,0,0]},
      contentSampling:{probabilitySampling:true,featureVersion:1,inferenceTarget:'declared-finite-panel',revealOrderOrigin:'before-initial-scoring',
        candidateWindows:pool,strata:[{selected:0,medoid:0,members:[0,1,3],inclusionProbability:1/3,revealOrder:[0,1,3]},
          {selected:2,medoid:2,members:[2,4,5],inclusionProbability:1/3,revealOrder:[2,4,5]}]}}
    await restartStore.recordSamplingPlan(frozenPlanKey,frozen)
    const weightedScope=scopeForWindows(forecast.windows,'forecast-weighted-tuning')
    const weighted=summarizeStratifiedPanel(ordered,[1/3,1/3],{candidateWindows:pool,selected:[0,2],windows:forecast.windows,complete:true})
    await restartStore.upsertMeasured(weightedScope,{...aggregate,stratifiedPanelEvidence:weighted},
      {probeWallMs:75,timingMode:'isolated'},()=>forecastCommand)
    const foreignAudit=[auditWindows[0],auditWindows[1],{startSeconds:17,durationSeconds:1}]
    await expect(restartStore.recordAuditTargetDispatch(auditDiagnosticScope,{...firstInput,runIdentity:'b'.repeat(64),
      tuning:{...firstInput.tuning,forecast:{...forecast,scope:weightedScope},samplingPlanKey:frozenPlanKey},
      auditScope:scopeForWindows(foreignAudit,'audit-target-panel'),auditPlan:{...auditPlan,windows:foreignAudit},
      auditBlocks:foreignAudit.map(w=>({scope:scopeForWindows([w],'audit-target-block'),...w}))})).rejects.toThrow(/frozen plan/)
    // Complete physical slots can exist after a crash while the compatible
    // parent is absent. This is ordinary unavailable diagnostic evidence.
    const missingParent=await restartStore.recordAuditTargetDispatch(auditDiagnosticScope,{...firstInput,runIdentity:'b'.repeat(64),
      tuning:{...firstInput.tuning,forecast:{...forecast,scope:scopeForWindows(forecast.windows,'missing-current-timing-parent')}}})
    expect(missingParent.disposition).toBe('unsupported-tuning-lineage')
    await restartStore.recordAuditTargetSettlement(auditDiagnosticScope,{sourceKey:binding.sourceKey,dispatchIdentity:missingParent.identity,status:'unsupported-tuning-lineage',elapsedMs:1})
    // A genuinely conflicting existing aggregate is still an invariant error.
    const firstAudit=await restartStore.recordAuditTargetDispatch(auditDiagnosticScope,firstInput)
    expect(firstAudit.disposition).toBe('ready')
    expect(await restartStore.readAuditTargetReceipts(auditDiagnosticScope,'f'.repeat(64))).toContainEqual(expect.objectContaining({identity:firstAudit.identity,responseFingerprint,nominationResponseFingerprint:'c'.repeat(64)}))
    const auditRefs=[]
    for(const block of auditBlocks){
      const scored={...point,sampleIndex:0,vmafScores:[90,96],structuralVmafScores:[91,97],outputBytes:200}
      const {samplePath,grainDiagnostic,fidelityReference,...auditSample}=scored
      const raw=summarizeFrameScores(scored.vmafScores,scored.cambiScores)
      const audited={...candidate,quality:point.quality,...raw,outputBytes:scored.outputBytes,sampledDurationSeconds:scored.sampledDurationSeconds,
        encodingDurationMs:scored.encodingDurationMs,pooledStructuralVmaf:poolMeasuredStructuralVmaf([scored],[2]),
        qualityWindows:[{startSeconds:block.startSeconds,durationSeconds:block.durationSeconds,frames:2,...raw}],
        sampleResponseFingerprint:samplePanelResponseFingerprint([scored],candidate.metricBasis.model)}
      const evidence={probeWallMs:42,timingMode:'isolated' as const,auditSample}
      expect(await restartStore.recordIndependentAuditBlock(block.scope,{...audited,incompleteMeasurement:true},evidence,()=>forecastCommand)).toBe('unmeasured')
      expect(await restartStore.recordIndependentAuditBlock(block.scope,audited,evidence,()=>forecastCommand)).toBe('stored')
      expect(await restartStore.recordIndependentAuditBlock(block.scope,audited,evidence,()=>forecastCommand)).toBe('retained-existing')
      auditRefs.push({scope:block.scope,responseFingerprint:audited.sampleResponseFingerprint})
    }
    const auditSettlement={sourceKey:binding.sourceKey,dispatchIdentity:firstAudit.identity,status:'paired-complete-audit',elapsedMs:130,blocks:auditRefs}
    await expect(restartStore.recordAuditTargetSettlement(auditDiagnosticScope,{...auditSettlement,blocks:auditRefs.slice(0,2)})).rejects.toThrow(/prospectively fresh/)
    await restartStore.recordAuditTargetSettlement(auditDiagnosticScope,auditSettlement)
    const oldAudit=await restartStore.recordAuditTargetDispatch(auditDiagnosticScope,{...firstInput,runIdentity:'f'.repeat(64)})
    expect(oldAudit.disposition).toBe('prior-audit-exposure')
    await expect(restartStore.recordAuditTargetSettlement(auditDiagnosticScope,{...auditSettlement,dispatchIdentity:oldAudit.identity})).rejects.toThrow(/prospectively fresh/)
    const secondScope=scopeForWindows([{startSeconds:4,durationSeconds:1},window],'audit-target-second-tuning')
    const secondFingerprint=samplePanelResponseFingerprint(resumed,candidate.metricBasis.model)
    const secondAggregate={...candidate,...summarizeFrameScores(resumed.flatMap(s=>s.vmafScores),resumed.flatMap(s=>s.cambiScores)),
      outputBytes:resumed.reduce((n,s)=>n+s.outputBytes,0),sampledDurationSeconds:2,
      encodingDurationMs:resumed.reduce((n,s)=>n+s.encodingDurationMs,0),pooledStructuralVmaf:poolMeasuredStructuralVmaf(resumed,[2,2]),sampleResponseFingerprint:secondFingerprint}
    await restartStore.upsertMeasured(secondScope,secondAggregate,{probeWallMs:75,timingMode:'isolated'},()=>command)
    const secondAudit=await restartStore.recordAuditTargetDispatch(auditDiagnosticScope,{...firstInput,responseFingerprint:secondFingerprint,
      tuning:{...firstInput.tuning,forecast:{...forecast,coordinate:candidateEncodingKey(sample),scope:secondScope,commandFingerprint:optimStreamCommandFingerprint(command)}}})
    expect(secondAudit.disposition).toBe('ready')
    const auditEvidence=await restartStore.readAuditTargetReceipts(auditDiagnosticScope,'f'.repeat(64))
    const prior=auditEvidence.find(r=>r.kind==='audit-target-settlement'&&r.dispatchIdentity===firstAudit.identity)
    const next=auditEvidence.find(r=>r.kind==='audit-target-dispatch'&&r.identity===secondAudit.identity)
    expect(prior).toMatchObject({kind:'audit-target-settlement',status:'paired-complete-audit'})
    expect(next).toMatchObject({kind:'audit-target-dispatch',distribution:'unidentified',signed:{model:'same-title-first-pair',priorIdentity:prior?.identity}})
    expect(await restartStore.readTuningProbeReveals(optimStreamMeasurementKey(['fixture-experimental']),binding.sourceKey)).toEqual([])
    expect(await restartStore.readTuningWindow(identity,binding,sample,candidate.metricBasis,'isolated',command)).toBeDefined()
    expect(await restartStore.readTuningWindow(scopeForWindows([{startSeconds:4,durationSeconds:1}],'tuning-window-v1'),secondBinding,fresh,candidate.metricBasis,'isolated',command)).toBeDefined()
    expect((await restartStore.readExact(scopeForWindows([{startSeconds:4,durationSeconds:1},window],'tuning'),[sample],candidate.metricBasis,'isolated',undefined,()=>command)).measurements).toEqual([])
    // Pair the actual stored physical receipts; no new native probe or cost is invented.
    const {sameTuningWindowBinding}=await import('@main/services/transcoding/SamplePanelResponse')
    const {finitePanelBounds,isFinitePanelBounds}=await import('@main/services/transcoding/MeasuredSamplePlan')
    const {createNestedFidelityProgression,selectRecommendationAction,summarizeMeasuredActionDomain}=await import('@main/services/OptimStreamRecommendationSet.mjs')
    const otherSample={...sample,quality:sample.quality+1,outputBytes:120,vmafScores:[98,100],structuralVmafScores:[98,100]}
    const otherCommand=[...command,'-cq','19']
    const other=createTuningWindowReceiptAuthority({sourceKey:binding.sourceKey,windows:[window],slots:[2],scopeForWindows,
      timingMode:'isolated',observationStore:reopened,sourceUnchanged:async()=>unchanged})
    const otherSaved=await other.record({...receipt,sample:otherSample},otherCommand)
    expect((await other.read(binding,otherSample,candidate.metricBasis,otherCommand))?.sample.samplePath).toBe('')
    const candidateWindows=[{startSeconds:0,durationSeconds:1},{startSeconds:7,durationSeconds:1},window]
    const geometry={candidateWindows,selected:[2],windows:[window],complete:true}
    const row=(value:typeof saved.sample)=>({...candidate,quality:value.quality,outputBytes:value.outputBytes,
      sampledDurationSeconds:value.sampledDurationSeconds,encodingDurationMs:value.encodingDurationMs,
      sampleResponseFingerprint:samplePanelResponseFingerprint([reindexMeasuredWindowSample(value,0)],candidate.metricBasis.model),
      stratifiedPanelEvidence:summarizeStratifiedPanel([value],[1/3],geometry)})
    const rows=[row(saved.sample),row(otherSaved.sample)]
    const panel={identity:'frozen-plan',sourceKey:binding.sourceKey,candidateWindows,
      strata:[{selected:2,revealOrder:[2,1,0]}],sameBinding:sameTuningWindowBinding,validBounds:isFinitePanelBounds,bounds:finitePanelBounds,
      sameBase:(origin:typeof rows[number],samples:typeof saved.sample[])=>samplePanelResponseFingerprint(samples.map((value,index)=>reindexMeasuredWindowSample(value,index)),candidate.metricBasis.model)===origin.sampleResponseFingerprint}
    const progression=createNestedFidelityProgression({candidateKey:candidateEncodingKey,baseWindows:[window],baseScope:'base',
      frozenPanel:panel,planNext:async()=>[]})
    expect(progression.recordFrozenPrefix(rows[0],before.summary(),42)).toBe(true)
    expect(progression.recordFrozenPrefix(rows[1],other.summary(),undefined)).toBe(true)
    const options={sourceBytes:1500,durationSeconds:10,retainedBytesPerSecond:0,maximumVideoRate:110,
      candidateKey:candidateEncodingKey,comparable:isComparableOptimStreamObservation,qualityBasis:'symmetric-filtered'}
    const actions=progression.pairedFrozenSlots(rows,options,candidateFamilyKey)
    expect(actions).toHaveLength(1)
    expect(actions[0]).toMatchObject({slot:1,window:candidateWindows[1],observedSlots:[2],status:'unresolved',
      reason:'missing-compatible-frozen-slot-value-and-cost',pairedBounds:{statisticalCoverage:false}})
    expect(actions[0].costSeconds).toBeUndefined()
    expect(actions[0].gainPerSecond).toBeUndefined()
    expect(selectRecommendationAction({refinements:actions,remainingSeconds:100})).toBeUndefined()
    expect(summarizeMeasuredActionDomain('fidelity',actions.map((a:{key:string})=>a.key),actions)).toMatchObject({complete:false,pending:1,priced:0})
    expect(progression.project(rows)).toEqual(rows) // no adaptive IPW / promotion
    expect(finitePanelBounds([saved.sample],geometry)).toEqual(rows[0].stratifiedPanelEvidence?.finitePanelBounds)
    const incomplete=createNestedFidelityProgression({candidateKey:candidateEncodingKey,baseWindows:[window],baseScope:'base',frozenPanel:panel,planNext:async()=>[]})
    expect(incomplete.recordFrozenPrefix(rows[0],{...before.summary(),bindings:[{...binding,slot:1}]},42)).toBe(false)
    const unverified=incomplete.pairedFrozenSlots(rows,options,candidateFamilyKey)[0]
    expect(unverified).toMatchObject({slot:1,plannedPrefixSlots:[2],reason:'unverified-frozen-slot-prefix'})
    expect(unverified.observedSlots).toBeUndefined()
    expect(unverified.pairedBounds).toBeUndefined()
    // Exercise the shared paired action lifecycle against the real reopened
    // SQLite receipt authority. The fixture publishes synthetic strict rows,
    // not native media or a claimed measured quality improvement.
    const revealBinding={...binding,slot:1,startSeconds:7}
    const revealIdentity=scopeForWindows([candidateWindows[1]],'tuning-window-v1')
    const finalBinding={...binding,slot:0,startSeconds:0}
    const finalIdentity=scopeForWindows([candidateWindows[0]],'tuning-window-v1')
    const byKey=new Map([[candidateEncodingKey(rows[0]),{sample:saved.sample,command}],
      [candidateEncodingKey(rows[1]),{sample:otherSaved.sample,command:otherCommand}]])
    const readReceipt=async(key:string,slot:number)=>{
      const point=byKey.get(key)!
      return restartStore.readTuningWindow(slot===2?identity:slot===1?revealIdentity:finalIdentity,slot===2?binding:slot===1?revealBinding:finalBinding,
        point.sample,candidate.metricBasis,'isolated',point.command)
    }
    const writes:string[]=[]
    let remaining=2
    const writeReceipt=async(key:string,slot:number)=>{
      expect(slot).toBe(1);writes.push(key);remaining-=1.5
      const point=byKey.get(key)!
      return restartStore.recordTuningWindow(revealIdentity,{...receipt,binding:revealBinding,
        sample:{...point.sample,sampleIndex:1}},'isolated',point.command)
    }
    const priced=await progression.priceFrozenPair(actions[0],readReceipt,()=>1)
    expect(priced).toMatchObject({kind:'frozen-slot-pair',costSeconds:2,pairSupport:0})
    expect(priced.gainPerSecond).toBeUndefined()
    expect(selectRecommendationAction({cold:[priced],remainingSeconds:1.9})).toBeUndefined()
    expect(selectRecommendationAction({cold:[priced],remainingSeconds:2})).toBeUndefined()
    expect(await progression.executeFrozenPair(priced,readReceipt,writeReceipt,()=>remaining)).toBe(false)
    expect(writes).toEqual([actions[0].candidates[0]])
    expect(await readReceipt(writes[0],1)).toBeDefined()
    expect(progression.pairedFrozenSlots(rows,options,candidateFamilyKey)[0].observedSlots).toEqual([2])
    const restarted=createNestedFidelityProgression({candidateKey:candidateEncodingKey,baseWindows:[window],baseScope:'base',
      frozenPanel:panel,planNext:async()=>[]})
    expect(restarted.recordFrozenPrefix(rows[0],before.summary(),42)).toBe(true)
    expect(restarted.recordFrozenPrefix(rows[1],other.summary(),42)).toBe(true)
    const resumedAction=await restarted.priceFrozenPair(restarted.pairedFrozenSlots(rows,options,candidateFamilyKey)[0],readReceipt,()=>1)
    expect(resumedAction).toMatchObject({costSeconds:1,pairSupport:1,missing:[{key:actions[0].candidates[1],costSeconds:1}]})
    remaining=1.1
    expect(await restarted.executeFrozenPair(resumedAction,readReceipt,writeReceipt,()=>remaining)).toBe(true)
    expect(writes).toEqual(actions[0].candidates)
    expect((await restartStore.read(revealIdentity))).toHaveLength(2)
    const nextAction=restarted.pairedFrozenSlots(rows,options,candidateFamilyKey)[0]
    expect(nextAction).toMatchObject({slot:0,observedSlots:[2,1],pairedBounds:{statisticalCoverage:false}})
    const beforeWidth=actions[0].pairedBounds.primary.mean[1]-actions[0].pairedBounds.primary.mean[0]
    const afterWidth=nextAction.pairedBounds.primary.mean[1]-nextAction.pairedBounds.primary.mean[0]
    expect(afterWidth).toBeLessThan(beforeWidth)
    // A candidate that produced no strict receipt remains unresolved and
    // is not selected again in the same run; no pretend completed side.
    const failedAction=await restarted.priceFrozenPair(nextAction,readReceipt,()=>1)
    const failedWrites:string[]=[]
    expect(await restarted.executeFrozenPair(failedAction,readReceipt,async(key:string)=>{failedWrites.push(key);return undefined},()=>10)).toBe(false)
    expect(failedWrites).toEqual([nextAction.candidates[0]])
    const failed=restarted.pairedFrozenSlots(rows,options,candidateFamilyKey)[0]
    expect(failed).toMatchObject({slot:0,reason:'failed-frozen-slot-receipt',observedSlots:[2,1]})
    expect((await restarted.priceFrozenPair(failed,readReceipt,()=>1)).costSeconds).toBeUndefined()
    expect((await restartStore.read(finalIdentity))).toEqual([])
    expect(restarted.project(rows)).toEqual(rows)
    expect((await restartStore.readExact(revealIdentity,[sample],candidate.metricBasis,'isolated',undefined,()=>command)).measurements).toEqual([])
    expect(isSampledSavingsImpossible(saved.sample.outputBytes+fresh.outputBytes,2,80)).toBe(false)
    expect(isSampledSavingsImpossible(saved.sample.outputBytes+fresh.outputBytes,2,79)).toBe(true)
  })
  it('imports valid historical evidence once without relying on the old JSON afterward', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-observations-'))
    const store = createOptimStreamObservationStore(directory, { maxBytes: 4096 })
    const file = path.join(directory, `observations-${identity}.json`)
    await writeFile(file, '{not-json')
    await expect(store.read(identity)).rejects.toThrow('Could not load existing OptimStream observations')
    await expect(store.upsert(identity, observation)).rejects.toThrow('Could not load existing OptimStream observations')
    await writeFile(file, JSON.stringify({ version: 1, identity, observations: [observation] }))
    expect(await store.read(identity)).toEqual([observation])
    await writeFile(file, '{not-json')
    expect(await store.read(identity)).toEqual([observation])
    const updated = { ...observation, probeWallMs: 55 }
    await store.upsert(identity, updated)
    expect(await store.read(identity)).toEqual([updated])
  })

  it('writes atomically and bounds the number of observations', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-observations-'))
    const store = createOptimStreamObservationStore(directory, { maxEntries: 1 })
    const second = { ...observation, candidate: { ...candidate, quality: 20 } }
    await store.upsert(identity, observation)
    await store.upsert(identity, second)
    expect((await store.read(identity))?.map(item => item.candidate.quality)).toEqual([20])
  })
  it('retains the exact UTF-8 suffix at the configured byte boundary', async () => {
    const rows = Array.from({ length: 4 }, (_, index) => ({ ...observation,
      candidate: { ...candidate, quality: 18 + index, gpuId: 'gpu-測定' } }))
    const suffix = rows.slice(-3)
    const size = Buffer.byteLength(JSON.stringify({ version: 1, identity, observations: suffix }) + '\n', 'utf8')
    for (const [maximum, expected] of [[size, suffix], [size - 1, rows.slice(-2)]] as const) {
      const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-byte-boundary-'))
      const store = createOptimStreamObservationStore(directory, { maxBytes: maximum })
      await store.upsertMany(identity, rows)
      expect(await store.read(identity)).toEqual(expected)
      expect(await createOptimStreamObservationStore(directory).read(identity)).toEqual(expected)
    }
  })

  it('does not overwrite a current observation when importing a stale prior', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-import-'))
    const store = createOptimStreamObservationStore(directory)
    await writeFile(path.join(directory, 'observations-' + identity + '.json'), JSON.stringify({ version: 1, identity, observations: [observation] }))
    await Promise.all([store.read(identity), store.upsert(identity, { ...observation, probeWallMs: 55 })])
    expect(await store.read(identity)).toEqual([{ ...observation, probeWallMs: 55 }])
  })

  it('preserves all independent concurrent candidate observations', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-observations-'))
    const stores = Array.from({ length: 10 }, () => createOptimStreamObservationStore(directory))
    await Promise.all(stores.map((store, quality) => store.upsert(identity, {
      ...observation, candidate: { ...candidate, quality },
    })))
    const entries = await stores[0].read(identity)
    expect(entries.map(item => item.candidate.quality).sort((a, b) => a - b)).toEqual(stores.map((_, i) => i))
  })

  it('keeps distinct evidence written by two processes to the same identity', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-processes-'))
    // Each process loads and uses the actual store and its own native SQLite connection.
    const program = `
      import { createServer } from 'vite'
      import { buildAliases } from './buildAliases.mts'
      const [directory, identity, data, first] = process.argv.slice(1)
      const vite = await createServer({ configFile: false, resolve: { alias: buildAliases },
        server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
      try {
        const { createOptimStreamObservationStore } = await vite.ssrLoadModule('/src/main/services/transcoding/OptimStreamObservationStore.ts')
        const store = createOptimStreamObservationStore(directory)
        const base = JSON.parse(data)
        for (let i = 0; i < 10; i++) {
          await store.upsert(identity, { ...base, candidate: { ...base.candidate, quality: Number(first) + i } })
        }
      } finally { await vite.close() }
    `
    const run = promisify(execFile)
    await Promise.all([0, 10].map(first => run(process.execPath,
      ['--input-type=module', '-e', program, directory, identity, JSON.stringify(observation), String(first)],
      { windowsHide: true })))
    const result = await createOptimStreamObservationStore(directory).read(identity)
    expect(result.map(row => row.candidate.quality).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i))
  }, 15_000)

})


it('uses the same metric contract for measured and persisted observations', () => {
  const expected: OptimizationMetricBasis = candidate.metricBasis
  expect(sameOptimizationMetricContract(expected, { ...expected, colorEvidence: 'inferred', rangeEvidence: 'unknown' })).toBe(true)
  expect(sameOptimizationMetricContract(expected, { ...expected, qualityContract: 'calibrated' })).toBe(false)
  expect(sameOptimizationMetricContract(expected, { ...expected, model: 'unknown' })).toBe(false)
  expect(sameOptimizationMetricContract(expected, undefined)).toBe(false)
})

it('retains exact parallel observations without using their cost as an isolated warm start', async () => {
  const store = createOptimStreamObservationStore(await mkdtemp(path.join(os.tmpdir(), 'optimstream-timing-')))
  const warmSource = { sourceSha256: identity, compatibility: 'f'.repeat(64), maximumVideoRate: 500 }
  const parallel = { ...observation, warmSource, timingMode: 'parallel-devices' as const }
  await store.upsert(identity, parallel)
  expect(await store.read(identity)).toEqual([parallel])
  expect(await store.readWarmStarts(warmSource)).toEqual([])
  const isolated = { ...parallel, timingMode: 'isolated' as const }
  await store.upsert(identity, isolated)
  expect(await store.read(identity)).toEqual([parallel, isolated])
  expect(await store.readWarmStarts(warmSource)).toHaveLength(1)
})

it('retains more than 256 distinct observations and distinguishes command identities', async () => {
  const store = createOptimStreamObservationStore(await mkdtemp(path.join(os.tmpdir(), 'optimstream-full-history-')))
  await store.upsertMany(identity, Array.from({ length: 260 }, (_, quality) => ({
    ...observation, candidate: { ...candidate, quality },
  })))
  await store.upsert(identity, { ...observation, candidate: { ...candidate, quality: 0 }, commandFingerprint: 'c'.repeat(64) })
  const rows = await store.read(identity)
  expect(rows).toHaveLength(261)
  expect(rows.filter(row => row.candidate.quality === 0)).toHaveLength(2)
})

it('rolls back a batch with invalid evidence', async () => {
  const store = createOptimStreamObservationStore(await mkdtemp(path.join(os.tmpdir(), 'optimstream-batch-')))
  await store.upsert(identity, observation)
  await expect(store.upsertMany(identity, [
    { ...observation, candidate: { ...candidate, quality: 20 } },
    { ...observation, probeWallMs: 0 },
  ])).rejects.toThrow('Invalid or oversized')
  expect(await store.read(identity)).toEqual([observation])
})


it('fills warm-start and transfer limits with distinct admitted coordinates rather than duplicate receipts', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-distinct-priors-'))
  const store = createOptimStreamObservationStore(directory, { maxEntries: 2 })
  const source = { sourceSha256: 'b'.repeat(64), compatibility: 'f'.repeat(64), maximumVideoRate: 500 }
  const target = { ...source, sourceSha256: 'c'.repeat(64) }
  const put = (key: string, quality: number, vmafP5: number) => store.upsert(key.repeat(64), {
    ...observation, warmSource: source, candidate: { ...candidate, quality, vmafP5 },
  })
  await put('1', 20, 92)
  await put('2', 18, 96)
  await put('3', 18, 97)
  const warm = await store.readWarmStarts(target)
  expect(warm).toHaveLength(2)
  const scored = await store.readTransferObservations(target)
  expect(scored.map(row => row.point.quality)).toEqual([18, 20])
  expect(scored[0].p5).toBe(97)
  const reject = (key: string, quality: number) => store.upsertSizeRejection(key.repeat(64), source,
    { ...candidate, quality, prefixOutputBytes: 2400, plannedSampleDurationSeconds: 3 })
  await reject('4', 18) // scored evidence takes precedence
  await reject('5', 22)
  await reject('6', 22)
  await reject('7', 24)
  const rows = await store.readTransferObservations(target)
  expect(rows.filter(row => row.censored).map(row => row.point.quality)).toEqual([22, 24])
})

it('transfers scored and censored size observations without current-title leakage or invented quality', async () => {
  const store = createOptimStreamObservationStore(await mkdtemp(path.join(os.tmpdir(), 'optimstream-transfer-')))
  const compatibility = 'f'.repeat(64)
  const source = (id: string) => ({ sourceSha256: id.repeat(64), compatibility, maximumVideoRate: 500 })
  await store.upsert('1'.repeat(64), { ...observation, warmSource: source('a'), candidate: { ...candidate, outputBytes: 1200 } })
  await store.upsertSizeRejection('2'.repeat(64), source('b'), { ...candidate, quality: 8, prefixOutputBytes: 2400, plannedSampleDurationSeconds: 3 })
  await store.upsert('3'.repeat(64), { ...observation, warmSource: source('c') })
  const rows = await store.readTransferObservations(source('c'))
  expect(rows.map(row => row.rateRatio).sort()).toEqual([.8, 1.6])
  expect(rows.find(row => row.censored)).toMatchObject({ censored: true, rateRatio: 1.6 })
  expect(rows.find(row => row.censored)?.p5).toBeUndefined()
  expect(rows.find(row => row.censored)?.encodeSecondsPerSampleSecond).toBeUndefined()
  expect(rows.find(row => !row.censored)?.p5).toBe(candidate.vmafP5)
  expect(rows.find(row => !row.censored)?.encodeSecondsPerSampleSecond)
    .toBe(candidate.encodingDurationMs! / 1000 / candidate.sampledDurationSeconds)
  expect(rows.every(row => row.sourceSha256 !== source('c').sourceSha256)).toBe(true)
})

it.each([0, 1])('preserves unqualified legacy observations during schema %i migration and permits new probes', async version => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-legacy-metadata-'))
  const store = createOptimStreamObservationStore(directory)
  await store.upsert(identity, observation)
  const db = new Database(path.join(directory, 'optimstream-observations.sqlite3'))
  const { colorEvidence: _colorEvidence, rangeEvidence: _rangeEvidence, ...oldBasis } = candidate.metricBasis
  const legacy = JSON.stringify({ ...observation, candidate: { ...candidate, metricBasis: oldBasis } })
  const legacyIdentity = 'd'.repeat(64)
  db.prepare('INSERT INTO observations (identity, candidate_key, payload) VALUES (?, ?, ?)')
    .run(legacyIdentity, 'historic-key', legacy)
  db.pragma('user_version = ' + version)
  db.close()
  // Even when an old JSON file exists, archived identities are not reimported.
  await writeFile(path.join(directory, 'observations-' + legacyIdentity + '.json'), '{legacy bytes}')
  expect(await store.read(legacyIdentity)).toEqual([])
  expect(await store.read(identity)).toEqual([observation])
  expect(await store.archivedObservationCount()).toBe(1)
  await store.upsert(legacyIdentity, observation)
  expect(await store.read(legacyIdentity)).toEqual([observation])
  const reopened = new Database(path.join(directory, 'optimstream-observations.sqlite3'))
  expect(reopened.prepare('SELECT identity, candidate_key, payload, reason FROM archived_observations').all())
    .toEqual([{ identity: legacyIdentity, candidate_key: 'historic-key', payload: legacy,
      reason: 'legacy-missing-color-range-evidence' }])
  expect(reopened.pragma('user_version', { simple: true })).toBe(4)
  reopened.close()
})

it('installs a versioned observation schema once and indexes same-source lookups', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-schema-reuse-'))
  const exec = vi.spyOn(Database.prototype, 'exec')
  try {
    const source = { sourceSha256: 'b'.repeat(64), compatibility: 'f'.repeat(64), maximumVideoRate: 500 }
    const store = createOptimStreamObservationStore(directory)
    await store.upsert(identity, { ...observation, warmSource: source })
    exec.mockClear()
    await store.read(identity)
    await store.readSameSourceWarmStarts(source, 500)
    await createOptimStreamObservationStore(directory).read(identity)
    expect(exec.mock.calls.filter(([sql]) => /CREATE TABLE|CREATE INDEX|ALTER TABLE/i.test(sql))).toHaveLength(0)
    const db = new Database(path.join(directory, 'optimstream-observations.sqlite3'))
    try {
      expect(db.pragma('user_version', { simple: true })).toBe(4)
      for (const table of ['observations', 'archived_observations']) {
        const rows = db.prepare("EXPLAIN QUERY PLAN SELECT payload FROM " + table + " WHERE json_extract(payload, '$.warmSource.sourceSha256') = ?").all(source.sourceSha256)
        expect(JSON.stringify(rows)).toMatch(/SEARCH .* USING INDEX/)
      }
      // Reopen a v2 database: install the new indexes without losing observations.
      db.exec('DROP INDEX observations_warm_source; DROP INDEX archived_observations_warm_source; DROP INDEX archived_observations_by_identity')
      db.pragma('user_version = 2')
    } finally { db.close() }
    expect(await createOptimStreamObservationStore(directory).read(identity)).toHaveLength(1)
    const reopened = new Database(path.join(directory, 'optimstream-observations.sqlite3'))
    try { expect(reopened.pragma('user_version', { simple: true })).toBe(4) } finally { reopened.close() }
  } finally { exec.mockRestore() }
})

it('reads same-title parameters across compatible historical profiles without accepting obsolete scores as current evidence', async () => {
  const old = await mkdtemp(path.join(os.tmpdir(), 'optimstream-old-profile-'))
  const current = await mkdtemp(path.join(os.tmpdir(), 'optimstream-current-profile-'))
  const source = { sourceSha256: 'b'.repeat(64), compatibility: 'f'.repeat(64), maximumVideoRate: 500 }
  const historic = createOptimStreamObservationStore(old)
  await historic.upsert(identity, { ...observation, warmSource: source, candidate: { ...candidate, quality: 31.5 } })
  await historic.upsert('d'.repeat(64), { ...observation, warmSource: { ...source, compatibility: 'a'.repeat(64) }, candidate: { ...candidate, quality: 1 } })
  const store = createOptimStreamObservationStore(current, {}, old)
  const suggestions = await store.readSameSourceWarmStarts(source, 500)
  const { candidateEncodingKey } = await import('@main/services/MeasuredOptimizationPolicy')
  expect(suggestions).toEqual([{ candidateKey: candidateEncodingKey({ ...candidate, quality: 31.5 }),
    probeWallMs: observation.probeWallMs, sameSource: true }])
  expect(await store.read(identity)).toHaveLength(1)
  expect(await store.readSameSourceWarmStarts({ ...source, sourceSha256: 'e'.repeat(64) }, 500)).toEqual([])
  expect(await store.readSameSourceWarmStarts(source, 300)).toEqual([])
  expect(await createOptimStreamObservationStore(current, {}, old).read(identity)).toHaveLength(1)
  expect(await historic.read(identity)).toHaveLength(1)
})

it('ranks same-source warm starts by the winning stored receipt and preserves exact ties', async () => {
  const store = createOptimStreamObservationStore(await mkdtemp(path.join(os.tmpdir(), 'optimstream-same-source-ranking-')))
  const source = { sourceSha256: 'b'.repeat(64), compatibility: 'f'.repeat(64), maximumVideoRate: 500 }
  const put = (key: string, quality: number, vmafP5: number, probeWallMs = 42, outputBytes = 1234) => store.upsert(key.repeat(64), {
    ...observation, warmSource: source, probeWallMs, candidate: { ...candidate, quality, vmafP5, outputBytes },
  })
  await put('1', 18, 92)
  await put('2', 19, 96)
  await put('3', 18, 96) // replaces the first receipt, ties the earlier quality 19
  await put('4', 20, 97, 42, 1800) // exceeds the source/current rate cap
  await put('5', 21, 96, 50) // equal quality and rate, slower probe
  await put('6', 19, 95, 10) // worse quality cannot displace the best receipt
  const { candidateEncodingKey } = await import('@main/services/MeasuredOptimizationPolicy')
  expect(await store.readSameSourceWarmStarts(source, 500)).toEqual([19, 18, 21].map(quality => ({
    candidateKey: candidateEncodingKey({ ...candidate, quality }), probeWallMs: quality === 21 ? 50 : 42, sameSource: true,
  })))
})


it('applies the same censored-size numeric contract to writes and persisted transfer receipts', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-censored-contract-'))
  const store = createOptimStreamObservationStore(directory)
  const source = { sourceSha256: 'b'.repeat(64), compatibility: 'f'.repeat(64), maximumVideoRate: 500 }
  const current = { ...source, sourceSha256: 'c'.repeat(64) }
  const bound = { ...candidate, prefixOutputBytes: 2400, plannedSampleDurationSeconds: 3 }
  await store.upsertSizeRejection(identity, source, bound)
  expect(await store.readTransferObservations(current)).toMatchObject([{ censored: true, rateRatio: 1.6 }])
  for (const invalid of [
    { ...bound, prefixOutputBytes: 2400.5 },
    { ...bound, prefixOutputBytes: 1500 },
    { ...bound, plannedSampleDurationSeconds: -3 },
    { ...bound, plannedSampleDurationSeconds: Number.MIN_VALUE },
  ]) {
    await expect(store.upsertSizeRejection(identity, source, invalid)).rejects.toThrow('Invalid OptimStream censored size receipt')
    const db = new Database(path.join(directory, 'optimstream-observations.sqlite3'))
    try {
      db.prepare('UPDATE size_rejections SET payload = ? WHERE identity = ?')
        .run(JSON.stringify({ source, bound: invalid, timingMode: 'isolated' }), identity)
    } finally { db.close() }
    await expect(store.readTransferObservations(current)).rejects.toThrow('Invalid OptimStream censored size receipt')
  }
})


it('validates indexed censored receipts on transfer and profile import without altering the original database', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-indexed-receipts-'))
  const previous = path.join(directory, 'previous')
  const current = path.join(directory, 'current')
  const source = { sourceSha256: 'b'.repeat(64), compatibility: 'f'.repeat(64), maximumVideoRate: 500 }
  const target = { ...source, sourceSha256: 'c'.repeat(64) }
  const bound = { ...candidate, prefixOutputBytes: 2400, plannedSampleDurationSeconds: 3 }
  const store = createOptimStreamObservationStore(previous)
  const filename = path.join(previous, 'optimstream-observations.sqlite3')
  await store.upsertSizeRejection(identity, source, bound)
  const imported = createOptimStreamObservationStore(current, {}, previous)
  expect(await imported.readTransferObservations(target)).toMatchObject([{ censored: true, rateRatio: 1.6 }])
  await expect(store.upsertSizeRejection(identity, source, bound, 'unknown' as never)).rejects.toThrow('Invalid OptimStream censored size receipt')
  const changed = JSON.stringify({ source: target, bound, timingMode: 'isolated' })
  const db = new Database(filename)
  try {
    db.prepare('UPDATE size_rejections SET payload = ? WHERE identity = ?').run(changed, identity)
  } finally { db.close() }
  await expect(store.readTransferObservations(target)).rejects.toThrow('differs from its payload')
  await expect(createOptimStreamObservationStore(path.join(directory, 'other'), {}, previous)
    .readTransferObservations(target)).rejects.toThrow('differs from its payload')
  const original = new Database(filename, { readonly: true })
  try {
    expect(original.prepare('SELECT payload FROM size_rejections WHERE identity = ?').get(identity)).toEqual({ payload: changed })
  } finally { original.close() }
})


it('shares measured observation admission and removes run-local paths before persistence', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-measured-admission-'))
  const store = createOptimStreamObservationStore(directory)
  const command = ['-c:v', 'hevc_nvenc', '<output>']
  const { optimStreamCommandFingerprint } = await import('@main/services/transcoding/OptimStreamSourceIdentity.mjs')
  const measured = { ...candidate, samplePaths: ['private-sample.mkv'] }
  for (const row of [
    { ...measured, incompleteMeasurement: true },
    { ...measured, playbackBlockers: ['incompatible'] },
    { ...measured, metricBasis: undefined },
  ]) {
    expect(await store.upsertMeasured(identity, row, { probeWallMs: 42 }, () => {
      throw new Error('Rejected evidence must not construct a command')
    })).toBe(false)
  }
  expect(await store.read(identity)).toEqual([])
  expect(await store.upsertMeasured(identity, measured, { probeWallMs: 42, timingMode: 'desktop-review' }, () => command)).toBe(true)
  expect(await store.read(identity)).toEqual([{ candidate, probeWallMs: 42, timingMode: 'desktop-review', commandFingerprint: optimStreamCommandFingerprint(command) }])
})

it('persists compact ranking evidence without raw noise vectors or recursive finalist reports', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-compact-observation-'))
  const store = createOptimStreamObservationStore(directory)
  const command = ['-c:v', 'hevc_nvenc']
  const measured = {
    ...candidate,
    grainDiagnostics: [{
      sampleIndex: 0,
      source: { status: 'measured' as const, sourceRemoved: { frames: 24, bitDepth: 8 as const, normalizedRms: { y: 1, u: 2, v: 3 } }, nativeNoise: { version: 3 } as never },
      structural: { frames: 24, vmafMean: 95, vmafP5: 90, cambiMean: 1 },
      acceptanceEvaluated: false as const,
    }],
    finalistValidation: { plan: {} as never, measurement: candidate },
  }
  expect(await store.upsertMeasured(identity, measured, { probeWallMs: 42 }, () => command)).toBe(true)
  const [stored] = await store.read(identity)
  expect(stored.candidate).not.toHaveProperty('finalistValidation')
  expect(stored.candidate.grainDiagnostics?.[0]).toEqual({
    sampleIndex: 0,
    source: { status: 'measured', sourceRemoved: measured.grainDiagnostics[0].source.sourceRemoved },
    structural: measured.grainDiagnostics[0].structural,
    acceptanceEvaluated: false,
  })
})

it('reuses exact censored observations only with command-bound evidence and the same scope', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-exact-size-'))
  const store = createOptimStreamObservationStore(directory)
  const source = { sourceSha256: 'b'.repeat(64), compatibility: 'c'.repeat(64), maximumVideoRate: 500 }
  const bound = { ...candidate, prefixOutputBytes: 2400, plannedSampleDurationSeconds: 3 }
  const { optimStreamObservationMatches } = await import('@main/services/transcoding/OptimStreamSourceIdentity.mjs')
  await store.upsertSizeRejection(identity, source, bound)
  expect(await store.readSizeRejections(identity)).toEqual([])
  const command = ['-c:v', 'hevc_nvenc', '-cq', '18']
  await store.upsertSizeRejection(identity, source, bound, 'isolated', command)
  const rows = await store.readSizeRejections(identity)
  expect(rows).toHaveLength(1)
  expect(rows[0].bound).toEqual(bound)
  expect(optimStreamObservationMatches(rows[0].commandFingerprint, command)).toBe(true)
  expect(optimStreamObservationMatches(rows[0].commandFingerprint, [...command, '-preset', 'p7'])).toBe(false)
  expect(await store.readSizeRejections('d'.repeat(64))).toEqual([])
})

it('admits native configured-scorer observations across titles only within the same scorer fingerprint', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-scorer-transfer-'))
  const store = createOptimStreamObservationStore(directory)
  const video = { index: 0, codec: 'h264', width: 1920, height: 1080, frameRate: 24, bitDepth: 10 }
  const source = (key: string, scorer: string) => optimStreamWarmSource(key, video,
    [1, 'capabilities', scorer, candidate.metricBasis, '.mkv'], 500)!
  const cuda = optimStreamMeasurementKey(['ffmpeg', 'vmafx-cuda', 'same-build'])
  const cpu = optimStreamMeasurementKey(['ffmpeg', 'libvmaf-cpu'])
  const donor = 'b'.repeat(64), otherDonor = 'c'.repeat(64), current = 'd'.repeat(64)
  const command = () => ['-c:v', 'hevc_nvenc']
  for (const [scope, key, scorer] of [[identity, donor, cuda], ['e'.repeat(64), otherDonor, cpu],
    ['f'.repeat(64), current, cuda]]) {
    await store.upsertMeasured(scope, candidate, { probeWallMs: 42, timingMode: 'isolated', warmSource: source(key, scorer) }, command)
  }
  const cudaPrior = await store.readTransferObservations(source(current, cuda))
  expect(cudaPrior.map(row => row.sourceSha256)).toEqual([donor])
  expect(cudaPrior[0].mean).toBe(candidate.vmafMean)
  expect((await store.readTransferObservations(source(current, cpu))).map(row => row.sourceSha256)).toEqual([otherDonor])
  expect(await store.readTransferObservations(source(current, optimStreamMeasurementKey(['ffmpeg', 'vmafx-cuda', 'different-build'])))).toEqual([])
})

it('reuses remove-grain observations only across titles with the exact reference transform', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-grain-transfer-'))
  const store = createOptimStreamObservationStore(directory)
  const video = { index: 0, codec: 'h264', width: 1920, height: 1080, frameRate: 24, bitDepth: 10 }
  const source = (id: string, filter?: string) => optimStreamWarmSource(id.repeat(64), video,
    [MEASUREMENT_VERSION, 'capabilities', 'scorer', candidate.metricBasis, '.mkv',
      ...(filter ? ['remove', filter] : [])], 500)!
  const command = () => ['-c:v', 'hevc_nvenc']
  const donor = source('b', GRAIN_REMOVAL_FILTER), current = source('c', GRAIN_REMOVAL_FILTER)
  const preserve = source('d'), changed = source('e', GRAIN_REMOVAL_FILTER + ':percent=50')
  for (const [index, warmSource] of [donor, current, preserve, changed].entries()) {
    await store.upsertMeasured(String(index + 1).repeat(64), candidate,
      { probeWallMs: 42, timingMode: 'isolated', warmSource }, command)
  }
  const rows = await store.readTransferObservations(current, 'isolated', 450)
  expect(rows.map(row => row.sourceSha256)).toEqual([donor.sourceSha256])
  expect(await store.readTransferObservations(preserve)).toEqual([])
  expect(await store.readTransferObservations(changed)).toEqual([])
})

it('preserves optional source content and distinct structural quality in transfer receipts', async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-content-transfer-'))
  const store=createOptimStreamObservationStore(directory)
  const content={version:1 as const,contract:'panel',values:[.1,.2,.3,0,0,0]}
  const warmSource={sourceSha256:'b'.repeat(64),compatibility:'f'.repeat(64),maximumVideoRate:500,content}
  await store.upsert(identity,{...observation,warmSource,candidate:{...candidate,pooledStructuralVmaf:{frames:72,vmafMean:98,vmafP5:96}}})
  const rows=await store.readTransferObservations({...warmSource,sourceSha256:'c'.repeat(64)})
  expect(rows[0]).toMatchObject({sourceContent:content,p5:94,structuralP5:96,structuralMean:98})
})

it('stores one compatible marginal utility trajectory per title without replacing complete evidence with partial runs', async () => {
  const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-marginal-'))
  const store=createOptimStreamObservationStore(directory),scope='d'.repeat(64),sourceKey='b'.repeat(64)
  const receipt={phase:'recommendation-search' as const,before:.25,after:.5,costSeconds:2,gain:.25,gainPerSecond:.125}
  const complete={sourceKey,complete:true,receipts:[receipt]}
  expect(await store.upsertMarginalUtilityTrajectory(scope,complete)).toEqual({disposition:'inserted'})
  expect(await store.upsertMarginalUtilityTrajectory(scope,{...complete,complete:false,receipts:[receipt,receipt]})).toEqual({disposition:'unchanged'})
  expect(await store.readMarginalUtilityHistory(scope,'a'.repeat(64))).toEqual([complete])
  expect(await store.readMarginalUtilityHistory(scope,sourceKey)).toEqual([])
  expect(await store.readMarginalUtilityHistory('e'.repeat(64),'a'.repeat(64))).toEqual([])
  await expect(store.upsertMarginalUtilityTrajectory(scope,{...complete,receipts:[{...receipt,gain:1}]})).rejects.toThrow('Invalid')
})

it('accepts only exact immutable trajectory prefixes and preserves distinct sources', async () => {
  const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-marginal-prefix-'))
  const store=createOptimStreamObservationStore(directory), scope='d'.repeat(64), sourceKey='b'.repeat(64), other='c'.repeat(64)
  const first={phase:'quality-discovery' as const,before:0,after:.5,costSeconds:1,gain:.5,gainPerSecond:.5}
  const second={...first, before:.5, after:1}
  const partial={sourceKey,complete:false,receipts:[first]}
  expect(await store.upsertMarginalUtilityTrajectory(scope,partial)).toEqual({disposition:'inserted'})
  expect(await store.upsertMarginalUtilityTrajectory(scope,partial)).toEqual({disposition:'unchanged'})
  expect(await store.upsertMarginalUtilityTrajectory(scope,{...partial,receipts:[first,second]})).toEqual({disposition:'extended'})
  expect(await store.upsertMarginalUtilityTrajectory(scope,{...partial,complete:true,receipts:[first,second]})).toEqual({disposition:'finalized'})
  expect(await store.upsertMarginalUtilityTrajectory(scope,{...partial,complete:true,receipts:[first,second,first]})).toEqual({disposition:'unchanged'})
  expect(await store.upsertMarginalUtilityTrajectory(scope,{...partial,complete:false,receipts:[first]})).toEqual({disposition:'unchanged'})
  expect(await store.upsertMarginalUtilityTrajectory(scope,{...partial,receipts:[{...first,after:1,gain:1,gainPerSecond:1}]})).toEqual({disposition:'incompatible'})
  await store.upsertMarginalUtilityTrajectory(scope,{sourceKey:other,complete:false,receipts:[first]})
  expect((await store.readMarginalUtilityHistory(scope,'a'.repeat(64))).map(row=>row.sourceKey)).toEqual([sourceKey,other])
})


it('transfers encode effort separately from probe wall time only in the compatible timing mode', async () => {
  const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-transfer-effort-'))
  const store=createOptimStreamObservationStore(directory)
  const warmSource={sourceSha256:'b'.repeat(64),compatibility:'f'.repeat(64),maximumVideoRate:500}
  const current={...warmSource,sourceSha256:'c'.repeat(64)}
  await store.upsert(identity,{...observation,warmSource,dispatchWallMs:120,timingMode:'isolated'})
  await store.upsert(identity,{...observation,warmSource,candidate:{...candidate,quality:candidate.quality+1,encodingDurationMs:undefined},timingMode:'isolated'})
  const rows=await store.readTransferObservations(current,'isolated')
  expect(rows.find(row=>row.point.quality===candidate.quality)).toMatchObject({
    encodeSecondsPerSampleSecond:40/1000/candidate.sampledDurationSeconds,
    probeSecondsPerSampleSecond:120/1000/candidate.sampledDurationSeconds,
  })
  expect(rows.find(row=>row.point.quality===candidate.quality+1)?.encodeSecondsPerSampleSecond).toBeUndefined()
  expect(await store.readTransferObservations(current,'parallel-devices')).toEqual([])
})


it('preserves weighted tuning receipts and transfers only their actual projection', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-weighted-'))
  const store = createOptimStreamObservationStore(directory)
  const finitePanelBounds = { target:'declared-finite-panel-planned-duration' as const,status:'bounded' as const,statisticalCoverage:false as const,
    populationSlots:9,observedSlots:3,populationSeconds:9,observedSeconds:3,
    primary:{mean:[30,100] as const,p5:[0,98] as const},structural:{mean:[32,100] as const,p5:[0,99] as const},
    sampleBytesPerPlannedSecond:{lower:100,upper:null} }
  const panel = { target: 'declared-finite-panel' as const, statisticalCoverage: false as const,
    estimatedPopulationSeconds: 9, videoBytesPerSecond: 300, encodeSecondsPerSampleSecond: .4,
    vmafMean: 95, vmafP5: 91, cambiMean: 1, structural: {vmafMean: 98, vmafP5: 96}, finitePanelBounds }
  const weighted = {...candidate, stratifiedPanelEvidence:panel}
  const warmSource = {sourceSha256:'b'.repeat(64),compatibility:'f'.repeat(64),maximumVideoRate:500}
  const command = () => ['-c:v','hevc_nvenc']
  await store.upsertMeasured(identity, weighted, {probeWallMs:42,timingMode:'isolated',warmSource},command)
  await store.upsertMeasured(identity, {...candidate,quality:19,stratifiedPanelEvidence:null},
    {probeWallMs:42,timingMode:'isolated',warmSource},command)
  const exact = await store.readExact(identity,[weighted],candidate.metricBasis,'isolated',500,command)
  expect(exact.measurements[0].candidate.stratifiedPanelEvidence).toEqual(panel)
  const transfer = await store.readTransferObservations({...warmSource,sourceSha256:'c'.repeat(64)})
  expect(transfer).toHaveLength(1)
  expect(transfer[0]).toMatchObject({rateRatio:.6,mean:95,p5:91,structuralMean:98,structuralP5:96,encodeSecondsPerSampleSecond:.4})
  await expect(store.upsertMeasured(identity,{...weighted,stratifiedPanelEvidence:{...panel,videoBytesPerSecond:-1}},
    {probeWallMs:42},command)).rejects.toThrow('Invalid')
  await expect(store.upsertMeasured(identity,{...weighted,stratifiedPanelEvidence:{...panel,finitePanelBounds:{...finitePanelBounds,
    sampleBytesPerPlannedSecond:{lower:100,upper:300}}}},{probeWallMs:42},command)).rejects.toThrow('Invalid')
})


it('freezes one sampling plan atomically in the authoritative database',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-sampling-'))
  const first=createOptimStreamObservationStore(directory),second=createOptimStreamObservationStore(directory)
  expect(await first.readSamplingPlan(identity)).toBeUndefined()
  const plans=await Promise.all([first.recordSamplingPlan(identity,{draw:1}),second.recordSamplingPlan(identity,{draw:2})])
  expect(plans[0]).toEqual(plans[1])
  expect(await second.readSamplingPlan(identity)).toEqual(plans[0])
})


test('retains source packet accounting under one exact identity',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-packet-accounting-'))
  const store=createOptimStreamObservationStore(directory)
  const metrics={streamBytes:{0:700,1:200},streamDurationTicks:{0:1000},incompleteStreamIndexes:[2]}
  expect(await store.readSourcePacketMetrics(identity)).toBeUndefined()
  await store.recordSourcePacketMetrics(identity,metrics)
  expect(await store.readSourcePacketMetrics(identity)).toEqual(metrics)
  await expect(store.recordSourcePacketMetrics(identity,{streamBytes:{0:-1}})).rejects.toThrow('Invalid')
})


test('source-only packet metrics hit across scorers and miss on binary, source, or scan changes', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-packet-scope-'))
  const source = path.join(directory, 'source.mkv'), probe = path.join(directory, 'probe.exe')
  await writeFile(source, 'first source identity')
  await writeFile(probe, 'first probe identity')
  const version = 'ffprobe version fixture'
  const sourceIdentity = await resolveOptimStreamSourceIdentity(source)
  const probeIdentity = await resolveOptimStreamSourceIdentity(probe)
  const scan = { inputArgs: ['-protocol_whitelist', 'file'] }
  const cpu = { source: sourceIdentity.key, tool: { key: probeIdentity.key, version }, scan, scorer: 'cpu-vmaf-v1' }
  const cuda = { ...cpu, scorer: 'cuda-vmafx' }
  const packetKey = (job: typeof cpu) => sourcePacketMetricsCacheKey(job.source, job.tool, job.scan)
  const a = createOptimStreamObservationStore(directory), b = createOptimStreamObservationStore(directory)
  const metrics = { streamBytes: { 0: 700, 1: 200 }, streamDurationTicks: { 0: 1000 } }
  expect(await a.readSourcePacketMetrics(packetKey(cpu))).toBeUndefined()
  await a.recordSourcePacketMetrics(packetKey(cpu), metrics)
  expect(packetKey(cpu)).toEqual(packetKey(cuda))
  expect(packetKey(cpu)).toEqual(optimStreamMeasurementKey(['source-packet-accounting-v3',cpu.source,cpu.tool.key,cpu.tool.version,
    ['-v','error',...scan.inputArgs,'-show_entries','packet=stream_index,size,pts,duration,duration_time:packet_side_data=','-of','compact=p=1:nk=0'],null]))
  expect(await b.readSourcePacketMetrics(packetKey(cuda))).toEqual(metrics)
  const retainedKey=sourcePacketMetricsCacheKey(cuda.source,cuda.tool,{...scan,orderedRetainedStreamIndexes:[1]})
  const retained={...metrics,orderedRetainedPacketIdentities:{1:{version:1 as const,packetCount:2,bytes:200,
    contentSha256:'a'.repeat(64),sideDataSha256:'b'.repeat(64),unsupportedSideData:[]}}}
  await a.recordSourcePacketMetrics(retainedKey,retained)
  expect(await b.readSourcePacketMetrics(retainedKey)).toEqual(retained)
  await expect(a.recordSourcePacketMetrics(retainedKey,{...retained,orderedRetainedPacketIdentities:{1:{
    ...retained.orderedRetainedPacketIdentities[1],bytes:199}}})).rejects.toThrow(/Invalid source packet accounting/)

  const ac3Key=sourcePacketMetricsCacheKey(cuda.source,cuda.tool,{...scan,orderedRetainedStreamIndexes:[1],ac3HeaderStreamIndex:1})
  expect(ac3Key).not.toEqual(retainedKey)
  expect(await b.readSourcePacketMetrics(ac3Key)).toBeUndefined()
  const ac3={...retained,orderedRetainedPacketIdentities:{1:{...retained.orderedRetainedPacketIdentities[1],intrinsicAc3ServiceType:0}}}
  await a.recordSourcePacketMetrics(ac3Key,ac3)
  expect(await b.readSourcePacketMetrics(ac3Key)).toEqual(ac3)
  expect(await b.readSourcePacketMetrics(retainedKey)).toEqual(retained)
  await expect(a.recordSourcePacketMetrics(ac3Key,{...ac3,orderedRetainedPacketIdentities:{1:{
    ...ac3.orderedRetainedPacketIdentities[1],intrinsicAc3ServiceType:9}}})).rejects.toThrow(/Invalid source packet accounting/)
  expect(()=>sourcePacketMetricsCacheKey(cuda.source,cuda.tool,{...scan,orderedRetainedStreamIndexes:[1,2],ac3HeaderStreamIndex:1})).toThrow(/scope exactly one/)

  await writeFile(source, 'updated longer file source identity')
  await writeFile(probe, 'updated longer probe executable identity')
  const changedSource = await resolveOptimStreamSourceIdentity(source)
  const changedProbe = await resolveOptimStreamSourceIdentity(probe)
  const changedKeys = [
    sourcePacketMetricsCacheKey(changedSource.key, cuda.tool, scan),
    sourcePacketMetricsCacheKey(cuda.source, { ...cuda.tool, key: changedProbe.key }, scan),
    sourcePacketMetricsCacheKey(cuda.source, { ...cuda.tool, version: 'ffprobe version changed' }, scan),
    sourcePacketMetricsCacheKey(cuda.source, cuda.tool, { ...scan, inputArgs: ['-protocol_whitelist', 'file,crypto'] }),
    sourcePacketMetricsCacheKey(cuda.source, cuda.tool, { ...scan, videoStreamIndex: 'first' }),
    sourcePacketMetricsCacheKey(cuda.source, cuda.tool, { ...scan, videoStreamIndex: 0 }),
    sourcePacketMetricsCacheKey(cuda.source, cuda.tool, { ...scan, orderedVideoStreamIndex: 0 }),
    sourcePacketMetricsCacheKey(cuda.source, cuda.tool, { ...scan, orderedRetainedStreamIndexes: [2] }),
    optimStreamMeasurementKey(['source-packet-accounting-v1', cuda.source, 'old-scorer-fingerprint', probe, 1000, []]),
    optimStreamMeasurementKey(['source-packet-accounting-v2', cuda.source, cuda.tool.key, cuda.tool.version,
      ['-v','error',...scan.inputArgs,'-show_entries','packet=stream_index,size,pts,duration,duration_time:packet_side_data=','-of','compact=p=1:nk=0'],null]),
  ]
  for (const key of changedKeys) {
    expect(key).not.toEqual(packetKey(cpu))
    expect(await b.readSourcePacketMetrics(key)).toBeUndefined()
  }
})

it('keeps one frozen target mux evidence receipt in the canonical store',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-mux-projection-'))
  const a=createOptimStreamObservationStore(directory),b=createOptimStreamObservationStore(directory)
  expect(await a.readMuxProjection(identity)).toBeUndefined()
  const receipts=await Promise.all([a.recordMuxProjection(identity,[{draw:1}]),b.recordMuxProjection(identity,[{draw:2}])])
  expect(receipts[0]).toEqual(receipts[1])
  expect(await b.readMuxProjection(identity)).toEqual(receipts[0])
})


test('frozen training corpus filters priors before limits and fingerprints only admitted history',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-training-priors-'))
  const store=createOptimStreamObservationStore(directory)
  const a='b'.repeat(64),b='c'.repeat(64),current='d'.repeat(64),compatibility='e'.repeat(64)
  const warmSource={sourceSha256:a,compatibility,maximumVideoRate:500}
  const command=()=>['-c:v','hevc_nvenc']
  const empty=await store.trainingPriorFingerprint([a])
  await store.upsertMeasured(identity,candidate,{probeWallMs:42,timingMode:'isolated',warmSource},command)
  const frozen=await store.trainingPriorFingerprint([a])
  expect(frozen).not.toEqual(empty)
  await store.upsertMeasured('f'.repeat(64),candidate,{probeWallMs:42,timingMode:'isolated',warmSource:{...warmSource,sourceSha256:b}},command)
  expect(await store.trainingPriorFingerprint([a])).toEqual(frozen)
  const transfer=await store.readTransferObservations({...warmSource,sourceSha256:current},'isolated',500,[a])
  expect(transfer.map(row=>row.sourceSha256)).toEqual([a])
  expect(await store.readTransferObservations({...warmSource,sourceSha256:current},'isolated',500,[])).toEqual([])
  await expect(store.trainingPriorFingerprint([a,a])).rejects.toThrow('Duplicate')
})


it('persists exact scoped pair timings without conflating replicates or action kinds',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-batch-cost-'))
  const a=createOptimStreamObservationStore(directory),b=createOptimStreamObservationStore(directory)
  const receipt={kind:'probe' as const,keys:['a','b'],deviceIds:['gpu',null],elapsedMs:120,
    predictedMaxMs:100,individualPredictedMs:[100,80],scoreCapacity:1}
  const replicate='b'.repeat(64),other='c'.repeat(64)
  expect(await a.readConcurrentBatchCosts(identity)).toEqual([])
  await a.recordConcurrentBatchCost(identity,replicate,receipt)
  await b.recordConcurrentBatchCost(identity,replicate,receipt)
  await b.recordConcurrentBatchCost(identity,other,{...receipt,kind:'audit'})
  expect(await a.readConcurrentBatchCosts(identity)).toEqual([receipt,{...receipt,kind:'audit'}])
  expect(await a.readConcurrentBatchCosts('d'.repeat(64))).toEqual([])
  await expect(a.recordConcurrentBatchCost(identity,replicate,{...receipt,elapsedMs:130})).rejects.toThrow('Conflicting')
  await expect(a.recordConcurrentBatchCost(identity,'d'.repeat(64),{...receipt,keys:['a','a']})).rejects.toThrow('Invalid')
  await expect(a.recordConcurrentBatchCost(identity,'d'.repeat(64),{...receipt,predictedMaxMs:99})).rejects.toThrow('Invalid')
})


it('stores hidden full-file reference checkpoints separately from sample observations',async()=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-full-reference-'))
 const a=createOptimStreamObservationStore(directory),b=createOptimStreamObservationStore(directory)
 const row={actualOutputBytes:100,actualEncodeWallMs:20,streamsVerified:true}
 expect(await a.readFullFileReferenceCoordinate(identity)).toBeUndefined()
 expect(await a.recordFullFileReferenceCoordinate(identity,row)).toEqual(row)
 expect(await b.recordFullFileReferenceCoordinate(identity,{...row,actualEncodeWallMs:21})).toEqual(row)
 expect(await b.readFullFileReferenceCoordinate(identity)).toEqual(row)
 expect(await a.readFullFileReferenceCoordinate('b'.repeat(64))).toBeUndefined()
 const nomination='c'.repeat(64), source='d'.repeat(64)
 const pair={evidenceKind:'matched-context-sample-pair-v1',nominationFingerprint:nomination,contentSha256:source}
 expect(await a.readContextPairByNomination(nomination,source)).toBeUndefined()
 await a.recordFullFileReferenceCoordinate('e'.repeat(64),pair)
 expect(await b.readContextPairByNomination(nomination,source)).toEqual(pair)
 expect(await b.readContextPairByNomination(nomination,'a'.repeat(64))).toBeUndefined()
 await b.recordFullFileReferenceCoordinate('f'.repeat(64),pair)
 expect(await a.readContextPairByNomination(nomination,source)).toBeUndefined()
 const metric='8'.repeat(64), scorer='9'.repeat(64)
 const matched={evidenceKind:'matched-context-transition-v1',metricFingerprint:metric,scorerContextFingerprint:scorer,timingMode:'isolated'}
 await a.recordFullFileReferenceCoordinate('6'.repeat(64),{...matched,trialRole:'research-smoke'})
 await a.recordFullFileReferenceCoordinate('7'.repeat(64),matched)
 expect(await b.readMatchedContextShadowCorpus(metric,scorer)).toEqual([matched])
 expect(await b.readMatchedContextShadowCorpus(metric,'6'.repeat(64))).toEqual([])
})


it('activates one immutable calibration version per policy scope',async()=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-calibration-registry-'))
 const a=createOptimStreamObservationStore(directory),b=createOptimStreamObservationStore(directory)
 const one='b'.repeat(64),two='c'.repeat(64),other='d'.repeat(64)
 expect(await a.readActiveFullFileCalibration(identity)).toBeUndefined()
 await a.activateFullFileCalibration(identity,one,{version:1})
 expect(await b.readActiveFullFileCalibration(identity)).toEqual({version:1})
 await b.activateFullFileCalibration(identity,two,{version:2})
 expect(await a.readActiveFullFileCalibration(identity)).toEqual({version:2})
 expect(await b.readActiveFullFileCalibration(other)).toBeUndefined()
 await expect(b.activateFullFileCalibration(identity,one,{version:99})).rejects.toThrow('Conflicting')
 expect(await a.readActiveFullFileCalibration(identity)).toEqual({version:2})
 await a.activateFullFileCalibration(identity,one,{version:1})
 expect(await b.readActiveFullFileCalibration(identity)).toEqual({version:1})
})

it('resolves exactly one active calibrated output binding from the existing registry',async()=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-output-quality-registry-'))
 const store=createOptimStreamObservationStore(directory)
 const binding='e'.repeat(64), one='b'.repeat(64), two='c'.repeat(64), other='d'.repeat(64)
 const receipt={outputQualityPolicy:{binding},diagnostic:'first'}
 expect(await store.readActiveOutputQualityCalibration(binding)).toBeUndefined()
 await store.activateFullFileCalibration(identity,one,receipt)
 expect(await store.readActiveOutputQualityCalibration(binding)).toEqual(receipt)
 expect(await store.readActiveFullFileCalibrationByFingerprint(one)).toEqual(receipt)
 await expect(store.activateFullFileCalibration(other,two,{...receipt,diagnostic:'another scope'})).rejects.toThrow('already owns')
 await store.activateFullFileCalibration(identity,two,{...receipt,diagnostic:'replacement'})
 expect(await store.readActiveFullFileCalibrationByFingerprint(one)).toBeUndefined()
 expect(await store.readActiveOutputQualityCalibration(binding)).toMatchObject({diagnostic:'replacement'})
})

it('versions calibration cohorts without replacing holdouts or activating stale plans',async()=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-calibration-cohorts-'))
 const a=createOptimStreamObservationStore(directory),b=createOptimStreamObservationStore(directory)
 const key=(i:number)=>i.toString(16).padStart(64,'0')
 const plan=(i:number)=>({training:[key(i),key(i+1)],calibration:[key(i+2)],validation:[key(i+3)]})
 const report=(i:number,content=i)=>({sourceIdentity:{key:key(i)},jointReferenceTrajectory:{titles:[{fullFileEvidence:{contentSha256:key(content)}}]}})
 const first=await a.registerFullFileCalibrationPlan(identity,plan(1))
 expect(await b.registerFullFileCalibrationPlan(identity,plan(1))).toBe(first)
 await expect(b.registerFullFileCalibrationPlan(identity,plan(5))).rejects.toThrow('still collecting')
 await a.recordFullFileCalibrationTrajectory(identity,key(1),report(1),first)
 await expect(b.recordFullFileCalibrationTrajectory(identity,key(2),report(2,1),first)).rejects.toThrow('duplicates current cohort content')
 const conflicting=report(2)
 conflicting.jointReferenceTrajectory.titles.push(report(2,3).jointReferenceTrajectory.titles[0])
 await expect(b.recordFullFileCalibrationTrajectory(identity,key(2),conflicting,first)).rejects.toThrow('conflicting calibration trajectory')
 for(let i=2;i<=4;i++)await a.recordFullFileCalibrationTrajectory(identity,key(i),report(i),first)
 await a.rejectFullFileCalibrationPlan(identity,first)
 await expect(b.registerFullFileCalibrationPlan(identity,plan(3))).rejects.toThrow('reuses')
 const second=await b.registerFullFileCalibrationPlan(identity,plan(5))
 expect(second).not.toBe(first)
 await expect(a.activateFullFileCalibration(identity,key(20),{version:1},null,second)).rejects.toThrow('Incomplete')
 await expect(a.recordFullFileCalibrationTrajectory(identity,key(1),report(1),first)).rejects.toThrow('Stale')
 await expect(a.recordFullFileCalibrationTrajectory(identity,key(5),report(5,1),second)).rejects.toThrow('previous cohort content')
 for(let i=5;i<=8;i++)await a.recordFullFileCalibrationTrajectory(identity,key(i),report(i),second)
 await expect(a.activateFullFileCalibration(identity,key(20),{version:1},null,first)).rejects.toThrow('Stale')
 await a.activateFullFileCalibration(identity,key(20),{version:1},null,second)
 expect(await b.readFullFileCalibrationPlan(identity)).toMatchObject({planId:second,state:'installed'})
 const third=await b.registerFullFileCalibrationPlan(identity,plan(9))
 expect(await a.readFullFileCalibrationPlan(identity)).toMatchObject({planId:third,expectedActiveFingerprint:key(20)})
})

it('migrates existing frozen calibration plans and trajectory payloads in place',async()=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-calibration-migration-'))
 const db=new Database(path.join(directory,'optimstream-observations.sqlite3'))
 const sourceKey='b'.repeat(64),plan={training:[sourceKey],calibration:['c'.repeat(64)],validation:['d'.repeat(64)]}
 const report={sourceIdentity:{key:sourceKey},jointReferenceTrajectory:{titles:[{fullFileEvidence:{contentSha256:'e'.repeat(64)}}]}}
 try{
   db.exec(`CREATE TABLE full_file_calibration_plans (policy_scope TEXT PRIMARY KEY, payload TEXT NOT NULL, expected_active TEXT);
     CREATE TABLE full_file_calibration_trajectories (policy_scope TEXT NOT NULL, source_key TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(policy_scope,source_key));`)
   db.prepare('INSERT INTO full_file_calibration_plans VALUES (?,?,?)').run(identity,JSON.stringify(plan),null)
   db.prepare('INSERT INTO full_file_calibration_trajectories VALUES (?,?,?)').run(identity,sourceKey,JSON.stringify(report))
 }finally{db.close()}
 const store=createOptimStreamObservationStore(directory)
 const registration=await store.readFullFileCalibrationPlan(identity)
 expect(registration).toMatchObject({plan,state:'collecting',expectedActiveFingerprint:null})
 const retained=await store.recordFullFileCalibrationTrajectory(identity,sourceKey,{...report,changed:true},registration!.planId)
 expect(retained).toEqual([report])
 expect(await store.registerFullFileCalibrationPlan(identity,plan)).toBe(registration!.planId)
})

it('links output observations to immutable exact approvals despite working overwrite',async()=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-output-lineage-'))
 const store=createOptimStreamObservationStore(directory)
 const {candidateEncodingKey}=await import('@main/services/MeasuredOptimizationPolicy')
 const key=candidateEncodingKey(candidate)
 const audit={...candidate,sampleResponseFingerprint:'c'.repeat(64),vmafMean:96,vmafP5:93,qualityWindows:[{startSeconds:5,durationSeconds:1,frames:24,vmafMean:96,vmafP5:93,cambiMean:2}]}
 const baseAuditScope='d'.repeat(64),baseTuningScope='e'.repeat(64)
 const fingerprint=qualifiedObservationFingerprint(audit,candidate)
 const auditScope=approvedAuditScope(baseAuditScope,fingerprint,true)
 const tuningScope=approvedTuningScope(baseTuningScope,auditScope)
 const receipt={version:1,sourceKey:identity,measurementScope:baseTuningScope,auditScope,
   measurementVersion:MEASUREMENT_VERSION,searchVersion:OPTIMIZATION_SEARCH_VERSION,
   capabilityFingerprint:identity,measurementFingerprint:identity,commandFingerprint:identity,
   candidateKey:key,tuningResponseFingerprint:candidate.sampleResponseFingerprint,auditResponseFingerprint:audit.sampleResponseFingerprint,
   qualityProfile:'balanced',grainPolicy:'remove',outputContainer:'mkv',encoderPolicy:'software',
   samplePositions:[0.15],sampleDurationSeconds:1,auditPlan:{independent:true,positions:[0.55],
     windows:[{startSeconds:5,durationSeconds:1}],overlaps:[]},
   qualification:'audited-staging-recommendation',qualificationScope:baseAuditScope,qualificationObservationFingerprint:fingerprint}
 const exact={probeWallMs:42,timingMode:'isolated' as const,commandFingerprint:identity}
 await store.upsert(tuningScope,{...exact,candidate})
 await store.upsert(auditScope,{...exact,candidate:audit})
 await store.upsert(baseTuningScope,{...exact,candidate})
 const approvalIdentity=optimStreamMeasurementKey(selectionApprovalBinding(receipt))
 await persistQualifiedSelectionApprovals(store,{status:'validated',keys:[key]},[receipt])
 await store.upsert(baseTuningScope,{...exact,candidate:{...candidate,vmafMean:82,sampleResponseFingerprint:'f'.repeat(64)}})
 const tuningAnchor={scope:baseTuningScope,responseFingerprint:candidate.sampleResponseFingerprint,selectionApprovalIdentity:approvalIdentity,
   pinned:{tuningScope,auditScope,auditBaseScope:baseAuditScope,tuningTimingMode:'isolated' as const,auditTimingMode:'isolated' as const}}
 const outputObservation={coverage:'held-out-windows' as const,metricBasis:candidate.metricBasis,windows:[{startSeconds:8,durationSeconds:1,frames:24}],
   frameCount:24,vmafMean:96,vmafP5:94,cambiMean:2}
 const common={sourceKey:identity,candidateKey:key,commandFingerprint:identity,auditResponseFingerprint:audit.sampleResponseFingerprint,
   sourceBytes:10000,method:'selected-output-v1' as const,lane:'cpu',durationSeconds:10,tuningAnchor,
   actualOutputBytes:8000,stageTimesMs:{encoding:42,'quality-verification':12},outputObservation}
 const success={...common,identity:'1'.repeat(64),retainedRate:0,auditVideoRate:audit.outputBytes/audit.sampledDurationSeconds,
   auditMean:96,auditP5:93,outputMean:96,outputP5:94,actualEncodeWallMs:42}
 expect(await store.recordVerifiedOutputFeedback(identity,success)).toEqual({status:'stored',canonicalLink:true})
 const reopened=createOptimStreamObservationStore(directory)
 const linked=await reopened.readLinkedOutputObservations(success)
 expect(linked?.receipt).toEqual(receipt)
 expect(linked?.tuning.candidate).toEqual(candidate)
 expect(linked?.audit.candidate).toEqual(audit)
 await expect(store.recordVerifiedOutputFeedback(identity,{...success,identity:'2'.repeat(64),commandFingerprint:'2'.repeat(64)})).rejects.toThrow()
 await expect(store.recordVerifiedOutputFeedback(identity,{...success,identity:'2'.repeat(64),outputObservation:{...outputObservation,windows:[{startSeconds:1,durationSeconds:1,frames:24}]}})).rejects.toThrow(/overlaps/)
 const matchedAudit={scope:baseAuditScope,quality:{metricBasis:candidate.metricBasis,windows:[{startSeconds:5,durationSeconds:1,frames:24}],
   primary:{frames:24,approvedMean:95,approvedP5:93,outputMean:96,outputP5:94}},stageTimesMs:common.stageTimesMs}
 await expect(store.recordVerifiedOutputFeedback(identity,{...success,identity:'2'.repeat(64),matchedAudit})).rejects.toThrow(/approved score/)
 const legacy={...success,identity:'5'.repeat(64),tuningAnchor:{scope:baseTuningScope,responseFingerprint:candidate.sampleResponseFingerprint,selectionApprovalIdentity:approvalIdentity}}
 expect(await store.recordVerifiedOutputFeedback(identity,legacy)).toEqual({status:'stored',canonicalLink:false})
 expect(await store.recordVerifiedOutputFeedback(identity,{...success,identity:legacy.identity})).toEqual({status:'retained-existing',canonicalLink:false})
 const qualityFailure={...common,identity:'3'.repeat(64),outcome:'rejected' as const,reason:'independent quality',
   auditScope:baseAuditScope,stage:'primary' as const,completeness:'independent-quality-only' as const,
   outputObservation:{...outputObservation,vmafMean:92,vmafP5:86}}
 const technicalFailure={...common,identity:'4'.repeat(64),outcome:'rejected' as const,reason:'retained streams',
   auditScope:baseAuditScope,stage:'retained-stream' as const,completeness:'completed-container-and-quality' as const,rejectedStage:'retained-stream'}
 await store.recordRejectedOutputFeedback(identity,qualityFailure)
 await store.recordRejectedOutputFeedback(identity,technicalFailure)
 const legacyQualityFailure={...qualityFailure,identity:'6'.repeat(64),tuningAnchor:legacy.tuningAnchor}
 await store.recordRejectedOutputFeedback(identity,legacyQualityFailure)
 expect(await reopened.readVerifiedOutputFeedback(identity)).toEqual([success,legacy])
 const rejections=await reopened.readRejectedOutputFeedback(identity)
 expect(rejections).toEqual([qualityFailure,technicalFailure,legacyQualityFailure])
 const {linkedRejectedOutputs,exactRejectedOutput,localEncodeEvidenceBlocker}=await import('../../../scripts/optimization-measure-synthetic.mjs')
 const policy=await import('@main/services/MeasuredOptimizationPolicy')
 const bound=await linkedRejectedOutputs(reopened,rejections,identity)
 expect(bound).toEqual([{feedback:qualityFailure,approval:receipt}])
 const nextSearch={...receipt,searchVersion:receipt.searchVersion+1,qualificationScope:'7'.repeat(64)}
 const outputPlan={independent:true,windows:outputObservation.windows.map(({startSeconds,durationSeconds})=>({startSeconds,durationSeconds}))}
 const exactRejection=exactRejectedOutput(policy,audit,nextSearch,outputPlan,bound)
 expect(exactRejection).toEqual(qualityFailure)
 expect(localEncodeEvidenceBlocker({priorRejection:exactRejection})).toEqual({
   reason:'exact-prior-output-quality-rejected',rejectedOutputFeedbackIdentity:qualityFailure.identity})
 expect(await linkedRejectedOutputs(reopened,[legacyQualityFailure],identity)).toEqual([])
 expect(exactRejectedOutput(policy,audit,nextSearch,outputPlan,[])).toBeUndefined()
 expect(await reopened.readLinkedOutputObservations({...success,tuningAnchor:{scope:baseTuningScope,responseFingerprint:candidate.sampleResponseFingerprint,selectionApprovalIdentity:approvalIdentity}})).toBeUndefined()
})

it('migrates actual schema-three digest-only approvals without inventing their payload',async()=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-approval-v3-'))
 const store=createOptimStreamObservationStore(directory)
 await store.upsert(identity,observation)
 const db=new Database(path.join(directory,'optimstream-observations.sqlite3'))
 try{
   db.exec('ALTER TABLE selected_approvals DROP COLUMN payload')
   db.prepare('INSERT INTO selected_approvals(identity) VALUES (?)').run(identity)
   db.pragma('user_version = 3')
 }finally{db.close()}
 const reopened=createOptimStreamObservationStore(directory)
 expect(await reopened.hasSelectionApproval(identity)).toBe(true)
 expect(await reopened.readSelectionApproval(identity)).toBeUndefined()
 expect(await reopened.read(identity)).toEqual([observation])
 const readback=new Database(path.join(directory,'optimstream-observations.sqlite3'))
 try{
   expect(readback.pragma('user_version',{simple:true})).toBe(4)
   expect(readback.prepare('SELECT identity,payload FROM selected_approvals').all()).toEqual([{identity,payload:null}])
 }finally{readback.close()}
})

it('keeps immutable rejected output receipts separate from positive feedback', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-rejected-output-'))
  const store = createOptimStreamObservationStore(directory)
  const common = { sourceKey: identity, candidateKey: 'candidate', commandFingerprint: identity, auditResponseFingerprint: identity,
    sourceBytes: 100, method: 'selected-output-v1', outcome: 'rejected', reason: 'oversize', stageTimesMs: { encoding: 12 } } as const
  const receipt = { ...common, identity, stage: 'size', completeness: 'censored-container-bytes', lowerBoundBytes: 101 } as const
  await store.recordRejectedOutputFeedback(identity, receipt)
  await store.recordRejectedOutputFeedback(identity, receipt)
  await expect(store.recordRejectedOutputFeedback(identity, { ...receipt, lowerBoundBytes: 102 })).rejects.toThrow(/Conflicting/)
  await store.recordRejectedOutputFeedback(identity, { ...receipt, identity: 'd'.repeat(64), lowerBoundBytes: 102 })
  await expect(store.readVerifiedOutputFeedback(identity)).resolves.toEqual([])
  const success = { ...common, identity, lane: 'cpu', actualOutputBytes: 80, durationSeconds: 3, retainedRate: 0,
    auditVideoRate: 30, auditMean: 90, auditP5: 85, outputMean: 91, outputP5: 86, actualEncodeWallMs: 12 }
  await store.recordVerifiedOutputFeedback(identity, success)
  await expect(store.readVerifiedOutputFeedback(identity)).resolves.toEqual([success])
  await expect(store.readRejectedOutputFeedback(identity)).resolves.toEqual([
    receipt,{...receipt,identity:'d'.repeat(64),lowerBoundBytes:102}
  ])
  const saver={...receipt,identity:'2'.repeat(64),recommendationTier:'space-saver',minimumSavingsFraction:.1,lowerBoundBytes:91,
    tuningAnchor:{scope:identity,responseFingerprint:identity,selectionApprovalIdentity:identity}} as const
  await store.recordRejectedOutputFeedback(identity,saver)
  await expect(store.readRejectedOutputFeedback(identity)).resolves.toContainEqual(saver)
  await expect(store.recordRejectedOutputFeedback(identity,{...saver,identity:'3'.repeat(64),lowerBoundBytes:90})).rejects.toThrow(/Invalid/)
  const primary={frames:24,approvedMean:93,approvedP5:90,outputMean:92,outputP5:89}
  const quality={metricBasis:candidate.metricBasis,windows:[{startSeconds:1,durationSeconds:1,frames:24}],
    primary,pooledDenoised:primary}
  const matched={...common,identity:'e'.repeat(64),stage:'pooled',completeness:'matched-quality-only',
    actualOutputBytes:80,lane:'cpu',auditScope:identity,quality} as const
  await store.recordRejectedOutputFeedback(identity, matched)
  await expect(store.readRejectedOutputFeedback(identity)).resolves.toContainEqual(matched)
  await expect(store.recordRejectedOutputFeedback(identity,{...matched,
    quality:{...quality,windows:[{...quality.windows[0],frames:25}]}})).rejects.toThrow(/geometry/)
  const verified={...success,identity:'f'.repeat(64),matchedAudit:{scope:identity,
    stageTimesMs:{encoding:12},quality:{...quality,primary:{...primary,outputMean:94,outputP5:91},
      pooledDenoised:{...primary,outputMean:94,outputP5:91}}}}
  await store.recordVerifiedOutputFeedback(identity,verified)
  const fingerprint='1'.repeat(64)
  const fullFileQuality={fingerprint,frames:240,lowerBounds:[91,87,92,88],observed:[92,89,94,90]}
  const fullPass={...verified,fullFileQuality}
  await store.recordVerifiedOutputFeedback(identity,fullPass)
  const fullFail={...matched,fullFileQuality:{...fullFileQuality,observed:[90,89,94,90]}}
  await store.recordRejectedOutputFeedback(identity,fullFail)
  const reopened=createOptimStreamObservationStore(directory)
  await expect(reopened.readVerifiedOutputFeedback(identity,fingerprint)).resolves.toEqual([fullPass])
  await expect(reopened.readRejectedOutputFeedback(identity,fingerprint)).resolves.toEqual([fullFail])
  await expect(reopened.readVerifiedOutputFeedback(identity,'2'.repeat(64))).resolves.toEqual([])
  await expect(reopened.readVerifiedOutputFeedback(identity)).resolves.toEqual([success,verified])
  await expect(reopened.readRejectedOutputFeedback(identity)).resolves.not.toContainEqual(fullFail)
  await expect(store.recordVerifiedOutputFeedback(identity,{...fullPass,fullFileQuality:fullFail.fullFileQuality})).rejects.toThrow(/outcome/)
  await expect(store.recordRejectedOutputFeedback(identity,{...fullFail,fullFileQuality})).rejects.toThrow(/outcome/)
})

it('round-trips joint acquisition and audit transitions across store instances with immutable identities',async()=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-transition-receipts-'))
 const a=createOptimStreamObservationStore(directory),b=createOptimStreamObservationStore(directory)
 const key=(i:number)=>i.toString(16).padStart(64,'0')
 const scope=key(1),sourceKey=key(2),other=key(3),runIdentity=key(4),auditScope=key(5)
 const before={mean:90,p5:85,videoRate:8,responseFingerprint:key(6)}
 const after={...before,mean:91,responseFingerprint:key(7)}
 const root={identity:key(8),sourceKey,runIdentity,auditScope,geometry:'acquisition',
   acquisition:true as const,maximumVideoRate:10,costSeconds:2,members:[
     {key:'p',lane:'gpu',kind:'probe' as const,commandFingerprint:key(9),after:before,anchorResponseFingerprint:before.responseFingerprint,outcome:'completed' as const},
     {key:'r',lane:'cpu',kind:'refine' as const,commandFingerprint:key(10),before,after,anchorResponseFingerprint:before.responseFingerprint,outcome:'completed' as const}]}
 await a.recordJointAuditReveal(scope,root)
 await b.recordJointAuditReveal(scope,root)
 expect(await b.readJointAuditReveals(scope,other)).toEqual([root])
 expect(await a.readJointAuditReveals(scope,sourceKey)).toEqual([])
 await expect(b.recordJointAuditReveal(scope,{...root,costSeconds:3})).rejects.toThrow('Conflicting')
 await expect(a.recordJointAuditReveal(scope,{...root,identity:key(11),members:[{...root.members[0],before}]})).rejects.toThrow('Invalid')
 const audit={identity:key(12),sourceKey,runIdentity,auditScope,geometry:'audit',nextGeometry:'next',costSeconds:1,
   members:[{key:'r',lane:'cpu',commandFingerprint:key(10),before,after,outcome:'completed' as const,
     nominationResponseFingerprint:after.responseFingerprint}]}
 await b.recordJointAuditReveal(scope,audit)
 expect(await a.readJointAuditReveals(scope,other)).toEqual([audit,root])
 const serial={identity:key(13),sourceKey,runIdentity,auditScope,geometry:'serial',candidateKey:'r',lane:'cpu',
   commandFingerprint:key(10),before,after,outcome:'completed' as const,costSeconds:1,nextGeometry:'next'}
 await a.recordAuditRevealTransition(key(14),serial)
 expect(await b.readAuditRevealTransitions(key(14),other)).toEqual([serial])
 await expect(b.recordAuditRevealTransition(key(14),{...serial,costSeconds:2})).rejects.toThrow('Conflicting')
})

it('pins exact audited staging evidence without adding a discovery-cache entry', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-isolated-approval-pin-'))
  const store = createOptimStreamObservationStore(directory)
  const auditScope = approvedAuditScope('c'.repeat(64), 'd'.repeat(64), true)
  const tuningScope = approvedTuningScope(identity, auditScope)
  const command = () => ['-c:v','hevc_nvenc']
  const evidence = {probeWallMs:42,timingMode:'isolated' as const}
  const read = (scope: string, recipe = command, response = candidate.sampleResponseFingerprint) =>
    store.readExact(scope,[candidate],candidate.metricBasis,'isolated',500,recipe,
      new Set(),row=>row.sampleResponseFingerprint===response)
  expect(await store.upsertMeasured(tuningScope,candidate,evidence,command)).toBe(true)
  expect(await store.upsertMeasured(auditScope,{...candidate,encodingDurationMs:60},evidence,command)).toBe(true)
  expect((await read(identity)).measurements).toHaveLength(0)
  expect((await read(tuningScope)).measurements[0].candidate.encodingDurationMs).toBe(40)
  expect((await read(auditScope)).measurements[0].candidate.encodingDurationMs).toBe(60)
  expect((await read(tuningScope,() => ['-c:v','av1_nvenc'])).measurements).toHaveLength(0)
  expect((await read(tuningScope,command,'e'.repeat(64))).measurements).toHaveLength(0)
  expect((await read(approvedTuningScope('f'.repeat(64),auditScope))).measurements).toHaveLength(0)
})

it('binds the effective refined tuning response to a stable base-scope approval', async () => {
  const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-refined-approval-pin-'))
  const store=createOptimStreamObservationStore(directory)
  const {optimStreamRecommendationTier}=await import('@main/services/MeasuredOptimizationPolicy')
  const base={...candidate,vmafMean:90,vmafP5:85}
  const refined={...candidate,sampledDurationSeconds:6,outputBytes:2000,sampleResponseFingerprint:'c'.repeat(64)}
  const audit={...candidate,sampleResponseFingerprint:'d'.repeat(64)}
  const refinedScope='e'.repeat(64), auditPanel='f'.repeat(64)
  const command=()=>['-c:v','hevc_nvenc']
  const evidence={probeWallMs:42,timingMode:'isolated' as const}
  const read=(scope:string,response:string)=>store.readExact(scope,[candidate],candidate.metricBasis,'isolated',500,command,new Set(),
    row=>row.sampleResponseFingerprint===response)
  expect(optimStreamRecommendationTier(audit,'balanced',500,undefined,base)).toBeUndefined()
  expect(optimStreamRecommendationTier(audit,'balanced',500,undefined,refined)).toBe('high')
  expect(await store.upsertMeasured(identity,base,evidence,command)).toBe(true)
  expect(await store.upsertMeasured(refinedScope,refined,evidence,command)).toBe(true)
  const effective=(await read(refinedScope,refined.sampleResponseFingerprint)).measurements[0]
  const fingerprint=qualifiedObservationFingerprint(audit,refined)
  expect(fingerprint).not.toBe(qualifiedObservationFingerprint(audit,base))
  const auditScope=approvedAuditScope(auditPanel,fingerprint,true)
  const tuningScope=approvedTuningScope(identity,auditScope)
  expect(await store.upsertMeasured(auditScope,audit,evidence,command)).toBe(true)
  await store.upsert(tuningScope,effective.observation)
  const pinned=(await read(tuningScope,refined.sampleResponseFingerprint)).measurements[0].candidate
  expect(qualifiedObservationFingerprint(audit,pinned)).toBe(fingerprint)
  expect((await read(identity,base.sampleResponseFingerprint)).measurements[0].candidate.vmafP5).toBe(85)
  expect((await read(tuningScope,base.sampleResponseFingerprint)).measurements).toHaveLength(0)
  expect((await read(approvedTuningScope(refinedScope,auditScope),refined.sampleResponseFingerprint)).measurements).toHaveLength(0)
})

it('preserves both approval observations when an ordinary tuning replicate changes the same response', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-approval-pin-'))
  const store = createOptimStreamObservationStore(directory)
  const auditPanel = 'c'.repeat(64), binding = 'd'.repeat(64)
  const auditScope=approvedAuditScope(auditPanel,binding,true)
  const tuningScope=approvedTuningScope(identity,auditScope)
  expect(auditScope).not.toBe(approvedAuditScope(auditPanel,binding))
  expect(tuningScope).not.toBe(auditScope)
  expect(tuningScope).not.toBe(identity)
  const command = () => ['-c:v','hevc_nvenc']
  const evidence = {probeWallMs:42,dispatchWallMs:50,timingMode:'isolated' as const}
  const read = (scope:string) => store.readExact(scope,[candidate],candidate.metricBasis,'isolated',500,command,
    new Set(),row=>row.sampleResponseFingerprint===candidate.sampleResponseFingerprint)
  await store.upsertMeasured(identity,candidate,evidence,command)
  await store.upsertMeasured(auditScope,{...candidate,encodingDurationMs:60},evidence,command)
  const original=(await read(identity)).measurements[0]
  expect((await read(tuningScope)).measurements).toHaveLength(0)
  await store.upsert(tuningScope,original.observation)
  await store.upsertMeasured(identity,{...candidate,encodingDurationMs:95},evidence,command)
  expect((await read(identity)).measurements[0].candidate.encodingDurationMs).toBe(95)
  expect((await read(tuningScope)).measurements[0].candidate.encodingDurationMs).toBe(40)
  expect((await read(auditScope)).measurements[0].candidate.encodingDurationMs).toBe(60)
})

it('does not transfer legacy source-capped measurements to pure software quality', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-rate-control-scope-'))
  const store = createOptimStreamObservationStore(directory)
  const sourceVideo = { index: 0, codec: 'hevc', width: 1920, height: 1080, bitDepth: 10, hdrFormat: 'SDR' }
  const scope = (id: string, version: number) => optimStreamWarmSource(id.repeat(64), sourceVideo,
    [version, 'capability', 'measurement', candidate.metricBasis, '.mkv'], 500)!
  const oldSource = scope('b', 33), pureSource = scope('c', MEASUREMENT_VERSION), pureTarget = scope('d', MEASUREMENT_VERSION)
  const software = { ...candidate, encoder: 'libaom_av1', gpuId: undefined, preset: '8', measuredEncoderControl: undefined }
  await store.upsert('1'.repeat(64), { ...observation, warmSource: oldSource, candidate: { ...software, quality: 18 } })
  expect(await store.readWarmStarts(pureTarget)).toEqual([])
  expect(await store.readTransferObservations(pureTarget)).toEqual([])
  await store.upsert('2'.repeat(64), { ...observation, warmSource: pureSource, candidate: { ...software, quality: 24 } })
  expect((await store.readTransferObservations(pureTarget)).map(row => row.point.quality)).toEqual([24])
})


it('round-trips constrained rates independently of pure and retains exact source-relative transfer scale', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'optimstream-constrained-rate-'))
  const store = createOptimStreamObservationStore(directory)
  const sourceVideo = { index: 0, codec: 'hevc', width: 1920, height: 1080, bitDepth: 10, hdrFormat: 'SDR' }
  const source = optimStreamWarmSource('b'.repeat(64), sourceVideo, [MEASUREMENT_VERSION, 'scope'], 250000)!
  const target = optimStreamWarmSource('c'.repeat(64), sourceVideo, [MEASUREMENT_VERSION, 'scope'], 125000)!
  const pure = { ...candidate, encoder: 'libaom_av1', gpuId: undefined, preset: '8', measuredEncoderControl: undefined }
  const constrained = { ...pure, measuredRateControlMode: 'libaom-constrained-quality' as const, measuredTargetRateKbps: 1000 }
  const higher = { ...constrained, measuredTargetRateKbps: 2000 }
  for (const point of [pure, constrained, higher]) await store.upsert(identity, { ...observation, warmSource: source, candidate: point })
  const read = await store.read(identity)
  expect(read).toHaveLength(3)
  expect(read.map(row => row.candidate.measuredTargetRateKbps).sort()).toEqual([1000, 2000, undefined].sort())
  const transfer = await store.readTransferObservations(target)
  expect(transfer).toHaveLength(3)
  expect(transfer.every(row => row.sourceRateRatio === 2)).toBe(true)
  expect(transfer.map(row => row.point.measuredTargetRateKbps).sort()).toEqual([1000, 2000, undefined].sort())
  await expect(store.upsert(identity, { ...observation, candidate: { ...pure, measuredTargetRateKbps: 1000 } })).rejects.toThrow()
})


it('binds encoded CAMBI metadata into new scored observation identity and rejects old or mismatched audit evidence',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-encoded-cambi-'))
  const {resolveOptimizationMetricBasis}=await import('@main/services/OptimizationMetricBasis')
  const {samplePanelResponseFingerprint}=await import('@main/services/transcoding/SamplePanelResponse')
  const metricBasis=resolveOptimizationMetricBasis({width:640,height:480,pixelFormat:'yuv420p'})
  const cambiEncoding={width:640,height:480,bitDepth:10 as const}
  const sample={encoder:candidate.encoder,gpuId:candidate.gpuId,preset:candidate.preset,quality:candidate.quality,measuredEncoderControl:candidate.measuredEncoderControl,measuredBitDepth:candidate.measuredBitDepth,
    metricBasis,cambiEncoding,sampleIndex:0,outputBytes:candidate.outputBytes,sampledDurationSeconds:candidate.sampledDurationSeconds,encodingDurationMs:candidate.encodingDurationMs,vmafScores:[94,100],cambiScores:[2,2],structuralVmafScores:[94,100],sourceSelfVmaf:100,sourceCambiMean:0}
  const row={...candidate,metricBasis,cambiEncoding,pooledStructuralVmaf:{frames:2,vmafMean:97,vmafP5:94},sampleResponseFingerprint:samplePanelResponseFingerprint([sample],metricBasis.model)}
  const command=['-c:v','hevc_nvenc'],store=createOptimStreamObservationStore(directory)
  await store.upsertMeasured(identity,row,{probeWallMs:42,timingMode:'isolated',auditSample:sample},()=>command)
  expect(await store.readProgressiveAuditBlock(identity,row,metricBasis,'isolated',command)).toMatchObject({result:{sample:{cambiEncoding}}})
  expect(await store.readProgressiveAuditBlock(identity,row,{...metricBasis,cambiContract:undefined},'isolated',command)).toBeUndefined()
  await expect(store.upsertMeasured(identity,{...row,cambiEncoding:undefined},{probeWallMs:42},()=>command)).rejects.toThrow(/Invalid or oversized/)
  const mismatched={...sample,cambiEncoding:{...cambiEncoding,bitDepth:8 as const}}
  expect(samplePanelResponseFingerprint([mismatched],metricBasis.model)).not.toBe(row.sampleResponseFingerprint)
  await expect(store.upsertMeasured(identity,row,{probeWallMs:42,auditSample:mismatched},()=>command)).rejects.toThrow(/Invalid or oversized/)
})

it('retains E13 first-window survival while reducing the latest authenticated prefix on live and restored receipts',async()=>{
  // Actual E13 retained VMAFx frame scores (NVENC HEVC P1 CQ0.5 and P5 CQ15.5,
  // 10-bit, slots 4/6), not rounded candidate means or invented outcomes.
  const vectors=[
    [[95.683543,95.332693,94.521429,93.586481,94.419064,94.305656,94.803916,94.62672,94.345412,95.252058,95.674097,95.925602,96.035154,95.773202,95.594826,95.496263,94.581079,95.065262,95.508564,95.879217,94.411602,95.613356,94.826195,96.066307],
     [96.756889,95.067537,94.907627,93.939226,95.16127,92.298888,91.422966,90.222902,88.162531,88.409548,88.204179,85.351969,87.086025,86.672501,85.86125,87.071643,87.026797,84.67075,86.439903,86.387423,85.83653,87.07943,87.469022,85.849503]],
    [[97.444142,96.223671,95.341529,94.500049,95.782175,94.608769,95.156437,95.180141,95.284479,95.388777,95.095624,95.661421,97.048789,95.441922,95.233012,94.919195,95.807192,94.359674,95.133249,94.94595,94.591433,94.382673,94.267759,96.26831],
     [96.775359,93.68382,93.502271,92.975137,97.735284,92.720696,91.425571,90.078565,96.861389,88.194627,87.801539,85.947406,94.208637,86.337308,85.401251,86.153513,92.16466,82.64744,84.120803,83.904759,90.666924,84.725938,86.07802,89.841946]]
  ]
  const {selectedPanelPrimaryUpperBound,selectedPanelPrimaryPrefixSupport}=await import('@main/services/transcoding/MeasuredSamplePlan'),{candidateEncodingKey}=await import('@main/services/MeasuredOptimizationPolicy')
  const {createTuningWindowReceiptAuthority,qualifiedSelectedPanelReceiptSample}=await import('../../../scripts/optimization-measure-synthetic.mjs')
  const slots=[4,6,8],durations=[1.001,1.001,1.001],probabilities=[1,.25,.25]
  const support=rows=>selectedPanelPrimaryPrefixSupport(slots,durations,probabilities,rows)
  const primarySample=(receipt)=>qualifiedSelectedPanelReceiptSample(receipt,slots)
  const sourceKey='bfabbd8a1d6731555fd779eee74a0c1726024cebebe2bfe068a1ae3100e88448'
  const windows=[{startSeconds:1319.804,durationSeconds:1},{startSeconds:1906.6057777777778,durationSeconds:1},{startSeconds:2493.4075555555555,durationSeconds:1}]
  const scopeForWindows=(windows,purpose)=>optimStreamMeasurementScope({sourceSha256:sourceKey,measurementVersion:MEASUREMENT_VERSION,
    capabilityFingerprint:'c'.repeat(64),measurementFingerprint:'d'.repeat(64),metricBasis:candidate.metricBasis,windows,outputExtension:'.mkv',grainPolicy:'preserve',purpose})
  const directory=await mkdtemp(path.join(os.tmpdir(),'optimstream-latest-primary-prefix-'))
  const store=createOptimStreamObservationStore(directory)
  const screeningBound=receipt=>{
    const sample=primarySample(receipt)
    if(!sample||sample.sampleIndex!==0)return undefined
    const upper=selectedPanelPrimaryUpperBound([sample],durations,probabilities)!
    return {upperMean:upper.vmafMean,upperP5:upper.vmafP5}
  }
  const command=['-c:v','hevc_nvenc']
  const opts={sourceKey,windows,slots,scopeForWindows,timingMode:'isolated',observationStore:store,sourceUnchanged:async()=>true,
    screeningBound,panelSample:primarySample,panelSupport:support}
  for(const [index,values] of vectors.entries()){
    const authority=createTuningWindowReceiptAuthority(opts)
    const receipts=values.map((vmafScores,i)=>{
      const slot=slots[i],binding={sourceKey,preparationIdentity:(i===0?'b':'c').repeat(64),slot,
        ...windows[i],referenceFrames:24,sampledDurationSeconds:1.001}
      const sample={encoder:'nvenc_h265',gpuId:'gpu-1',preset:index?'p5':'p1',quality:index?15.5:.5,measuredBitDepth:10 as const,
        metricBasis:candidate.metricBasis,sampleIndex:slot,outputBytes:100,sampledDurationSeconds:1.001,encodingDurationMs:5,
        vmafScores,cambiScores:vmafScores.map(()=>2),sourceSelfVmaf:100,sourceCambiMean:0,screeningOnly:false,
        grainDiagnostic:{sampleIndex:slot,source:{status:'unavailable' as const},acceptanceEvaluated:false as const},samplePath:'unused.mkv'}
      return {binding,sample,elapsedMs:42,decodeWallMs:4,decodeStatus:'passed' as const,
        stageTimings:(['encode','decode','score'] as const).map(stage=>({stage,queueMs:0,serviceMs:4,peakStages:1,peakScores:stage==='score'?1:0,status:'completed' as const}))}
    })
    await authority.record(receipts[0],command)
    const first=authority.summary(),firstUpper=first.panelSupport
    expect(firstUpper).toMatchObject({status:'qualified',observedSlots:1,upperP5:index?95.156437:95.065262})
    await authority.record(receipts[1],command)
    const second=authority.summary()
    expect(second.panelSupport).toMatchObject({status:'qualified',observedSlots:2,upperP5:index?84.120803:85.83653})
    expect(second.timingRows[0].screening).toEqual(first.timingRows[0].screening)
    expect(second.timingRows[1].screening).toBeUndefined()
    expect(second.timingRows.every(row=>!('primaryPanelSample' in row))).toBe(true)
    const reopened=createTuningWindowReceiptAuthority({...opts,observationStore:createOptimStreamObservationStore(directory)})
    const restored=new Map()
    for(const receipt of receipts){
      const hydrated=await reopened.hydrate(receipt.binding,candidate.metricBasis,()=>command)
      const row=hydrated.find(row=>row.candidateKey===candidateEncodingKey(receipt.sample))
      expect(row?.primaryPanelSample?.vmafScores).toEqual(receipt.sample.vmafScores)
      restored.set(receipt.binding.slot,row)
      expect(await reopened.hydrate(receipt.binding,candidate.metricBasis,()=>[...command,'different'])).toEqual([])
    }
    expect(support(restored)).toEqual(second.panelSupport)
    expect(support(new Map([[6,restored.get(6)]]))).toMatchObject({status:'unavailable',reason:'noncontiguous-prefix'})
    expect(support(new Map([[4,restored.get(4)],[6,{}]]))).toMatchObject({status:'unavailable',reason:'missing-verified-prefix'})
  }
})
