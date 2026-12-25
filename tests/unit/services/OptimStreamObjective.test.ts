import { describe, expect, it, vi } from 'vitest'
import { gaussianAxisIntegral } from '@fluxcommon/optimization'
import * as recommendations from '@main/services/OptimStreamRecommendationSet.mjs'
import { nextOptimStreamProbeAsync, candidateEncodingKey, countResolvedOptimizationCoordinates, createOptimStreamRecommendationAdmission } from '@main/services/MeasuredOptimizationPolicy'
import { optimStreamObjectiveSteps, solveOptimStreamProbe, boundedQualityImprovement, createOptimStreamPosteriorCache, softCompressionSlope, logBoundedQualityImprovement, logNormalCdf, lowerBoundGaussianUpdate, calibratedAdaptiveParetoGap, titleLaneQualityPrior } from '@main/services/OptimStreamObjective'
import { createOptimizationSolver } from '@main/services/OptimizationSolver'
import type { CandidateEncodingParameters, MeasuredCandidate } from '@main/services/MeasuredOptimizationPolicy'

const point = (preset: string, quality: number): CandidateEncodingParameters => ({
  encoder: 'encoder', gpuId: 'device', preset, quality, measuredBitDepth: 10,
})
const measured = (p: CandidateEncodingParameters, overrides: Partial<MeasuredCandidate> = {}): MeasuredCandidate => ({
  ...p, sampledDurationSeconds: 1, outputBytes: 80, encodingDurationMs: 3000,
  vmafP5: 90, vmafMean: 96, cambiMean: 0, ...overrides,
})

describe('objective-driven OptimStream proposals', () => {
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
    expect(await nextOptimStreamProbeAsync(undefined, domain, [], new Set(), options)).toEqual(nvenc)
    const onDecision = vi.fn()
    const cold = await nextOptimStreamProbeAsync(undefined, domain, [], new Set(), { ...options, warmStarts: [] })
    expect(await nextOptimStreamProbeAsync(undefined, domain, [], new Set(),
      { ...options, warmStarts: [crossSource], onDecision })).toEqual(cold)
    expect(onDecision.mock.calls[0][0].reason).not.toBe('objective-warm-start')
    const exact = new Set([candidateEncodingKey(nvenc)])
    expect(await nextOptimStreamProbeAsync(undefined, domain, [measured(nvenc)], exact,
      { ...options, firstProbe: true })).toMatchObject({ encoder: 'qsv_h265' })
    const economicCoverage = await nextOptimStreamProbeAsync(undefined, domain, [measured(nvenc)], exact, {
      ...options, firstProbe: true,
      feasibilityPolicy: { history: [], economics: { sourceDurationSeconds: 1000, bytesPerComputeSecond: 1 } },
    })
    expect(economicCoverage?.encoder).toBe('qsv_h265')
    const priorQsv = measured(qsv)
    const attempted = new Set([candidateEncodingKey(qsv)])
    expect(await nextOptimStreamProbeAsync(undefined, domain, [priorQsv], attempted,
      { ...options, warmStarts: [], firstProbe: false, probeWallMs: new Map([[candidateEncodingKey(qsv), 1000]]) }))
      .toMatchObject({ encoder: 'nvenc_av1' })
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

  it('conditions a Gaussian on the magnitude of a censored lower rate bound', () => {
    const small = lowerBoundGaussianUpdate(0, 1, 0)
    const large = lowerBoundGaussianUpdate(0, 1, 2)
    expect(small.mean).toBeCloseTo(Math.sqrt(2 / Math.PI), 5)
    expect(small.variance).toBeCloseTo(1 - 2 / Math.PI, 5)
    expect(large.mean).toBeGreaterThan(small.mean)
    expect(large.mean).toBeGreaterThan(2)
    expect(large.variance).toBeLessThan(small.variance)
    expect(large.logLikelihood).toBeLessThan(small.logLikelihood)
    expect(lowerBoundGaussianUpdate(0, 1, 40).mean).toBeGreaterThan(40)
  })

  it('ranks tiny constrained improvements in log space instead of underflowing to a tie', () => {
    expect(logNormalCdf(-40)).toBeLessThan(-800)
    const small = logBoundedQualityImprovement(.9, .1, .01)
    const larger = logBoundedQualityImprovement(.9, .2, .01)
    expect(Number.isFinite(small)).toBe(true)
    expect(larger).toBeGreaterThan(small)
    expect(Math.exp(logBoundedQualityImprovement(.9, .9, .1))).toBeCloseTo(.0315627, 5)
    expect(logBoundedQualityImprovement(1, .9, .1)).toBe(-Infinity)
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
    expect(onDecision.mock.calls.at(-1)?.[0].economicAssessment?.objectiveTiming?.freshPredictions).toBe(1)
  })

  it('seeds cold hardware at the same legal family midpoint as Lexico, not the weakest CQ endpoint', async () => {
    const base = { ...point('p5', 20), encoder: 'nvenc_av1', gpuId: 'nvidia' }
    const domain = [1, 20, 31, 45, 63].map(quality => ({ ...base, quality }))
    const decision = vi.fn()
    expect(await nextOptimStreamProbeAsync(undefined, domain, [], new Set(), {
      maximumOutputBytesPerSecond: 100, feasibilityPolicy: { history: [], economics: { sourceDurationSeconds: 100 } },
      onDecision: decision,
    })).toEqual(domain[2])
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
    expect(first.scope).toMatchObject({ stage: 'control-contrast', eligible: 2, pending: 5, retriedUnrestricted: false })
    expect([b,c]).toContainEqual(first.chosen)
    expect(first.forecasts).toBe(5)
    const contrast = await run([measured(a), measured(b, { outputBytes: 60, vmafP5: 88, vmafMean: 94 })])
    expect(contrast.scope).toMatchObject({ stage: 'control-contrast', eligible: 3, pending: 4, retriedUnrestricted: false })
    expect(contrast.chosen).not.toEqual(joint)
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

  it('starts with verified hardware when available, but allows software after the first probe', () => {
    const a = { ...point('first', 20), gpuId: undefined }, b = point('second', 20)
    expect(solveOptimStreamProbe([a, b], [a, b], [], [], 100)?.point).toBe(b)
    expect(solveOptimStreamProbe([a, b], [a], [b], [], 100)?.point).toBe(a)
    expect(solveOptimStreamProbe([a], [a], [], [], 100)?.point).toBe(a)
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
    expect(await nextOptimStreamProbeAsync(undefined, catalogue, [], new Set(), { warmStarts, onDecision })).toEqual(warm)
    expect(onDecision).toHaveBeenLastCalledWith(expect.objectContaining({ reason: 'objective-warm-start', observations: 0 }))
    expect(await nextOptimStreamProbeAsync(undefined, catalogue, [], new Set([candidateEncodingKey(warm)]),
      { warmStarts, firstProbe: true })).toEqual(cold)
    expect(await nextOptimStreamProbeAsync(undefined, catalogue, [measured(software)], new Set([candidateEncodingKey(software)]),
      { warmStarts, firstProbe: true, onDecision })).toEqual(warm)
    expect(onDecision).toHaveBeenLastCalledWith(expect.objectContaining({ reason: 'objective-warm-start', observations: 1 }))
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
    expect(await nextOptimStreamProbeAsync(undefined, catalogue, [], new Set())).toEqual(middle)
    const warmStarts = [{ candidateKey: candidateEncodingKey(warm), probeWallMs: 20 }]
    expect(await nextOptimStreamProbeAsync(undefined, catalogue, [], new Set(), { warmStarts })).toEqual(warm)
    expect(await nextOptimStreamProbeAsync(undefined, catalogue, [], new Set([candidateEncodingKey(warm)]), { warmStarts })).toEqual(middle)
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
    expect(await nextOptimStreamProbeAsync(undefined, catalogue, [cached], new Set([cachedKey]), options)).toEqual(gpu)
    expect(await nextOptimStreamProbeAsync(undefined, [cached, software], [cached], new Set([cachedKey]), options)).toEqual(software)
    expect(await nextOptimStreamProbeAsync(undefined, catalogue, [cached], new Set([cachedKey]), {
      ...options, timeBudget: { ...options.timeBudget, candidateMs: point => point.gpuId === undefined ? 5_000 : 0 },
    })).toEqual(software)
    expect(await nextOptimStreamProbeAsync(undefined, catalogue, [cached], new Set([cachedKey]), {
      ...options, timeBudget: { ...options.timeBudget, enforceDispatchFit: true,
        candidateMs: point => point.gpuId === undefined ? 5_000 : 1 },
    })).toEqual(software)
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
    posteriorRegretScope:'frozen-domain',
    jointOutcomeModel:{axes:['mean','p5','log-rate','log-encode-effort'],observations:1,covarianceAvailable:false},
  })
  expect(decision.recommendationPhase.remainingUtility).toBeCloseTo(1-.96*.9*.2)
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
  const run = (mode?: 'shadow' | 'acquisition', seed?: string) => solveOptimStreamProbe(
    [a, b, c], [c], rows,
    rows.map(point => ({ point, probeMs: 1000 })), 100, undefined, false,
    createOptimStreamPosteriorCache(), [],
    { ...base, ...(mode ? { jointPayoffIntegration: { method: 'monte-carlo' as const, mode, sampleCount: 64, ...(seed===undefined?{}:{seed}) } } : {}) })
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
        recommendationSource:{sourceRate:100,retainedRate:0},recommendationAdmission:createOptimStreamRecommendationAdmission(rows,'balanced',100),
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
      cap,{remainingMs:300000,enforceDispatchFit:true},false,createOptimStreamPosteriorCache(),[],{
        history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'symmetric-filtered',
        recommendationAcquisition:true,primaryQualityGate:{vmafMean:95,vmafP5:92},
        recommendationSource:{sourceRate:cap,retainedRate:0},economics:{sourceDurationSeconds:245.2},
        ...(direct?{}:{recommendationAdmission:createOptimStreamRecommendationAdmission(rows,'balanced',cap)}),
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
  expect(current.result&&candidateEncodingKey(current.result.point)).toBe(retainedKey)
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

it('keeps retained BSG optimistic coverage misses out of first-admission probability', () => {
  // Actual chronological 24 completed weighted panels before the observed
  // p6 CQ12 over-size dispatch, plus the controlled prequential residual
  // reconstructed from 19 prior forecasts of those observed outcomes.
  // This is a finite retained-domain counterfactual, not the full native catalogue.
  const data = [
    ["nvenc_av1","p1",31.5,10,302560,3.0000009,87.91020256666668,79.227952,1.2091939999999999,1559.8524000000016,5378.350699999997,9.0000027,87.91020256666667,79.227952,1.209194,100853.30307734241,0.5199506440148074,91.58370641111112,86.681966],
    ["nvenc_av1","p1",31.5,8,309564,3.0000009,85.09351706666665,74.250776,4.550427711111112,1522.9141,5231.759199999999,9.0000027,85.09351706666665,74.250776,4.550427711111112,103187.9690436093,0.507637881041969,88.42330319999999,80.935322],
    ["nvenc_h265","p1",25.5,8,433272,3.0000009,87.27525113333334,77.349729,3.7822882333333343,1438.3536999999997,5205.463300000005,9.0000027,87.27525113333333,77.349729,3.7822882333333334,144423.95667281302,0.47945108949800647,89.81328994444442,82.575049],
    ["nvenc_h265","p1",25.5,10,427836,3.0000009,89.85916624444444,79.530279,1.070033655555556,1506.961800000001,5308.245600000006,9.0000027,89.85916624444444,79.530279,1.0700336555555556,142611.95721641285,0.5023204493038655,92.92043096666666,84.804833],
    ["x265","medium",26,8,186125,3.0000009,78.51233091111114,67.055373,3.8049152222222213,1166.0240999999733,5848.267200000017,9.0000027,78.5123309111111,67.055373,3.804915222222223,62041.648054172256,0.38867458339761607,82.20494397777777,74.219641],
    ["nvenc_av1","p2",63,8,32616,3.0000009,27.40158915555556,0.616384,3.0736388555555556,1545.631699999998,5267.3288000000175,9.0000027,27.401589155555556,0.616384,3.073638855555555,10871.99673840098,0.5152104121035423,32.99194476666666,2.818299],
    ["nvenc_av1","p2",63,10,32670,3.0000009,28.642955888888896,1.826459,0.9480214777777778,1643.6454999999842,5431.578700000013,9.0000027,28.64295588888889,1.826459,0.9480214777777779,10889.99673300098,0.5478816689688274,34.81200129999999,5.430264],
    ["nvenc_av1","p3",63,8,32298,3.0000009,27.54209798888889,0.78656,3.2444168222222225,1563.2713999999978,5343.420000000013,9.0000027,27.542097988888884,0.78656,3.2444168222222216,10765.996770200969,0.5210903103395729,33.093601522222215,4.244012],
    ["nvenc_av1","p4",63,8,32595,3.0000009,28.723149488888893,3.453744,3.3384844111111116,1604.5922999999602,5443.9418000000005,9.0000027,28.72314948888888,3.453744,3.3384844111111107,10864.996740500977,0.5348639395408049,34.152556755555565,4.491951],
    ["nvenc_av1","p5",63,8,32669,3.0000009,28.32369032222222,1.518902,3.2861201666666666,1587.735799999995,5346.227599999984,9.0000027,28.32369032222222,1.518902,3.2861201666666666,10889.663399767647,0.5292451078931326,33.7116408,4.658852],
    ["nvenc_av1","p6",63,8,32519,3.0000009,28.38879977777778,0.249152,3.391413544444444,1572.514600000024,5345.5113999999885,9.0000027,28.388799777777777,0.249152,3.391413544444444,10839.663414767643,0.5241713760819285,33.90088848888889,4.194758],
    ["nvenc_av1","p7",63,8,32122,3.0000009,28.445988666666672,3.061032,3.3739129444444447,1566.1094000000157,5322.909100000019,9.0000027,28.445988666666665,3.061032,3.3739129444444433,10707.330121134297,0.5220363100557789,33.81734038888888,4.160732],
    ["nvenc_av1","p7",63,10,32437,3.0000009,29.167700022222228,1.579827,1.0005177888888888,1568.1019999999844,5377.47570000001,9.0000027,29.16770002222222,1.579827,1.0005177888888888,10812.330089634306,0.5227005098565085,35.48400371111111,5.723314],
    ["nvenc_av1","p3",63,10,32417,3.0000009,28.51874127777778,2.068409,0.9423990222222224,1788.0040000000154,6379.842000000004,9.0000027,28.518741277777778,2.068409,0.942399022222222,10805.663424967639,0.5960011545329921,34.73686608888889,4.680642],
    ["nvenc_av1","p5",61.5,10,36009,3.0000009,33.417366744444436,5.509914,1.0044049888888888,1801.010500000004,5862.748399999982,9.0000027,33.41736674444444,5.509914,1.0044049888888888,12002.99639910108,0.6003366532323386,39.410391999999995,7.849003],
    ["nvenc_av1","p6",55,10,55137,3.0000009,51.00862419999998,35.065116,1.064423922222222,1834.4774000000325,6064.7886,9.0000027,51.00862419999999,35.065116,1.0644239222222223,18378.994486301654,0.6114922832189925,57.417736966666666,37.510327],
    ["nvenc_av1","p4",27.5,10,418556,3.0000009,91.4067526111111,82.433842,1.2393699888888892,1975.142199999973,6431.004099999991,9.0000027,91.4067526111111,82.433842,1.239369988888889,139518.62481107924,0.6583805358191636,94.1671032,88.93414],
    ["nvenc_av1","p1",63,8,31951,3.0000009,24.5383533,0,3.211479444444444,1880.9159999999974,6350.87030000001,9.0000027,24.538353299999997,0,3.2114794444444437,10650.330138234292,0.6269718119084556,29.949116999999998,0],
    ["nvenc_av1","p1",23.5,8,613642,3.0000009,90.59099576666665,80.058403,4.584477266666666,1888.3292000000074,6234.284699999989,9.0000027,90.59099576666665,80.058403,4.584477266666667,204547.27196915174,0.6294428778338058,92.65630506666665,85.227136],
    ["nvenc_av1","p6",21.5,10,719437,3.0000009,94.59191345555556,87.612634,1.2264758111111114,1811.5368000000017,6446.095700000005,9.0000027,94.59191345555557,87.612634,1.2264758111111111,239812.26138965492,0.6038454188463749,96.07418525555556,91.605318],
    ["nvenc_av1","p4",18.5,10,929485,3.0000009,95.55874421111112,89.343595,1.2043791666666668,1664.127300000022,6112.347899999993,9.0000027,95.5587442111111,89.343595,1.2043791666666666,309828.24038486124,0.5547089335873272,96.63069594444443,92.148534],
    ["nvenc_av1","p6",16,10,1139676,3.0000009,96.24752767777778,90.730354,1.1951327888888887,1595.8470999999845,5563.391200000013,9.0000027,96.24752767777778,90.730354,1.195132788888889,379891.8860324342,0.5319488737486661,97.04258920000001,92.647354],
    ["nvenc_h265","p1",49,8,37413,3.0000009,35.20112816666666,9.205003,2.8348720777777783,1474.524199999927,5183.256200000003,9.0000027,35.20112816666666,9.205003,2.834872077777777,12470.996258701123,0.4915079192142666,40.77693599999999,14.601327],
    ["nvenc_h265","p1",19,8,918986,3.0000009,92.72838181111112,84.87489,3.8041167555555533,1544.1071999999695,5589.512800000026,9.0000027,92.72838181111109,84.87489,3.8041167555555555,306328.57476809423,0.5147022455893162,93.83343589999998,87.658634],
  ] as const
  const gpuId='win-d3d11-10de-2c05',cap=157978.4176182708,sourceRate=42742464/245.2
  const rows=data.map(([encoder,preset,quality,measuredBitDepth,outputBytes,sampledDurationSeconds,vmafMean,vmafP5,cambiMean,
    encodingDurationMs,probeMs,estimatedPopulationSeconds,weightedMean,weightedP5,weightedCambi,videoBytesPerSecond,encodeSecondsPerSampleSecond,structuralMean,structuralP5])=>({
    point:measured({encoder,preset,quality,measuredBitDepth,...(encoder==='x265'?{}:{gpuId})},{
      outputBytes,sampledDurationSeconds,vmafMean,vmafP5,cambiMean,encodingDurationMs,incompleteMeasurement:false,
      stratifiedPanelEvidence:{target:'declared-finite-panel',statisticalCoverage:false,estimatedPopulationSeconds,
        vmafMean:weightedMean,vmafP5:weightedP5,cambiMean:weightedCambi,videoBytesPerSecond,encodeSecondsPerSampleSecond,
        structural:{vmafMean:structuralMean,vmafP5:structuralP5}}}),
    probeMs
  }))
  const measuredPoints=rows.map(r=>r.point)
  const domain:CandidateEncodingParameters[]=[...(['p4','p6'] as const).flatMap(preset=>
    Array.from({length:126},(_,i)=>({encoder:'nvenc_av1',gpuId,preset,quality:(i+1)/2,measuredBitDepth:10 as const}))),
    ...Array.from({length:102},(_,i)=>({encoder:'nvenc_h265',gpuId,preset:'p1',quality:(i+1)/2,measuredBitDepth:10 as const}))]
  const x265Domain=[18,26].map(quality=>({encoder:'x265',preset:'medium',quality,measuredBitDepth:8 as const}))
  const catalogue=[...new Map([...measuredPoints,...domain,...x265Domain].map(point=>[candidateEncodingKey(point),point])).values()]
  const attempted=new Set(measuredPoints.map(candidateEncodingKey)), eligible=domain.filter(point=>!attempted.has(candidateEncodingKey(point)))
  const falsePositive=domain.find(point=>point.encoder==='nvenc_av1'&&point.preset==='p6'&&point.quality===12)!
  const miss={logRate:1.564167735849117,p5:.21452716704030506,mean:.14943991780504162,logCambi:0}
  const run=(observedResiduals:typeof miss)=>{
    let phase:import('@main/services/OptimStreamObjective').OptimStreamRecommendationPhase|undefined
    let target:import('@main/services/OptimStreamObjective').OptimStreamAdaptiveForecast|undefined
    const result=solveOptimStreamProbe(catalogue,eligible,measuredPoints,rows,cap,{remainingMs:300000,enforceDispatchFit:true},false,
      createOptimStreamPosteriorCache(),[],{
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
      recommendationAdmission:createOptimStreamRecommendationAdmission(rows,'balanced',100),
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

it('reports actual joint covariance axes and requested four-axis fallback for mixed timing evidence', async () => {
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
  expect(incomplete.prediction?.recommendationAcquisition?.jointPayoffFallbackReason)
    .toBe('insufficient-paired-degrees-of-freedom')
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

it('preserves the marginal and labels rank-deficient paired effort as unidentifiable in the real objective',async()=>{
  const rows=Array.from({length:6},(_,i)=>measured(point('p5',20+i),{vmafMean:100-i,vmafP5:100-i,
    outputBytes:100*Math.exp(-.5-.1*i),encodingDurationMs:1000*(3+i)}))
  rows.push(measured(point('p5',30),{vmafMean:95,vmafP5:91,outputBytes:120,encodingDurationMs:undefined}))
  const next=point('p5',24.5),onDecision=vi.fn()
  await nextOptimStreamProbeAsync(undefined,[...rows,next],rows,new Set(rows.map(candidateEncodingKey)),{
    maximumOutputBytesPerSecond:100,onDecision,probeWallMs:new Map(rows.map(row=>[candidateEncodingKey(row),10000])),
    feasibilityPolicy:{history:[],metricModel:'vmaf_v1.0.16_3d0h',recommendationQualityBasis:'primary-reference',
      recommendationAcquisition:true,jointActionAcquisition:true,recommendationSource:{sourceRate:100,retainedRate:0},
      economics:{sourceDurationSeconds:10},jointPayoffIntegration:{method:'monte-carlo',mode:'acquisition',sampleCount:128}},
  })
  const decision=onDecision.mock.lastCall![0],model=decision.recommendationPhase.recommendationStability.jointOutcomeModel
  expect(model).toMatchObject({covarianceAxes:['mean','p5','log-rate'],observations:7,
    pairedEffortObservations:6,missingEffortObservations:1,covarianceAvailable:true,
    conditionalUnavailableReason:'rank-deficient-paired-predictors'})
  expect(model.conditionalEvidence).toBeUndefined()
  expect(decision.prediction?.recommendationAcquisition?.jointPayoffFallbackReason).toBe('rank-deficient-paired-predictors')
  expect(decision.prediction?.recommendationAcquisition?.jointPayoffShadow).toBeUndefined()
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
  expect(stability.measuredUtility).toBeCloseTo(.96*.9*.2,12)
  // A later fidelity projection may update the incumbent but not the tuning covariance.
  await nextOptimStreamProbeAsync(undefined,catalogue,evidence,attempted,{
    ...options,feasibilityPolicy:{...options.feasibilityPolicy,
      recommendationEvidence:observations=>observations.map(row=>
        candidateEncodingKey(row)===candidateEncodingKey(a) ? {...row,outputBytes:60} : row)}
  })
  const refined=onDecision.mock.lastCall![0].recommendationPhase.recommendationStability
  expect(refined.jointOutcomeModel).toEqual(joint)
  expect(refined.measuredUtility).toBeCloseTo(.96*.9*.4,12)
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

it('evaluates joint-payoff shadow only for the dispatched forecast, without changing its ranking', () => {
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
  const integration = vi.spyOn(recommendations, 'evaluateJointPosteriorHypervolumePayoff')
  try {
    const shadow = run('shadow')
    expect(integration).toHaveBeenCalledTimes(1)
    const receipt = shadow?.prediction?.qualityDiscoveryAcquisition?.jointPayoffShadow ??
      shadow?.prediction?.recommendationAcquisition?.jointPayoffShadow
    expect(receipt?.replayInputs?.candidateKey).toBe(candidateEncodingKey(shadow!.point))
    expect(receipt?.scenarios).toBe(64)
    integration.mockClear()
    const defaultMode = run()
    expect(integration).toHaveBeenCalledTimes(1)
    expect(defaultMode?.point).toEqual(shadow?.point)
    expect(defaultMode?.gainPerSecond).toBe(shadow?.gainPerSecond)
    integration.mockClear()
    const active = run('acquisition')
    expect(active).toBeDefined()
    expect(integration.mock.calls.length).toBeGreaterThan(1)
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
  expect(run(rows,true,onForecast).phase.objectiveTiming.candidatesVisited).toBe(3)
  expect(onForecast.mock.calls).toHaveLength(3)
  const noBlocker=run([measured(a,{vmafMean:100,vmafP5:100})],true)
  expect(noBlocker.phase.objectiveTiming.candidatesVisited).toBe(3)
  expect(noBlocker.phase.objectiveTiming.deferredForecasts).toBeUndefined()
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
  expect(affordable?.expectedProbeMs).toBeLessThan(pending!.expectedProbeMs!)
})