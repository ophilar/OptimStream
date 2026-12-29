import { describe, expect, it } from 'vitest'
import { createOptimizationSolver, optimizationSolverKinds, selectStratifiedExplorationCandidate, summarizeLocalMonotonicity } from '@main/services/OptimizationSolver'
import { candidateEncodingKey, optimStreamRecommendationTier, type CandidateEncodingParameters, selectMeasuredCandidate, indexCandidateSearch, nextCandidateSearch, type MeasuredCandidate, type OptimStreamProbeOptions } from '@main/services/MeasuredOptimizationPolicy'
import type { OptimStreamEconomicAssessment } from '@main/services/OptimStreamObjective'

const catalogue = Array.from({ length: 11 }, (_, i) => ({ encoder: 'x265', preset: 'medium', quality: 20 + i }))
const observation = (quality: number, outputBytes: number): MeasuredCandidate => ({
  ...catalogue.find(point => point.quality === quality)!, outputBytes, sampledDurationSeconds: 1,
  encodingDurationMs: 100, vmafMean: 97, vmafP5: 96, cambiMean: 1, incompleteMeasurement: false,
})
const context = (measurements: MeasuredCandidate[]) => ({
  catalogue, measurements, attempted: new Set(measurements.map(candidateEncodingKey)),
  profile: 'balanced' as const, maximumOutputBytesPerSecond: 100,
})

it('selects deterministic checks from the least-observed configuration stratum', () => {
  const medium = catalogue.map(point => ({ ...point, gpuId: 'gpu-a' }))
  const slow = catalogue.map(point => ({ ...point, preset: 'slow', gpuId: 'gpu-a' }))
  const all = [...medium, ...slow]
  const attempted = new Set(medium.slice(0, 2).map(candidateEncodingKey))
  const first = selectStratifiedExplorationCandidate(all, attempted, 'fixed-seed')
  const second = selectStratifiedExplorationCandidate(all, attempted, 'fixed-seed')
  expect(first).toEqual(second)
  expect(first?.preset).toBe('slow')
  expect(attempted.has(candidateEncodingKey(first!))).toBe(false)
})

it.each(['current-adaptive', 'anchored-replacement-experimental'] as const)(
  '%s exploration respects the restricted legal domain and skips unavailable probes', async kind => {
    const slow = catalogue.map(row => ({ ...row, preset: 'slow' }))
    const state = { ...context([observation(25, 60), observation(26, 55)]), catalogue: [...catalogue, ...slow] }
    const only = catalogue[8]
    const picked = selectStratifiedExplorationCandidate(state.catalogue, state.attempted, 'fixed-seed')!
    expect(picked.preset).toBe('slow')
    const solver = createOptimizationSolver(kind)
    const exploration = { seed: 'fixed-seed', interval: 1 }
    const feasibilityPolicy = { history: [], metricModel: 'vmaf_v1.0.16_3d0h',
      recommendationQualityBasis: 'primary-reference' as const,
      recommendationSource: { sourceRate: 100, retainedRate: 0 }, economics: { sourceDurationSeconds: 10 } }
    const probeWallMs = new Map(state.measurements.map(row => [candidateEncodingKey(row),100]))
    const point = await solver.nextProbe(undefined, { ...state, probeOptions: {
      stratifiedExploration: exploration, feasibilityPolicy, probeWallMs, candidateKeys: new Set([candidateEncodingKey(only)]),
    } })
    expect(point).toEqual(only)
    const allowed = new Set([candidateEncodingKey(only), candidateEncodingKey(picked)])
    expect(await solver.nextProbe(undefined, { ...state, probeOptions: {
      stratifiedExploration: exploration, feasibilityPolicy, probeWallMs, candidateKeys: allowed, unsupportedKeys: new Set([candidateEncodingKey(picked)]),
    } })).toEqual(only)
    expect(await solver.nextProbe(undefined, { ...state, probeOptions: {
      stratifiedExploration: exploration, feasibilityPolicy, probeWallMs, candidateKeys: allowed,
      timeBudget: { remainingMs: 1000, candidateMs: p => candidateEncodingKey(p) === candidateEncodingKey(picked) ? 0 : 1000 },
    } })).toEqual(only)
    expect(await solver.nextProbe(undefined, { ...state, probeOptions: {
      stratifiedExploration: exploration, feasibilityPolicy, probeWallMs, candidateKeys: allowed,
      timeBudget: { remainingMs: 1000, enforceDispatchFit: true,
        candidateMs: p => candidateEncodingKey(p) === candidateEncodingKey(picked) ? 1 : 1000 },
    } })).toEqual(only)
  })

it('reports local monotonicity without excluding unresolved coordinates', () => {
  const rows=[observation(20,100),observation(21,90),observation(22,80)]
  const summary=summarizeLocalMonotonicity(catalogue,rows)
  expect(summary.pairs).toBe(3)
  expect(summary.sizeOrderedFraction).toBe(1)
  expect(summary.qualityOrderedFraction).toBe(1)
  expect(summary.unresolvedFamilies).toBe(0)
})

it('shares ordered grouping without changing nominations under different restrictions', () => {
  const state = context([observation(30, 90), observation(20, 110)])
  const index = indexCandidateSearch(state.catalogue, state.measurements)
  for (const keys of [undefined, new Set([candidateEncodingKey(catalogue[3])]), new Set<string>()]) {
    const args = [state.catalogue, state.measurements, state.profile, Infinity, undefined,
      state.attempted, state.maximumOutputBytesPerSecond, keys] as const
    expect(nextCandidateSearch(...args, index)).toEqual(nextCandidateSearch(...args))
  }
})

it('Lexico uses censored evidence within its ordered family and preserves deadline reporting', async () => {
  const state = context([observation(25, 90)])
  const decisions: Parameters<NonNullable<OptimStreamProbeOptions['onDecision']>>[0][] = []
  const options: OptimStreamProbeOptions = {
    sizeLowerBounds: [{ ...catalogue[0], prefixOutputBytes: 150, plannedSampleDurationSeconds: 1 }],
    onDecision: decision => decisions.push(decision),
  }
  const solver = createOptimizationSolver('lexicographic')
  const point = await solver.nextProbe(undefined, { ...state, probeOptions: options })
  expect(point).toBeDefined()
  expect(point?.preset).toBe('medium')
  expect(state.attempted.has(candidateEncodingKey(point!))).toBe(false)
  expect(decisions).toHaveLength(1)
  expect(decisions[0].lexicographicAllocation).toBeDefined()
  decisions.length = 0
  expect(await solver.nextProbe(undefined, { ...state, probeOptions: {
    ...options, timeBudget: { remainingMs: 0 },
  } })).toBeUndefined()
  expect(decisions.map(decision => decision.reason)).toEqual(['objective-no-time-fit'])
})

describe('experimental size boundary solvers', () => {
  it('proposes a legal in-bracket point using exact same-family size evidence', async () => {
    const state = context([observation(30, 90), observation(20, 110)])
    for (const kind of ['size-bracket-linear', 'size-bracket-quadratic'] as const) {
      const solver = createOptimizationSolver(kind)
      expect(await solver.nextProbe(undefined, state)).toEqual(catalogue[5])
      expect(selectMeasuredCandidate(state.profile, state.measurements, state.maximumOutputBytesPerSecond)).toEqual(state.measurements[0])
    }
  })

  it('does not eliminate pending points when the observed bracket contradicts the model or closes', async () => {
    const solver = createOptimizationSolver('size-bracket-quadratic')
    for (const rows of [
      [observation(30, 110), observation(20, 90)],
      [observation(26, 90), observation(25, 110)],
    ]) {
      const state = context(rows)
      const point = await solver.nextProbe(undefined, state)
      expect(point).toBeDefined()
      expect(state.attempted.has(candidateEncodingKey(point!))).toBe(false)
    }
  })

  it('never proposes excluded or already attempted coordinates', async () => {
    const state = context([observation(30, 90), observation(20, 110)])
    const only = catalogue[3]
    const point = await createOptimizationSolver('size-bracket-quadratic').nextProbe(undefined, {
      ...state, probeOptions: { candidateKeys: new Set([candidateEncodingKey(only)]) },
    })
    expect(point).toEqual(only)
  })
})


describe('first live probe hardware preference', () => {
  it.each(optimizationSolverKinds)('%s prefers hardware only when its dispatch budget permits a probe', async kind => {
    const software = catalogue[5]
    const hardware = { ...software, encoder: 'nvenc_h265', preset: 'p5', gpuId: 'gpu' }
    const solver = createOptimizationSolver(kind)
    const state = { ...context([]), catalogue: [hardware, software] }
    const configured = (hardwareBudget: number) => ({
      ...state, probeOptions: { firstProbe: true,
        timeBudget: { remainingMs: 10000, candidateMs: (candidate: typeof software) =>
          candidateEncodingKey(candidate) === candidateEncodingKey(hardware) ? hardwareBudget : 10000 } },
    })
    expect(await solver.nextProbe(undefined, configured(10000))).toEqual(hardware)
    expect(await solver.nextProbe(undefined, configured(0))).toEqual(software)
  })
})

it.each(['current-adaptive', 'constrained-pareto', 'hierarchical-family', 'hybrid-adaptive-lexicographic', 'anchored-replacement-experimental'] as const)(
  '%s considers a legal CPU probe when the first GPU prediction cannot fit its lane budget', async kind => {
    const cached = observation(25, 80)
    const software = catalogue[6]
    const hardware = { ...software, encoder: 'nvenc_h265', preset: 'p5', gpuId: 'gpu' }
    const cachedHardware = { ...cached, ...hardware, quality: cached.quality }
    const state = { ...context([cached, cachedHardware]), catalogue: [cached, cachedHardware, hardware, software] }
    const onDecision: OptimStreamProbeOptions['onDecision'] = decision => {
      if (decision.point) expect(decision.point).toEqual(software)
    }
    expect(await createOptimizationSolver(kind).nextProbe(undefined, { ...state,
      probeOptions: { firstProbe: true, probeWallMs: new Map([[candidateEncodingKey(cached), 250], [candidateEncodingKey(cachedHardware), 250]]), onDecision,
        timeBudget: { remainingMs: 10000, enforceDispatchFit: true, candidateMs: p => p.gpuId === undefined ? 5000 : 1 } } })).toEqual(software)
  })

describe('measured solver contracts', () => {
  it.each(['lexicographic', 'hierarchical-family', 'constrained-pareto', 'size-bracket-linear', 'size-bracket-quadratic', 'hybrid-adaptive-lexicographic'] as const)(
    '%s respects the candidate subset and attempted coordinates', async kind => {
      const state = context([observation(30, 90), observation(20, 110)])
      const only = catalogue[5]
      const restricted = { ...state, probeOptions: {
        candidateKeys: new Set([candidateEncodingKey(only), candidateEncodingKey(state.measurements[0])]),
      } }
      const point = await createOptimizationSolver(kind).nextProbe(undefined, restricted)
      // A strategy may abstain; any proposal must be an unattempted member of the subset.
      if (point) expect(point).toEqual(only)
    })
})

it('reports exhausted hierarchical selection as a deadline rather than a family result', async () => {
  const state = context([])
  const decisions: string[] = []
  const point = await createOptimizationSolver('hierarchical-family').nextProbe(undefined, {
    ...state, catalogue: [...state.catalogue, ...state.catalogue.map(row => ({ ...row, preset: 'slow' }))],
    probeOptions: { timeBudget: { remainingMs: 0 }, onDecision: decision => decisions.push(decision.reason) },
  })
  expect(point).toBeUndefined()
  expect(decisions).toEqual(['objective-no-time-fit'])
})

describe('hybrid adaptive lexicographic search', () => {
  it('reuses existing bracket proposals and excludes unsupported coordinates', async () => {
    const state = context([observation(30, 90), observation(20, 110)])
    const blocked = candidateEncodingKey(catalogue[5])
    const solver = createOptimizationSolver('hybrid-adaptive-lexicographic')
    const point = await solver.nextProbe(undefined, {
      ...state, probeOptions: { unsupportedKeys: new Set([blocked]) },
    })
    expect(point).toBeDefined()
    expect(candidateEncodingKey(point!)).not.toBe(blocked)
    expect(state.attempted.has(candidateEncodingKey(point!))).toBe(false)
    expect(selectMeasuredCandidate(state.profile, state.measurements, state.maximumOutputBytesPerSecond)).toEqual(state.measurements[0])
  })
})

describe('automatic measured frontier contrast', () => {
  it('refines a measured frontier group once, then resumes broad coverage', async () => {
    const slow = catalogue.map(point => ({ ...point, preset: 'slow' }))
    const state = { ...context([observation(25, 90)]), catalogue: [...catalogue, ...slow] }
    const solver = createOptimizationSolver('lexicographic')
    const decisions: string[] = []
    const next = await solver.nextProbe(undefined, { ...state, probeOptions: { onDecision: d => decisions.push(d.reason) } })
    expect(next?.preset).toBe('medium')
    expect(decisions).toEqual(['objective-improvement'])
    expect(state.attempted.has(candidateEncodingKey(next!))).toBe(false)
    expect(selectMeasuredCandidate(state.profile, state.measurements, state.maximumOutputBytesPerSecond)).toEqual(state.measurements[0])
    const updated = { ...state, attempted: new Set([...state.attempted, candidateEncodingKey(next!)]) }
    expect((await solver.nextProbe(undefined, updated))?.preset).toBe('slow')
  })

  it('respects legal coordinates and preserves the first probe and bracket coverage', async () => {
    const slow = catalogue.map(point => ({ ...point, preset: 'slow' }))
    const state = { ...context([observation(25, 90)]), catalogue: [...catalogue, ...slow] }
    const solver = createOptimizationSolver('lexicographic')
    expect((await solver.nextProbe(undefined, { ...state,
      probeOptions: { candidateKeys: new Set(slow.map(candidateEncodingKey)) } }))?.preset).toBe('slow')
    expect(await solver.nextProbe(undefined, context([]))).toEqual(catalogue[5])
    for (const kind of ['size-bracket-linear', 'size-bracket-quadratic'] as const)
      expect((await createOptimizationSolver(kind).nextProbe(undefined, state))?.preset).toBe('slow')
  })
})

it('preserves the reserved software proposal and Hybrid legal-coordinate contract', async () => {
  const gpu = catalogue.map(point => ({ ...point, encoder: 'nvenc_h265', gpuId: 'gpu' }))
  const row = { ...observation(25, 90), ...gpu[5] }
  const state = { ...context([row]), catalogue: [...gpu, ...catalogue], probeOptions: { reserveSoftwareProbe: true } }
  for (const kind of ['lexicographic', 'hybrid-adaptive-lexicographic'] as const) {
    const point = await createOptimizationSolver(kind).nextProbe(undefined, state)
    expect(point).toBeDefined()
    expect(point?.gpuId).toBeUndefined()
  }
  const restricted = { ...context([observation(30, 90), observation(20, 110)]),
    probeOptions: { candidateKeys: new Set([candidateEncodingKey(catalogue[5])]) } }
  expect(await createOptimizationSolver('hybrid-adaptive-lexicographic').nextProbe(undefined, restricted)).toEqual(catalogue[5])
})


it('Hybrid economic acquisition considers the full unresolved domain under a deadline', async () => {
  const slow = catalogue.map(point => ({ ...point, preset: 'slow' }))
  const measured = observation(25, 90)
  const state = { ...context([measured]), catalogue: [...catalogue, ...slow] }
  const forecastKeys = new Set<string>()
  const decisions: string[] = []
  const point = await createOptimizationSolver('hybrid-adaptive-lexicographic').nextProbe(undefined, {
    ...state, probeOptions: {
      timeBudget: { remainingMs: 60000 },
      probeWallMs: new Map([[candidateEncodingKey(measured), 200]]),
      feasibilityPolicy: { history: [], economics: { sourceDurationSeconds: 10, bytesPerComputeSecond: 0 },
        onForecast: forecast => forecastKeys.add(candidateEncodingKey(forecast.point)) },
      onDecision: decision => decisions.push(decision.reason),
    },
  })
  expect(forecastKeys).toEqual(new Set(state.catalogue.map(candidateEncodingKey).filter(key => !state.attempted.has(key))))
  expect(point).toBeDefined()
  expect(forecastKeys.has(candidateEncodingKey(point!))).toBe(true)
  expect(decisions).toHaveLength(1)
})


it('Hybrid automatically considers a bounded two-step continuation when time permits', async () => {
  const measured = observation(25, 90)
  const state = context([measured])
  const assessments: OptimStreamEconomicAssessment[] = []
  const point = await createOptimizationSolver('hybrid-adaptive-lexicographic').nextProbe(undefined, {
    ...state, probeOptions: {
      timeBudget: { remainingMs: 60000 },
      probeWallMs: new Map([[candidateEncodingKey(measured), 200]]),
      feasibilityPolicy: { history: [], economics: { sourceDurationSeconds: 10, bytesPerComputeSecond: 0 } },
      onDecision: decision => { if (decision.economicAssessment) assessments.push(decision.economicAssessment) },
    },
  })
  expect(point).toBeDefined()
  expect(assessments[0]?.lookahead?.budgeted?.status).toBe('completed')
  expect(assessments[0]?.lookahead?.candidates).toBeGreaterThan(1)
  expect(assessments[0]?.lookahead?.budgeted?.remainingMs).toBeGreaterThan(assessments[0]!.lookahead!.budgeted!.estimatedPairMs)
})

it('Lexico earns additional refinement from distinct surviving tradeoffs after interleaved discovery', async () => {
  const slow = catalogue.map(point => ({ ...point, preset: 'slow' }))
  const slower = catalogue.map(point => ({ ...point, preset: 'slower' }))
  const first = observation(25, 80)
  const second = { ...observation(26, 60), vmafP5: first.vmafP5 - 1, vmafMean: first.vmafMean - 1 }
  const failed = slow[5]
  const state = { ...context([first, second]), catalogue: [...catalogue, ...slow, ...slower],
    attempted: new Set([candidateEncodingKey(first), candidateEncodingKey(second), candidateEncodingKey(failed)]) }
  const solver = createOptimizationSolver('lexicographic')
  const decisions: string[] = []
  const result = await solver.nextProbe(undefined, { ...state, probeOptions: { onDecision: d => decisions.push(d.reason) } })
  expect(result?.preset).toBe('medium')
  expect(decisions).toEqual(['objective-improvement'])
  const duplicate = { ...second, outputBytes: first.outputBytes, vmafP5: first.vmafP5, vmafMean: first.vmafMean }
  expect((await solver.nextProbe(undefined, { ...state, measurements: [first, duplicate] }))?.preset).toBe('slower')
})

it('Hybrid measures terminal encoding effort separately from probe duration', async () => {
  const measured = observation(25, 90)
  const state = context([measured])
  const assessments: OptimStreamEconomicAssessment[] = []
  let effortLower: number | undefined
  const point = await createOptimizationSolver('hybrid-adaptive-lexicographic').nextProbe(undefined, {
    ...state, probeOptions: {
      timeBudget: { remainingMs: 60000 },
      probeWallMs: new Map([[candidateEncodingKey(measured), 2000]]),
      feasibilityPolicy: { history: [], economics: { sourceDurationSeconds: 10, bytesPerComputeSecond: 0 } },
      onDecision: decision => {
        if (decision.economicAssessment) assessments.push(decision.economicAssessment)
        effortLower = decision.prediction?.encodeEffortLower
      },
    },
  })
  expect(point).toBeDefined()
  expect(assessments[0]?.terminalObjectives).toEqual(['savings', 'p5', 'mean', 'banding', 'encode-effort'])
  expect(assessments[0]?.missingEncodeEffortObservations).toBe(0)
  expect(effortLower).toBeDefined()
  expect(effortLower!).toBeLessThan(1)
})

it('Hybrid cannot claim an economic stop with missing measured encoding effort', async () => {
  const measured = { ...observation(25, 90), encodingDurationMs: undefined }
  const state = context([measured])
  const assessments: OptimStreamEconomicAssessment[] = []
  await createOptimizationSolver('hybrid-adaptive-lexicographic').nextProbe(undefined, {
    ...state, probeOptions: {
      timeBudget: { remainingMs: 60000 },
      probeWallMs: new Map([[candidateEncodingKey(measured), 200]]),
      feasibilityPolicy: { history: [], economics: { sourceDurationSeconds: 10, bytesPerComputeSecond: 1000000 } },
      onDecision: decision => { if (decision.economicAssessment) assessments.push(decision.economicAssessment) },
    },
  })
  expect(assessments[0]?.missingEncodeEffortObservations).toBe(1)
  expect(assessments[0]?.status).not.toBe('economical-to-stop')
})


it('Hybrid cannot price search cost from terminal encoding time alone', async () => {
  const measured = observation(25, 90)
  const assessments: OptimStreamEconomicAssessment[] = []
  await createOptimizationSolver('hybrid-adaptive-lexicographic').nextProbe(undefined, {
    ...context([measured]), probeOptions: {
      feasibilityPolicy: { history: [], economics: { sourceDurationSeconds: 10, bytesPerComputeSecond: 1000000 } },
      onDecision: decision => { if (decision.economicAssessment) assessments.push(decision.economicAssessment) },
    },
  })
  expect(assessments[0]?.missingEncodeEffortObservations).toBe(0)
  expect(assessments[0]?.status).toBe('unknown-probe-cost')
  expect(assessments[0]?.forecastCoverage?.priced).toBe(0)
})


it('Hybrid leaves all unattempted hardware presets and refinements eligible', async () => {
  const medium = catalogue.map(point => ({ ...point, encoder: 'qsv_h265', gpuId: 'intel' }))
  const slow = medium.map(point => ({ ...point, preset: 'slow' }))
  const veryslow = medium.map(point => ({ ...point, preset: 'veryslow' }))
  const measured = { ...observation(25, 90), ...medium[5] }
  const state = { ...context([measured]), catalogue: [...medium, ...slow, ...veryslow] }
  const decisions: Parameters<NonNullable<OptimStreamProbeOptions['onDecision']>>[0][] = []
  const next = await createOptimizationSolver('hybrid-adaptive-lexicographic').nextProbe(undefined, {
    ...state, probeOptions: { probeWallMs: new Map([[candidateEncodingKey(measured), 200]]),
      feasibilityPolicy: { history: [], economics: { sourceDurationSeconds: 10, bytesPerComputeSecond: 0 } },
      onDecision: decision => decisions.push(decision) },
  })
  expect(next).toBeDefined()
  expect(state.catalogue.some(point=>candidateEncodingKey(point)===candidateEncodingKey(next!))).toBe(true)
  expect(candidateEncodingKey(next!)).not.toBe(candidateEncodingKey(measured))
  expect(decisions[0]?.acquisitionScope).toMatchObject({ stage: 'unrestricted',
    eligible:state.catalogue.length-1,pending:state.catalogue.length-1 })
})


it('Hybrid logs nomination origins and prices only future optimizer work', async () => {
  const measured = observation(25, 90)
  const state = context([measured])
  const decisions: Parameters<NonNullable<OptimStreamProbeOptions['onDecision']>>[0][] = []
  await createOptimizationSolver('hybrid-adaptive-lexicographic').nextProbe(undefined, {
    ...state, probeOptions: { probeWallMs: new Map([[candidateEncodingKey(measured), 4000]]),
      feasibilityPolicy: { history: [], economics: { sourceDurationSeconds: 1000, bytesPerComputeSecond: 1,
        previousSelectionMs: 250, previousLookahead: { candidates: 20, fantasies: 16, wallMs: 100000 } } },
      onDecision: decision => decisions.push(decision) },
  })
  expect(decisions).toHaveLength(1)
  expect(decisions[0].hybridNominations?.map(row => row.strategy)).toEqual(['lexicographic', 'size-bracket'])
  expect(decisions[0].hybridNominations?.every(row => row.wallMs >= 0)).toBe(true)
  expect(decisions[0].monotonicity).toMatchObject({ families: expect.any(Number), pairs: expect.any(Number) })
  const allocation = decisions[0].economicAssessment?.lookahead?.allocation
  expect(allocation?.continuationDecisionCostBytes).toBe(.25)
  expect(allocation?.candidateCapacity).toBeGreaterThanOrEqual(2)
  expect(decisions[0].economicAssessment?.lookahead?.candidates).toBeLessThanOrEqual(allocation!.candidateCapacity!)
  expect(decisions[0].economicAssessment?.stopEvidence?.previousSelectionMs).toBe(250)
})

it('rejects unsupported solver kinds rather than selecting another strategy', () => {
  expect(() => createOptimizationSolver('unrecognized' as never)).toThrow(/Unsupported optimization solver kind/)
})


it('replays measured hardware rejection prefixes and the priced equal-axis transition through the production solver', async () => {
  // SEARCH141 chronological tuning receipts, and the actual SEARCH140 cold
  // software admission failure. No media is read by this regression.
  const metricBasis = {"model":"vmaf_v1.0.16_3d0h","viewingGeometry":{"version":1,"displayWidth":1920,"displayHeight":1080,"width":1440,"height":1080,"sourceWidth":1440,"sourceHeight":1080,"sarNumerator":1,"sarDenominator":1,"transform":"active-picture-fit"},"cambiContract":"encoded-side-v1","domain":"sdr","vmafMaximum":100,"qualityContract":"uncalibrated","colorEvidence":"embedded","rangeEvidence":"embedded"} as const
  const incompleteCoordinates:CandidateEncodingParameters[]=[
    {"encoder":"qsv_h265","gpuId":"win-d3d11-8086-4680","preset":"veryfast","quality":26,"measuredBitDepth":8},
    {"encoder":"nvenc_av1","gpuId":"win-d3d11-10de-2c05","preset":"p1","quality":62.5,"measuredBitDepth":10,"measuredEncoderControl":"aq-12+b-frames-0"},
    {"encoder":"nvenc_av1","gpuId":"win-d3d11-10de-2c05","preset":"p1","quality":28.5,"measuredBitDepth":10,"measuredEncoderControl":"aq-12+b-frames-3"}
  ]
  // Bytes, encode milliseconds, raw mean/P5/CAMBI, observed probe milliseconds.
  const incomplete=[
    [191949,765.604800000001,74.8404975,67.106268,7.8966873333333325,1522.1899999999987],
    [16408,849.0708999999988,51.168213625,41.871028,4.140044708333333,1494.7154999999984],
    [801865,753.8749000000025,88.89847487500002,85.338942,2.470425416666666,1395.2578999999969]
  ].map(([outputBytes,encodingDurationMs,vmafMean,vmafP5,cambiMean,probeMs],i)=>({
    row:{...incompleteCoordinates[i],metricBasis,outputBytes,encodingDurationMs,vmafMean,vmafP5,cambiMean,
      sampledDurationSeconds:1.001,incompleteMeasurement:true,
      qualityRejectedReason:'Selected tuning panel cannot reach any configured primary quality gate even with perfect remaining scores'},
    probeMs
  }))
  const hardware={"encoder":"nvenc_av1","gpuId":"win-d3d11-10de-2c05","preset":"p1","measuredBitDepth":10,"measuredEncoderControl":"b-frames-3"} as const
  // CQ, same six measurement/timing values, then weighted mean/P5/CAMBI/rate/effort.
  const complete=[
    [20,4255414,2639.117600000027,95.68327166666664,92.074831,1.6932574305555557,5059.176900000006,96.61213167592592,92.492972,0.8993531250000001,1388690.5316905319,0.8898857586857674],
    [19.5,4436722,2503.2803000000276,95.81846370833334,92.551987,1.6824118333333333,4853.0517999999865,96.72939576388887,92.665028,0.8906771064814816,1444079.6980796983,0.8346251637251779],
    [18.5,4907138,2671.1108999999997,96.15503386111115,93.08504,1.6560836250000004,5107.655000000028,97.02811564351853,93.235489,0.8652504259259258,1595354.3123543125,0.8885014652014616],
    [17.5,5395004,3145.9931000000215,96.45373338888888,93.783781,1.642386708333334,6144.925999999978,97.31729311574075,93.81205,0.8457644907407409,1749413.3644133648,1.2936487734487778],
    [18,5128856,2743.9295000000275,96.32072159722219,93.381756,1.6429048611111114,5455.863500000036,97.17937298611112,93.528789,0.8519587268518517,1664916.0839160841,0.9869326340326618],
    [21,3757676,2881.5630000000237,95.22669570833334,91.51189,1.7198905833333331,5517.499299999967,96.18814080092594,91.652031,0.9303501759259256,1223779.886779887,1.002619547119555],
    [21.5,3520837,3287.440899999987,94.99758719444443,91.18231,1.7446314166666668,6114.967799999984,95.98119514814813,91.336447,0.953596101851852,1150406.4824064826,1.1453197580197616]
  ].map(([quality,outputBytes,encodingDurationMs,vmafMean,vmafP5,cambiMean,probeMs,mean,p5,cambi,rate,effort])=>({
    row:{...hardware,quality,metricBasis,outputBytes,encodingDurationMs,vmafMean,vmafP5,cambiMean,
      sampledDurationSeconds:3.0029999999999997,incompleteMeasurement:false,
      stratifiedPanelEvidence:{target:'declared-finite-panel' as const,estimatedPopulationSeconds:9.008999999999999,
        vmafMean:mean,vmafP5:p5,cambiMean:cambi,videoBytesPerSecond:rate,encodeSecondsPerSampleSecond:effort,statisticalCoverage:false as const}},
    probeMs
  }))
  const receipts:{row:MeasuredCandidate;probeMs:number}[]=[...incomplete,...complete]
  const software: CandidateEncodingParameters = {"encoder":"libaom_av1","preset":"0","quality":1,"measuredBitDepth":10}
  const coordinates = receipts.map(({row:{encoder,gpuId,preset,quality,measuredBitDepth,measuredEncoderControl}}) =>
    ({encoder,gpuId,preset,quality,measuredBitDepth,measuredEncoderControl}))
  coordinates.push({...hardware,quality:20.5})
  const project={sourceBytes:5240006698,durationSeconds:2641.408,retainedBytesPerSecond:134116.1974976982}
  const cap=1849676.8015391792
  const tier=(row:MeasuredCandidate)=>optimStreamRecommendationTier(row,'balanced',cap,project)
  const {optimStreamSpaceSaverAdmission}=await import('@main/services/MeasuredOptimizationPolicy')
  const solver=createOptimizationSolver('anchored-replacement-experimental')
  const run=async(prefix:number, eligible:CandidateEncodingParameters[])=>{
    const history=receipts.slice(0,prefix)
    const decisions: Parameters<NonNullable<OptimStreamProbeOptions['onDecision']>>[0][]=[]
    const point=await solver.nextProbe(undefined,{
      catalogue:[software,...coordinates],
      measurements:history.map(r=>r.row),attempted:new Set(history.map(r=>candidateEncodingKey(r.row))),
      profile:'balanced',maximumOutputBytesPerSecond:cap,
      probeOptions:{candidateKeys:new Set(eligible.map(candidateEncodingKey)), firstProbe:prefix===0,
        probeWallMs:new Map(history.map(r=>[candidateEncodingKey(r.row),r.probeMs])),
        onDecision:decision=>decisions.push(decision),
        feasibilityPolicy:{history:[],metricModel:metricBasis.model,recommendationQualityBasis:'primary-reference',
          recommendationTier:tier,spaceSaverAdmission:optimStreamSpaceSaverAdmission('balanced',project.sourceBytes),
          recommendationSource:{sourceRate:project.sourceBytes/project.durationSeconds,retainedRate:project.retainedBytesPerSecond,sourceBytes:project.sourceBytes},
          economics:{sourceDurationSeconds:project.durationSeconds}}}})
    expect(decisions).toHaveLength(1)
    const decision=decisions[0]
    expect(decision.hybridNominations).toBeUndefined()
    expect(decision.acquisitionScope).toMatchObject({stage:'unrestricted',retriedUnrestricted:false})
    return {point,decision}
  }
  const cold=await run(0,[software,...coordinates.slice(0,3)])
  expect(cold.point?.gpuId).toBeDefined()
  expect(cold.decision.recommendationPhase?.phase).toBe('quality-discovery')
  expect(receipts.slice(0,3).every(({row})=>tier(row)===undefined)).toBe(true)
  const third=await run(2,[software,coordinates[2]])
  expect(third.point).toEqual(coordinates[2])
  expect(third.decision.recommendationPhase?.phase).toBe('quality-discovery')
  const rejected=await run(3,[software,coordinates[3]])
  expect(rejected.point).toEqual(coordinates[3])
  expect(rejected.decision.recommendationPhase?.phase).toBe('quality-discovery')
  expect(tier(receipts[3].row)).toBe('high')
  // The next retained interior coordinate had not yet settled in this prefix.
  const tradeoff=await run(10,[coordinates[10]])
  expect(tradeoff.point).toEqual(coordinates[10])
  expect(tradeoff.decision.recommendationPhase?.phase).toBe('recommendation-search')
  expect(tradeoff.decision.prediction?.qualityDiscoveryAcquisition).toBeUndefined()
  expect(tradeoff.decision.expectedProbeMs).toBeGreaterThan(0)
  expect(tradeoff.decision.recommendationPhase).toMatchObject({
    probePricing:{priced:1},optimalityCertified:false,
    recommendationStability:{jointOutcomeModel:{axes:['mean','p5','log-rate','log-encode-effort']}},
  })
  // Supported timing and a measured quality anchor cannot certify the unresolved domain.
  expect(tradeoff.decision.economicStop).toBeUndefined()
})
