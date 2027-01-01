import { describe, expect, it, vi } from 'vitest'
import { gaussianAxisIntegral, createCovarianceFactor } from '@fluxcommon/optimization'
import * as recommendations from '@main/services/OptimStreamRecommendationSet.mjs'
import { nextOptimStreamProbeAsync, candidateEncodingKey, candidateDeviceKey, candidateFamilyKey, isComparableOptimStreamObservation, sameOptimizationMetricContract, countResolvedOptimizationCoordinates, createOptimStreamRecommendationAdmission, optimStreamRecommendationTier } from '@main/services/MeasuredOptimizationPolicy'
import { createPackedOrdinalPredictions, createOptimStreamCoordinateControlCache, optimStreamObjectiveSteps, solveOptimStreamProbe, boundedQualityImprovement, createOptimStreamPosteriorCache, includeOptimStreamCatalogueQualityRange, softCompressionSlope, calibratedAdaptiveParetoGap, titleLaneQualityPrior, strictLogRateFeasibilityProbability, optimStreamSizeLowerBoundExceedsCap, screeningSurvivalTarget, terminalAcquisitionCeiling } from '@main/services/OptimStreamObjective'
import { createOptimizationSolver } from '@main/services/OptimizationSolver'
import type { CandidateEncodingParameters, MeasuredCandidate, MeasuredCandidateSample } from '@main/services/MeasuredOptimizationPolicy'
import type { OptimStreamRecommendationPhase } from '@main/services/OptimStreamObjective'
import { sameTuningWindowBinding, sameFrozenPanelBase } from '@main/services/transcoding/SamplePanelResponse'
import { createOptimStreamLaneKeys } from '@main/services/transcoding/OptimStreamSourceIdentity.mjs'
import { isFinitePanelBounds } from '@main/services/transcoding/MeasuredSamplePlan'

const point = (preset: string, quality: number): CandidateEncodingParameters => ({
  encoder: 'encoder', gpuId: 'device', preset, quality, measuredBitDepth: 10,
})
const measured = (p: CandidateEncodingParameters, overrides: Partial<MeasuredCandidate> = {}): MeasuredCandidate => ({
  ...p, sampledDurationSeconds: 1, outputBytes: 80, encodingDurationMs: 3000,
  vmafP5: 90, vmafMean: 96, cambiMean: 0, ...overrides,
})

describe('objective-driven OptimStream proposals', () => {
  it('interns only distinct lane identities while retaining exact legacy strings and insertion order', () => {
    const keys = createOptimStreamLaneKeys()
    const devices: CandidateEncodingParameters[] = [
      { ...point('p1', 20), encoder: 'nvenc_h265', gpuId: 'gpu,["0"]' },
      { ...point('p1', 20), encoder: 'nvenc_h265', gpuId: 'gpu1', measuredBitDepth: 8 },
      { ...point('p1', 20), encoder: 'libaom_av1', gpuId: undefined, measuredBitDepth: undefined },
      { ...point('p1', 20), encoder: 'libaom_av1', gpuId: undefined, measuredRateControlMode: 'libaom-constrained-quality', measuredTargetRateKbps: 1000 },
      { ...point('p1', 20), encoder: 'nvenc_h265', gpuId: 'gpu,["0"]', measuredRateControlMode: 'nvenc-hevc-constqp', measuredBitDepth: 8 },
      { ...point('p1', 20), encoder: 'libaom_av1', gpuId: undefined, measuredBitDepth: 10 },
    ]
    const expectedDepth = new Set<string>(), expectedConditional = new Set<string>()
    const actualDepth = new Set<string>(), actualConditional = new Set<string>()
    const distinctDevices = new Set<string>(), distinctConstrained = new Set<string>()
    for (let repeat = 0; repeat < 256; repeat++) for (const device of devices) {
      const row = { ...device, preset: String(repeat), quality: repeat % 51 }
      const canonical = candidateDeviceKey(row)
      const depth = JSON.stringify([canonical, row.measuredBitDepth])
      const constrained = row.measuredRateControlMode === 'libaom-constrained-quality'
      const conditional = constrained ? JSON.stringify([canonical, row.measuredRateControlMode]) : canonical
      distinctDevices.add(canonical)
      if (constrained) distinctConstrained.add(conditional)
      expectedDepth.add(depth); expectedConditional.add(conditional)
      actualDepth.add(keys.depth(row)); actualConditional.add(keys.conditional(row))
      expect(keys.depth(row)).toBe(depth)
      expect(keys.conditional(row)).toBe(conditional)
    }
    expect([...actualDepth]).toEqual([...expectedDepth])
    expect([...actualConditional]).toEqual([...expectedConditional])
    expect(keys.internedKeyCount).toBe(distinctDevices.size + expectedDepth.size + distinctConstrained.size)
    expect(keys.internedKeyCount).toBe(9)
    expect(createOptimStreamLaneKeys().internedKeyCount).toBe(0)
  })
  it('shares control-token sets within one objective while preserving exact legacy token semantics', () => {
    const controls = createOptimStreamCoordinateControlCache()
    const definitions = [undefined, '', 'aq-12', 'aq-12+lookahead', 'lookahead+aq-12', 'aq-12+aq-12', 'a++b']
    for (const definition of definitions) {
      const value = controls(definition)
      expect(value).toBe(controls(definition))
      expect([...value]).toEqual([...new Set(definition?.split('+'))])
    }
    expect(controls(undefined)).not.toBe(controls(''))
    expect(controls('aq-12')).not.toBe(controls('aq-12+lookahead'))
    expect(createOptimStreamCoordinateControlCache()('aq-12')).not.toBe(controls('aq-12'))
  })

  it.each([
    {registry:undefined,definitions:[undefined,'','aq-12','b-frames-3+gop-240','aq-12+gop-240+b-frames-3',
      'b-frames-3+gop-240+aq-12','aq-12+aq-12','aq-12++legacy','aom-grain-8-no-denoise','legacy+gop-240']},
    {registry:Array.from({length:70},(_,i)=>'token-'+i),definitions:[undefined,'','token-0','token-31+token-32',
      'token-31+token-63+token-64+token-69','token-69+token-64+token-63+token-31','token-32+token-32','token-69++legacy','token-0+token-64','legacy+token-31']},
  ])('preserves exact posterior whitening across known, unknown and multiword control sets (%#)', ({registry,definitions}) => {
    const intern=createOptimStreamCoordinateControlCache(registry)
    const another=createOptimStreamCoordinateControlCache(registry)
    const coordinates = definitions.map((definition,index)=>({
      point:point('p1',20+index),numeric:index/definitions.length,
      categorical:[index%2,'p1'],controls:intern(definition),
    }))
    const crossInvocation=definitions.map((definition,index)=>({...coordinates[index],controls:another(definition)}))
    const raw=definitions.map((definition,index)=>({...coordinates[index],controls:new Set(definition?.split('+'))}))
    const legacyDistance = (a: typeof coordinates[number], b: typeof coordinates[number]) => {
      let controls = 0, categories = 0
      for (const token of a.controls) if (!b.controls.has(token)) controls++
      for (const token of b.controls) if (!a.controls.has(token)) controls++
      for (let i = 0; i < a.categorical.length; i++) categories += Number(a.categorical[i] !== b.categorical[i])
      return (a.numeric - b.numeric) ** 2 + 0 + controls + categories
    }
    const expected = createCovarianceFactor<typeof coordinates[number]>(
      (a,b) => Math.exp(-legacyDistance(a,b) / 2), (a,b) => legacyDistance(a,b) === 0, 1e-6)
    const actual = createOptimStreamPosteriorCache().full
    for(const rows of [coordinates,[...coordinates].reverse(),crossInvocation,
      [...coordinates,...crossInvocation.slice(0,3),...raw.slice(-3)]]){
      for (const _ of expected.update(rows)) { /* advance the real factor */ }
      for (const _ of actual.update(rows)) { /* advance the real factor */ }
      const values = rows.map((_, i) => Math.sin(i))
      expect(actual.size).toBe(expected.size)
      expect(actual.whiten(values)).toEqual(expected.whiten(values))
    }
  })

  it('constrains terminal acquisition by partial survival without double-discounting expected gain',()=>{
    expect(terminalAcquisitionCeiling(.8,Math.log(.25),2)?.optimisticGainUpper).toBeCloseTo(.2)
    expect(terminalAcquisitionCeiling(.8,Math.log(.25),2,.1)?.optimisticGainUpper).toBeCloseTo(.1)
    expect(terminalAcquisitionCeiling(.8,Math.log(.25),2,.5)?.optimisticGainUpper).toBeCloseTo(.2)
    expect(terminalAcquisitionCeiling(.8,-Infinity,2,.5)?.gainPerSecondUpper).toBe(0)
    expect(terminalAcquisitionCeiling(.8,Math.log(.25),0)).toBeUndefined()
    expect(terminalAcquisitionCeiling(.8,Math.log(.25),2)?.continuationCostKnown).toBe(false)
    const rare=terminalAcquisitionCeiling(.8,-1000,2)!
    expect(rare.gainPerSecondUpper).toBe(0)
    expect(rare.logGainPerSecondUpper).toBeCloseTo(Math.log(.8)-1000-Math.log(2))
    expect(terminalAcquisitionCeiling(.8,-Infinity,2)?.logGainPerSecondUpper).toBe(-Infinity)
    const probe={kind:'probe',costSeconds:rare.nextActionSeconds}
    const coverage={kind:'coverage-probe',costSeconds:1}
    const supported={kind:'qualification',costSeconds:1,gainPerSecond:0.01}
    expect(recommendations.selectRecommendationAction({probe,cold:[coverage],remainingSeconds:3})).toBe(probe)
    expect(recommendations.selectRecommendationAction({probe,qualification:[supported],cold:[coverage],remainingSeconds:3})).toBe(supported)
  })
  it('admits one unresolved timing observation only alongside a protected priced action',()=>{
    const supported={kind:'probe',candidateKey:'supported',costSeconds:2,gainPerSecond:.01}
    const unresolved={kind:'unresolved-timing',candidateKey:'unknown'}
    expect(recommendations.selectRecommendationAction({probe:supported,unresolvedTiming:unresolved,
      allowUnpricedObservation:true,remainingSeconds:3})).toEqual({...unresolved,protectedAction:supported})
    expect(recommendations.selectRecommendationAction({probe:supported,unresolvedTiming:unresolved,
      allowUnpricedObservation:false,remainingSeconds:3})).toBe(supported)
    expect(recommendations.selectRecommendationAction({probe:supported,unresolvedTiming:unresolved,
      allowUnpricedObservation:true,remainingSeconds:2})).toBe(supported)
    expect(recommendations.selectRecommendationAction({unresolvedTiming:unresolved,allowUnpricedObservation:true,
      remainingSeconds:3})).toBeUndefined()
  })
  it.each(['primary-reference','symmetric-filtered'] as const)('conditions partial primary support, not structural observations, and invalidates shared cache (%s)',basis=>{
    const a={...point('p1',20),encoder:'nvenc_h265'}, b={...a,quality:30}, c={...a,quality:31}
    const catalogue=[a,b,c],cache=createOptimStreamPosteriorCache()
    const exact=(x:CandidateEncodingParameters)=>measured(x,{vmafMean:97,vmafP5:95,
      pooledStructuralVmaf:{vmafMean:98,vmafP5:96,frames:24}})
    const seen=(complete:boolean)=>[a,...(complete?[b]:[])].map(x=>({point:exact(x),probeMs:1000}))
    const gate={vmafMean:95,vmafP5:92}
    const run=(partial:boolean,complete=false,posteriorCache=cache)=>{
      let target:import('@main/services/OptimStreamObjective').OptimStreamAdaptiveForecast|undefined
      const rows=seen(complete)
      solveOptimStreamProbe(catalogue,[c],rows.map(r=>r.point),rows,100,undefined,false,posteriorCache,[],
        {history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:basis,recommendationAcquisition:true,
          primaryQualityGate:gate,recommendationTier:()=> 'high',
          recommendationSource:{sourceRate:100,retainedRate:0},economics:{sourceDurationSeconds:180},
          collectForecastMarginals:true,onForecast:x=>{if(candidateEncodingKey(x.point)===candidateEncodingKey(c))target=x},
          tuningWindowCosts:{observations:()=>[{point:a,elapsedMs:1000,durationSeconds:1}],
            remainingSeconds:()=>3,nextWindowSeconds:()=>1,isPending:()=>false,
            screening:{gates:[gate,{vmafMean:93,vmafP5:88}],windowSeconds:()=>1,
              observations:()=>partial?[{point:b,upperMean:65,upperP5:60,elapsedMs:1000,durationSeconds:1}]:[]}}})
      return target?.jointMarginals
    }
    const initial=run(false),conditioned=run(true)
    expect(initial).toBeDefined();expect(conditioned).toBeDefined()
    if(basis==='primary-reference')expect(conditioned!.p5!.mean).toBeLessThan(initial!.p5!.mean)
    else{
      expect(conditioned!.primaryP5!.mean).toBeLessThan(initial!.primaryP5!.mean)
      expect(conditioned!.p5).toEqual(initial!.p5)
    }
    expect(conditioned!.logRate).toEqual(initial!.logRate)
    expect(run(true,false,createOptimStreamPosteriorCache())).toEqual(conditioned)
    expect(run(false)).toEqual(initial)
    expect(run(true,true)).toEqual(run(false,true,createOptimStreamPosteriorCache()))
  })

  it('reuses equivalent reconstructed coordinates but misses after catalogue normalization changes',()=>{
    const a=point('p1',20), b=point('p1',30), measuredA=measured(a)
    const forecast=(catalogue:CandidateEncodingParameters[], candidate:CandidateEncodingParameters, cache= createOptimStreamPosteriorCache())=>{
      let result:import('@main/services/OptimStreamObjective').OptimStreamAdaptiveForecast|undefined
      solveOptimStreamProbe(catalogue,[candidate],[measuredA], [{point:measuredA,probeMs:1000}],100,undefined,false,cache,[],{
        history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationAcquisition:true,
        recommendationSource:{sourceRate:100,retainedRate:0},economics:{sourceDurationSeconds:180},
        onForecast:x=>{if(candidateEncodingKey(x.point)===candidateEncodingKey(candidate))result=x},
      })
      return result
    }
    const cache=createOptimStreamPosteriorCache()
    const first=forecast([a,b],b,cache), equivalent=forecast([{...a},{...b}],{...b},cache)
    expect(first).toBeDefined()
    expect(equivalent).toEqual(first)
    const changedCatalogue=[a,b,{...a,quality:40}]
    const normalized=forecast(changedCatalogue,{...b},cache)
    const fresh=forecast(changedCatalogue,{...b})
    expect(normalized).toEqual(fresh)
  })

  it('packs exact numerical prediction values, independent revisions and unavailable channels',()=>{
    const packed=createPackedOrdinalPredictions(3)
    const versions={rate:0,q:0,cost:0,mean:0,banding:0,encode:0,primaryMean:0,primaryP5:0}
    const requested=['rate','q','cost'] as const
    expect(packed.read(1,.5,0,versions,requested)).toEqual({})
    packed.write(1,'rate',0,{mean:-0,sd:NaN})
    packed.write(1,'q',0,undefined)
    packed.write(1,'cost',0,{mean:Infinity,sd:1/3})
    const row=packed.read(1,.5,0,versions,requested)
    expect(Object.is(row.rate!.mean,-0)).toBe(true)
    expect(Number.isNaN(row.rate!.sd)).toBe(true)
    expect(Object.hasOwn(row,'q')).toBe(true)
    expect(row.q).toBeUndefined()
    expect(row.cost).toEqual({mean:Infinity,sd:1/3})
    expect(packed.allocatedBytes).toBe(276)
    expect(packed.read(1,.5,0,{...versions,q:2},requested)).toEqual({rate:row.rate,cost:row.cost})
    packed.write(1,'q',2,{mean:0.5,sd:0.1})
    expect(packed.read(1,.5,0,{...versions,q:2},requested).q).toEqual({mean:0.5,sd:0.1})
    expect(packed.read(1,.5,1,versions,requested)).toEqual({})
    packed.write(1,'rate',0,{mean:1,sd:1})
    expect(packed.read(1,.6,1,versions,requested)).toEqual({})
    expect(packed.read(2,.5,0,versions,requested)).toEqual({})
    expect(Object.is(row.rate!.mean,-0)).toBe(true)
    const boundary=createPackedOrdinalPredictions(5000)
    boundary.write(4095,'rate',0,{mean:1,sd:2})
    expect(boundary.read(4096,.75,3,versions,['rate'])).toEqual({})
    boundary.write(4096,'rate',0,{mean:3,sd:4})
    expect(boundary.read(4095,0,0,versions,['rate']).rate).toEqual({mean:1,sd:2})
    expect(boundary.read(4096,.75,3,versions,['rate']).rate).toEqual({mean:3,sd:4})
    expect(boundary.read(4096,-0,3,versions,['rate'])).toEqual({})
    expect(boundary.allocatedBytes).toBe(210000)
  })

  it('scopes compact warm prediction ordinals to one proven unique immutable catalogue',()=>{
    const a=point('p1',20), b=point('p1',21), c=point('p1',22)
    const freeze=(rows:CandidateEncodingParameters[])=>Object.freeze(rows.map(row=>Object.freeze({...row})))
    const original=freeze([a,b,c]),reordered=freeze([c,b,a]),duplicate=freeze([a,b,b])
    const cache=createOptimStreamPosteriorCache()
    const run=(domain:readonly CandidateEncodingParameters[],state:ReturnType<typeof createOptimStreamPosteriorCache>,warm:boolean)=>{
      const forecasts:import('@main/services/OptimStreamObjective').OptimStreamAdaptiveForecast[]=[]
      const measuredA=measured(a),rows=warm?[{point:measuredA,probeMs:1000}]:[]
      const pending=warm?domain.filter(p=>candidateEncodingKey(p)!==candidateEncodingKey(a)):domain
      const result=solveOptimStreamProbe(domain,pending,warm?[a]:[],rows,100,undefined,!warm,state,[],{
        history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationAcquisition:true,recommendationQualityBasis:'primary-reference',
        recommendationSource:{sourceRate:100,retainedRate:0},economics:{sourceDurationSeconds:180},
        collectForecastMarginals:true,onForecast:x=>{forecasts.push(x)}})
      return {result,forecasts}
    }
    run(original,cache,false)
    expect(cache.ordinalCatalogue).toBe(original)
    const coldLane=[...cache.hierarchical.values()][0]
    expect([...coldLane.predictions.keys()].every(key=>typeof key==='number'&&key>=0)).toBe(true)
    const before=run(original,cache,true)
    const resumed=createOptimStreamPosteriorCache()
    expect(run(original,resumed,true)).toEqual(before)
    const canonicalKeyCache=createOptimStreamPosteriorCache({usePackedOrdinalPredictions:false})
    expect(run(original,canonicalKeyCache,true)).toEqual(before)
    expect(resumed.ordinalCatalogue).toBe(original)
    expect(resumed.packedOrdinalPredictions?.allocatedBytes).toBeGreaterThan(0)
    expect(run(original,resumed,true)).toEqual(before)
    // Duplicates hidden entirely among resolved coordinates still invalidate ordinals.
    run(freeze([a,a,b,c]),resumed,true)
    expect(resumed.ordinalCatalogue).toBeUndefined()
    expect(resumed.packedOrdinalPredictions).toBeUndefined()
    expect(coldLane.predictions.size).toBe(0)
    expect(cache.packedOrdinalPredictions?.allocatedBytes).toBeGreaterThan(0)
    expect(run(original,cache,true)).toEqual(before)
    // Changed order cannot reuse the old ordinal's coordinate.
    run(reordered,cache,false);expect(cache.ordinalCatalogue).toBe(reordered)
    const fresh=createOptimStreamPosteriorCache();run(reordered,fresh,false)
    expect(run(reordered,cache,true)).toEqual(run(reordered,fresh,true))
    expect([...cache.hierarchical.values()][0].predictions.size).toBe(0)
    expect(cache.packedOrdinalPredictions?.allocatedBytes).toBeGreaterThan(0)
    // Duplicates and mutable direct coordinates keep canonical string keys.
    run(duplicate,cache,false);expect(cache.ordinalCatalogue).toBeUndefined();expect(cache.packedOrdinalPredictions).toBeUndefined()
    run(duplicate,cache,true)
    expect([...cache.hierarchical.values()][0].predictions.has(candidateEncodingKey(b))).toBe(true)
    const mutable=Object.freeze([a,b,c])
    run(mutable,cache,false);expect(cache.ordinalCatalogue).toBeUndefined()
  })

  it('consumes a sparse physical-slot price snapshot without per-coordinate price calls',async()=>{
    const {createTuningWindowPricing}=await import('../../../scripts/optimization-measure-synthetic.mjs')
    const a=point('p1',20),b=point('p1',21),c=point('p2',22)
    const domain=[a,b,c], measuredA=measured(a),key=candidateEncodingKey(b)
    const pricing=createTuningWindowPricing([4,1,7],[1,2,3])
    const states=new Map([[key,{windows:new Map([[4,{}],[1,{}],[7,{}]])}]])
    let calls=0
    function run(snapshot:boolean){
      const forecasts:import('@main/services/OptimStreamObjective').OptimStreamAdaptiveForecast[]=[]
      let phase:OptimStreamRecommendationPhase|undefined
      const result=solveOptimStreamProbe(domain,[b,c],[a],[{point:measuredA,probeMs:1000}],100,undefined,false,createOptimStreamPosteriorCache(),[],{
        history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationAcquisition:true,recommendationQualityBasis:'primary-reference',
        recommendationSource:{sourceRate:100,retainedRate:0},economics:{sourceDurationSeconds:180},
        collectForecastMarginals:true,onForecast:x=>forecasts.push(x),onRecommendationPhase:x=>{phase=x},
        tuningWindowCosts:{observations:()=>[{point:a,elapsedMs:1000,durationSeconds:1}],
          remainingSeconds:k=>{calls++;return pricing.remainingSeconds(states.get(k)?.windows)},
          nextWindowSeconds:k=>{calls++;return pricing.nextWindowSeconds(states.get(k)?.windows)},
          isPending:()=>false,...(snapshot?{snapshotPricing:()=>pricing.snapshot(states)}:{})}})
      const {objectiveTiming,...receipt}=phase!
      return {result,forecasts,receipt}
    }
    const direct=run(false);expect(calls).toBeGreaterThan(0);calls=0
    expect(run(true)).toEqual(direct);expect(calls).toBe(0)
  })

  it('shares only cold lane marginal predictions at equal numeric coordinates and invalidates on evidence',()=>{
    const a={...point('p1',20),encoder:'nvenc_h265'}
    const cold=[{...a,encoder:'nvenc_av1'}, {...a,encoder:'nvenc_av1',preset:'p5'},
      {...a,encoder:'nvenc_av1',measuredBitDepth:8 as const},
      {...a,encoder:'nvenc_av1',measuredEncoderControl:'spatial-aq-on' as const}]
    const catalogue=[a,...cold],cache=createOptimStreamPosteriorCache()
    const run=(rows:{point:MeasuredCandidate;probeMs:number}[],posteriorCache=cache)=>{
      const forecasts:import('@main/services/OptimStreamObjective').OptimStreamAdaptiveForecast[]=[]
      let timing:import('@main/services/OptimStreamObjective').OptimStreamRecommendationPhase['objectiveTiming']
      const attempted=new Set(rows.map(row=>candidateEncodingKey(row.point)))
      const decision=solveOptimStreamProbe(catalogue,catalogue.filter(p=>!attempted.has(candidateEncodingKey(p))),
        rows.map(row=>row.point),rows,100,undefined,false,posteriorCache,[],{
          history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationAcquisition:true,
          recommendationQualityBasis:'primary-reference',recommendationSource:{sourceRate:100,retainedRate:0},
          economics:{sourceDurationSeconds:180},collectForecastMarginals:true,onForecast:x=>{forecasts.push(x)},
          tuningWindowCosts:{observations:()=>rows.map(row=>({point:row.point,elapsedMs:row.probeMs,durationSeconds:1})),
            remainingSeconds:()=>3,nextWindowSeconds:()=>1,isPending:()=>false},
          onRecommendationPhase:x=>{timing=x.objectiveTiming},
        })
      return {evidence:{decision,forecasts},timing:timing!}
    }
    const seed=[{point:measured(a),probeMs:1000}]
    const initial=run(seed)
    expect(initial.evidence.forecasts).toHaveLength(4)
    for(const forecast of initial.evidence.forecasts)expect(forecast.jointMarginals).toEqual(initial.evidence.forecasts[0].jointMarginals)
    expect(initial.timing).toMatchObject({freshPredictions:1,cachedPredictions:3,candidatesVisited:4,timingFamilyLookups:0})
    const changedPrior=[{point:measured(a,{vmafMean:99,vmafP5:98}),probeMs:1000}]
    const changed=run(changedPrior)
    expect(changed.evidence).toEqual(run(changedPrior,createOptimStreamPosteriorCache()).evidence)
    expect(changed.evidence.forecasts[0].jointMarginals).not.toEqual(initial.evidence.forecasts[0].jointMarginals)
    const seen=[...changedPrior,{point:measured(cold[0],{outputBytes:45}),probeMs:1000}]
    const observed=run(seen)
    // Same lane with another preset or depth cannot have the observed timing
    // bracket. The remaining same-preset/depth control variant still requires
    // the exact family lookup, not a coarse bucket match.
    expect(observed.timing).toMatchObject({freshPredictions:3,candidatesVisited:3,timingFamilyLookups:1})
    expect(observed.evidence).toEqual(run(seen,createOptimStreamPosteriorCache()).evidence)
    expect(run(changedPrior).evidence).toEqual(changed.evidence)
  })

  it('the screening scalar exactly matches the union of primary gates, including equality',()=>{
    for(const gates of [[{vmafMean:97,vmafP5:95}],[{vmafMean:95,vmafP5:92},{vmafMean:93,vmafP5:88}]]){
      for(const mean of [0,88,92,93,95,97,100])for(const p5 of [0,87,88,92,95,100]){
        const target=screeningSurvivalTarget(mean,p5,gates)!
        expect(target.value).toBeGreaterThanOrEqual(0);expect(target.value).toBeLessThanOrEqual(1)
        expect(target.value>=target.threshold).toBe(gates.some(g=>mean>=g.vmafMean&&p5>=g.vmafP5))
      }
    }
    expect(screeningSurvivalTarget(Infinity,95,[{vmafMean:95,vmafP5:92}])).toBeUndefined()
    expect(screeningSurvivalTarget(95,92,[])).toBeUndefined()
  })

  it.each(['identity', 'survival', 'inverse-exp'] as const)(
    'matches independent numerical integration of the %s posterior utility', transform => {
      for (const [mean, sd] of [[0, 1], [-2, .3], [2, .7], [0, 0]]) {
        let expected = 0
        const step = .002
        for (let z = -10 + step / 2; z < 10; z += step) {
          const x = mean + sd * z
          const utility = transform === 'identity' ? x : transform === 'survival' ? 1 - Math.exp(x) : Math.exp(-x)
          expected += Math.max(0, Math.min(1, utility)) * Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * step
        }
        expect(gaussianAxisIntegral(mean, sd, transform, 0, 1)).toBeCloseTo(expected, 6)
      }
    })
  it('remeasures the same-title winner before adaptive refinement and covers an untried encoder', async () => {
    const qsv = { ...point('medium', 21), encoder: 'qsv_h265', gpuId: 'intel' }
    const qsvNext = { ...qsv, quality: 22 }
    const nvenc = { ...point('p5', 31.5), encoder: 'nvenc_av1', gpuId: 'nvidia' }
    const nvencNext = { ...nvenc, quality: 40 }
    const domain = [qsv, qsvNext, nvenc, nvencNext]
    const crossSource = { candidateKey: candidateEncodingKey(qsv), probeWallMs: 1000 }
    const warmStarts = [crossSource, { candidateKey: candidateEncodingKey(nvenc), probeWallMs: 1000, sameSource: true as const }]
    const options = { warmStarts, feasibilityPolicy: { history: [] }, maximumOutputBytesPerSecond: 100 }
    expect(domain).toContainEqual(await nextOptimStreamProbeAsync(undefined, domain, [], new Set(), options))
    const onDecision = vi.fn()
    const cold = await nextOptimStreamProbeAsync(undefined, domain, [], new Set(), { ...options, warmStarts: [] })
    expect(await nextOptimStreamProbeAsync(undefined, domain, [], new Set(),
      { ...options, warmStarts: [crossSource], onDecision })).toEqual(cold)
    expect(onDecision.mock.calls[0][0].reason).not.toBe('objective-warm-start')
    const exact = new Set([candidateEncodingKey(nvenc)])
    expect(domain).toContainEqual(await nextOptimStreamProbeAsync(undefined, domain, [measured(nvenc)], exact,
      { ...options, firstProbe: true }))
    const economicCoverage = await nextOptimStreamProbeAsync(undefined, domain, [measured(nvenc)], exact, {
      ...options, firstProbe: true,
      feasibilityPolicy: { history: [], economics: { sourceDurationSeconds: 1000, bytesPerComputeSecond: 1 } },
    })
    expect(domain).toContainEqual(economicCoverage)
    const priorQsv = measured(qsv)
    const attempted = new Set([candidateEncodingKey(qsv)])
    expect(await nextOptimStreamProbeAsync(undefined, domain, [priorQsv], attempted,
      { ...options, warmStarts: [], firstProbe: false, probeWallMs: new Map([[candidateEncodingKey(qsv), 1000]]) }))
      .toEqual(expect.objectContaining({ encoder: expect.any(String) }))
  })

  it('shares title quality across encoder lanes without treating repeated probes as independent lanes', () => {
    const prior = titleLaneQualityPrior([[.9,.94],[.96]])
    expect(prior?.mean).toBeCloseTo(.94)
    expect(prior?.sd).toBeGreaterThan(.2)
    const repeated = titleLaneQualityPrior([[.9,.94,.9,.94],[.96]])
    expect(repeated?.mean).toBeCloseTo(prior!.mean)
    expect(repeated?.sd).toBeCloseTo(prior!.sd)
    expect(titleLaneQualityPrior([])).toBeUndefined()
    expect(titleLaneQualityPrior([[.95]])?.sd).toBeCloseTo(1 / Math.sqrt(12))
  })

  it('bounds both objectives, including a missed savings improvement on a quality plateau', () => {
    const forecasts = [
      { point: point('a', 8), logRateLower: .5, logRateUpper: 1, qualityUpper: 1 },
      { point: point('a', 32), logRateLower: Math.log(.2), logRateUpper: .3, qualityUpper: .9 },
    ]
    const frontier = [{ quality: .9, savings: .4 }]
    expect(calibratedAdaptiveParetoGap(frontier, forecasts, 0)).toBeCloseTo(40)
    // A broad expansion can add more area than its maximum pointwise gap.
    expect(calibratedAdaptiveParetoGap([{ quality: .8, savings: .8 }], [
      { point: point('a', 32), logRateLower: Math.log(.1), logRateUpper: 0, qualityUpper: .9 },
    ], 0)).toBeCloseTo(17)
    expect(calibratedAdaptiveParetoGap([...frontier, { quality: .9, savings: .8 }], forecasts, 0)).toBeCloseTo(0)
    expect(calibratedAdaptiveParetoGap(frontier, [{ ...forecasts[0], logRateLower: NaN }], 0)).toBeUndefined()
    // Different points separately attaining each extreme do not cover a new joint tradeoff.
    expect(calibratedAdaptiveParetoGap([{ quality: 1, savings: .2 }, { quality: .2, savings: 1 }], forecasts, 0)).toBeCloseTo(60)
  })
  it('does not certify convergence just because observed P5 is already 100', () => {
    const a = point('a', 20), b = point('a', 30), c = point('other', 40)
    const seen = [{ point: measured(a, { vmafP5: 100, outputBytes: 60 }), probeMs: 1000 }]
    const bounds = vi.fn(), forecasts = vi.fn()
    solveOptimStreamProbe([a,b,c], [b], [a], seen, 100, undefined, false, undefined, [],
      { history: [], calibration: { residual: .1, toleranceParetoPercent: 0 }, onForecast: forecasts, onConvergenceBound: bounds })
    expect(forecasts).toHaveBeenCalledTimes(2)
    expect(bounds.mock.calls[0][0]).toBeGreaterThan(0)
    let calibrationBound: number | undefined
    solveOptimStreamProbe([a,b,c], [b], [a], seen, 100, undefined, false, undefined, [],
      { history: [], calibration: { residual: .1, toleranceParetoPercent: 0 }, onConvergenceBound: value=>{calibrationBound=value} })
    expect(calibrationBound).toBe(bounds.mock.calls[0][0])
    expect(forecasts.mock.calls.map(([forecast])=>forecast.point)).toEqual([b,c])
    for(const [forecast] of forecasts.mock.calls){
      expect(forecast.logRateLower).toBeLessThanOrEqual(forecast.logRateUpper)
      expect(forecast.qualityUpper).toBeGreaterThanOrEqual(0)
      expect(forecast.qualityUpper).toBeLessThanOrEqual(1)
      expect(forecast.jointCenter).toBeUndefined()
      expect(forecast.jointMarginals).toBeUndefined()
    }
  })

  it('stops when every posterior gain is below its paired compute cost despite quality upper bounds of 100', () => {
    const a = point('a', 20), b = point('a', 22)
    const software = { ...point('slow', 21), encoder: 'x265', gpuId: undefined }
    const catalogue = [a, b, software]
    const seen = [{ point: measured(a, { vmafP5: 95, vmafMean: 97, cambiMean: 0, outputBytes: 50 }), probeMs: 1000 }]
    const assessment = vi.fn(), stop = vi.fn()
    const result = solveOptimStreamProbe(catalogue, [b, software], [a], seen, 100, undefined, false, undefined, [],
      { history: [], activateStopping: true, economics: { sourceDurationSeconds: 1, bytesPerComputeSecond: 1000 },
        onEconomicAssessment: assessment, onEconomicStop: stop })
    expect(result).toBeUndefined()
    expect(stop).toHaveBeenCalledOnce()
    expect(assessment.mock.calls[0][0]).toMatchObject({ status: 'economical-to-stop', maximumQualityUpper: 1 })
    expect(assessment.mock.calls[0][0].netValueBytes).toBeLessThan(0)
  })

  it('keeps economic stopping in shadow mode unless explicitly activated', () => {
    const a = point('a', 20), b = point('a', 22)
    const seen = [{ point: measured(a, { outputBytes: 50, vmafP5: 95, vmafMean: 97 }), probeMs: 1000 }]
    const stop = vi.fn()
    const result = solveOptimStreamProbe([a, b], [b], [a], seen, 100, undefined, false, undefined, [], {
      history: [], economics: { sourceDurationSeconds: 1, bytesPerComputeSecond: 1000 }, onEconomicStop: stop,
    })
    expect(result).toBeDefined()
    expect(stop).not.toHaveBeenCalled()
  })

  it('keeps warm marginal receipts diagnostic in the anchored recommendation objective', () => {
    const a=point('p5',20), b=point('p5',25), c=point('p5',30)
    const rows=[measured(a,{outputBytes:40,vmafMean:97,vmafP5:94}),measured(b,{outputBytes:60,vmafMean:96,vmafP5:92})]
    const rates=[.10025719774810815/8.665918800000014,.007069806118083236]
    const run = (rate: number, historical: boolean, forecastModel: 'gp'|'linear-cq' = 'gp') => {
      let phase:import('@main/services/OptimStreamObjective').OptimStreamRecommendationPhase|undefined
      const receipts=[{phase:'quality-discovery' as const,before:.5674095646467406,
        after:.5674095646467406+rate*8.665918800000014,costSeconds:8.665918800000014,gain:rate*8.665918800000014,gainPerSecond:rate}]
      const evidence = forecastModel==='linear-cq' ? rows.slice(0,1) : rows
      const result=solveOptimStreamProbe([a,b,c],[c],evidence,evidence.map(point=>({point,probeMs:1000})),100,
        {remainingMs:567000,enforceDispatchFit:true},false,createOptimStreamPosteriorCache({forecastModel}),[],{
          history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
          recommendationAcquisition:true,recommendationSource:{sourceRate:100,retainedRate:0},
          economics:{sourceDurationSeconds:10},activateStopping:true,
          ...(historical?{marginalUtilityHistory:[{sourceKey:'a'.repeat(64),complete:false,receipts}]}:{marginalUtilityReceipts:receipts}),
          onRecommendationPhase:value=>{phase=value},
          onEconomicStop:()=>{throw new Error('empirical receipts must not stop the anchored objective')},
        })
      expect(result?.point).toEqual(c)
      if(forecastModel==='gp')expect(result!.gainPerSecond).toBeGreaterThan(0)
      else expect(result!.gainPerSecond).toBeGreaterThanOrEqual(0)
      expect(phase?.marginalValuation?.rate).toBeCloseTo(rate,12)
      return result
    }
    const warm=run(rates[0],true), local=run(rates[1],false)
    expect(warm?.point).toEqual(local?.point)
    expect(warm?.gainPerSecond).toEqual(local?.gainPerSecond)
    const linearWarm=run(rates[0],true,'linear-cq'),linearLocal=run(rates[1],false,'linear-cq')
    expect(linearWarm?.point).toEqual(linearLocal?.point)
    expect(linearWarm?.gainPerSecond).toEqual(linearLocal?.gainPerSecond)
  })

  it('permits bounded economic stopping on the whole remaining utility cost bound', () => {
    const a = point('a', 20), b = point('a', 22), c = point('a', 24)
    const catalogue = [a, b, c]
    const seen = [{ point: measured(a, { outputBytes: 50 }), probeMs: 1000 }]
    const stop = vi.fn(), assessment = vi.fn()
    const policy = { history: [], activateStopping: true, economics: { sourceDurationSeconds: 1, bytesPerComputeSecond: 1000 },
      onEconomicStop: stop, onEconomicAssessment: assessment }
    const budget = { remainingMs: 10000 }
    expect(solveOptimStreamProbe(catalogue, [b,c], [a], seen, 100, budget, false, undefined, [], policy)).toBeUndefined()
    expect(stop).toHaveBeenCalledOnce()
    expect(assessment.mock.calls.at(-1)?.[0]).toMatchObject({ status: 'economical-to-stop', gainIsUpperBound: true })
    stop.mockClear()
    solveOptimStreamProbe(catalogue, [c], [a,b], seen, 100, budget, false, undefined, [], policy)
    expect(stop).not.toHaveBeenCalled()
    solveOptimStreamProbe(catalogue, [b,c], [a], seen, 100, budget, false, undefined, [], { ...policy, coverageOnly: true })
    expect(stop).not.toHaveBeenCalled()
    expect(solveOptimStreamProbe(catalogue, [b,c], [a], seen, 100, budget, false, undefined, [], {
      ...policy, economics: { sourceDurationSeconds: 1000, bytesPerComputeSecond: .01 },
    })?.point).toBeDefined()
    expect(stop).not.toHaveBeenCalled()
    const bound = vi.fn()
    solveOptimStreamProbe(catalogue, [b,c], [a], seen, 100, budget, false, undefined, [], {
      history: [], calibration: { residual: 0, toleranceParetoPercent: 100 }, onConvergenceBound: bound,
    })
    expect(bound).not.toHaveBeenCalled()
  })

  it('stops a bounded search when its only affordable remaining action has nonpositive expected value', () => {
    const a = point('a', 20), b = point('a', 22)
    const row = measured(a, { outputBytes: 50, vmafP5: 95, vmafMean: 97, cambiMean: 0 })
    const seen = [{ point: row, probeMs: 1000 }]
    const assessment = vi.fn(), stop = vi.fn()
    const run = (valuation: number) => solveOptimStreamProbe([a,b], [b], [a], seen, 100,
      { remainingMs: 60_000 }, false, undefined, [], {
        history: [], activateStopping: true, economics: { sourceDurationSeconds: 1000, bytesPerComputeSecond: valuation },
        onEconomicAssessment: assessment, onEconomicStop: stop,
      })
    expect(run(1)?.point).toEqual(b)
    const initial = assessment.mock.calls.at(-1)![0]
    expect(initial.status).toBe('benefit-exceeds-cost')
    const remaining = 100_000 * (1 - .5 * .95 * .97)
    const gain = initial.expectedAdditionalUtilityBytes
    expect(gain).toBeLessThan(remaining)
    const valuation = (gain + remaining) / 2 / initial.probeCostBytes
    expect(run(valuation)).toBeUndefined()
    const receipt = assessment.mock.calls.at(-1)![0]
    expect(receipt).toMatchObject({ status: 'economical-to-stop',
      forecastCoverage: { resolvedTrajectory: true, priced: 1, total: 1 },
      boundedContinuation: { costAdmissibleActions: 1 } })
    expect(receipt.boundedContinuation.minimumFirstCostBytes).toBeLessThan(remaining)
    expect(receipt.boundedContinuation.upperNetBytes).toBeLessThan(0)
    expect(stop).toHaveBeenCalledOnce()
    expect(stop.mock.calls[0][0].optimisticAdditionalBytes).toBeLessThan(stop.mock.calls[0][0].minimumEstimatedProbeCostBytes)
  })

  it('takes a positive-value posterior probe rather than stopping because of its uncertainty', () => {
    const a = point('a', 20), b = point('a', 22)
    const seen = [{ point: measured(a, { outputBytes: 90, vmafP5: 90, vmafMean: 95 }), probeMs: 1000 }]
    const assessment = vi.fn()
    expect(solveOptimStreamProbe([a,b], [b], [a], seen, 100, undefined, false, undefined, [],
      { history: [], economics: { sourceDurationSeconds: 1000, bytesPerComputeSecond: .01 },
        onEconomicAssessment: assessment })?.point).toEqual(b)
    expect(assessment.mock.calls[0][0].netValueBytes).toBeGreaterThan(0)
  })

  it('evaluates correlated second-probe choices before economic stopping on a small domain', () => {
    const a = point('a', 20), b = point('a', 22), c = point('a', 24)
    const seen = [{ point: measured(a, { outputBytes: 90, vmafP5: 90, vmafMean: 95 }), probeMs: 1000 }]
    const assessment = vi.fn()
    const selected = solveOptimStreamProbe([a,b,c], [b,c], [a], seen, 100, undefined, false, undefined, [],
      { history: [], economics: { sourceDurationSeconds: 1000, bytesPerComputeSecond: .01 },
        onEconomicAssessment: assessment })
    const receipt = assessment.mock.calls[0][0]
    expect(candidateEncodingKey(selected!.point)).toBe(candidateEncodingKey(receipt.valueOfInformationCoordinate))
    expect(receipt.lookahead).toMatchObject({ horizon: 2, candidates: 2, fantasies: 16, restricted: true })
    expect(receipt.lookahead.continuationNetBytes).toBeGreaterThanOrEqual(0)
    expect(receipt.netValueBytes).toBeCloseTo(receipt.lookahead.oneStepNetBytes + receipt.lookahead.continuationNetBytes)
  })

  it('keeps unresolved experimental lookahead from authorizing an economic stop', () => {
    const a = point('a', 20), b = point('a', 22), c = point('a', 24)
    const seen = [{ point: measured(a, { outputBytes: 90, vmafP5: 90, vmafMean: 95 }), probeMs: 1000 }]
    const assessment = vi.fn(), stop = vi.fn()
    const run = (bytesPerComputeSecond: number, lookaheadRefinement: {
      initialFantasyCount: number; maxFantasyCount: number; absoluteTolerance: number; requireCoverage?: boolean
    } = { initialFantasyCount: 16, maxFantasyCount: 256, absoluteTolerance: .001 }) => solveOptimStreamProbe([a,b,c], [b,c], [a], seen, 100, undefined, false, undefined, [],
        { history: [], activateStopping: true, economics: { sourceDurationSeconds: 1000, bytesPerComputeSecond, lookaheadRefinement },
          onEconomicAssessment: assessment, onEconomicStop: stop })
    // Locate a negative-value, still-shortlisted fixture. Costs above the
    // uncovered-volume bound bypass quadrature and do not test this gate.
    let valuation: number | undefined
    for (const candidate of [1000, 2000, 4000, 8000, 16000, 32000, 50000, 70000]) {
      const result = run(candidate)
      const receipt = assessment.mock.calls.at(-1)![0]
      if (result === undefined && receipt.lookahead && receipt.netValueBytes < 0) {
        valuation = candidate
        break
      }
    }
    expect(valuation).toBeDefined()
    expect(stop).toHaveBeenCalled()
    const automatic = assessment.mock.calls.at(-1)![0].lookahead
    expect(automatic.refinement).toMatchObject({ status: 'stop-supported', basis: 'explicit-replay', optimalityCertified: false })
    expect(automatic.fantasies).toBeGreaterThanOrEqual(64)
    expect(automatic.fantasies).toBeLessThanOrEqual(256)
    expect(assessment.mock.calls.at(-1)![0].shortlistCoverage).toMatchObject({ status: 'enumerated', omitted: 0, strictReplay: false })
    stop.mockClear()
    expect(run(valuation!, { initialFantasyCount: 16, maxFantasyCount: 256, absoluteTolerance: .001, requireCoverage: true })).toBeUndefined()
    expect(stop).toHaveBeenCalled()
    expect(assessment.mock.calls.at(-1)![0].shortlistCoverage).toMatchObject({ status: 'enumerated', omitted: 0, strictReplay: true })
    expect(assessment.mock.calls.at(-1)![0].lookahead.refinement).toMatchObject({ status: 'stop-supported', basis: 'explicit-replay' })
    stop.mockClear()
    expect(run(valuation!, { initialFantasyCount: 4, maxFantasyCount: 16, absoluteTolerance: 1 })?.point).toBeDefined()
    const receipt = assessment.mock.calls.at(-1)![0]
    expect(receipt.lookahead).toMatchObject({ fantasies: 16, restricted: true,
      refinement: { status: 'unresolved', optimalityCertified: false, basis: 'explicit-replay', absoluteTolerance: 1 } })
    expect(stop).not.toHaveBeenCalled()
  })

  it('retains log-rate uncertainty with two similar rate observations at one CQ', () => {
    // Lower Decks: the first two HEVC measurements differed in preset/depth
    // but shared CQ30; the untested CQ11.5 rate was far above the nominal
    // interval. Near-equal rates are not evidence of a flat CQ response.
    const a = { ...point('p5', 30), encoder: 'nvenc_h265', measuredBitDepth: 8 as const }
    const b = { ...point('p6', 30), encoder: 'nvenc_h265' }
    const c = { ...b, quality: 11.5 }, d = { ...b, quality: 1.5 }
    const catalogue = [a,b,c,d], cap = 5_028_312.280990727
    const cache = createOptimStreamPosteriorCache()
    const forecast = (secondRate: number, economics: boolean, posteriorCache = cache) => {
      const onForecast = vi.fn()
      const seen = [
        { point: measured(a, { sampledDurationSeconds: 3, outputBytes: 546171 }), probeMs: 15470 },
        { point: measured(b, { sampledDurationSeconds: 3, outputBytes: secondRate * 3 }), probeMs: 15730 },
      ]
      solveOptimStreamProbe(catalogue, [c,d], [a,b], seen, cap, { remainingMs: 60_000 },
        false, posteriorCache, [], { history: [], onForecast,
          ...(economics ? { economics: { sourceDurationSeconds: 1639.2, bytesPerComputeSecond: 1e12 } } : {}) })
      return onForecast.mock.calls.find(([row]) => candidateEncodingKey(row.point) === candidateEncodingKey(c))![0]
    }
    const narrow = forecast(168495, false)
    const regularized = forecast(168495, true)
    expect(narrow.logRateUpper - narrow.logRateLower).toBeLessThan(.3)
    expect(regularized.logRateUpper - regularized.logRateLower).toBeGreaterThan(.5)
    expect(regularized.logRateUpper).toBeGreaterThan(narrow.logRateUpper)
    expect(regularized.logRateLower).toBeLessThan(narrow.logRateLower)
    // Exact equality and a tiny perturbation no longer alternate between a
    // weak unit prior and near-zero residual variance.
    const exact = forecast(182057, true)
    const perturbed = forecast(182057.01, true)
    expect(perturbed.logRateUpper).toBeCloseTo(exact.logRateUpper, 5)
    expect(perturbed.logRateLower).toBeCloseTo(exact.logRateLower, 5)
    expect(regularized).toEqual(forecast(168495, true, createOptimStreamPosteriorCache()))
    expect(narrow).toEqual(forecast(168495, false, createOptimStreamPosteriorCache()))
  })

  it('preserves unchanged posterior channels when other-lane quality priors change', () => {
    const a = point('a', 20), b = point('a', 22)
    const gpu = { ...point('other', 24), encoder: 'nvenc_av1', gpuId: 'nvidia' }
    const gpuNext = { ...gpu, quality: 26 }
    const domain = [a,b,gpu,gpuNext]
    const cache = createOptimStreamPosteriorCache()
    const seen = [{ point: measured(a), probeMs: 1000 }]
    const run = (rows: typeof seen, posteriorCache = cache, bytesPerComputeSecond = .01) => {
      const receipt = vi.fn(), forecast = vi.fn(), stop = vi.fn()
      const decision = solveOptimStreamProbe(domain, domain.filter(p => !rows.some(r => candidateEncodingKey(r.point) === candidateEncodingKey(p))),
        rows.map(r=>r.point), rows, 100, undefined, false, posteriorCache, [],
        { history: [], activateStopping: true, economics: { sourceDurationSeconds: 1000, bytesPerComputeSecond },
          onForecast: forecast, onEconomicAssessment: receipt, onEconomicStop: stop })
      const assessment = receipt.mock.calls[0][0]
      return { timing: assessment.objectiveTiming, evidence: { decision, forecasts: forecast.mock.calls,
        stop: stop.mock.calls, assessment: { ...assessment, objectiveTiming: undefined,
          lookahead: assessment.lookahead && { ...assessment.lookahead, wallMs: undefined } } } }
    }
    run(seen)
    const next = [...seen, { point: measured(b, { vmafP5: 91, vmafMean: 97 }), probeMs: 1000 }]
    const warm = run(next)
    expect(warm.timing).toMatchObject({ cachedChannels: 6, freshChannels: 4 })
    expect(warm.evidence).toEqual(run(next, createOptimStreamPosteriorCache()).evidence)
    const costly = run(next, cache, 1e9)
    expect(costly.timing).toMatchObject({ cachedChannels: 10, freshChannels: 0 })
    expect(costly.evidence.decision).toBeUndefined()
    expect(costly.evidence.stop).toHaveLength(1)
    expect(costly.evidence).toEqual(run(next, createOptimStreamPosteriorCache(), 1e9).evidence)
  })

  it.each([false, true])('native VMAF acquisition ignores standalone CAMBI (effort=%s)', effort => {
    const a = point('a', 20), b = point('a', 22), c = point('a', 24)
    const metricBasis = { model: 'vmaf_v1.0.16_3d0h', domain: 'sdr', vmafMaximum: 100,
      qualityContract: 'uncalibrated', colorEvidence: 'embedded', rangeEvidence: 'embedded' } as const
    const run = (cambiMean: number) => {
      const receipt = vi.fn()
      const seen = [{ point: measured(a, { metricBasis, cambiMean }), probeMs: 1000 }]
      const decision = solveOptimStreamProbe([a,b,c], [b,c], [a], seen, 100, undefined, false,
        createOptimStreamPosteriorCache(), [], { history: [], metricModel: metricBasis.model,
          economics: { sourceDurationSeconds: 10, bytesPerComputeSecond: .01,
            terminalObjectives: effort ? ['savings', 'p5', 'mean', 'banding', 'encode-effort'] : ['savings', 'p5', 'mean', 'banding'] },
          onEconomicAssessment: receipt })
      const assessment = receipt.mock.calls[0][0]
      expect(assessment.terminalObjectives).toEqual(effort ? ['savings', 'p5', 'mean', 'encode-effort'] : ['savings', 'p5', 'mean'])
      expect(assessment.qualityBlockingBounds?.cambi).toBeUndefined()
      expect(decision?.prediction?.cambiLower).toBeUndefined()
      return { point: decision?.point, qualityBlockingCount: assessment.qualityBlockingCount,
        netValueBytes: assessment.netValueBytes, expectedAdditionalUtilityBytes: assessment.expectedAdditionalUtilityBytes }
    }
    expect(run(0)).toEqual(run(50))
  })

  it('keeps rate and banding residuals from inflating the P5 forecast, and identifies the maximum-quality blocker', () => {
    const a = point('a', 20), b = point('a', 22), c = point('a', 24)
    const seen = [
      { point: measured(a, { outputBytes: 50, vmafP5: 90, vmafMean: 94, cambiMean: 0 }), probeMs: 1000 },
      { point: measured(b, { outputBytes: 40, vmafP5: 89, vmafMean: 93, cambiMean: 1 }), probeMs: 1000 },
    ]
    const run = (logRate: number, p5: number) => {
      const assessment = vi.fn()
      solveOptimStreamProbe([a,b,c], [c], [a,b], seen, 100, undefined, false, undefined, [],
        { history: [], economics: { sourceDurationSeconds: 10, bytesPerComputeSecond: 10,
          observedResiduals: { logRate, p5, mean: 0, logCambi: 1 } }, onEconomicAssessment: assessment })
      return assessment.mock.calls[0][0]
    }
    const clean = run(0, 0)
    const rateMiss = run(1, 0)
    const qualityMiss = run(1, .2)
    expect(rateMiss.maximumQualityUpper).toBe(clean.maximumQualityUpper)
    expect(qualityMiss.maximumQualityUpper).toBe(1)
    expect(qualityMiss.maximumQualityCoordinate).toEqual(c)
    expect(qualityMiss.maximumQualityForecast.residual).toBe(.2)
    expect(qualityMiss.qualityBlockingCoordinate).toEqual(c)
  })

  it.each([
    { encodingDurationMs: 1500 },
    { outputBytes: 75 },
    { vmafP5: 95 },
    { vmafMean: 97 },
    { cambiMean: 2 },
  ])('reuses immutable Hybrid posterior factors after changing %j', change => {
    const a = point('a', 20), b = point('a', 22), c = point('a', 24), d = point('a', 26)
    const domain = [a,b,c,d]
    const cache = createOptimStreamPosteriorCache()
    const seen = [{ point: measured(a), probeMs: 4000 }]
    const run = (rows: typeof seen, posteriorCache = cache) => {
      const receipt = vi.fn()
      const decision = solveOptimStreamProbe(domain,
        domain.filter(p => !rows.some(row => candidateEncodingKey(row.point) === candidateEncodingKey(p))),
        rows.map(row => row.point), rows, 100, undefined, false, posteriorCache, [],
        { history: [], economics: { sourceDurationSeconds: 1000, bytesPerComputeSecond: 0,
          terminalObjectives: ['savings', 'p5', 'mean', 'banding', 'encode-effort'] },
          onEconomicAssessment: receipt })
      const assessment = receipt.mock.calls[0][0]
      return { timing: assessment.objectiveTiming, evidence: { decision,
        assessment: { ...assessment, objectiveTiming: undefined,
          lookahead: assessment.lookahead && { ...assessment.lookahead, wallMs: undefined } } } }
    }
    expect(run(seen).timing).toMatchObject({ freshFits: 6, cachedFits: 0 })
    const warm = run(seen)
    expect(warm.timing).toMatchObject({ freshFits: 0, cachedFits: 6 })
    expect(warm.evidence).toEqual(run(seen, createOptimStreamPosteriorCache()).evidence)
    const updated = [{ point: measured(a, change), probeMs: 4000 }]
    const changed = run(updated)
    expect(changed.timing).toMatchObject({ freshFits: 1, cachedFits: 5 })
    expect(changed.evidence).toEqual(run(updated, createOptimStreamPosteriorCache()).evidence)
  })

  it('reuses posterior predictions without changing economic decisions', () => {
    const a = point('a', 20), b = point('a', 30)
    const software = { ...point('slow', 21), encoder: 'x265', gpuId: undefined }
    const catalogue = [a, b, software]
    const seen = [
      { point: measured(a, { vmafP5: 100, vmafMean: 100, cambiMean: 0, outputBytes: 50 }), probeMs: 1000 },
    ]
    const policy = { history: [], economics: { sourceDurationSeconds: 100, bytesPerComputeSecond: 10 } }
    const cache = createOptimStreamPosteriorCache()
    const run = (posteriorCache = cache) => solveOptimStreamProbe(catalogue, [b, software], [a],
      seen, 100, undefined, false, posteriorCache, [], policy)
    expect(run()).toEqual(run(createOptimStreamPosteriorCache()))
    const newSeen = [...seen, { point: measured(software, { vmafP5: 90, vmafMean: 92, cambiMean: 1 }), probeMs: 1000 }]
    const next = (posteriorCache: ReturnType<typeof createOptimStreamPosteriorCache>) =>
      solveOptimStreamProbe(catalogue, [b], [a, software], newSeen, 100, undefined, false, posteriorCache, [], policy)
    expect(next(cache)).toEqual(next(createOptimStreamPosteriorCache()))
  })

  it('learns positive savings and negative fidelity slopes, with soft rather than hard sign constraints', () => {
    const rows = (a: number, b: number) => [
      { family: 'same', compression: 0, value: a },
      { family: 'same', compression: 1, value: b },
    ]
    expect(softCompressionSlope(rows(.1, .7), 1)).toBeCloseTo(.6)
    expect(softCompressionSlope(rows(.99, .79), -1)).toBeCloseTo(-.2)
    const unexpectedSavings = softCompressionSlope(rows(.7, .1), 1)
    const unexpectedQuality = softCompressionSlope(rows(.79, .99), -1)
    expect(unexpectedSavings).toBeLessThan(0)
    expect(unexpectedSavings).toBeGreaterThan(-.6)
    expect(unexpectedQuality).toBeGreaterThan(0)
    expect(unexpectedQuality).toBeLessThan(.2)
    expect(softCompressionSlope([{ family: 'one', compression: 0, value: .99 },
      { family: 'two', compression: 1, value: .1 }], -1)).toBe(0)
  })

  it('starts with compression and transfers feasibility without treating other titles as measured', () => {
    const low = point('a', 8), middle = point('a', 32), high = point('a', 45)
    const domain = [low, middle, high]
    expect(solveOptimStreamProbe(domain, domain, [], [], 100, undefined, true, undefined, [], { history: [] })?.point).toBe(high)
    const history = [
      { point: low, sourceSha256: 'a', rateRatio: 2, sourceRateRatio: 1 },
      { point: middle, sourceSha256: 'b', rateRatio: .8, sourceRateRatio: 1 },
    ]
    expect(solveOptimStreamProbe(domain, [low, middle], [], [], 100, undefined, true, undefined, [], { history })?.point).toBe(middle)
    const evidence = [{ point: measured(middle, { outputBytes: 62, vmafP5: 94 }), probeMs: 1000 }]
    const bounds = [{ ...low, prefixOutputBytes: 180, plannedSampleDurationSeconds: 1 }]
    expect(solveOptimStreamProbe(domain, [point('a', 9)], [middle, low], evidence, 100,
      undefined, false, undefined, bounds, { history })).toBeUndefined()
    // A nominal oversize prediction alone may not end the ordinary search.
    const neighbor = point('a', 9)
    expect(solveOptimStreamProbe([...domain, neighbor], [neighbor], [middle, low], evidence, 100,
      undefined, false, undefined, bounds, { history, economics: { sourceDurationSeconds: 10 } })?.point).toEqual(neighbor)
  })

  it('learns from oversized prefixes without inventing quality or exact rate scores', () => {
    const good = point('a', 32), bad = point('a', 8), next = point('a', 9)
    const domain = [good, bad, next]
    const observations = [{ point: measured(good, { vmafP5: 94, outputBytes: 62 }), probeMs: 1000 }]
    const bounds = [{ ...bad, prefixOutputBytes: 150, plannedSampleDurationSeconds: 1 }]
    const baseline = solveOptimStreamProbe(domain, [next], [good, bad], observations, 100, undefined, false)!
    const corrected = solveOptimStreamProbe(domain, [next], [good, bad], observations, 100, undefined, false, undefined, bounds)!
    expect(corrected.prediction).toEqual(baseline.prediction)
    expect(corrected.gainPerSecond).toBeLessThan(baseline.gainPerSecond!)
    const inconclusive = [{ ...bad, prefixOutputBytes: 90, plannedSampleDurationSeconds: 1 }]
    expect(solveOptimStreamProbe(domain, [next], [good, bad], observations, 100, undefined, false, undefined, inconclusive)).toEqual(baseline)
  })

  it('reuses exact immutable catalogue quality ranges across cold and partial objective decisions', () => {
    const a = point('p1', 10), b = point('p1', 20), c = point('p2', 30), d = point('p2', 40)
    const catalogue = [a, b, c, d]
    const range = new Map<string, [number, number]>()
    for (const candidate of catalogue) includeOptimStreamCatalogueQualityRange(range, candidate)
    const run = (pending: CandidateEncodingParameters[], attempted: CandidateEncodingParameters[], rows: { point: MeasuredCandidate; probeMs: number }[],
      catalogueQualityRange?: ReadonlyMap<string, readonly [number, number]>) => {
      const forecasts: import('@main/services/OptimStreamObjective').OptimStreamAdaptiveForecast[] = []
      let phase: import('@main/services/OptimStreamObjective').OptimStreamRecommendationPhase | undefined
      const policy = {
        history: [], recommendationAcquisition: true,
        recommendationQualityBasis: 'primary-reference' as const,
        recommendationSource: { sourceRate: 100, retainedRate: 0 },
        economics: { sourceDurationSeconds: 180 }, collectForecastMarginals: true,
        onForecast: (forecast: import('@main/services/OptimStreamObjective').OptimStreamAdaptiveForecast) => forecasts.push(forecast),
        onRecommendationPhase: (receipt: import('@main/services/OptimStreamObjective').OptimStreamRecommendationPhase) => { phase = receipt },
      }
      let work = 0
      const steps = optimStreamObjectiveSteps(catalogue, pending, attempted, rows, 100, undefined, attempted.length === 0,
        undefined, [], policy, catalogueQualityRange)
      for (let step = steps.next(); ; step = steps.next()) {
        if (step.done) return { result: step.value, work, forecasts, phase }
        work++
      }
    }
    for (const [pending, attempted, rows] of [
      [catalogue, [], []] as const,
      [catalogue.slice(1), [a], [{ point: measured(a), probeMs: 1000 }]] as const,
    ]) {
      const cold = run([...pending], [...attempted], [...rows])
      const reused = run([...pending], [...attempted], [...rows], range)
      expect(reused.result).toEqual(cold.result)
      expect(reused.forecasts).toEqual(cold.forecasts)
      const withoutTiming = (receipt: typeof cold.phase) => {
        if (!receipt) return receipt
        const { objectiveTiming: _objectiveTiming, ...semanticReceipt } = receipt
        return semanticReceipt
      }
      expect(withoutTiming(reused.phase)).toEqual(withoutTiming(cold.phase))
      expect(cold.phase?.objectiveTiming).toBeDefined()
      expect(reused.phase?.objectiveTiming).toBeDefined()
      expect(cold.work - reused.work).toBe(catalogue.length)
    }
  })

  it('reuses completed Cholesky rows while preserving cold-fit decisions and invalidating changed coordinates', () => {
    const a = point('a', 10), b = point('a', 20), c = point('a', 30), d = point('b', 40)
    const catalogue = [a, b, c, d]
    const cache = createOptimStreamPosteriorCache()
    const evidence = [
      { point: measured(a), probeMs: 1000 },
      { point: measured(b, { vmafP5: 95, outputBytes: 91 }), probeMs: 1500 },
    ]
    const run = (steps: ReturnType<typeof optimStreamObjectiveSteps>) => {
      let work = 0
      for (let step = steps.next(); ; step = steps.next()) {
        if (step.done) return { result: step.value, work }
        work++
      }
    }
    const evaluate = (domain: CandidateEncodingParameters[], rows: typeof evidence) => {
      const attempted = rows.map(row => row.point)
      const pending = domain.filter(p => !attempted.some(q => candidateEncodingKey(p) === candidateEncodingKey(q)))
      const warm = run(optimStreamObjectiveSteps(domain, pending, attempted, rows, 100, undefined, false, cache))
      const cold = run(optimStreamObjectiveSteps(domain, pending, attempted, rows, 100, undefined, false))
      expect(warm.result).toEqual(cold.result)
      expect(cache.full.size).toBe(rows.length)
      return cold.work - warm.work
    }
    expect(evaluate(catalogue, evidence.slice(0, 1))).toBe(0)
    expect(evaluate(catalogue, evidence)).toBe(1) // reuse the first complete row
    expect(evaluate(catalogue, evidence)).toBe(3) // reuse both complete rows
    expect(evaluate([...catalogue, point('b', 80)], evidence)).toBe(1) // invalidate the changed coordinate
    expect(evaluate(catalogue, [...evidence].reverse())).toBe(0) // invalidate reordered evidence

  })

  it('computes bounded quality improvement exactly for deterministic forecasts', () => {
    expect(boundedQualityImprovement(.9, .95, 0)).toBeCloseTo(.05)
    expect(boundedQualityImprovement(.9, 1.2, 0)).toBeCloseTo(.1)
    expect(boundedQualityImprovement(.9, .8, 0)).toBe(0)
  })
  it('computes the normal expected improvement truncated at the upper metric bound', () => {
    expect(boundedQualityImprovement(.9, .9, .1)).toBeCloseTo(.0315627, 6)
  })
  it('covers unmeasured NVIDIA lanes before economic refinement or stopping', async () => {
    const qsv = { ...point('slow', 20), encoder: 'qsv_h265', gpuId: 'intel', measuredBitDepth: 8 as const }
    const nv = { ...point('p5', 24), encoder: 'nvenc_av1', gpuId: 'nvidia', measuredBitDepth: 8 as const }
    const cpu = { ...point('6', 24), encoder: 'svt_av1', gpuId: undefined, measuredBitDepth: 8 as const }
    const domain = [qsv, { ...qsv, quality: 22 }, nv, cpu]
    const seen = [measured(qsv)]
    const onDecision = vi.fn()
    const result = await nextOptimStreamProbeAsync(undefined, domain, seen,
      new Set([candidateEncodingKey(qsv)]), { firstProbe: false, maximumOutputBytesPerSecond: 100,
        probeWallMs: new Map([[candidateEncodingKey(qsv), 1000]]),
        feasibilityPolicy: { history: [], economics: { sourceDurationSeconds: 1, bytesPerComputeSecond: 1000 } },
        onDecision })
    expect(result).toEqual(nv)
    expect(onDecision.mock.calls.at(-1)?.[0].economicStop).toBeUndefined()
    expect(onDecision.mock.calls.at(-1)?.[0].economicAssessment?.objectiveTiming?.freshPredictions).toBeGreaterThan(0)
  })

  it('seeds cold hardware at the same legal family midpoint as Lexico, not the weakest CQ endpoint', async () => {
    const base = { ...point('p5', 20), encoder: 'nvenc_av1', gpuId: 'nvidia' }
    const domain = [1, 20, 31, 45, 63].map(quality => ({ ...base, quality }))
    const decision = vi.fn()
    expect(await nextOptimStreamProbeAsync(undefined, domain, [], new Set(), {
      maximumOutputBytesPerSecond: 100, feasibilityPolicy: { history: [], economics: { sourceDurationSeconds: 100 } },
      onDecision: decision,
    })).toMatchObject({ encoder: 'nvenc_av1', gpuId: 'nvidia' })
    expect(decision.mock.calls.at(-1)?.[0].economicStop).toBeUndefined()
  })

  it('defers unobserved interactions while keeping the complete economic forecast', async () => {
    const a = { ...point('p6', 20), encoder: 'nvenc_h265', gpuId: 'nvidia' }
    const b = { ...a, quality: 30 }, c = { ...a, quality: 22 }
    const single = { ...c, measuredEncoderControl: 'lookahead-off' as const }
    const other = { ...c, measuredEncoderControl: 'spatial-aq-on' as const }
    const joint = { ...c, measuredEncoderControl: 'lookahead-off+spatial-aq-on' as const }
    const catalogue = [a,b,c,single,other,joint]
    const run = async (rows: MeasuredCandidate[]) => {
      const onDecision = vi.fn(), onForecast = vi.fn()
      const chosen = await nextOptimStreamProbeAsync(undefined, catalogue, rows, new Set(rows.map(candidateEncodingKey)), {
        firstProbe: false, maximumOutputBytesPerSecond: 100,
        probeWallMs: new Map(rows.map(row => [candidateEncodingKey(row), 1000])),
        feasibilityPolicy: { history: [], onForecast, economics: { sourceDurationSeconds: 1000, bytesPerComputeSecond: 0 } },
        onDecision,
      })
      return { chosen, scope: onDecision.mock.calls.at(-1)?.[0].acquisitionScope, forecasts: onForecast.mock.calls.length }
    }
    const first = await run([measured(a)])
    expect(first.scope).toMatchObject({ pending: 5, retriedUnrestricted: false })
    expect(catalogue).toContainEqual(first.chosen)
    expect(first.forecasts).toBe(5)
    const contrast = await run([measured(a), measured(b, { outputBytes: 60, vmafP5: 88, vmafMean: 94 })])
    expect(contrast.scope).toMatchObject({ pending: 4, retriedUnrestricted: false })
    expect(catalogue).toContainEqual(contrast.chosen)
    expect(contrast.forecasts).toBe(4)
    const supported = await run([measured(a), measured(b), measured(single), measured(other)])
    expect(supported.scope).toMatchObject({ stage: 'unrestricted', eligible: 2, pending: 2 })
    expect(supported.forecasts).toBe(2)
  })

  it('continues hierarchical coverage when the first family has no eligible time allocation', async () => {
    const first = point('a', 20), second = point('b', 20)
    const onDecision = vi.fn()
    const result = await createOptimizationSolver('hierarchical-family').nextProbe(undefined, {
      catalogue: [first, second], measurements: [], attempted: new Set(), profile: 'balanced',
      probeOptions: { timeBudget: { remainingMs: 1000, candidateMs: row => row.preset === 'a' ? 0 : 1000 }, onDecision },
    })
    expect(result).toEqual(second)
    expect(onDecision).toHaveBeenCalledTimes(1)
    expect(onDecision).toHaveBeenLastCalledWith(expect.objectContaining({ point: second }))
  })
  it('continues constrained-Pareto search into non-frontier software families', async () => {
    const gpu = point('gpu', 20)
    const software = { ...point('software', 20), encoder: 'x265', gpuId: undefined }
    const onDecision = vi.fn()
    const solver = createOptimizationSolver('constrained-pareto')
    const context = { catalogue: [gpu, software], measurements: [measured(gpu)],
      attempted: new Set([candidateEncodingKey(gpu)]), profile: 'balanced' as const,
      maximumOutputBytesPerSecond: 100, probeOptions: { onDecision } }
    expect(await solver.nextProbe(undefined, context)).toEqual(software)
    expect(onDecision).toHaveBeenCalledTimes(1)
    const nextGpu = { ...gpu, quality: 21 }
    expect(await solver.nextProbe(undefined, { ...context, catalogue: [gpu, nextGpu, software],
      probeOptions: { timeBudget: { remainingMs: 1000, candidateMs: row => row.gpuId ? 0 : 1000 } },
    })).toEqual(software)
  })
  it('retains a higher-quality untimed incumbent instead of treating it as unobserved', () => {
    const a = point('p', 20), b = point('p', 21), best = point('p', 22)
    const result = solveOptimStreamProbe([a, b, best], [b], [a, best], [
      { point: measured(a), probeMs: 1000 },
      { point: measured(best, { vmafP5: 100, vmafMean: 100 }) },
    ], 100)
    expect(result?.point).toBe(b)
    expect(result?.gainPerSecond).toBe(0)
  })
  it('retains exact oversized rate, quality and probe cost while exploring a smaller coordinate', () => {
    const low=point('same',16),mid=point('same',23),high=point('same',34)
    const rows=[{point:measured(low,{outputBytes:170,vmafP5:95}),probeMs:1100},
      {point:measured(mid,{outputBytes:130,vmafP5:92}),probeMs:850}]
    const result=solveOptimStreamProbe([low,mid,high],[high],[low,mid],rows,100,
      undefined,false,undefined,[],{history:[],economics:{sourceDurationSeconds:60}})
    expect(result?.point).toEqual(high)
    expect(result?.prediction).toMatchObject({support:'observed-categories',calibration:'unvalidated'})
    expect(result?.prediction?.outputBytesPerSecond).toBeLessThan(170)
    expect(result?.prediction?.p5).toBeGreaterThan(0)
    expect(result?.prediction?.probeWallMs).toBeGreaterThan(0)
  })
  it('uses a common structural score in the proposal model without changing raw scores', () => {
    const a = point('p', 20), b = point('p', 21)
    const raw = measured(a)
    const result = solveOptimStreamProbe([a,b], [b], [a], [{ point: raw, rankingP5: 98, probeMs: 1000 }], 100)
    expect(result?.prediction).toMatchObject({ p5: 98, qualityBasis: 'symmetric-filtered' })
    expect(raw.vmafP5).toBe(90)
    const oversized = point('other', 20)
    const withOversized = solveOptimStreamProbe([a, b, oversized], [b], [a, oversized], [
      { point: raw, rankingP5: 98, probeMs: 1000 },
      { point: measured(oversized, { outputBytes: 200, vmafP5: 80 }), probeMs: 1000 },
    ], 100)
    expect(withOversized?.prediction).toMatchObject({ p5: 98, qualityBasis: 'symmetric-filtered' })
  })
  it('exposes uncalibrated forecasts and distinguishes unseen category combinations', () => {
    const trained = point('known', 20), same = point('known', 21), unseen = point('unseen', 21)
    const catalogue = [trained, same, unseen]
    const estimate = (candidate: CandidateEncodingParameters) =>
      solveOptimStreamProbe(catalogue, [candidate], [trained], [{ point: measured(trained), probeMs: 1000 }], 100)?.prediction
    expect(estimate(same)).toMatchObject({ p5: 90, outputBytesPerSecond: 80, support: 'observed-categories', calibration: 'unvalidated' })
    expect(estimate(unseen)).toMatchObject({ support: 'unobserved-categories', calibration: 'unvalidated' })
    expect(estimate(unseen)?.probeWallMs).toBeGreaterThan(0)
    expect(solveOptimStreamProbe(catalogue, [unseen], [], [], 100)?.prediction).toBeUndefined()
  })
  it('passes the source size ceiling to the live adaptive solver instead of using coverage-only proposals', async () => {
    const trained = point('known', 20), next = point('known', 21)
    const key = candidateEncodingKey(trained)
    const onDecision = vi.fn()
    expect(await createOptimizationSolver('current-adaptive').nextProbe(undefined, {
      catalogue: [trained, next], measurements: [measured(trained)],
      attempted: new Set([key]), profile: 'balanced', maximumOutputBytesPerSecond: 100,
      probeOptions: { firstProbe: false, probeWallMs: new Map([[key, 1000]]), onDecision },
    })).toEqual(next)
    expect(onDecision).toHaveBeenLastCalledWith(expect.objectContaining({
      reason: 'objective-improvement',
      prediction: expect.objectContaining({ outputBytesPerSecond: 80, calibration: 'unvalidated' }),
    }))
  })
  it('explores an unresolved dimension without a preset-specific rule when no timings exist', () => {
    const a = point('a', 20), b = point('b', 20), close = point('a', 21)
    expect(solveOptimStreamProbe([a, b, close], [a, b, close], [], [])?.point).toBe(a)
    expect(solveOptimStreamProbe([a, b, close], [b, close], [a], [])?.point).toBe(b)
  })

  it('keeps hardware discovery ahead of software until a qualified hardware anchor, then allows software', () => {
    const a = { ...point('first', 20), gpuId: undefined }, b = point('second', 20)
    const lowHardware=measured(b,{vmafMean:88,vmafP5:80})
    const highHardware=measured(b,{vmafMean:97,vmafP5:94})
    const recommendationTier=(row:MeasuredCandidate)=>optimStreamRecommendationTier(row,'balanced',100)
    const policy={history:[],recommendationAcquisition:true,recommendationTier}
    const select=(catalogue:CandidateEncodingParameters[],pending:CandidateEncodingParameters[],attempted:CandidateEncodingParameters[],
      rows:Parameters<typeof solveOptimStreamProbe>[3],firstProbe=attempted.length===0,budget?:Parameters<typeof solveOptimStreamProbe>[5])=>
      solveOptimStreamProbe(catalogue,pending,attempted,rows,100,budget,firstProbe,createOptimStreamPosteriorCache(),[],policy)?.point
    expect(select([a,b],[a,b],[],[])).toEqual(b)
    expect(select([a,b],[a,b],[],[],true,{remainingMs:10000,candidateMs:p=>p.gpuId===undefined?0:10000})).toBe(b)
    expect(select([a,b],[a],[b],[],false)).toBe(a)
    expect(select([a],[a],[],[])).toBe(a)
    const nextHardware={...b,quality:21}
    expect(select([a,b,nextHardware],[a,nextHardware],[b],[{point:lowHardware,probeMs:1000}],false)).toEqual(nextHardware)
    expect(select([a,b],[a],[b],[{point:highHardware,probeMs:1000}],false)).toEqual(a)
  })

  it('does not hide the first CPU probe behind a hardware lane with no dispatch time', () => {
    const a = { ...point('first', 20), gpuId: undefined }, b = point('second', 20)
    const budget = { remainingMs: 10000, candidateMs: (candidate: typeof b) => candidate.gpuId === undefined ? 10000 : 0 }
    expect(solveOptimStreamProbe([a, b], [a, b], [], [], 100, budget)?.point).toBe(a)
  })

  it('changes the next proposal when observed probe costs reverse', () => {
    const a = point('one', 20), b = point('two', 20)
    const nextA = point('one', 21), nextB = point('two', 21)
    const all = [a, b, nextA, nextB, point('one', 0), point('two', 50)]
    const next = (aMs: number, bMs: number) => solveOptimStreamProbe(all, [nextB, nextA], [a, b], [
      { point: measured(a), probeMs: aMs }, { point: measured(b), probeMs: bMs },
    ], 100)
    expect(next(1000, 10000)?.point).toBe(nextA)
    expect(next(10000, 1000)?.point).toBe(nextB)
    expect(next(1000, 10000)?.gainPerSecond).toBeGreaterThan(0)
  })

  it('prefers feasible quality improvement to an oversized high-scoring neighbor', () => {
    const a = point('within budget', 20), b = point('over budget', 20)
    const nextA = point('within budget', 20.5), nextB = point('over budget', 20.5)
    const all = [a, b, nextA, nextB, point('within budget', 0), point('over budget', 50)]
    const result = solveOptimStreamProbe(all, [nextB, nextA], [a, b], [
      { point: measured(a, { outputBytes: 75, vmafP5: 90 }), probeMs: 1000 },
      { point: measured(b, { outputBytes: 150, vmafP5: 99 }), probeMs: 1000 },
    ], 100)
    expect(result?.point).toBe(nextA)
  })

  it('seeks better quality instead of extra savings far below the feasible incumbent', () => {
    const small = { ...point('small', 20), encoder: 'small' }
    const sharp = { ...point('sharp', 20), encoder: 'sharp' }
    const nextSmall = { ...small, quality: 20.5 }
    const nextSharp = { ...sharp, quality: 20.5 }
    const all = [small, sharp, nextSmall, nextSharp, { ...small, quality: 51 }, { ...sharp, quality: 51 }]
    const result = solveOptimStreamProbe(all, [nextSmall, nextSharp], [small, sharp], [
      { point: measured(small, { outputBytes: 10, vmafP5: 87 }), probeMs: 1000 },
      { point: measured(sharp, { outputBytes: 93, vmafP5: 96 }), probeMs: 1500 },
    ], 100)
    expect(result?.point).toBe(nextSharp)
  })

  it('does not remove an unmeasured setting even when its neighbor exceeded the cap', () => {
    const a = point('single', 20), b = point('single', 21)
    expect(solveOptimStreamProbe([a, b], [b], [a], [
      { point: measured(a, { outputBytes: 500 }), probeMs: 1000 },
    ], 100)?.point).toBe(b)
  })
})


describe('objective-driven probe deadlines', () => {
  it('does not propose a probe after the wall clock is exhausted', () => {
    const a = point('p', 20)
    expect(solveOptimStreamProbe([a], [a], [], [], 100, { remainingMs: 0 })).toBeUndefined()
  })

  it('skips a near-certain late probe without calling it low quality or excluding a longer run', () => {
    const a = point('p', 20)
    const neighbor = point('p', 20.00001)
    const catalogue = [a, neighbor, point('p', 50)]
    const observations = [{ point: measured(a, { vmafP5: 97 }), probeMs: 10_000 }]
    expect(solveOptimStreamProbe(catalogue, [neighbor], [a], observations, 100, { remainingMs: 1000 })).toBeUndefined()
    const pick = solveOptimStreamProbe(catalogue, [neighbor], [a], observations, 100, { remainingMs: 20_000 })
    expect(pick?.point).toBe(neighbor)
    expect(pick?.expectedProbeMs).toBeCloseTo(10_000, -1)
    expect(pick?.completionProbability).toBeGreaterThan(0.99)
  })

  it('keeps ordinary probe cost metadata identical without or with a generous deadline', () => {
    const a = point('p', 20), neighbor = point('p', 20.00001)
    const catalogue = [a, neighbor, point('p', 50)]
    const observations = [{ point: measured(a, { vmafP5: 97 }), probeMs: 10_000 }]
    const run = (budget?: { remainingMs: number }) => solveOptimStreamProbe(catalogue, [neighbor], [a], observations, 100,
      budget, false, createOptimStreamPosteriorCache(), [], { history: [] })
    const unrestricted = run()
    const bounded = run({ remainingMs: 20_000 })
    expect(Number.isFinite(unrestricted?.expectedProbeMs)).toBe(true)
    expect(unrestricted?.expectedProbeMs).toBeGreaterThan(0)
    expect(bounded?.expectedProbeMs).toBe(unrestricted?.expectedProbeMs)
    expect(unrestricted?.completionProbability).toBeUndefined()
  })

  it('does not rule out an unseen encoder based on one slow observation elsewhere', () => {
    const a = point('p', 20)
    const other = { ...a, encoder: 'different-encoder' }
    const measuredRows = [{ point: measured(a), probeMs: 10_000 }]
    const selected = solveOptimStreamProbe([a, other], [other], [a], measuredRows, 100, { remainingMs: 1000 })
    expect(selected?.point).toBe(other)
    expect(selected?.completionProbability).toBeGreaterThan(0)
  })

  it('screens live predicted non-fitting probes before ranking without pruning the economic forecast', async () => {
    const a = point('p', 20), near = point('p', 20.00001), far = point('p', 50)
    const observed = measured(a, { outputBytes: 50, vmafP5: 95 })
    const evidence = [{ point: observed, probeMs: 10_000 }]
    const forecasts = vi.fn(), blocked = vi.fn()
    const context = { history: [], onForecast: forecasts,
      economics: { sourceDurationSeconds: 1000, bytesPerComputeSecond: .01 } }
    const budget = { remainingMs: 1_000, enforceDispatchFit: true, onPredictedNoFit: blocked }
    expect(solveOptimStreamProbe([a,near,far], [near], [a], evidence, 100, budget, false, undefined, [], context)).toBeUndefined()
    expect(blocked).toHaveBeenCalledOnce()
    expect(forecasts).toHaveBeenCalledTimes(2)
    expect(solveOptimStreamProbe([a,near,far], [near], [a], evidence, 100,
      { ...budget, remainingMs: 60_000 }, false, undefined, [], context)?.point).toEqual(near)
    const decision = vi.fn()
    expect(await nextOptimStreamProbeAsync(undefined, [a,near,far], [observed], new Set([candidateEncodingKey(a)]), {
      firstProbe: false, maximumOutputBytesPerSecond: 100, probeWallMs: new Map([[candidateEncodingKey(a), 10_000]]),
      candidateKeys: new Set([candidateEncodingKey(near)]), feasibilityPolicy: context, timeBudget: budget, onDecision: decision,
    })).toBeUndefined()
    expect(decision.mock.calls.at(-1)?.[0]).toMatchObject({ reason: 'objective-no-time-fit', selectionTiming: { predictedNoFit: 1 } })
  })

  it('discounts a timeout only within the relevant encoder branch and budget', () => {
    const a = point('p', 20), expensive = point('p', 21)
    const other = { ...expensive, encoder: 'different-encoder' }
    const origin = point('p', 50)
    const all = [a, expensive, other, origin]
    const censor = [{ point: a, waitedMs: 8000 }]
    expect(solveOptimStreamProbe(all, [expensive, other], [a], [], 100, { remainingMs: 4000, censored: censor })?.point).toBe(other)
    expect(solveOptimStreamProbe(all, [expensive], [a], [], 100, { remainingMs: 10_000, censored: censor })?.point).toBe(expensive)
  })

  it('uses the per-candidate allocation rather than the full remaining search time', () => {
    const a = point('p', 20), neighbor = point('p', 20.00001)
    const catalogue = [a, neighbor, point('p', 50)]
    const observations = [{ point: measured(a), probeMs: 10_000 }]
    expect(solveOptimStreamProbe(catalogue, [neighbor], [a], observations, 100, {
      remainingMs: 20_000, candidateMs: () => 5000,
    })).toBeUndefined()
  })
  it('yields a warm search to cancellation instead of choosing a stale probe', async () => {
    const catalogue = Array.from({ length: 80_000 }, (_, quality) => ({ encoder: 'nvenc_h265', gpuId: 'gpu-0', preset: 'p7', quality }))
    const measured = catalogue.slice(0, 40).map(point => ({ ...point, outputBytes: 200, sampledDurationSeconds: 3,
      encodingDurationMs: 1, vmafMean: 94, vmafP5: 90, cambiMean: 0, incompleteMeasurement: false, playbackBlockers: [] }))
    const measuredKeys = measured.map(candidateEncodingKey)
    const attempted = new Set(measuredKeys)
    const controller = new AbortController()
    const pending = nextOptimStreamProbeAsync(controller.signal, catalogue, measured, attempted, {
      maximumOutputBytesPerSecond: 100,
      probeWallMs: new Map(measuredKeys.map(key => [key, 50])),
    })
    const firstTurn = setTimeout(() => controller.abort(new DOMException('stop', 'AbortError')), 0)
    try { await expect(pending).rejects.toMatchObject({ name: 'AbortError' }) }
    finally { clearTimeout(firstTurn) }
  })

  it('does not extrapolate implausibly fast costs from closely spaced conflicting timings', () => {
    const make = (quality: number) => ({ encoder: 'nvenc_h265', preset: 'p7', quality })
    const [a, b, candidate] = [10, 10.01, 12].map(make)
    const measured = [a, b].map((point, i) => ({ point: { ...point, outputBytes: 200, sampledDurationSeconds: 3,
      encodingDurationMs: 400, vmafMean: 94, vmafP5: 90, cambiMean: 0 }, probeMs: i ? 5000 : 500 }))
    const result = solveOptimStreamProbe([a, b, candidate, make(30)], [candidate], [a, b], measured, 100, { remainingMs: 60_000 })
    expect(result?.expectedProbeMs).toBeGreaterThanOrEqual(500)
  })

  it('tries the best eligible cross-source setting first without counting it as evidence', async () => {
    const software = { encoder: 'x265', preset: 'slow', quality: 22 }
    const cold = { encoder: 'nvenc_av1', gpuId: 'gpu-0', preset: 'p7', quality: 22 }
    const warm = { ...cold, quality: 32 }
    const catalogue = [cold, software, warm]
    const warmStarts = [software, warm].map(point => ({ candidateKey: candidateEncodingKey(point), probeWallMs: 40 }))
    const onDecision = vi.fn()
    expect(catalogue).toContainEqual(await nextOptimStreamProbeAsync(undefined, catalogue, [], new Set(), { warmStarts, onDecision }))
    expect(onDecision).toHaveBeenLastCalledWith(expect.objectContaining({ observations: 0 }))
    expect([cold,software]).toContainEqual(await nextOptimStreamProbeAsync(undefined, catalogue, [], new Set([candidateEncodingKey(warm)]),
      { warmStarts, firstProbe: true }))
    expect(catalogue).toContainEqual(await nextOptimStreamProbeAsync(undefined, catalogue, [measured(software)], new Set([candidateEncodingKey(software)]),
      { warmStarts, firstProbe: true, onDecision }))
    expect(onDecision).toHaveBeenLastCalledWith(expect.objectContaining({ observations: 1 }))
    await nextOptimStreamProbeAsync(undefined, catalogue, [measured(cold)], new Set([candidateEncodingKey(cold)]),
      { warmStarts, firstProbe: true, onDecision })
    expect(onDecision).not.toHaveBeenLastCalledWith(expect.objectContaining({ reason: 'objective-warm-start' }))
  })

  it('uses a legal warm setting before cold multi-device coverage, whose default is the family midpoint', async () => {
    const nvenc = { encoder: 'nvenc_h265', gpuId: 'gpu-0', preset: 'p5', quality: 10 }
    const qsv = { encoder: 'qsv_h265', gpuId: 'gpu-1', preset: 'medium', quality: 6 }
    const middle = { ...nvenc, quality: 22 }
    const warm = { ...qsv, quality: 24 }
    const catalogue = [nvenc, middle, { ...nvenc, quality: 35 }, qsv, warm, { ...qsv, quality: 35 }]
    expect(catalogue).toContainEqual(await nextOptimStreamProbeAsync(undefined, catalogue, [], new Set()))
    const warmStarts = [{ candidateKey: candidateEncodingKey(warm), probeWallMs: 20 }]
    expect(catalogue).toContainEqual(await nextOptimStreamProbeAsync(undefined, catalogue, [], new Set(), { warmStarts }))
    expect(catalogue).toContainEqual(await nextOptimStreamProbeAsync(undefined, catalogue, [], new Set([candidateEncodingKey(warm)]), { warmStarts }))
  })

  it('starts live probes on budget-eligible GPU even when cached software evidence warms the model', async () => {
    const cached = { encoder: 'x265', preset: 'slow', quality: 18, outputBytes: 80, sampledDurationSeconds: 1,
      encodingDurationMs: 200, vmafMean: 98, vmafP5: 96, cambiMean: 0 }
    const software = { encoder: cached.encoder, preset: cached.preset, quality: 19 }
    const gpu = { encoder: 'nvenc_av1', gpuId: 'gpu-0', preset: 'p7', quality: 22 }
    const catalogue = [cached, software, gpu]
    const cachedKey = candidateEncodingKey(cached)
    const options = { firstProbe: true, maximumOutputBytesPerSecond: 100, probeWallMs: new Map([[cachedKey, 250]]),
      timeBudget: { remainingMs: 10_000 } }
    expect(catalogue).toContainEqual(await nextOptimStreamProbeAsync(undefined, catalogue, [cached], new Set([cachedKey]), options))
    expect([cached, software]).toContainEqual(await nextOptimStreamProbeAsync(undefined, [cached, software], [cached], new Set([cachedKey]), options))
    expect(await nextOptimStreamProbeAsync(undefined, catalogue, [cached], new Set([cachedKey]), {
      ...options, timeBudget: { ...options.timeBudget, candidateMs: point => point.gpuId === undefined ? 5_000 : 0 },
    })).toMatchObject({ encoder: software.encoder })
    expect(await nextOptimStreamProbeAsync(undefined, catalogue, [cached], new Set([cachedKey]), {
      ...options, timeBudget: { ...options.timeBudget, enforceDispatchFit: true,
        candidateMs: point => point.gpuId === undefined ? 5_000 : 1 },
    })).toMatchObject({ encoder: software.encoder })
    expect(await nextOptimStreamProbeAsync(undefined, catalogue, [cached], new Set([cachedKey]), {
      ...options, timeBudget: { ...options.timeBudget, candidateMs: () => 0 },
    })).toBeUndefined()
  })

})

it('counts only unique resolved coordinates within the active catalogue', () => {
  const catalogue = [20, 21, 22, 23, 24, 25].map(quality => ({ encoder: 'x265', preset: 'medium', quality }))
  const complete = { ...catalogue[0], incompleteMeasurement: false, playbackBlockers: [],
    outputBytes: 50, sampledDurationSeconds: 1, encodingDurationMs: 10, vmafMean: 96, vmafP5: 95, cambiMean: 0 }
  const incomplete = { ...complete, ...catalogue[1], incompleteMeasurement: true }
  const playbackRejected = { ...incomplete, ...catalogue[2], playbackBlockers: ['decode failed'] }
  const stale = { ...complete, quality: 99 }
  expect(countResolvedOptimizationCoordinates(catalogue, [complete, complete, incomplete, playbackRejected, stale], [catalogue[3], catalogue[3], stale])).toBe(3)
  expect(countResolvedOptimizationCoordinates(catalogue, [])).toBe(0)
  const unsupported = new Set([candidateEncodingKey(catalogue[4])])
  expect(countResolvedOptimizationCoordinates([catalogue[4], ...catalogue, catalogue[0]], [complete], [], unsupported)).toBe(2)
  expect(unsupported).toEqual(new Set([candidateEncodingKey(catalogue[4])]))
  // An exact resolved prefix need not materialize keys for any unvisited suffix.
  const inaccessible = { ...catalogue[5], get quality(): number { throw new Error('unnecessary catalogue key') } }
  expect(countResolvedOptimizationCoordinates([catalogue[0], inaccessible], [complete])).toBe(1)
  expect(countResolvedOptimizationCoordinates([inaccessible], [])).toBe(0)
})

it('allows distinct physical GPU lanes to overlap, serializes equal ids and runs software exclusively', async () => {
  const { createOptimizationDeviceScheduler } = await import('@main/services/OptimizationEngine')
  const scheduler = createOptimizationDeviceScheduler()
  const active = new Set<string>()
  const events: string[] = []
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const run = (name: string, gpuId?: string) => scheduler.run(gpuId, undefined, async () => {
    expect(active.has(gpuId ?? 'cpu')).toBe(false)
    if (gpuId === undefined) expect(active.size).toBe(0)
    active.add(gpuId ?? 'cpu')
    events.push(name)
    if (name === 'nvenc-1' || name === 'qsv') await gate
    active.delete(gpuId ?? 'cpu')
  })
  const tasks = [run('nvenc-1', 'nvidia'), run('nvenc-2', 'nvidia'), run('qsv', 'intel'), run('cpu')]
  await Promise.resolve()
  expect(events).toEqual(['nvenc-1', 'qsv'])
  release()
  await Promise.all(tasks)
  expect(events).toEqual(['nvenc-1', 'qsv', 'nvenc-2', 'cpu'])
})

it('cancels queued device work without losing the device lane', async () => {
  const { createOptimizationDeviceScheduler } = await import('@main/services/OptimizationEngine')
  const scheduler = createOptimizationDeviceScheduler()
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const first = scheduler.run('gpu', undefined, () => gate)
  const controller = new AbortController()
  const work = vi.fn(async () => 1)
  const waiting = scheduler.run('gpu', controller.signal, work)
  controller.abort()
  await expect(waiting).rejects.toMatchObject({ name: 'AbortError' })
  expect(work).not.toHaveBeenCalled()
  release()
  await first
  await expect(scheduler.run('gpu', undefined, work)).resolves.toBe(1)
})

it('uses compatible learned content distances without fabricating missing descriptors', async () => {
  const { sourceContentSimilarity } = await import('@main/services/OptimStreamObjective')
  const { summarizeSourceContent, isSourceContentDescriptor } = await import('@main/services/transcoding/MeasuredSamplePlan')
  const a = summarizeSourceContent([[0,0,0],[0,0,0]],'panel')!
  const b = summarizeSourceContent([[1,0,0],[1,0,0]],'panel')!
  expect(isSourceContentDescriptor(a)).toBe(true)
  expect(a.values).toEqual([0,0,0,0,0,0])
  expect(sourceContentSimilarity(a,a,[1,1,1,1,1,1],1)).toBe(1)
  expect(sourceContentSimilarity(a,b,[1,1,1,1,1,1],1)).toBeCloseTo(Math.exp(-.5))
  expect(sourceContentSimilarity(a,b,[1,1,1,1,1,1],.25)).toBeLessThan(sourceContentSimilarity(a,b,[1,1,1,1,1,1],1))
  expect(sourceContentSimilarity(a,{...b,contract:'other'},[1,1,1,1,1,1],1)).toBe(0)
  expect(summarizeSourceContent([[NaN,0,0]],'panel')).toBeUndefined()
  expect(isSourceContentDescriptor({version:1,contract:'panel',values:Array(6)})).toBe(false)
  expect(summarizeSourceContent([Array(3)],'panel')).toBeUndefined()
  expect(summarizeSourceContent(Array(2),'panel')).toBeUndefined()
})

it('learns transfer odds from predictive scores and retains disagreement variance', async () => {
  const { transferPredictiveLogScore, transferModelWeight, mixTransferPrediction } = await import('@main/services/OptimStreamObjective')
  const good={mean:.9,sd:.05}, bad={mean:.1,sd:.05}
  const a=transferPredictiveLogScore(good,.9,.0001)!
  const b=transferPredictiveLogScore(bad,.9,.0001)!
  expect(transferModelWeight(0)).toBe(.5)
  expect(transferModelWeight(b-a)).toBeLessThan(.001)
  expect(transferModelWeight(a-b)).toBeGreaterThan(.999)
  expect(transferModelWeight(-Infinity)).toBeGreaterThan(0)
  expect(transferModelWeight(Infinity)).toBeLessThan(1)
  expect(transferPredictiveLogScore({mean:0,sd:0},0,0)).toBeUndefined()
  // Censored size evidence is a survival probability, not an exact density.
  expect(transferPredictiveLogScore({mean:0,sd:1},0,0,true)).toBeCloseTo(Math.log(.5),6)
  const likely=transferPredictiveLogScore({mean:2,sd:1},1,0,true)!
  const unlikely=transferPredictiveLogScore({mean:0,sd:1},1,0,true)!
  expect(likely).toBeGreaterThan(unlikely)
  expect(transferModelWeight(unlikely-likely)).toBeLessThan(.5)
  expect(transferPredictiveLogScore({mean:0,sd:1},40,0,true)).toBeLessThan(-700)
  const mixed=mixTransferPrediction(good,bad,.5)
  expect(mixed.mean).toBeCloseTo(.5)
  expect(mixed.sd**2).toBeCloseTo(.05**2+.4**2)
})


it('keeps joint-action pricing available after the new-coordinate catalogue is exhausted', async () => {
  const a=point('a',20), b=point('a',21)
  const rows=[measured(a)]
  const onDecision=vi.fn()
  const options={maximumOutputBytesPerSecond:100,onDecision,
    feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',
      recommendationQualityBasis:'primary-reference' as const,recommendationAcquisition:true,jointActionAcquisition:true,
      recommendationSource:{sourceRate:100,retainedRate:0},economics:{sourceDurationSeconds:10}}}
  expect(await nextOptimStreamProbeAsync(undefined,[a],rows,new Set([candidateEncodingKey(a)]),options)).toBeUndefined()
  const decision=onDecision.mock.lastCall![0]
  expect(decision.reason).toBe('no-eligible-coordinate')
  expect(decision.recommendationPhase).toMatchObject({phase:'recommendation-search',coverage:'model-covered',
    probePricing:{total:0,priced:0}})
  expect(decision.recommendationPhase.recommendationStability).toMatchObject({
    status:'model-covered', fullDomain:true, qualityBlockers:0, unresolvedCandidates:0,
    posteriorRegretScope:'unavailable',
    jointOutcomeModel:{axes:['mean','p5','log-rate','log-encode-effort'],observations:1,covarianceAvailable:false},
  })
  expect(decision.recommendationPhase.remainingUtility).toBeCloseTo(1-Math.sqrt(.96*.9)*.2)
  expect(decision.economicStop).toBeUndefined()
  const budgeted = { ...options, timeBudget: { remainingMs: 10_000 } }
  expect(await nextOptimStreamProbeAsync(undefined,[a],rows,new Set([candidateEncodingKey(a)]),budgeted)).toBeUndefined()
  const budgetedDecision=onDecision.mock.lastCall![0]
  expect(budgetedDecision.recommendationPhase?.remainingUtility).toBeCloseTo(decision.recommendationPhase.remainingUtility)
  expect(budgetedDecision.economicStop).toBeUndefined()
  // Failed coordinates are not exhaustion or a covered zero-action domain.
  expect(await nextOptimStreamProbeAsync(undefined,[a,b],rows,new Set([candidateEncodingKey(a),candidateEncodingKey(b)]),budgeted)).toBeUndefined()
  const failed=onDecision.mock.lastCall![0]
  expect(failed.recommendationPhase?.coverage).not.toBe('model-covered')
  expect(failed.recommendationPhase?.remainingUtility).toBeUndefined()
  expect(failed.economicStop).toBeUndefined()
})

it('keeps regret telemetry scoped to measured evidence when the remaining domain is enumerated but pending', async () => {
  const measuredPoint=point('p5',20), pendingPoint=point('p5',21)
  const rows=[measured(measuredPoint,{outputBytes:40,vmafMean:97,vmafP5:94})]
  const options={maximumOutputBytesPerSecond:100,
    feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h' as const,
      recommendationQualityBasis:'primary-reference' as const,recommendationAcquisition:true,jointActionAcquisition:true,
      recommendationTier:()=> 'high' as const,
      recommendationSource:{sourceRate:100,retainedRate:0},economics:{sourceDurationSeconds:10}}}
  let captured:OptimStreamRecommendationPhase|undefined
  let baselineDecision:{point?:CandidateEncodingParameters;priority?:number;prediction?:unknown}|undefined
  let instrumentedDecision:{point?:CandidateEncodingParameters;priority?:number;prediction?:unknown}|undefined
  const run=(capture:boolean)=>nextOptimStreamProbeAsync(undefined,[measuredPoint,pendingPoint],rows,
    new Set([candidateEncodingKey(measuredPoint)]),{
      ...options,
      onDecision:decision=>{if(capture)instrumentedDecision=decision;else baselineDecision=decision},
      ...(capture?{feasibilityPolicy:{...options.feasibilityPolicy,onRecommendationPhase:receipt=>{captured=receipt}}}:{}),
    })
  const baseline=await run(false)
  const instrumented=await run(true)
  expect(baseline).toEqual(pendingPoint)
  expect(instrumented).toEqual(baseline)
  expect(instrumentedDecision?.point).toEqual(baselineDecision?.point)
  expect(instrumentedDecision?.priority).toBe(baselineDecision?.priority)
  expect(instrumentedDecision?.prediction).toEqual(baselineDecision?.prediction)
  expect(captured).toBeDefined()
  expect(captured?.recommendationStability).toMatchObject({
    fullDomain:true,
    posteriorRegretScope:'measured-subset',
  })
  expect(captured?.total).toBe(1)
  expect(instrumentedDecision).toMatchObject({pending:1,observations:1})
})

it('uses the explicit joint-payoff acquisition mode without changing the default', () => {
  const a = point('p5', 20), b = point('p5', 25), c = point('p5', 30)
  const rows = [
    measured(a, { outputBytes: 40, vmafMean: 97, vmafP5: 94 }),
    measured(b, { outputBytes: 60, vmafMean: 96, vmafP5: 92 }),
  ]
  const base = {
    history: [], metricModel: 'vmaf_v1.0.16_3d0h',
    recommendationQualityBasis: 'primary-reference' as const,
    recommendationAcquisition: true,
    recommendationSource: { sourceRate: 100, retainedRate: 0 },
    economics: { sourceDurationSeconds: 10 },
  }
  const run = (mode?: 'shadow' | 'acquisition', seed?: string, forecastModel:'gp'|'linear-cq'='gp') => solveOptimStreamProbe(
    [a, b, c], [c], rows,
    rows.map(point => ({ point, probeMs: 1000 })), 100, undefined, false,
    createOptimStreamPosteriorCache({forecastModel}), [],
    { ...base, ...(mode ? { jointPayoffIntegration: { method: 'monte-carlo' as const, mode, sampleCount: 64, ...(seed===undefined?{}:{seed}) } } : {}) })
  // The rank-two linear model may assign zero gain to this endpoint.
  // The explicit mode and seeded numerical replay still have to agree.
  const linearShadow=run('shadow',undefined,'linear-cq')
  const linearActive=run('acquisition','explicit-prepared-replay-seed','linear-cq')
  expect(linearShadow?.prediction?.qualityDiscoveryAcquisition?.jointPayoffShadow?.replayInputs?.mode).toBe('shadow')
  const linearReceipt=linearActive?.prediction?.qualityDiscoveryAcquisition?.jointPayoffShadow
  expect(linearReceipt?.replayInputs?.mode).toBe('acquisition')
  expect(linearReceipt?.replayInputs?.objective).toBe('quality-discovery')
  expect(linearReceipt?.replayInputs?.randomSeed).toBe('explicit-prepared-replay-seed')
  const linearReplay=linearReceipt?.replayInputs&&recommendations.evaluateJointPosteriorHypervolumePayoff(linearReceipt.replayInputs)
  expect(linearReplay).toBeDefined()
  expect(linearReceipt?.expectedRawGain).toBe(linearReplay?.expectedRawGain)
  expect(linearReceipt?.feasibleProbability).toBe(linearReplay?.feasibleProbability)
  const shadow = run('shadow')
  const active = run('acquisition')
  expect(shadow?.prediction?.qualityDiscoveryAcquisition?.jointPayoffShadow?.replayInputs?.mode).toBe('shadow')
  expect(active?.prediction?.qualityDiscoveryAcquisition?.jointPayoffShadow?.replayInputs?.mode).toBe('acquisition')
  expect(active?.prediction?.qualityDiscoveryAcquisition?.jointPayoffShadow?.replayInputs?.objective).toBe('quality-discovery')
  expect(active?.gainPerSecond).not.toBe(shadow?.gainPerSecond)
  expect(() => solveOptimStreamProbe(
    [a, b, c], [c], rows,
    rows.map(point => ({ point, probeMs: 1000 })), 100, undefined, false,
    createOptimStreamPosteriorCache(), [],
    { ...base, jointPayoffIntegration: { method: 'gauss-hermite', mode: 'acquisition' as const } },
  )).toThrow('Joint-payoff acquisition mode requires explicit Monte Carlo integration')
  const seeded=run('acquisition','explicit-prepared-replay-seed')?.prediction?.qualityDiscoveryAcquisition?.jointPayoffShadow
  expect(seeded?.replayInputs?.randomSeed).toBe('explicit-prepared-replay-seed')
  const replay=seeded?.replayInputs&&recommendations.evaluateJointPosteriorHypervolumePayoff(seeded.replayInputs)
  expect(replay).toBeDefined()
  expect(seeded?.expectedRawGain).toBe(replay?.expectedRawGain)
  expect(seeded?.feasibleProbability).toBe(replay?.feasibleProbability)
  expect(seeded?.monteCarloStandardError).toEqual(replay?.monteCarloStandardError)
  expect(seeded?.scenarios).toBe(replay?.scenarios)
  const unseededReplay=seeded?.replayInputs&&recommendations.evaluateJointPosteriorHypervolumePayoff({...seeded.replayInputs,randomSeed:undefined})
  expect(unseededReplay?.expectedRawGain).not.toBe(replay?.expectedRawGain)
})


it('retains separate primary admission channels and compatible prior evidence in the existing joint solver', async () => {
  const { createOptimizationSolver } = await import('@main/services/OptimizationSolver')
  const a=point('p5',20), b=point('p5',25), c=point('p5',30), d=point('p5',35)
  const rows=[
    measured(a,{outputBytes:80,vmafMean:96,vmafP5:93,pooledStructuralVmaf:{frames:24,vmafMean:99,vmafP5:97}}),
    measured(b,{outputBytes:60,vmafMean:94,vmafP5:91,pooledStructuralVmaf:{frames:24,vmafMean:98,vmafP5:96}}),
    measured(c,{outputBytes:45,vmafMean:93,vmafP5:89,pooledStructuralVmaf:{frames:24,vmafMean:97,vmafP5:95}}),
  ]
  const solver=createOptimizationSolver('anchored-replacement-experimental')
  const onDecision=vi.fn()
  const history=[{point:a,sourceSha256:'prior-title',rateRatio:.8,sourceRateRatio:1,mean:95,p5:92,structuralMean:99,structuralP5:97}]
  await solver.nextProbe(undefined,{catalogue:[a,b,c,d],measurements:rows,attempted:new Set(rows.map(candidateEncodingKey)),
    profile:'balanced',maximumOutputBytesPerSecond:100,probeOptions:{onDecision,posteriorCache:createOptimStreamPosteriorCache(),
      probeWallMs:new Map(rows.map(row=>[candidateEncodingKey(row),1000])),feasibilityPolicy:{history,
        metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'symmetric-filtered',
        recommendationSource:{sourceRate:100,retainedRate:0},recommendationAdmission:createOptimStreamRecommendationAdmission('balanced',100),
        economics:{sourceDurationSeconds:10},liveObservationOrder:new Map(rows.map((r,i)=>[candidateEncodingKey(r),i])),
        jointPayoffIntegration:{mode:'shadow',method:'monte-carlo',sampleCount:64}}}})
  const decision=onDecision.mock.lastCall![0]
  const model=decision.recommendationPhase.recommendationStability.jointOutcomeModel
  expect(model.covarianceAxes).toContain('primary-mean')
  expect(model.covarianceAxes).toContain('primary-p5')
  expect(model.observations).toBe(3) // historical evidence is not a target observation
  const prediction=decision.prediction
  const receipt=prediction?.qualityDiscoveryAcquisition?.jointPayoffShadow??prediction?.recommendationAcquisition?.jointPayoffShadow
  expect(receipt?.replayInputs.primaryQualityGate).toEqual({vmafMean:95,vmafP5:92})
  expect(receipt?.replayInputs.baselinePoints.map((row:{key:string})=>row.key)).toEqual([candidateEncodingKey(a)])
  expect(prediction?.transferGuard?.primaryMean?.scored).toBe(3)
  expect(prediction?.transferGuard?.primaryP5?.scored).toBe(3)
})

it('filters the primary gate before equivalence collapse and starts with no unqualified incumbent', async () => {
  const { optimStreamRecommendationPrimaryGate }=await import('@main/services/MeasuredOptimizationPolicy')
  const { createOptimizationOutcomeResolution }=await import('@main/services/OptimizationOutcomeResolution.mjs')
  const a=point('p5',20), b=point('p5',25), c=point('p5',30), d=point('p5',22)
  const complete=[
    measured(a,{outputBytes:50,vmafMean:97,vmafP5:94,encodingDurationMs:3000,pooledStructuralVmaf:{frames:24,vmafMean:99.9,vmafP5:99.9}}),
    measured(b,{outputBytes:50,vmafMean:94,vmafP5:91,encodingDurationMs:3000,pooledStructuralVmaf:{frames:24,vmafMean:100,vmafP5:100}}),
    measured(c,{outputBytes:120,vmafMean:93,vmafP5:90,encodingDurationMs:2500,pooledStructuralVmaf:{frames:24,vmafMean:95,vmafP5:94}}),
  ]
  const resolution=createOptimizationOutcomeResolution({qualityMean:1,qualityP5:1,savingsAbsoluteBytes:10,savingsRelative:.01,
    encodeTimeAbsoluteSeconds:1,encodeTimeRelative:.01,sourceBytes:1000,sourceDurationSeconds:10,policyId:'test'})
  const run=async (rows:MeasuredCandidate[])=>{
    const onDecision=vi.fn()
    await nextOptimStreamProbeAsync(undefined,[a,b,c,d],rows,new Set(rows.map(candidateEncodingKey)),{
      maximumOutputBytesPerSecond:100,onDecision,probeWallMs:new Map(rows.map(row=>[candidateEncodingKey(row),4000])),
      feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'symmetric-filtered',
        recommendationAcquisition:true,jointActionAcquisition:true,recommendationAdmission:()=>true,
        primaryQualityGate:optimStreamRecommendationPrimaryGate('balanced'),outcomeResolution:resolution,
        recommendationSource:{sourceRate:100,retainedRate:0},economics:{sourceDurationSeconds:10},
        jointPayoffIntegration:{method:'monte-carlo',mode:'acquisition',sampleCount:128}},
    })
    return onDecision.mock.lastCall![0]
  }
  const admitted=await run(complete)
  // The current attained utility is from a, not the materially equivalent but primary-failed b.
  const expected=recommendations.selectAnchoredRecommendationSet([{key:candidateEncodingKey(a),mean:.999,p5:.999,savings:.5,effort:3}])
  expect(admitted.recommendationPhase.recommendationStability.measuredUtility).toBeCloseTo(expected.bounds.at(-1)!.lower,12)
  const unadmitted=await run(complete.map(row=>({...row,vmafMean:94,vmafP5:91})))
  expect(unadmitted.recommendationPhase.phase).toBe('quality-discovery')
  expect(unadmitted.recommendationPhase.recommendationStability.measuredUtility).toBeUndefined()
  const discovery=unadmitted.prediction?.qualityDiscoveryAcquisition?.jointPayoffShadow
  expect(discovery?.replayInputs?.baselinePoints).toEqual([])
  expect(discovery?.expectedMeaningfulGain).toBeUndefined()
})

it('prices first admissible discovery on the actual BSG v98 prefix with a common numerical marginal bound', () => {
  // Exact completed prefix before the observed p2 CQ1 lookahead-off probe.
  // The candidate subset is a pure retained-trace counterfactual, not a
  // replay of the complete 683,992-coordinate native catalogue.
  const data = [
    ['nvenc_h265','p1',25.5,10,null,427836,89.85916624444444,79.530279,92.92043096666667,84.804833,2147.7454,8219.2972,1.070033655555556],
    ['nvenc_av1','p1',31.5,10,null,302560,87.91020256666668,79.227952,91.58370641111111,86.681966,2344.4534,7739.2973,1.209194],
    ['nvenc_av1','p1',31.5,8,null,309564,85.09351706666665,74.250776,88.42330320000002,80.935322,2068.2411,8553.9456,4.550427711111112],
    ['nvenc_h265','p1',25.5,8,null,433272,87.27525113333334,77.349729,89.81328994444445,82.575049,2737.5026,10900.7775,3.7822882333333343],
    ['nvenc_av1','p1',63,10,null,32282,26.231180955555562,0,32.380718566666665,1.658135,1947.0013,6929.2402,.9720455444444446],
    ['nvenc_av1','p1',27,10,null,441041,91.4839883,82.954144,94.18029897777778,89.058511,2520.7842,8260.1936,1.1950845555555556],
    ['nvenc_av1','p2',26,10,null,479357,92.29525127777781,84.093301,94.69844001111109,89.632437,2499.31,9295.4374,1.2282437111111113],
    ['nvenc_av1','p2',5.5,8,null,3081747,96.03168908888888,90.490449,95.92143161111117,90.538827,2155.264,7685.6567,4.242479644444444],
    ['nvenc_av1','p2',17.5,10,null,1007144,95.85076240000002,90.022692,96.79966629999998,92.303146,2397.5229,9350.5098,1.1826092222222224],
    ['nvenc_av1','p2',14.5,10,'lookahead-off',1316319,96.53899412222225,90.295675,97.25383753333331,92.550164,2646.3349,8857.3979,1.175417777777778],
    ['nvenc_av1','p2',15,10,'temporal-aq-off',1257960,96.54429826666666,91.247625,97.21598160000002,92.867565,3035.7665,10472.0844,1.1835641555555558],
    ['nvenc_av1','p2',15.5,10,'spatial-aq-on',1329495,96.43319462222226,92.05362,97.0380343111111,92.776901,3595.7444,10630.0189,1.2040459555555558],
    ['nvenc_av1','p2',18.5,10,null,935546,95.57794704444444,89.392332,96.66986344444445,92.225196,3434.9789,10633.3662,1.1883464888888888],
  ] as const
  const gpuId='win-d3d11-10de-2c05',duration=3.0000009,cap=157978.42
  const rows=data.map(([encoder,preset,quality,measuredBitDepth,control,outputBytes,vmafMean,vmafP5,mean,p5,encodingDurationMs,,cambiMean])=>
    measured({encoder,gpuId,preset,quality,measuredBitDepth,...(control?{measuredEncoderControl:control}:{})},
      {outputBytes,sampledDurationSeconds:duration,vmafMean,vmafP5,encodingDurationMs,cambiMean,
        pooledStructuralVmaf:{frames:90,vmafMean:mean,vmafP5:p5},incompleteMeasurement:false}))
  const candidates:CandidateEncodingParameters[]=[
    {encoder:'nvenc_av1',gpuId,preset:'p2',quality:1,measuredBitDepth:10,measuredEncoderControl:'lookahead-off'},
    {encoder:'nvenc_av1',gpuId,preset:'p1',quality:37,measuredBitDepth:10,measuredEncoderControl:'lookahead-off'},
    {encoder:'nvenc_av1',gpuId,preset:'p2',quality:18,measuredBitDepth:10,measuredEncoderControl:'lookahead-off'},
    {encoder:'nvenc_av1',gpuId,preset:'p1',quality:19,measuredBitDepth:10,measuredEncoderControl:'lookahead-off'},
    {encoder:'nvenc_av1',gpuId,preset:'p2',quality:18,measuredBitDepth:10},
    {encoder:'nvenc_h265',gpuId,preset:'p1',quality:22,measuredBitDepth:10},
    {encoder:'nvenc_h265',gpuId,preset:'p1',quality:21,measuredBitDepth:10},
  ]
  const catalogue=[...rows,...candidates]
  const run=(eligible:CandidateEncodingParameters[],shadow=false,direct=false)=>{
    let phase:import('@main/services/OptimStreamObjective').OptimStreamRecommendationPhase|undefined
    const result=solveOptimStreamProbe(catalogue,eligible,rows,rows.map((point,i)=>({point,probeMs:data[i][11]})),
      cap,{remainingMs:300000,enforceDispatchFit:true},false,createOptimStreamPosteriorCache({forecastModel:'gp'}),[],{
        history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'symmetric-filtered',
        recommendationAcquisition:true,primaryQualityGate:{vmafMean:95,vmafP5:92},
        recommendationSource:{sourceRate:cap,retainedRate:0},economics:{sourceDurationSeconds:245.2},
        ...(direct?{}:{recommendationAdmission:createOptimStreamRecommendationAdmission('balanced',cap)}),
        onRecommendationPhase:value=>{phase=value},
        ...(shadow?{jointPayoffIntegration:{method:'gauss-hermite',mode:'shadow'}}:{})})
    return {result,phase}
  }
  const old=run(candidates,true),current=run(candidates)
  expect(old.result?.gainPerSecond).toBeGreaterThan(0)
  expect(current.phase?.firstAdmissibleDiscovery?.evaluated).toBeGreaterThan(0)
  expect(current.phase?.marginalValuation).toBeUndefined()
  const direct=run(candidates,false,true)
  expect(direct.phase?.firstAdmissibleDiscovery).toBeDefined()
  expect(direct.phase?.recommendationStability?.measuredUtility).toBeUndefined()
  expect(direct.phase?.phase).toBe('quality-discovery')
  expect(direct.result?.point).toEqual(current.result?.point)
  expect(direct.result?.gainPerSecond??0).toBeCloseTo(current.result?.gainPerSecond??0,12)
  const exhaustive=candidates.map(point=>run([point]).result)
  const best=Math.max(0,...exhaustive.map(choice=>choice?.gainPerSecond??0))
  expect(current.result?.gainPerSecond??0).toBeCloseTo(best,12)
  const payoff=current.result?.prediction?.qualityDiscoveryAcquisition?.jointPayoffShadow
  const retainedKey='["nvenc_av1","win-d3d11-10de-2c05","p1",37,10,"lookahead-off"]'
  expect(old.result&&candidateEncodingKey(old.result.point)).toBe(retainedKey)
  expect(candidates).toContainEqual(current.result?.point)
  expect(current.phase?.firstAdmissibleDiscovery).toEqual({evaluated:7,boundedNumericalOmissions:0,unpriced:0})
  expect(current.result?.gainPerSecond).toBeUndefined()
  if(best>0){
    expect(payoff?.replayInputs?.baselinePoints).toEqual([])
    expect(payoff?.replayInputs?.mode).toBe('acquisition')
    expect(payoff?.replayInputs?.primaryQualityGate).toEqual({vmafMean:95,vmafP5:92})
    expect(payoff?.integrationMethod??'gauss-hermite').toBe('gauss-hermite')
  }else expect(current.result?.gainPerSecond).toBeUndefined()
  // Non-vacuous arithmetic witness: same deterministic numerical draws
  // of two retained BSG sample outcomes, considered separately rather than
  // a native comparison across the different historical sample panels.
  const identity=Array.from({length:5},(_,i)=>Array.from({length:5},(_,j)=>Number(i===j)))
  const marginal=recommendations.prepareJointQualityDiscovery([],{
    correlation:identity.slice(0,3).map(row=>row.slice(0,3))})
  const priced=(key:string,mean:number,p5:number,logRate:number,primaryMean:number,primaryP5:number)=>{
    const channels=[mean,p5,logRate,primaryMean,primaryP5].map(mean=>({mean,sd:0}))
    const upper=marginal.expectedGain(channels[0],channels[1],channels[2])!
    const gate=recommendations.evaluateJointPosteriorHypervolumePayoff({
      baselinePoints:[],candidateKey:key,channels,
      axes:['mean','p5','log-rate','primary-mean','primary-p5'],primaryQualityGate:{vmafMean:95,vmafP5:92},
      correlation:identity,objective:'quality-discovery'})!
    expect(upper).toBeGreaterThan(0)
    expect(gate.expectedRawGain).toBeLessThanOrEqual(upper+Number.EPSILON*16)
    return {upper,gated:gate.expectedRawGain}
  }
  const positive=priced('retained-search95-admissible-tuning',.9716,.9481,Math.log(147369.29/157965.16),.9644,.9307)
  expect(positive.gated).toBeGreaterThan(0)
  expect(positive.gated).toBeCloseTo(positive.upper,12)
  const masked=priced('retained-search98-low-primary',.9418029897777778,.89058511,Math.log(147013.62/cap),.914839883,.82954144)
  expect(masked.gated).toBe(0)
  // Compare the actual decisions, not independent multipliers or final labels.
  expect({point:current.result?.point,gain:current.result?.gainPerSecond})
    .not.toEqual({point:old.result?.point,gain:old.result?.gainPerSecond})
})

// Compact actual retained weighted source observations, not synthetic outcomes.
// The first 24 and 39 chronological parents share the same initial frozen slots.
const retainedBsgBoundaryData = [
  ["nvenc_av1","p1",31.5,10,302560,3.0000009,87.91020256666668,79.227952,1.2091939999999999,1559.8524000000016,5378.350699999997,9.0000027,87.91020256666667,79.227952,1.209194,100853.30307734241,0.5199506440148074,91.58370641111112,86.681966,null,7,"302ccf6c7ee48a1c178d7c1fc99c0f23b8b3ae3a16fd8e964801492be9580df3",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[29.30340085555555,95.97006752222221],"p5":[0,80.866338]},"structural":{"mean":[30.52790213703704,97.1945688037037],"p5":[0,87.541376]},"sampleBytesPerPlannedSecond":{"lower":33617.77777777778,"upper":null}}],
  ["nvenc_av1","p1",31.5,8,309564,3.0000009,85.09351706666665,74.250776,4.550427711111112,1522.9141,5231.759199999999,9.0000027,85.09351706666665,74.250776,4.550427711111112,103187.9690436093,0.507637881041969,88.42330319999999,80.935322,null,10,"963487341b62938a247e4bfd4305e60c1ee378849563b3dd0005065d24195dcb",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[28.364505688888887,95.03117235555554],"p5":[0,75.677408]},"structural":{"mean":[29.47443439999999,96.14110106666665],"p5":[0,82.697681]},"sampleBytesPerPlannedSecond":{"lower":34396,"upper":null}}],
  ["nvenc_h265","p1",25.5,8,433272,3.0000009,87.27525113333334,77.349729,3.7822882333333343,1438.3536999999997,5205.463300000005,9.0000027,87.27525113333333,77.349729,3.7822882333333334,144423.95667281302,0.47945108949800647,89.81328994444442,82.575049,null,13,"967303edded587fb3024f53659aba9b376e8d697a497543f8dcb6fced16be61a",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[29.091750377777778,95.75841704444443],"p5":[0,79.324499]},"structural":{"mean":[29.937763314814813,96.60442998148147],"p5":[0,84.786957]},"sampleBytesPerPlannedSecond":{"lower":48141.333333333336,"upper":null}}],
  ["nvenc_h265","p1",25.5,10,427836,3.0000009,89.85916624444444,79.530279,1.070033655555556,1506.961800000001,5308.245600000006,9.0000027,89.85916624444444,79.530279,1.0700336555555556,142611.95721641285,0.5023204493038655,92.92043096666666,84.804833,null,16,"c7adaabde703de4c5a578d7f8e33d992d5852ca45978a820f67caee32361551d",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[29.953055414814816,96.61972208148147],"p5":[0,84.218321]},"structural":{"mean":[30.97347698888889,97.64014365555555],"p5":[0,89.352429]},"sampleBytesPerPlannedSecond":{"lower":47537.333333333336,"upper":null}}],
  ["x265","medium",26,8,186125,3.0000009,78.51233091111114,67.055373,3.8049152222222213,1166.0240999999733,5848.267200000017,9.0000027,78.5123309111111,67.055373,3.804915222222223,62041.648054172256,0.38867458339761607,82.20494397777777,74.219641,null,22,"d07218000a604281946fbfb4df9cfec00676c648b47c5adb6103bc4364fee9d0",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[26.170776970370365,92.83744363703703],"p5":[0,70.63764]},"structural":{"mean":[27.40164799259259,94.06831465925924],"p5":[0,77.391499]},"sampleBytesPerPlannedSecond":{"lower":20680.555555555555,"upper":null}}],
  ["nvenc_av1","p2",63,8,32616,3.0000009,27.40158915555556,0.616384,3.0736388555555556,1545.631699999998,5267.3288000000175,9.0000027,27.401589155555556,0.616384,3.073638855555555,10871.99673840098,0.5152104121035423,32.99194476666666,2.818299,null,26,"2b303b60177158b846077501910b6091435abc005134c62f3d2edb67d113594f",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[9.13386305185185,75.8005297185185],"p5":[0,12.118736]},"structural":{"mean":[10.997314922222222,77.66398158888887],"p5":[0,16.370025]},"sampleBytesPerPlannedSecond":{"lower":3624,"upper":null}}],
  ["nvenc_av1","p2",63,10,32670,3.0000009,28.642955888888896,1.826459,0.9480214777777778,1643.6454999999842,5431.578700000013,9.0000027,28.64295588888889,1.826459,0.9480214777777779,10889.99673300098,0.5478816689688274,34.81200129999999,5.430264,null,30,"ce6293679820f419aec228008982ead79a2cf66749a81f3c39b9a5d79420ded9",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[9.547651962962963,76.21431862962962],"p5":[0,13.70954]},"structural":{"mean":[11.604000433333333,78.2706671],"p5":[0,17.317318]},"sampleBytesPerPlannedSecond":{"lower":3630,"upper":null}}],
  ["nvenc_av1","p3",63,8,32298,3.0000009,27.54209798888889,0.78656,3.2444168222222225,1563.2713999999978,5343.420000000013,9.0000027,27.542097988888884,0.78656,3.2444168222222216,10765.996770200969,0.5210903103395729,33.093601522222215,4.244012,null,34,"8d16cdc5166f99b96c1659a3b8bbef875422c0659a9d3a22f89876ae900cfefb",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[9.180699329629629,75.84736599629629],"p5":[0,11.554094]},"structural":{"mean":[11.031200507407405,77.69786717407406],"p5":[0,15.792693]},"sampleBytesPerPlannedSecond":{"lower":3588.6666666666665,"upper":null}}],
  ["nvenc_av1","p4",63,8,32595,3.0000009,28.723149488888893,3.453744,3.3384844111111116,1604.5922999999602,5443.9418000000005,9.0000027,28.72314948888888,3.453744,3.3384844111111107,10864.996740500977,0.5348639395408049,34.152556755555565,4.491951,null,38,"63af68732886447e7e73f42f8523aaa38ce52c58196f34514b8fc9daa2b7319e",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[9.57438316296296,76.24104982962962],"p5":[0,13.310143]},"structural":{"mean":[11.384185585185186,78.05085225185184],"p5":[0,16.976957]},"sampleBytesPerPlannedSecond":{"lower":3621.6666666666665,"upper":null}}],
  ["nvenc_av1","p5",63,8,32669,3.0000009,28.32369032222222,1.518902,3.2861201666666666,1587.735799999995,5346.227599999984,9.0000027,28.32369032222222,1.518902,3.2861201666666666,10889.663399767647,0.5292451078931326,33.7116408,4.658852,null,42,"15bb4943993aef166d3d8838c7ecf55967cfbeabfc92500c485cd9a622e8b95a",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[9.441230107407407,76.10789677407406],"p5":[0,12.441775]},"structural":{"mean":[11.2372136,77.90388026666666],"p5":[0,16.751308]},"sampleBytesPerPlannedSecond":{"lower":3629.8888888888887,"upper":null}}],
  ["nvenc_av1","p6",63,8,32519,3.0000009,28.38879977777778,0.249152,3.391413544444444,1572.514600000024,5345.5113999999885,9.0000027,28.388799777777777,0.249152,3.391413544444444,10839.663414767643,0.5241713760819285,33.90088848888889,4.194758,null,46,"1f22edef460afb4e5d42afc218876597c94f79c564ef07f64f46544efb8f4c48",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[9.462933259259259,76.12959992592592],"p5":[0,13.097979]},"structural":{"mean":[11.300296162962962,77.96696282962962],"p5":[0,16.422299]},"sampleBytesPerPlannedSecond":{"lower":3613.222222222222,"upper":null}}],
  ["nvenc_av1","p7",63,8,32122,3.0000009,28.445988666666672,3.061032,3.3739129444444447,1566.1094000000157,5322.909100000019,9.0000027,28.445988666666665,3.061032,3.3739129444444433,10707.330121134297,0.5220363100557789,33.81734038888888,4.160732,null,50,"81d4dbe143c9c932980175aee093f3b8291adcb047cfdff10e9936fcf3931653",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[9.481996222222222,76.14866288888888],"p5":[0,12.968724]},"structural":{"mean":[11.272446796296295,77.93911346296295],"p5":[0,16.326585]},"sampleBytesPerPlannedSecond":{"lower":3569.1111111111113,"upper":null}}],
  ["nvenc_av1","p7",63,10,32437,3.0000009,29.167700022222228,1.579827,1.0005177888888888,1568.1019999999844,5377.47570000001,9.0000027,29.16770002222222,1.579827,1.0005177888888888,10812.330089634306,0.5227005098565085,35.48400371111111,5.723314,null,54,"4a4131e96f0d8667a7c6410e6301b7616a10de8e4807589f92afcf501f239367",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[9.722566674074073,76.38923334074073],"p5":[0,14.412117]},"structural":{"mean":[11.828001237037036,78.49466790370369],"p5":[0,18.402341]},"sampleBytesPerPlannedSecond":{"lower":3604.1111111111113,"upper":null}}],
  ["nvenc_av1","p3",63,10,32417,3.0000009,28.51874127777778,2.068409,0.9423990222222224,1788.0040000000154,6379.842000000004,9.0000027,28.518741277777778,2.068409,0.942399022222222,10805.663424967639,0.5960011545329921,34.73686608888889,4.680642,null,58,"f5d92e550fdf17b86e1e057b56479b22e86bbb382011f98f1c93f36e8dfc7e4d",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[9.506247092592591,76.17291375925925],"p5":[0,13.420251]},"structural":{"mean":[11.578955362962962,78.24562202962962],"p5":[0,17.299041]},"sampleBytesPerPlannedSecond":{"lower":3601.8888888888887,"upper":null}}],
  ["nvenc_av1","p5",61.5,10,36009,3.0000009,33.417366744444436,5.509914,1.0044049888888888,1801.010500000004,5862.748399999982,9.0000027,33.41736674444444,5.509914,1.0044049888888888,12002.99639910108,0.6003366532323386,39.410391999999995,7.849003,null,62,"853af75fb87f7b71ea45540c9c942f01d081adf44e19f4966a16a1a148341152",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[11.139122248148148,77.8057889148148],"p5":[0,18.158652]},"structural":{"mean":[13.136797333333334,79.80346399999999],"p5":[0,21.812169]},"sampleBytesPerPlannedSecond":{"lower":4001,"upper":null}}],
  ["nvenc_av1","p6",55,10,55137,3.0000009,51.00862419999998,35.065116,1.064423922222222,1834.4774000000325,6064.7886,9.0000027,51.00862419999999,35.065116,1.0644239222222223,18378.994486301654,0.6114922832189925,57.417736966666666,37.510327,null,66,"bee5915e5d0844bf9752af67e38a59db593bb414f9d183ee516e6b30e7ab8593",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[17.002874733333332,83.66954139999999],"p5":[0,38.597182]},"structural":{"mean":[19.139245655555552,85.80591232222221],"p5":[0,45.95408]},"sampleBytesPerPlannedSecond":{"lower":6126.333333333333,"upper":null}}],
  ["nvenc_av1","p4",27.5,10,418556,3.0000009,91.4067526111111,82.433842,1.2393699888888892,1975.142199999973,6431.004099999991,9.0000027,91.4067526111111,82.433842,1.239369988888889,139518.62481107924,0.6583805358191636,94.1671032,88.93414,null,70,"531102ac62392ee76b0bf88dd8c0b45e82cebf28e4eac5bf0e5da532a7043e40",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[30.468917537037036,97.1355842037037],"p5":[0,84.863825]},"structural":{"mean":[31.3890344,98.05570106666666],"p5":[0,90.414788]},"sampleBytesPerPlannedSecond":{"lower":46506.22222222222,"upper":null}}],
  ["nvenc_av1","p1",63,8,31951,3.0000009,24.5383533,0,3.211479444444444,1880.9159999999974,6350.87030000001,9.0000027,24.538353299999997,0,3.2114794444444437,10650.330138234292,0.6269718119084556,29.949116999999998,0,null,74,"83568a3dd18f0bdad11717c09d9f4c46a462624aa7cc43d0596fd264e078d79a",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[8.179451099999998,74.84611776666665],"p5":[0,10.800605]},"structural":{"mean":[9.983039,76.64970566666666],"p5":[0,14.641009]},"sampleBytesPerPlannedSecond":{"lower":3550.1111111111113,"upper":null}}],
  ["nvenc_av1","p1",23.5,8,613642,3.0000009,90.59099576666665,80.058403,4.584477266666666,1888.3292000000074,6234.284699999989,9.0000027,90.59099576666665,80.058403,4.584477266666667,204547.27196915174,0.6294428778338058,92.65630506666665,85.227136,null,78,"9768c2d7f56378cd94516a1c52330cb0bef32ea8734caf72c68b5c7fd628431b",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[30.196998588888885,96.86366525555555],"p5":[0,82.730926]},"structural":{"mean":[30.885435022222218,97.55210168888888],"p5":[0,86.668664]},"sampleBytesPerPlannedSecond":{"lower":68182.44444444444,"upper":null}}],
  ["nvenc_av1","p6",21.5,10,719437,3.0000009,94.59191345555556,87.612634,1.2264758111111114,1811.5368000000017,6446.095700000005,9.0000027,94.59191345555557,87.612634,1.2264758111111111,239812.26138965492,0.6038454188463749,96.07418525555556,91.605318,null,82,"27f7296d0a074536d5603cb96519b4a579dccd81d6a06582efee70714d1dd98f",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[31.53063781851852,98.19730448518519],"p5":[0,89.828948]},"structural":{"mean":[32.02472841851852,98.69139508518518],"p5":[0,92.649338]},"sampleBytesPerPlannedSecond":{"lower":79937.44444444444,"upper":null}}],
  ["nvenc_av1","p4",18.5,10,929485,3.0000009,95.55874421111112,89.343595,1.2043791666666668,1664.127300000022,6112.347899999993,9.0000027,95.5587442111111,89.343595,1.2043791666666666,309828.24038486124,0.5547089335873272,96.63069594444443,92.148534,null,86,"6a9e3c98d94139332edc4874f61dae0e79f2849c914d0ed0aba5856398876e97",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[31.852914737037036,98.5195814037037],"p5":[0,91.329149]},"structural":{"mean":[32.21023198148148,98.87689864814814],"p5":[0,93.194264]},"sampleBytesPerPlannedSecond":{"lower":103276.11111111111,"upper":null}}],
  ["nvenc_av1","p6",16,10,1139676,3.0000009,96.24752767777778,90.730354,1.1951327888888887,1595.8470999999845,5563.391200000013,9.0000027,96.24752767777778,90.730354,1.195132788888889,379891.8860324342,0.5319488737486661,97.04258920000001,92.647354,null,90,"d55d96081c78eb552add42a48167fed1277e47fe26bb35b9d989fb263ac1e5fd",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[32.082509225925925,98.74917589259258],"p5":[0,92.353117]},"structural":{"mean":[32.34752973333333,99.01419639999999],"p5":[0,93.610626]},"sampleBytesPerPlannedSecond":{"lower":126630.66666666667,"upper":null}}],
  ["nvenc_h265","p1",49,8,37413,3.0000009,35.20112816666666,9.205003,2.8348720777777783,1474.524199999927,5183.256200000003,9.0000027,35.20112816666666,9.205003,2.834872077777777,12470.996258701123,0.4915079192142666,40.77693599999999,14.601327,null,94,"84893ab5f6cabaed1f1338f1d7410a92e0f7cadd0680b1e983d5bfbe443310ad",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[11.733709388888888,78.40037605555554],"p5":[0,18.016588]},"structural":{"mean":[13.592311999999996,80.25897866666665],"p5":[0,22.660177]},"sampleBytesPerPlannedSecond":{"lower":4157,"upper":null}}],
  ["nvenc_h265","p1",19,8,918986,3.0000009,92.72838181111112,84.87489,3.8041167555555533,1544.1071999999695,5589.512800000026,9.0000027,92.72838181111109,84.87489,3.8041167555555555,306328.57476809423,0.5147022455893162,93.83343589999998,87.658634,null,98,"67d6c7244dfa0b8d3b4a2b6093f82d3d9bb05280470cc4636270173e281e8584",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[30.909460603703696,97.57612727037035],"p5":[0,86.947843]},"structural":{"mean":[31.277811966666654,97.94447863333332],"p5":[0,88.978107]},"sampleBytesPerPlannedSecond":{"lower":102109.55555555556,"upper":null}}],
  ["nvenc_av1","p6",12,10,1601132,3.0000009,97.14800229999999,92.430091,1.186686855555556,1672.2471999999834,5798.228400000022,9.0000027,97.1480023,92.430091,1.1866868555555554,533710.5065535147,0.557415566108658,97.51341651111109,93.314958,null,102,"4de9db71af9becb4c6ca3d51228519b99b49ca9fbdf0928e83feabea5f88c089",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[32.38266743333333,99.04933409999998],"p5":[0,93.789773]},"structural":{"mean":[32.50447217037037,99.17113883703703],"p5":[0,94.172365]},"sampleBytesPerPlannedSecond":{"lower":177903.55555555556,"upper":null}}],
  ["nvenc_av1","p6",13,10,1484725,3.0000009,96.9665191,92.579873,1.1784970555555554,1601.27919999999,5610.11950000003,9.0000027,96.96651910000001,92.579873,1.1784970555555554,494908.1848608779,0.533759573205458,97.4043917222222,93.024372,null,106,"9823992ea2500157e04e5134b49dadd7cf75e7fcd2f0ed5da2c79fce0a536115",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[32.32217303333333,98.98883969999999],"p5":[0,93.445374]},"structural":{"mean":[32.46813057407407,99.13479724074072],"p5":[0,93.950977]},"sampleBytesPerPlannedSecond":{"lower":164969.44444444444,"upper":null}}],
  ["nvenc_av1","p6",13.5,10,1421964,3.0000009,96.86202425555558,92.22549,1.1864005222222225,1606.2146000000066,5613.166700000002,9.0000027,96.86202425555555,92.22549,1.1864005222222223,473987.8578036427,0.535404706045257,97.34741413333334,92.872406,null,110,"0a33920eae17b9f740cdbb7a07fd00235cafb2ae57f58413fde370d54c50c77f",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[32.28734141851852,98.95400808518518],"p5":[0,93.320141]},"structural":{"mean":[32.44913804444445,99.11580471111111],"p5":[0,93.886108]},"sampleBytesPerPlannedSecond":{"lower":157996,"upper":null}}],
  ["nvenc_av1","p6",12.5,10,1539108,3.0000009,97.07278749999999,92.503893,1.186304755555556,1621.9979000000167,5663.2734000000055,9.0000027,97.0727875,92.503893,1.1863047555555553,513035.8460892462,0.5406658044669309,97.459723,93.001,null,114,"167b9c505da203fe5bfebb4dee7f77f206c1e861cca501d17f9abc0c5e3409f4",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[32.35759583333333,99.02426249999999],"p5":[0,93.469356]},"structural":{"mean":[32.48657433333333,99.15324099999998],"p5":[0,94.166619]},"sampleBytesPerPlannedSecond":{"lower":171012,"upper":null}}],
  ["nvenc_av1","p6",11.5,10,1689153,3.0000009,97.2939582888889,92.931324,1.1860225111111118,1609.0024999999441,5677.995799999975,9.0000027,97.2939582888889,92.931324,1.1860225111111113,563050.8310847507,0.5363340057664464,97.55492738888888,93.277406,null,118,"503bb55337e922c474af3ab5988cf423ce63604a12e89f91178f2bfde97d75dd",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[32.43131942962964,99.0979860962963],"p5":[0,93.821889]},"structural":{"mean":[32.51830912962963,99.18497579629629],"p5":[0,94.270168]},"sampleBytesPerPlannedSecond":{"lower":187683.66666666666,"upper":null}}],
  ["nvenc_av1","p6",11,10,1781180,3.0000009,97.36090517777775,92.976652,1.2141996444444445,1630.1750000000466,5715.3666000000085,9.0000027,97.36090517777777,92.976652,1.2141996444444445,593726.4885487201,0.5433915036492312,97.61092804444444,93.25199,null,122,"2449154e153f167c97516ff867610010bab3384871a1cffdbed022dcd065a362",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[32.453635059259256,99.12030172592591],"p5":[0,94.183427]},"structural":{"mean":[32.53697601481481,99.20364268148147],"p5":[0,94.221616]},"sampleBytesPerPlannedSecond":{"lower":197908.88888888888,"upper":null}}],
  ["nvenc_av1","p6",10.5,10,1819309,3.0000009,97.41595477777777,92.980082,1.2138907777777779,1605.572600000014,5625.803899999999,9.0000027,97.41595477777778,92.980082,1.2138907777777779,606436.1514024879,0.5351907061094595,97.63316384444445,93.439448,null,126,"f8e9c7c48d33e56daa885633710388bf95ab74a9dcbe7a2b6386b3c8a2961ae9",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[32.47198492592593,99.1386515925926],"p5":[0,94.211072]},"structural":{"mean":[32.54438794814815,99.2110546148148],"p5":[0,94.360512]},"sampleBytesPerPlannedSecond":{"lower":202145.44444444444,"upper":null}}],
  ["nvenc_av1","p6",10,10,1915965,3.0000009,97.4713272,92.628081,1.3586721999999998,1603.341400000034,5648.669400000013,9.0000027,97.4713272,92.628081,1.3586721999999998,638654.8084035575,0.5344469729992528,97.67353068888892,93.403616,null,130,"c0fe6cef2076d360b26d3466250ee67016004049f92d6af4f2f8421608f469e7",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[32.4904424,99.15710906666666],"p5":[0,94.317587]},"structural":{"mean":[32.557843562962965,99.22451022962963],"p5":[0,94.537198]},"sampleBytesPerPlannedSecond":{"lower":212885,"upper":null}}],
  ["nvenc_av1","p6",9.5,10,1967185,3.0000009,97.51156849999994,92.628081,1.3576439999999996,1603.5800000000163,5740.954000000027,9.0000027,97.5115685,92.628081,1.357644,655728.1366148924,0.5345265063087202,97.70415066666666,93.469461,null,134,"39490b1e9d1fcee4cc665ec261985b1a549addd4a495c345305e6fb3a92e7967",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[32.503856166666665,99.17052283333332],"p5":[0,94.444578]},"structural":{"mean":[32.568050222222226,99.23471688888888],"p5":[0,94.593391]},"sampleBytesPerPlannedSecond":{"lower":218576.11111111112,"upper":null}}],
  ["nvenc_av1","p2",57.5,8,49560,3.0000009,43.24361066666666,26.576582,3.6375955222222225,1640.4956000000238,5533.317800000019,9.0000027,43.24361066666667,26.576582,3.6375955222222216,16519.995044001487,0.5468317026171639,49.15770769999999,28.618458,"lookahead-level-0+b-refs-middle",138,"839e090bc94edcc44f18527ab095f8474080517fc67b27f18f6be8d5781fa3a9",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[14.41453688888889,81.08120355555555],"p5":[0,33.692723]},"structural":{"mean":[16.385902566666662,83.05256923333332],"p5":[0,37.580412]},"sampleBytesPerPlannedSecond":{"lower":5506.666666666667,"upper":null}}],
  ["nvenc_av1","p6",9,10,2067420,3.0000009,97.60656851111115,92.724561,1.3572644555555557,1637.3443000000552,5845.542100000021,9.0000027,97.60656851111112,92.724561,1.3572644555555557,689139.7932580621,0.5457812695989709,97.73618322222221,93.368664,null,142,"78f8df05d88f455c596cd136cdba620150a9236aec334637821051b630d1b285",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[32.53552283703704,99.20218950370369],"p5":[0,94.499512]},"structural":{"mean":[32.57872774074074,99.24539440740739],"p5":[0,94.63099]},"sampleBytesPerPlannedSecond":{"lower":229713.33333333334,"upper":null}}],
  ["nvenc_av1","p6",14,10,1349848,3.0000009,96.7475865,91.852418,1.1959772444444445,1608.0939000000362,5455.776600000041,9.0000027,96.7475865,91.852418,1.1959772444444443,449949.1983485739,0.5360311391906704,97.29830122222222,92.863888,null,146,"8c4feb371dcf1a38119a3bb17deb737c9a2bba2e3c8d4c7cb2adc7d4633d0a35",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[32.2491955,98.91586216666666],"p5":[0,92.916705]},"structural":{"mean":[32.43276707407407,99.09943374074072],"p5":[0,93.96997]},"sampleBytesPerPlannedSecond":{"lower":149983.11111111112,"upper":null}}],
  ["nvenc_h265","p1",11,10,1636511,3.0000009,96.68627946666666,91.064026,2.5212387222222223,1467.0909000000684,5319.196400000015,9.0000027,96.68627946666666,91.064026,2.521238722222223,545503.5030156157,0.4890301532909768,97.49538328888887,93.119507,null,150,"8d3ea6f2c232bd2d52fcb1179f215c44d0f58f52b897caa101f5ed9a88233e17",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[32.228759822222216,98.89542648888887],"p5":[0,92.619143]},"structural":{"mean":[32.49846109629629,99.16512776296295],"p5":[0,94.104018]},"sampleBytesPerPlannedSecond":{"lower":181834.55555555556,"upper":null}}],
  ["nvenc_av1","p6",8.5,10,2122148,3.0000009,97.63662866666667,92.867612,1.3566178222222227,1580.9005999999936,5543.086400000029,9.0000027,97.63662866666665,92.867612,1.3566178222222223,707382.4544519304,0.526966708576652,97.7566564,93.535485,null,154,"910d5f8dd178b9ad7acfac7b53a90b9018439c9191c1fc2d00cbee400f497064",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[32.54554288888889,99.21220955555555],"p5":[0,94.609994]},"structural":{"mean":[32.58555213333334,99.2522188],"p5":[0,94.692268]},"sampleBytesPerPlannedSecond":{"lower":235794.22222222222,"upper":null}}],
  ["nvenc_av1","p6",8,10,2314036,3.0000009,97.74560824444445,93.014665,1.3610444555555552,1546.507399999944,5482.381599999964,9.0000027,97.74560824444443,93.014665,1.3610444555555552,771345.1019298028,0.5155023120159544,97.80980929999998,93.636836,null,158,"86c1c2657e14fc98895b958cfccde69613ee235397527d9e9ad88ad3003e1d31",{"target":"declared-finite-panel-planned-duration","status":"bounded","statisticalCoverage":false,"populationSlots":9,"observedSlots":3,"populationSeconds":9,"observedSeconds":3,"primary":{"mean":[32.58186941481481,99.24853608148146],"p5":[0,94.913261]},"structural":{"mean":[32.60326976666666,99.26993643333333],"p5":[0,94.822533]},"sampleBytesPerPlannedSecond":{"lower":257115.11111111112,"upper":null}}],
] as const
const retainedBsgMetricBasis = {"model":"vmaf_v1.0.16_3d0h","viewingGeometry":{"version":1,"displayWidth":1920,"displayHeight":1080,"width":1920,"height":1080,"sourceWidth":704,"sourceHeight":396,"sarNumerator":1,"sarDenominator":1,"transform":"active-picture-fit"},"cambiContract":"encoded-side-v1","domain":"sdr","vmafMaximum":100,"qualityContract":"uncalibrated","colorEvidence":"inferred","rangeEvidence":"unknown"} as const
const retainedBsgBindings = [{"sourceKey":"f9f81a4218f7aad70c41ea5cb540951f2553ec0d1089eb7b813fc30d05d5c854","preparationIdentity":"c10131e71d7976550316e696cb26352526236842ea87ab26fde0023d714f1e34","slot":2,"startSeconds":25.030000000000005,"durationSeconds":1,"referenceFrames":30,"sampledDurationSeconds":1.0000003},{"sourceKey":"f9f81a4218f7aad70c41ea5cb540951f2553ec0d1089eb7b813fc30d05d5c854","preparationIdentity":"ce65f513f54ac81b81e8aa1f8b8a31376104abc3db22775eddb432fbf74ea83d","slot":5,"startSeconds":143.12249999999887,"durationSeconds":1,"referenceFrames":30,"sampledDurationSeconds":1.0000003},{"sourceKey":"f9f81a4218f7aad70c41ea5cb540951f2553ec0d1089eb7b813fc30d05d5c854","preparationIdentity":"37ea6501d935414ecb64add04942de9df7deb4c30f6893336f6c2d2235f2e49f","slot":7,"startSeconds":227.17999999999952,"durationSeconds":1,"referenceFrames":30,"sampledDurationSeconds":1.0000003}] as const
const retainedBsgFrozenPlan = {"identity":"57a9e3b018bccb64e307e9437642998351c092bf14aab912226998165205a42a","sourceKey":"f9f81a4218f7aad70c41ea5cb540951f2553ec0d1089eb7b813fc30d05d5c854","strata":[{"medoid":4,"members":[2,3,4],"selected":2,"inclusionProbability":0.3333333333333333,"revealOrder":[2,4,3]},{"medoid":6,"members":[5,6,8],"selected":5,"inclusionProbability":0.3333333333333333,"revealOrder":[5,6,8]},{"medoid":1,"members":[0,1,7],"selected":7,"inclusionProbability":0.3333333333333333,"revealOrder":[7,0,1]}],"candidateWindows":[{"startSeconds":7.0099999999991285,"durationSeconds":1},{"startSeconds":16.019999999999566,"durationSeconds":1},{"startSeconds":25.030000000000005,"durationSeconds":1},{"startSeconds":73.06,"durationSeconds":1},{"startSeconds":124.09749999999956,"durationSeconds":1},{"startSeconds":143.12249999999887,"durationSeconds":1},{"startSeconds":218.1699999999991,"durationSeconds":1},{"startSeconds":227.17999999999952,"durationSeconds":1},{"startSeconds":236.18999999999997,"durationSeconds":1}]} as const
const retainedBsgStrictTimings = [
  [1,"nvenc_av1","p1",31.5,8,null,2,1763.8526000000002,1.0000003],
  [2,"nvenc_av1","p1",31.5,10,null,2,1726.2644999999993,1.0000003],
  [3,"nvenc_h265","p1",25.5,8,null,2,1765.6325000000015,1.0000003],
  [4,"nvenc_h265","p1",25.5,10,null,2,1776.1835000000028,1.0000003],
  [5,"nvenc_av1","p1",31.5,10,null,5,1869.8162999999986,1.0000003],
  [6,"nvenc_av1","p1",31.5,10,null,7,1782.2698999999993,1.0000003],
  [8,"nvenc_av1","p1",31.5,8,null,5,1761.8974999999991,1.0000003],
  [9,"nvenc_av1","p1",31.5,8,null,7,1706.0090999999993,1.0000003],
  [11,"nvenc_h265","p1",25.5,8,null,5,1725.8502000000008,1.0000003],
  [12,"nvenc_h265","p1",25.5,8,null,7,1713.9806000000026,1.0000003],
  [14,"nvenc_h265","p1",25.5,10,null,5,1747.0066000000006,1.0000003],
  [15,"nvenc_h265","p1",25.5,10,null,7,1785.0555000000022,1.0000003],
  [17,"x265","medium",26,8,null,2,1766.165200000003,1.0000003],
  [18,"libaom_av1","0",63,8,null,2,16065.755600000004,1.0000003],
  [19,"svt_av1","-1",63,8,null,2,31912.3445,1.0000003],
  [20,"x265","medium",26,8,null,5,2482.0376000000106,1.0000003],
  [21,"x265","medium",26,8,null,7,1600.064400000003,1.0000003],
  [23,"nvenc_av1","p2",63,8,null,2,1737.448700000008,1.0000003],
  [24,"nvenc_av1","p2",63,8,null,5,1745.4679999999935,1.0000003],
  [25,"nvenc_av1","p2",63,8,null,7,1744.498500000016,1.0000003],
  [27,"nvenc_av1","p2",63,10,null,2,1826.3924999999872,1.0000003],
  [28,"nvenc_av1","p2",63,10,null,5,1804.239200000011,1.0000003],
  [29,"nvenc_av1","p2",63,10,null,7,1753.1337000000058,1.0000003],
  [31,"nvenc_av1","p3",63,8,null,2,1746.9668999999994,1.0000003],
  [32,"nvenc_av1","p3",63,8,null,5,1767.1790000000037,1.0000003],
  [33,"nvenc_av1","p3",63,8,null,7,1790.6816999999864,1.0000003],
  [35,"nvenc_av1","p4",63,8,null,2,1760.7482000000018,1.0000003],
  [36,"nvenc_av1","p4",63,8,null,5,1852.68789999999,1.0000003],
  [37,"nvenc_av1","p4",63,8,null,7,1783.876500000013,1.0000003],
  [39,"nvenc_av1","p5",63,8,null,2,1767.0007000000041,1.0000003],
  [40,"nvenc_av1","p5",63,8,null,5,1792.6002000000153,1.0000003],
  [41,"nvenc_av1","p5",63,8,null,7,1742.234300000011,1.0000003],
  [43,"nvenc_av1","p6",63,8,null,2,1805.9055999999982,1.0000003],
  [44,"nvenc_av1","p6",63,8,null,5,1760.3771000000124,1.0000003],
  [45,"nvenc_av1","p6",63,8,null,7,1745.7108000000007,1.0000003],
  [47,"nvenc_av1","p7",63,8,null,2,1789.7774000000209,1.0000003],
  [48,"nvenc_av1","p7",63,8,null,5,1738.6861999999965,1.0000003],
  [49,"nvenc_av1","p7",63,8,null,7,1755.7103999999817,1.0000003],
  [51,"nvenc_av1","p7",63,10,null,2,1759.8928000000014,1.0000003],
  [52,"nvenc_av1","p7",63,10,null,5,1771.9391999999934,1.0000003],
  [53,"nvenc_av1","p7",63,10,null,7,1805.1065999999992,1.0000003],
  [55,"nvenc_av1","p3",63,10,null,2,1791.5346000000136,1.0000003],
  [56,"nvenc_av1","p3",63,10,null,5,2034.4777999999933,1.0000003],
  [57,"nvenc_av1","p3",63,10,null,7,2501.567800000019,1.0000003],
  [59,"nvenc_av1","p5",61.5,10,null,2,2034.4800000000105,1.0000003],
  [60,"nvenc_av1","p5",61.5,10,null,5,1784.6773000000103,1.0000003],
  [61,"nvenc_av1","p5",61.5,10,null,7,1997.4423000000243,1.0000003],
  [63,"nvenc_av1","p6",55,10,null,2,2099.3747999999905,1.0000003],
  [64,"nvenc_av1","p6",55,10,null,5,1978.0542000000132,1.0000003],
  [65,"nvenc_av1","p6",55,10,null,7,1936.0297000000137,1.0000003],
  [67,"nvenc_av1","p4",27.5,10,null,2,2056.388899999991,1.0000003],
  [68,"nvenc_av1","p4",27.5,10,null,5,2354.4305999999924,1.0000003],
  [69,"nvenc_av1","p4",27.5,10,null,7,1977.5609000000113,1.0000003],
  [71,"nvenc_av1","p1",63,8,null,2,2053.3973000000115,1.0000003],
  [72,"nvenc_av1","p1",63,8,null,5,2051.4167000000016,1.0000003],
  [73,"nvenc_av1","p1",63,8,null,7,2201.580799999996,1.0000003],
  [75,"nvenc_av1","p1",23.5,8,null,2,2021.9449000000022,1.0000003],
  [76,"nvenc_av1","p1",23.5,8,null,5,2177.743600000016,1.0000003],
  [77,"nvenc_av1","p1",23.5,8,null,7,1987.2980999999854,1.0000003],
  [79,"nvenc_av1","p6",21.5,10,null,2,2105.815200000012,1.0000003],
  [80,"nvenc_av1","p6",21.5,10,null,5,2036.6255999999994,1.0000003],
  [81,"nvenc_av1","p6",21.5,10,null,7,2249.5576,1.0000003],
  [83,"nvenc_av1","p4",18.5,10,null,2,1972.205799999996,1.0000003],
  [84,"nvenc_av1","p4",18.5,10,null,5,2135.885099999985,1.0000003],
  [85,"nvenc_av1","p4",18.5,10,null,7,1956.7846000000136,1.0000003],
  [87,"nvenc_av1","p6",16,10,null,2,1974.6106000000145,1.0000003],
  [88,"nvenc_av1","p6",16,10,null,5,1791.7646999999997,1.0000003],
  [89,"nvenc_av1","p6",16,10,null,7,1747.7805999999982,1.0000003],
  [91,"nvenc_h265","p1",49,8,null,2,1713.109199999948,1.0000003],
  [92,"nvenc_h265","p1",49,8,null,5,1724.5767999999807,1.0000003],
  [93,"nvenc_h265","p1",49,8,null,7,1712.2910000000265,1.0000003],
  [95,"nvenc_h265","p1",19,8,null,2,1838.302800000005,1.0000003],
  [96,"nvenc_h265","p1",19,8,null,5,1866.4102999999886,1.0000003],
  [97,"nvenc_h265","p1",19,8,null,7,1843.5663000000059,1.0000003],
  [99,"nvenc_av1","p6",12,10,null,2,2015.3036999999895,1.0000003],
  [100,"nvenc_av1","p6",12,10,null,5,1867.8078000000096,1.0000003],
  [101,"nvenc_av1","p6",12,10,null,7,1872.70769999997,1.0000003],
  [103,"nvenc_av1","p6",13,10,null,2,1869.4342000000179,1.0000003],
  [104,"nvenc_av1","p6",13,10,null,5,1854.2659000000567,1.0000003],
  [105,"nvenc_av1","p6",13,10,null,7,1840.1076999999932,1.0000003],
  [107,"nvenc_av1","p6",13.5,10,null,2,1887.084600000002,1.0000003],
  [108,"nvenc_av1","p6",13.5,10,null,5,1875.802800000005,1.0000003],
  [109,"nvenc_av1","p6",13.5,10,null,7,1803.1142999999574,1.0000003],
  [111,"nvenc_av1","p6",12.5,10,null,2,1867.5308000000077,1.0000003],
  [112,"nvenc_av1","p6",12.5,10,null,5,1881.675499999954,1.0000003],
  [113,"nvenc_av1","p6",12.5,10,null,7,1872.4113999999827,1.0000003],
  [115,"nvenc_av1","p6",11.5,10,null,2,1954.1428000000305,1.0000003],
  [116,"nvenc_av1","p6",11.5,10,null,5,1844.9570999999996,1.0000003],
  [117,"nvenc_av1","p6",11.5,10,null,7,1832.2496999999858,1.0000003],
  [119,"nvenc_av1","p6",11,10,null,2,1905.3793999999762,1.0000003],
  [120,"nvenc_av1","p6",11,10,null,5,1867.4584000000032,1.0000003],
  [121,"nvenc_av1","p6",11,10,null,7,1893.279600000009,1.0000003],
  [123,"nvenc_av1","p6",10.5,10,null,2,1907.345399999991,1.0000003],
  [124,"nvenc_av1","p6",10.5,10,null,5,1835.6689000000479,1.0000003],
  [125,"nvenc_av1","p6",10.5,10,null,7,1841.4340000000084,1.0000003],
  [127,"nvenc_av1","p6",10,10,null,2,1881.952900000033,1.0000003],
  [128,"nvenc_av1","p6",10,10,null,5,1860.2764000000316,1.0000003],
  [129,"nvenc_av1","p6",10,10,null,7,1864.1990000000224,1.0000003],
  [131,"nvenc_av1","p6",9.5,10,null,2,1989.8856000000378,1.0000003],
  [132,"nvenc_av1","p6",9.5,10,null,5,1896.466400000034,1.0000003],
  [133,"nvenc_av1","p6",9.5,10,null,7,1812.3963000000222,1.0000003],
  [135,"nvenc_av1","p2",57.5,8,"lookahead-level-0+b-refs-middle",2,1827.393299999996,1.0000003],
  [136,"nvenc_av1","p2",57.5,8,"lookahead-level-0+b-refs-middle",5,1742.973399999959,1.0000003],
  [137,"nvenc_av1","p2",57.5,8,"lookahead-level-0+b-refs-middle",7,1914.054599999974,1.0000003],
  [139,"nvenc_av1","p6",9,10,null,2,1996.618599999987,1.0000003],
  [140,"nvenc_av1","p6",9,10,null,5,1881.9977999999537,1.0000003],
  [141,"nvenc_av1","p6",9,10,null,7,1921.1181000000215,1.0000003],
  [143,"nvenc_av1","p6",14,10,null,2,1934.319599999988,1.0000003],
  [144,"nvenc_av1","p6",14,10,null,5,1788.6050999999861,1.0000003],
  [145,"nvenc_av1","p6",14,10,null,7,1693.8561000000336,1.0000003],
  [147,"nvenc_h265","p1",11,10,null,2,1754.4288000000524,1.0000003],
  [148,"nvenc_h265","p1",11,10,null,5,1815.4508999999962,1.0000003],
  [149,"nvenc_h265","p1",11,10,null,7,1716.5694999999832,1.0000003],
  [151,"nvenc_av1","p6",8.5,10,null,2,1851.1143000000156,1.0000003],
  [152,"nvenc_av1","p6",8.5,10,null,5,1863.2637000000104,1.0000003],
  [153,"nvenc_av1","p6",8.5,10,null,7,1775.0080999999773,1.0000003],
  [155,"nvenc_av1","p6",8,10,null,2,1878.330799999996,1.0000003],
  [156,"nvenc_av1","p6",8,10,null,5,1773.9236999999848,1.0000003],
  [157,"nvenc_av1","p6",8,10,null,7,1785.9780000000028,1.0000003],
] as const

// Exact strict raw-score vectors for only the ten retained bracket endpoints; parent seq, frozen order 2/5/7.
const retainedBsgStrictSamples:Record<number,[number,number,number,number,number,number[],number[],number[]][]>= {
  10:[
    [158553,1.0000003,498.77410000000054,99.28105666666669,3.5761245333333345,[90.044594,81.132733,83.641397,85.759045,92.116805,93.017289,83.069199,82.961932,93.948458,91.857839,93.834299,82.317711,82.426884,86.18221,84.53592,85.712673,73.317494,73.249917,86.535437,77.57298,77.329826,90.91022,93.137626,93.799495,79.097355,79.240496,87.984184,91.907058,91.262836,87.417905],[1.811948,2.5919,2.688723,2.391136,2.516902,2.575313,2.494036,2.810776,2.8381,2.801082,3.111243,3.430047,3.283613,3.667468,4.374147,4.723675,5.717616,5.866015,6.133411,5.814449,6.046049,5.850359,5.800587,5.837614,4.851246,4.789662,4.983048,3.903897,5.532318,5.310649],[91.491914,83.623111,85.631592,87.185964,93.141725,94.124105,84.983687,84.926948,95.100527,92.882042,95.339591,84.77961,84.831745,89.648783,89.063361,90.879876,78.660479,78.699715,91.004241,82.878387,82.697681,95.79872,97.971301,97.585731,84.578521,84.552263,93.64635,96.735664,95.88827,92.99075]],
    [108183,1.0000003,516.0041999999994,99.82130223333334,0.9382473333333334,[85.365489,85.18108,84.639231,82.231239,82.47829,86.544609,94.713371,94.27331,89.905574,89.883867,90.815217,89.857163,92.985996,89.646349,90.761014,89.751503,89.60653,89.387372,92.804463,90.570313,90.349001,90.251225,90.318247,89.65576,91.800939,89.20407,89.170884,90.805461,90.077545,91.779671],[4.856952,5.148147,5.447675,5.415605,5.444645,5.423712,0.711574,0.725337,0.748209,0.734965,0.732184,0.694229,0.589033,0.669829,0.664701,0.651892,0.639938,0.622903,0.603967,0.664623,0.706868,0.725819,0.753237,0.731303,0.729006,0.831639,0.818628,0.814768,0.803311,0.768848],[87.346962,87.303976,86.479709,84.400948,84.537707,88.213513,95.915618,95.616713,91.653628,91.666699,92.407117,91.327184,94.263904,91.481044,92.368068,91.740885,91.499346,90.997257,94.581931,92.4188,92.270757,92.15395,92.074893,91.708185,93.626045,91.356245,91.378882,92.717364,92.108715,93.690921]],
    [42828,1.0000003,508.1358,97.0843362,6.123635966666667,[85.411208,85.292129,83.502149,82.509617,83.327485,84.797285,84.722558,85.00321,84.832255,85.153299,83.41399,83.308696,87.713859,86.385738,88.615083,75.677408,75.348625,74.308092,73.378318,74.200732,75.337829,75.788352,74.343151,74.660846,74.352585,74.250776,74.366954,77.129716,74.681376,76.466615],[8.601198,8.64658,8.675958,8.35403,8.451229,8.404787,8.278509,8.320192,8.582942,8.446604,8.559222,8.604183,8.636049,8.178946,8.6301,6.761203,7.076034,7.347361,7.739911,7.791894,7.228788,6.995775,7.367461,7.421482,7.490287,7.207287,7.238072,6.845546,7.268764,6.967524],[87.775964,87.540405,86.035281,85.012216,85.927354,87.402421,87.312311,86.843185,86.896229,87.379151,85.744221,85.666503,89.471882,88.305355,90.606537,83.253614,83.137623,81.940505,80.451199,81.14943,82.098133,82.362708,81.401,81.95445,81.624083,80.931374,80.935322,83.335774,82.000226,82.973212]]
  ],
  13:[
    [203474,1.0000003,485.6830999999984,99.28105666666669,3.5761245333333345,[96.925249,87.183464,87.830328,90.412376,95.123421,97.51729,84.034684,85.384243,96.708221,97.171755,97.197286,83.938451,85.808993,91.982446,87.114754,85.976194,73.695156,75.614784,86.519901,74.470444,76.905152,87.660981,90.420945,89.887517,77.349729,79.982068,89.743061,87.613778,87.5736,83.965214],[1.570388,2.104947,2.079603,2.233315,2.202199,2.329386,2.363183,2.35839,2.561105,2.362678,2.229813,2.395463,2.433787,2.901774,3.412019,4.403794,4.931042,4.655564,4.910749,5.091795,4.853525,4.145665,4.256209,4.586669,3.612863,4.000868,4.19941,3.566351,4.817696,4.628994],[97.363379,88.949927,89.172672,92.130208,95.899225,98.663163,85.172723,86.521332,97.705419,97.892661,98.264635,85.393019,87.082889,93.971638,90.14075,90.312441,78.855065,80.074582,90.738686,78.77064,81.333091,92.313874,94.599776,94.238469,82.575049,84.786957,93.958151,92.66193,92.592027,88.445276]],
    [152249,1.0000003,475.7511999999988,99.82130223333334,0.9382473333333334,[87.516074,87.804589,88.620023,86.765237,87.764241,88.696822,94.716912,94.658443,91.19188,92.700313,93.037692,92.808065,93.007603,92.237194,91.57253,90.083216,91.009911,91.699443,91.405622,91.872995,90.574738,91.646894,91.960271,91.620283,91.232809,90.257863,90.951561,91.146299,91.34017,91.477939],[3.984657,4.188634,3.954701,4.090433,4.213778,4.211436,0.657048,0.688147,0.61022,0.638427,0.587902,0.52943,0.516679,0.570218,0.541753,0.508452,0.507797,0.496604,0.502033,0.53228,0.509926,0.501168,0.488691,0.499864,0.533186,0.542958,0.558971,0.554491,0.590465,0.626866],[88.373525,88.728949,89.372233,87.816771,88.799667,89.129317,95.595761,95.52752,92.974306,94.279836,94.188902,94.072714,94.23545,93.982493,93.266548,91.82256,92.601383,93.449106,93.077956,93.36225,91.956742,92.97977,93.128277,93.206325,92.790281,91.962154,92.688223,92.783868,92.953838,93.206862]],
    [77549,1.0000003,476.9194000000025,97.0843362,6.123635966666667,[87.024717,87.057337,86.744803,85.789295,85.728097,86.660466,87.257531,87.703458,88.557862,88.927105,86.629507,87.724075,89.601908,89.323564,89.537755,83.706658,83.602935,81.647473,81.538195,80.260454,78.124676,79.324499,79.769157,79.052985,78.481445,78.147241,79.035392,78.310807,78.569644,77.844444],[7.825803,7.843993,7.742674,7.730415,7.42237,7.302473,7.285046,7.333876,7.39333,7.346046,7.248198,7.368736,7.409004,7.390484,7.086687,6.86219,6.981805,6.611524,6.188003,5.94826,5.845169,5.967514,5.57458,5.643833,5.458838,5.356284,5.721402,5.587983,5.287962,5.505],[88.656131,88.664121,88.245804,87.565854,87.705515,88.11134,88.556883,89.462229,90.001444,90.259072,88.047713,89.1014,90.453663,90.860664,90.525506,87.158077,87.12657,86.084046,86.228066,85.2203,83.697057,84.344036,85.174007,85.085983,84.593261,83.224868,84.277571,83.893252,84.26749,83.710931]]
  ],
  16:[
    [205554,1.0000003,496.79659999999785,99.28105666666669,3.5761245333333345,[98.593104,88.443409,89.091534,91.414498,96.521481,98.921906,85.766655,86.883691,98.064311,98.372913,97.688008,85.363475,87.465221,94.42696,91.04032,88.765875,76.854639,79.530279,89.55376,76.605014,79.396363,90.592272,92.423502,93.165616,78.768001,82.732221,91.52004,90.190629,91.750359,86.792408],[0.554863,0.628339,0.561501,0.547647,0.518261,0.557306,0.614887,0.602213,0.652268,0.680432,0.744475,0.730668,0.694834,0.627156,0.988511,1.319616,1.510059,1.554618,1.69232,1.813481,1.812534,1.757211,1.836936,1.535636,1.464293,1.42333,1.559387,1.127865,1.521471,1.556938],[100,90.184746,90.783076,93.289343,97.922284,100,87.473574,88.630432,99.789543,100,100,88.097477,89.883696,97.059191,94.530372,94.023496,81.750009,84.180099,94.418971,82.544132,84.804833,96.133269,97.920626,97.672183,84.259324,87.835258,97.050318,95.638501,96.569664,92.564823]],
    [149764,1.0000003,491.95850000000064,99.82130223333334,0.9382473333333334,[90.568892,90.733022,91.708222,90.37281,91.674236,91.962267,95.166043,95.376043,92.304631,93.954779,93.784978,93.645435,93.38685,92.428335,91.928563,91.040873,91.885684,92.082171,92.027554,92.505517,91.486527,92.39705,92.211522,91.862443,91.808935,91.055802,92.271392,92.088636,92.330103,92.008286],[0.530417,0.525434,0.521507,0.560123,0.550975,0.523967,0.122443,0.121081,0.097318,0.090701,0.0829,0.071812,0.067851,0.082708,0.072338,0.083106,0.085734,0.084733,0.083241,0.073328,0.067096,0.069547,0.066684,0.068961,0.053645,0.05869,0.063495,0.066345,0.075954,0.074761],[92.993576,93.185536,93.715423,92.506763,93.474818,93.748538,96.221018,96.317542,93.933975,95.320073,95.162191,94.828959,94.82189,94.305733,93.996698,92.767708,93.472218,93.840392,93.681475,93.806632,92.838863,93.758226,93.420708,93.579654,93.272302,92.877498,93.661385,93.984262,93.982466,93.725021]],
    [72518,1.0000003,518.2067000000025,97.0843362,6.123635966666667,[91.612348,91.594275,90.722659,90.317047,90.209007,90.900371,91.384435,92.132031,92.646053,92.714442,90.692083,92.196203,93.853927,94.142626,94.176992,87.086268,87.156899,85.557597,86.458904,85.335093,83.477384,84.668834,84.251189,84.218321,82.439635,81.367413,82.863922,83.111896,82.569966,82.711077],[2.387295,2.395358,2.413194,2.427519,2.348522,2.319537,2.429876,2.438803,2.324679,2.250532,2.366828,1.536928,2.060089,2.240669,2.368953,2.954723,2.945757,2.238901,1.629126,1.461641,1.393763,1.341878,1.268659,1.247744,1.286702,1.240218,1.238043,1.189375,1.138866,1.1329],[93.803704,93.798707,92.918098,92.79218,92.432126,92.886568,93.40044,94.094729,94.498308,94.633865,92.514396,93.478692,95.488066,95.883942,96.18792,91.632095,91.742481,91.394111,91.567412,91.300894,88.987313,89.651197,90.45253,89.957071,89.752399,88.072195,89.352429,89.630296,89.311082,89.012758]]
  ],
  66:[
    [27295,1.0000003,647.7496000000101,99.28105666666669,3.5761245333333345,[37.099644,35.065116,35.20679,36.617478,47.539945,50.402179,34.436617,35.654641,51.061477,48.99225,48.706738,36.943732,37.108703,38.597182,34.917465,40.401046,28.4606,29.650337,44.235284,40.548441,41.287679,60.457241,63.210551,65.380541,42.285742,41.696645,36.982001,54.41173,50.340636,37.899838],[0.202802,0.286165,0.27476,0.304853,0.29698,0.342988,0.235516,0.401826,0.378502,0.489465,0.47912,0.511074,0.412896,0.557028,0.982405,0.793035,1.131165,1.190186,1.288391,1.860278,1.908655,1.774826,1.680128,1.516134,1.464329,1.421113,1.319317,0.936644,1.153869,1.123009],[39.01693,37.510327,37.243862,38.406339,49.374396,53.125565,37.148943,38.336097,53.268122,51.636028,51.128811,41.262972,41.619238,43.501212,40.508405,46.68351,35.897696,36.78561,51.424092,48.852146,49.49482,67.219847,69.969392,71.976379,48.752698,48.181094,43.903121,61.379101,56.795173,45.95408]],
    [19025,1.0000003,589.104800000001,99.82130223333334,0.9382473333333334,[46.509931,47.633604,44.871689,47.089829,46.34641,52.30263,65.81384,65.56089,58.673883,58.500796,57.791229,56.20706,59.501394,54.29899,54.213601,53.219102,53.310031,55.342685,57.897557,55.679002,53.662702,54.205859,55.188894,55.638203,56.643314,55.576609,55.461176,55.200116,54.807849,57.392297],[0.853116,0.874613,0.921169,0.899142,0.902537,0.884907,0.12042,0.121075,0.12093,0.12444,0.12915,0.128,0.127262,0.116292,0.105187,0.11443,0.109586,0.108528,0.114956,0.131672,0.138283,0.136183,0.127328,0.123847,0.117692,0.122599,0.12315,0.116312,0.096873,0.119642],[51.731591,52.817102,48.570598,53.308769,52.45459,58.641304,69.951536,69.862131,63.212832,63.038691,61.541395,60.245734,63.966679,58.059137,58.776299,57.735505,57.921313,59.516193,61.80157,59.031466,57.473321,57.967683,59.180769,59.417871,60.70446,58.943958,58.870352,58.798039,58.904347,61.911306]],
    [8817,1.0000003,597.6230000000214,97.0843362,6.123635966666667,[60.259116,60.593776,60.200731,59.08281,60.049432,58.554682,58.504545,62.37771,61.73719,63.609357,58.264128,58.083279,63.257463,63.717358,65.204569,43.577826,45.950819,47.274315,48.712071,48.456815,47.593516,47.261128,51.011546,50.773398,51.323399,52.824946,52.902912,54.110027,53.192321,52.175552],[2.144696,2.324048,2.298646,2.33085,2.339178,2.36997,2.24892,2.469034,2.480234,2.480481,2.528566,2.561639,2.403146,2.661873,2.51356,1.623622,1.694098,1.702671,1.735654,1.649379,1.633449,1.606257,1.681873,1.523285,1.628839,1.655754,1.642851,1.555007,1.68889,1.674903],[66.138575,66.296372,65.636808,64.694232,65.591647,63.871486,63.709827,66.975565,66.924943,68.53845,64.09511,63.966376,67.876163,68.695449,70.492602,59.522389,61.348788,63.161463,63.345673,64.06931,61.050567,60.831381,65.077502,65.524051,65.137707,66.16291,66.298597,67.840876,67.50164,66.507321]]
  ],
  70:[
    [214222,1.0000003,609.1143999999913,99.28105666666669,3.5761245333333345,[96.063235,89.007419,90.716933,91.414706,98.264619,98.619437,88.935973,88.835689,99.727829,98.135959,99.923662,88.263801,88.317425,95.136042,93.668615,95.378036,82.299454,82.31716,94.778334,85.701279,85.685892,97.827238,99.958361,100,85.876901,86.187897,94.851963,99.061907,98.721098,95.745384],[0.556254,0.627925,0.719602,0.72766,0.759759,0.678758,0.681434,0.701147,0.748146,0.834901,0.907905,0.912976,0.883387,0.960743,1.1498,1.323189,1.666765,1.682332,1.922552,2.056928,2.08592,2.003514,1.899233,1.721448,1.616915,1.573789,1.662777,1.08923,1.643502,1.648169],[97.168224,90.441567,92.69824,93.572676,99.540665,100,90.878644,90.759004,100,99.918413,100,90.998852,91.007571,98.191754,97.622437,99.860271,87.600938,87.528816,98.963079,90.414788,90.341814,100,100,100,91.191318,91.316155,99.691046,100,100,100]],
    [145084,1.0000003,844.6532000000007,99.82130223333334,0.9382473333333334,[92.32569,92.335618,92.150207,89.271046,89.247382,93.814983,96.619842,96.056239,93.048332,93.013634,94.117083,93.320817,95.933832,93.062783,93.921359,92.738985,92.574559,93.063609,95.843035,93.41788,93.7636,93.684563,93.923094,93.321577,95.224661,92.945212,92.955585,94.187507,93.74682,95.455255],[0.698531,0.69757,0.784476,0.796383,0.799792,0.818592,0.120746,0.126238,0.117421,0.117082,0.11339,0.107658,0.096536,0.109483,0.113185,0.102215,0.100877,0.10939,0.104575,0.111536,0.107057,0.108954,0.106159,0.106502,0.110607,0.123061,0.122504,0.120095,0.128632,0.120544],[94.435339,94.479926,94.336475,91.931232,91.653191,95.676672,97.388448,97.048975,94.515023,94.566772,95.355667,94.439911,97.042474,94.499973,95.184029,94.176119,94.070073,94.264708,96.927173,94.840919,95.241809,95.133825,95.448033,94.76306,96.706769,94.592001,94.607208,95.791948,95.076975,96.682737]],
    [59250,1.0000003,521.374599999981,97.0843362,6.123635966666667,[91.936427,91.808497,90.143593,89.654527,90.197101,91.468906,91.544488,91.463053,92.579224,91.616243,90.427975,90.330589,94.296474,93.253851,95.303901,85.246758,84.881585,83.911717,83.622586,84.343232,84.065141,84.296081,82.467711,83.153456,81.641909,82.431325,82.433842,84.863825,82.937087,85.779594],[2.752889,2.778676,2.808409,2.811436,2.828591,2.845966,2.810602,2.830113,2.80281,2.80285,2.822488,2.865176,2.882586,2.80186,2.906564,1.658464,1.688863,1.727019,1.72758,1.713029,1.548348,1.519309,1.518987,1.702192,1.715924,1.592948,1.601027,1.549246,1.645944,1.536952],[94.113292,93.966512,92.380572,91.989565,92.540416,93.511042,93.55333,93.604702,94.648817,93.733462,92.506134,92.420985,95.869026,95.180579,96.935758,90.493567,90.461651,90.144078,89.673597,90.527712,89.898469,89.930814,88.93414,89.719604,88.936929,88.665063,88.745826,90.719367,89.993162,90.657381]]
  ],
  78:[
    [301332,1.0000003,614.4449000000022,99.28105666666669,3.5761245333333345,[98.266421,89.999359,92.127092,92.361445,99.161172,99.281874,90.090803,89.913899,100,98.597597,100,89.204156,89.402336,96.217232,92.609439,95.702296,82.77357,82.730926,94.183371,84.501799,84.320588,97.067092,98.271318,99.375651,84.857994,85.050312,93.812227,99.119986,98.033402,95.849371],[2.072239,2.46222,2.95812,2.728139,2.790045,2.838841,2.76715,2.841374,3.064592,3.195288,3.171311,3.575328,3.445683,4.164368,4.514372,5.07943,5.867599,5.775802,6.274216,6.51767,6.511622,6.447618,5.752117,5.745765,4.880179,4.833068,5.240686,3.576863,5.752467,5.194177],[99.093215,91.183588,93.638341,93.599202,100,100,91.034681,90.839394,100,99.777388,100,90.902762,90.98099,98.83457,95.485289,99.085993,86.388158,86.207733,97.41121,87.664428,87.506205,100,100,100,88.759164,88.916708,98.031675,100,100,99.587616]],
    [208446,1.0000003,620.3058000000019,99.82130223333334,0.9382473333333334,[90.29591,90.128193,90.800371,88.287005,88.001592,91.828644,96.803553,96.280121,93.850714,93.742627,94.908161,94.515379,96.919906,93.719404,94.70713,93.787302,93.618896,93.98056,96.315349,94.356279,94.315294,94.149397,95.199696,94.025792,96.126563,94.371186,94.485536,95.293331,93.933786,95.997502],[4.909526,5.056641,5.624985,5.337642,5.364199,5.277192,0.792391,0.786012,0.750825,0.755628,0.663972,0.620849,0.536626,0.586796,0.55999,0.564668,0.550598,0.586865,0.503466,0.592426,0.574182,0.595494,0.615635,0.611213,0.602887,0.670698,0.659021,0.642167,0.665876,0.620359],[91.294091,91.256232,92.077876,89.883782,89.579694,92.367572,97.346951,96.969388,94.872372,94.882558,95.707773,95.350498,97.541061,95.288172,95.842355,94.985391,94.701974,95.116556,97.14033,95.250278,95.388057,95.165905,96.200034,95.150522,96.610191,95.057474,95.237151,96.197304,94.90282,96.854364]],
    [103864,1.0000003,653.5785000000033,97.0843362,6.123635966666667,[88.970852,88.789368,87.348189,86.851547,87.276853,87.938553,88.038171,88.401025,89.490336,88.687192,87.915845,87.817363,91.316441,90.516419,92.438174,82.739699,82.502156,82.164419,80.058403,80.772679,81.095844,81.421488,79.886951,80.490513,78.041866,79.484257,79.27219,82.829644,80.4689,82.536375],[8.417324,8.466776,8.562032,8.249624,8.426288,8.358281,8.364641,8.338709,8.554165,8.624726,8.511043,8.51743,8.287581,8.35114,8.365727,7.327794,7.386283,7.395088,7.685371,7.238451,7.073152,6.977956,7.421346,7.400877,7.568114,7.329307,7.44656,6.824468,7.34193,7.073592],[90.217069,90.121893,89.016329,88.732814,89.370277,89.79787,89.813801,89.674568,90.898422,90.186207,89.16432,89.057343,92.384479,91.683708,93.327157,87.841813,87.754405,86.598132,85.411062,85.680737,85.227136,85.399152,85.011428,85.250272,84.305267,84.500776,84.341437,86.862857,85.621025,86.668664]]
  ],
  82:[
    [361727,1.0000003,513.7476000000024,99.28105666666669,3.5761245333333345,[100,93.136672,95.0904,95.641798,100,100,93.617754,93.462154,100,100,100,92.657424,92.731643,100,98.19626,100,88.930371,88.796867,100,90.672586,90.377378,100,100,100,90.821651,91.12385,99.63311,100,100,100],[0.637973,0.724733,0.851284,0.841892,0.846652,0.791314,0.730238,0.763775,0.880439,0.964833,1.0039,1.026625,0.998547,1.074215,1.187902,1.325027,1.768153,1.774841,2.002109,2.101541,2.137599,2.041333,1.705313,1.63495,1.464977,1.429942,1.615412,0.958328,1.53699,1.604584],[100,94.54188,96.719051,97.003988,100,100,94.819114,94.67807,100,100,100,94.363408,94.38894,100,100,100,92.0456,91.932555,100,93.298378,93.014083,100,100,100,93.9202,94.109598,100,100,100,100]],
    [237927,1.0000003,661.7823999999964,99.82130223333334,0.9382473333333334,[95.138064,94.965953,95.720734,93.087072,93.213409,96.939222,98.009907,97.318405,95.549055,95.325569,96.818697,96.337784,98.041792,95.836045,96.592455,95.392179,95.365199,95.610167,97.591829,95.900873,96.08773,95.852788,96.796218,96.073932,97.481695,95.897726,95.924336,97.017885,95.841985,97.666469],[0.576539,0.618877,0.754627,0.770907,0.76888,0.728779,0.148561,0.149268,0.118092,0.118884,0.107293,0.091641,0.085003,0.102563,0.093545,0.096697,0.091756,0.098076,0.086809,0.089464,0.08979,0.092176,0.100717,0.096136,0.094174,0.119744,0.119775,0.122487,0.126111,0.107851],[96.299539,96.25645,97.178973,94.805461,94.875473,97.892019,98.304416,97.892644,96.41854,96.276693,97.575521,97.373005,98.588814,97.003481,97.362547,96.45909,96.4918,96.676931,98.389504,96.842335,96.715878,96.525515,97.415343,96.880894,98.006258,96.788489,96.82677,97.874764,96.771376,98.112578]],
    [119783,1.0000003,636.0068000000028,97.0843362,6.123635966666667,[93.754271,93.570017,92.203907,91.776166,92.541742,93.638847,93.752185,93.444183,95.168097,94.377812,93.449996,93.280813,96.556667,95.564495,97.460992,90.718991,90.120903,89.690191,87.618042,88.359466,88.710364,88.958108,87.274541,87.617273,86.156306,85.977772,85.940958,89.862432,87.612634,89.828948],[2.646862,2.694241,2.738464,2.819746,2.811221,2.733617,2.705039,2.774505,2.803822,2.936085,2.769101,2.812923,2.703996,2.816581,2.823627,1.739446,1.781815,1.63608,1.717869,1.631493,1.412858,1.376618,1.609027,1.549584,1.702259,1.552144,1.587365,1.395688,1.518027,1.392077],[95.332083,95.161123,94.100782,93.808491,94.445026,95.190998,95.283128,94.999213,96.683769,95.920902,94.706789,94.565343,97.362789,96.957384,98.389931,92.735397,92.700739,92.581159,91.634937,92.570296,91.835129,91.866901,91.605318,91.584981,91.053525,90.374066,90.359891,92.649338,91.786092,92.715187]]
  ],
  86:[
    [465767,1.0000003,550.8311000000103,99.28105666666669,3.5761245333333345,[100,95.464921,97.691784,97.67266,100,100,94.816945,94.621868,100,100,100,93.987745,94.276649,100,100,100,90.750396,90.329559,100,91.849862,91.403323,100,100,100,92.079772,92.477791,100,100,100,100],[0.64542,0.706846,0.810326,0.836751,0.833131,0.776435,0.776799,0.803953,0.896779,1.006522,1.052826,0.956911,0.932363,1.056439,1.145954,1.286457,1.733815,1.749807,1.982635,2.149134,2.217615,1.968851,1.692719,1.561095,1.388962,1.371112,1.441637,0.894927,1.5035,1.501585],[100,96.41844,99.147151,98.799549,100,100,95.734692,95.58641,100,100,100,95.387728,95.544048,100,100,100,93.171175,92.923256,100,93.887471,93.566928,100,100,100,94.374131,94.599927,100,100,100,100]],
    [298414,1.0000003,572.3614999999991,99.82130223333334,0.9382473333333334,[96.062583,95.748427,97.063697,94.461278,94.518848,97.620214,98.483379,97.704649,96.156808,96.022625,97.452639,97.341084,98.627271,96.603138,97.098727,96.064546,96.034033,96.348599,98.341501,97.036119,96.60866,96.46349,97.248965,96.979811,98.285714,96.693574,96.878212,97.229048,97.039171,98.442612],[0.538124,0.574462,0.688894,0.694065,0.694812,0.655632,0.165924,0.163142,0.122587,0.121324,0.111125,0.110002,0.085551,0.098624,0.100111,0.110481,0.110238,0.102034,0.081828,0.079848,0.079434,0.083709,0.075968,0.081798,0.077994,0.103175,0.102138,0.105477,0.107403,0.100462],[96.895148,96.773803,98.164962,95.986226,95.960745,98.277231,98.57881,98.191414,96.927651,96.880791,98.078309,97.869828,98.963827,97.581184,97.996676,96.78995,96.797183,97.342489,98.702514,97.806278,97.245905,97.134526,97.995349,97.601867,98.607144,97.31106,97.42512,97.972381,97.639675,98.662637]],
    [165304,1.0000003,540.9347000000125,97.0843362,6.123635966666667,[94.778179,94.561004,93.750089,93.674862,93.853757,94.567881,94.729564,94.617075,96.198232,95.24081,94.176917,93.944341,97.552066,96.23798,98.064204,92.441101,91.788696,91.7323,89.343595,90.210414,90.478391,90.791077,89.214009,89.461685,87.220675,87.641121,87.533213,91.329149,89.804443,91.267452],[2.524899,2.586734,2.741836,2.667578,2.696615,2.671045,2.627459,2.804036,2.78944,2.853537,2.75689,2.755091,2.696146,2.937831,2.851641,1.746313,1.811188,1.704338,1.730545,1.600744,1.398077,1.376865,1.618297,1.595417,1.735054,1.530914,1.546846,1.243972,1.44608,1.341025],[95.831194,95.65448,94.956562,95.129898,95.278302,95.646977,95.74312,96.073714,97.21452,96.75567,95.106174,94.886317,98.129828,97.379298,98.672822,93.27616,93.194264,93.330731,92.25773,93.320156,92.027874,92.148534,92.356551,92.402396,91.537255,91.237334,91.188126,93.145188,92.581165,92.998706]]
  ],
  98:[
    [411787,1.0000003,498.5112000000081,99.28105666666669,3.5761245333333345,[100,95.044222,95.040006,97.278986,100,100,91.378358,91.545183,100,100,100,89.905257,91.087794,97.860014,95.771501,94.039371,83.10885,84.258304,93.846551,82.374033,84.515417,95.158601,96.526186,97.174846,84.87489,87.224233,96.550246,96.548989,96.099166,94.736601],[1.688684,2.114544,2.10527,2.225739,2.226626,2.102345,2.340988,2.298541,2.403127,2.493947,2.567686,2.787353,2.910584,3.484293,3.856575,4.757992,5.168686,5.262592,5.260208,5.660186,5.827294,5.659482,4.985548,4.982873,4.179275,4.152707,4.128746,3.088201,5.078576,4.733778],[100,95.556021,95.25984,97.639393,100,100,91.8005,92.289313,100,100,100,90.774676,91.983306,99.741593,98.450703,97.164974,85.91456,86.931767,97.105748,85.855074,87.588926,98.547374,99.195031,100,88.326407,89.719946,99.192435,99.54043,99.050745,98.170269]],
    [315080,1.0000003,525.9378000000142,99.82130223333334,0.9382473333333334,[92.825485,92.876239,93.725313,91.251899,92.432961,93.553225,97.615896,97.583461,95.526183,96.529675,97.105947,97.090166,96.800395,96.247106,96.311497,94.973661,95.439639,96.169499,96.033606,95.789555,95.08319,95.629243,96.208099,95.697512,96.162547,95.421575,95.593668,95.730019,95.690442,95.715371],[3.369812,3.570888,3.575807,3.657736,3.753606,3.759486,0.823285,0.827772,0.658167,0.655184,0.563773,0.551604,0.526583,0.524837,0.534385,0.504833,0.513054,0.483575,0.455716,0.485044,0.476916,0.477323,0.466343,0.491808,0.496052,0.49519,0.505868,0.505239,0.546068,0.554761],[92.285573,92.367827,93.277857,91.386742,92.421449,93.13525,97.773376,97.772033,96.210404,96.847831,97.359707,97.620313,97.077586,96.990314,96.809876,95.62075,96.100342,96.737936,96.709372,96.223065,95.572462,95.841311,96.670634,96.297502,96.420162,96.161342,96.128207,96.476728,96.259215,96.292502]],
    [192119,1.0000003,519.6581999999471,97.0843362,6.123635966666667,[91.157373,91.051699,90.593389,90.385868,89.731688,89.982697,90.469685,91.419592,91.835762,92.182987,89.903607,90.371596,92.736718,92.514463,93.395202,88.877941,88.899982,88.341245,87.705252,87.196012,85.775191,86.174568,87.301598,86.947843,86.250377,85.619649,86.045022,85.821803,86.140547,85.964328],[7.429875,7.514515,7.545764,7.571891,7.632568,7.673871,7.72105,7.551013,7.491638,7.49291,7.526468,7.636183,7.425473,7.583473,7.446092,7.028311,7.071969,6.795345,6.244245,5.874035,5.592283,5.648199,5.078751,5.004563,5.026047,4.81827,4.906069,4.900632,4.759325,5.036519],[91.249406,91.212434,91.055464,90.960193,90.519784,90.692548,90.949769,91.712212,92.162616,92.604893,90.407378,90.744369,92.734006,92.860763,93.524663,90.162549,90.263362,90.09334,89.751485,89.423813,87.658634,88.078791,89.006388,88.978107,88.369851,87.73172,88.072005,88.28965,88.71197,88.380369]]
  ],
  150:[
    [615561,1.0000003,490.22060000000056,99.28105666666669,3.5761245333333345,[100,98.177769,98.783574,100,100,100,95.143513,95.540618,100,100,100,94.21792,94.69442,100,100,100,89.508985,90.747798,100,89.239159,91.440411,100,100,100,91.033652,93.293563,100,100,100,99.967855],[0.745647,0.702647,0.641364,0.542177,0.576241,0.592391,0.580623,0.637881,0.643102,0.824795,0.802907,1.223847,1.214766,1.235794,1.367129,1.449956,1.627055,1.714767,1.808176,2.158691,2.25308,2.434912,2.423561,2.705625,2.267591,2.323291,2.25905,1.698191,3.296934,3.018996],[100,98.722175,99.341881,100,100,100,96.108499,96.403255,100,100,100,95.57709,95.897554,100,100,100,92.239089,93.332041,100,91.93233,93.76664,100,100,100,93.846743,95.292996,100,100,100,100]],
    [608807,1.0000003,491.9582000000519,99.82130223333334,0.9382473333333334,[95.725432,96.162821,98.371109,96.64533,97.069538,98.557879,99.0252,98.970714,98.289804,98.704153,99.620998,99.770171,99.643961,99.392861,99.036325,97.883163,98.197363,99.10374,99.325026,99.172168,98.256008,98.584628,99.231926,99.053066,99.046834,98.440111,98.605763,99.129734,99.249625,99.056084],[0.782146,0.846964,0.88269,1.009,1.038501,1.087165,0.854068,0.86815,0.599572,0.6374,0.481257,0.460113,0.38889,0.407765,0.424006,0.401748,0.399554,0.355174,0.339369,0.355033,0.360733,0.363858,0.3634,0.376549,0.363233,0.362586,0.374754,0.346159,0.349686,0.347393],[96.628637,96.911309,98.897042,97.355896,97.608796,98.916529,99.007063,98.994098,98.568546,98.813865,99.687287,99.775265,99.565831,99.427968,99.301123,98.183803,98.383266,99.355879,99.345049,99.353932,98.50637,98.668384,99.166617,99.146954,99.028223,98.431992,98.577139,99.182974,99.221432,99.127451]],
    [412143,1.0000003,484.9121000000159,97.0843362,6.123635966666667,[95.685247,95.591647,95.25951,95.071069,94.793032,94.764533,94.986042,96.056078,96.600737,96.727779,94.666446,95.02196,96.909738,96.781384,97.003091,92.581927,92.456859,92.655476,92.835455,92.572089,91.064026,91.767661,92.864709,92.670292,92.464185,91.941968,92.455818,92.619143,92.909077,92.877402],[3.732273,3.922911,4.46009,4.762236,4.976856,4.904644,4.968506,5.026607,5.088134,5.374735,5.412819,5.470611,5.675308,6.241827,6.245771,7.765976,7.887265,7.625543,7.069771,6.697664,6.333245,6.291019,5.718434,5.340483,5.195197,4.784143,4.794545,4.546047,4.306351,4.294371],[96.571655,96.530944,96.713873,96.848035,96.674373,96.435248,96.508621,97.6579,98.150794,98.457588,96.422141,96.563318,98.618633,98.898686,99.066776,94.104018,94.146767,94.705647,95.050671,94.978801,92.756605,93.025038,94.370374,94.250746,93.900047,93.119507,93.244651,93.805266,93.734033,93.674727]]
  ]
}
const retainedBsgGpu='win-d3d11-10de-2c05',retainedBsgCap=157978.4176182708,retainedBsgSourceRate=42742464/245.2
const retainedBsgMiss={logRate:1.564167735849117,p5:.21452716704030506,mean:.14943991780504162,logCambi:0}
function retainedBsgRows(prefix:number){
  return retainedBsgBoundaryData.slice(0,prefix).map(([encoder,preset,quality,measuredBitDepth,outputBytes,sampledDurationSeconds,vmafMean,vmafP5,cambiMean,
    encodingDurationMs,probeMs,estimatedPopulationSeconds,weightedMean,weightedP5,weightedCambi,videoBytesPerSecond,encodeSecondsPerSampleSecond,structuralMean,structuralP5,control,seq,sampleResponseFingerprint,finitePanelBounds])=>({
    point:measured({encoder,preset,quality,measuredBitDepth,...(encoder==='x265'?{}:{gpuId:retainedBsgGpu}),...(control?{measuredEncoderControl:control}:{})},{
      outputBytes,sampledDurationSeconds,vmafMean,vmafP5,cambiMean,encodingDurationMs,incompleteMeasurement:false,
      metricBasis:retainedBsgMetricBasis,sampleResponseFingerprint,
      stratifiedPanelEvidence:{target:'declared-finite-panel',statisticalCoverage:false,estimatedPopulationSeconds,
        vmafMean:weightedMean,vmafP5:weightedP5,cambiMean:weightedCambi,videoBytesPerSecond,encodeSecondsPerSampleSecond,
        structural:{vmafMean:structuralMean,vmafP5:structuralP5},finitePanelBounds}}),
    probeMs,seq
  }))
}
it('validates retained BSG channel revisions lazily across restricted and optional forecasts', () => {
  const allRows=retainedBsgRows(39),early=allRows.slice(0,24)
  const measuredKeys=new Set(allRows.map(row=>candidateEncodingKey(row.point)))
  const available:CandidateEncodingParameters[]=Array.from({length:126},(_,i)=>({
    encoder:'nvenc_av1',gpuId:retainedBsgGpu,preset:'p6',quality:(i+1)/2,measuredBitDepth:10 as const
  })).filter(point=>!measuredKeys.has(candidateEncodingKey(point)))
  const [a,b]=available
  const cold:CandidateEncodingParameters={encoder:'nvenc_h265',gpuId:retainedBsgGpu,preset:'p1',
    quality:10,measuredBitDepth:10}
  expect(measuredKeys.has(candidateEncodingKey(cold))).toBe(false)
  const catalogue=[...allRows.map(row=>row.point),...available,cold]
  const cache=createOptimStreamPosteriorCache()
  const run=(rows:typeof allRows,pending:CandidateEncodingParameters[],posteriorCache=cache,
    basis:'symmetric-filtered'|'primary-reference'='symmetric-filtered')=>{
    const forecasts:import('@main/services/OptimStreamObjective').OptimStreamAdaptiveForecast[]=[]
    const decision=solveOptimStreamProbe(catalogue,pending,rows.map(row=>row.point),rows,retainedBsgCap,
      undefined,false,posteriorCache,[],{history:[],metricModel:'vmaf_v1.0.16_3d0h',
        recommendationQualityBasis:basis,recommendationAcquisition:true,coverageOnly:true,
        primaryQualityGate:{vmafMean:95,vmafP5:92},
        recommendationSource:{sourceRate:retainedBsgSourceRate,retainedRate:retainedBsgSourceRate-retainedBsgCap},
        economics:{sourceDurationSeconds:245.2,observedResiduals:retainedBsgMiss},
        collectForecastMarginals:true,onForecast:forecast=>forecasts.push(forecast)})
    return {decision,forecasts}
  }
  const fresh=(rows:typeof allRows,pending:CandidateEncodingParameters[],
    basis:'symmetric-filtered'|'primary-reference'='symmetric-filtered')=>
    run(rows,pending,createOptimStreamPosteriorCache(),basis)

  expect(run(early,[a,b])).toEqual(fresh(early,[a,b]))
  const aKey=candidateEncodingKey(a),bKey=candidateEncodingKey(b)
  const lane=[...cache.hierarchical.values()].find(value=>value.predictions.has(aKey))!
  expect(lane.predictions.has(bKey)).toBe(true)
  const untouched=lane.predictions.get(bKey)!
  const originalChannels={...untouched.channels},originalRevisions=untouched.revisions
  expect(run(allRows,[a])).toEqual(fresh(allRows,[a]))
  // An evidence reveal must not sweep any unvisited coordinate.
  expect(lane.predictions.get(bKey)).toBe(untouched)
  expect(untouched.channels).toEqual(originalChannels)
  expect(untouched.revisions).toBe(originalRevisions)
  expect(lane.revisions).not.toBe(originalRevisions)
  expect(run(allRows,[b])).toEqual(fresh(allRows,[b]))
  expect(untouched.revisions).toBe(lane.revisions)
  const disabled=run(allRows,[b],cache,'primary-reference')
  expect(disabled).toEqual(fresh(allRows,[b],'primary-reference'))
  expect(disabled.forecasts[0]?.jointMarginals?.primaryMean).toBeUndefined()
  expect(disabled.forecasts[0]?.jointMarginals?.primaryP5).toBeUndefined()
  expect(run(allRows,[b])).toEqual(fresh(allRows,[b]))

  const coldRows=allRows.slice(0,1),observedRows=allRows.slice(0,4)
  expect(run(coldRows,[cold])).toEqual(fresh(coldRows,[cold]))
  const coldLane=[...cache.hierarchical.values()].find(value=>value.cold&&value.predictions.size>0)!
  const unavailable=[...coldLane.predictions.values()][0]
  expect(Object.hasOwn(unavailable.channels,'cost')).toBe(true)
  expect(unavailable.channels.cost).toBeUndefined()
  expect(run(coldRows,[cold])).toEqual(fresh(coldRows,[cold]))
  expect([...coldLane.predictions.values()][0]).toBe(unavailable)
  expect(run(observedRows,[cold])).toEqual(fresh(observedRows,[cold]))
  expect(coldLane.cold).toBe(false)
  expect(coldLane.predictions.has(candidateEncodingKey(cold))).toBe(true)
  expect([...coldLane.predictions.values()]).not.toContain(unavailable)
})

it('keeps retained BSG optimistic coverage misses out of first-admission probability', () => {
  // First 24 actual chronological panels before the observed p6 CQ12
  // over-size dispatch and reconstructed controlled prequential miss.
  const gpuId=retainedBsgGpu,cap=retainedBsgCap,sourceRate=retainedBsgSourceRate
  const rows=retainedBsgRows(24)
  const measuredPoints=rows.map(r=>r.point)
  const domain:CandidateEncodingParameters[]=[...(['p4','p6'] as const).flatMap(preset=>
    Array.from({length:126},(_,i)=>({encoder:'nvenc_av1',gpuId,preset,quality:(i+1)/2,measuredBitDepth:10 as const}))),
    ...Array.from({length:102},(_,i)=>({encoder:'nvenc_h265',gpuId,preset:'p1',quality:(i+1)/2,measuredBitDepth:10 as const}))]
  const x265Domain=[18,26].map(quality=>({encoder:'x265',preset:'medium',quality,measuredBitDepth:8 as const}))
  const catalogue=[...new Map([...measuredPoints,...domain,...x265Domain].map(point=>[candidateEncodingKey(point),point])).values()]
  const attempted=new Set(measuredPoints.map(candidateEncodingKey)), eligible=domain.filter(point=>!attempted.has(candidateEncodingKey(point)))
  const falsePositive=domain.find(point=>point.encoder==='nvenc_av1'&&point.preset==='p6'&&point.quality===12)!
  const miss=retainedBsgMiss
  const run=(observedResiduals:typeof miss)=>{
    let phase:import('@main/services/OptimStreamObjective').OptimStreamRecommendationPhase|undefined
    let target:import('@main/services/OptimStreamObjective').OptimStreamAdaptiveForecast|undefined
    const result=solveOptimStreamProbe(catalogue,eligible,measuredPoints,rows,cap,{remainingMs:300000,enforceDispatchFit:true},false,
      createOptimStreamPosteriorCache({forecastModel:'gp'}),[],{
        history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'symmetric-filtered',recommendationAcquisition:true,
        primaryQualityGate:{vmafMean:95,vmafP5:92},recommendationSource:{sourceRate,retainedRate:sourceRate-cap},
        economics:{sourceDurationSeconds:245.2,observedResiduals},deferRestrictedForecasts:true,
        traceDispatchedForecasts:true,collectForecastMarginals:true,
        onForecast:value=>{if(candidateEncodingKey(value.point)===candidateEncodingKey(falsePositive))target=value},
        onRecommendationPhase:value=>{phase=value}})
    return {result,phase,target}
  }
  const withMiss=run(miss),withoutMiss=run({logRate:0,p5:0,mean:0,logCambi:0})
  expect(withMiss.phase?.phase).toBe('quality-discovery')
  expect(withMiss.phase?.firstAdmissibleDiscovery?.evaluated).toBe(348)
  expect(withMiss.phase?.firstAdmissibleDiscovery?.boundedNumericalOmissions).toBe(0)
  expect(withMiss.result?.gainPerSecond).toBeUndefined()
  expect(withMiss.result?.point).toEqual(withoutMiss.result?.point)
  expect(withMiss.phase!.blocking).toBeGreaterThan(withoutMiss.phase!.blocking)
  const traced=withMiss.result?.prediction?.firstAdmissionForecast
  expect(traced?.globalCoverageResidual).toEqual(miss)
  expect(traced?.pricedChannels).toEqual(traced?.fittedChannels)
  const raw=withMiss.target!.jointMarginals!
  const fitted=[raw.mean!,raw.p5!,raw.logRate,raw.primaryMean!,raw.primaryP5!]
  const covariance=withMiss.phase!.recommendationStability!.jointOutcomeModel!.covariance!.slice(0,5).map(row=>row.slice(0,5))
  const prior=fitted.map((g,i)=>({...g,sd:g.sd+([miss.mean,miss.p5,miss.logRate,0,0][i])/1.6448536269514722}))
  const scope={baselinePoints:[],candidateKey:candidateEncodingKey(falsePositive),axes:['mean','p5','log-rate','primary-mean','primary-p5'],
    primaryQualityGate:{vmafMean:95,vmafP5:92},covariance,rateScale:cap/sourceRate,objective:'quality-discovery' as const}
  expect(Math.exp(raw.logRate.mean)*cap).toBeGreaterThan(3*cap)
  expect(prior[2].sd/raw.logRate.sd).toBeGreaterThan(1000)
  const oldPayoff=recommendations.evaluateJointPosteriorHypervolumePayoff({...scope,channels:prior})
  const corrected=recommendations.evaluateJointPosteriorHypervolumePayoff({...scope,channels:fitted})
  expect(oldPayoff?.expectedRawGain).toBeGreaterThan(0)
  expect(oldPayoff?.feasibleProbability).toBeGreaterThan(0)
  expect(corrected?.expectedRawGain).toBe(0)
  expect(corrected?.feasibleProbability).toBe(0)
  expect(withMiss.phase?.optimalityCertified).toBe(false)
})


it('uses actual matched adjacent BSG size brackets as unresolved coverage without overriding priced actions',()=>{
  const cap=retainedBsgCap,sourceRate=retainedBsgSourceRate,gpuId=retainedBsgGpu
  const slots=retainedBsgBindings.map(b=>b.slot)
  const allRows=retainedBsgRows(39)
  // Actual retained default family legal lattices (0.5 steps) and strict
  // independent software partial observations; no unrelated control domain.
  const domain:CandidateEncodingParameters[]=[
    ...(['p4','p6'] as const).flatMap(preset=>Array.from({length:126},(_,i)=>({encoder:'nvenc_av1',gpuId,preset,quality:(i+1)/2,measuredBitDepth:10 as const}))),
    ...Array.from({length:126},(_,i)=>({encoder:'nvenc_av1',gpuId,preset:'p1',quality:(i+1)/2,measuredBitDepth:8 as const})),
    ...([8,10] as const).flatMap(measuredBitDepth=>Array.from({length:102},(_,i)=>({encoder:'nvenc_h265',gpuId,preset:'p1',quality:(i+1)/2,measuredBitDepth}))),
  ]
  const strict=retainedBsgStrictTimings.map(([seq,encoder,preset,quality,measuredBitDepth,control,slot,elapsedMs,durationSeconds])=>({
    seq,point:{encoder,preset,quality,measuredBitDepth,...(encoder.startsWith('nvenc')?{gpuId}:{}),...(control?{measuredEncoderControl:control}:{})} as CandidateEncodingParameters,
    slot,elapsedMs,durationSeconds}))
  const extrema:CandidateEncodingParameters[]=[...['libaom_av1','svt_av1'].flatMap(encoder=>[1,63].map(quality=>({...strict.find(r=>r.point.encoder===encoder)!.point,quality}))),
    ...[18,26].map(quality=>({encoder:'x265',preset:'medium',quality,measuredBitDepth:8 as const}))]
  const catalogue=[...new Map([...allRows.map(r=>r.point),...strict.map(r=>r.point),...domain,...extrema].map(point=>[candidateEncodingKey(point),point])).values()]
  const options={sourceBytes:42742464,durationSeconds:245.2,maximumVideoRate:cap,comparable:isComparableOptimStreamObservation,sameMetricContract:sameOptimizationMetricContract}
  const buildProgression=(rows:ReturnType<typeof retainedBsgRows>,mismatch?:string,warmOnly=false,conflict?:string)=>{
    const windows=retainedBsgBindings.map(({startSeconds,durationSeconds})=>({startSeconds,durationSeconds}))
    const progression=recommendations.createNestedFidelityProgression({candidateKey:candidateEncodingKey,
      baseWindows:windows,baseScope:'retained-actual-bsg-panel',
      frozenPanel:{...retainedBsgFrozenPlan,sameBinding:sameTuningWindowBinding,validBounds:isFinitePanelBounds,
        sameBase:(row,samples)=>sameFrozenPanelBase(row,samples,{candidateWindows:retainedBsgFrozenPlan.candidateWindows,selected:slots,windows,complete:true})}})
    for(const row of rows){
      // Bindings are the exact retained strict window identities verified
      // against each parent command, score contract and timing in the native ledger.
      const bindings=mismatch===candidateEncodingKey(row.point)?retainedBsgBindings.map((binding,i)=>i===0?
        {...binding,preparationIdentity:retainedBsgBindings[1].preparationIdentity}:binding):retainedBsgBindings
      const summary={plannedSlots:slots.length,recordedSlots:slots.length,bindings}
      expect(progression.recordFrozenPrefix(row.point,summary,row.probeMs)).toBe(true)
      const samples:MeasuredCandidateSample[]|undefined=retainedBsgStrictSamples[row.seq]?.map(([outputBytes,sampledDurationSeconds,encodingDurationMs,sourceSelfVmaf,sourceCambiMean,vmafScores,cambiScores,structuralVmafScores],sampleIndex)=>({
        ...row.point,sampleIndex,outputBytes,sampledDurationSeconds,encodingDurationMs,sourceSelfVmaf,sourceCambiMean,vmafScores,cambiScores,structuralVmafScores,
        samplePath:'',screeningOnly:false,cambiEncoding:{width:704,height:396,bitDepth:row.point.measuredBitDepth!}}))
      if(samples&&!warmOnly){
        const conflicting=conflict===candidateEncodingKey(row.point)
        if(conflicting)samples[0]={...samples[0],vmafScores:[0,...samples[0].vmafScores.slice(1)]}
        expect(progression.recordFrozenPrefix(row.point,summary,row.probeMs,samples)).toBe(!conflicting)
      }
    }
    return progression
  }
  const retainedPosterior=createOptimStreamPosteriorCache({forecastModel:'gp'})
  const immutableCatalogue=Object.freeze(catalogue.map(point=>Object.freeze({...point})))
  for(const prefix of [24,39]){
    const rows=allRows.slice(0,prefix),measuredPoints=rows.map(r=>r.point)
    const attempted=new Set(measuredPoints.map(candidateEncodingKey)),eligible=domain.filter(point=>!attempted.has(candidateEncodingKey(point)))
    const timings=new Map<string,Map<number,(typeof strict)[number]>>()
    for(const row of strict.filter(r=>r.seq<=rows.at(-1)!.seq)){
      const id=candidateEncodingKey(row.point),state=timings.get(id)??new Map()
      state.set(row.slot,row);timings.set(id,state)
    }
    const tuningWindowCosts={
      *observations(){for(const state of timings.values()){
        const values=[...state.values()];yield {point:values[0].point,elapsedMs:values.reduce((s,r)=>s+r.elapsedMs,0),durationSeconds:values.reduce((s,r)=>s+r.durationSeconds,0)}
      }},
      remainingSeconds(id:string){return retainedBsgBindings.reduce((s,b)=>s+(timings.get(id)?.has(b.slot)?0:b.sampledDurationSeconds),0)},
      isPending(id:string){return timings.has(id)&&!attempted.has(id)}
    }
    const progression=buildProgression(rows),brackets=progression.adjacentMeasuredBoundaryBrackets(measuredPoints,options,candidateFamilyKey)
    expect(brackets).toHaveLength(prefix===24?4:5)
    expect(brackets.every(b=>b.fit.rate<cap&&b.over.rate>=cap&&b.over.mean>b.fit.mean&&b.over.p5>b.fit.p5&&
      b.slots.every((slot,i)=>slot===slots[i]))).toBe(true)
    const run=(enable:boolean,pending=eligible,remainingMs=300000,posteriorCache=createOptimStreamPosteriorCache({forecastModel:'gp'}))=>{
      let phase:import('@main/services/OptimStreamObjective').OptimStreamRecommendationPhase|undefined
      const domain=posteriorCache===retainedPosterior?immutableCatalogue:catalogue
      const result=solveOptimStreamProbe(domain,pending,measuredPoints,rows,cap,{remainingMs,enforceDispatchFit:true},false,posteriorCache,[],
      {history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'symmetric-filtered',recommendationAcquisition:true,
        primaryQualityGate:{vmafMean:95,vmafP5:92},recommendationSource:{sourceRate,retainedRate:sourceRate-cap},
        economics:{sourceDurationSeconds:245.2,observedResiduals:retainedBsgMiss},
        tuningWindowCosts,deferRestrictedForecasts:true,onRecommendationPhase:value=>{phase=value},
        ...(enable?{boundaryCoverageBrackets:rs=>progression.adjacentMeasuredBoundaryBrackets(rs,options,candidateFamilyKey)}:{})})
      return {result,phase}
    }
    const old=run(false),current=run(true)
    // Replay the identical recorded prefix through a retained posterior, not
    // a different evidence history. The second prefix extends the first.
    const retained=run(true,eligible,300000,retainedPosterior)
    expect(retainedPosterior.packedOrdinalPredictions?.allocatedBytes).toBeGreaterThan(0)
    const reused=run(true,eligible,300000,retainedPosterior)
    const {objectiveTiming: coldTiming,...coldReceipt}=current.phase!
    const {objectiveTiming: retainedTiming,...retainedReceipt}=retained.phase!
    const {objectiveTiming: reusedTiming,...reusedReceipt}=reused.phase!
    expect(retained.result).toEqual(current.result)
    expect(reused.result).toEqual(current.result)
    expect(retainedReceipt).toEqual(coldReceipt)
    expect(reusedReceipt).toEqual(coldReceipt)
    expect(retainedTiming!.candidatesVisited).toBe(coldTiming!.candidatesVisited)
    expect(reusedTiming!.candidatesVisited).toBe(coldTiming!.candidatesVisited)
    expect(reusedTiming!.cachedPredictions).toBeGreaterThan(0)
    expect(reusedTiming!.freshPredictions).toBe(0)
    // The actual replay's hundreds of candidate payoffs share one immutable
    // scope, regardless of whether predictions were newly fitted or reused.
    for(const timing of [coldTiming,retainedTiming,reusedTiming]){
      expect(timing!.jointPayoffScopeRequests).toBeGreaterThan(1)
      expect(timing!.jointPayoffScopePreparations).toBe(1)
    }
    expect(eligible).toContainEqual(old.result?.point)
    expect(old.result?.gainPerSecond).toBeUndefined()
    expect(current.result?.point).toMatchObject({encoder:'nvenc_h265',preset:'p1',measuredBitDepth:8,quality:24.5})
    expect(current.result?.gainPerSecond).toBeUndefined()
    const chosen=current.phase!.boundaryCoverage!
    expect(chosen.bracket).toMatchObject({lo:19,hi:25.5,slots})
    expect(chosen.candidateKey).toBe(candidateEncodingKey(current.result!.point))
    expect(chosen.predictedRate).toBeGreaterThan(cap)
    expect(chosen.predictedRate).toBeLessThan(cap*1.03)
    expect(chosen.rawMean).toBeGreaterThan(88)
    expect(chosen.rawMean).toBeLessThan(95)
    expect(chosen.rawP5).toBeGreaterThan(78)
    expect(chosen.rawP5).toBeLessThan(92)
    expect(chosen.costSeconds).toBeLessThan(6)
    expect(current.phase?.optimalityCertified).toBe(false)
    if(prefix===24){
      const restricted=run(true,eligible.filter(p=>candidateEncodingKey(p)!==chosen.candidateKey))
      expect(restricted.phase?.boundaryCoverage?.candidateKey).not.toBe(chosen.candidateKey)
      expect(run(true,eligible,100).phase?.boundaryCoverage).toBeUndefined()
      expect(buildProgression(rows,undefined,true).adjacentMeasuredBoundaryBrackets(measuredPoints,options,candidateFamilyKey)).toHaveLength(0)
      const conflicting=buildProgression(rows,undefined,false,chosen.bracket.fit.key)
      expect(conflicting.adjacentMeasuredBoundaryBrackets(measuredPoints,options,candidateFamilyKey)
        .some(b=>b.fit.key===chosen.bracket.fit.key&&b.over.key===chosen.bracket.over.key)).toBe(false)
      const broken=buildProgression(rows,chosen.bracket.fit.key)
      expect(broken.adjacentMeasuredBoundaryBrackets(measuredPoints,options,candidateFamilyKey)
        .some(b=>b.fit.key===chosen.bracket.fit.key&&b.over.key===chosen.bracket.over.key)).toBe(false)
      const positive=recommendations.evaluateJointPosteriorHypervolumePayoff({baselinePoints:[],candidateKey:'retained-search95-admissible-tuning',
        channels:[{mean:.9716,sd:0},{mean:.9481,sd:0},{mean:Math.log(147369.29/157965.16),sd:0},{mean:.9644,sd:0},{mean:.9307,sd:0}],
        axes:['mean','p5','log-rate','primary-mean','primary-p5'],primaryQualityGate:{vmafMean:95,vmafP5:92},objective:'quality-discovery',costSeconds:chosen.costSeconds})
      const priced={kind:'probe',costSeconds:chosen.costSeconds,gainPerSecond:positive!.expectedRawGainPerSecond}
      const boundary={kind:'boundary-probe',costSeconds:chosen.costSeconds}
      expect(positive?.expectedRawGain).toBeGreaterThan(0)
      expect(recommendations.selectRecommendationAction({probe:priced,cold:[boundary],remainingSeconds:300})).toBe(priced)
      expect(recommendations.selectRecommendationAction({cold:[boundary],remainingSeconds:.1})).toBeUndefined()
    }
  }
})

it('preserves the raw quality frontier when no measured observation is recommendation-admitted', () => {
  const a=point('p5',20), b=point('p5',25), c=point('p5',35)
  const rows=[
    measured(a,{outputBytes:70,vmafMean:94,vmafP5:91}),
    measured(b,{outputBytes:55,vmafMean:92,vmafP5:89}),
  ]
  const result=solveOptimStreamProbe([a,b,c],[c],rows,rows.map(point=>({point,probeMs:1000})),
    100,undefined,false,createOptimStreamPosteriorCache(),[],{
      history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
      recommendationAcquisition:true,recommendationSource:{sourceRate:100,retainedRate:0},
      recommendationAdmission:createOptimStreamRecommendationAdmission('balanced',100),
      economics:{sourceDurationSeconds:10},
      jointPayoffIntegration:{method:'monte-carlo',mode:'acquisition',sampleCount:256},
    })
  const acquisition=result?.prediction?.qualityDiscoveryAcquisition
  expect(acquisition?.jointPayoffShadow?.replayInputs?.baselinePoints.map(row=>row.key)).toEqual(rows.map(candidateEncodingKey))
  expect(JSON.parse(acquisition!.frontierKey)).toEqual([{x:.94,y:.91}])
  expect(result?.prediction?.recommendationAcquisition).toBeUndefined()
})

it('uses joint quality gain before finding any feasible incumbent when scored above-cap covariance exists', () => {
  const a=point('p5',20), b=point('p5',25), c=point('p5',35)
  const rows=[
    measured(a,{outputBytes:120,vmafMean:94,vmafP5:88}),
    measured(b,{outputBytes:102,vmafMean:91,vmafP5:85}),
  ]
  const result=solveOptimStreamProbe([a,b,c],[c],rows,rows.map(point=>({point,probeMs:1000})),
    100,undefined,false,createOptimStreamPosteriorCache(),[],{
      history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
      recommendationAcquisition:true,recommendationSource:{sourceRate:100,retainedRate:0},
      economics:{sourceDurationSeconds:10},
      jointPayoffIntegration:{method:'monte-carlo',mode:'acquisition',sampleCount:256},
    })
  const acquisition=result?.prediction?.qualityDiscoveryAcquisition
  const payoff=acquisition?.jointPayoffShadow
  expect(payoff?.replayInputs?.objective).toBe('quality-discovery')
  expect(payoff?.replayInputs?.baselinePoints).toEqual([])

  expect(payoff?.expectedRawGain).toBeGreaterThan(0)
  expect(acquisition?.expectedGain).toBe(payoff?.expectedRawGain)
})

it('keeps raw covariance axes and leaves unavailable grouped timing unresolved', async () => {
  const a=point('p5',20), b=point('p5',25), c=point('p5',30), d=point('p5',22)
  const complete=[
    measured(a,{outputBytes:50,vmafMean:100,vmafP5:100,encodingDurationMs:3000}),
    measured(b,{outputBytes:30,vmafMean:96,vmafP5:94,encodingDurationMs:2000}),
    measured(c,{outputBytes:120,vmafMean:93,vmafP5:90,encodingDurationMs:2500}),
  ]
  const run=async (rows: MeasuredCandidate[], mode: 'shadow' | 'acquisition') => {
    const onDecision=vi.fn()
    await nextOptimStreamProbeAsync(undefined,[a,b,c,d],rows,new Set(rows.map(candidateEncodingKey)),{
      maximumOutputBytesPerSecond:100,onDecision,
      probeWallMs:new Map(rows.map(row=>[candidateEncodingKey(row),4000])),
      feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
        recommendationAcquisition:true,jointActionAcquisition:true,recommendationSource:{sourceRate:100,retainedRate:0},
        economics:{sourceDurationSeconds:10},jointPayoffIntegration:{method:'monte-carlo',mode,sampleCount:64}},
    })
    return onDecision.mock.lastCall![0]
  }
  const mixed=[complete[0],complete[1],{...complete[2],encodingDurationMs:undefined}]
  const incomplete=await run(mixed,'acquisition')
  const mixedModel=incomplete.recommendationPhase.recommendationStability.jointOutcomeModel
  expect(mixedModel).toMatchObject({
    axes:['mean','p5','log-rate'],covarianceAxes:['mean','p5','log-rate'],observations:3,
    pairedEffortObservations:2,missingEffortObservations:1,covarianceAvailable:true,
    fourAxisUnavailableReason:'missing-or-unqualified-encode-effort',
  })
  expect(mixedModel.conditionalUnavailableReason).toBe('insufficient-paired-degrees-of-freedom')
  expect(incomplete.prediction?.recommendationAcquisition?.utilityAxes).toBeUndefined()
  expect(incomplete.prediction?.recommendationAcquisition?.jointPayoffFallbackReason).toBeUndefined()
  expect(incomplete.prediction?.recommendationAcquisition?.jointPayoffShadow).toBeUndefined()
  const shadow=await run(mixed,'shadow')
  expect(shadow.prediction?.recommendationAcquisition?.jointPayoffFallbackReason).toBeUndefined()
  const qualified=await run(complete,'acquisition')
  const completeModel=qualified.recommendationPhase.recommendationStability.jointOutcomeModel
  expect(completeModel).toMatchObject({
    axes:['mean','p5','log-rate','log-encode-effort'],covarianceAxes:['mean','p5','log-rate','log-encode-effort'],
    observations:3,pairedEffortObservations:3,missingEffortObservations:0,covarianceAvailable:true,
  })
  expect(completeModel.fourAxisUnavailableReason).toBeUndefined()
  expect(qualified.prediction?.recommendationAcquisition?.jointPayoffFallbackReason).toBeUndefined()
  expect(qualified.prediction?.recommendationAcquisition?.jointPayoffShadow?.replayInputs?.channels).toHaveLength(4)
})

it('identifies the mixed four-axis conditional model using qualified effort and all scored quality/rate outcomes', async () => {
  const rows: MeasuredCandidate[]=[]
  for(const x of [-1,1]) for(const y of [-1,1]) for(const z of [-1,1]) {
    const effort=Math.expm1(1.2+.1*x-.08*y+.2*z+.025*x*y*z)
    rows.push(measured(point('p5',20+rows.length),{vmafMean:98+2*x,vmafP5:94+2*y,
      outputBytes:100*Math.exp(-.4+.2*z),encodingDurationMs:1000*effort}))
  }
  // A perfect observed quality anchor closes quality discovery without
  // eliminating possible size/effort gains from the other preset.
  const anchorZ=(Math.log(.9)+.4)/.2
  rows.push(measured(point('p5',29),{vmafMean:100,vmafP5:100,outputBytes:90,
    encodingDurationMs:1000*Math.expm1(1.2+.1-.08*3+.2*anchorZ)}))
  // Above-cap measurement contributes to the unconditional marginal but has
  // no compatible timing (the cache intentionally strips it).
  rows.push(measured(point('p5',28),{vmafMean:92,vmafP5:90,outputBytes:120,encodingDurationMs:undefined}))
  const probe=point('p6',20),onDecision=vi.fn()
  await nextOptimStreamProbeAsync(undefined,[...rows,probe],rows,new Set(rows.map(candidateEncodingKey)),{
    maximumOutputBytesPerSecond:100,onDecision,probeWallMs:new Map(rows.map(row=>[candidateEncodingKey(row),4000])),
    feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
      recommendationAcquisition:true,jointActionAcquisition:true,recommendationSource:{sourceRate:100,retainedRate:0},
      economics:{sourceDurationSeconds:10},jointPayoffIntegration:{method:'monte-carlo',mode:'acquisition',sampleCount:128}},
  })
  const decision=onDecision.mock.lastCall![0],model=decision.recommendationPhase.recommendationStability.jointOutcomeModel
  expect(model).toMatchObject({axes:['mean','p5','log-rate','log-encode-effort'],
    covarianceAxes:['mean','p5','log-rate','log-encode-effort'],observations:10,pairedEffortObservations:9,
    missingEffortObservations:1,covarianceAvailable:true,
    conditionalEvidence:{assumption:'conditional-target-axis-invariant-given-observed-axes',residualDegreesOfFreedom:5}})
  expect(model.fourAxisUnavailableReason).toBeUndefined()
  expect(model.conditionalUnavailableReason).toBeUndefined()
  expect(model.conditionalEvidence.coefficients[0]).toBeCloseTo(.1/.02)
  expect(model.conditionalEvidence.coefficients[1]).toBeCloseTo(-.08/.02)
  expect(model.conditionalEvidence.coefficients[2]).toBeCloseTo(1)
  const gains=decision.prediction?.recommendationAcquisition
  expect(gains?.jointPayoffFallbackReason).toBeUndefined()
  expect(gains?.jointPayoffShadow?.replayInputs?.channels).toHaveLength(4)
})

it('preserves the raw marginal and leaves rank-deficient grouped effort unresolved',async()=>{
  const rows=Array.from({length:6},(_,i)=>measured(point('p5',20+i),{vmafMean:100-i,vmafP5:100-i,
    outputBytes:100*Math.exp(-.5-.1*i),encodingDurationMs:1000*(3+i)}))
  rows.push(measured(point('p5',30),{vmafMean:95,vmafP5:91,outputBytes:120,encodingDurationMs:undefined}))
  // This interior coordinate has positive marginal value under the quality/savings anchors.
  const next=point('p5',22.5),onDecision=vi.fn()
  const run = async (extra: Partial<import('@main/services/OptimStreamObjective').OptimStreamFeasibilityPolicy> = {}) => nextOptimStreamProbeAsync(undefined,[...rows,next],rows,new Set(rows.map(candidateEncodingKey)),{
    maximumOutputBytesPerSecond:100,onDecision,probeWallMs:new Map(rows.map(row=>[candidateEncodingKey(row),10000])),
    feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
      recommendationAcquisition:true,jointActionAcquisition:true,recommendationSource:{sourceRate:100,retainedRate:0},
      economics:{sourceDurationSeconds:10},jointPayoffIntegration:{method:'monte-carlo',mode:'acquisition',sampleCount:128},...extra},
  })
  await run()
  const decision=onDecision.mock.lastCall![0],model=decision.recommendationPhase.recommendationStability.jointOutcomeModel
  expect(model).toMatchObject({covarianceAxes:['mean','p5','log-rate'],observations:7,
    pairedEffortObservations:6,missingEffortObservations:1,covarianceAvailable:true,
    conditionalUnavailableReason:'rank-deficient-paired-predictors'})
  expect(model.conditionalEvidence).toBeUndefined()
  expect(decision.prediction?.recommendationAcquisition?.utilityAxes).toBeUndefined()
  expect(decision.prediction?.recommendationAcquisition?.jointPayoffFallbackReason).toBeUndefined()
  expect(decision.prediction?.recommendationAcquisition?.jointPayoffShadow).toBeUndefined()
  const matched: recommendations.MatchedOutputErrorModel = { scenarios:[{mean:.01,p5:.02,weight:1}],
    mean:[.01,.02],covariance:[[0,0],[0,0]],sources:2,evidence:'matched-audit-empirical-transfer',statisticalCoverage:false }
  const matchedOutputErrors=new Map([[candidateEncodingKey(next),matched]])
  await run({matchedOutputErrors})
  const signed=onDecision.mock.lastCall![0].prediction?.recommendationAcquisition
  await run({matchedOutputErrors,completedOutputDiscrepancies:new Map([[candidateDeviceKey(next),
    {samples:2,mean:.02,p5:.03,logRate:0,logEncodeEffort:0}]])})
  const signedWithResidual=onDecision.mock.lastCall![0].prediction?.recommendationAcquisition
  expect(signed).toBeUndefined()
  expect(signedWithResidual).toBeUndefined()
})

it('estimates joint outcome dependence from complete scored above-cap rows without making them incumbents', async () => {
  const a=point('p5',20), b=point('p5',25), c=point('p5',30), d=point('p5',35)
  const rows=[
    measured(a,{outputBytes:80,vmafMean:96,vmafP5:90}),
    measured(b,{outputBytes:120,vmafMean:98,vmafP5:94}),
    measured(c,{outputBytes:160,vmafMean:99,vmafP5:97}),
  ]
  const incomplete=measured(point('p5',40),{outputBytes:10,vmafMean:100,vmafP5:100,incompleteMeasurement:true})
  const censored={...point('p5',45),prefixOutputBytes:200,plannedSampleDurationSeconds:1}
  const evidence=[...rows,incomplete]
  const onDecision=vi.fn()
  const options={
    maximumOutputBytesPerSecond:100,onDecision,
    probeWallMs:new Map(evidence.map(row=>[candidateEncodingKey(row),1000])),
    sizeLowerBounds:[censored],
    feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h' as const,
      recommendationQualityBasis:'primary-reference' as const,recommendationAcquisition:true,jointActionAcquisition:true,
      recommendationSource:{sourceRate:100,retainedRate:0},economics:{sourceDurationSeconds:10}},
  }
  const catalogue=[a,b,c,d,incomplete,censored]
  const attempted=new Set([...evidence,censored].map(candidateEncodingKey))
  await nextOptimStreamProbeAsync(undefined,catalogue,evidence,attempted,options)
  const decision=onDecision.mock.lastCall![0]
  const stability=decision.recommendationPhase.recommendationStability
  const joint=stability.jointOutcomeModel
  expect(joint.observations).toBe(3)
  expect(joint.covarianceAvailable).toBe(true)
  const rates=rows.map(row=>Math.log(row.outputBytes/100))
  const center=rates.reduce((sum,value)=>sum+value,0)/rates.length
  const variance=rates.reduce((sum,value)=>sum+(value-center)**2,0)/(rates.length-1)
  expect(joint.covariance[2][2]).toBeCloseTo(variance,12)
  // Only the 80-byte candidate contributes to measured terminal utility.
  expect(stability.measuredUtility).toBeCloseTo(Math.sqrt(.96*.9)*.2,12)
  // A later fidelity projection may update the incumbent but not the tuning covariance.
  await nextOptimStreamProbeAsync(undefined,catalogue,evidence,attempted,{
    ...options,feasibilityPolicy:{...options.feasibilityPolicy,
      recommendationEvidence:observations=>observations.map(row=>
        candidateEncodingKey(row)===candidateEncodingKey(a) ? {...row,outputBytes:60} : row)}
  })
  const refined=onDecision.mock.lastCall![0].recommendationPhase.recommendationStability
  expect(refined.jointOutcomeModel).toEqual(joint)
  expect(refined.measuredUtility).toBeCloseTo(Math.sqrt(.96*.9)*.4,12)
})

it('binds the live joint-payoff baseline to whole-file savings with retained streams', () => {
  const a=point('p5',20), b=point('p5',25), c=point('p5',30)
  const rows=[measured(a,{outputBytes:40,vmafMean:97,vmafP5:94}),measured(b,{outputBytes:60,vmafMean:96,vmafP5:92})]
  const chosen=solveOptimStreamProbe([a,b,c],[c],rows,rows.map(point=>({point,probeMs:1000})),
    80,undefined,false,createOptimStreamPosteriorCache(),[],{
      history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
      recommendationAcquisition:true,recommendationSource:{sourceRate:100,retainedRate:20},
      economics:{sourceDurationSeconds:10},
    })
  const receipt=chosen?.prediction?.qualityDiscoveryAcquisition?.jointPayoffShadow ??
    chosen?.prediction?.recommendationAcquisition?.jointPayoffShadow
  const replay=receipt?.replayInputs
  expect(replay?.rateProjection).toBe('container-savings-v2')
  expect(replay?.rateScale).toBeCloseTo(.8)
  expect(replay?.baselinePoints.find(row=>row.key===candidateEncodingKey(a))?.savings).toBeCloseTo(.4)
  expect(replay?.baselinePoints.find(row=>row.key===candidateEncodingKey(b))?.savings).toBeCloseTo(.2)
})

it('uses exact joint payoff for ordinary symmetric-filtered primary-gated discovery', () => {
  const a = point('p5', 20), d = point('p5', 22), e = point('p5', 23), f = point('p5', 24), b = point('p5', 25), c = point('p5', 27), candidate = point('p5', 30)
  const rows = [
    measured(a, { outputBytes: 40, vmafMean: 97, vmafP5: 94,
      pooledStructuralVmaf: { frames: 24, vmafMean: 99, vmafP5: 98 }, encodingDurationMs: 3000 }),
    measured(d, { outputBytes: 50, vmafMean: 96, vmafP5: 93,
      pooledStructuralVmaf: { frames: 24, vmafMean: 98, vmafP5: 97 }, encodingDurationMs: 2800 }),
    measured(e, { outputBytes: 55, vmafMean: 95.5, vmafP5: 92.5,
      pooledStructuralVmaf: { frames: 24, vmafMean: 98.5, vmafP5: 96.5 }, encodingDurationMs: 2700 }),
    measured(f, { outputBytes: 58, vmafMean: 95.2, vmafP5: 92.2,
      pooledStructuralVmaf: { frames: 24, vmafMean: 98.2, vmafP5: 96.2 }, encodingDurationMs: 2600 }),
    measured(b, { outputBytes: 60, vmafMean: 94, vmafP5: 91,
      pooledStructuralVmaf: { frames: 24, vmafMean: 100, vmafP5: 100 }, encodingDurationMs: 3000 }),
    measured(c, { outputBytes: 45, vmafMean: 93, vmafP5: 89,
      pooledStructuralVmaf: { frames: 24, vmafMean: 97, vmafP5: 95 }, encodingDurationMs: 2500 }),
  ]
  const run = (extra: Partial<import('@main/services/OptimStreamObjective').OptimStreamFeasibilityPolicy> = {}) => solveOptimStreamProbe([a, d, e, f, b, c, candidate], [candidate], rows,
    rows.map(point => ({ point, probeMs: 1000 })), 80, undefined, false,
    createOptimStreamPosteriorCache(), [], {
      history: [], metricModel: 'vmaf_v1.0.16_3d0h',
      recommendationQualityBasis: 'symmetric-filtered', recommendationAcquisition: true,
      primaryQualityGate: { vmafMean: 95, vmafP5: 92 },
      recommendationSource: { sourceRate: 100, retainedRate: 20 },
      economics: { sourceDurationSeconds: 10 }, ...extra,
    })
  const result = run()
  const receipt = result?.prediction?.qualityDiscoveryAcquisition?.jointPayoffShadow
  expect(result?.prediction?.recommendationAcquisition).toBeUndefined()
  expect(receipt?.replayInputs?.primaryQualityGate).toEqual({ vmafMean: 95, vmafP5: 92 })
  expect(receipt?.replayInputs?.baselinePoints.map(row => row.key)).not.toContain(candidateEncodingKey(b))
  expect(receipt?.replayInputs?.baselinePoints.map(row => row.key)).not.toContain(candidateEncodingKey(c))
  expect(receipt?.replayInputs?.costSeconds).toBeGreaterThan(0)
  expect(result?.prediction?.qualityDiscoveryAcquisition?.expectedGain).toBe(receipt?.expectedMeaningfulGain ?? receipt?.expectedRawGain)
  // A separately observed structural discrepancy must survive matched-model
  // presence on the ordinary joint path. This is deterministic math evidence,
  // not an empirical transferable correction or an extra primary residual.
  const completed = { samples: 2, mean: .02, p5: .03, logRate: .04, logEncodeEffort: .05 }
  const matched: recommendations.MatchedOutputErrorModel = { scenarios: [{ mean: -.01, p5: -.02, weight: 1 }],
    mean: [-.01,-.02], covariance: [[0,0],[0,0]], sources: 2,
    evidence: 'matched-audit-empirical-transfer', statisticalCoverage: false }
  const changed=run({ completedOutputDiscrepancies:new Map([[candidateDeviceKey(candidate),completed]]),
    matchedOutputErrors:new Map([[candidateEncodingKey(candidate),matched]]) })
  const before=receipt!.replayInputs!.channels
  const after=changed?.prediction?.qualityDiscoveryAcquisition?.jointPayoffShadow?.replayInputs?.channels
  expect(after).toBeDefined()
  expect(after![0].sd-before[0].sd).toBeCloseTo(completed.mean/1.6448536269514722,12)
  expect(after![1].sd-before[1].sd).toBeCloseTo(completed.p5/1.6448536269514722,12)
  expect(after![2].sd-before[2].sd).toBeCloseTo(completed.logRate/1.6448536269514722,12)
  expect(after!.slice(3)).toEqual(before.slice(3))
})

it('prices ordinary terminal acquisition from an empty admitted panel, including high-only sources', async () => {
  const { optimStreamRecommendationTier, optimStreamRecommendationPrimaryGate, optimStreamSpaceSaverAdmission } = await import('@main/services/MeasuredOptimizationPolicy')
  const candidates = [20,21,22,23,24,25,29].map(quality=>point('p5',quality))
  const rows = candidates.slice(0,-1).map((candidate,i)=>measured(candidate,{
    outputBytes: 125-i*8, vmafMean: 99-i*.25, vmafP5: 98-i*.3,
    encodingDurationMs: 3000-i*100,
  }))
  const pending = candidates.at(-1)!
  const sourceBytes = 1000, cap = 80
  const projection = { sourceBytes, durationSeconds:10, retainedBytesPerSecond:20 }
  const primaryQualityGate=optimStreamRecommendationPrimaryGate('balanced')
  expect(optimStreamSpaceSaverAdmission('balanced', sourceBytes)).toEqual({qualityGate:{vmafMean:93,vmafP5:88},maximumOutputBytes:900})
  expect(optimStreamSpaceSaverAdmission('transparent', sourceBytes)).toBeUndefined()
  for(const saver of [false,true]){
    const admission = saver ? projection : undefined
    const recommendationTier=(row:MeasuredCandidate)=>optimStreamRecommendationTier(row,'balanced',cap,admission)
    expect(rows.every(row=>recommendationTier(row)===undefined)).toBe(true)
    const run=(reference:boolean)=>{
      let phase:OptimStreamRecommendationPhase|undefined
      const result=solveOptimStreamProbe(candidates,[pending],rows,rows.map(point=>({point,probeMs:1000})),cap,undefined,false,
      createOptimStreamPosteriorCache(reference?{evaluateIrrelevantTerminalReplacement:true}:{}),[],{
        history:[], metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
        recommendationAcquisition:true, recommendationTier, primaryQualityGate,
        ...(saver?{spaceSaverAdmission:optimStreamSpaceSaverAdmission('balanced',sourceBytes)}:{}),
        recommendationSource:{sourceRate:100,retainedRate:20,sourceBytes}, economics:{sourceDurationSeconds:10},
        onRecommendationPhase:value=>{phase=value},
      })
      return {result,phase:phase!}
    }
    const optimized=run(false),reference=run(true),result=optimized.result
    expect(result).toEqual(reference.result)
    expect({...optimized.phase,objectiveTiming:undefined}).toEqual({...reference.phase,objectiveTiming:undefined})
    expect(optimized.phase.objectiveTiming?.replacementSkippedAfterQualityWinner).toBeGreaterThan(0)
    expect(optimized.phase.objectiveTiming!.replacementPayoffEvaluations!+
      optimized.phase.objectiveTiming!.replacementSkippedAfterQualityWinner!).toBe(reference.phase.objectiveTiming?.replacementPayoffEvaluations)
    const acquisition=result?.prediction?.qualityDiscoveryAcquisition
    const payoff=acquisition?.jointPayoffShadow
    expect(acquisition?.qualityBasis).toBe('primary-reference')
    expect(acquisition?.expectedGain).toBeGreaterThan(0)
    expect(payoff?.replayInputs?.objective).toBe('quality-discovery')
    expect(payoff?.replayInputs?.baselinePoints).toEqual([])
    expect(payoff?.replayInputs?.sourceBytes).toBe(sourceBytes)
    expect(payoff?.expectedRawGain).toBeGreaterThan(0)
    expect(acquisition?.qualityGainPerSecond?.[0]).toBeGreaterThan(0)
    expect(acquisition?.baselineQualityAnchor).toEqual([0,0,0])
    expect(acquisition?.gainPerSecond).toBeCloseTo(payoff!.expectedRawGain/payoff!.replayInputs!.costSeconds!,12)
    expect(result?.prediction?.recommendationAcquisition).toBeUndefined()
  }
})

it('ordinary high-tier anchor with no improving quality quote enters equal-axis recommendation search', async () => {
  const { optimStreamRecommendationTier, optimStreamRecommendationPrimaryGate } = await import('@main/services/MeasuredOptimizationPolicy')
  const candidates=[20,21,22,23,24,25,29].map(quality=>point('p5',quality))
  const pending=candidates.at(-1)!
  const rows=candidates.slice(0,-1).map((candidate,i)=>measured(candidate,{
    outputBytes:70-i*5,vmafMean:100,vmafP5:100,encodingDurationMs:3000-i*100,
  }))
  const cap=80,sourceBytes=1000,project={sourceBytes,durationSeconds:10,retainedBytesPerSecond:20}
  const recommendationTier=(row:MeasuredCandidate)=>optimStreamRecommendationTier(row,'balanced',cap,project)
  const onRecommendationPhase=vi.fn()
  expect(rows.every(row=>recommendationTier(row)==='high')).toBe(true)
  const run=(reference:boolean)=>solveOptimStreamProbe(candidates,[pending],rows,rows.map(point=>({point,probeMs:1000})),cap,undefined,false,
    createOptimStreamPosteriorCache(reference?{evaluateIrrelevantTerminalReplacement:true}:{}),[],{
      history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
      recommendationAcquisition:true,recommendationTier,primaryQualityGate:optimStreamRecommendationPrimaryGate('balanced'),
      recommendationSource:{sourceRate:100,retainedRate:20,sourceBytes},economics:{sourceDurationSeconds:10},
      onRecommendationPhase,
    })
  const result=run(false),phase=onRecommendationPhase.mock.lastCall![0]
  onRecommendationPhase.mockClear()
  const reference=run(true),referencePhase=onRecommendationPhase.mock.lastCall![0]
  expect(result).toEqual(reference)
  expect({...phase,objectiveTiming:undefined}).toEqual({...referencePhase,objectiveTiming:undefined})
  expect(phase.objectiveTiming?.replacementSkippedAfterQualityWinner).toBe(0)
  expect(phase.objectiveTiming?.replacementPayoffEvaluations).toBeGreaterThan(0)
  expect(phase.objectiveTiming?.replacementPayoffEvaluations).toBe(referencePhase.objectiveTiming?.replacementPayoffEvaluations)
  expect(phase.phase).toBe('recommendation-search')
  expect(result?.point).toEqual(pending)
  expect(result?.prediction?.qualityDiscoveryAcquisition).toBeUndefined()

  const lower=rows.map(row=>({...row,vmafMean:94,vmafP5:90}))
  expect(lower.every(row=>recommendationTier(row)==='space-saver')).toBe(true)
  onRecommendationPhase.mockClear()
  const lowerResult=solveOptimStreamProbe(candidates,[pending],lower,lower.map(point=>({point,probeMs:1000})),cap,undefined,false,
    createOptimStreamPosteriorCache(),[],{
      history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
      recommendationAcquisition:true,recommendationTier,primaryQualityGate:optimStreamRecommendationPrimaryGate('balanced'),
      spaceSaverAdmission:{qualityGate:{vmafMean:93,vmafP5:88},maximumOutputBytes:900},
      recommendationSource:{sourceRate:100,retainedRate:20,sourceBytes},economics:{sourceDurationSeconds:10},
      onRecommendationPhase,
    })
  expect(onRecommendationPhase.mock.lastCall?.[0].phase).toBe('quality-discovery')
  expect(lowerResult?.prediction?.recommendationAcquisition).toBeUndefined()
})

it('does not rank a full-panel quality action that fits only its first window', () => {
  const seeds=[20,21,22,23,24,25].map(quality=>point('p5',quality))
  const rows=seeds.map((candidate,i)=>measured(candidate,{
    outputBytes:125-i*8,vmafMean:99-i*.25,vmafP5:98-i*.3,encodingDurationMs:3000-i*100
  }))
  const expensive=point('p5',30),affordable=point('p5',29)
  const catalogue=[...seeds,expensive,affordable]
  const run=(pending:CandidateEncodingParameters[],remainingMs=5000)=>solveOptimStreamProbe(catalogue,pending,rows,rows.map(point=>({point,probeMs:3000})),
    80,{remainingMs,enforceDispatchFit:true},false,createOptimStreamPosteriorCache(),[],{
      history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
      recommendationAcquisition:true,primaryQualityGate:{vmafMean:95,vmafP5:92},
      recommendationSource:{sourceRate:100,retainedRate:20,sourceBytes:1000},economics:{sourceDurationSeconds:10},
      tuningWindowCosts:{observations:()=>catalogue.map(point=>({point,elapsedMs:3000,durationSeconds:1})),
        remainingSeconds:key=>key===candidateEncodingKey(expensive)?3:1,nextWindowSeconds:()=>1,
        isPending:key=>[expensive,affordable].some(point=>candidateEncodingKey(point)===key)}
    })
  expect(run([expensive],20000)?.prediction?.qualityDiscoveryAcquisition?.gainPerSecond).toBeGreaterThan(0)
  expect(run([expensive])?.prediction?.qualityDiscoveryAcquisition).toBeUndefined()
  const chosen=run([expensive,affordable])
  expect(chosen?.point).toEqual(affordable)
  expect(chosen?.prediction?.qualityDiscoveryAcquisition?.gainPerSecond).toBeGreaterThan(0)
  expect(chosen?.expectedProbeMs).toBeLessThan(5000)
})

it('uses the joint grouped payoff to rank each forecast and retains its receipt', () => {
  const a = point('p5', 20), b = point('p5', 25)
  const alternatives = [22, 27, 30, 34].map(quality => point('p5', quality))
  const rows = [
    measured(a, { outputBytes: 40, vmafMean: 97, vmafP5: 94 }),
    measured(b, { outputBytes: 60, vmafMean: 96, vmafP5: 92 }),
  ]
  const policy = {
    history: [], metricModel: 'vmaf_v1.0.16_3d0h',
    recommendationQualityBasis: 'primary-reference' as const,
    recommendationAcquisition: true,
    recommendationSource: { sourceRate: 100, retainedRate: 0 },
    economics: { sourceDurationSeconds: 10 },
  }
  const run = (mode?: 'shadow' | 'acquisition') => solveOptimStreamProbe(
    [a, b, ...alternatives], alternatives, rows,
    rows.map(point => ({ point, probeMs: 1000 })), 100, undefined, false,
    createOptimStreamPosteriorCache(), [],
    { ...policy, ...(mode ? { jointPayoffIntegration: { method: 'monte-carlo' as const, mode, sampleCount: 64 } } : {}) })
  // Production prepares a reusable evaluator per decision scope. Count
  // actual integrations, not preparations or the old one-shot replay API.
  const prepare = recommendations.prepareJointPosteriorHypervolumePayoff
  const evaluatedKeys: string[] = []
  const integration = vi.spyOn(recommendations, 'prepareJointPosteriorHypervolumePayoff').mockImplementation(scope => {
    const evaluate = prepare(scope)
    if (!evaluate) return undefined
    return input => {
      evaluatedKeys.push(input.candidateKey)
      return evaluate(input)
    }
  })
  try {
    const shadow = run('shadow')
    expect(evaluatedKeys.slice(0,-1).sort()).toEqual(alternatives.map(candidateEncodingKey).sort())
    expect(evaluatedKeys.at(-1)).toBe(candidateEncodingKey(shadow!.point))
    const receipt = shadow?.prediction?.qualityDiscoveryAcquisition?.jointPayoffShadow ??
      shadow?.prediction?.recommendationAcquisition?.jointPayoffShadow
    expect(receipt?.replayInputs?.candidateKey).toBe(candidateEncodingKey(shadow!.point))
    expect(receipt?.utilityAxes).toEqual(receipt?.replayInputs?.objective==='anchored-replacement'
      ? ['quality','savings'] : ['mean','p5'])
    expect(receipt?.scenarios).toBe(64)
    evaluatedKeys.length = 0
    const defaultMode = run()
    expect(evaluatedKeys.slice(0,-1).sort()).toEqual(alternatives.map(candidateEncodingKey).sort())
    expect(evaluatedKeys.at(-1)).toBe(candidateEncodingKey(defaultMode!.point))
    expect(defaultMode?.point).toEqual(shadow?.point)
    expect(defaultMode?.gainPerSecond).toBe(shadow?.gainPerSecond)
    evaluatedKeys.length = 0
    const active = run('acquisition')
    expect(active).toBeDefined()
    expect(evaluatedKeys.length).toBeGreaterThan(1)
  } finally {
    integration.mockRestore()
  }
})

it('reuses the exact previously fitted transfer experts for the next reveal without changing the posterior',()=>{
  const a=point('a',20),b=point('a',21),c=point('a',22),domain=[a,b,c]
  const cache=createOptimStreamPosteriorCache()
  const history=[{point:a,sourceSha256:'a'.repeat(64),rateRatio:.8,sourceRateRatio:1,
    p5:91,mean:97,probeSecondsPerSampleSecond:1,encodeSecondsPerSampleSecond:2}]
  const run=(rows:MeasuredCandidate[],posteriorCache:ReturnType<typeof createOptimStreamPosteriorCache>)=>{
    const forecasts=vi.fn()
    const seen=rows.map(row=>({point:row,probeMs:1000}))
    const keys=new Set(rows.map(candidateEncodingKey))
    const result=solveOptimStreamProbe(domain,domain.filter(row=>!keys.has(candidateEncodingKey(row))),rows,seen,100,undefined,false,
      posteriorCache,[],{history,recommendationAcquisition:true,metricModel:'vmaf_v1.0.16_3d0h',
        recommendationQualityBasis:'primary-reference',recommendationSource:{sourceRate:100,retainedRate:0},
        economics:{sourceDurationSeconds:10},liveObservationOrder:new Map(rows.map((row,index)=>[candidateEncodingKey(row),index])),
        onForecast:forecasts})
    return {result,forecasts:forecasts.mock.calls}
  }
  const rows=[measured(a),measured(b,{outputBytes:70,vmafP5:89,encodingDurationMs:2500})]
  run(rows.slice(0,1),cache)
  const reused=run(rows,cache),fresh=run(rows,createOptimStreamPosteriorCache())
  expect(reused.forecasts).toEqual(fresh.forecasts)
  expect(reused.result).toEqual(fresh.result)
  expect([...cache.transferScores.values()].some(row=>row.fitReuses>0)).toBe(true)
})


it('fits the anchored posterior to weighted projections without substituting physical probe duration',()=>{
  const a=point('a',20),b=point('a',21),domain=[a,b]
  const raw=measured(a,{outputBytes:80,encodingDurationMs:3000,vmafP5:82,vmafMean:90})
  const weighted={...raw,stratifiedPanelEvidence:{target:'declared-finite-panel' as const,
    estimatedPopulationSeconds:4,statisticalCoverage:false as const,videoBytesPerSecond:40,
    encodeSecondsPerSampleSecond:1,vmafMean:97,vmafP5:94,cambiMean:0}}
  const equivalent=measured(a,{outputBytes:40,encodingDurationMs:1000,vmafMean:97,vmafP5:94})
  const run=(row:MeasuredCandidate)=>{
    const forecast=vi.fn(),phase=vi.fn()
    solveOptimStreamProbe(domain,[b],[a],[{point:row,probeMs:1200}],100,undefined,false,
      createOptimStreamPosteriorCache(),[],{history:[],metricModel:'vmaf_v1.0.16_3d0h',
      recommendationQualityBasis:'primary-reference',recommendationAcquisition:true,
      recommendationSource:{sourceRate:100,retainedRate:0},economics:{sourceDurationSeconds:10},
      onForecast:forecast,onRecommendationPhase:phase})
    return {forecasts:forecast.mock.calls,phase:phase.mock.calls}
  }
  const result=run(weighted)
  expect(result.forecasts.length).toBeGreaterThan(0)
  expect(result.forecasts).toEqual(run(equivalent).forecasts)
  const withoutTiming = (phases: typeof result.phase) => phases.map(([{objectiveTiming,...phase}])=>{
    expect(objectiveTiming).toMatchObject({candidatesVisited:1,freshPredictions:1,cachedPredictions:0})
    expect(objectiveTiming!.discoveryUtilityMs).toBeGreaterThan(0)
    expect(objectiveTiming!.utilityMs).toBeGreaterThanOrEqual(objectiveTiming!.discoveryUtilityMs)
    return phase
  })
  expect(withoutTiming(result.phase)).toEqual(withoutTiming(run(equivalent).phase))
  expect(raw.outputBytes).toBe(80)
  expect(raw.encodingDurationMs).toBe(3000)
})


it('scores frozen simultaneous outcomes by joint density and conditional censoring',async()=>{
  const {transferPairPredictiveLogScore:pair,transferPredictiveLogScore:single}=await import('@main/services/OptimStreamObjective')
  const x={mean:0,sd:1},y={mean:0,sd:2}
  expect(pair(x,y,0,1,2,0)).toBeCloseTo(single(x,1,0)!+single(y,2,0)!,12)
  const expected=-Math.log(2*Math.PI)-.5*Math.log(3)-.5*(4+4-4)/3
  expect(pair(x,y,1,1,2,0)).toBeCloseTo(expected,12)
  expect(pair(y,x,1,2,1,0)).toBeCloseTo(expected,12)
  expect(pair(x,y,1,1,1,0,false,true)).toBeCloseTo(single(x,1,0)!+Math.log(.5),6)
  expect(pair(y,x,1,1,1,0,true,false)).toBeCloseTo(single(x,1,0)!+Math.log(.5),6)
  expect(pair(x,y,1,1,1,0,true,true)).toBeUndefined()
  expect(pair(x,y,2,1,1,0)).toBeUndefined()
  expect(pair(x,y,0,1,1,0,true,true)).toBeCloseTo(single(x,1,0,true)!+single(y,1,0,true)!,12)
})

it('skips only excluded forecasts once a restricted quality blocker proves noncoverage',()=>{
  const a=point('a',20), b=point('a',21), c=point('a',22), excluded=point('b',24)
  const domain=[a,excluded,b,c], eligible=[b,c]
  const run=(rows: MeasuredCandidate[],deferRestrictedForecasts:boolean, onForecast?:()=>void)=>{
    const onRecommendationPhase=vi.fn()
    const selected=solveOptimStreamProbe(domain,eligible,rows,rows.map(row=>({point:row,probeMs:1000})),100,
      undefined,false,createOptimStreamPosteriorCache(),[],{
        history:[],recommendationAcquisition:true,metricModel:'vmaf_v1.0.16_3d0h',
        recommendationQualityBasis:'primary-reference',recommendationSource:{sourceRate:100,retainedRate:0},
        economics:{sourceDurationSeconds:10},deferRestrictedForecasts,onRecommendationPhase,onForecast})
    return {selected,phase:onRecommendationPhase.mock.lastCall![0]}
  }
  const rows=[measured(a)]
  const full=run(rows,false), fast=run(rows,true)
  expect(fast.selected).toEqual(full.selected)
  expect(fast.phase).toMatchObject({phase:full.phase.phase,coverage:'incomplete',optimalityCertified:false,
    objectiveTiming:{candidatesVisited:2,deferredForecasts:1},probePricing:{total:3,priced:2}})
  expect(fast.phase.remainingUtility).toBeUndefined()
  const onForecast=vi.fn()
  const observed=run(rows,true,onForecast)
  expect(observed.selected).toEqual(full.selected)
  expect(observed.phase.objectiveTiming.candidatesVisited).toBe(3)
  expect(onForecast.mock.calls).toHaveLength(3)
  const noBlocker=run([measured(a,{vmafMean:100,vmafP5:100})],true)
  expect(noBlocker.phase.objectiveTiming.candidatesVisited).toBe(3)
  expect(noBlocker.phase.objectiveTiming.deferredForecasts).toBeUndefined()
})

it('reuses forecast membership while preserving complete and deferred census receipts', () => {
  const run = (partial: boolean, restricted: boolean, countKeys: boolean, mismatched=false) => {
    let identities = 0
    const domain = [point('a',20),point('b',24),point('a',21),point('a',22)]
    if (countKeys) for (const candidate of domain) {
      const quality = candidate.quality
      Object.defineProperty(candidate,'quality',{enumerable:true,get(){
        if (new Error().stack?.includes('candidateEncodingKey')) identities++
        return quality
      }})
    }
    const rows = partial ? [measured(domain[0])] : []
    const eligible = restricted ? domain.slice(2) : domain.slice(partial ? 1 : 0)
    if(mismatched)eligible[0]=point('different',20)
    let receipt: OptimStreamRecommendationPhase | undefined
    const selected=solveOptimStreamProbe(domain,eligible,rows,rows.map(point=>({point,probeMs:1000})),100,
      undefined,false,createOptimStreamPosteriorCache(),[],{
        history:[],recommendationAcquisition:true,metricModel:'vmaf_v1.0.16_3d0h',
        recommendationQualityBasis:'primary-reference',recommendationSource:{sourceRate:100,retainedRate:0},
        economics:{sourceDurationSeconds:10},deferRestrictedForecasts:restricted,onRecommendationPhase:phase=>{receipt=phase}})
    const {objectiveTiming,...semantic}=receipt!
    return {selected,semantic,identities,visited:objectiveTiming!.candidatesVisited}
  }
  for(const [partial,restricted,expectedKeyReads] of [[false,false,12],[true,false,10],[true,true,8]] as const){
    const normal=run(partial,restricted,false), counted=run(partial,restricted,true)
    expect(counted.selected).toEqual(normal.selected)
    expect(counted.semantic).toEqual(normal.semantic)
    expect(counted.semantic.recommendationStability?.fullDomain).toBe(!restricted)
    expect(counted.identities).toBe(expectedKeyReads)
  }
  // Even equal cardinality must not certify a domain containing a different key.
  expect(run(false,false,false,true).semantic.recommendationStability?.fullDomain).toBe(false)
})


it('reuses measured catalogue ordinals for exact duplicate, bound and unsupported forecasts', async () => {
  const anchor=point('a',20), bounded=point('a',21), eligible=point('a',22)
  const duplicate={...eligible}, excluded=point('b',23), unsupported=point('c',24)
  const unsupportedKeys=new Set([candidateEncodingKey(unsupported)])
  let unsupportedIdentityReads=0
  const unsupportedPreset=unsupported.preset
  Object.defineProperty(unsupported,'preset',{enumerable:true,get(){
    if(new Error().stack?.includes('candidateEncodingKey'))unsupportedIdentityReads++
    return unsupportedPreset
  }})
  const catalogue=[anchor,bounded,eligible,duplicate,excluded,unsupported]
  const attempted=new Set([candidateEncodingKey(anchor),candidateEncodingKey(bounded)])
  const rows=[measured(anchor,{outputBytes:75,vmafMean:96,vmafP5:93})]
  const bounds=[{...bounded,prefixOutputBytes:101,plannedSampleDurationSeconds:1}]
  const candidateKeys=new Set([candidateEncodingKey(eligible)])
  type Forecast=import('@main/services/OptimStreamObjective').OptimStreamAdaptiveForecast
  const issued:Forecast[]=[], direct:Forecast[]=[]
  const probeWallMs=new Map([[candidateEncodingKey(anchor),1000]])
  const acquired=await nextOptimStreamProbeAsync(undefined,catalogue,rows,attempted,{
    maximumOutputBytesPerSecond:100,probeWallMs,sizeLowerBounds:bounds,
    candidateKeys,unsupportedKeys,feasibilityPolicy:{history:[],onForecast:value=>issued.push(value)},
  })
  // Only the measured census reads an unsupported command identity. The
  // original whole-catalogue forecast filter read it a second time.
  expect(unsupportedIdentityReads).toBe(1)
  const reference=solveOptimStreamProbe(catalogue,[eligible,duplicate],[anchor,bounded],
    rows.map(point=>({point,probeMs:1000})),100,undefined,false,createOptimStreamPosteriorCache(),bounds,{
      history:[],unsupportedKeys,onForecast:value=>direct.push(value),
    })
  expect(acquired).toEqual(reference?.point)
  expect(issued).toEqual(direct)
  // Duplicate command identities retain their original ordinal visits.
  expect(issued).toHaveLength(3)
})


it('normalizes constrained target to its own source and masks inactive rate coordinates', async () => {
  const { normalizedTargetLogRate, constrainedRateDistanceSquared } = await import('@main/services/OptimStreamObjective')
  const pure = { encoder: 'libaom_av1', preset: '8', quality: 18 }
  const constrained = { ...pure, measuredRateControlMode: 'libaom-constrained-quality' as const, measuredTargetRateKbps: 1000 }
  expect(normalizedTargetLogRate(pure)).toBeUndefined()
  expect(normalizedTargetLogRate(constrained, 125000)).toBe(0)
  expect(normalizedTargetLogRate({ ...constrained, measuredTargetRateKbps: 2000 }, 250000)).toBe(0)
  expect(normalizedTargetLogRate(constrained, 250000)).toBeCloseTo(-Math.log(2))
  expect(constrainedRateDistanceSquared(0, Math.log(2))).toBeCloseTo(Math.log(2) ** 2)
  expect(constrainedRateDistanceSquared(undefined, 0)).toBe(Infinity)
  expect(constrainedRateDistanceSquared(undefined, undefined)).toBe(0)
  expect(() => normalizedTargetLogRate(constrained)).toThrow(/finite source reference rate/)
})

it('invalidates constrained posterior cache when only the revealed target bitrate changes', () => {
  const c = (rate: number) => ({ encoder: 'libaom_av1', preset: '8', quality: 18,
    measuredRateControlMode: 'libaom-constrained-quality' as const, measuredTargetRateKbps: rate })
  const a = c(1000), b = c(2000), pending = c(3000), catalogue = [a,b,pending]
  const policy = { history: [], recommendationSource: { sourceRate: 200000, retainedRate: 0 }, economics: { sourceDurationSeconds: 100 } }
  const cache = createOptimStreamPosteriorCache()
  const run = (point: typeof a, posteriorCache = cache) => solveOptimStreamProbe(catalogue, [pending], [point],
    [{ point: measured(point,{outputBytes: 100000, vmafP5: 95, vmafMean: 97}), probeMs: 1000 }], 200000, undefined, false, posteriorCache, [], policy)
  expect(run(a)).toEqual(run(a, createOptimStreamPosteriorCache()))
  const changed = run(b)
  expect(changed).toEqual(run(b, createOptimStreamPosteriorCache()))
})

it('keeps the full-domain acquisition phase and exact rate score under restricted nominations', () => {
  const c = (rate:number) => ({ encoder:'libaom_av1',preset:'8',quality:18,measuredBitDepth:10,
    measuredRateControlMode:'libaom-constrained-quality' as const,measuredTargetRateKbps:rate })
  const catalogue=Array.from({length:51},(_,i)=>c(500+i*50))
  const known=[500,1000,2000,3000], cap=250000
  const pending=catalogue.filter(point=>!known.includes(point.measuredTargetRateKbps))
  const rows=known.map((rate,i)=>{
    const q=rate===2000?98:85+10*Math.sqrt((rate-500)/2500)
    return measured(c(rate),{vmafMean:q,vmafP5:rate===2000?95:q-5,
      outputBytes:rate===2000?220000:50000+rate*70,sampledDurationSeconds:1,
      encodingDurationMs:1000+i*100})
  })
  const run=(domain:typeof catalogue, eligible:typeof pending, deferRestrictedForecasts=false)=>{
    const onRecommendationPhase=vi.fn()
    const result=solveOptimStreamProbe(domain,eligible,rows,rows.map((point,i)=>({point,probeMs:1000+i*100})),cap,
      undefined,false,createOptimStreamPosteriorCache(),[],{
        history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
        recommendationAcquisition:true,recommendationSource:{sourceRate:cap,retainedRate:0},
        economics:{sourceDurationSeconds:10},deferRestrictedForecasts,onRecommendationPhase})
    return {result,phase:onRecommendationPhase.mock.lastCall![0]}
  }
  const exhaustive=run(catalogue,pending)
  const winner=exhaustive.result!.point.measuredTargetRateKbps
  const selected=pending.filter(point=>point.measuredTargetRateKbps===winner)
  expect(selected).toHaveLength(1)
  const restricted=run(catalogue,selected,true)
  expect(restricted.result!.point).toEqual(exhaustive.result!.point)
  expect(restricted.result!.gainPerSecond).toBe(exhaustive.result!.gainPerSecond)
  expect(restricted.phase.phase).toBe(exhaustive.phase.phase)
  expect(restricted.phase.optimalityCertified).toBe(false)
  expect(restricted.phase.total).toBe(pending.length)
  expect(restricted.phase.remainingUtility).toBeUndefined()
})


it('admits four-axis fast feasible alternatives before whole-domain quality coverage', () => {
  // Synthetic conditional rate/quality contrasts represent the observed failure
  // pattern: a fast oversize hardware probe and slower feasible software anchor.
  const sw = (preset: string, quality: number): CandidateEncodingParameters => ({ encoder:'libaom_av1', preset, quality, measuredBitDepth:10 })
  const hw = (quality: number): CandidateEncodingParameters => ({ encoder:'qsv_h265', gpuId:'intel', preset:'slow', quality, measuredBitDepth:10 })
  const anchor = sw('4',37)
  const oversized = hw(23), hardwareFeasible = hw(30), faster = hw(27), higherQuality = sw('4',36), other = hw(40)
  const rows = [
    measured(anchor,{outputBytes:86,vmafMean:96.4,vmafP5:94.3,encodingDurationMs:13800}),
    measured(oversized,{outputBytes:159,vmafMean:97.5,vmafP5:95.9,encodingDurationMs:800}),
    measured(hardwareFeasible,{outputBytes:55,vmafMean:92.8,vmafP5:90.0,encodingDurationMs:760}),
  ]
  const catalogue=[anchor,oversized,hardwareFeasible,faster,higherQuality,other]
  const run = (evidence: MeasuredCandidate[], eligible: CandidateEncodingParameters[], domain = catalogue) => {
    const onRecommendationPhase=vi.fn()
    const result=solveOptimStreamProbe(domain,eligible,evidence,evidence.map(row=>({point:row,probeMs:row.encoder==='qsv_h265'?2500:7000})),100,
      undefined,false,createOptimStreamPosteriorCache(),[],{
        history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',recommendationAcquisition:true,
        jointActionAcquisition:true,recommendationSource:{sourceRate:100,retainedRate:0},economics:{sourceDurationSeconds:10},
        deferRestrictedForecasts:true,activateStopping:true,onRecommendationPhase})
    return {result,phase:onRecommendationPhase.mock.lastCall![0]}
  }
  const active=run(rows,[faster,higherQuality])
  expect(active.phase.phase).toBe('quality-discovery')
  expect(active.phase.coverage).toBe('incomplete')
  expect([faster,higherQuality]).toContainEqual(active.result?.point)
  expect(active.result?.prediction?.recommendationAcquisition).toBeUndefined()
  // Higher quality remains a valued, legal action on the same frozen geometry;
  // it is not filtered out by a speed-first gate or a fabricated time cap.
  const quality=run(rows,[higherQuality])
  expect(quality.result?.point).toEqual(higherQuality)
  expect(quality.phase.phase).toBe('quality-discovery')
  expect(quality.result?.prediction?.recommendationAcquisition).toBeUndefined()
  const noAnchor=run(rows.map(row=>({...row,outputBytes:row.outputBytes*2})),[faster,higherQuality])
  expect(noAnchor.phase.phase).toBe('quality-discovery')
  expect(noAnchor.result?.prediction?.recommendationAcquisition).toBeUndefined()
  const softwareLower=sw('8',43), softwareNear=sw('8',38)
  const noEffortRows=[...rows,measured(softwareLower,{outputBytes:62,vmafMean:94.4,vmafP5:90.2}),
    measured(softwareNear,{outputBytes:84,vmafMean:95.9,vmafP5:92.7})].map(row=>({...row,encodingDurationMs:undefined}))
  const noEffort=run(noEffortRows,[faster,higherQuality],[...catalogue,softwareLower,softwareNear])
  expect(noEffort.phase.phase).toBe('quality-discovery')
  expect(noEffort.result?.prediction?.recommendationAcquisition).toBeUndefined()
})

it('prices only missing strict windows after Freedom cold-lane timing and keeps an unpriced legal coordinate unresolved', () => {
  const cheap=point('fast',24), cheapNext=point('fast',25)
  const cold:CandidateEncodingParameters={encoder:'libaom_av1',preset:'0',quality:56,measuredBitDepth:10}
  const row=measured(cheap,{vmafMean:95,vmafP5:90,outputBytes:60,sampledDurationSeconds:3})
  const cap=100, cheapMs=13000, coldSlotMs=56906
  const run=(eligible:CandidateEncodingParameters[],coldMeasured:boolean)=>solveOptimStreamProbe([cheap,cheapNext,cold],eligible,[row],
    [{point:row,probeMs:cheapMs}],cap,{remainingMs:300000,enforceDispatchFit:true},false,createOptimStreamPosteriorCache(),[],{
      history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',recommendationAcquisition:true,
      recommendationSource:{sourceRate:cap,retainedRate:0},economics:{sourceDurationSeconds:180},
      tuningWindowCosts:{observations:()=>[{point:cheap,elapsedMs:cheapMs,durationSeconds:3},...(coldMeasured?[{point:cold,elapsedMs:coldSlotMs,durationSeconds:1}]:[])],
        remainingSeconds:key=>key===candidateEncodingKey(cold)&&coldMeasured?2:3,
        isPending:key=>key===candidateEncodingKey(cold)&&coldMeasured}})
  const unknown=run([cold],false)
  expect(unknown?.point).toEqual(cold)
  expect(unknown?.expectedProbeMs).toBeUndefined()
  expect(unknown?.completionProbability).toBeUndefined()
  expect(unknown?.gainPerSecond).toBeUndefined()
  const pending=run([cold],true), affordable=run([cheapNext],true)
  expect(pending?.point).toEqual(cold)
  expect(pending?.expectedProbeMs).toBeGreaterThan(coldSlotMs)
  expect(affordable?.point).toEqual(cheapNext)
  expect(affordable?.expectedProbeMs).toBeUndefined()
  expect(affordable?.gainPerSecond).toBeUndefined()
})

it('leaves unsupported timing extrapolation unpriced and admits a newly supported chronological prefix', () => {
  // Physical one-window receipts, in reveal order; the later CQ13.5 timing is withheld.
  const base={encoder:'nvenc_h265',gpuId:'device',preset:'p6',measuredBitDepth:10 as const}
  const data=[[25.5,3279.5271,321893,86.27136,83.873103],[26,3885.2327,281597,85.591978,83.106494],
    [.5,3813.1174,1582815,92.66287,90.618434]]
  const rows=data.map(([quality,,outputBytes,vmafMean,vmafP5])=>measured({...base,quality},
    {outputBytes,vmafMean,vmafP5,sampledDurationSeconds:1.001}))
  const outside={...base,quality:.5},inside={...base,quality:13.5}
  const catalogue=[...data.map(([quality])=>({...base,quality})),inside],cache=createOptimStreamPosteriorCache()
  const run=(point:CandidateEncodingParameters,count:number,groups?:number,multiplier=2)=>solveOptimStreamProbe(catalogue,[point],rows.slice(0,count),
    rows.slice(0,count).map((point,i)=>({point,probeMs:data[i][1]})),2000000,{remainingMs:300000,enforceDispatchFit:true},false,cache,[],{
      history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
      recommendationAcquisition:true,traceDispatchedForecasts:true,recommendationSource:{sourceRate:2000000,retainedRate:0},economics:{sourceDurationSeconds:2400},
      tuningWindowCosts:{observations:()=>rows.slice(0,count).map((point,i)=>({point,elapsedMs:data[i][1],durationSeconds:1.001})),
        remainingSeconds:()=>3.003,nextWindowSeconds:()=>1.001,isPending:()=>false,
        ...(groups!==undefined?{qualifiedTimingSupport:()=>({upperMultiplier:multiplier,verifiedIndependentTitleGroups:groups,supportEvidenceIdentity:'a'.repeat(64)})}:{})}
    })
  const unsupported=run(outside,2)
  expect(unsupported?.point).toEqual(outside)
  expect(unsupported?.expectedProbeMs).toBeUndefined()
  expect(unsupported?.prediction?.probeWallMs).toBeUndefined()
  expect(unsupported?.gainPerSecond).toBeUndefined()
  expect(unsupported?.timingTrace).toMatchObject({predictionClass:'extrapolation-shadow',cqBracketDistance:25})
  expect(run(outside,2,18)?.expectedProbeMs).toBeUndefined()
  const independentlyQualified=run(outside,2,19)
  expect(independentlyQualified?.expectedProbeMs).toBeGreaterThan(0)
  expect(independentlyQualified?.timingTrace?.qualifiedSupport?.upperMultiplier).toBe(2)
  expect(run(outside,2,19,1e9)).toBeUndefined()
  expect(run(inside,2)?.expectedProbeMs).toBeUndefined()
  const supported=run(inside,3)
  expect(supported?.point).toEqual(inside)
  expect(supported?.expectedProbeMs).toBeGreaterThan(1000)
  expect(supported?.expectedProbeMs).toBeLessThan(30000)
  expect(supported?.completionProbability).toBeUndefined()
  expect(supported?.timingTrace).toMatchObject({predictionClass:'bracket-supported',cqBracketDistance:0})
})

describe('strict ordinary feasibility probability', () => {
  it.each([
    [-1, 0, 1], [0, 0, 0], [1, 0, 0],
  ])('handles zero variance strictly for mean=%s', (mean, sd, expected) => {
    expect(Math.exp(strictLogRateFeasibilityProbability(mean, sd))).toBe(expected)
  })

  it('uses the continuous CDF at zero mean for positive tiny variance', () => {
    expect(Math.exp(strictLogRateFeasibilityProbability(0, Number.EPSILON / 2))).toBeCloseTo(0.5, 8)
  })

  it('recognizes the exact weighted panel proof without a fabricated raw-byte prefix', () => {
    const cap=1849676.8015391792
    const bound={...point('p1',1),weightedPanelRateLowerBound:1953191}
    expect(optimStreamSizeLowerBoundExceedsCap(bound,cap)).toBe(true)
    expect(optimStreamSizeLowerBoundExceedsCap({...bound,weightedPanelRateLowerBound:cap},cap)).toBe(false)
    expect(optimStreamSizeLowerBoundExceedsCap({...bound,weightedPanelRateLowerBound:NaN},cap)).toBe(false)
  })
})


it('ranks first-window nominations by the active phase even with a high anchor', async () => {
  const {optimStreamRecommendationTier,optimStreamRecommendationPrimaryGate,optimStreamSpaceSaverAdmission} =
    await import('@main/services/MeasuredOptimizationPolicy')
  const saver=point('p5',26), high=point('p5',27)
  const seeds=[28,29,30,31,32,33].map(q=>point('p5',q))
  const rows=seeds.map((p,i)=>measured(p,{outputBytes:50-i*3,vmafMean:97-i*.2,vmafP5:94-i*.3,encodingDurationMs:3000-i*100}))
  const project={sourceBytes:1000,durationSeconds:10,retainedBytesPerSecond:20}
  const primaryQualityGate=optimStreamRecommendationPrimaryGate('balanced')
  const spaceSaverAdmission=optimStreamSpaceSaverAdmission('balanced',project.sourceBytes)!
  const recommendationTier=(row:MeasuredCandidate)=>optimStreamRecommendationTier(row,'balanced',80,project)
  expect(rows.every(row=>recommendationTier(row)==='high')).toBe(true)
  const windows=[
    {point:saver,upperMean:97.83,upperP5:89.32,elapsedMs:1000,durationSeconds:1},
    {point:high,upperMean:98.46,upperP5:92.21,elapsedMs:1000,durationSeconds:1},
  ]
  const run=(priced:boolean,remainingMs:number,eligible=[saver,high],prefix=windows,allowBounded=false,forecastModel:'gp'|'linear-cq'='gp')=>{
    let phase:string|undefined
    const coverageQueries: string[] = []
    const result=solveOptimStreamProbe([...seeds,saver,high],eligible,[...rows,...prefix.map(row=>row.point)],rows.map(point=>({point,probeMs:1000})),
      80,{remainingMs,enforceDispatchFit:true},false,createOptimStreamPosteriorCache({forecastModel}),[],{
        history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
        recommendationAcquisition:true,recommendationTier,primaryQualityGate,spaceSaverAdmission,
        recommendationSource:{sourceRate:100,retainedRate:20,sourceBytes:1000},economics:{sourceDurationSeconds:10},
        allowBoundedUnknownObservation:allowBounded,
        onRecommendationPhase:value=>{phase=value.phase},pendingLaneCoverage:(candidate,key)=>{
          expect(key).toBe(candidateEncodingKey(candidate))
          coverageQueries.push(key)
          return key===candidateEncodingKey(saver)
        },
        tuningWindowCosts:{observations:()=>priced?prefix:[{point:seeds[0],elapsedMs:1000,durationSeconds:1}],
          remainingSeconds:()=>10,nextWindowSeconds:()=>1,isPending:key=>prefix.some(row=>candidateEncodingKey(row.point)===key),
          screening:{gates:[spaceSaverAdmission.qualityGate,primaryQualityGate],windowSeconds:()=>1,observations:()=>prefix}}
      })
    expect(coverageQueries.every(key=>eligible.some(candidate=>candidateEncodingKey(candidate)===key))).toBe(true)
    return {phase,point:result?.point,cost:result?.expectedProbeMs,coverage:result?.coverageBootstrap,result,coverageQueries,
      gain:result?.prediction?.qualityDiscoveryAcquisition?.qualityGainPerSecond}
  }
  // The linear timing/quality predictions may choose either qualified
  // recommendation continuation; a lower-tier-only result must not enter
  // high-tier discovery or override a rejected lower continuation.
  const linearAll=run(true,3000,[saver,high],windows,false,'linear-cq')
  expect(linearAll.phase).toBe('recommendation-search')
  expect([saver,high]).toContainEqual(linearAll.point)
  const linearRejected=run(true,3000,[saver,high],[{...windows[0],upperP5:87},windows[1]],false,'linear-cq')
  expect(linearRejected.point).toEqual(high)
  const linearUnpriced=run(false,3000,[saver,high],windows,false,'linear-cq')
  expect(linearUnpriced.phase).toBe('quality-discovery')
  expect(linearUnpriced.point).toEqual(high)
  expect(linearUnpriced.cost).toBeUndefined()
  const all=run(true,3000)
  expect(all).toMatchObject({phase:'recommendation-search',point:saver,coverage:true})
  expect(all.coverageQueries).toEqual([candidateEncodingKey(high)])
  expect(run(true,3000,[high]).coverageQueries).toEqual([candidateEncodingKey(high)])
  expect(run(true,3000,[saver,high],[{...windows[0],upperP5:87},windows[1]]))
    .toMatchObject({phase:'recommendation-search',point:high,coverage:true})
  expect(run(false,3000)).toMatchObject({phase:'quality-discovery',point:high,cost:undefined,coverage:true})
  expect(run(false,3000,[saver])).toMatchObject({phase:'quality-discovery',point:undefined})
  // A separate prefix leaves room above the measured P5 anchor.
  const supported=run(true,60000,[saver,high],[{...windows[1],upperP5:98}])
  expect(supported).toMatchObject({phase:'quality-discovery',point:high})
  expect(supported.gain?.[1]).toBeGreaterThan(0)
  const mixed=run(true,60000,[saver,high],[{...windows[1],upperP5:98}],true)
  const unbounded=supported
  expect(mixed.phase).toBe('quality-discovery')
  expect(mixed.point).toEqual(saver)
  const protectedAction=mixed.result?.boundedUnknownTiming?.protectedAction
  expect(unbounded.point).toEqual(high)
  expect(protectedAction).toMatchObject({kind:'probe',candidateKey:candidateEncodingKey(unbounded.point!),
    qualityGainPerSecond:unbounded.result?.prediction?.qualityDiscoveryAcquisition?.qualityGainPerSecond})
  expect(protectedAction?.costSeconds).toBeCloseTo(10,4)
  expect(protectedAction?.dispatchReservationSeconds).toBe(protectedAction?.costSeconds)
  const reversed=run(true,60000,[high,saver],[{...windows[1],upperP5:98}],true)
  expect(reversed.point).toEqual(mixed.point)
  expect(reversed.result?.boundedUnknownTiming?.protectedAction).toEqual(protectedAction)
  // Enabling unknown-timing exploration must not displace a genuinely priced
  // quality action when every candidate already has timing support.
  const pricedPrefix=[windows[0],{...windows[1],upperP5:98}]
  const ordinary=run(true,60000,[saver,high],pricedPrefix)
  const noUnpriced=run(true,60000,[saver,high],pricedPrefix,true)
  expect(ordinary.point).toBeDefined()
  expect(ordinary.cost).toBeGreaterThan(0)
  expect(noUnpriced.point).toEqual(ordinary.point)
  expect(noUnpriced.cost).toEqual(ordinary.cost)
  expect(noUnpriced.gain).toEqual(ordinary.gain)
  expect(noUnpriced.result?.boundedUnknownTiming).toBeUndefined()
})

it('uses distinct actual local-censor elapsed exposure only to break unpriced survival ties', () => {
  // Retained E11 SEARCH132 elapsed receipts; a reduced catalogue isolates the
  // nomination rule, not a full native search replay.
  const a = (quality:number):CandidateEncodingParameters => ({encoder:'libaom_av1',preset:'0',quality,measuredBitDepth:8})
  const b = (quality:number):CandidateEncodingParameters => ({encoder:'nvenc_av1',gpuId:'device',preset:'p1',quality,measuredBitDepth:8})
  const observed:CandidateEncodingParameters={encoder:'libx265',preset:'medium',quality:24,measuredBitDepth:8}
  const anchor:CandidateEncodingParameters={encoder:'qsv_h265',gpuId:'anchor-device',preset:'fast',quality:12,measuredBitDepth:8}
  const anchorMeasurement=measured(anchor,{vmafMean:97,vmafP5:94})
  const candidates=[a(10),b(10)], catalogue=[observed,a(1),a(11),b(1),...candidates,anchor]
  const gate={vmafMean:93,vmafP5:88}
  const c1={point:a(1),elapsedMs:282101,durationSeconds:1,receiptIdentity:'physical-a1'}
  const c2={point:a(11),elapsedMs:129960,durationSeconds:1,receiptIdentity:'physical-a2'}
  const other={point:b(1),elapsedMs:400000,durationSeconds:1,receiptIdentity:'comparison-b1'}
  let timing:OptimStreamRecommendationPhase['objectiveTiming']
  const run=(censors:typeof c1[],eligible=candidates)=>solveOptimStreamProbe(catalogue,eligible,[anchor],[{point:anchorMeasurement,probeMs:785.705}],
    2000000,{remainingMs:600000,enforceDispatchFit:true},false,createOptimStreamPosteriorCache(),[],{
      history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
      recommendationAcquisition:true,primaryQualityGate:gate,
      recommendationTier:row=>optimStreamRecommendationTier(row,'balanced',2000000),
      recommendationSource:{sourceRate:2000000,retainedRate:0},economics:{sourceDurationSeconds:2400},
      onRecommendationPhase:phase=>{timing=phase.objectiveTiming},
      tuningWindowCosts:{observations:()=>[{point:observed,elapsedMs:785.705,durationSeconds:1}],
        rightCensoredObservations:()=>censors,remainingSeconds:()=>3,nextWindowSeconds:()=>1,isPending:()=>false,
        screening:{gates:[gate],windowSeconds:()=>1,observations:()=>[
          {point:observed,upperMean:74.620549,upperP5:71.683878,elapsedMs:785.705,durationSeconds:1}
        ]}}
    })
  let reads=0
  Object.defineProperty(candidates[0],'measuredBitDepth',{enumerable:true,get(){reads++;return 8}})
  const initial=run([])
  // The eleventh bit-depth read built a screening coordinate for an unseen lane.
  expect(reads).toBeLessThan(11)
  expect(initial?.point).toEqual(a(10))
  expect(run([c1])?.point).toEqual(b(10))
  expect(timing).toMatchObject({timingFamilyLookups:1,screeningCensorLookups:2,screeningPredictionCalls:2,screeningRateBoundOmissions:0})
  expect(run([c1],[...candidates].reverse())?.point).toEqual(b(10))
  expect(timing).toMatchObject({timingFamilyLookups:1,screeningCensorLookups:2,screeningPredictionCalls:2,screeningRateBoundOmissions:0})
  expect(run([other,c1,c1])?.point).toEqual(a(10))
  expect(run([other,c1,c2])?.point).toEqual(b(10))
  expect(run([c1])?.expectedProbeMs).toBeUndefined()
})


it('uses the strict rate ceiling only for an unseen loser in the same screening ranking', () => {
  const observed:CandidateEncodingParameters={encoder:'x265',preset:'medium',quality:26,measuredBitDepth:8}
  const a:CandidateEncodingParameters={encoder:'nvenc_av1',gpuId:'device',preset:'p1',quality:1,measuredBitDepth:10}
  const worse={...a,quality:1.5}, better={...a,preset:'p2',quality:1.5},cap=1849676.8015391792
  const proof={...a,weightedPanelRateLowerBound:8798150/.5/(1.001/.5+1.001+1.001/(1/6))}
  const gate={vmafMean:93,vmafP5:88}
  const high=(point:CandidateEncodingParameters)=>({point,upperMean:100,upperP5:100,elapsedMs:785.705,durationSeconds:1.001})
  const run=(eligible:CandidateEncodingParameters[],known=false,posteriorCache=createOptimStreamPosteriorCache())=>{
    const forecasts:import('@main/services/OptimStreamObjective').OptimStreamAdaptiveForecast[]=[]
    let phase:OptimStreamRecommendationPhase|undefined
    const result=solveOptimStreamProbe([observed,a,...eligible],eligible,[],[],cap,{remainingMs:600000,enforceDispatchFit:true},false,posteriorCache,[proof],{
      history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',recommendationAcquisition:true,
      primaryQualityGate:gate,recommendationTier:()=>undefined,recommendationSource:{sourceRate:cap,retainedRate:0},economics:{sourceDurationSeconds:2641.408},
      onForecast:x=>forecasts.push(x),collectForecastMarginals:true,onRecommendationPhase:x=>{phase=x},
      tuningWindowCosts:{observations:()=>[{point:observed,elapsedMs:785.705,durationSeconds:1.001}],remainingSeconds:()=>3.003,
        nextWindowSeconds:()=>1.001,isPending:()=>false,screening:{gates:[gate],windowSeconds:()=>1.001,
          observations:()=>known?[high(observed),high(worse)]:[high(observed)]}}})
    return {result,forecasts,phase:phase!}
  }
  const cache=createOptimStreamPosteriorCache()
  const forward=run([better,worse],false,cache), reverse=run([worse,better])
  expect(forward.result?.point).toEqual(better)
  expect(reverse.result).toEqual(forward.result)
  expect(forward.phase.objectiveTiming?.screeningRateBoundOmissions).toBeGreaterThan(0)
  // This unseen lane uses global screening survival, never a lazy lane fit.
  expect(forward.phase.objectiveTiming?.screeningFitGeneratorCalls).toBe(0)
  expect(forward.phase.objectiveTiming?.screeningPredictionCalls).toBeLessThan(reverse.phase.objectiveTiming!.screeningPredictionCalls!)
  const byKey=(x:typeof forward)=>x.forecasts.map(f=>[candidateEncodingKey(f.point),f]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))
  expect(byKey(forward)).toEqual(byKey(reverse))
  const warm=run([better,worse],false,cache)
  expect(warm.result).toEqual(forward.result)
  expect(byKey(warm)).toEqual(byKey(forward))
  // The exact known first-window survivor is not capped by a rate forecast.
  const known=run([better,worse],true)
  expect(known.result?.point).toEqual(worse)
  expect(known.phase.objectiveTiming?.screeningPredictionCalls).toBeGreaterThanOrEqual(2)
})

it('promotes size-plausible unpriced candidates over equal quality survival after exact rate evidence', () => {
  const observed:CandidateEncodingParameters={encoder:'x265',preset:'medium',quality:26,measuredBitDepth:8}
  const a:CandidateEncodingParameters={encoder:'nvenc_av1',gpuId:'device',preset:'p1',quality:1,measuredBitDepth:10}
  const nextA={...a,quality:1.5}
  const nextB={...a,preset:'p2',quality:1.5}
  const eligible=[nextA,nextB],catalogue=[observed,a,...eligible],cap=1849676.8015391792
  // Controlled equal high-survival support isolates the rate-ranking decision.
  const gate={vmafMean:93,vmafP5:88}
  const run=(bounds:import('@main/services/OptimStreamObjective').OptimStreamSizeLowerBound[])=>solveOptimStreamProbe(catalogue,eligible,[],[],
    cap,{remainingMs:600000,enforceDispatchFit:true},false,createOptimStreamPosteriorCache(),bounds,{
      history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
      recommendationAcquisition:true,primaryQualityGate:gate,recommendationTier:()=>undefined,
      recommendationSource:{sourceRate:cap,retainedRate:0},economics:{sourceDurationSeconds:2641.408},
      tuningWindowCosts:{observations:()=>[{point:observed,elapsedMs:785.705,durationSeconds:1.001}],
        remainingSeconds:()=>3.003,nextWindowSeconds:()=>1.001,isPending:()=>false,
        screening:{gates:[gate],windowSeconds:()=>1.001,observations:()=>[
          {point:observed,upperMean:100,upperP5:100,elapsedMs:785.705,durationSeconds:1.001}
        ]}}
    })
  expect(run([])?.point).toEqual(nextA)
  // CQ1's actual first-window weighted rate lower bound in SEARCH133.
  const proof={...a,weightedPanelRateLowerBound:8798150/.5/(1.001/.5+1.001+1.001/(1/6))}
  expect(run([proof])?.point).toEqual(nextB)
})

it('conditions main quality on the latest single prefix censor while first-window survival retains its label',()=>{
  const a=point('p1',20),b=point('p1',21),cap=100,gate={vmafMean:95,vmafP5:92}
  const first={upperMean:99.45985045370371,upperP5:95.065262}
  const latest={status:'qualified' as const,observedSlots:2,upperMean:94.59607839814814,upperP5:85.83653}
  const run=(support:any,screen=first)=>{
    const forecasts:import('@main/services/OptimStreamObjective').OptimStreamAdaptiveForecast[]=[]
    solveOptimStreamProbe([a,b],[b],[a],[],cap,undefined,false,createOptimStreamPosteriorCache(),[],{
      history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
      recommendationAcquisition:true,recommendationTier:()=>undefined,primaryQualityGate:gate,
      recommendationSource:{sourceRate:100,retainedRate:0},economics:{sourceDurationSeconds:10},
      onForecast:x=>forecasts.push(x),collectForecastMarginals:true,
      tuningWindowCosts:{observations:()=>[{point:a,elapsedMs:1000,durationSeconds:1}],remainingSeconds:()=>2,
        nextWindowSeconds:()=>1,isPending:()=>false,screening:{gates:[gate],windowSeconds:()=>1,
          observations:()=>[{point:a,...screen,elapsedMs:1000,durationSeconds:1,videoRateLowerBound:50,panelSupport:support}]}}})
    return forecasts.find(row=>candidateEncodingKey(row.point)===candidateEncodingKey(b))?.jointMarginals
  }
  const initial=run(undefined),updated=run(latest)
  // Equivalent current-quality support gives exactly one conditioned row,
  // independent of the first-window survival label.
  expect(updated).toEqual(run(undefined,{upperMean:latest.upperMean,upperP5:latest.upperP5}))
  expect(updated?.p5?.mean).toBeLessThan(initial!.p5!.mean)
  const firstTarget=screeningSurvivalTarget(first.upperMean,first.upperP5,[gate])!
  expect(firstTarget.value).toBeGreaterThanOrEqual(firstTarget.threshold)
  expect(run({status:'unavailable',reason:'missing-verified-prefix'})?.p5).toBeUndefined()
})

it('continues a priced saver-only prefix only in the absence of a priced high-tier action', async()=>{
  const {optimStreamRecommendationPrimaryGate,optimStreamSpaceSaverAdmission}=await import('@main/services/MeasuredOptimizationPolicy')
  const saver=point('p5',20),high=point('p5',21),unknown=point('p1',22)
  const gate=optimStreamRecommendationPrimaryGate('balanced')
  const spaceSaverAdmission=optimStreamSpaceSaverAdmission('balanced',1000)!
  const cap=100
  const windows=[
    {point:saver,upperMean:97.83,upperP5:89.32,elapsedMs:1000,durationSeconds:1,videoRateLowerBound:50},
    {point:high,upperMean:98.46,upperP5:92.21,elapsedMs:1000,durationSeconds:1,videoRateLowerBound:50},
  ]
  const run=(eligible:CandidateEncodingParameters[],prefix:Array<typeof windows[number]&{panelSupport?:import('@main/services/transcoding/MeasuredSamplePlan').SelectedPanelPrefixSupport}>=windows,priced=[saver,high],pending=true,remainingMs=3000)=>{
    let phase:OptimStreamRecommendationPhase|undefined
    const result=solveOptimStreamProbe([saver,high,unknown],eligible,[saver,high],[],cap,{remainingMs,enforceDispatchFit:true},false,createOptimStreamPosteriorCache(),[],{
      history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
      recommendationAcquisition:true,recommendationTier:()=>undefined,primaryQualityGate:gate,spaceSaverAdmission,
      recommendationSource:{sourceRate:100,retainedRate:0,sourceBytes:1000},economics:{sourceDurationSeconds:10},
      onRecommendationPhase:x=>{phase=x},
      tuningWindowCosts:{observations:()=>prefix.filter(row=>priced.includes(row.point)),remainingSeconds:()=>10,
        nextWindowSeconds:()=>1,isPending:key=>pending&&prefix.some(row=>candidateEncodingKey(row.point)===key),
        screening:{gates:[gate,spaceSaverAdmission.qualityGate],windowSeconds:()=>1,observations:()=>prefix}}
    })
    return {result,phase}
  }
  const lower=run([saver])
  expect(lower.result).toMatchObject({point:saver,coverageBootstrap:true})
  expect(lower.result?.expectedProbeMs).toBeGreaterThan(0)
  expect(lower.result?.gainPerSecond).toBeUndefined()
  expect(lower.phase?.phase).toBe('quality-discovery')
  expect(lower.phase?.qualityCompletion).toBe('incomplete')
  expect(run([saver,high]).result?.point).toEqual(high)
  expect(run([high,saver]).result?.point).toEqual(high)
  expect(run([saver,high],windows,[saver]).result?.point).toEqual(saver)
  const latest={status:'qualified' as const,observedSlots:2,upperMean:97,upperP5:89}
  expect(run([saver],[{...windows[0],upperP5:95,panelSupport:latest},windows[1]]).result?.point).toEqual(saver)
  expect(run([saver],[{...windows[0],panelSupport:{status:'unavailable',reason:'missing-verified-prefix'}},windows[1]]).result).toBeUndefined()
  expect(run([saver],windows,[]).result).toBeUndefined()
  expect(run([saver],windows,[saver],false).result).toBeUndefined()
  expect(run([saver],[{...windows[0],upperP5:87},windows[1]]).result).toBeUndefined()
  expect(run([saver],[{...windows[0],upperMean:93,upperP5:88},windows[1]]).result?.point).toEqual(saver)
  expect(run([saver],windows,[saver],true,1).result).toBeUndefined()
})

it('does not let an unselected speculative high price veto a verified priced saver continuation',async()=>{
  // Physical E13 bb05a2d tuning-window receipts, reduced to four observed
  // families and their relevant candidate coordinates. The full catalogue
  // acquired no lower continuation despite 33 qualifying priced prefixes.
  const {selectedPanelPrimaryPrefixSupport,selectedPanelPrimaryUpperBound}=await import('@main/services/transcoding/MeasuredSamplePlan')
  const {createTuningWindowPricing,weightedPanelRateLowerBound}=await import('../../../scripts/optimization-measure-synthetic.mjs')
  const {optimStreamRecommendationPrimaryGate,optimStreamSpaceSaverAdmission}=await import('@main/services/MeasuredOptimizationPolicy')
  const slots=[4,6,8],durations=[1.001,1.001,1.001],probabilities=[1,.25,.25]
  const cap=1937610.9047613277,retainedRate=133480.18827482156,sourceBytes=5468939709
  const gate=optimStreamRecommendationPrimaryGate('balanced'),spaceSaverAdmission=optimStreamSpaceSaverAdmission('balanced',sourceBytes)!
  const rows=[
    {"preset":"p1","quality":0.5,"depth":10,"control":"aq-12","slot":4,"elapsedMs":1325.2199000000037,"outputBytes":1308760,"vmafScores":[95.683543,95.332693,94.521429,93.586481,94.419064,94.305656,94.803916,94.62672,94.345412,95.252058,95.674097,95.925602,96.035154,95.773202,95.594826,95.496263,94.581079,95.065262,95.508564,95.879217,94.411602,95.613356,94.826195,96.066307]},
    {"preset":"p1","quality":0.5,"depth":10,"control":"aq-12","slot":6,"elapsedMs":1800.0910000000076,"outputBytes":1845114,"vmafScores":[96.756889,95.067537,94.907627,93.939226,95.16127,92.298888,91.422966,90.222902,88.162531,88.409548,88.204179,85.351969,87.086025,86.672501,85.86125,87.071643,87.026797,84.67075,86.439903,86.387423,85.83653,87.07943,87.469022,85.849503]},
    {"preset":"p1","quality":45,"depth":10,"control":"aq-12","slot":4,"elapsedMs":1121.1852000000072,"outputBytes":48153,"vmafScores":[63.881636,63.486257,64.593263,59.362003,56.138329,62.380954,62.496244,63.67525,63.004155,63.413755,66.87124,69.375878,66.258955,66.930402,68.911648,66.03457,67.896052,69.6868,67.81299,70.550849,66.278607,66.659052,65.749006,67.730416]},
    {"preset":"p3","quality":15.5,"depth":8,"control":"lookahead-32+gop-240","slot":4,"elapsedMs":1157.9720999999845,"outputBytes":1019786,"vmafScores":[92.179851,91.58374,90.517299,89.801974,90.756919,90.064371,90.499272,90.416645,90.354152,90.467742,90.759528,91.028452,91.525134,91.228661,91.615387,91.58398,91.253313,91.437651,92.784382,92.012165,90.691134,91.835413,92.130708,93.131573]},
    {"preset":"p5","quality":16,"depth":8,"control":"lookahead-level-3+b-frames-3","slot":4,"elapsedMs":1379.538600000029,"outputBytes":1345787,"vmafScores":[93.894882,92.315333,91.686335,90.611779,92.020457,90.767695,91.266731,91.436467,91.097515,91.476989,91.373946,91.959628,92.790635,91.906058,91.567228,91.681041,92.131,91.370495,92.484702,91.833958,91.14156,91.81261,91.801622,93.047267]},
  ]
  const candidate=(preset:string,quality:number,measuredBitDepth:number,measuredEncoderControl:string):CandidateEncodingParameters=>({
    encoder:'nvenc_h265',gpuId:'win-d3d11-10de-2c05',preset,quality,measuredBitDepth,measuredEncoderControl})
  const states=new Map<string,{point:CandidateEncodingParameters;windows:Map<number,{elapsedMs:number;durationSeconds:number;outputBytes:number;primaryPanelSample:{sampleIndex:number;sampledDurationSeconds:number;vmafScores:number[]}}>}>()
  for(const row of rows){
    const point=candidate(row.preset,row.quality,row.depth,row.control),key=candidateEncodingKey(point)
    const state=states.get(key)??{point,windows:new Map()}
    state.windows.set(row.slot,{elapsedMs:row.elapsedMs,durationSeconds:1.001,outputBytes:row.outputBytes,
      primaryPanelSample:{sampleIndex:slots.indexOf(row.slot),sampledDurationSeconds:1.001,vmafScores:row.vmafScores}})
    states.set(key,state)
  }
  const observations=[...states.values()].map(state=>{
    const first=state.windows.get(slots[0])!,upper=selectedPanelPrimaryUpperBound([first.primaryPanelSample],durations,probabilities)!
    return {point:state.point,elapsedMs:first.elapsedMs,durationSeconds:first.durationSeconds,upperMean:upper.vmafMean,upperP5:upper.vmafP5,
      panelSupport:selectedPanelPrimaryPrefixSupport(slots,durations,probabilities,state.windows),
      videoRateLowerBound:weightedPanelRateLowerBound(state.windows,slots,durations,probabilities)}
  })
  const pricing=createTuningWindowPricing(slots,durations)
  const saver=candidate('p3',15.5,8,'lookahead-32+gop-240')
  const pricedHigh=candidate('p1',5,10,'aq-12'),unpricedHigh=candidate('p5',15.5,8,'lookahead-level-3+b-frames-3')
  const catalogue=[...states.values()].map(s=>s.point).concat(pricedHigh,unpricedHigh)
  const run=(eligible:CandidateEncodingParameters[])=>solveOptimStreamProbe(catalogue,eligible,[...states.values()].map(s=>s.point),[],
    cap,{remainingMs:60000,enforceDispatchFit:true},false,createOptimStreamPosteriorCache(),[],{
      history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',recommendationAcquisition:true,
      recommendationTier:()=>undefined,primaryQualityGate:gate,spaceSaverAdmission,
      recommendationSource:{sourceRate:cap+retainedRate,retainedRate,sourceBytes},economics:{sourceDurationSeconds:2640.608},
      tuningWindowCosts:{observations:()=>[...states.values()].map(s=>({point:s.point,
        elapsedMs:[...s.windows.values()].reduce((sum,r)=>sum+r.elapsedMs,0),durationSeconds:[...s.windows.values()].reduce((sum,r)=>sum+r.durationSeconds,0)})),
        snapshotPricing:()=>pricing.snapshot(states),remainingSeconds:k=>pricing.remainingSeconds(states.get(k)?.windows),
        nextWindowSeconds:k=>pricing.nextWindowSeconds(states.get(k)?.windows),
        isPending:k=>k===candidateEncodingKey(saver),screening:{gates:[gate,spaceSaverAdmission.qualityGate],windowSeconds:()=>durations[0],observations:()=>observations}}
    },new Map([['nvenc_h265',[.5,51]]]))
  const high=run([pricedHigh,unpricedHigh])
  expect(high?.point).toEqual(unpricedHigh)
  expect(high?.expectedProbeMs).toBeUndefined()
  const continued=run([pricedHigh,unpricedHigh,saver])
  expect(continued?.point).toEqual(saver)
  expect(continued?.expectedProbeMs).toBeGreaterThan(0)
  expect(continued?.gainPerSecond).toBeUndefined()
  expect(run([saver,unpricedHigh,pricedHigh])).toEqual(continued)
  const positivePriced=run([pricedHigh,saver])
  expect(positivePriced?.point).toEqual(pricedHigh)
  expect(positivePriced?.expectedProbeMs).toBeGreaterThan(0)
})

it('omits only the inaccessible strict timing channel and predicts it on first qualified family evidence',()=>{
  // Retained E13 physical one-window receipts from bb05a2d; the two
  // controls share the conditional lane but belong to distinct families.
  const a:CandidateEncodingParameters={encoder:'nvenc_h265',gpuId:'win-d3d11-10de-2c05',preset:'p3',quality:15.5,
    measuredBitDepth:8,measuredEncoderControl:'lookahead-32+gop-240'}
  const b={...a,measuredEncoderControl:'lookahead-16+gop-240'}
  const catalogue=Object.freeze([Object.freeze(a),Object.freeze(b)])
  const rows=[{point:a,elapsedMs:1157.9720999999845,durationSeconds:1.001},
    {point:b,elapsedMs:1175.5603999999876,durationSeconds:1.001}]
  const cap=1937610.9047613277,cache=createOptimStreamPosteriorCache()
  const run=(count:number,posteriorCache=cache)=>{
    const forecasts:import('@main/services/OptimStreamObjective').OptimStreamAdaptiveForecast[]=[]
    let phase:OptimStreamRecommendationPhase|undefined,supportCalls=0
    const result=solveOptimStreamProbe(catalogue,[b],[a],[],cap,{remainingMs:60000,enforceDispatchFit:true},false,posteriorCache,[],{
      history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',recommendationAcquisition:true,
      recommendationSource:{sourceRate:cap,retainedRate:0},economics:{sourceDurationSeconds:2640.608},
      traceDispatchedForecasts:true,collectForecastMarginals:true,onForecast:row=>forecasts.push(row),onRecommendationPhase:row=>{phase=row},
      tuningWindowCosts:{observations:()=>rows.slice(0,count),remainingSeconds:()=>2.002,nextWindowSeconds:()=>1.001,isPending:()=>true,
        qualifiedTimingSupport:()=>{supportCalls++;return undefined}}
    })
    const {objectiveTiming,...receipt}=phase!
    return {result,forecasts,receipt,timing:objectiveTiming!,supportCalls}
  }
  const absent=run(1),warmAbsent=run(1)
  expect(absent.result?.point).toEqual(b)
  expect(absent.result?.expectedProbeMs).toBeUndefined()
  expect(absent.result?.timingTrace).toBeUndefined()
  expect(absent.forecasts.find(row=>candidateEncodingKey(row.point)===candidateEncodingKey(b))?.jointMarginals?.logProbeEffort).toBeUndefined()
  expect(warmAbsent.timing.freshChannels).toBe(0)
  // Exactly one candidate has no physical timing bracket. The existing
  // bracket still prices its own coordinate; the absent one has no cost
  // cache entry, not an 'unavailable' cached prediction.
  expect(absent.timing.freshChannels+absent.timing.cachedChannels).toBe(9)
  const supported=run(2),coldSupported=run(2,createOptimStreamPosteriorCache())
  const {timing:_,...warmResult}=supported,{timing:__,...coldResult}=coldSupported
  expect(warmResult).toEqual(coldResult)
  expect(supported.result?.expectedProbeMs).toBeGreaterThan(0)
  expect(supported.result?.timingTrace).toMatchObject({predictionClass:'bracket-supported',cqBracketDistance:0})
  expect(supported.forecasts.find(row=>candidateEncodingKey(row.point)===candidateEncodingKey(b))?.jointMarginals?.logProbeEffort).toBeDefined()
  expect(supported.timing.freshChannels+supported.timing.cachedChannels).toBe(10)
})
