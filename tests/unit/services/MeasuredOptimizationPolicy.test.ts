import { describe, expect, it } from 'vitest'
import { EncoderCapabilityService } from '@main/services/transcoding/EncoderCapabilityService'
import { buildTranscodingCapabilities } from '@main/services/TranscodingCapabilities'
import { CandidateMeasurementError } from '@main/services/transcoding/CandidateMeasurementError'
import { applyMeasuredEncoderControl, isPresetCoverageSeed, verifiedOptimizationDevices, declaredCqDomain, hasDeclaredCqDomains } from '@main/services/transcoding/OptimizationEncoderPolicy'
import { optimStreamGrainRankingBasis, rankAlternativeMeasuredFinalists, summarizeMeasuredOptimizationQualityChoices, matchesCurrentMeasurementCacheScope, MEASUREMENT_VERSION, OPTIMIZATION_SEARCH_VERSION } from '@main/services/MeasuredOptimizationPolicy'
import { isComparableOptimStreamObservation } from '@main/services/OptimizationMetricBasis'
import { selectedPanelPrimaryUpperBound } from '@main/services/transcoding/MeasuredSamplePlan'
import { createOptimStreamPosteriorCache } from '@main/services/OptimStreamObjective'
import { createOptimizationEngine, recordCompatibleConcurrentProbeTiming } from '@main/services/OptimizationEngine'
import { createOptimizationSolver, optimizationSolverKinds, LexicographicOptimizationSolver, CurrentAdaptiveOptimizationSolver, ConstrainedParetoOptimizationSolver, HierarchicalFamilyOptimizationSolver } from '@main/services/OptimizationSolver'
import { indexActiveOptimStreamSearchCatalogue, buildOptimStreamControlCatalogue, createOptimStreamControlVerification, bestInBudgetOptimStreamObservation, inBudgetOptimStreamTradeoffs, inBudgetOptimStreamChoices, buildMeasuredSearchCatalogue, nextOptimStreamProbeAsync, buildJointComparisonLadder, eligibleCalibrationSeeds, buildAvailableCandidateLadder, buildCandidateLadder, isCompleteCalibrationObservation, calibrationInventoryKey, candidateDeviceKey, candidateFamilyKey, candidateEncodingKey, buildValidatedCalibrationEntries, summarizeCalibrationCoverage, findLongestContinuousLowVmafRun, getImpossibleQualityReason, getNonDominatedMeasuredCandidates, isMeasuredCandidateValidForCalibration, meetsConfiguredQualityGate, isEligibleOptimStreamRecommendation, createOptimStreamRecommendationAdmission, optimStreamRecommendationTier, spaceSaverOutputLimit, SPACE_SAVER_MINIMUM_SAVINGS_FRACTION, isValidOptimizationCalibrationEntry, nextCandidateSearch, scopedCalibrationEntries, selectCalibrationRepresentatives, selectMeasuredCandidate, type CalibrationCandidateEvidence, type CandidateEncodingParameters, type MeasuredCandidate, type OptimizationCalibrationEntry, type OptimStreamProbeDecision } from '@main/services/MeasuredOptimizationPolicy'

async function runBoundedUnknownEngine(mode:'complete'|'local-expiry'|'parent-cancel'|'stale-deadline'|'reselect',budgetMs:number,
  qualifiedSupport?: import('@main/services/OptimStreamObjective').QualifiedTimingSupport){
  const {optimStreamRecommendationPrimaryGate,optimStreamSpaceSaverAdmission}=await import('@main/services/MeasuredOptimizationPolicy')
  const point=(preset:string,quality:number):CandidateEncodingParameters=>({encoder:'nvenc_h265',gpuId:'gpu',preset,quality,measuredBitDepth:10})
  const saver=point('p5',26),high=point('p5',27),seeds=[28,29,30,31,32,33].map(q=>point('p5',q))
  const measurements:MeasuredCandidate[]=seeds.map((p,i)=>({...p,outputBytes:50-i*3,sampledDurationSeconds:1,
    encodingDurationMs:3000-i*100,vmafMean:97-i*.2,vmafP5:94-i*.3,cambiMean:0}))
  const project={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:20},cap=80
  const primaryQualityGate=optimStreamRecommendationPrimaryGate('balanced')
  const spaceSaverAdmission=optimStreamSpaceSaverAdmission('balanced',project.sourceBytes)!
  const recommendationTier=(row:MeasuredCandidate)=>optimStreamRecommendationTier(row,'balanced',cap,project)
  const highScreen={point:high,upperMean:98.46,upperP5:98,elapsedMs:qualifiedSupport?1000:100,durationSeconds:1}
  const attempted=new Set(seeds.map(candidateEncodingKey)),observed:CandidateEncodingParameters[]=[],localTimeouts:AbortSignal[]=[]
  const admission=createOptimStreamControlVerification(async()=>{throw new Error('unexpected encoder control')},[],undefined,()=>undefined)
  const parent=new AbortController(),cancellation=new Error('external cancellation')
  let deadline=performance.now()+budgetMs,sawBoundedDecision=false,reselected=0
  const {selectBoundedUnknownTimingAction}=await import('../../../scripts/optimization-measure-synthetic.mjs')
  const engine=createOptimizationEngine(()=>deadline,'anchored-replacement-experimental')
  const run=engine.run({catalogue:[...seeds,saver,high],measurements,attempted,admission,profile:'balanced',ordered:false,
    signal:mode==='parent-cancel'?parent.signal:undefined,enforceBudget:true,maximumOutputBytesPerSecond:cap,probeWallMs:new Map(),
    feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
      recommendationAcquisition:true,recommendationTier,primaryQualityGate,spaceSaverAdmission,
      recommendationSource:{sourceRate:100,retainedRate:20,sourceBytes:1000},economics:{sourceDurationSeconds:10},
      pendingLaneCoverage:(_,key)=>key===candidateEncodingKey(saver),
      tuningWindowCosts:{observations:()=>[highScreen],remainingSeconds:()=>10,nextWindowSeconds:()=>1,isPending:()=>false,
        screening:{gates:[spaceSaverAdmission.qualityGate,primaryQualityGate],windowSeconds:()=>1,observations:()=>[highScreen]},
        ...(qualifiedSupport?{qualifiedTimingSupport:(_candidate:CandidateEncodingParameters,predictionClass:string,distance:number)=>
          predictionClass==='bracket-supported'&&distance===0?qualifiedSupport:undefined}:{})}},
    onDecision(decision){
      if(decision.boundedUnknownTiming){
        sawBoundedDecision=true
        if(qualifiedSupport){
          const quote=decision.boundedUnknownTiming.protectedAction
          expect(quote.costSeconds).toBeCloseTo(10,4)
          expect(quote.dispatchReservationSeconds).toBeCloseTo(quote.costSeconds*qualifiedSupport.upperMultiplier,8)
          expect(decision.unresolvedObservationAllowanceMs).toBeGreaterThan(0)
          expect(decision.unresolvedObservationAllowanceMs!).toBeLessThanOrEqual(
            (budgetMs-quote.dispatchReservationSeconds*1000)/2)
        }
        if(mode==='stale-deadline')deadline=performance.now()-1
      }
    },
    ...(mode==='reselect'?{
      async refineBeforeProbe(decision,nomination){
        if(decision?.boundedUnknownTiming){
          expect(candidateEncodingKey(nomination.points[0])).toBe(candidateEncodingKey(saver))
          const quote=decision.boundedUnknownTiming.protectedAction
          expect(quote.candidateKey).toBe(candidateEncodingKey(high))
          expect(quote.costSeconds).toBeGreaterThan(0)
          expect(nomination.dispatchEstimates).toEqual([undefined])
          // A retained reserve leaves exactly enough for the real priced quote.
          // The selector must reselect instead of spending that budget on the
          // unpriced nomination; no candidate or timing evidence is invented.
          const selection=selectBoundedUnknownTimingAction({decision,probeNomination:nomination,
            remainingSeconds:quote.dispatchReservationSeconds,candidateKey:candidateEncodingKey})
          expect(selection).toBe('reselect-probe')
          reselected++
          return selection
        }
        expect(reselected).toBe(1)
        expect(nomination.points).toEqual([high])
        expect(nomination.dispatchEstimates[0]).toBeGreaterThan(0)
        return false
      },
    }:{}),
    async measure(point,_,decision,signal,localTimeout){
      observed.push(point)
      if(point===saver){
        expect(decision?.boundedUnknownTiming?.protectedAction).toMatchObject({kind:'probe',candidateKey:candidateEncodingKey(high),
          costSeconds:expect.any(Number),dispatchReservationSeconds:expect.any(Number),qualityGainPerSecond:expect.any(Array)})
        expect(decision?.unresolvedObservationAllowanceMs).toBeGreaterThan(0)
        expect(localTimeout).toBeDefined();localTimeouts.push(localTimeout!)
        if(mode==='local-expiry')await new Promise<never>((_,reject)=>localTimeout!.addEventListener('abort',()=>reject(localTimeout!.reason),{once:true}))
        if(mode==='parent-cancel'){
          parent.abort(cancellation)
          signal!.throwIfAborted()
        }
      }
      measurements.push({...point,outputBytes:point===saver?60:75,sampledDurationSeconds:1,encodingDurationMs:200,
        vmafMean:point===saver?93.5:97,vmafP5:point===saver?89:94,cambiMean:0})
      if(mode==='reselect')deadline=performance.now()
    }})
  let error:unknown
  try{await run}catch(caught){error=caught}
  return {saver,high,observed,localTimeouts,sawBoundedDecision,reselected,error,cancellation,parent,engine}
}

it('binds causal timing to only the intended new physical windows without promoting extrapolation', async()=>{
  const {causalTuningTimingQualification}=await import('../../../scripts/optimization-measure-synthetic.mjs')
  const point:CandidateEncodingParameters={encoder:'nvenc_h265',gpuId:'gpu',preset:'p5',quality:26,measuredBitDepth:10}
  const plannedSlots=[{scope:'a'.repeat(64),slot:0},{scope:'b'.repeat(64),slot:3},{scope:'c'.repeat(64),slot:5}]
  const input={point,decision:{point,timingTrace:{predictionClass:'extrapolation-shadow',cqBracketDistance:3,expectedMsPerSourceSecond:80}},
    scope:'d'.repeat(64),family:candidateFamilyKey(point),timingMode:'isolated',plannedSlots,durations:[2,4,3],present:new Map([[0,{}]]),pauseAfterFreshWindow:true}
  const partial=causalTuningTimingQualification(input)!
  expect(partial).toMatchObject({qualification:'unqualified',predictionClass:'extrapolation-shadow',pricedSlots:[{...plannedSlots[1],expectedIncrementalMs:320}]})
  expect(causalTuningTimingQualification({...input,pauseAfterFreshWindow:false})?.pricedSlots).toEqual([{...plannedSlots[1],expectedIncrementalMs:320},{...plannedSlots[2],expectedIncrementalMs:240}])
  expect(causalTuningTimingQualification({...input,family:'different'})?.compatibilityIdentity).not.toEqual(partial.compatibilityIdentity)
  expect(causalTuningTimingQualification({...input,present:new Map([[0,{}],[3,{}],[5,{}]])})).toBeUndefined()
  expect(causalTuningTimingQualification({...input,decision:{...input.decision,point:{...point,quality:27}}})).toBeUndefined()
})

describe('measurement cache scope', () => {
  const cacheKey = 'a'.repeat(64), sourceSha256 = 'b'.repeat(64)
  const record = { version: MEASUREMENT_VERSION, searchVersion: OPTIMIZATION_SEARCH_VERSION, cacheKey, sourceSha256, complete: false, candidates: [] }
  it('matches the same current scope for completed and resumable records', () => {
    expect(matchesCurrentMeasurementCacheScope(record, cacheKey, sourceSha256)).toBe(true)
    expect(matchesCurrentMeasurementCacheScope({ ...record, complete: true }, cacheKey, sourceSha256)).toBe(true)
  })
  it('rejects incompatible versions, source, key and malformed record headers', () => {
    for (const invalid of [null, undefined, {}, { ...record, version: MEASUREMENT_VERSION - 1 }, { ...record, searchVersion: OPTIMIZATION_SEARCH_VERSION - 1 },
      { ...record, cacheKey: 'c'.repeat(64) }, { ...record, sourceSha256: 'd'.repeat(64) }, { ...record, complete: undefined }, { ...record, candidates: undefined }]) {
      expect(matchesCurrentMeasurementCacheScope(invalid, cacheKey, sourceSha256)).toBe(false)
    }
    expect(matchesCurrentMeasurementCacheScope(record, cacheKey, undefined)).toBe(false)
  })
})

describe('OptimStream search catalogue', () => {
  it('nominates hardware seeds before evaluating the unrestricted control catalogue', async()=>{
    const point=(gpuId:string,quality:number):CandidateEncodingParameters=>({encoder:'nvenc_h265',gpuId,preset:'p4',quality,measuredBitDepth:10})
    const base=['gpu-a','gpu-b'].flatMap(gpuId=>[point(gpuId,16),point(gpuId,20),point(gpuId,24)])
    const controls=base.map(p=>({...p,measuredEncoderControl:'spatial-aq-on' as const}))
    const catalogue=[...base,...controls]
    let receipt:OptimStreamProbeDecision|undefined
    const result = await nextOptimStreamProbeAsync(undefined,catalogue,[],new Set(),{
      maximumOutputBytesPerSecond:100,onDecision:d=>{receipt=d},
      feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
        primaryQualityGate:{vmafMean:95,vmafP5:92},recommendationAcquisition:true,
        recommendationSource:{sourceRate:100,retainedRate:0},recommendationTier:()=>undefined,
        economics:{sourceDurationSeconds:180},tuningWindowCosts:{observations:()=>[],remainingSeconds:()=>3,isPending:()=>false,
          screening:{gates:[{vmafMean:95,vmafP5:92}],windowSeconds:()=>1,observations:()=>[]}}}
    })
    expect(result).toBeDefined()
    expect(receipt?.acquisitionScope).toMatchObject({stage:'hardware-seed',eligible:2,pending:catalogue.length,retriedUnrestricted:false})
    expect(result?.measuredEncoderControl).toBeUndefined()
    expect(receipt?.recommendationPhase?.objectiveTiming?.candidatesVisited).toBe(2)
    expect(receipt?.recommendationPhase?.coverage).not.toBe('model-covered')
    expect(receipt?.economicStop).toBeUndefined()
  })

  it('reuses immutable catalogue ordinals with exact attempted, partial and unsupported membership', async()=>{
    const catalogue = Object.freeze(['gpu-a','gpu-b'].flatMap(gpuId=>[16,20,24].map(quality=>Object.freeze({encoder:'nvenc_h265' as const,gpuId,preset:'p4',quality,measuredBitDepth:10 as const}))))
    const attempted=new Set([candidateEncodingKey(catalogue[0]),candidateEncodingKey(catalogue[4])])
    const unsupportedKeys=new Set([candidateEncodingKey(catalogue[1]),candidateEncodingKey({...catalogue[1],quality:99})])
    const select=async(domain:readonly CandidateEncodingParameters[], candidateKeys?:ReadonlySet<string>)=>{
      let receipt:OptimStreamProbeDecision|undefined
      const point=await nextOptimStreamProbeAsync(undefined,domain,[],attempted,{
        maximumOutputBytesPerSecond:100,unsupportedKeys,candidateKeys,onDecision:d=>{receipt=d},
        feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
          primaryQualityGate:{vmafMean:95,vmafP5:92},recommendationAcquisition:true,
          recommendationSource:{sourceRate:100,retainedRate:0},recommendationTier:()=>undefined,
          economics:{sourceDurationSeconds:180},tuningWindowCosts:{observations:()=>[],remainingSeconds:()=>3,isPending:key=>key===candidateEncodingKey(catalogue[4]),
            screening:{gates:[{vmafMean:95,vmafP5:92}],windowSeconds:()=>1,observations:()=>[]}}}
      })
      return {point,scope:receipt?.acquisitionScope,pending:receipt?.pending,reason:receipt?.reason}
    }
    const cold=await select(catalogue)
    const warm=await select(catalogue)
    expect(warm).toEqual(cold)
    expect(warm.pending).toBe(4)
    expect(warm).toEqual(await select(catalogue.map(point=>({...point}))))
    const request=new Set([candidateEncodingKey(catalogue[2])])
    expect(await select(catalogue,request)).toEqual(await select(catalogue.map(point=>({...point})),request))
  })

  it('offers each legal depth, device, preset and control coordinate without activation history',async()=>{
    const native:CandidateEncodingParameters={encoder:'nvenc_h265',gpuId:'gpu-a',preset:'p7',quality:18,measuredBitDepth:8}
    const catalogue=[native,{...native,measuredBitDepth:10 as const},{...native,measuredEncoderControl:'spatial-aq-on'},
      {...native,gpuId:'gpu-b'},{...native,preset:'p4',measuredEncoderControl:'spatial-aq-on'}]
    for(const point of catalogue){
      const next=await nextOptimStreamProbeAsync(undefined,catalogue,[],new Set(),{
        candidateKeys:new Set([candidateEncodingKey(point)]),maximumOutputBytesPerSecond:100
      })
      expect(next).toEqual(point)
    }
  })

  it('reuses exact ordinal lookup across interleaved roots and rejects malformed keys', () => {
    const root = { encoder:'nvenc_h265', gpuId:'a', preset:'p6', quality:18 }
    const other = { ...root, gpuId:'b' }
    const depth = { ...root, measuredBitDepth:10 as const }
    const control = { ...root, measuredEncoderControl:'spatial-aq-on' as const }
    const duplicate = { ...control }
    const otherQuality = { ...control, quality:18.5 }
    const otherControl = { ...other, measuredEncoderControl:'spatial-aq-on' as const }
    const controlOnly = { ...control, preset:'p7' }
    const catalogue = [control,other,depth,controlOnly,otherControl,duplicate,root,otherQuality]
    const index = indexActiveOptimStreamSearchCatalogue(catalogue)
    const key = candidateEncodingKey
    expect(index.exactPositions(key(control))).toEqual([0,5])
    expect(index.exactPositions(key(otherControl))).toEqual([4])
    expect(index.exactPositions(key(depth))).toEqual([2])
    expect(index.exactPositions(key(otherQuality))).toEqual([7])
    expect(index.exactPositions(key(root))).toEqual([6])
    for(const missing of [key({...root,quality:99}),key({...control,measuredBitDepth:8}),'not json',' '+key(control)])
      expect(index.exactPositions(missing)).toEqual([])
    expect(index.exactPositions(key(control))).toBe(index.exactPositions(key(control)))
  })

  it('retains only uninterrupted fresh concurrent timing for cold batch prediction',()=>{
    const history=new Map<string,{elapsedMs:number;predictedMaxMs:number;scoreCapacity:number}[]>()
    const fresh={elapsedMs:120,predictedMaxMs:100,scoreCapacity:1,compatibleTiming:true}
    recordCompatibleConcurrentProbeTiming(history,'devices',fresh)
    recordCompatibleConcurrentProbeTiming(history,'devices',{...fresh,elapsedMs:12,compatibleTiming:false})
    recordCompatibleConcurrentProbeTiming(history,'other',{...fresh,elapsedMs:5,compatibleTiming:false})
    recordCompatibleConcurrentProbeTiming(history,'devices',{...fresh,elapsedMs:110})
    expect([...history]).toEqual([['devices',[{elapsedMs:120,predictedMaxMs:100,scoreCapacity:1},
      {elapsedMs:110,predictedMaxMs:100,scoreCapacity:1}]]])
  })

  it.each(optimizationSolverKinds)('delegates both the first and subsequent choices to the live %s solver', async solverKind => {
    const first: CandidateEncodingParameters = { encoder: 'nvenc_h265', gpuId: 'gpu', preset: 'p7', quality: 20 }
    const second = { ...first, quality: 24 }
    const catalogue = [first, second]
    const attempted = new Set<string>()
    const measurements: MeasuredCandidate[] = []
    const context = { catalogue, measurements, attempted, profile: 'balanced' as const }
    const search = createOptimizationEngine(Infinity, solverKind)
    const solver = createOptimizationSolver(solverKind)
    const initial = await solver.nextProbe(undefined, context)
    expect(initial).toBeDefined()
    expect(await search.nextRound(undefined, context)).toEqual([initial])
    attempted.add(candidateEncodingKey(initial!))
    measurements.push({ ...initial!, outputBytes: 75, sampledDurationSeconds: 1,
      encodingDurationMs: 100, vmafMean: 95, vmafP5: 90, cambiMean: 0 })
    const expected = await solver.nextProbe(undefined, context)
    expect(await search.nextRound(undefined, context)).toEqual(expected ? [expected] : [])
    expect(search.checkDispatch(0)).toBe('deadline')
    expect(search.noProbeFits).toBe(true)
    expect(await search.nextRound(undefined, context)).toEqual([])
  })

  it('continues Lexicographic search after a size-rejected hardware seed with no score', async () => {
    const qsv = { encoder: 'qsv_h265', gpuId: 'intel', preset: 'medium', quality: 16 }
    const nvenc = { encoder: 'nvenc_h265', gpuId: 'nvidia', preset: 'p4', quality: 10 }
    const search = createOptimizationEngine(Infinity, 'lexicographic')
    const attempted = new Set<string>()
    const context = { catalogue: [qsv, nvenc], measurements: [], attempted, profile: 'balanced' as const }
    expect(await search.nextRound(undefined, context)).toEqual([qsv])
    attempted.add(candidateEncodingKey(qsv))
    expect(await search.nextRound(undefined, context)).toEqual([nvenc])
    attempted.add(candidateEncodingKey(nvenc))
    expect(await search.nextRound(undefined, context)).toEqual([])
  })

  it('covers distinct encoder and depth lanes before refining and continues past five live probes', async () => {
    const a = { encoder: 'nvenc_av1', gpuId: 'gpu', preset: 'p7', measuredBitDepth: 8 as const, quality: 18 }
    const b = { ...a, encoder: 'nvenc_h265', measuredBitDepth: 10 as const }
    const catalogue = [...Array.from({ length: 7 }, (_, i) => ({ ...a, quality: 18 + i })), b]
    const attempted = new Set<string>()
    const solver = createOptimizationSolver('lexicographic')
    const context = { catalogue, measurements: [], attempted, profile: 'balanced' as const }
    const first = (await solver.nextProbe(undefined, context))!
    attempted.add(candidateEncodingKey(first))
    expect(await solver.nextProbe(undefined, context)).toEqual(b)
    attempted.add(candidateEncodingKey(b))
    while (attempted.size < catalogue.length) {
      const next = await solver.nextProbe(undefined, context)
      expect(next).toBeDefined()
      attempted.add(candidateEncodingKey(next!))
    }
    expect(await solver.nextProbe(undefined, context)).toBeUndefined()
  })

  it('defers a predicted late dispatch without recording it as attempted or excluding cheaper candidates', async () => {
    const a = { encoder: 'nvenc_h265', gpuId: 'gpu', preset: 'p7', quality: 20 }
    const b = { ...a, encoder: 'nvenc_av1', quality: 21 }
    const forbidden = { ...a, quality: 22 }
    const seed:MeasuredCandidate = {...a,quality:19,outputBytes:70,sampledDurationSeconds:1,
      encodingDurationMs:100,vmafMean:96,vmafP5:92,cambiMean:0}
    const seedKey = candidateEncodingKey(seed)
    const attempted = new Set([seedKey])
    const allowed = new Set([candidateEncodingKey(a)])
    const context = { catalogue: [seed,a,b,b,forbidden], measurements: [seed], attempted, profile: 'balanced' as const,
      maximumOutputBytesPerSecond:100,
      probeOptions: { candidateKeys: allowed, probeWallMs: new Map([[seedKey,100]]) } }
    const search = createOptimizationEngine(performance.now() + 10_000)
    const selected = (await search.nextRound(undefined, context))[0]
    expect(selected).toEqual(a)
    expect(search.dispatchEstimateMs).toBeGreaterThan(50)
    expect(search.checkDispatch(50, selected)).toBe('predicted-no-fit')
    expect(search.noProbeFits).toBe(false)
    expect(attempted).toEqual(new Set([seedKey]))
    allowed.add(candidateEncodingKey(b))
    expect(await search.nextRound(undefined, context)).toEqual([b])
    attempted.add(candidateEncodingKey(b))
    expect(await search.nextRound(undefined, context)).toEqual([])
    expect(search.noProbeFits).toBe(true)
    expect(allowed).toEqual(new Set([candidateEncodingKey(a), candidateEncodingKey(b)]))
  })

  it('passes the size ceiling and candidate eligibility into live Lexicographic search', async () => {
    const a = { encoder: 'nvenc_h265', gpuId: 'gpu', preset: 'p7', quality: 20 }
    const b = { ...a, quality: 18 }, c = { ...a, quality: 22 }
    const solver = createOptimizationSolver('lexicographic')
    const context = { catalogue: [b, a, c], measurements: [{ ...a, outputBytes: 120, sampledDurationSeconds: 1,
      encodingDurationMs: 100, vmafMean: 99, vmafP5: 98, cambiMean: 0 }],
      attempted: new Set([candidateEncodingKey(a)]), profile: 'balanced' as const, maximumOutputBytesPerSecond: 100 }
    expect(await solver.nextProbe(undefined, context)).toEqual(b)
    expect(await solver.nextProbe(undefined, { ...context, probeOptions: {
      candidateKeys: new Set([candidateEncodingKey(c)]),
    } })).toEqual(c)
  })

  it('does not dispatch a declined probe or claim global convergence', async () => {
    const point: CandidateEncodingParameters = { encoder: 'nvenc_h265', gpuId: 'gpu', preset: 'p7', quality: 20 }
    const search = createOptimizationEngine(Infinity, 'anchored-replacement-experimental')
    const attempted = new Set<string>()
    const events: string[] = []
    const admission = createOptimStreamControlVerification(async () => { throw new Error('native control') }, [], 8, () => undefined)
    await search.run({
      catalogue: [point], measurements: [], attempted, admission, profile: 'balanced', nativeBitDepth: 8,
      ordered: false, enforceBudget: true, probeWallMs: new Map(),
      refineBeforeProbe: async (decision, nomination) => {
        expect(decision?.point).toEqual(point)
        expect(nomination).toEqual({ points: [point], scoreCapacity: 1, dispatchEstimates: [decision?.prediction?.probeWallMs ?? decision?.expectedProbeMs] })
        events.push('declined')
        return events.length === 1 ? 'defer-to-finalists' : false
      },
      async measure() { events.push('measured') },
      onExhausted: async () => { events.push('finalists') },
    })
    expect(attempted.size).toBe(0)
    expect(events).toEqual(['declined', 'finalists'])
    expect(search.deferredToFinalists).toBe(true)
    expect(search.economicStop).toBeUndefined()
    expect(search.stoppingEvidence(1, 0, false).reason).not.toBe('catalogue-exhausted')
    const unresolved=createOptimizationEngine(Infinity,'anchored-replacement-experimental')
    const unresolvedAttempted=new Set<string>()
    await unresolved.run({catalogue:[point],measurements:[],attempted:unresolvedAttempted,admission,profile:'balanced',nativeBitDepth:8,
      ordered:false,enforceBudget:true,probeWallMs:new Map(),
      refineBeforeProbe:async()=> 'unresolved-action-selection',
      async measure(){throw new Error('A declined action cannot be dispatched')},
    })
    expect(unresolvedAttempted.size).toBe(0)
    expect(unresolved.deferredToFinalists).toBe(false)
    expect(unresolved.economicStop).toBeUndefined()
    expect(unresolved.stoppingEvidence(1,0,false).reason).not.toBe('catalogue-exhausted')
  })

  it('bounds the first unpriced action with another legal alternative in a cold search', async () => {
    const a:CandidateEncodingParameters={encoder:'nvenc_h265',gpuId:'gpu',preset:'p4',quality:20}
    const b={...a,quality:21},catalogue=[a,b]
    const attempted=new Set<string>(), measurements:MeasuredCandidate[]=[]
    const admission=createOptimStreamControlVerification(async()=>{throw new Error('Unexpected native admission')},[],undefined,()=>undefined)
    const engine=createOptimizationEngine(performance.now()+10000,'anchored-replacement-experimental')
    const observed:CandidateEncodingParameters[]=[]
    await engine.run({catalogue,measurements,attempted,admission,profile:'balanced',ordered:false,enforceBudget:true,
      maximumCandidates:1,maximumOutputBytesPerSecond:100,probeWallMs:new Map(),
      feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
        recommendationAcquisition:true,recommendationSource:{sourceRate:100,retainedRate:0},economics:{sourceDurationSeconds:180},
        tuningWindowCosts:{observations:()=>[],remainingSeconds:()=>3,isPending:()=>false}},
      async measure(point,_,decision,signal,localTimeout){
        expect(decision?.coldUnpricedAlternativeCount).toBe(2)
        expect(localTimeout).toBeDefined()
        expect(signal?.aborted).toBe(false)
        observed.push(point)
        measurements.push({...point,outputBytes:60,sampledDurationSeconds:3,encodingDurationMs:20,vmafMean:95,vmafP5:90,cambiMean:0,incompleteMeasurement:false})
      }})
    expect(observed).toHaveLength(1)
  })
  it('continues to the distinct unpriced alternative on local expiry without parent cancellation', async () => {
    const a:CandidateEncodingParameters={encoder:'nvenc_h265',gpuId:'gpu',preset:'p4',quality:20}
    const b={...a,quality:21},catalogue=[a,b]
    const attempted=new Set<string>(), measurements:MeasuredCandidate[]=[]
    const admission=createOptimStreamControlVerification(async()=>{throw new Error('Unexpected native admission')},[],undefined,()=>undefined)
    const parent=new AbortController()
    const engine=createOptimizationEngine(performance.now()+1200,'anchored-replacement-experimental')
    const observed:CandidateEncodingParameters[]=[]
    await engine.run({catalogue,measurements,attempted,admission,profile:'balanced',ordered:false,enforceBudget:true,
      signal:parent.signal,maximumOutputBytesPerSecond:100,probeWallMs:new Map(),
      feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
        recommendationAcquisition:true,recommendationSource:{sourceRate:100,retainedRate:0},economics:{sourceDurationSeconds:180},
        tuningWindowCosts:{observations:()=>[],remainingSeconds:()=>3,isPending:()=>false}},
      async measure(point,_,decision,signal,localTimeout){
        observed.push(point)
        if(observed.length===1){
          expect(decision?.coldUnpricedAlternativeCount).toBe(2)
          expect(localTimeout).toBeDefined()
          await new Promise<never>((_,reject)=>signal!.addEventListener('abort',()=>reject(signal!.reason),{once:true}))
        }
        expect(parent.signal.aborted).toBe(false)
        measurements.push({...point,outputBytes:60,sampledDurationSeconds:3,encodingDurationMs:20,vmafMean:95,vmafP5:90,cambiMean:0,incompleteMeasurement:false})
      }})
    expect(observed).toHaveLength(2)
    expect(candidateEncodingKey(observed[0])).not.toBe(candidateEncodingKey(observed[1]))
    expect(measurements).toHaveLength(1)
  })
  it('dispatches one bounded unresolved observation with the exact protected priced quote', async () => {
    const run=await runBoundedUnknownEngine('complete',30000)
    expect(run.sawBoundedDecision).toBe(true)
    expect(run.observed[0]).toEqual(run.saver)
    expect(run.observed).toContainEqual(run.high)
    expect(run.observed.filter(point=>candidateEncodingKey(point)===candidateEncodingKey(run.saver))).toHaveLength(1)
    expect(run.localTimeouts).toHaveLength(1)
    expect(run.error).toBeUndefined()
  })
  it('protects the independently qualified upper timing reserve before an unresolved probe',async()=>{
    const {qualifyTuningTimingEnvelope,tuningQualificationCohortIdentity}=await import('../../../scripts/optimstream-adaptive-calibration.mjs')
    const hash=(n:number)=>n.toString(16).padStart(64,'0')
    const training=[hash(1),hash(2)],calibration=Array.from({length:19},(_,i)=>hash(i+3)),validation=[hash(22)]
    const currentSourceKey=hash(95),compatibilityIdentity=hash(90),timingEvidenceScope=hash(97)
    const groups=Object.fromEntries([...training,...calibration,...validation,currentSourceKey].map((key,i)=>[key,`declared-group-${i}`]))
    const predictionClass='bracket-supported',maximumCqBracketDistance=0
    const cohort={state:'collecting',planId:1,plan:{policyScope:hash(92),scope:hash(93),training,calibration,validation,
      independentTitleGroups:groups,priorEvidence:{sourceKeys:[],fingerprint:hash(92)},independenceEvidenceIdentity:hash(94),
      timingPolicies:[{compatibilityIdentity,predictionClass,maximumCqBracketDistance}]}}
    const cohortIdentity=tuningQualificationCohortIdentity(cohort)
    // Ordered dispatch and newly observed physical settlement pairs are passed
    // to the real independent-group calibrator; no fabricated support result.
    const events=[...calibration,...validation].map((source,index)=>{
      const expectedIncrementalMs=1000,actualPhysicalElapsedMs=2000
      const dispatch={identity:hash(100+index),sourceKey:source,scope:hash(96+index),cohortIdentity,
        timingQualification:{availability:'available',compatibilityIdentity,predictionClass,cqBracketDistance:0}}
      const pricedSlot={scope:hash(91),slot:index,expectedIncrementalMs}
      const settlement={identity:hash(200+index),newlyObserved:true,actualPhysicalElapsedMs,timingCompatibility:compatibilityIdentity}
      return {kind:'matched-window-timing',residual:{dispatch,pricedSlot,settlement,
        actualOverPredictedLogRatio:Math.log(actualPhysicalElapsedMs/expectedIncrementalMs)}}
    })
    const qualified=qualifyTuningTimingEnvelope({timingEvidence:{timingScope:timingEvidenceScope,excludedSource:currentSourceKey,events,completeMatchedEvidence:false},
      cohort,currentSourceKey,compatibilityIdentity,timingEvidenceScope,predictionClass,maximumCqBracketDistance,alpha:.05})
    expect(qualified.status).toBe('available')
    expect(qualified.multiplier).toBe(2)
    const run=await runBoundedUnknownEngine('complete',25000,{upperMultiplier:qualified.multiplier!,
      verifiedIndependentTitleGroups:qualified.calibrationGroups!,supportEvidenceIdentity:qualified.supportEvidenceIdentity!})
    expect(run.sawBoundedDecision).toBe(true)
    expect(run.observed[0]).toEqual(run.saver)
    expect(run.observed).toContainEqual(run.high)
    expect(run.localTimeouts).toHaveLength(1)
    expect(run.error).toBeUndefined()
  })
  it('reselects the actual protected priced probe when its quote consumes the remaining allowance',async()=>{
    const run=await runBoundedUnknownEngine('reselect',30000)
    expect(run.error).toBeUndefined()
    expect(run.sawBoundedDecision).toBe(true)
    expect(run.reselected).toBe(1)
    expect(run.observed).toEqual([run.high])
    expect(run.localTimeouts).toHaveLength(0)
  })
  it('rechecks the deadline before dispatching a stale bounded nomination',async()=>{
    const run=await runBoundedUnknownEngine('stale-deadline',30000)
    expect(run.sawBoundedDecision).toBe(true)
    expect(run.observed).toEqual([])
  })
  it('expires one bounded local action and resumes with its protected priced probe',async()=>{
    const run=await runBoundedUnknownEngine('local-expiry',5000)
    expect(run.observed).toEqual([run.saver,run.high])
    expect(run.localTimeouts).toHaveLength(1)
    expect(run.localTimeouts[0].aborted).toBe(true)
    expect(run.error).toBeUndefined()
  })
  it('propagates parent cancellation without treating it as a local censor',async()=>{
    const run=await runBoundedUnknownEngine('parent-cancel',5000)
    expect(run.error).toBe(run.cancellation)
    expect(run.observed).toEqual([run.saver])
    expect(run.localTimeouts).toHaveLength(1)
    expect(run.localTimeouts[0].aborted).toBe(false)
    expect(run.parent.signal.aborted).toBe(true)
  })
  it('resumes only the admitted partial coordinate at the cap and reassembles a committed prefix without price', async () => {
    const a:CandidateEncodingParameters={encoder:'nvenc_h265',gpuId:'gpu',preset:'p4',quality:20}
    const b={...a,quality:21},catalogue=[a,b]
    for(const restart of [false,true]){
      const pending=new Set<string>(),attempted=new Set<string>(),measurements:MeasuredCandidate[]=[]
      const admission=createOptimStreamControlVerification(async()=>{throw new Error('Unexpected native admission')},[],undefined,()=>undefined)
      const events:string[]=[]
      let first:CandidateEncodingParameters|undefined
      if(restart){first=a;pending.add(candidateEncodingKey(a));attempted.add(candidateEncodingKey(a));admission.restoreStrictWindow(a)}
      const engine=createOptimizationEngine(Infinity,'anchored-replacement-experimental')
      await engine.run({catalogue,measurements,attempted,admission,profile:'balanced',ordered:false,enforceBudget:true,
        maximumCandidates:1,maximumOutputBytesPerSecond:100,probeWallMs:new Map(),
        feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
          recommendationAcquisition:true,recommendationSource:{sourceRate:100,retainedRate:0},economics:{sourceDurationSeconds:180},
          tuningWindowCosts:{observations:()=>first?[{point:first,elapsedMs:56906,durationSeconds:1}]:[],
            remainingSeconds:key=>pending.has(key)?restart?0:2:3,isPending:key=>pending.has(key)}},
        async measure(point,_,decision){
          const key=candidateEncodingKey(point)
          events.push(key)
          if(!first){first=point;pending.add(key);return {reusedWindowCount:0,partialTuning:true}}
          expect(point).toEqual(first)
          if(restart){expect(decision?.expectedProbeMs).toBeUndefined();expect(decision?.prediction).toBeUndefined()}
          pending.delete(key)
          measurements.push({...point,outputBytes:60,sampledDurationSeconds:3,encodingDurationMs:20,vmafMean:95,vmafP5:90,cambiMean:0,incompleteMeasurement:false})
          return {reusedWindowCount:restart?3:1}
        }})
      expect(events).toEqual(Array(restart?1:2).fill(candidateEncodingKey(first!)))
      expect(admission.liveProbeCount).toBe(1)
      expect(attempted.size).toBe(1)
      expect(measurements).toHaveLength(1)
      expect(pending.size).toBe(0)
    }
  })
  it('uses observed screening evidence in one nominal terminal acquisition',async()=>{
    const lane=(gpuId:string,quality:number):CandidateEncodingParameters=>({encoder:'nvenc_av1',gpuId,preset:'p1',quality,measuredBitDepth:10})
    const a=[lane('gpu-a',20),lane('gpu-a',40)],b=[lane('gpu-b',20),lane('gpu-b',40)],seeds=[...a,...b]
    const candidates=[lane('gpu-a',30),lane('gpu-b',30)]
    const attempted=new Set(seeds.map(candidateEncodingKey))
    const rejected:MeasuredCandidate[]=seeds.map(point=>({...point,outputBytes:50,sampledDurationSeconds:1,encodingDurationMs:1000,
      vmafMean:85,vmafP5:78,cambiMean:0,incompleteMeasurement:true,qualityRejectedReason:'weighted panel impossible'}))
    const gates=[{vmafMean:95,vmafP5:92},{vmafMean:93,vmafP5:88}]
    const run=async(preferred:string,bounded:boolean,forecastModel:'gp'|'linear-cq'='gp')=>{
      let decision:Parameters<NonNullable<NonNullable<Parameters<typeof nextOptimStreamProbeAsync>[4]>['onDecision']>>[0]|undefined
      const point=await nextOptimStreamProbeAsync(undefined,[...seeds,...candidates],rejected,attempted,{
        posteriorCache:createOptimStreamPosteriorCache({forecastModel}),maximumOutputBytesPerSecond:100,...(bounded?{timeBudget:{remainingMs:300000,enforceDispatchFit:true}}:{}),onDecision:x=>{decision=x},
        feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',primaryQualityGate:{vmafMean:95,vmafP5:92},recommendationAcquisition:true,recommendationSource:{sourceRate:100,retainedRate:0},
          recommendationTier:()=>undefined,economics:{sourceDurationSeconds:180},tuningWindowCosts:{observations:()=>seeds.map(point=>({point,elapsedMs:1000,durationSeconds:1})),
            remainingSeconds:()=>3,isPending:()=>false,screening:{gates,windowSeconds:()=>1,observations:()=>seeds.map(point=>({point,
              upperMean:point.gpuId===preferred?92:82,upperP5:(point.gpuId===preferred?86:72)-(point.quality-20)/10,elapsedMs:1000,durationSeconds:1}))}}}})
      if(forecastModel==='gp')expect(decision?.terminalAcquisitionBound?.gainPerSecondUpper).toBeGreaterThan(0)
      else {
        const quote=decision?.terminalAcquisitionBound
        expect(Number.isFinite(quote?.logSurvivalProbability)).toBe(true)
        expect(quote?.gainPerSecondUpper).toBe(Math.exp(quote!.logGainPerSecondUpper))
      }
      expect(decision?.priority).toBeUndefined()
      expect(decision?.prediction?.recommendationAcquisition).toBeUndefined();expect(decision?.economicStop).toBeUndefined()
      return point
    }
    for(const bounded of [true,false]){expect(await run('gpu-a',bounded)).toEqual(candidates[0]);expect(await run('gpu-b',bounded)).toEqual(candidates[1])}
    for(const bounded of [true,false]){expect(await run('gpu-a',bounded,'linear-cq')).toEqual(candidates[0]);expect(await run('gpu-b',bounded,'linear-cq')).toEqual(candidates[1])}
  })

  it('retains terminal acquisition and the next pending window after a sealed Space Saver', async () => {
    const lane = (quality:number):CandidateEncodingParameters => ({encoder:'nvenc_av1',gpuId:'gpu',preset:'p1',quality,measuredBitDepth:10})
    const seed = lane(20), candidate = lane(15)
    const lower: MeasuredCandidate = {...seed,outputBytes:50,sampledDurationSeconds:1,encodingDurationMs:1000,
      vmafMean:94,vmafP5:90,cambiMean:0,incompleteMeasurement:false}
    const receipts:OptimStreamProbeDecision[]=[]
    const decision = await nextOptimStreamProbeAsync(undefined,[seed,candidate],[lower],new Set([candidateEncodingKey(seed)]),{
      maximumOutputBytesPerSecond:100,onDecision:receipt=>receipts.push(receipt),
      feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',primaryQualityGate:{vmafMean:95,vmafP5:92},recommendationAcquisition:true,recommendationSource:{sourceRate:100,retainedRate:0},
        recommendationTier:()=> 'space-saver',economics:{sourceDurationSeconds:180},
        tuningWindowCosts:{
          observations:()=>[{point:seed,elapsedMs:1000,durationSeconds:1}],remainingSeconds:()=>3,isPending:()=>false,
          screening:{
            gates:[{vmafMean:95,vmafP5:92},{vmafMean:93,vmafP5:88}],windowSeconds:()=>1,
            observations:()=>[{point:seed,upperMean:98,upperP5:91.88,elapsedMs:1000,durationSeconds:1}]
          }
        }
      }
    })
    expect(decision).toEqual(candidate)
    // One measured CQ does not price an extrapolation.
    expect(receipts[0].terminalAcquisitionBound).toBeUndefined()
    expect(receipts[0].expectedProbeMs).toBeUndefined()
    expect(receipts[0].prediction?.recommendationAcquisition).toBeUndefined()
    const candidateKey=candidateEncodingKey(candidate)
    const nextReceipts:OptimStreamProbeDecision[]=[]
    const bounds=[{point:seed,upperMean:98,upperP5:91.88,elapsedMs:1000,durationSeconds:1},
      {point:candidate,upperMean:98.667489,upperP5:92.785069,elapsedMs:3596.674,durationSeconds:1}]
    const continued=await nextOptimStreamProbeAsync(undefined,[seed,candidate],[lower],new Set([candidateEncodingKey(seed),candidateKey]),{
      maximumOutputBytesPerSecond:100,onDecision:receipt=>nextReceipts.push(receipt),
      feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',primaryQualityGate:{vmafMean:95,vmafP5:92},recommendationAcquisition:true,recommendationSource:{sourceRate:100,retainedRate:0},
        recommendationTier:()=> 'space-saver',economics:{sourceDurationSeconds:180},tuningWindowCosts:{
          observations:()=>bounds,remainingSeconds:key=>key===candidateKey?2:undefined,nextWindowSeconds:key=>key===candidateKey?1:undefined,isPending:key=>key===candidateKey,
          screening:{gates:[{vmafMean:95,vmafP5:92},{vmafMean:93,vmafP5:88}],windowSeconds:()=>1,observations:()=>bounds}
        }}
    })
    expect(continued).toEqual(candidate)
    expect(nextReceipts[0].terminalAcquisitionBound?.survivalProbability).toBe(1)
    expect(nextReceipts[0].expectedProbeMs).toBeGreaterThan(0)
  })

  it('keeps virgin hardware coverage eligible when first-window evidence exists only in another lane',async()=>{
    const seed:CandidateEncodingParameters={encoder:'nvenc_av1',gpuId:'a',preset:'p1',quality:30,measuredBitDepth:10}
    const virgin:CandidateEncodingParameters={...seed,gpuId:'b',quality:24}
    const rejected:MeasuredCandidate={...seed,outputBytes:50,sampledDurationSeconds:1,encodingDurationMs:1000,vmafMean:75,vmafP5:70,cambiMean:0,incompleteMeasurement:true,qualityRejectedReason:'exact physical rejection'}
    const gates=[{vmafMean:95,vmafP5:92},{vmafMean:93,vmafP5:88}]
    const receipts:OptimStreamProbeDecision[]=[]
    const result=await nextOptimStreamProbeAsync(undefined,[seed,virgin],[rejected],new Set([candidateEncodingKey(seed)]),{
      maximumOutputBytesPerSecond:100,timeBudget:{remainingMs:300000,enforceDispatchFit:true},onDecision:x=>receipts.push(x),
      feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',recommendationAcquisition:true,primaryQualityGate:gates[0],
        recommendationTier:()=>undefined,recommendationSource:{sourceRate:100,retainedRate:0},economics:{sourceDurationSeconds:180},
        tuningWindowCosts:{observations:()=>[{point:seed,elapsedMs:1000,durationSeconds:1}],remainingSeconds:()=>3,nextWindowSeconds:()=>1,isPending:()=>false,
          screening:{gates,windowSeconds:()=>1,observations:()=>[{point:seed,upperMean:80,upperP5:70,elapsedMs:1000,durationSeconds:1}]}}}
    })
    expect(result).toEqual(virgin)
    expect(receipts[0].terminalAcquisitionBound).toBeUndefined()
    expect(receipts[0].economicStop).toBeUndefined()
  })

  it('keeps hardware quality discovery first after prior hardware windows are rejected', async () => {
    const rejected:CandidateEncodingParameters={encoder:'qsv_h265',gpuId:'intel',preset:'veryfast',quality:6,measuredBitDepth:8}
    const alternative:CandidateEncodingParameters={encoder:'nvenc_h265',gpuId:'nvidia',preset:'p1',quality:6,measuredBitDepth:8}
    const other:CandidateEncodingParameters={encoder:'libaom_av1',preset:'4',quality:32,measuredBitDepth:8}
    const values=[98.670335,87.341725,92.651837,87.864854,94.956335,86.539503,93.307361,86.759909,94.945802,87.44363,92.066929,85.019921,94.964238,86.073298,92.318237,87.184662,94.925827,85.74966,93.082589,87.126556,95.112411,88.387843,92.64443,94.774874]
    const wallMs=[2402.225,2141.633,2151.392,2272.837,2357.387,2350.594,2166.119,1880.621,2374.287,1762.828]
    const controls=[undefined,'qsv-lookahead-16','qsv-lookahead-16+qsv-adaptive-b-on','qsv-lookahead-16+qsv-rdo-on',
      'qsv-lookahead-32','qsv-lookahead-32+qsv-adaptive-b-on','qsv-lookahead-32+qsv-rdo-on','qsv-adaptive-b-on','qsv-adaptive-b-on+qsv-rdo-on','qsv-rdo-on']
    const encodeMs=[973.0699,923.1674,916.085,924.5515,992.8855,1128.5261,897.5355,741.8169,855.0545,730.956]
    const rows:MeasuredCandidate[]=controls.map((measuredEncoderControl,i)=>({...rejected,measuredEncoderControl,outputBytes:2674360,
      sampledDurationSeconds:1.001,encodingDurationMs:encodeMs[i],vmafMean:values.reduce((a,b)=>a+b,0)/values.length,vmafP5:85.74966,
      cambiMean:6.906235125,incompleteMeasurement:true,qualityRejectedReason:'Selected tuning panel cannot reach any configured primary quality gate even with perfect remaining scores'}))
    const attempted=new Set(rows.map(candidateEncodingKey))
    const upper=selectedPanelPrimaryUpperBound([{sampleIndex:0,sampledDurationSeconds:1.001,vmafScores:values,screeningOnly:false}],[1.001,1.001,1.001],[.5,1,1/6])!
    const gates=[{vmafMean:95,vmafP5:92},{vmafMean:93,vmafP5:88}]
    expect(gates.every(g=>upper.vmafMean<g.vmafMean||upper.vmafP5<g.vmafP5)).toBe(true)
    const qsvPending={...rejected,quality:6.5}
    const decisions:OptimStreamProbeDecision[]=[]
    const options={maximumOutputBytesPerSecond:1900000,timeBudget:{remainingMs:300000,enforceDispatchFit:true},onDecision:(value:OptimStreamProbeDecision)=>decisions.push(value),
      feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference' as const,
        recommendationAcquisition:true,primaryQualityGate:gates[0],recommendationTier:()=>undefined,recommendationSource:{sourceRate:2000000,retainedRate:100000},economics:{sourceDurationSeconds:180},
        tuningWindowCosts:{observations:()=>rows.map((point,i)=>({point,elapsedMs:wallMs[i],durationSeconds:1.001})),remainingSeconds:()=>3.003,nextWindowSeconds:()=>undefined,isPending:()=>false,
          screening:{gates,windowSeconds:()=>1.001,observations:()=>rows.map((point,i)=>({point,upperMean:upper.vmafMean,upperP5:upper.vmafP5,elapsedMs:wallMs[i],durationSeconds:1.001}))}}}}
    const catalogue=[...rows,qsvPending,alternative,other]
    const first=await nextOptimStreamProbeAsync(undefined,catalogue,rows,attempted,options)
    const reversed=await nextOptimStreamProbeAsync(undefined,[...catalogue].reverse(),rows,attempted,options)
    expect(first).toEqual(alternative)
    expect(reversed).toEqual(first)
    expect(decisions).toHaveLength(2)
    for(const decision of decisions){
      expect(decision.expectedProbeMs).toBeUndefined()
      expect(decision.priority).toBeUndefined()
      expect(decision.acquisitionScope?.observationalCoverage).toMatchObject({screenedHardwareLanes:1,observedHardwareLanes:0,selectedPending:true})
      expect(decision.economicStop).toBeUndefined()
    }
  })

  it('continues cold acquisition after every initial weighted-panel seed is definitively rejected', async () => {
    const seeds: CandidateEncodingParameters[] = [
      {encoder:'qsv_h265',gpuId:'gpu-a',preset:'veryfast',quality:16,measuredBitDepth:8},
      ...([8,10] as const).flatMap(measuredBitDepth=>(['nvenc_av1','nvenc_h265'] as const).map(encoder=>
        ({encoder,gpuId:'gpu-b',preset:'p1',quality:32,measuredBitDepth})))
    ]
    const remaining = seeds.map(seed=>({...seed,quality:seed.quality-2}))
    const rejected: MeasuredCandidate[] = seeds.map(point=>({...point,outputBytes:50,sampledDurationSeconds:1,encodingDurationMs:1000,
      vmafMean:85,vmafP5:78,cambiMean:0,incompleteMeasurement:true,qualityRejectedReason:'selected-panel impossible'}))
    const attempted = new Set(seeds.map(candidateEncodingKey))
    let decision: Parameters<NonNullable<NonNullable<Parameters<typeof nextOptimStreamProbeAsync>[4]>['onDecision']>>[0] | undefined
    const point=await nextOptimStreamProbeAsync(undefined,[...seeds,...remaining],rejected,attempted,{
      maximumOutputBytesPerSecond:100,timeBudget:{remainingMs:300000,enforceDispatchFit:true},onDecision:value=>{decision=value},
      feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
        recommendationAcquisition:true,primaryQualityGate:{vmafMean:95,vmafP5:92},recommendationSource:{sourceRate:100,retainedRate:0},
        economics:{sourceDurationSeconds:180},tuningWindowCosts:{observations:()=>seeds.map(point=>({point,elapsedMs:1000,durationSeconds:1})),
          remainingSeconds:()=>3,isPending:()=>false}}})
    expect(remaining.map(candidateEncodingKey)).toContain(candidateEncodingKey(point!))
    expect(attempted.has(candidateEncodingKey(point!))).toBe(false)
    expect(rejected.every(row=>!isComparableOptimStreamObservation(row))).toBe(true)
    expect(decision?.acquisitionScope?.observationalCoverage).toMatchObject({admittedHardwareLanes:5,observedHardwareLanes:0,pendingUnobservedLanes:0})
    expect(decision?.economicStop).toBeUndefined()
    expect(decision?.calibratedOptimalityGapUpperBound).toBeUndefined()
  })

  it('distinguishes BSG pending HEVC lane coverage from completed observations and respects remaining cost', async () => {
    // The BSG v97 first completed AV1 seed and pending HEVC10 slot were
    // actual observations; only full AV1 scores enter the comparable panel.
    const av1:CandidateEncodingParameters={encoder:'nvenc_av1',gpuId:'win-d3d11-10de-2c05',preset:'p1',quality:31.5,measuredBitDepth:8}
    const next={...av1,quality:23.5}
    const hevc:CandidateEncodingParameters={encoder:'nvenc_h265',gpuId:av1.gpuId,preset:'p1',quality:25.5,measuredBitDepth:10}
    const row:MeasuredCandidate={...av1,outputBytes:215534,sampledDurationSeconds:3.0000009,encodingDurationMs:1575.5455,
      vmafMean:85.71332972222223,vmafP5:78.60798,cambiMean:7.344271811111116,incompleteMeasurement:false,
      pooledStructuralVmaf:{frames:90,vmafMean:88.10883220000004,vmafP5:82.296863}}
    // Exact first three BSG AV1 observations bracket the video byte cap.
    const seeds:MeasuredCandidate[]=[
      {...row,quality:63,outputBytes:26555,encodingDurationMs:1677.1572,vmafMean:29.26560993333332,vmafP5:12.874167,cambiMean:6.0758871,
        pooledStructuralVmaf:{frames:90,vmafMean:34.409145566666666,vmafP5:16.590143}},
      {...row,quality:.5,outputBytes:2781952,encodingDurationMs:1452.3915,vmafMean:95.2327195222222,vmafP5:88.256512,cambiMean:6.413525155555556,
        pooledStructuralVmaf:{frames:90,vmafMean:94.65311659999999,vmafP5:87.786258}},
      row]
    const catalogue=[...seeds,next,hevc],attempted=new Set([...seeds,hevc].map(candidateEncodingKey))
    const cap=157966.16231647634
    const run=async (partialElapsedMs:number,complete=false,shadow=false)=>{
      let decision:Parameters<NonNullable<Parameters<typeof nextOptimStreamProbeAsync>[4]['onDecision']>>[0]|undefined
      // Reuse the actual completed AV1 lane to show another partial
      // coordinate in an observed lane receives no coverage preference.
      const partial=complete?next:hevc
      const point=await nextOptimStreamProbeAsync(undefined,complete?[...seeds,next]:catalogue,seeds,
        complete?new Set([...seeds,next].map(candidateEncodingKey)):attempted,{
        posteriorCache:createOptimStreamPosteriorCache({forecastModel:'gp'}),maximumOutputBytesPerSecond:cap,timeBudget:{remainingMs:300000,enforceDispatchFit:true},
        onDecision:value=>{decision=value},
        feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'symmetric-filtered',
          primaryQualityGate:{vmafMean:93,vmafP5:88},recommendationAcquisition:true,
          recommendationSource:{sourceRate:cap,retainedRate:0},economics:{sourceDurationSeconds:180},
          ...(shadow?{jointPayoffIntegration:{method:'gauss-hermite',mode:'shadow'}}:{}),
          // Counterfactual cost controls use Freedom's real priced probe (15.406s)
          // and first-slot duration (57.976s), not claimed BSG elapsed timings.
          tuningWindowCosts:{observations:()=>[...seeds.map(point=>({point,elapsedMs:15406,durationSeconds:3})),
            {point:partial,elapsedMs:partialElapsedMs,durationSeconds:1}],
            remainingSeconds:key=>key===candidateEncodingKey(partial)?2:3,
            isPending:key=>key===candidateEncodingKey(partial)}}})
      return {point,decision}
    }
    // A genuinely priced comparable probe wins even over cheap unresolved
    // lane coverage; the unobserved lane remains explicitly pending.
    const cheap=await run(4361.856,false,true)
    expect(cheap.point).toEqual(next)
    expect(cheap.decision?.acquisitionScope?.observationalCoverage).toMatchObject({admittedHardwareLanes:2,observedHardwareLanes:1,pendingUnobservedLanes:1})
    expect(cheap.decision?.acquisitionScope?.observationalCoverage?.selectedPending).toBeUndefined()
    expect(cheap.decision?.priority).toBeGreaterThan(0)
    const expensive=await run(57976,false,true)
    expect(expensive.point).toEqual(next)
    expect(expensive.decision?.priority).toBeGreaterThan(0)
    expect(expensive.decision?.acquisitionScope?.observationalCoverage?.selectedPending).toBeUndefined()
    const coldCheap=await run(4361.856)
    expect([next,hevc]).toContainEqual(coldCheap.point)
    expect(coldCheap.decision?.priority).toBeUndefined()
    expect(coldCheap.decision?.acquisitionScope?.observationalCoverage?.selectedPending).toBeUndefined()
    const coldExpensive=await run(57976)
    expect(coldExpensive.point,JSON.stringify({priority:coldExpensive.decision?.priority,expectedProbeMs:coldExpensive.decision?.expectedProbeMs,coverage:coldExpensive.decision?.acquisitionScope?.observationalCoverage,phase:coldExpensive.decision?.recommendationPhase?.phase,firstAdmissible:coldExpensive.decision?.recommendationPhase?.firstAdmissibleDiscovery})).toEqual(next)
    expect(coldExpensive.decision?.priority).toBeUndefined()
    expect(coldExpensive.decision?.acquisitionScope?.observationalCoverage?.selectedPending).toBeUndefined()
    expect(coldExpensive.decision?.expectedProbeMs).toBeLessThan(57_976)
    const complete=await run(4361.856,true)
    expect(complete.point).toEqual(next)
    expect(complete.decision?.acquisitionScope?.observationalCoverage).toMatchObject({admittedHardwareLanes:1,observedHardwareLanes:1,pendingUnobservedLanes:0})
  })

  it('runs the same ordered and adaptive dispatch lifecycle through the production engine', async () => {
    const first: CandidateEncodingParameters = { encoder: 'nvenc_h265', gpuId: 'gpu', preset: 'p7', quality: 20, measuredBitDepth: 8 }
    const second = { ...first, quality: 24 }
    const catalogue = [first, second]
    const run = async (ordered: boolean) => {
      const attempted = new Set<string>()
      const measurements: MeasuredCandidate[] = []
      const events: string[] = []
      const admission = createOptimStreamControlVerification(async () => { throw new Error('native controls need no smoke probe') }, [], 8, () => undefined)
      await createOptimizationEngine(Infinity).run({
        catalogue, measurements, attempted, admission, profile: 'balanced', nativeBitDepth: 8,
        ordered, enforceBudget: true, probeWallMs: new Map(),
        async measure(point) {
          events.push(`measure-${point.quality}`)
          measurements.push({ ...point, outputBytes: 75, sampledDurationSeconds: 1, encodingDurationMs: 100, vmafMean: 95, vmafP5: 90, cambiMean: 0 })
        },
        afterMeasurement: async () => { events.push('audit') },
        onExhausted: async () => { events.push('exhausted') },
      })
      expect(attempted.size).toBe(2)
      expect(admission.liveProbeCount).toBe(2)
      return events
    }
    expect(await run(true)).toEqual(['measure-20', 'audit', 'measure-24', 'audit', 'exhausted'])
    const adaptive = await run(false)
    expect(adaptive.filter(event => event.startsWith('measure-')).sort()).toEqual(['measure-20', 'measure-24'])
    expect(adaptive.filter(event => !event.startsWith('measure-'))).toEqual(['audit', 'audit', 'exhausted'])
  })

  it('respects the live measurement limit without reserving an encoder order', async () => {
    const gpu: CandidateEncodingParameters = { encoder: 'nvenc_h265', gpuId: 'gpu', preset: 'p7', quality: 20, measuredBitDepth: 8 }
    const secondGpu: CandidateEncodingParameters = { ...gpu, quality: 24 }
    const software: CandidateEncodingParameters = { encoder: 'x265', preset: 'medium', quality: 20, measuredBitDepth: 8 }
    const run = async (maximumCandidates: number, catalogue = [gpu, secondGpu, software]) => {
      const measurements: MeasuredCandidate[] = []
      const attempted = new Set<string>()
      const admission = createOptimStreamControlVerification(async () => { throw new Error('Unexpected control probe') }, [], 8, () => undefined)
      await createOptimizationEngine(Infinity).run({
        catalogue, measurements, attempted, admission, profile: 'balanced', nativeBitDepth: 8,
        ordered: false, enforceBudget: true, maximumCandidates, probeWallMs: new Map(),
        async measure(point) {
          measurements.push({ ...point, outputBytes: 75, sampledDurationSeconds: 1,
            encodingDurationMs: 100, vmafMean: 95, vmafP5: 90, cambiMean: 0 })
        },
      })
      expect(admission.liveProbeCount).toBe(maximumCandidates)
      return measurements
    }
    const one=await run(1),two=await run(2)
    const eligible=new Set([gpu,secondGpu,software].map(candidateEncodingKey))
    expect(one).toHaveLength(1)
    expect(two).toHaveLength(2)
    expect(new Set(two.map(candidateEncodingKey)).size).toBe(2)
    expect([...one,...two].every(point=>eligible.has(candidateEncodingKey(point)))).toBe(true)
    expect((await run(2, [gpu, secondGpu])).map(point => point.encoder)).toEqual(['nvenc_h265', 'nvenc_h265'])
  })

  it('exposes interchangeable lexicographic, adaptive, and constrained Pareto solvers', async () => {
    expect(createOptimizationSolver('lexicographic')).toBeInstanceOf(LexicographicOptimizationSolver)
    expect(createOptimizationSolver('current-adaptive')).toBeInstanceOf(CurrentAdaptiveOptimizationSolver)
    expect(createOptimizationSolver('constrained-pareto')).toBeInstanceOf(ConstrainedParetoOptimizationSolver)
    expect(createOptimizationSolver('hierarchical-family')).toBeInstanceOf(HierarchicalFamilyOptimizationSolver)
    const catalogue: CandidateEncodingParameters[] = [
      { encoder: 'nvenc_h265', gpuId: 'gpu', preset: 'p7', quality: 20 },
      { encoder: 'nvenc_h265', gpuId: 'gpu', preset: 'p7', quality: 24 },
    ]
    const solver = createOptimizationSolver('current-adaptive')
    expect(await solver.nextProbe(undefined, { catalogue, measurements: [], attempted: new Set(), profile: 'balanced' })).toEqual(catalogue[0])
  })

  it('reports TTL’s three canonical choices without treating a v1 score as calibrated', () => {
    const candidate: MeasuredCandidate = {
      encoder: 'nvenc_h265', gpuId: 'gpu', preset: 'p7', quality: 20,
      outputBytes: 75, sampledDurationSeconds: 1, vmafMean: 94, vmafP5: 89,
      cambiMean: 9, incompleteMeasurement: false, encodingDurationMs: 250,
    }
    const source = { complete: true, sourceSize: 1000, sourceDurationSeconds: 10, nonVideoBytesPerSecond: 10 }
    const choices = summarizeMeasuredOptimizationQualityChoices({ ...source, candidates: [candidate] })
    expect(choices.map(({ profile, label, status }) => [profile, label, status])).toEqual([
      ['transparent', 'Higher fidelity', 'available'],
      ['balanced', 'Balanced', 'available'],
      ['maximum_savings', 'Smaller file', 'available'],
    ])
    expect(choices[2]).toMatchObject({ estimatedOutputBytes: 850, estimatedSavingsBytes: 150,
      estimatedSavingsPercent: 15, estimatedEncodingSeconds: 2.5, candidate: { gpuId: 'gpu', quality: 20 } })
    expect(summarizeMeasuredOptimizationQualityChoices({ ...source, maximumVideoBytesPerSecond: 70, candidates: [candidate] })
      .every(choice => choice.status === 'no_positive_savings')).toBe(true)
    const unavailableEffort = summarizeMeasuredOptimizationQualityChoices({ ...source,
      candidates: [{ ...candidate, encodingDurationMs: undefined }] })[2]
    expect(unavailableEffort.estimatedEncodingSeconds).toBeUndefined()
    expect(unavailableEffort.estimatedEncodingSecondsUnavailableReason)
      .toBe('compatible-sampled-encode-effort-unavailable')
    expect(summarizeMeasuredOptimizationQualityChoices({ ...source, nonVideoBytesPerSecond: undefined, candidates: [candidate] })
      .every(choice => choice.status === 'measurement_incomplete' && choice.estimatedSavingsBytes === undefined)).toBe(true)
    const oversized = summarizeMeasuredOptimizationQualityChoices({ ...source, candidates: [{ ...candidate, outputBytes: 91 }] })
    expect(oversized[2].status).toBe('no_positive_savings')
    const v1: MeasuredCandidate = { ...candidate, vmafMean: 99, vmafP5: 99, cambiMean: 0,
      metricBasis: { model: 'vmaf_v1.0.16_3d0h', domain: 'sdr', vmafMaximum: 100, qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' } }
    expect(summarizeMeasuredOptimizationQualityChoices({ ...source, candidates: [v1] }).every(choice =>
      choice.status === 'available' && choice.qualification === 'relative-sample-recommendation' && choice.candidate)).toBe(true)
  })
  it('offers registered control and depth lanes for every preset, without probing during catalogue construction', () => {
    const base = ['p4', 'p6', 'p7'].map(preset => ({ encoder: 'nvenc_h265', gpuId: 'gpu', preset, quality: 18, measuredBitDepth: 8 as const }))
    const expanded = buildOptimStreamControlCatalogue(base, 8, true)
    for (const point of base) {
      expect(expanded).toContainEqual({ ...point, measuredBitDepth: 10, measuredEncoderControl: 'spatial-aq-on' })
      expect(expanded).toContainEqual({ ...point, measuredBitDepth: 10 })
    }
    expect(new Set(expanded.map(candidateEncodingKey)).size).toBe(expanded.length)
    expect(buildOptimStreamControlCatalogue(base, 8, false).every(point => point.measuredBitDepth === 8)).toBe(true)
  })

  it('retains legal multi-axis controls while pruning conflicting control supersets', () => {
    const base = { encoder: 'nvenc_h265', gpuId: 'gpu', preset: 'p6', quality: 18, measuredBitDepth: 8 as const }
    const controls = buildOptimStreamControlCatalogue([base], 8, false).map(point => point.measuredEncoderControl)
    const prefix = 'lookahead-off+temporal-aq-off+spatial-aq-on+b-refs-off+'
    expect(controls).toContain(prefix + 'multipass-qres')
    expect(controls).toContain(prefix + 'multipass-fullres')
    expect(controls.some(control => control?.includes('multipass-qres') && control.includes('multipass-fullres'))).toBe(false)
  })

  it('offers only declared QSV controls to QSV candidates and builds their exact FFmpeg options', () => {
    const hevc = { encoder: 'qsv_h265', gpuId: 'intel-uhd770', preset: 'slow', quality: 24 }
    const av1 = { ...hevc, encoder: 'qsv_av1' }
    const expanded = buildOptimStreamControlCatalogue([hevc, av1], 10, false)
    expect(expanded).toContainEqual({ ...hevc, measuredBitDepth: 10, measuredEncoderControl: 'qsv-lookahead-16' })
    expect(expanded).toContainEqual({ ...av1, measuredBitDepth: 10, measuredEncoderControl: 'qsv-adaptive-b-on' })
    expect(expanded).not.toContainEqual(expect.objectContaining({ encoder: 'qsv_av1', measuredEncoderControl: 'qsv-rdo-on' }))
    const args = ['-i', 'input.mkv', '-c:v', 'hevc_qsv', '-f', 'null', '-']
    applyMeasuredEncoderControl(args, 'qsv_h265', 'qsv-lookahead-16')
    expect(args).toEqual(['-i', 'input.mkv', '-c:v', 'hevc_qsv', '-f', 'null', '-look_ahead_depth', '16', '-extbrc', '1', '-'])
  })

  it('admits the selected control lane and preserves infrastructure errors', async () => {
    const point = { encoder: 'nvenc_h265', gpuId: 'gpu', preset: 'p6', quality: 18,
      measuredBitDepth: 10 as const, measuredEncoderControl: 'spatial-aq-on' as const }
    const reasons: Array<string | undefined> = []
    const probed: CandidateEncodingParameters[] = []
    const report = (row: { reason?: string }) => { reasons.push(row.reason) }
    const verify = createOptimStreamControlVerification(async command => { probed.push(command) }, [], 8, report)
    expect(verify.firstProbe).toBe(true)
    expect(await verify.admit(point, undefined)).toBe(true)
    expect(verify.firstProbe).toBe(false)
    expect(await verify.admit({ ...point, quality: 19 }, undefined)).toBe(true)
    expect(await verify.admit({ ...point, preset: 'p7' }, undefined)).toBe(true)
    expect(probed).toEqual([point, { ...point, preset: 'p7' }])

    const unsupported = new CandidateMeasurementError('encoder rejected the control')
    const broken = new ReferenceError('measurement binding is missing')
    reasons.length = 0
    const rejectControl = createOptimStreamControlVerification(async () => { throw unsupported }, [], 8, report)
    expect(await rejectControl.admit(point, undefined)).toBe(false)
    expect(rejectControl.hasMeasurementSlot(1)).toBe(true)
    expect(rejectControl.liveProbeCount).toBe(0)
    const software = { encoder: 'x265', preset: 'medium', quality: 22 }
    const gpu = { encoder: point.encoder, gpuId: point.gpuId, preset: point.preset, quality: 19 }
    const selected=await nextOptimStreamProbeAsync(undefined, [software, gpu, point], [], new Set([candidateEncodingKey(point)]),
      { firstProbe: rejectControl.firstProbe })
    expect([software,gpu]).toContainEqual(selected)
    expect(await rejectControl.admit(selected!, undefined)).toBe(true)
    expect(rejectControl.firstProbe).toBe(false)
    expect(rejectControl.hasMeasurementSlot(1)).toBe(false)
    expect(rejectControl.liveProbeCount).toBe(1)
    expect(reasons).toEqual([unsupported.message])
    const brokenProbe = createOptimStreamControlVerification(async () => { throw broken }, [], 8, report)
    await expect(brokenProbe.admit(point, undefined)).rejects.toBe(broken)
    expect(reasons).toEqual([unsupported.message])
  })

  it('excludes a positively unsupported device feature across presets and control combinations, leaving transient failures unresolved', async () => {
    const { UnsupportedEncoderControlError } = await import('@main/services/transcoding/CandidateMeasurementError')
    const { countResolvedOptimizationCoordinates } = await import('@main/services/MeasuredOptimizationPolicy')
    const { createOptimizationEngine } = await import('@main/services/OptimizationEngine')
    const base = { encoder: 'nvenc_av1', gpuId: 'gpu', preset: 'p5', measuredBitDepth: 10 as const }
    const a = { ...base, quality: 18, measuredEncoderControl: 'weighted-prediction-on' as const }
    const b = { ...a, quality: 19, preset: 'p7' }
    const combined = { ...a, quality: 17, measuredBitDepth: 8 as const, measuredEncoderControl: 'spatial-aq-on+weighted-prediction-on' as const }
    const otherDevice = { ...a, gpuId: 'other-gpu' }
    const c = { ...base, quality: 20, measuredEncoderControl: 'spatial-aq-on' as const }
    const d = { ...c, quality: 21 }
    const baseline = { ...base, quality: 22 }
    const catalogue = [a,b,combined,otherDevice,c,d,baseline]
    const reports: string[] = [], calls: CandidateEncodingParameters[] = []
    const admission = createOptimStreamControlVerification(async point => {
      calls.push(point)
      if (point.gpuId === 'other-gpu') return
      if (point.measuredEncoderControl?.split('+').includes('weighted-prediction-on')) throw new UnsupportedEncoderControlError('Weighted Prediction not supported')
      throw new CandidateMeasurementError('temporarily unavailable')
    }, [], 10, row => reports.push(row.status))
    const search = createOptimizationEngine(Infinity)
    const measurements: MeasuredCandidate[] = [], attempted = new Set<string>()
    const rejected: string[] = []
    await search.run({ catalogue, measurements, attempted, admission, profile: 'balanced',
      maximumOutputBytesPerSecond: 100, nativeBitDepth: 10, ordered: false, enforceBudget: false,
      probeWallMs: new Map(), feasibilityPolicy: { history: [], economics: { sourceDurationSeconds: 10 } },
      onAdmissionRejected: (_point, status) => rejected.push(status),
      async measure(point) { measurements.push({ ...point, outputBytes: 50, sampledDurationSeconds: 1,
        encodingDurationMs: 10, vmafMean: 96, vmafP5: 95, cambiMean: 0 }) },
    })
    expect(calls.filter(row => row.gpuId === 'gpu' && row.measuredEncoderControl?.split('+').includes('weighted-prediction-on'))).toHaveLength(1)
    expect(calls.filter(row => row.gpuId === 'other-gpu')).toHaveLength(1)
    expect(calls.filter(row => row.measuredEncoderControl === 'spatial-aq-on')).toHaveLength(2)
    expect(reports).toContain('unsupported')
    expect(rejected.filter(status => status === 'unverified')).toHaveLength(2)
    expect(search.unsupportedKeys).toEqual(new Set([a,b,combined].map(candidateEncodingKey)))
    expect(countResolvedOptimizationCoordinates(catalogue, measurements, [], search.unsupportedKeys)).toBe(5)
    // Re-enter the actual solver with the retained negative capability
    // receipts, not a prefiltered catalogue or an invented allowed domain.
    const next = { ...baseline, quality: 23 }
    const resumed = { catalogue: [...catalogue, next], measurements, attempted, profile: 'balanced' as const,
      maximumOutputBytesPerSecond: 100 }
    expect(await search.nextRound(undefined, resumed)).toEqual([next])
    const restricted = new Set([candidateEncodingKey(next), candidateEncodingKey(a), 'outside-catalogue'])
    expect(await search.nextRound(undefined, { ...resumed, probeOptions: { candidateKeys: restricted } })).toEqual([next])
    expect(restricted).toEqual(new Set([candidateEncodingKey(next), candidateEncodingKey(a), 'outside-catalogue']))
  })

  it('uses one resolution rule for complete observations, definitive rejection and exact size proofs', async () => {
    const { resolvedOptimizationCoordinateKeys, countResolvedOptimizationCoordinates } = await import('@main/services/MeasuredOptimizationPolicy')
    const p = (quality: number) => ({ encoder: 'x265', preset: 'medium', quality })
    const row = (quality: number): MeasuredCandidate => ({ ...p(quality), outputBytes: 50, sampledDurationSeconds: 1,
      encodingDurationMs: 10, vmafMean: 96, vmafP5: 95, cambiMean: 0 })
    const measurements = [row(20), { ...row(21), incompleteMeasurement: true, qualityRejectedReason: 'measured quality rejection' },
      { ...row(22), incompleteMeasurement: true }, { ...row(23), vmafP5: Number.NaN }, row(99)]
    const catalogue = [20, 21, 22, 23, 24, 25].map(p)
    const unsupported = new Set([candidateEncodingKey(p(25))])
    const proofs = [p(24)]
    const resolved = resolvedOptimizationCoordinateKeys(measurements, proofs, unsupported)
    expect(resolved).toEqual(new Set([20, 21, 24, 25, 99].map(q => candidateEncodingKey(p(q)))))
    expect(countResolvedOptimizationCoordinates(catalogue, measurements, proofs, unsupported)).toBe(4)
  })

  it('keeps explicit 8-bit and 10-bit evidence distinct from each other and from unspecified depth', async () => {
    const point = { encoder: 'x265', preset: 'medium', quality: 22 }
    const eight = { ...point, measuredBitDepth: 8 as const }
    const ten = { ...point, measuredBitDepth: 10 as const }
    expect(new Set([point, eight, ten].map(candidateEncodingKey)).size).toBe(3)
    expect(new Set([point, eight, ten].map(candidateFamilyKey)).size).toBe(3)
    const expanded = buildMeasuredSearchCatalogue([eight, ten])
    expect(expanded.map(candidate => candidate.measuredBitDepth)).toEqual([8, 10])
    expect(await nextOptimStreamProbeAsync(undefined, expanded, [], new Set([candidateEncodingKey(eight)]))).toEqual(ten)
  })

  it('can continue past five probes in one family', async () => {
    const hw = { encoder: 'nvenc_h265', gpuId: 'gpu', preset: 'p6' }
    const family = [10, 11, 12, 13, 14, 15].map(quality => ({ ...hw, quality }))
    const attempted = new Set(family.slice(0, 5).map(candidateEncodingKey))
    expect(await nextOptimStreamProbeAsync(undefined, family, [], attempted)).toEqual(family[5])
  })

  it('adds a real NVENC preset without widening the historical comparison mode', () => {
    const devices = [{ encoder: 'nvenc_h265', gpuId: 'gpu' }, { encoder: 'x265' }]
    expect(buildJointComparisonLadder('hevc', devices).some(point => point.preset === 'p4')).toBe(false)
    const p4 = buildJointComparisonLadder('hevc', devices, true).filter(point => point.preset === 'p4')
    expect(p4.length).toBeGreaterThan(0)
    expect(p4.every(point => point.encoder === 'nvenc_h265' && point.gpuId === 'gpu' && !point.measuredRateControlMode)).toBe(true)
  })
  it('resolves every declared point even when the initial observations plateau', async () => {
    const hevc = { encoder: 'nvenc_h265', gpuId: 'gpu', preset: 'p6' }
    const av1 = { encoder: 'libsvtav1', preset: '6' }
    const qp = { ...hevc, measuredRateControlMode: 'nvenc-hevc-constqp' as const }
    const catalogue = buildMeasuredSearchCatalogue([
      { ...hevc, quality: 10 }, { ...hevc, quality: 17 },
      { ...av1, quality: 22 }, { ...av1, quality: 24 },
      { ...qp, quality: 14 }, { ...qp, quality: 18 },
    ])
    expect(catalogue).toHaveLength(20)
    expect(catalogue.some(point => point.encoder === hevc.encoder && point.quality === 10.5)).toBe(true)
    expect(catalogue.some(point => point.encoder === av1.encoder && point.quality === 22.5)).toBe(false)
    expect(catalogue.filter(point => point.measuredRateControlMode).map(point => point.quality)).toEqual([14, 18])
    const attempted = new Set<string>()
    const evidence: MeasuredCandidate[] = []
    for (let i = 0; i < catalogue.length; i++) {
      const point = (await nextOptimStreamProbeAsync(undefined, catalogue, evidence, attempted))!
      const key = candidateEncodingKey(point)
      expect(attempted.has(key)).toBe(false)
      attempted.add(key)
      const hiddenWinner = point.encoder === hevc.encoder && !point.measuredRateControlMode && point.quality === 16.5
      evidence.push({ ...point, outputBytes: hiddenWinner ? 70 : 100, sampledDurationSeconds: 3,
        sampleResponseFingerprint: hiddenWinner ? 'distinct' : 'plateau',
        vmafMean: hiddenWinner ? 97 : 90, vmafP5: hiddenWinner ? 96 : 87, cambiMean: 0 })
    }
    expect(await nextOptimStreamProbeAsync(undefined, catalogue, evidence, attempted)).toBeUndefined()
    expect(selectMeasuredCandidate('balanced', evidence).quality).toBe(16.5)
  })
})

describe('calibration observation acceptance', () => {
  it('retains complete observations even when one profile has no suitable candidate', () => {
    for (const decisionStatus of ['sample_required', 'quality_threshold_unmet', 'no_positive_savings', 'incompatible', 'no_savings']) {
      expect(isCompleteCalibrationObservation(true, { sourceSha256: 'source', decisionStatus })).toBe(true)
    }
  })

  it('rejects infrastructure failures, invalid source identity and incomplete catalogues', () => {
    expect(isCompleteCalibrationObservation(true, { sourceSha256: 'source', decisionStatus: 'measurement_failed' })).toBe(false)
    expect(isCompleteCalibrationObservation(true, { decisionStatus: 'sample_required' })).toBe(false)
    expect(isCompleteCalibrationObservation(false, { sourceSha256: 'source', decisionStatus: 'sample_required' })).toBe(false)
    expect(isCompleteCalibrationObservation(true, undefined)).toBe(false)
  })
})

describe('selectMeasuredCandidate', () => {
  const candidate = (overrides: Partial<MeasuredCandidate>): MeasuredCandidate => ({
    encoder: 'x265',
    preset: 'medium',
    quality: 20,
    outputBytes: 90,
    sampledDurationSeconds: 30,
    vmafMean: 95,
    vmafP5: 92,
    cambiMean: 0,
    ...overrides
  })

  it('selects the dynamic Pareto leader before size', () => {
    const result = selectMeasuredCandidate('balanced', [
      candidate({ outputBytes: 70, vmafMean: 93, vmafP5: 88 }),
      candidate({ outputBytes: 90, vmafMean: 95, vmafP5: 92 }),
      candidate({ outputBytes: 110, vmafMean: 97, vmafP5: 95 })
    ])

    expect(result.outputBytes).toBe(110)
  })

  it('selects a complete candidate without fixed quality gates', () => {
    expect(selectMeasuredCandidate('transparent', [candidate({ vmafMean: 94, vmafP5: 90 })]).vmafMean).toBe(94)
  })

  it('accepts calibration evidence only when quality, completeness and playback pass', () => {
    expect(isMeasuredCandidateValidForCalibration(candidate({}))).toBe(true)
    expect(isMeasuredCandidateValidForCalibration(candidate({ vmafP5: 91 }))).toBe(false)
    expect(isMeasuredCandidateValidForCalibration(candidate({ incompleteMeasurement: true }))).toBe(false)
    expect(isMeasuredCandidateValidForCalibration(candidate({ playbackBlockers: ['incompatible'] }))).toBe(false)
  })

  it('applies the configured maximum-savings gate to ordinary measured evidence', () => {
    expect(meetsConfiguredQualityGate(candidate({}), 'maximum_savings')).toBe(true)
    expect(meetsConfiguredQualityGate(candidate({ vmafMean: 92 }), 'maximum_savings')).toBe(false)
    expect(meetsConfiguredQualityGate(candidate({ vmafP5: 87 }), 'maximum_savings')).toBe(false)
    expect(meetsConfiguredQualityGate(candidate({ qualityRejectedReason: 'review' }), 'maximum_savings')).toBe(false)
  })

  it('uses one quality-and-positive-savings admission predicate', () => {
    expect(isEligibleOptimStreamRecommendation(candidate({}), 'maximum_savings', 4)).toBe(true)
    expect(isEligibleOptimStreamRecommendation(candidate({ outputBytes: 120 }), 'maximum_savings', 4)).toBe(false)
    expect(isEligibleOptimStreamRecommendation(candidate({ vmafMean: 92 }), 'maximum_savings', 4)).toBe(false)
  })

  it('uses the weighted panel rate rather than raw bytes for recommendation admission', () => {
    const weighted = candidate({ outputBytes: 90, sampledDurationSeconds: 30,
      stratifiedPanelEvidence: { target: 'declared-finite-panel', statisticalCoverage: false,
        estimatedPopulationSeconds: 10, videoBytesPerSecond: 5, encodeSecondsPerSampleSecond: .2,
        vmafMean: 98, vmafP5: 97, structural: { vmafMean: 98, vmafP5: 97 } } as never })
    const raw = candidate({ outputBytes: 180, sampledDurationSeconds: 30,
      stratifiedPanelEvidence: { target: 'declared-finite-panel', statisticalCoverage: false,
        estimatedPopulationSeconds: 10, videoBytesPerSecond: 3, encodeSecondsPerSampleSecond: .2,
        vmafMean: 98, vmafP5: 97, structural: { vmafMean: 98, vmafP5: 97 } } as never })
    expect(isEligibleOptimStreamRecommendation(weighted, 'maximum_savings', 4)).toBe(false)
    expect(isEligibleOptimStreamRecommendation(raw, 'maximum_savings', 4)).toBe(true)
  })

  it('preserves every high-tier row and admits standalone space-saver only at the paired 10% whole-file margin', () => {
    const basis = { model: 'vmaf_v1.0.16_3d0h', domain: 'sdr', vmafMaximum: 100,
      qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' } as const
    const row = (quality: number, mean: number, p5: number, rate: number, raw: number) => candidate({
      quality, metricBasis:basis, vmafMean:mean,vmafP5:p5,outputBytes:raw,sampledDurationSeconds:1,
      stratifiedPanelEvidence: {target:'declared-finite-panel',statisticalCoverage:false,estimatedPopulationSeconds:10,
        vmafMean:mean,vmafP5:p5,videoBytesPerSecond:rate,encodeSecondsPerSampleSecond:.2,
        structural:{vmafMean:mean,vmafP5:p5}} as never})
    const projection = {sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:20}
    const cap=80,high=row(18,98,96,79,10), smallHigh=row(20,95,92,60,100)
    const lower=row(32,93,88,70,500), tooLarge=row(33,94,91,70.000001,1)
    const belowMean=row(35,92,92,10,1),belowP5=row(36,95,87,10,1)
    const automatic=createOptimStreamRecommendationAdmission('balanced',cap)
    const ordinary=createOptimStreamRecommendationAdmission('balanced',cap,projection)
    expect([high,smallHigh,lower,tooLarge,belowMean,belowP5].map(automatic)).toEqual([true,true,false,false,false,false])
    expect([high,smallHigh,lower,tooLarge,belowMean,belowP5].map(ordinary)).toEqual([true,true,true,false,false,false])
    expect(createOptimStreamRecommendationAdmission('transparent',cap,projection)(lower)).toBe(false)
    const highSame={...high,quality:lower.quality},smallHighSame={...smallHigh,quality:lower.quality}
    expect(optimStreamRecommendationTier(lower,'balanced',cap,projection,smallHigh)).toBeUndefined()
    expect(optimStreamRecommendationTier(lower,'balanced',cap,projection,highSame)).toBeUndefined()
    expect(optimStreamRecommendationTier(lower,'balanced',cap,projection,smallHighSame)).toBe('space-saver')
    expect(optimStreamRecommendationTier(smallHighSame,'balanced',cap,projection,lower)).toBe('space-saver')
    expect(optimStreamRecommendationTier(highSame,'balanced',cap,projection,smallHighSame)).toBe('high')
    expect(optimStreamRecommendationTier(highSame,'balanced',cap,projection,smallHigh)).toBeUndefined()
    expect(spaceSaverOutputLimit(1001)).toBe(900)
    // Actual retained SEARCH101 BSG sample rates/raw weighted quality, exact total-file cap and retained mux rate.
    const bsg={sourceBytes:42742464,durationSeconds:245.2,retainedBytesPerSecond:16328.421696574225}
    const bsgCap=157988.31566068516
    const actual=[row(22,96.02163013333333,89.39373,155997.28653414737,467992),
      row(23,95.49993184444443,88.859411,151546.6212026803,454640),
      row(24,95.30991904444443,88.453642,155831.28658394737,467494),
      row(23,95.63818234444442,88.602986,153791.6205291805,461375),
      row(23.5,95.33275413333334,88.771595,138849.9583450125,416550)]
    expect(actual.map(r=>optimStreamRecommendationTier(r,'balanced',bsgCap,bsg))).toEqual([undefined,undefined,undefined,undefined,'space-saver'])
    expect(SPACE_SAVER_MINIMUM_SAVINGS_FRACTION).toBe(.1)
  })

  it('requires rounded whole-container savings before admitting a high anchor', () => {
    const basis = { model: 'vmaf_v1.0.16_3d0h', domain: 'sdr', vmafMaximum: 100,
      qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' } as const
    const high = candidate({metricBasis:basis,vmafMean:98,vmafP5:96,outputBytes:1,sampledDurationSeconds:1,
      stratifiedPanelEvidence:{target:'declared-finite-panel',statisticalCoverage:false,estimatedPopulationSeconds:10,
        videoBytesPerSecond:79.99,encodeSecondsPerSampleSecond:.2,vmafMean:98,vmafP5:96,
        structural:{vmafMean:98,vmafP5:96}} as never})
    const projection={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:20}
    expect(optimStreamRecommendationTier(high,'balanced',100,projection)).toBeUndefined()
    const oneByteSavings={...high,stratifiedPanelEvidence:{...high.stratifiedPanelEvidence!,videoBytesPerSecond:79.9} as never}
    expect(optimStreamRecommendationTier(oneByteSavings,'balanced',100,projection)).toBe('high')
    const noSavings={...high,stratifiedPanelEvidence:{...high.stratifiedPanelEvidence!,videoBytesPerSecond:80,
      target:'declared-finite-panel',statisticalCoverage:false,estimatedPopulationSeconds:10,encodeSecondsPerSampleSecond:.2,
      vmafMean:98,vmafP5:96,structural:{vmafMean:98,vmafP5:96}} as never}
    expect(optimStreamRecommendationTier(noSavings,'balanced',100,projection)).toBeUndefined()
  })

  it('builds candidates only for the explicitly selected encoder policy', () => {
    expect(buildCandidateLadder('hevc', 'software').every(item => item.encoder === 'x265')).toBe(true)
    expect(buildCandidateLadder('hevc', 'hardware', 'nvenc_h265').every(item => item.encoder === 'nvenc_h265')).toBe(true)
  })

  it('uses codec-specific quality domains for QSV and keeps quality points independent of presets', () => {
    const ladder = buildCandidateLadder('hevc', 'hardware', 'qsv_h265')
    const qualities = new Set(ladder.map(item => item.quality))
    expect(qualities).toContain(14)
    expect(qualities).toContain(26)
    for (const preset of new Set(ladder.map(item => item.preset))) {
      expect(new Set(ladder.filter(item => item.preset === preset).map(item => item.quality))).toEqual(qualities)
    }
    expect([...new Set(buildCandidateLadder('av1', 'software').map(item => item.quality))]).toEqual([1, 18, 24, 32, 40, 63])
  })

  it('selects a playback compatible candidate even when a smaller encode passes quality', () => {
    const compatible = candidate({ outputBytes: 100 })
    expect(selectMeasuredCandidate('balanced', [candidate({ outputBytes: 80, playbackBlockers: ['Target cannot play this output'] }), compatible])).toBe(compatible)
  })

  it('distinguishes incompatibility and quality rejection from a proven size miss', () => {
    const blocked = candidate({ playbackBlockers: ['Target cannot play this output'] })
    const incomplete = candidate({ incompleteMeasurement: true })
    const rejected = candidate({ qualityRejectedReason: 'Measured quality rejected' })
    const oversized = candidate({ outputBytes: 120, sampledDurationSeconds: 30 })
    for (const [rows, decisionStatus] of [
      [[blocked], 'incompatible'],
      [[incomplete], 'incompatible'],
      [[blocked, rejected], 'quality_threshold_unmet'],
      [[blocked, oversized], 'no_positive_savings'],
    ] as const) {
      expect(() => selectMeasuredCandidate('balanced', [...rows], 3)).toThrowError(expect.objectContaining({ decisionStatus }))
    }
  })

  it('requires strictly positive projected savings regardless of quality', () => {
    const positiveSaving = candidate({ outputBytes: 89, sampledDurationSeconds: 30 })
    const equalSize = candidate({ outputBytes: 90, sampledDurationSeconds: 30 })
    const larger = candidate({ outputBytes: 120, sampledDurationSeconds: 30, vmafMean: 99, vmafP5: 98 })

    expect(selectMeasuredCandidate('balanced', [equalSize, larger, positiveSaving], 3)).toBe(positiveSaving)
    expect(getNonDominatedMeasuredCandidates('balanced', [equalSize, larger, positiveSaving], 3)).toEqual([positiveSaving])
    const higherQualityAtCeiling = { ...equalSize, vmafP5: 94 }
    expect(selectMeasuredCandidate('balanced', [higherQualityAtCeiling, larger, positiveSaving], 3)).toBe(positiveSaving)
    expect(bestInBudgetOptimStreamObservation([higherQualityAtCeiling, larger, positiveSaving], 3)).toBe(positiveSaving)
    expect(getNonDominatedMeasuredCandidates('balanced', [higherQualityAtCeiling, larger], 3)).toEqual([])
    expect(() => selectMeasuredCandidate('balanced', [higherQualityAtCeiling], 3)).toThrowError(expect.objectContaining({ decisionStatus: 'no_positive_savings' }))
    expect(bestInBudgetOptimStreamObservation([higherQualityAtCeiling], 3)).toBeUndefined()
    expect(inBudgetOptimStreamChoices([higherQualityAtCeiling, larger], 3)).toEqual([])
    expect(bestInBudgetOptimStreamObservation([larger], 3)).toBeUndefined()
    expect(bestInBudgetOptimStreamObservation([higherQualityAtCeiling], undefined)).toBeUndefined()
  })

  it('uses scoped calibration to change the first measured quality while preserving final measurement authority', () => {
    const domain = [10, 14, 18, 24, 30].map(quality => ({ encoder: 'nvenc_h265', gpuId: 'nvidia', preset: 'p6', quality }))
    const entry = {
      scopeKey: 'library-A/HDR10/profile-1', sourceCodec: 'H.264', targetCodec: 'hevc' as const,
      ...domain[3], outputBytesPerSecond: 80 / 30, vmafMean: 95, vmafP5: 92, cambiMean: 0, trainingCount: 2, holdoutCount: 2, measuredAt: new Date().toISOString(),
    }
    expect(nextCandidateSearch(domain, [], 'balanced')).toEqual([domain[2]])
    expect(nextCandidateSearch(domain, [], 'balanced', 2, { entries: scopedCalibrationEntries([entry], entry.scopeKey), targetCodec: 'hevc', maximumOutputBytesPerSecond: 3 })).toEqual([domain[3]])
    expect(nextCandidateSearch(domain, [], 'balanced', 2, { entries: scopedCalibrationEntries([entry], 'library-B/SDR/profile-2'), targetCodec: 'hevc', maximumOutputBytesPerSecond: 3 })).toEqual([domain[2]])
    const rejected = candidate({ ...domain[3], vmafP5: 80, outputBytes: 40 })
    const accepted = candidate({ ...domain[0], outputBytes: 100 })
    expect(nextCandidateSearch(domain, [rejected], 'balanced', 2, { entries: [entry], targetCodec: 'hevc', maximumOutputBytesPerSecond: 3 })).toEqual([domain[0]])
    expect(selectMeasuredCandidate('balanced', [rejected, accepted])).toBe(accepted)
  })

  it('learns profile choices from the same independently validated frontier', () => {
    const candidates = [
      candidate({ quality: 18, outputBytes: 90, vmafMean: 97, vmafP5: 95 }),
      candidate({ quality: 22, outputBytes: 80, vmafMean: 95, vmafP5: 92 }),
      candidate({ quality: 26, outputBytes: 70, vmafMean: 93, vmafP5: 88 }),
    ]
    const evidence: CalibrationCandidateEvidence[] = [1, 2, 3, 4].flatMap(mediaItemId =>
      candidates.map(measuredCandidate => ({
        scopeKey: 'scope-a', sourceCodec: 'H.264', targetCodec: 'hevc', role: mediaItemId <= 2 ? 'calibration' : 'holdout',
        mediaItemId, measuredCandidate, preflightValidated: true, maximumOutputBytesPerSecond: 10,
      })))
    const timestamp = new Date().toISOString()
    const entries = buildValidatedCalibrationEntries(evidence, timestamp)
    const coverage = summarizeCalibrationCoverage([...evidence, { scopeKey: 'failed-scope' }, { scopeKey: 'failed-scope' }], entries)
    expect(coverage.observedScopeCount).toBe(2)
    expect(coverage.validatedScopeCount).toBe(1)
    expect(coverage.uncoveredScopes).toEqual(['failed-scope'])
    expect(coverage.missingProfiles).toEqual([])
    expect(coverage.candidateObservations).toBe(evidence.length)
    expect(coverage.recordedSampleSeconds).toEqual({ total: evidence.length * 30, observations: evidence.length })
    expect(coverage.recordedEncodeMs.observations).toBe(0)
    expect(buildValidatedCalibrationEntries(evidence.map(entry => ({ ...entry, sourceCodec: 'H.265' })), timestamp)).toEqual([])
    expect(buildValidatedCalibrationEntries(evidence.map((entry, index) => index === 0 ? { ...entry, sourceCodec: 'AV1' } : entry), timestamp)).toEqual([])
    expect(entries).toHaveLength(3)
    const domain = candidates.map(({ encoder, preset, quality }) => ({ encoder, preset, quality }))
    for (const [profile, quality] of [['transparent', 18], ['balanced', 22], ['maximum_savings', 26]] as const) {
      expect(nextCandidateSearch(domain, [], profile, 5, { entries, targetCodec: 'hevc', maximumOutputBytesPerSecond: 10 })[0].quality).toBe(quality)
    }
    expect(buildValidatedCalibrationEntries(evidence.filter(entry => entry.mediaItemId !== undefined && entry.mediaItemId < 3), timestamp)).toEqual([])
    const missing = evidence.filter(entry => !(entry.mediaItemId === 4 && entry.measuredCandidate.quality === 26))
    expect(buildValidatedCalibrationEntries(missing, timestamp).some(entry => entry.quality === 26)).toBe(false)
    const failed = evidence.map(entry => entry.mediaItemId === 4 && entry.measuredCandidate.quality === 26
      ? { ...entry, measuredCandidate: { ...entry.measuredCandidate, playbackBlockers: ['incompatible'] } } : entry)
    expect(buildValidatedCalibrationEntries(failed, timestamp).some(entry => entry.quality === 26)).toBe(false)
    const limits = [1000, 4000, 2000, 3000]
    const bounded = buildValidatedCalibrationEntries(evidence.map(entry => ({ ...entry, rateLimit: limits[entry.mediaItemId! - 1] })), timestamp)
    expect(scopedCalibrationEntries(bounded, 'scope-a', { [candidates[0].encoder]: 2500 }).length).toBeGreaterThan(0)
    expect(scopedCalibrationEntries(bounded, 'scope-a', { [candidates[0].encoder]: 1500 })).toEqual([])
    expect(scopedCalibrationEntries(bounded, 'scope-a', { [candidates[0].encoder]: 3500 })).toEqual([])
    expect(scopedCalibrationEntries(bounded, 'scope-a')).toEqual([])
    const mixed = buildValidatedCalibrationEntries([...evidence.map(entry => ({ ...entry, measuredCandidate: { ...entry.measuredCandidate, encoder: 'x265', gpuId: undefined }, rateLimit: limits[entry.mediaItemId! - 1] })), ...evidence.map(entry => ({ ...entry, measuredCandidate: { ...entry.measuredCandidate, encoder: 'nvenc_h265', gpuId: 'nvidia' } }))], timestamp)
    expect(mixed).toHaveLength(6)
    expect(scopedCalibrationEntries(mixed, 'scope-a', { x265: 2500 })).toHaveLength(6)
    expect(scopedCalibrationEntries(mixed, 'scope-a', { x265: 1500 }).every(entry => entry.encoder === 'nvenc_h265')).toBe(true)
    expect(scopedCalibrationEntries(mixed, 'scope-a', { x265: 1500 })).toHaveLength(3)
  })

  it('validates persisted calibration entries without accepting incomplete evidence', () => {
    expect(isValidOptimizationCalibrationEntry({
      scopeKey: 'library-A/SDR/profile-1', sourceCodec: 'H.264', targetCodec: 'hevc', encoder: 'x265', preset: 'medium', quality: 22,
      outputBytesPerSecond: 100 / 30, vmafMean: 95, vmafP5: 92, cambiMean: 0, trainingCount: 2, holdoutCount: 2, measuredAt: new Date().toISOString(),
    })).toBe(true)
    expect(isValidOptimizationCalibrationEntry({ sourceCodec: 'H.264', targetCodec: 'hevc' })).toBe(false)
  })

  it('classifies an exhausted search without positive savings separately from quality rejection', () => {
    const candidates = [candidate({ outputBytes: 91, sampledDurationSeconds: 30 })]

    expect(() => selectMeasuredCandidate('balanced', candidates, 3)).toThrowError(expect.objectContaining({ decisionStatus: 'no_positive_savings' }))
  })

  it('compares equivalent rates instead of absolute bytes across unequal sample durations', () => {
    const short = candidate({ outputBytes: 60, sampledDurationSeconds: 10, encodingDurationMs: 1000 })
    const long = candidate({ outputBytes: 90, sampledDurationSeconds: 30, encodingDurationMs: 1500 })
    expect(selectMeasuredCandidate('balanced', [short, long])).toBe(long)
    expect(getNonDominatedMeasuredCandidates('balanced', [short, long])).toEqual([long])
  })

  it('ranks equal-rate frontier candidates like selection regardless of arrival order', () => {
    const slower = candidate({ quality: 18, outputBytes: 100, vmafMean: 99, encodingDurationMs: 300 })
    const faster = candidate({ quality: 22, outputBytes: 100, vmafMean: 97, encodingDurationMs: 150 })
    expect(getNonDominatedMeasuredCandidates('balanced', [slower, faster])).toEqual([slower, faster])
    expect(selectMeasuredCandidate('balanced', [slower, faster])).toBe(slower)

    const tiedFirst = candidate({ quality: 18, outputBytes: 100, encodingDurationMs: 150 })
    const tiedSecond = candidate({ quality: 22, outputBytes: 100, encodingDurationMs: 150 })
    const ordered = getNonDominatedMeasuredCandidates('balanced', [tiedFirst, tiedSecond])
    expect(getNonDominatedMeasuredCandidates('balanced', [tiedSecond, tiedFirst])).toEqual(ordered)
    expect(selectMeasuredCandidate('balanced', [tiedSecond, tiedFirst])).toBe(ordered[0])
  })

  it('retains fast and high-quality choices under the size ceiling, with comparable known encode times', () => {
    const fast = candidate({ quality: 24, outputBytes: 88, encodingDurationMs: 300 })
    const high = candidate({ quality: 20, outputBytes: 80, vmafP5: 96, encodingDurationMs: 3000 })
    const dominated = candidate({ quality: 26, outputBytes: 44, sampledDurationSeconds: 15, encodingDurationMs: 200 })
    const oversized = candidate({ quality: 16, outputBytes: 91, vmafP5: 99, encodingDurationMs: 10 })
    const untimed = candidate({ quality: 18, outputBytes: 30, vmafP5: 100 })
    expect(inBudgetOptimStreamTradeoffs([fast, high, dominated, oversized, untimed], 3)).toEqual([high, fast])
    expect(inBudgetOptimStreamTradeoffs([fast], undefined)).toEqual([])
  })

  it('retains non-dominated measured choices across size, quality, and encode time', () => {
    const smaller = candidate({ outputBytes: 80, encodingDurationMs: 1200 })
    const higherFidelity = candidate({ outputBytes: 100, vmafMean: 98, vmafP5: 96, encodingDurationMs: 1800 })
    const dominated = candidate({ outputBytes: 110, vmafMean: 96, vmafP5: 94, encodingDurationMs: 2200 })

    expect(getNonDominatedMeasuredCandidates('balanced', [dominated, higherFidelity, smaller]))
      .toEqual([higherFidelity, smaller])
  })

  it.each(['vmaf_v1.0.16_3d0h','vmaf_v1.0.16_1d5h_2160'] as const)('uses symmetric VMAF only for comparable native source grain and keeps raw rejection: %s', (model) => {
    const basis = { model, domain: 'sdr', vmafMaximum: 100,
      qualityContract: 'calibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' } as const
    const window = (vmafP5: number, signalledFrames?: number) => ({
      sampleIndex: 0,
      source: { status: 'measured' as const, ...(signalledFrames === undefined ? {} : { signalledFrames }), sourceRemoved: { frames: 24, bitDepth: 8 as const,
        normalizedRms: { y: .01, u: .005, v: .005 } } },
      structural: { frames: 24, vmafP5, vmafMean: vmafP5, cambiMean: 0 },
      acceptanceEvaluated: false as const,
    })
    const raw = candidate({ metricBasis: basis, quality: 20, vmafP5: 97, grainDiagnostics: [window(92, 2)] })
    const filtered = candidate({ metricBasis: basis, quality: 22, vmafP5: 94, grainDiagnostics: [window(96, 2)] })
    const ambiguous = { ...filtered, grainDiagnostics: [{ ...window(96), source: { ...window(96).source, sourceRemoved: { ...window(96).source.sourceRemoved, frames: 0 } } }] }
    expect(optimStreamGrainRankingBasis([raw, filtered])).toMatchObject({ mode: 'symmetric-filtered', grainSimilarityEvaluated: false })
    expect(selectMeasuredCandidate('balanced', [raw, filtered])).toBe(filtered)
    const unclassifiedRaw = { ...raw, grainDiagnostics: [window(92)] }
    const unclassifiedFiltered = { ...filtered, grainDiagnostics: [window(96)] }
    expect(optimStreamGrainRankingBasis([unclassifiedRaw, unclassifiedFiltered])).toMatchObject({ mode: 'symmetric-filtered', grainSimilarityEvaluated: false })
    expect(selectMeasuredCandidate('balanced', [unclassifiedRaw, unclassifiedFiltered])).toBe(unclassifiedFiltered)
    expect(optimStreamGrainRankingBasis([raw, ambiguous])).toMatchObject({ mode: 'primary-reference', grainSimilarityEvaluated: false })
    expect(selectMeasuredCandidate('balanced', [raw, ambiguous])).toBe(raw)
    expect(selectMeasuredCandidate('balanced', [raw, { ...filtered, qualityRejectedReason: 'Raw reference rejected' }])).toBe(raw)

    // The economically excluded row still belongs to the comparison cohort.
    // Its ambiguous grain evidence must not switch only the Pareto filter to structural scoring.
    const bestRaw = { ...raw, outputBytes: 60, vmafMean: 99, encodingDurationMs: 1000 }
    const lesserRaw = { ...filtered, outputBytes: 70, vmafMean: 96, encodingDurationMs: 1000 }
    const uneconomic = { ...ambiguous, quality: 24, outputBytes: 89, encodingDurationMs: 300000 }
    const choices = inBudgetOptimStreamChoices([bestRaw, lesserRaw, uneconomic], 3,
      { sourceDurationSeconds: 1000, bytesPerComputeSecond: 1 })
    expect(choices).toHaveLength(1)
    expect(choices[0].objectives).toEqual(['highest-quality', 'balanced', 'smallest-file'])
    expect(choices[0].candidate.quality).toBe(bestRaw.quality)
  })

  it('keeps a dominated but eligible tuning point available for independent finalist audit', () => {
    const front = candidate({ quality: 20, outputBytes: 70, vmafMean: 98, vmafP5: 95, encodingDurationMs: 100 })
    const alternate = candidate({ quality: 22, outputBytes: 80, vmafMean: 96, vmafP5: 93, encodingDurationMs: 200 })
    const oversized = candidate({ quality: 10, outputBytes: 100, vmafMean: 99, vmafP5: 98, encodingDurationMs: 100 })
    expect(getNonDominatedMeasuredCandidates('balanced', [alternate, oversized, front], 3)).toEqual([front])
    expect(rankAlternativeMeasuredFinalists([alternate, oversized, front], 3)).toEqual([front, alternate])
  })

  it('does not index incomplete observations as pass/fail bracket endpoints', () => {
    const domain = [18, 22, 26].map(quality => ({ encoder: 'x265', preset: 'medium', quality }))
    const complete = candidate({ ...domain[0], vmafMean: 99, vmafP5: 98 })
    const incomplete = candidate({ ...domain[1], incompleteMeasurement: true })
    const attempted = new Set([candidateEncodingKey(complete), candidateEncodingKey(incomplete)])
    expect(nextCandidateSearch(domain, [complete, incomplete], 'balanced', Infinity, undefined, attempted)).toEqual([domain[2]])
  })

  it('keeps interleaved device families ordered and skips a family outside the explicit proposal subset', () => {
    const first = { encoder: 'nvenc_h265', gpuId: 'a', preset: 'p4', quality: 18 }
    const other = { encoder: 'qsv_h265', gpuId: 'b', preset: 'medium', quality: 18 }
    const domain = [first, other, { ...first, quality: 22 }, { ...other, quality: 22 },
      { ...first, quality: 26 }, { ...other, quality: 26 }]
    expect(nextCandidateSearch(domain, [], 'balanced')).toEqual([domain[2]])
    expect(nextCandidateSearch(domain, [], 'balanced', Infinity, undefined, undefined, undefined,
      new Set([candidateEncodingKey(domain[3])]))).toEqual([domain[3]])
    expect(nextCandidateSearch(domain, [], 'balanced', Infinity, undefined,
      new Set([candidateEncodingKey(first)]))).toEqual([domain[3]])
  })

  it('starts at the configured middle quality, then expands to endpoints and refines the selected profile boundary', () => {
    const domain: CandidateEncodingParameters[] = [18, 22, 26].map(quality => ({ encoder: 'x265', preset: 'medium', quality }))
    expect(nextCandidateSearch(domain, [], 'balanced')).toEqual([domain[1]])
    const middle = candidate({ quality: 22, vmafMean: 95, vmafP5: 92 })
    expect(nextCandidateSearch(domain, [middle], 'balanced')).toEqual([domain[2]])
    const endpoints = [candidate({ quality: 18, vmafMean: 97, vmafP5: 95 }), candidate({ quality: 26, vmafMean: 92, vmafP5: 88 })]
    expect(nextCandidateSearch(domain, [middle, ...endpoints], 'balanced')).toEqual([{ encoder: 'x265', preset: 'medium', quality: 24 }])
  })

  it('uses integers inside the active pass/fail bracket and enumerates a contradictory bracket', () => {
    const domain: CandidateEncodingParameters[] = Array.from({ length: 9 }, (_, quality) => ({ encoder: 'x265', preset: 'medium', quality: quality + 18 }))
    const measured = [candidate({ quality: 18, vmafMean: 97, vmafP5: 95 }), candidate({ quality: 26, vmafMean: 92, vmafP5: 88 })]
    expect(nextCandidateSearch(domain, measured, 'balanced')).toEqual([domain[4]])
    const contradictory = [measured[0], candidate({ quality: 22, vmafMean: 98, vmafP5: 96 }), measured[1]]
    expect(nextCandidateSearch(domain, contradictory, 'balanced')).toEqual([domain[2]])
  })

  it.each(['x265', 'nvenc_h265', 'nvenc_av1'])('refines a half-step boundary and contradictory gap on the %s lattice', encoder => {
    const family = { encoder, preset: encoder === 'x265' ? 'medium' : 'p6' }
    const domain = [18, 18.5, 19].map(quality => ({ ...family, quality }))
    const strong = candidate({ ...domain[0], vmafMean: 97, vmafP5: 95 })
    const weak = candidate({ ...domain[2], vmafMean: 92, vmafP5: 88 })
    const attempted = new Set([candidateEncodingKey(strong), candidateEncodingKey(weak)])
    expect(nextCandidateSearch(domain, [strong, weak], 'balanced', Infinity, undefined, attempted)).toEqual([domain[1]])
    expect(nextCandidateSearch([domain[0], domain[2]], [strong, weak], 'balanced')).toEqual([domain[1]])
    const offset = [18.5, 19.5, 20.5].map(quality => ({ ...family, quality }))
    const offsetMeasured = [candidate({ ...offset[0], vmafMean: 97, vmafP5: 95 }), candidate({ ...offset[2], vmafMean: 92, vmafP5: 88 })]
    expect(nextCandidateSearch([offset[0], offset[2]], offsetMeasured, 'balanced')).toEqual([offset[1]])
    const misses = [candidate({ ...domain[0], vmafMean: 90, vmafP5: 85 }), candidate({ ...domain[2], vmafMean: 93, vmafP5: 89 })]
    expect(nextCandidateSearch(domain, misses, 'balanced', Infinity, undefined, attempted)).toEqual([domain[1]])
  })

  it('retains the integer lattice for QSV quality refinement', () => {
    const family = { encoder: 'qsv_h265', preset: 'medium' }
    const domain = [18, 19, 20].map(quality => ({ ...family, quality }))
    const measured = [candidate({ ...domain[0], vmafMean: 97, vmafP5: 95 }), candidate({ ...domain[2], vmafMean: 92, vmafP5: 88 })]
    expect(nextCandidateSearch(domain, measured, 'balanced')).toEqual([domain[1]])
    const adjacent = [measured[0], candidate({ ...domain[1], vmafMean: 92, vmafP5: 88 })]
    expect(nextCandidateSearch(domain.slice(0, 2), adjacent, 'balanced')).toEqual([])
  })

  it('bounds contradictory quality measurements instead of enumerating every integer quality', () => {
    const domain: CandidateEncodingParameters[] = [18, 22, 26, 30, 34].map(quality => ({ encoder: 'x265', preset: 'medium', quality }))
    const measured = [
      candidate({ quality: 18, vmafMean: 97, vmafP5: 95 }),
      candidate({ quality: 22, vmafMean: 98, vmafP5: 96 }),
      candidate({ quality: 26, vmafMean: 92, vmafP5: 88 }),
    ]
    expect(nextCandidateSearch(domain, measured, 'balanced')).toHaveLength(1)
    const next = nextCandidateSearch(domain, [
      ...measured,
      candidate({ quality: 20, vmafMean: 96, vmafP5: 94 }),
      candidate({ quality: 24, vmafMean: 94, vmafP5: 90 }),
    ], 'balanced')
    expect(next).toEqual([])
  })

  it('retains the NVIDIA device when contradictory scores select an off-ladder midpoint', () => {
    const device = { encoder: 'nvenc_h265', gpuId: 'nvidia-device', preset: 'p6' }
    const domain = [18, 24, 30].map(quality => ({ ...device, quality }))
    const measured = [
      candidate({ ...device, quality: 18, vmafMean: 93.18, vmafP5: 83.99 }),
      candidate({ ...device, quality: 24, vmafMean: 92, vmafP5: 84.08 }),
    ]
    expect(nextCandidateSearch(domain, measured, 'balanced')).toEqual([{ ...device, quality: 21 }])
  })

  it('uses eligible calibrated search seeds without narrowing the verified device and preset domain', () => {
    const devices = [{ encoder: 'nvenc_h265', gpuId: 'nvidia-a' }, { encoder: 'nvenc_h265', gpuId: 'nvidia-b' }]
    const prior = { scopeKey: 'scope', sourceCodec: 'H.264', targetCodec: 'hevc' as const, encoder: 'nvenc_h265', gpuId: 'nvidia-a',
      preset: 'p7', quality: 24, outputBytesPerSecond: 2, vmafMean: 95, vmafP5: 92, cambiMean: 0,
      trainingCount: 2, holdoutCount: 1, measuredAt: '2026-11-29' }
    const selected = buildCandidateLadder('hevc', 'automatic', undefined, devices)
    expect(new Set(selected.filter(item => item.gpuId === 'nvidia-a').map(item => item.preset))).toEqual(new Set(['p5', 'p6', 'p7']))
    expect(new Set(selected.filter(item => item.gpuId === 'nvidia-b').map(item => item.preset))).toEqual(new Set(['p5', 'p6', 'p7']))
    expect(eligibleCalibrationSeeds(selected, [prior], 'balanced', 'hevc', 3)).toEqual([{ encoder: 'nvenc_h265', gpuId: 'nvidia-a', preset: 'p7', quality: 24 }])
    const nativeLane = selected.map(point => ({ ...point, measuredBitDepth: 8 as const }))
    const alternate = selected.map(point => ({ ...point, measuredBitDepth: 10 as const }))
    const controlled = nativeLane.map(point => ({ ...point, measuredEncoderControl: 'spatial-aq-on' as const }))
    expect(eligibleCalibrationSeeds([...alternate, ...controlled, ...nativeLane], [prior], 'balanced', 'hevc', 3, 8))
      .toEqual([{ encoder: 'nvenc_h265', gpuId: 'nvidia-a', preset: 'p7', quality: 24, measuredBitDepth: 8 }])
    expect(eligibleCalibrationSeeds(selected, [prior], 'balanced', 'hevc', 2)).toEqual([])
    expect(eligibleCalibrationSeeds(selected, [prior], 'transparent', 'hevc', 3)).toEqual([])
    expect(nextCandidateSearch(selected, [], 'balanced', 5, { entries: [prior], targetCodec: 'hevc', maximumOutputBytesPerSecond: 3 })[0]).toMatchObject({ gpuId: 'nvidia-a' })
    const seed = (entries: OptimizationCalibrationEntry[], maximumOutputBytesPerSecond = 3) =>
      nextCandidateSearch(selected, [], 'balanced', 5, { entries, targetCodec: 'hevc', maximumOutputBytesPerSecond })
    const middlePresetPrior = { ...prior, preset: 'p6', quality: 23 }
    expect(seed([middlePresetPrior])[0]).toMatchObject({ gpuId: 'nvidia-a' })
    for (const rejected of [
      { ...middlePresetPrior, outputBytesPerSecond: 3 },
      { ...middlePresetPrior, outputBytesPerSecond: 4 },
      { ...middlePresetPrior, targetCodec: 'av1' as const },
      { ...middlePresetPrior, quality: 23.5 },
      { ...middlePresetPrior, quality: 999 },
      { ...middlePresetPrior, vmafP5: 91 },
      { ...middlePresetPrior, gpuId: 'other-device' },
      { ...middlePresetPrior, preset: 'unsupported' },
    ]) expect(seed([rejected])).toEqual(seed([]))
  })

  it('replays per-device calibration across inventory changes but quarantines unverifiable legacy runtime scopes', () => {
    const context = { sourceId: 'source-a', libraryId: 'library-a', mediaType: 'tv', sourceCodec: 'h264', targetCodec: 'hevc' }
    const currentScope = JSON.stringify(context)
    const legacyScope = JSON.stringify({ ...context, capabilityFingerprint: 'old-whole-machine-runtime' })
    const prior = (encoder: string, gpuId: string, preset: string): OptimizationCalibrationEntry => ({
      scopeKey: legacyScope, sourceCodec: 'H.264', targetCodec: 'hevc', encoder, gpuId, preset, quality: 24,
      outputBytesPerSecond: 20, vmafMean: 95, vmafP5: 92, cambiMean: 0,
      trainingCount: 2, holdoutCount: 1, measuredAt: '2026-12-05',
    })
    const nvidiaPoint = { encoder: 'nvenc_h265', gpuId: 'nvidia-5070ti', preset: 'p7', quality: 24 }
    const qsvPoint = { encoder: 'qsv_h265', gpuId: 'intel-uhd770', preset: 'veryslow', quality: 24 }
    const currentInventory = [nvidiaPoint, qsvPoint]
    const nvidia = { ...prior('nvenc_h265', 'nvidia-5070ti', 'p7'), scopeKey: currentScope, deviceFingerprint: 'nvidia-driver-a' }
    const intel = { ...prior('qsv_h265', 'intel-uhd770', 'veryslow'), scopeKey: currentScope, deviceFingerprint: 'intel-driver-a' }
    const currentDeviceFingerprints = {
      [candidateDeviceKey(nvidiaPoint)]: 'nvidia-driver-a',
      [candidateDeviceKey(qsvPoint)]: 'intel-driver-a',
    }
    const restored = scopedCalibrationEntries([nvidia, intel], currentScope, {}, currentDeviceFingerprints, 'new-whole-machine-runtime')
    expect(restored).toEqual([nvidia, intel])
    expect(scopedCalibrationEntries([prior('nvenc_h265', 'nvidia-5070ti', 'p7')], currentScope, {}, currentDeviceFingerprints, 'new-whole-machine-runtime')).toEqual([])
    expect(scopedCalibrationEntries([prior('nvenc_h265', 'nvidia-5070ti', 'p7')], currentScope, {}, currentDeviceFingerprints, 'old-whole-machine-runtime'))
      .toEqual([prior('nvenc_h265', 'nvidia-5070ti', 'p7')])
    expect(eligibleCalibrationSeeds(currentInventory, restored, 'balanced', 'hevc', 100))
      .toEqual([nvidiaPoint, qsvPoint])
    // A newly detected device gets its own live probes; it does not erase the
    // unchanged NVIDIA prior. A removed device cannot seed the current search.
    const deviceAdded = scopedCalibrationEntries([nvidia, intel], currentScope, {}, {
      [candidateDeviceKey(nvidiaPoint)]: 'nvidia-driver-a', [candidateDeviceKey(qsvPoint)]: 'intel-driver-b',
    }, 'another-whole-machine-runtime')
    expect(eligibleCalibrationSeeds(currentInventory, deviceAdded, 'balanced', 'hevc', 100)).toEqual([nvidiaPoint])
    expect(eligibleCalibrationSeeds([nvidiaPoint], restored, 'balanced', 'hevc', 100)).toEqual([nvidiaPoint])
  })

  it('plans verified hardware and software in Automatic and honors explicit overrides', () => {
    const devices = [{ encoder: 'x265' }, { encoder: 'nvenc_h265', gpuId: 'nvidia' }, { encoder: 'qsv_h265', gpuId: 'intel' }]
    const set = (rows: CandidateEncodingParameters[]) => [...new Set(rows.map(row => row.encoder))]
    expect(set(buildAvailableCandidateLadder('hevc', 'automatic', devices))).toEqual(['nvenc_h265', 'qsv_h265', 'x265'])
    expect(set(buildAvailableCandidateLadder('hevc', 'software', devices))).toEqual(['x265'])
    expect(set(buildAvailableCandidateLadder('hevc', 'hardware', devices, 'intel'))).toEqual(['qsv_h265'])
    expect(buildAvailableCandidateLadder('hevc', 'hardware', devices, 'missing')).toEqual([])
    expect(set(buildAvailableCandidateLadder('hevc', 'automatic', [devices[0]]))).toEqual(['x265'])
  })

  it('joint comparison keeps hardware and software as independent legal preset families', () => {
    const hevc = [{ encoder: 'nvenc_h265', gpuId: 'gpu-a' }, { encoder: 'qsv_h265', gpuId: 'gpu-b' }, { encoder: 'x265' }]
    const av1 = [{ encoder: 'nvenc_av1', gpuId: 'gpu-a' }, { encoder: 'svt_av1' }]
    const both = [...buildJointComparisonLadder('hevc', hevc), ...buildJointComparisonLadder('av1', av1)]
    for (const device of [...hevc, ...av1]) {
      const families = new Set(both.filter(point => point.encoder === device.encoder && point.gpuId === device.gpuId).map(candidateFamilyKey))
      expect(families.size).toBeGreaterThan(1)
    }
    expect(new Set(both.map(candidateEncodingKey)).size).toBe(both.length)
    expect(buildJointComparisonLadder('hevc', [])).toEqual([])
  })

  it('keeps optional NVENC HEVC constant-QP coordinates separate from CQ and durable calibration', () => {
    const device = { encoder: 'nvenc_h265', gpuId: 'nvidia' }
    const joint = buildJointComparisonLadder('hevc', [device])
    const mode = joint.filter(point => point.measuredRateControlMode)
    expect(mode.map(point => [point.preset, point.quality])).toEqual([['p6', 14], ['p6', 18], ['p6', 20], ['p6', 22]])
    expect(buildJointComparisonLadder('av1', [{ ...device, encoder: 'nvenc_av1' }]).some(point => point.measuredRateControlMode)).toBe(false)
    const cq = { ...device, preset: 'p6', quality: 14 }
    expect(candidateEncodingKey(cq)).toBe(JSON.stringify(['nvenc_h265', 'nvidia', 'p6', 14]))
    expect(candidateFamilyKey(cq)).not.toBe(candidateFamilyKey(mode[0]))
    expect(candidateEncodingKey(cq)).not.toBe(candidateEncodingKey(mode[0]))
    expect(nextCandidateSearch(mode, [candidate(cq)], 'balanced')).toEqual([mode[1]])
    const centerMiss = candidate({ ...mode[1], vmafP5: 90 })
    expect(nextCandidateSearch(mode, [centerMiss], 'balanced')).toEqual([mode[0]])
    expect(nextCandidateSearch(mode, [centerMiss, candidate({ ...mode[0], vmafP5: 90 })], 'balanced')).toEqual([mode[2]])
    const centerPass = candidate({ ...mode[1], vmafP5: 93 })
    expect(nextCandidateSearch(mode, [centerPass], 'balanced')).toEqual([mode[3]])
    expect(nextCandidateSearch(mode, [centerPass, candidate({ ...mode[3], vmafP5: 91 })], 'balanced')).toEqual([mode[2]])
    const measurements = mode.map(point => candidate({ ...point, vmafP5: 93 }))
    expect(nextCandidateSearch(mode, measurements, 'balanced')).toEqual([])
    expect(isMeasuredCandidateValidForCalibration(measurements[0])).toBe(false)
    expect(selectMeasuredCandidate('balanced', [candidate({ ...cq, outputBytes: 100 }), measurements[0]], 10).measuredRateControlMode).toBe('nvenc-hevc-constqp')
  })

  it('uses one representative preset automatically and all configured presets when hardware is explicitly selected', () => {
    const automatic = buildCandidateLadder('hevc', 'automatic', 'nvenc_h265')
    expect(new Set(automatic.map(item => item.preset)).size).toBeGreaterThan(1)
    expect(new Set(buildCandidateLadder('hevc', 'hardware', 'nvenc_h265').map(item => item.preset)).size).toBeGreaterThan(1)
  })

  it.each([
    ['qsv_h265', 6],
    ['nvenc_h265', 1],
  ] as const)('tests a stronger HEVC setting for %s when the first sample misses quality', (encoder, strongestQuality) => {
    const domain = buildCandidateLadder('hevc', 'automatic', undefined, [{ encoder, gpuId: 'device' }])
    const [initial] = nextCandidateSearch(domain, [], 'balanced')
    const rejected = candidate({ ...initial, vmafP5: 87 })
    expect(nextCandidateSearch(domain, [rejected], 'balanced')).toEqual([expect.objectContaining({ encoder })])
  })

  it('gives unmeasured hardware families a seed before refining an already sampled family', () => {
    const hardware = [
      { encoder: 'nvenc_h265', gpuId: 'gpu-a', preset: 'p6' },
      { encoder: 'nvenc_h265', gpuId: 'gpu-a', preset: 'p7' },
      { encoder: 'nvenc_h265', gpuId: 'gpu-b', preset: 'p6' },
    ]
    const domain = [...hardware, { encoder: 'x265', preset: 'medium' }]
      .flatMap(family => [18, 22, 26].map(quality => ({ ...family, quality })))
    const first = candidate({ ...hardware[0], quality: 22, vmafP5: 85 })
    const second = candidate({ ...hardware[1], quality: 22, vmafP5: 85 })
    const third = candidate({ ...hardware[2], quality: 22, vmafP5: 85 })
    expect(nextCandidateSearch(domain, [first], 'balanced')).toEqual([domain[4]])
    expect(nextCandidateSearch(domain, [first, second], 'balanced')).toEqual([domain[7]])
    expect(nextCandidateSearch(domain, [first, second, third], 'balanced')).toEqual([domain[0]])
  })

  it('moves to the next preset after adaptively completing the earlier preset domain', () => {
    const domain: CandidateEncodingParameters[] = ['medium', 'slow'].flatMap(preset => [18, 22, 26].map(quality => ({ encoder: 'x265', preset, quality })))
    const medium = [18, 20, 22, 24, 26].map(quality => candidate({ preset: 'medium', quality, vmafMean: 90, vmafP5: 85 }))
    expect(nextCandidateSearch(domain, medium, 'balanced')).toEqual([domain[4]])
    expect(nextCandidateSearch(domain, [candidate({ preset: 'medium', quality: 22 })], 'balanced')).toEqual([domain[2]])
  })

  it('uses the existing budget in each family even when early probes all fail or pass', () => {
    const families = ['hardware', 'x265'].flatMap(encoder => ['medium', 'slow'].map(preset => ({ encoder, preset })))
    const domain = families.flatMap(family => [18, 22, 26].map(quality => ({ ...family, quality })))
    const measured: MeasuredCandidate[] = []
    const budget = 5
    for (let index = 0; index < families.length * budget; index++) {
      const [next] = nextCandidateSearch(domain, measured, 'balanced', budget)
      expect(next).toMatchObject(families[Math.floor(index / budget)])
      expect(measured.map(candidateEncodingKey)).not.toContain(candidateEncodingKey(next))
      measured.push(candidate({ ...next, vmafP5: next.encoder === 'hardware' ? 85 : 94 }))
    }
    expect(nextCandidateSearch(domain, measured, 'balanced', budget)).toEqual([])
    expect(measured.slice(0, 5).map(point => point.quality)).toEqual([22, 18, 20, 19, 21])
    expect(measured.slice(10, 15).map(point => point.quality)).toEqual([22, 26, 18, 20, 24])
  })

  it('finds a feasible interior setting despite agreeing failed anchors, without enlarging the cap', () => {
    const domain = [18, 22, 26].map(quality => ({ encoder: 'x265', preset: 'medium', quality }))
    const measured: MeasuredCandidate[] = []
    for (let index = 0; index < 5; index++) {
      const [next] = nextCandidateSearch(domain, measured, 'balanced', 5)
      measured.push(candidate({ ...next, vmafP5: next.quality === 20 ? 94 : 85 }))
    }
    expect(selectMeasuredCandidate('balanced', measured).quality).toBe(20)
    expect(nextCandidateSearch(domain, measured, 'balanced', 5)).toEqual([])
  })

  it('gives a responsive encoder the next probe when the latest observation repeats, without discarding coordinates', () => {
    const hevc = { encoder: 'nvenc_h265', gpuId: 'nvidia', preset: 'p6' }
    const av1 = { encoder: 'nvenc_av1', gpuId: 'nvidia', preset: 'p6' }
    const domain = [hevc, av1].flatMap(family => [10, 18, 26].map(quality => ({ ...family, quality })))
    const response = '1'.repeat(64)
    const result = (family: typeof hevc, quality: number, sampleResponseFingerprint?: string) =>
      candidate({ ...family, quality, sampleResponseFingerprint, incompleteMeasurement: true, vmafP5: 85 })
    const measured = [result(hevc, 18, response), result(av1, 18), result(hevc, 10, response)]

    expect(nextCandidateSearch(domain, measured, 'balanced', 3)).toEqual([{ ...av1, quality: 10 }])
    // Identical summary scores alone are not compared as equivalent sample evidence.
    expect(nextCandidateSearch(domain, [...measured.slice(0, 2), result(hevc, 10)], 'balanced', 3))
      .toEqual([{ ...hevc, quality: 14 }])
    expect(nextCandidateSearch(domain, measured, 'balanced', 3, undefined)).not.toEqual([])
    expect(nextCandidateSearch(domain, [...measured, result(av1, 10), result(av1, 26)], 'balanced', 3))
      .toEqual([{ ...hevc, quality: 14 }])
  })

  it('does not stop exploring presets when an earlier preset has an eligible result', () => {
    const domain: CandidateEncodingParameters[] = ['medium', 'slow'].flatMap(preset => [18, 22, 26].map(quality => ({ encoder: 'x265', preset, quality })))
    const medium = [18, 20, 22, 24, 26].map(quality => candidate({ preset: 'medium', quality, outputBytes: 70 }))

    expect(nextCandidateSearch(domain, medium, 'balanced')).toEqual([domain[4]])
  })

  it('replays the AV1 split-coverage rejection without interpreting partial p5 as a quality trend', () => {
    const family = { encoder: 'nvenc_av1', gpuId: 'gpu', preset: 'p6' }
    const domain = [24, 36, 48].map(quality => ({ ...family, quality }))
    const miss = (quality: number, vmafP5: number, sampledDurationSeconds: number) => candidate({
      ...family, quality, vmafP5, sampledDurationSeconds, incompleteMeasurement: true,
      qualityRejectedReason: 'Final p5 is mathematically impossible',
    })
    const measured = [miss(36, 90.86, 1.001)]
    expect(nextCandidateSearch(domain, measured, 'balanced')).toEqual([{ ...family, quality: 24 }])
    measured.push(miss(24, 90.71, 2.002))
    expect(nextCandidateSearch(domain, measured, 'balanced')).toEqual([{ ...family, quality: 30 }])
    measured.push(miss(30, 89, 1.001))
    expect(nextCandidateSearch(domain, measured, 'balanced')).toEqual([{ ...family, quality: 27 }])
    expect(() => selectMeasuredCandidate('balanced', measured)).toThrow('No complete comparable measured candidate')
  })

  it.each([24, 72])('uses the final zero-based p5 rank for %s expected frames', total => {
    const rank = Math.floor(total * 0.05)
    const floor = 92
    const tail = Array(rank).fill(floor - 0.01)
    expect(getImpossibleQualityReason('balanced', [...tail, floor], [], total)).toBeUndefined()
    expect(getImpossibleQualityReason('balanced', [...tail, floor - 0.01], [], total)).toContain('VMAF p5 cannot reach')
    const complete = [...tail, floor, ...Array(total - rank - 1).fill(100)].sort((a, b) => a - b)
    expect(complete[rank]).toBe(floor)
    expect(getImpossibleQualityReason('balanced', complete, [], total)).toBeUndefined()
    expect(() => getImpossibleQualityReason('balanced', Array(total + 1).fill(100), [], total)).toThrow()
  })

  it('rejects partial candidates only when the full-sample quality gate is mathematically impossible', () => {
    expect(getImpossibleQualityReason('balanced', Array(10).fill(0), [], 10)).toContain('VMAF mean cannot reach')
    expect(getImpossibleQualityReason('balanced', [80], [], 20)).toBeUndefined()
    expect(getImpossibleQualityReason('balanced', Array(2).fill(80), [], 20)).toContain('VMAF p5 cannot reach')
    expect(getImpossibleQualityReason('balanced', [], [9, 9, 9], 3)).toContain('CAMBI cannot reach')
  })

  it('excludes candidates marked as impossible from quality-passing selection', () => {
    expect(() => selectMeasuredCandidate('balanced', [candidate({ qualityRejectedReason: 'VMAF mean cannot reach 95' })]))
      .toThrow('No complete comparable measured candidate')
  })

  it('never selects a quality-passing candidate with incomplete measurement coverage', () => {
    expect(() => selectMeasuredCandidate('balanced', [candidate({ incompleteMeasurement: true })]))
      .toThrow('No complete comparable measured candidate')
  })

})

describe('findLongestContinuousLowVmafRun', () => {
  it('reports the longest contiguous below-profile-p5 run with frame timestamps', () => {
    expect(findLongestContinuousLowVmafRun('balanced', [93, 91, 90, 94, 91, 90, 89], [0, 1, 2, 3, 4, 5, 6])).toEqual({
      frameCount: 3,
      startTimestampSeconds: 4,
      endTimestampSeconds: 6,
      threshold: 92,
    })
  })

  it('does not treat an isolated low frame as a sustained run', () => {
    expect(findLongestContinuousLowVmafRun('balanced', [95, 91, 95], [10, 11, 12])).toEqual({
      frameCount: 1,
      startTimestampSeconds: 11,
      endTimestampSeconds: 11,
      threshold: 92,
    })
  })

  it('rejects mismatched frame evidence instead of inferring timestamps', () => {
    expect(() => findLongestContinuousLowVmafRun('balanced', [91], [])).toThrow('equal lengths')
  })
})

describe('selectCalibrationRepresentatives', () => {
  it('does not count alternate editions or unidentified episodes as independent training titles', () => {
    const common = { file_path: 'file', width: 1920, height: 1080, video_bitrate_kbps: 5000, video_frame_rate: 24 }
    const movies = [1, 2, 3].map(id => ({ ...common, id, type: 'movie' as const, tmdb_id: id <= 2 ? 'shared' : 'different' }))
    expect(selectCalibrationRepresentatives(movies, 4)).toHaveLength(2)
    const unknownEpisodes = [1, 2, 3].map(id => ({ ...common, id, type: 'episode' as const }))
    expect(selectCalibrationRepresentatives(unknownEpisodes, 4)).toEqual([])
  })

  it('separates known Dolby Vision profile, container and color space in inventory cohorts', () => {
    const item = { type: 'movie' as const, video_codec: 'HEVC', hdr_format: 'Dolby Vision', width: 1920, height: 1080, color_bit_depth: 10, video_frame_rate: 24, color_space: 'bt2020nc', dolby_vision_profile: 5, container: 'mkv' }
    expect(calibrationInventoryKey(item)).toBe(calibrationInventoryKey({ ...item, container: 'matroska' }))
    expect(calibrationInventoryKey(item)).not.toBe(calibrationInventoryKey({ ...item, dolby_vision_profile: 8 }))
    expect(calibrationInventoryKey(item)).not.toBe(calibrationInventoryKey({ ...item, container: 'mp4' }))
    expect(calibrationInventoryKey(item)).not.toBe(calibrationInventoryKey({ ...item, color_space: 'bt709' }))
  })
  it('is independent of database order and uses distinct titles spanning technical strata', () => {
    const media = [1, 2, 3, 4, 5, 6].map(id => ({
      id, type: 'episode' as const, series_identity_key: id <= 2 ? 'shared' : String(id),
      file_path: String(id), width: id <= 3 ? 1920 : 3840, height: id <= 3 ? 1080 : 2160,
      video_bitrate_kbps: id * 1000, video_frame_rate: 24,
    }))
    const result = selectCalibrationRepresentatives(media, 4)
    expect(selectCalibrationRepresentatives([...media].reverse(), 4)).toEqual(result)
    expect(new Set(result.map(entry => entry.item.series_identity_key)).size).toBe(4)
    expect(result[0].item.id).toBe(1)
    expect(result.at(-1)?.item.id).toBe(6)
    expect(result.filter(entry => entry.role === 'calibration')).toHaveLength(2)
  })
})

it('preserves distinct device, family and quality identities despite delimiters in GPU IDs', () => {
  const first = { encoder: 'enc', gpuId: 'a/b', preset: 'c', quality: 22 }
  const second = { encoder: 'enc/a', gpuId: 'b', preset: 'c', quality: 22 }
  expect(candidateDeviceKey(first)).not.toBe(candidateDeviceKey(second))
  expect(candidateFamilyKey(first)).not.toBe(candidateFamilyKey(second))
  expect(candidateEncodingKey(first)).not.toBe(candidateEncodingKey({ ...first, quality: 23 }))
  expect(candidateFamilyKey(first)).not.toBe(candidateFamilyKey({ ...first, measuredEncoderControl: 'spatial-aq-on' }))
  expect(candidateEncodingKey(first)).not.toBe(candidateEncodingKey({ ...first, measuredEncoderControl: 'spatial-aq-on' }))
  expect(candidateDeviceKey({ encoder: 'enc' })).not.toBe(candidateDeviceKey({ encoder: 'enc', gpuId: 'software' }))
})

describe('VMAF v1 model-qualified evidence', () => {
  const old: MeasuredCandidate = { encoder: 'x265', preset: 'medium', quality: 22, outputBytes: 100,
    sampledDurationSeconds: 1, vmafMean: 100, vmafP5: 100, cambiMean: 0, encodingDurationMs: 2 }
  const sdr = { ...old, metricBasis: { model: 'vmaf_v1.0.16_3d0h', domain: 'sdr', vmafMaximum: 100, qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' } } satisfies MeasuredCandidate
  const hdr: MeasuredCandidate = { ...old, metricBasis: { model: 'hdr_vmaf_v1.1.8_3d0h', domain: 'hdr10', vmafMaximum: 100, qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' } }

  it('recommends native measured candidates without borrowing gates across models', () => {
    expect(selectMeasuredCandidate('balanced', [sdr])).toEqual(sdr)
    expect(() => selectMeasuredCandidate('balanced', [old, sdr])).toThrow('different VMAF models')
    expect(() => selectMeasuredCandidate('balanced', [sdr, hdr])).toThrow('different VMAF models')
    expect(getNonDominatedMeasuredCandidates('balanced', [old, sdr])).toEqual([])
    const calibratedSdr: MeasuredCandidate = { ...sdr, metricBasis: { ...sdr.metricBasis!, qualityContract: 'calibrated' } }
    expect(getNonDominatedMeasuredCandidates('balanced', [old, calibratedSdr])).toEqual([])
    expect(rankAlternativeMeasuredFinalists([old, calibratedSdr])).toEqual([])
    expect(isMeasuredCandidateValidForCalibration(sdr)).toBe(false)
  })


  it('uses native holdout evidence as a model-scoped search prior without authorizing output', () => {
    const collect = (row: MeasuredCandidate): CalibrationCandidateEvidence[] => [1, 2, 3].map(mediaItemId => ({
      scopeKey: 'scope', sourceCodec: 'h264', targetCodec: 'hevc', role: mediaItemId === 3 ? 'holdout' : 'calibration',
      mediaItemId, deviceFingerprint: 'software-runtime-a', measuredCandidate: { ...row, incompleteMeasurement: false, measuredBitDepth: 10 },
      preflightValidated: true, maximumOutputBytesPerSecond: 200,
    }))
    for (const source of [sdr]) {
      const observations = collect(source)
      const priors = buildValidatedCalibrationEntries(observations, '2026-12-05')
      expect(priors).toHaveLength(1)
      expect(priors[0].metricBasis).toEqual(source.metricBasis)
      expect(priors[0].deviceFingerprint).toBe('software-runtime-a')
      expect(priors[0].holdoutCount).toBe(1)
      const point = { encoder: source.encoder, preset: source.preset, quality: source.quality, measuredBitDepth: 10 as const }
      expect(eligibleCalibrationSeeds([point], priors, 'transparent', 'hevc', 200, 10, source.metricBasis)).toEqual([point])
      expect(eligibleCalibrationSeeds([point], priors, 'transparent', 'hevc', 200, 10)).toEqual([])
      expect(selectMeasuredCandidate('balanced', observations.map(row => row.measuredCandidate), 200).metricBasis).toEqual(source.metricBasis)
      expect(buildValidatedCalibrationEntries(observations.slice(0, 2), '2026-12-05')).toEqual([])
    }
    expect(buildValidatedCalibrationEntries([...collect(sdr).slice(0, 2), collect(hdr)[2]], '2026-12-05')).toEqual([])
  })

  it('uses comparable native structural scores for proposals and relative recommendations', async () => {
    const grain = { ...sdr, vmafP5: 90, grainDiagnostics: [{
      sampleIndex: 0, source: { status: 'measured' as const, signalledFrames: 2, sourceRemoved: {
        frames: 24, bitDepth: 8 as const, normalizedRms: { y: .01, u: .005, v: .005 } } },
      structural: { frames: 24, vmafP5: 98, vmafMean: 98, cambiMean: 0 }, acceptanceEvaluated: false as const,
    }] }
    const next = { ...sdr, quality: 24 }
    const key = candidateEncodingKey(grain)
    let basis: string | undefined
    let predictedP5: number | undefined
    expect(await nextOptimStreamProbeAsync(undefined, [grain, next], [grain], new Set([key]), {
      maximumOutputBytesPerSecond: 200, probeWallMs: new Map([[key, 1000]]),
      onDecision: decision => { basis = decision.prediction?.qualityBasis; predictedP5 = decision.prediction?.p5 },
    })).toEqual(next)
    expect(basis).toBe('symmetric-filtered')
    expect(predictedP5).toBeCloseTo(98)
    expect(selectMeasuredCandidate('balanced', [grain])).toEqual(grain)
  })

  it('limits native relative recommendation loss without granting absolute calibration', () => {
    const fidelity = { ...sdr, quality: 20, outputBytes: 90, vmafP5: 97, vmafMean: 99 }
    const knee = { ...sdr, quality: 25, outputBytes: 50, vmafP5: 96, vmafMean: 98 }
    const smallest = { ...sdr, quality: 35, outputBytes: 20, vmafP5: 80, vmafMean: 88 }
    const rows = [fidelity, knee, smallest]
    expect(selectMeasuredCandidate('transparent', rows, 100)).toEqual(fidelity)
    expect(selectMeasuredCandidate('balanced', rows, 100)).toEqual(fidelity)
    expect(selectMeasuredCandidate('maximum_savings', rows, 100)).toEqual(knee)
    // The reference is the best comparable size-feasible observation;
    // an all-low-quality panel cannot establish absolute acceptability.
    expect(selectMeasuredCandidate('maximum_savings', rows, 25)).toEqual(smallest)
    expect(inBudgetOptimStreamTradeoffs(rows, 100)).toContainEqual(smallest)
  })

  it('uses the best feasible quality as the relative reference when the highest point is oversized', () => {
    const oversized = { ...sdr, outputBytes: 120, sampledDurationSeconds: 1, vmafP5: 99, vmafMean: 99, quality: 18 }
    const feasible = { ...sdr, outputBytes: 80, sampledDurationSeconds: 1, vmafP5: 96, vmafMean: 97, quality: 24 }
    const smaller = { ...sdr, outputBytes: 60, sampledDurationSeconds: 1, vmafP5: 94, vmafMean: 95, quality: 28 }
    const choices = inBudgetOptimStreamChoices([oversized, feasible, smaller], 100)
    expect(choices[0].candidate).toMatchObject({ outputBytes: 80, vmafP5: 96, vmafMean: 97 })
  })

  it('does not hide conflicting model or duplicate evidence for attempted settings', async () => {
    const next = { ...sdr, quality: 24 }
    const catalogue = [sdr, hdr, next].map((row, i) => ({ ...row, quality: [22, 20, 24][i] }))
    const [sdrPoint, hdrPoint] = catalogue
    const attempted = new Set([sdrPoint, hdrPoint].map(candidateEncodingKey))
    await expect(nextOptimStreamProbeAsync(undefined, catalogue, [sdrPoint, hdrPoint], attempted)).rejects.toThrow('mixed scoring models')
    await expect(nextOptimStreamProbeAsync(undefined, catalogue, [sdrPoint, sdrPoint], attempted)).rejects.toThrow('duplicate evidence')
  })

  it('includes both endpoints and the verified high-quality AV1 settings', () => {
    const devices = [{ encoder: 'nvenc_av1', gpuId: 'gpu' }, { encoder: 'svt_av1' }]
    const domain = buildMeasuredSearchCatalogue(buildJointComparisonLadder('av1', devices, true))
    expect(domain).toEqual(expect.arrayContaining([
      expect.objectContaining({ encoder: 'nvenc_av1', preset: 'p7', quality: 0.5 }),
      expect.objectContaining({ encoder: 'nvenc_av1', preset: 'p7', quality: 20 }),
      expect.objectContaining({ encoder: 'nvenc_av1', preset: 'p7', quality: 63 }),
      expect.objectContaining({ encoder: 'svt_av1', preset: '6', quality: 1 }),
      expect.objectContaining({ encoder: 'svt_av1', preset: '6', quality: 18 }),
      expect.objectContaining({ encoder: 'svt_av1', preset: '6', quality: 63 }),
    ]))
  })

  it('ignores evidence outside the current catalogue rather than training on it', async () => {
    const points = [18, 20, 22, 24, 26].map(quality => ({ encoder: 'x265', preset: 'medium', quality }))
    const attempted = new Set([candidateEncodingKey(sdr)])
    const options = { maximumOutputBytesPerSecond: 50, probeWallMs: new Map([[candidateEncodingKey(sdr), 30]]) }
    const baseline = await nextOptimStreamProbeAsync(undefined, points, [sdr], attempted, options)
    expect(await nextOptimStreamProbeAsync(undefined, points, [sdr, { ...hdr, quality: 99 }], attempted, options)).toEqual(baseline)
    expect(baseline).toBeDefined()
    expect(attempted.has(candidateEncodingKey(baseline!))).toBe(false)
  })
})


it('does not double-count CAMBI in native VMAF selection or dominance', () => {
  const basis = { model: 'vmaf_v1.0.16_3d0h', domain: 'sdr', vmafMaximum: 100, qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' } as const
  const shared = { encoder: 'x265', preset: 'medium', sampledDurationSeconds: 30, metricBasis: basis } as const
  const a: MeasuredCandidate = { ...shared, quality: 20, vmafMean: 99, vmafP5: 98, cambiMean: 10, outputBytes: 50 }
  const b: MeasuredCandidate = { ...shared, quality: 22, vmafMean: 98, vmafP5: 97, cambiMean: 0, outputBytes: 60 }
  expect(getNonDominatedMeasuredCandidates('balanced', [a,b], 3)).toEqual([a])
  expect(selectMeasuredCandidate('balanced', [a,b], 3)).toBe(a)
})

it('reports all three profile roles and merges coincident diagnostic winners without granting acceptance', () => {
  const basis = { model: 'vmaf_v1.0.16_3d0h', domain: 'sdr', vmafMaximum: 100, qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' } as const
  const row = (quality: number, vmafP5: number, outputBytes: number, encodingDurationMs: number): MeasuredCandidate => ({
    encoder: 'nvenc_h265', gpuId: 'gpu', preset: 'p5', quality, metricBasis: basis, incompleteMeasurement: false,
    sampledDurationSeconds: 1, vmafP5, vmafMean: vmafP5, cambiMean: 0, outputBytes, encodingDurationMs,
  })
  const evidence = [row(10, 99, 90, 300), row(20, 96, 40, 200), row(30, 93, 60, 100), row(40, 80, 95, 400)]
  const choices = inBudgetOptimStreamChoices(evidence, 100)
  expect(choices.map(choice => [choice.objectives, choice.candidate.quality, choice.qualification])).toEqual([
    [['highest-quality', 'balanced'], 10, 'diagnostic-only'],
    [['smallest-file'], 20, 'diagnostic-only'],
  ])
  expect(inBudgetOptimStreamChoices([evidence[0]], 100)[0].objectives).toEqual(['highest-quality', 'balanced', 'smallest-file'])
  const separate = [
    row(10, 99, 99, 300),
    row(11, 98.7, 80, 300), row(12, 98, 76, 300),
    { ...row(20, 96.5, 48, 200), vmafMean: 97.5 },
    { ...row(21, 94.2, 40, 200), vmafMean: 96.2 },
    row(30, 30, 10, 100),
  ]
  expect(inBudgetOptimStreamChoices(separate, 100).map(choice => [choice.objectives, choice.candidate.quality])).toEqual([
    [['highest-quality'], 10], [['balanced'], 20], [['smallest-file'], 21],
  ])
  const tiny = inBudgetOptimStreamChoices([row(10, 99, 99, 1000)], 100,
    { sourceDurationSeconds: 10, sourceSizeBytes: 1000, searchWallSeconds: 5 })[0]
  expect(tiny.economics).toMatchObject({ projectedSavingsBytes: 10, projectedSavingsPercent: 1,
    projectedEncodeSeconds: 10, breakEvenBytesPerComputeSecond: 1, fullOperationBreakEven: 10 / 15 })
  const priced = inBudgetOptimStreamChoices([row(10, 99, 99, 1000)], 100,
    { sourceDurationSeconds: 10, searchWallSeconds: 5, bytesPerComputeSecond: 1 })[0]
  expect(priced).toBeUndefined()
  expect(inBudgetOptimStreamChoices([row(10, 99, 99, 1000)], 100,
    { sourceDurationSeconds: 10, bytesPerComputeSecond: 2 })).toEqual([])
  expect(inBudgetOptimStreamChoices([row(10, 99, 99, 1000)], 100,
    { sourceDurationSeconds: 10, bytesPerComputeSecond: .5 })).toHaveLength(1)
  expect(inBudgetOptimStreamChoices(evidence, 30)).toEqual([])
  expect(selectMeasuredCandidate('balanced', evidence, 100)).toEqual(evidence[0])
})


it('uses declared presets in the joint catalogue without widening quality bounds or mandatory coverage', () => {
  const snapshot = { gpus: [{ id: 'gpu', vendor: 'NVIDIA' as const }],
    deviceEncoders: { gpu: ['nvenc_h265'] },
    declaredPresetDomains: { nvenc_h265: ['p1','p2','p3','p4','p5','p6','p7'] } }
  const device = verifiedOptimizationDevices('hevc', snapshot)[0]
  const expanded = buildMeasuredSearchCatalogue(buildJointComparisonLadder('hevc', [device], true))
  const legacy = buildMeasuredSearchCatalogue(buildJointComparisonLadder('hevc', [{ encoder:device.encoder, gpuId:device.gpuId }], true))
  const ordinary = expanded.filter(point => !point.measuredRateControlMode)
  expect(new Set(ordinary.map(point => point.preset))).toEqual(new Set(snapshot.declaredPresetDomains.nvenc_h265))
  const bounds = (points: CandidateEncodingParameters[]) => [
    Math.min(...points.filter(point => !point.measuredRateControlMode).map(point => point.quality)),
    Math.max(...points.filter(point => !point.measuredRateControlMode).map(point => point.quality)),
  ]
  expect(bounds(expanded)).toEqual(bounds(legacy))
  expect(expanded.length - legacy.length).toBe(177)
  expect(snapshot.declaredPresetDomains.nvenc_h265.filter(preset => isPresetCoverageSeed('nvenc_h265', preset))).toEqual(['p4','p5','p6','p7'])
  expect(isPresetCoverageSeed('qsv_h265', 'veryfast')).toBe(false)
  expect(isPresetCoverageSeed('qsv_h265', 'medium')).toBe(true)
  const softwareSnapshot = { gpus:[],deviceEncoders:{software:['libaom_av1']},
    declaredPresetDomains:{libaom_av1:Array.from({length:9},(_,i)=>String(i))} }
  const aom = verifiedOptimizationDevices('av1',softwareSnapshot)[0]
  const aomExpanded = buildMeasuredSearchCatalogue(buildJointComparisonLadder('av1',[aom],true))
  const aomLegacy = buildMeasuredSearchCatalogue(buildJointComparisonLadder('av1',[{encoder:aom.encoder}],true))
  expect(new Set(aomExpanded.map(point=>point.preset))).toEqual(new Set(softwareSnapshot.declaredPresetDomains.libaom_av1))
  expect(bounds(aomExpanded)).toEqual(bounds(aomLegacy))
  expect(softwareSnapshot.declaredPresetDomains.libaom_av1.filter(preset=>isPresetCoverageSeed('libaom_av1',preset))).toEqual(['4','6','8'])
  const amfSnapshot = {gpus:[{id:'gpu',vendor:'AMD' as const}],deviceEncoders:{gpu:['hevc_amf']},
    declaredPresetDomains:{hevc_amf:['quality','balanced','speed','high_quality']}}
  expect(new Set(buildJointComparisonLadder('hevc',verifiedOptimizationDevices('hevc',amfSnapshot),true).map(point=>point.preset)))
    .toEqual(new Set(amfSnapshot.declaredPresetDomains.hevc_amf))
  expect(isPresetCoverageSeed('hevc_amf','high_quality')).toBe(false)
  // The actual declared subset owns the catalogue: don't inject a P4 lane
  // absent from the declaration.
  expect(new Set(buildJointComparisonLadder('hevc', [{ ...device, declaredPresets: ['p1','p2'] }], true).map(point => point.preset)))
    .toEqual(new Set(['p1','p2']))
})


it('uses only explicit positive NVENC VBR CQ declarations in the ordinary joint catalogue', () => {
  const help = (max: number) => `-cq <float> E..V....... Set target quality level (0 to ${max}, 0 means automatic) for constant quality mode in VBR rate control (from 0 to ${max}) (default 0)`
  const hevc = declaredCqDomain('nvenc_h265', help(51)), av1 = declaredCqDomain('nvenc_av1', help(63))
  expect(hevc).toEqual([0.5, 51]); expect(av1).toEqual([0.5, 63])
  expect(declaredCqDomain('qsv_h265', help(51))).toBeNull()
  expect(declaredCqDomain('nvenc_h265', help(51).replace('<float>', '<int>'))).toBeNull()
  expect(declaredCqDomain('nvenc_h265', help(51).replace('VBR rate control', 'CQP rate control'))).toBeNull()
  expect(declaredCqDomain('nvenc_h265', help(51).replace('0 means automatic', '0 means lossless'))).toBeNull()
  const snapshot = { gpus: [{ id: 'gpu', vendor: 'NVIDIA' as const }], deviceEncoders: { gpu: ['nvenc_h265', 'nvenc_av1'] },
    declaredPresetDomains: { nvenc_h265: ['p1', 'p6'], nvenc_av1: ['p1', 'p6'] }, declaredCqDomains: { nvenc_h265: hevc, nvenc_av1: av1 } }
  expect(hasDeclaredCqDomains(snapshot.deviceEncoders, snapshot.declaredCqDomains)).toBe(true)
  expect(hasDeclaredCqDomains(snapshot.deviceEncoders, { nvenc_h265: [0,51], nvenc_av1: av1 })).toBe(false)
  expect(hasDeclaredCqDomains(snapshot.deviceEncoders, { nvenc_h265: ['0.5',51], nvenc_av1: av1 })).toBe(false)
  expect(hasDeclaredCqDomains(snapshot.deviceEncoders, { nvenc_h265: hevc })).toBe(false)
  expect(verifiedOptimizationDevices('hevc', { ...snapshot, declaredCqDomains: { ...snapshot.declaredCqDomains, nvenc_h265: null } })).toEqual([])
  expect(verifiedOptimizationDevices('hevc', { ...snapshot, declaredCqDomains: { nvenc_av1: av1 } })).toEqual([])
  for (const [codec, n] of [['hevc',102], ['av1',126]] as const) {
    const devices = verifiedOptimizationDevices(codec, snapshot)
    const full = buildMeasuredSearchCatalogue(buildJointComparisonLadder(codec, devices, true))
    const ordinary = full.filter(point => !point.measuredRateControlMode)
    expect(ordinary.length).toBe(2*n)
    expect(ordinary.filter(point => point.preset === 'p6').map(point => point.quality)).toEqual(Array.from({length:n}, (_, i) => (i + 1)/2))
    expect(new Set(ordinary.map(candidateEncodingKey)).size).toBe(ordinary.length)
    expect(full.filter(point => point.measuredRateControlMode).map(point => point.quality)).toEqual(codec==='hevc' ? [14,18,20,22] : [])
  }
  const base = { ...buildTranscodingCapabilities({ffmpeg:true}, [], null, snapshot.deviceEncoders, snapshot.declaredPresetDomains, snapshot.declaredCqDomains), snapshotFingerprint:'actual-binary' }
  const fingerprint = (value: typeof base) => EncoderCapabilityService.prototype.getCapabilitySnapshotFingerprint(value)
  expect(fingerprint(base)).not.toBe(fingerprint({...base, declaredCqDomains:{...snapshot.declaredCqDomains, nvenc_h265:[0.5,50]}}))
  expect(fingerprint(base)).not.toBe(fingerprint({...base, declaredCqDomains:undefined}))
})

it.each([false,true])('prices ordinary terminal receipts from exact container points (partial=%s) and protects the high tier', async (partial) => {
  const { measuredRecommendationPoints, measureMarginalUtility } = await import('@main/services/OptimStreamRecommendationSet.mjs')
  const basis = { model: 'vmaf_v1.0.16_3d0h', domain: 'sdr', vmafMaximum: 100,
    qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' } as const
  const row = (quality: number, mean: number, p5: number, structuralMean: number, rate: number): MeasuredCandidate => ({
    encoder: 'nvenc_h265', gpuId: 'gpu', preset: 'p5', quality, metricBasis: basis,
    sampledDurationSeconds: 1, outputBytes: rate, vmafMean: mean, vmafP5: p5, cambiMean: 0,
    encodingDurationMs: 200, incompleteMeasurement: false,
    pooledStructuralVmaf: { frames: 30, vmafMean: structuralMean, vmafP5: structuralMean - 1 },
  })
  const high = row(20, 97, 94, 96, 75), saver = row(25, 93.5, 89, 99, 60.05), next = row(27, 94, 90, 98, 50.05)
  const projection = { sourceBytes: 1000, durationSeconds: 10, retainedBytesPerSecond: 20 }
  const cap = 80, tier = (point: MeasuredCandidate) => optimStreamRecommendationTier(point,'balanced',cap,projection)
  expect([high,saver,next].map(tier)).toEqual(['high','space-saver','space-saver'])
  const measurements = [high,saver], attempted = new Set(measurements.map(candidateEncodingKey))
  const engine = createOptimizationEngine(Infinity,'anchored-replacement-experimental')
  const admission = createOptimStreamControlVerification(async () => { throw new Error('unexpected encoder control') }, [], undefined, () => undefined)
  const { createOptimStreamObservationStore } = await import('@main/services/transcoding/OptimStreamObservationStore')
  const { mkdtemp,rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const directory=await mkdtemp(join(tmpdir(),'optimstream-engine-checkpoint-'))
  const store=createOptimStreamObservationStore(directory), scope='d'.repeat(64), sourceKey='b'.repeat(64), other='a'.repeat(64)
  const controller=new AbortController(), cancellation=new Error("test interruption after durable receipt")
  let checkpointObserved=false, pending=false, firstDispatchMs=0, dispatches=0
  try {
    await expect(engine.run({catalogue:[high,saver,next],measurements,attempted,admission,profile:'balanced',ordered:false,
      signal:controller.signal,
      async onMarginalUtilityReceipt() {
        await store.upsertMarginalUtilityTrajectory(scope,{sourceKey,complete:false,receipts:engine.recommendationMarginalUtility})
      },
      async afterMeasurement() {
        const rows=await store.readMarginalUtilityHistory(scope,other)
        expect(rows).toEqual([{sourceKey,complete:false,receipts:engine.recommendationMarginalUtility}])
        checkpointObserved=true
        controller.abort(cancellation)
      },
      enforceBudget:true,maximumOutputBytesPerSecond:cap,probeWallMs:new Map([[candidateEncodingKey(high),1000],[candidateEncodingKey(saver),1000]]),
      feasibilityPolicy:{history:[],metricModel:basis.model,recommendationQualityBasis:'symmetric-filtered',recommendationAcquisition:true,
        recommendationAdmission:createOptimStreamRecommendationAdmission('balanced',cap,projection),recommendationTier:tier,
        primaryQualityGate:{vmafMean:95,vmafP5:92},spaceSaverAdmission:{qualityGate:{vmafMean:93,vmafP5:88},maximumOutputBytes:900},
        recommendationSource:{sourceBytes:1000,sourceRate:100,retainedRate:20},economics:{sourceDurationSeconds:10},
        ...(partial?{tuningWindowCosts:{observations:()=>pending?[{point:next,elapsedMs:firstDispatchMs,durationSeconds:1}]:[],
          remainingSeconds:key=>key===candidateEncodingKey(next)?pending?1:2:2,isPending:key=>pending&&key===candidateEncodingKey(next)}}:{})},
      async measure(point,started){
        expect(candidateEncodingKey(point)).toBe(candidateEncodingKey(next))
        dispatches++
        if(partial&&dispatches===1){
          await new Promise(resolve=>setTimeout(resolve,25))
          firstDispatchMs=performance.now()-started
          pending=true
          return {reusedWindowCount:0,partialTuning:true}
        }
        pending=false
        measurements.push(next)
      }})).rejects.toBe(cancellation)
    const receipt = engine.recommendationMarginalUtility.find(row=>row.phase==='recommendation-search')
    expect(receipt).toBeDefined()
    expect(dispatches).toBe(partial?2:1)
    if(partial)expect(receipt!.costSeconds*1000).toBeGreaterThanOrEqual(firstDispatchMs)
    const points = (rows: MeasuredCandidate[]) => measuredRecommendationPoints(rows,{...projection,maximumVideoRate:cap,
      candidateKey:candidateEncodingKey,comparable:isComparableOptimStreamObservation,qualityBasis:'symmetric-filtered',recommendationTier:tier})!
    const before = points([high,saver]), after = points([high,saver,next])
    expect(before[1].spaceSaverOnly).toBe(true)
    expect(before[1].savings).toBeCloseTo(.1995,12)
    const expected = measureMarginalUtility(before,after,{phase:'recommendation-search',effortReference:receipt!.effortReference,costSeconds:receipt!.costSeconds})
    expect(receipt).toEqual(expected)
    expect(checkpointObserved).toBe(true)
    expect(controller.signal.aborted).toBe(true)
    expect(await store.readMarginalUtilityHistory(scope,other)).toEqual([{sourceKey,complete:false,receipts:engine.recommendationMarginalUtility}])
  } finally {await rm(directory,{recursive:true,force:true})}
})

it('admits actual built-in CUDA feedback only in its ordinary exact scope', async () => {
  const { admitOrdinaryOutputFeedback } = await import('../../../scripts/optimization-measure-synthetic.mjs')
  const { ChildProcessMeasurementRunner, isBuiltinVmafxFrameMetricScorer } = await import('@main/services/MeasuredOptimizationService')
  const { VmafxFrameMetricScorer, FfmpegFrameMetricScorer } = await import('@main/services/transcoding/FrameMetricScorer')
  const runner = new ChildProcessMeasurementRunner()
  const builtin = new VmafxFrameMetricScorer(runner, 'cuda')
  const external = new FfmpegFrameMetricScorer(runner, 'vmafx', 'cuda')
  const scope = {outputFeedbackScope:'exact-scope',referenceRun:false,session:false,isolatedJointEvidence:false,
    configuredFullFileCalibration:false,experimentalMeasurement:false,reviewDirectory:false,capture:false,
    configuredFrameMetricScorer:builtin,isBuiltinVmafxFrameMetricScorer}
  expect(admitOrdinaryOutputFeedback(scope)).toBe(true)
  expect(admitOrdinaryOutputFeedback({...scope,configuredFrameMetricScorer:external})).toBe(false)
  expect(admitOrdinaryOutputFeedback({...scope,configuredFrameMetricScorer:undefined})).toBe(true)
  expect(admitOrdinaryOutputFeedback({...scope,outputFeedbackScope:undefined})).toBeFalsy()
  for(const flag of ['referenceRun','session','isolatedJointEvidence','configuredFullFileCalibration','experimentalMeasurement','reviewDirectory','capture'])
    expect(admitOrdinaryOutputFeedback({...scope,[flag]:true})).toBe(false)
})
