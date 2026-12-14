import { paretoEnvelope, uncoveredParetoBoxes, prepareParetoGain } from '@fluxcommon/optimization'

const volume = point => point.reduce((product, axis) => product * axis, 1)
const keyOrder = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0

/** Marginal dominated volume using FluxCommon's disjoint uncovered boxes.
 * Nonnegative intersection sums avoid subtracting almost equal total volumes. */
function marginal(point, boxes) {
  return boxes.reduce((sum, box) => sum + volume(point.map((axis, i) =>
    Math.max(0, Math.min(axis, box.upper[i]) - box.lower[i]))), 0)
}

/** Experimental measured-domain selector. Coordinates are normalized quality
 * and whole-file savings; optional effort is actual encode seconds/media second.
 * A frozen effort reference is derived from observed extent, not a nonlinear
 * speed preference. Equal or incomplete timings use an explicit 3-axis projection.
 * This is not independent qualification or a statistical convergence certificate. */
export function selectAnchoredRecommendationSet(points, { effortReference } = {}) {
  const seen = new Set()
  for (const point of points) {
    if (typeof point.key !== 'string' || !point.key || seen.has(point.key) ||
        ![point.mean, point.p5, point.savings].every(v => Number.isFinite(v) && v >= 0 && v <= 1) ||
        point.savings === 0 || (point.effort !== undefined && !(Number.isFinite(point.effort) && point.effort > 0)))
      throw new Error('Invalid or duplicate measured recommendation coordinate')
    seen.add(point.key)
  }
  if (effortReference !== undefined && !(Number.isFinite(effortReference) && effortReference > 0))
    throw new Error('Invalid frozen effort reference')
  let minEffort = Infinity, maxEffort = -Infinity
  const completeEffort = points.length > 0 && points.every(point => point.effort !== undefined)
  if (completeEffort) for (const point of points) {
    minEffort = Math.min(minEffort, point.effort)
    maxEffort = Math.max(maxEffort, point.effort)
  }
  const reference = completeEffort
    ? effortReference ?? (maxEffort > minEffort ? maxEffort + (maxEffort - minEffort) : undefined)
    : undefined
  if (reference !== undefined && !Number.isFinite(reference)) throw new Error('Unrepresentable effort reference')
  const axes = ['mean', 'p5', 'savings', ...(reference === undefined ? [] : ['encode-effort'])]
  const dimensions = axes.length
  const rows = points.map(point => ({ ...point, values: [point.mean, point.p5, point.savings,
    ...(reference === undefined ? [] : [Math.max(0, 1 - point.effort / reference)])] }))
  // Pareto envelope identifies joint quality anchors, including all ties at
  // the same quality pair. Stable configuration keys break equal gains.
  const qualityPairs = new Set(paretoEnvelope(rows.map(row => ({ x: row.mean, y: row.p5 })))
    .map(row => JSON.stringify([row.x, row.y])))
  const anchors = rows.filter(row => qualityPairs.has(JSON.stringify([row.mean, row.p5])))
  const singletonOrder = (a, b) => volume(b.values) - volume(a.values) || keyOrder(a, b)
  const seed = anchors.sort(singletonOrder)[0]
  if (!seed) return { axes, effortReference: reference, keys: [], qualityAnchorKeys: [],
    bounds: [], evidence: 'measured-domain-only', optimalityCertified: false }
  // A linear number of candidate gain evaluations per slot, even when
  // many anchors exist. The singleton bound covers every omitted anchor.
  const ranked = [...rows].sort(singletonOrder)
  const selected = [seed], selectedKeys = new Set([seed.key])
  let utility = volume(seed.values)
  const bounds = []
  for (let k = 1; k <= 3; k++) {
    const boxes = uncoveredParetoBoxes(selected.map(row => row.values), dimensions)
    const gains = rows.filter(row => !selectedKeys.has(row.key))
      .map(row => ({ row, gain: marginal(row.values, boxes) }))
      .sort((a, b) => b.gain - a.gain || keyOrder(a.row, b.row))
    // For any <=k set A, submodularity implies U(A) <= U(R) +
    // sum of its k largest marginal gains relative to R. The independent
    // anchor+singleton bound covers even anchors not evaluated as seeds.
    const residualBound = utility + gains.slice(0, k).reduce((sum, row) => sum + row.gain, 0)
    const singletonBound = volume(seed.values) + ranked.slice(0, k - 1).reduce((sum, row) => sum + volume(row.values), 0)
    const upper = Math.max(utility, Math.min(1, residualBound, singletonBound))
    bounds.push({ k, keys: selected.map(row => row.key), lower: utility,
      upper, gap: upper - utility })
    if (k < 3 && gains[0]?.gain > 0) {
      const { row, gain } = gains[0]
      selected.push(row); selectedKeys.add(row.key); utility = Math.min(1, utility + gain)
    }
  }
  // Real-arithmetic bounds on the observed domain only; floating-point
  // error is not outward-rounded. Do not claim a certified gap or use it
  // as a stopping condition. No empirical utility resolution is assumed.
  return { axes, effortReference: reference, keys: selected.map(row => row.key),
    qualityAnchorKeys: anchors.map(row => row.key).sort(), bounds,
    evidence: 'measured-domain-only', optimalityCertified: false }
}

/** Adapt existing measured observations without changing approval or cache
 * ownership. Use source container bytes, retained rate and video-rate cap
 * separately; the cap itself is not the normalization denominator. */
export function measuredRecommendationSet(measurements, { sourceBytes, durationSeconds, retainedBytesPerSecond,
  maximumVideoRate, candidateKey, comparable, effortReference }) {
  if (!(Number.isFinite(sourceBytes) && sourceBytes > 0 && Number.isFinite(durationSeconds) && durationSeconds > 0 &&
      Number.isFinite(retainedBytesPerSecond) && retainedBytesPerSecond >= 0 && Number.isFinite(maximumVideoRate) && maximumVideoRate > 0))
    return undefined
  const eligible = measurements.filter(row => comparable(row) &&
    row.outputBytes / row.sampledDurationSeconds < maximumVideoRate)
  if (new Set(eligible.map(row => row.metricBasis?.model)).size > 1) throw new Error('Mixed recommendation metric models')
  const points = eligible.flatMap(row => {
    const outputBytes = (row.outputBytes / row.sampledDurationSeconds + retainedBytesPerSecond) * durationSeconds
    if (!(outputBytes < sourceBytes)) return []
    const effort = row.encodingDurationMs / 1000 / row.sampledDurationSeconds
    return [{ key: candidateKey(row), mean: row.vmafMean / 100, p5: row.vmafP5 / 100,
      savings: 1 - outputBytes / sourceBytes, effort: Number.isFinite(effort) && effort > 0 ? effort : undefined }]
  })
  return selectAnchoredRecommendationSet(points, { effortReference })
}

/** Three-axis acquisition, with a frozen measured anchor and incumbent set.
 * Candidate savings is relative to the full projected video-rate ceiling;
 * the caller scales by video ceiling/source rate to recover file utility.
 * For each retained subset, max(0,E[improvement]) is a lower bound on
 * E[max(0,improvement)] under the modeled independent marginals. This is
 * not global reoptimization or an upper bound for stopping. */
export function prepareAnchoredReplacementGain(points) {
  const selection = selectAnchoredRecommendationSet(points.map(({ effort, ...point }) => point))
  if (!selection.keys.length) return undefined
  const byKey = new Map(points.map(point => [point.key, point]))
  const selected = selection.keys.map(key => byKey.get(key))
  const anchors = new Set(selection.qualityAnchorKeys)
  const baseline = selection.bounds.at(-1).lower
  const values = row => [row.mean, row.p5, row.savings]
  const retained = selected.length < 3 ? [selected] :
    selected.map((_, i) => selected.filter((_, j) => i !== j))
      .filter(rows => rows.some(row => anchors.has(row.key)))
  const alternatives = retained.map(rows => {
    const boxes = uncoveredParetoBoxes(rows.map(values), 3)
    const utility = rows.reduce((sum, row, i) =>
      sum + marginal(values(row), uncoveredParetoBoxes(rows.slice(0, i).map(values), 3)), 0)
    return { loss: Math.max(0, baseline - utility), gain: prepareParetoGain(boxes, 3) }
  })
  return {
    keys: selection.keys, baseline,
    expectedGain(axes) {
      if (axes.length !== 3) throw new Error('Replacement acquisition requires mean, P5 and savings axes')
      return Math.max(0, ...alternatives.map(({ loss, gain }) => gain(axes) - loss))
    },
  }
}
