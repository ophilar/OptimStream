import { readFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { solveOptimStreamProbe, createOptimStreamPosteriorCache } from '../src/main/services/OptimStreamObjective.ts'
import { optimStreamReportBinding } from './optimization-measure-synthetic.mjs'
import { calibrateAdaptiveForecastBound } from './optimstream-adaptive-calibration.mjs'

import { candidateEncodingKey, optimStreamSourceKey } from '../src/main/services/transcoding/OptimStreamSourceIdentity.mjs'

/** Size feasibility is strictly positive sampled savings, not quality
 * acceptance, whole-file qualification, or proof about unmeasured settings. */
function observedSizeFeasibility(rows, cap) {
  const counts = { positiveSavings: 0, equalSize: 0, oversized: 0 }
  for (const { point } of rows) {
    const rate = point.outputBytes / point.sampledDurationSeconds
    if (rate < cap) counts.positiveSavings++
    else if (rate === cap) counts.equalSize++
    else counts.oversized++
  }
  return counts
}

export function readForecastEvidence(report, events) {
  if (report.executionMode === 'throughput-capture' || report.executionMode === 'parallel-device-search') {
    throw new Error('Throughput evidence cannot train isolated solver forecasts')
  }
  const cap = report.maximumOutputBytesPerSecond
  if (!(Number.isFinite(cap) && cap > 0)) throw new Error('Positive sampled byte rate ceiling required')
  const starts = events.filter(row => row.event === 'search-start')
  if (starts.length > 1) throw new Error('Forecast replay requires one search trace')
  const sourceBinding = optimStreamReportBinding(report, starts[0])
  if (sourceBinding === 'mismatch') throw new Error('Forecast replay source identity or measurement scope does not match the report')
  const scored = events.filter(row => row.event === 'probe-result' && row.phase === 'tuning' && row.scores?.length === 1)
  for (const event of scored) {
    if (!event.point || candidateEncodingKey(event.point) !== candidateEncodingKey(event.scores[0]))
      throw new Error('Forecast capture trace coordinate differs from scored receipt')
  }
  const rows = scored
    .filter(row => Number.isFinite(row.probeWallMs) && row.probeWallMs > 0)
    .map(row => ({ point: row.scores[0], probeMs: row.probeWallMs }))
    .filter(({ point }) => !point.incompleteMeasurement && !point.qualityRejectedReason && !point.playbackBlockers?.length &&
      Number.isFinite(point.vmafP5) && point.vmafP5 >= 0 && point.vmafP5 <= 100 &&
      Number.isFinite(point.outputBytes) && point.outputBytes > 0 &&
      Number.isFinite(point.sampledDurationSeconds) && point.sampledDurationSeconds > 0 &&
      Number.isFinite(point.encodingDurationMs) && point.encodingDurationMs > 0)
  if (new Set(rows.map(({ point }) => candidateEncodingKey(point))).size !== rows.length) throw new Error('Duplicate tuning coordinate in one capture')
  return { cap, sourceBinding, rows, report, start: starts[0],
    observedSizeFeasibility: observedSizeFeasibility(rows, cap),
    excludedEvidence: { scoredReceipts: scored.length, unusable: scored.length - rows.length,
      incomplete: scored.filter(event => event.scores[0].incompleteMeasurement).length,
      qualityRejected: scored.filter(event => event.scores[0].qualityRejectedReason).length,
      playbackRejected: scored.filter(event => event.scores[0].playbackBlockers?.length).length },
    qualityAcceptanceEvaluated: report.qualityAcceptance?.evaluated === true }
}

export function evaluateChronologicalForecast(train, test, catalogue, cap, posteriorCache = createOptimStreamPosteriorCache()) {
  const metrics = {}
  let unavailable = 0, feasibilityMisses = 0, falseFeasible = 0
  for (const { point, probeMs } of test) {
    const forecast = solveOptimStreamProbe(catalogue, [point], [], train, cap, undefined, false, posteriorCache)?.prediction
    if (!forecast) { unavailable++; continue }
    const actualRate = point.outputBytes / point.sampledDurationSeconds
    if ((forecast.outputBytesPerSecond < cap) !== (actualRate < cap)) {
      feasibilityMisses++
      if (forecast.outputBytesPerSecond < cap) falseFeasible++
    }
    const summary = metrics[forecast.support] ??= { count: 0, p5: 0, bytesPerSecond: 0, probeWallMs: 0 }
    summary.count++
    summary.p5 += Math.abs(forecast.p5 - point.vmafP5)
    summary.bytesPerSecond += Math.abs(forecast.outputBytesPerSecond - actualRate)
    summary.probeWallMs += Math.abs(forecast.probeWallMs - probeMs)
  }
  for (const summary of Object.values(metrics)) {
    for (const field of ['p5', 'bytesPerSecond', 'probeWallMs']) summary[field] /= summary.count
  }
  return { train: train.length, test: test.length, unavailable, feasibilityMisses, falseFeasible, observedSizeFeasibility: observedSizeFeasibility(test, cap), meanAbsoluteError: metrics }
}

function validateTitleCaptures(captures) {
  const groups = Map.groupBy(captures, row => row.title)
  if (groups.size < 3 || [...groups.values()].some(rows => rows.length !== 2)) {
    throw new Error('Require at least three distinct title labels with two captures each')
  }
  const baseline = captures[0]
  const contract = row => JSON.stringify([row.start?.model, row.report.measurementVersion,
    row.report.measurementFingerprint, row.report.hardwareSnapshotFingerprint,
    row.report.grainPolicy, row.report.samplePlan?.sampleDurationSeconds])
  const catalogueKeys = row => JSON.stringify(row.report.benchmarkCapture?.map(candidateEncodingKey).sort())
  const baselineContract = contract(baseline), baselineCatalogue = catalogueKeys(baseline)
  const baselineKeySet = new Set(baseline.report.benchmarkCapture?.map(candidateEncodingKey))
  if (!baseline.start?.model || !baseline.report.measurementFingerprint || !baseline.report.hardwareSnapshotFingerprint ||
      !baseline.report.benchmarkCapture?.length || baseline.report.benchmarkCaptureMetric !== 'v1' ||
      captures.some(row => row.sourceBinding !== 'exact' || row.report.benchmarkCaptureMetric !== 'v1' ||
        contract(row) !== baselineContract || catalogueKeys(row) !== baselineCatalogue)) {
    throw new Error('Require exactly bound v1 captures on one measurement/hardware/policy contract and pinned coordinate set')
  }
  const identities = new Set(), content = new Set()
  for (const [title, scenes] of groups) {
    const [a, b] = scenes
    const identity = optimStreamSourceKey(a.report.sourceIdentity)
    const windows = scenes.map(row => row.start?.windows)
    if (!identity || optimStreamSourceKey(b.report.sourceIdentity) !== identity || identities.has(identity) ||
        windows.some(value => value?.length !== 1 || !Number.isFinite(value[0].startSeconds))) {
      throw new Error('Title captures require the same source identity, distinct from other title labels, and one window each: ' + title)
    }
    identities.add(identity)
    const digest = a.report.contentSha256
    if (!/^[a-f0-9]{64}$/.test(digest ?? '') || content.has(digest) || scenes.some(row =>
      row.report.contentSha256 !== digest || row.start?.contentSha256 !== digest)) {
      throw new Error('Held-out title captures require distinct content hashes bound to both scenes: ' + title)
    }
    content.add(digest)
    const duration = a.report.samplePlan.sampleDurationSeconds
    if (!(Number.isFinite(duration) && duration > 0) ||
        Math.abs(windows[0][0].startSeconds - windows[1][0].startSeconds) < duration) {
      throw new Error('Title capture windows must be disjoint: ' + title)
    }
    if (scenes.some(row => row.rows.length < 2 || row.rows.some(({ point }) =>
        !baselineKeySet.has(candidateEncodingKey(point))))) {
      throw new Error('Each scene needs at least two complete observations from its pinned coordinate set: ' + title)
    }
  }
  return groups
}

/** Grouped qualification uses the production hierarchical transfer posterior,
 * not donor observations masquerading as the held-out source's incumbents.
 * Axis errors are on raw measured quality/rate/effort; probe cost is separate.
 * With no paired target outcomes, a missing joint covariance is explicit. */
function evaluateGroupedForecast(other, scene) {
  const cap = scene.cap, catalogue = scene.report.benchmarkCapture
  const history = other.flatMap(row => row.rows.map(({ point, probeMs }) => ({
    point, sourceSha256: optimStreamSourceKey(row.report.sourceIdentity),
    rateRatio: point.outputBytes / point.sampledDurationSeconds / row.cap,
    sourceRateRatio: row.cap / cap, p5: point.vmafP5,
    ...(Number.isFinite(point.vmafMean) ? { mean: point.vmafMean } : {}),
    ...(Number.isFinite(point.cambiMean) ? { cambi: point.cambiMean } : {}),
    encodeSecondsPerSampleSecond: point.encodingDurationMs / 1000 / point.sampledDurationSeconds,
    probeSecondsPerSampleSecond: probeMs / 1000 / point.sampledDurationSeconds,
  })))
  const forecasts = new Map()
  let jointOutcomeModel
  solveOptimStreamProbe(catalogue, catalogue, [], [], cap, undefined, false, createOptimStreamPosteriorCache(), [], {
    history, recommendationAcquisition: true, recommendationQualityBasis: 'primary-reference',
    metricModel: scene.start.model, economics: { sourceDurationSeconds: scene.report.samplePlan.durationMs / 1000 },
    recommendationSource: { sourceRate: cap, retainedRate: 0 },
    collectForecastMarginals: true,
    onForecast: forecast => forecasts.set(candidateEncodingKey(forecast.point), forecast),
    onRecommendationPhase: phase => { jointOutcomeModel = phase.recommendationStability?.jointOutcomeModel },
  })
  const axes = ['mean', 'p5', 'bytesPerSecond', 'encodeSecondsPerSampleSecond']
  const metrics = Object.fromEntries([...axes, 'probeSecondsPerSampleSecond'].map(axis => [axis, { count: 0, absoluteError: 0 }]))
  const forecastReceipts = []
  let unavailable = 0, feasibilityMisses = 0, falseFeasible = 0, fullFourAxisPredictions = 0
  for (const { point, probeMs } of scene.rows) {
    const forecast = forecasts.get(candidateEncodingKey(point)), center = forecast?.jointCenter, cost = forecast?.jointMarginals?.logProbeEffort
    if (!center) { unavailable++; continue }
    const finite = Number.isFinite
    const predicted = {
      mean: finite(center.mean) ? center.mean * 100 : undefined,
      p5: finite(center.p5) ? center.p5 * 100 : undefined,
      bytesPerSecond: Math.exp(center.logRate) * cap,
      encodeSecondsPerSampleSecond: finite(center.logEncodeEffort) ? Math.expm1(center.logEncodeEffort) : undefined,
      probeSecondsPerSampleSecond: cost && finite(cost.mean) && finite(cost.sd) ? Math.exp(cost.mean + cost.sd ** 2 / 2) : undefined,
    }
    const actual = { mean: point.vmafMean, p5: point.vmafP5, bytesPerSecond: point.outputBytes / point.sampledDurationSeconds,
      encodeSecondsPerSampleSecond: point.encodingDurationMs / 1000 / point.sampledDurationSeconds,
      probeSecondsPerSampleSecond: probeMs / 1000 / point.sampledDurationSeconds }
    forecastReceipts.push({ coordinateKey: candidateEncodingKey(point),
      predicted: Object.fromEntries(Object.entries(predicted).map(([axis,value])=>[axis,finite(value)?value:null])),
      actual: Object.fromEntries(Object.entries(actual).map(([axis,value])=>[axis,finite(value)?value:null])),
      latentMarginals: forecast.jointMarginals, statisticalCoverage: false })
    if (axes.every(axis => finite(predicted[axis]) && finite(actual[axis]))) fullFourAxisPredictions++
    if (finite(predicted.bytesPerSecond) && (predicted.bytesPerSecond < cap) !== (actual.bytesPerSecond < cap)) {
      feasibilityMisses++
      if (predicted.bytesPerSecond < cap) falseFeasible++
    }
    for (const [axis, metric] of Object.entries(metrics)) if (finite(predicted[axis]) && finite(actual[axis])) {
      metric.count++
      metric.absoluteError += Math.abs(predicted[axis] - actual[axis])
    }
  }
  const errors = Object.fromEntries(Object.entries(metrics).map(([axis, metric]) => [axis,
    { count: metric.count, meanAbsoluteError: metric.count ? metric.absoluteError / metric.count : null }]))
  const covarianceAvailable = jointOutcomeModel?.covarianceAvailable === true && jointOutcomeModel.axes?.length === 4
  return { train: history.length, test: scene.rows.length, unavailable, feasibilityMisses, falseFeasible,
    model: 'hierarchical-transfer; no target conditioning',
    predictionBasis: 'nominal latent centers transformed to raw units; probe effort posterior mean',
    rawAxes: Object.fromEntries(axes.map(axis => [axis, errors[axis]])),
    probeCost: errors.probeSecondsPerSampleSecond, fullFourAxisPredictions, forecastReceipts,
    posteriorCovariance: covarianceAvailable ? { status: 'available', ...jointOutcomeModel, statisticalCoverage: false } :
      { status: 'unavailable', reason: jointOutcomeModel?.fourAxisUnavailableReason ?? 'joint-outcome-model-unavailable', ...(jointOutcomeModel ? { model: jointOutcomeModel } : {}) },
    fourAxisQualification: fullFourAxisPredictions === scene.rows.length && covarianceAvailable ? 'evaluated-unvalidated' : 'incomplete',
    observedSizeFeasibility: observedSizeFeasibility(scene.rows, cap) }
}

function evaluateTitleFold(other, title, scenes) {
  const trainCount = other.reduce((sum, row) => sum + row.rows.length, 0)
  if (trainCount > 256) throw new Error('Forecast training exceeds 256 observations')
  return { title, scenes: scenes.map(scene => ({ startSeconds: scene.start.windows[0].startSeconds,
    ...evaluateGroupedForecast(other, scene), pinnedCoordinates: scene.report.benchmarkCapture.length,
    excludedEvidence: scene.excludedEvidence, qualityAcceptanceEvaluated: scene.qualityAcceptanceEvaluated })) }
}

export function evaluateHeldOutTitles(captures) {
  const groups = validateTitleCaptures(captures)
  return { scope: 'leave-one-title-out; recorded coordinates only', calibration: 'unvalidated',
    folds: [...groups].map(([title, scenes]) => evaluateTitleFold(captures.filter(row => row.title !== title), title, scenes)) }
}

/** Bind an explicitly listed final-qualification capture to its frozen key. */
export function bindFinalForecastCapture(entry, capture) {
  if (!/^[a-f0-9]{64}$/.test(entry?.sourceKey ?? '') ||
      optimStreamSourceKey(capture?.report?.sourceIdentity) !== entry.sourceKey || capture.sourceBinding !== 'exact') {
    throw new Error('Final qualification capture differs from its frozen source key')
  }
  return { title: entry.title, ...capture }
}

/** Evaluate only final groups using frozen development data. Final outcomes
 * never enter development folds or any other final group's training. */
export function evaluateFinalHeldOutTitles(development, final) {
  if (!Array.isArray(development) || !Array.isArray(final) || !final.length ||
      new Set(development.map(row => row.title)).size < 3) throw new Error('Final evaluation requires three development title groups and held-out captures')
  const developmentTitles = new Set(development.map(row => row.title))
  if (final.some(row => developmentTitles.has(row.title))) throw new Error('Final title groups must be excluded from development')
  const groups = validateTitleCaptures([...development, ...final])
  return { scope: 'fixed-development; final held-out titles only; recorded coordinates only', calibration: 'unvalidated',
    folds: [...groups].filter(([title]) => !developmentTitles.has(title)).map(([title, scenes]) => evaluateTitleFold(development, title, scenes)) }
}

/** One score per independent calibration title, maximized over both scenes
 * and every pinned coordinate. Fixed training data is never fitted on holdouts.
 * This is a simultaneous P5 envelope on this pinned experiment only. */
export function calibratePinnedForecastBound(captures, trainingTitles, alpha) {
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) throw new Error('Explicit risk alpha must be between zero and one')
  const groups = validateTitleCaptures(captures)
  const training = new Set(trainingTitles)
  if (training.size !== trainingTitles.length || training.size < 2 || [...training].some(title => !groups.has(title)) ||
      training.size >= groups.size) throw new Error('Require at least two fixed training titles and independent calibration titles')
  for (const [title, scenes] of groups) {
    if (scenes.some(row => row.rows.length !== row.report.benchmarkCapture.length)) {
      throw new Error('Conformal calibration requires complete pinned coverage: ' + title)
    }
  }
  const fit = captures.filter(row => training.has(row.title))
  if (fit.reduce((sum, row) => sum + row.rows.length, 0) > 256) throw new Error('Forecast training exceeds 256 observations')
  const scores = []
  for (const [title, scenes] of groups) {
    if (training.has(title)) continue
    let maxUnderprediction = 0
    for (const scene of scenes) {
      const train = fit.flatMap(row => row.rows.map(({ point, probeMs }) => ({
        point: { ...point, outputBytes: point.outputBytes / row.cap * scene.cap }, probeMs,
      })))
      for (const { point } of scene.rows) {
        const forecast = solveOptimStreamProbe(scene.report.benchmarkCapture, [point], [], train, scene.cap, undefined, false)?.prediction
        if (!forecast) throw new Error('Unavailable forecast in calibration: ' + title)
        maxUnderprediction = Math.max(maxUnderprediction, point.vmafP5 - forecast.p5)
      }
    }
    scores.push({ title, maxUnderprediction })
  }
  const rank = Math.ceil((scores.length + 1) * (1 - alpha))
  return { scope: 'fixed-training; simultaneous P5 upper envelope on pinned scenes and coordinates only',
    trainingTitles, calibrationTitles: scores.length, alpha, rank, scores,
    upperResidualP5: rank <= scores.length ? scores.map(row => row.maxUnderprediction).sort((a, b) => a - b)[rank - 1] : null,
    status: rank <= scores.length ? 'finite-pinned-bound' : 'insufficient-independent-titles',
    productionStoppingAuthorized: false }
}

async function loadCapture(resultPath, tracePath) {
  const report = JSON.parse(await readFile(resultPath, 'utf8'))
  const events = (await readFile(tracePath, 'utf8')).split(/\r?\n/).filter(line => line.startsWith('{')).map(line => JSON.parse(line))
  return { ...readForecastEvidence(report, events), events }
}

async function main(args) {
  const [first, second] = args
  if (!first || !second || args.length !== 2) throw new Error(
    'Usage (Node 26): node scripts/optimstream-forecast-replay.mjs <result.json> <trace.jsonl> | --held-out <manifest.json> | --final-held-out <manifest.json> | --calibrate-bound <manifest.json> | --calibrate-adaptive <manifest.json>')
  if (first === '--final-held-out') {
    const manifest = JSON.parse(await readFile(second, 'utf8'))
    const load = async entries => {
      if (!Array.isArray(entries) || entries.some(row => typeof row.title !== 'string' || !row.title.trim() ||
        typeof row.report !== 'string' || typeof row.trace !== 'string')) throw new Error('Expected development and final arrays of {title, report, trace} entries')
      return Promise.all(entries.map(async row => bindFinalForecastCapture(row,
        await loadCapture(resolve(dirname(second), row.report), resolve(dirname(second), row.trace)))))
    }
    return evaluateFinalHeldOutTitles(await load(manifest.development), await load(manifest.final))
  }
  if (first === '--held-out' || first === '--calibrate-bound' || first === '--calibrate-adaptive') {
    const manifest = JSON.parse(await readFile(second, 'utf8'))
    const entries = first === '--held-out' ? manifest : manifest.captures
    if (!Array.isArray(entries) || entries.some(row => typeof row.title !== 'string' || !row.title.trim() ||
      typeof row.report !== 'string' || typeof row.trace !== 'string')) throw new Error('Expected array of {title, report, trace} entries')
    const captures = await Promise.all(entries.map(async row => ({ title: row.title,
      ...await loadCapture(resolve(dirname(second), row.report), resolve(dirname(second), row.trace)) })))
    if (first === '--calibrate-adaptive') return calibrateAdaptiveForecastBound(captures, manifest, { solveOptimStreamProbe, createOptimStreamPosteriorCache })
    if (first === '--calibrate-bound') {
      if (!Array.isArray(manifest.trainingTitles)) throw new Error('Specify fixed trainingTitles and alpha in calibration manifest')
      return calibratePinnedForecastBound(captures, manifest.trainingTitles, manifest.alpha)
    }
    return evaluateHeldOutTitles(captures)
  }
  const { cap, rows, sourceBinding } = await loadCapture(first, second)
  if (rows.length < 4 || rows.length > 256) throw new Error('Replay requires 4–256 complete observations')
  const middle = Math.floor(rows.length / 2)
  return { scope: 'chronological; recorded coordinates only', sourceBinding,
    ...evaluateChronologicalForecast(rows.slice(0, middle), rows.slice(middle), rows.map(row => row.point), cap) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(JSON.stringify(await main(process.argv.slice(2)), null, 2))
}
