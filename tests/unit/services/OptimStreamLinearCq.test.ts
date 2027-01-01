import { expect, it } from 'vitest'
import { createOptimStreamPosteriorCache, fitHierarchicalChannel, linearCqBasisCovariance, createLinearCqContextIndex, solveOptimStreamProbe } from '@main/services/OptimStreamObjective'

const controls = new Set<string>()
const point = (numeric: number, source = '') => ({ source, logCapRatio: 0, coordinate: {
  point: { encoder: 'x265', preset: 'medium', quality: numeric }, numeric,
  categorical: ['x265', undefined, 'medium', undefined, undefined], controls,
} })
const prior = { mean: 0, sd: 1 }
const fit = (rows: Parameters<typeof fitHierarchicalChannel>[0], shared = 0, model: 'gp'|'linear-cq' = 'linear-cq', index?: ReturnType<typeof createLinearCqContextIndex>) => {
  const steps = fitHierarchicalChannel(rows, 'time', { shared, bandwidth: 1 }, prior, model, index)
  let step = steps.next()
  while (!step.done) step = steps.next()
  return step.value
}

it('uses the existing RBF endpoint covariance and exact linear Bayesian posterior moments', () => {
  expect(linearCqBasisCovariance(0, 0)).toBe(1)
  expect(linearCqBasisCovariance(0, 1)).toBe(Math.exp(-.5))
  expect(linearCqBasisCovariance(.5, 1)).toBeCloseTo(.5 * (1 + Math.exp(-.5)), 14)
  const model = fit([{ ...point(0), value: -.3 }, { ...point(1), value: .7 }])
  const left = model.predict(point(0)), right = model.predict(point(1))
  const cross = model.posteriorCovariance(point(0), point(1))
  const middle = model.predict(point(.5))
  expect(left.mean).toBeCloseTo(-.3, 4)
  expect(right.mean).toBeCloseTo(.7, 4)
  expect(middle.mean).toBeCloseTo((left.mean+right.mean)/2, 12)
  expect(middle.sd ** 2).toBeCloseTo((left.sd**2+right.sd**2+2*cross)/4, 12)
  expect(middle.sd).toBeGreaterThan(0)
  expect(middle.sd**2).toBeCloseTo(model.posteriorCovariance(point(.5), point(.5)), 12)
})

it('uses actual censor likelihoods and retains source-conditioned transfer uncertainty', () => {
  const cold = fit([]).predict(point(.5))
  const lower = fit([{ ...point(.5), value: 1, censored: true }]).predict(point(.5))
  const upper = fit([{ ...point(.5), value: -1, upperCensored: true }]).predict(point(.5))
  expect(lower.mean).toBeGreaterThan(cold.mean)
  expect(upper.mean).toBeLessThan(cold.mean)
  expect(lower.sd).toBeGreaterThan(0)
  expect(lower.sd).toBeLessThan(cold.sd)
  expect(upper.mean).toBeCloseTo(-lower.mean, 12)
  const history = [{ ...point(0, 'prior-title'), value: 0 }, { ...point(1, 'prior-title'), value: 2 }]
  expect(fit(history, .5).predict(point(1)).mean).toBeGreaterThan(fit(history, 0).predict(point(1)).mean)
  expect(fit(history, .5).predict(point(.5)).sd).toBeGreaterThan(0)
  expect(createOptimStreamPosteriorCache().forecastModel).toBe('linear-cq')
  expect(createOptimStreamPosteriorCache({ forecastModel: 'gp' }).forecastModel).toBe('gp')
  expect(createOptimStreamPosteriorCache({ forecastModel: 'linear-cq' }).forecastModel).toBe('linear-cq')
})

it('compiles once per interleaved actual context and preserves direct covariance', () => {
  const index = createLinearCqContextIndex()
  const model = fit([{ ...point(0), value: -.3 }, { ...point(1), value: .7 }], .5, 'linear-cq', index)
  const a = point(.25), b = point(.75, 'other-title')
  const c = { ...point(.5), coordinate: { ...point(.5).coordinate, categorical: ['x265', null, 'medium', 10, undefined], controls: new Set(['b','a']) } }
  const d = { ...c, coordinate: { ...c.coordinate, numeric: .75, controls: new Set(['a','b']) } }
  const first = [a,b,c].map(p=>model.predict(p))
  for (const [i,p] of [a,b,c].entries()) expect(model.predict(p)).toEqual(first[i])
  expect(model.predict(d).sd**2).toBeCloseTo(model.posteriorCovariance(d,d), 12)
  expect(index.stats()).toEqual({ contexts: 3, compilations: 3, hits: 4 })
  const different = { ...c, coordinate: { ...c.coordinate, logTargetRate: 1 } }
  model.predict(different)
  expect(index.stats().contexts).toBe(4)
  // A new fitted expert uses the shared identity but never stale coefficients.
  const refit = fit([{ ...point(0), value: 2 }], .5, 'linear-cq', index)
  expect(refit.predict(a).mean).not.toBe(first[0].mean)
  expect(index.stats().compilations).toBe(5)
  const descriptor = { version: 1 as const, contract: 'test', values: [0,0,0,0,0,0] }
  const x = { ...a, sourceContent: descriptor }
  const y = { ...a, sourceContent: { ...descriptor, values: [0,0,0,0,0,1] } }
  expect(index.id(x)).not.toBe(index.id(y))
  expect(index.id(x)).toBe(index.id({ ...x, sourceContent: { ...descriptor } }))
  const p = (categorical: unknown[], controls: string[], logTargetRate?: number) => ({ ...a, coordinate: {
    ...a.coordinate, categorical, controls: new Set(controls), logTargetRate } })
  expect(index.id(p(['x', undefined], ['a,b']))).not.toBe(index.id(p(['x', null], ['a,b'])))
  expect(index.id(p(['x'], ['a,b']))).not.toBe(index.id(p(['x', undefined], ['a,b'])))
  expect(index.id(p(['x'], ['a,b']))).not.toBe(index.id(p(['x'], ['a','b'])))
  expect(index.id(p(['x'], ['a','b']))).toBe(index.id(p(['x'], ['b','a','a'])))
  expect(index.id(p(['x'], ['a'], -0))).toBe(index.id(p(['x'], ['a'], 0)))
  expect(()=>index.id(p(['x', NaN], ['a']))).toThrow('Invalid linear CQ context coordinate')
})

it('retains one existing forecast cache and invalidates linear channels on actual evidence revisions', () => {
  const cache = createOptimStreamPosteriorCache()
  const domain = Object.freeze([20,21,22].flatMap(quality => ['medium','slow'].map(preset=>Object.freeze({encoder:'x265',preset,quality}))))
  const measured = (i: number, outputBytes: number) => ({ ...domain[i], outputBytes, sampledDurationSeconds: 1, encodingDurationMs: 100,
    vmafMean: 97, vmafP5: 96, cambiMean: 1, incompleteMeasurement: false })
  const run = (state: typeof cache, evidence: ReturnType<typeof measured>[]) => {
    const forecasts: unknown[] = [], assessments: unknown[] = [], stops: unknown[] = []
    const attempted = evidence.map(row=>domain.find(p=>p.preset===row.preset&&p.quality===row.quality)!)
    const pending = domain.filter(p=>!attempted.includes(p))
    const result = solveOptimStreamProbe(domain, pending, attempted, evidence.map(point=>({point,probeMs:1000})), 100,
      undefined, !evidence.length, state, [], { history: [], metricModel: 'vmaf_v1.0.16_3d0h', recommendationAcquisition: true,
        recommendationQualityBasis: 'primary-reference', recommendationSource: {sourceRate:100, retainedRate:0},
        economics:{sourceDurationSeconds:180}, collectForecastMarginals:true, onForecast:x=>forecasts.push(x),
        onEconomicAssessment:x=>{ const {objectiveTiming,...receipt}=x; assessments.push(receipt) },
        onEconomicStop:x=>stops.push(x) })
    return { result, forecasts, assessments, stops }
  }
  const cold = run(cache, [])
  expect(cold).toEqual(run(createOptimStreamPosteriorCache({ forecastModel: 'linear-cq' }), []))
  expect([...cache.hierarchical.values()].every(lane=>[...lane.predictions.keys()].every(key=>typeof key==='number'))).toBe(true)
  const evidence = [measured(0,60)]
  const warm = run(cache, evidence)
  expect(warm).toEqual(run(createOptimStreamPosteriorCache({ forecastModel: 'linear-cq' }), evidence))
  expect(cache.packedOrdinalPredictions!.allocatedBytes).toBeGreaterThan(0)
  expect([...cache.hierarchical.values()].every(lane=>lane.predictions.size===0)).toBe(true)
  const before = cache.linearCqContextIndex!.stats()
  expect(run(cache,evidence)).toEqual(warm)
  expect(cache.linearCqContextIndex!.stats().compilations).toBe(before.compilations)
  const revised = [...evidence,measured(2,40)]
  const after = run(cache,revised)
  expect(after).toEqual(run(createOptimStreamPosteriorCache({ forecastModel: 'linear-cq' }), revised))
  expect(after.forecasts).not.toEqual(warm.forecasts)
  expect(cache.linearCqContextIndex!.stats().compilations).toBeGreaterThan(before.compilations)
})
