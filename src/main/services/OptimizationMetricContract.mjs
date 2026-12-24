export const LEGACY_VMAF_MODEL = 'vmaf_v0.6.1'
export const SDR_VMAF_V1_MODEL = 'vmaf_v1.0.16_3d0h'
export const SDR_VMAF_V1_4K_MODEL = 'vmaf_v1.0.16_1d5h_2160'
export const HDR_VMAF_V1_MODEL = 'hdr_vmaf_v1.1.8_3d0h'
export const HDR_VMAF_V1_4K_MODEL = 'hdr_vmaf_v1.1.8_1d5h_2160'
export const VMAF_SCORE_MAXIMUM = 100
export const isSdrVmafV1Model = model => model === SDR_VMAF_V1_MODEL || model === SDR_VMAF_V1_4K_MODEL
export const isHdrVmafV1Model = model => model === HDR_VMAF_V1_MODEL || model === HDR_VMAF_V1_4K_MODEL
export const isNativeVmafModel = model => isSdrVmafV1Model(model) || isHdrVmafV1Model(model)
export const CAMBI_ENCODING_CONTRACT = 'encoded-side-v1'
export function isCambiEncoding(value) {
  return !!value && Number.isSafeInteger(value.width) && value.width>=144 && value.width<=7680 &&
    Number.isSafeInteger(value.height) && value.height>=144 && value.height<=7680 && [8,10,12,16].includes(value.bitDepth)
}
/** The integrated extractor's reported parameter aliases prove the options
 * were actually applied; a generic or second CAMBI result is not evidence. */
export function integratedCambiReceiptKey(keys,encoded) {
  if(!isCambiEncoding(encoded)||!Array.isArray(keys))return undefined
  const matches=keys.filter(key=>typeof key==='string'&&/^cambi(?:_|$)/.test(key))
  if(matches.length!==1)return undefined
  const key=matches[0]
  for(const [alias,expected] of [['encw',encoded.width],['ench',encoded.height],['encbd',encoded.bitDepth]]){
    const values=[...key.matchAll(new RegExp(`(?:^|_)${alias}_(\\d+)(?=_|$)`,'g'))].map(match=>Number(match[1]))
    if(values.length!==1||values[0]!==expected)return undefined
  }
  return key
}
export function sameCambiEncoding(a,b) {
  return a===undefined ? b===undefined : isCambiEncoding(a)&&isCambiEncoding(b)&&a.width===b.width&&a.height===b.height&&a.bitDepth===b.bitDepth
}

// FFprobe and showinfo use ':' and '/' respectively. Unspecified SAR means
// no aspect-ratio transform was signalled; malformed positive ratios fail closed.
export function normalizeScoringSar(value) {
  if (value === undefined || value === null || value === 'N/A' || value === '0/1' || value === '0:1') return [1,1]
  const match = typeof value === 'string' && /^(\d+)[:/](\d+)$/.exec(value)
  if (!match) throw new Error('Invalid scoring sample aspect ratio')
  let n = Number(match[1]), d = Number(match[2])
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d) || n <= 0 || d <= 0) throw new Error('Invalid scoring sample aspect ratio')
  let a=n,b=d; while(b){const r=a%b;a=b;b=r}
  return [n/a,d/a]
}

/** Choose the default viewing display from the source display extent; no
 * 4K@3H 0–110 score or phone model is substituted. SDR fits the active picture
 * inside that display, never padding. HDR owns its declared short-side scaling
 * and color conversion internally. */
export function scoringViewingGeometry(width,height,sar,domain) {
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<2||height<2||!['sdr','hdr10'].includes(domain)) throw new Error('Invalid scoring geometry')
  const [n,d]=normalizeScoringSar(sar), displayPictureWidth=width*n/d
  if(!Number.isFinite(displayPictureWidth)||displayPictureWidth<2) throw new Error('Invalid scoring display geometry')
  const portrait=displayPictureWidth<height, long=Math.max(displayPictureWidth,height),short=Math.min(displayPictureWidth,height)
  const is4k=long>1920||short>1080
  const longTarget=is4k?3840:1920,shortTarget=is4k?2160:1080
  const displayWidth=portrait?shortTarget:longTarget,displayHeight=portrait?longTarget:shortTarget
  const model=domain==='sdr'?(is4k?SDR_VMAF_V1_4K_MODEL:SDR_VMAF_V1_MODEL):(is4k?HDR_VMAF_V1_4K_MODEL:HDR_VMAF_V1_MODEL)
  const even=x=>Math.max(2,Math.round(x/2)*2)
  const fit=Math.min(displayWidth/displayPictureWidth,displayHeight/height)
  const outputWidth=domain==='sdr'?Math.min(displayWidth,even(displayPictureWidth*fit)):even(displayPictureWidth)
  const outputHeight=domain==='sdr'?Math.min(displayHeight,even(height*fit)):even(height)
  return {model,geometry:{version:1,displayWidth,displayHeight,width:outputWidth,height:outputHeight,
    sourceWidth:width,sourceHeight:height,sarNumerator:n,sarDenominator:d,
    transform:domain==='sdr'?'active-picture-fit':'model-conversion-target'}}
}
function validViewingGeometry(m){
  const g=m.viewingGeometry
  if(g===undefined)return true // legacy evidence is readable, never equal to geometry-versioned evidence
  if(!g||g.version!==1)return false
  try { const actual=scoringViewingGeometry(g.sourceWidth,g.sourceHeight,`${g.sarNumerator}/${g.sarDenominator}`,m.domain)
    return actual.model===m.model&&Object.keys(actual.geometry).every(k=>actual.geometry[k]===g[k])&&Object.keys(g).length===Object.keys(actual.geometry).length
  }catch{return false}
}

/** Shared numeric contract for aggregate candidate evidence, independent of approval and cache ownership. */
export function hasValidMeasuredCandidateMetrics(candidate) {
  const positive = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0
  const nonnegative = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0
  const vmaf = (value) => nonnegative(value) && value <= VMAF_SCORE_MAXIMUM
  return positive(candidate.outputBytes) && positive(candidate.sampledDurationSeconds) &&
    vmaf(candidate.vmafMean) && vmaf(candidate.vmafP5) && nonnegative(candidate.cambiMean)
}

/** Exact scored evidence is comparable independently of size or final quality tier. */
export function isComparableOptimStreamObservation(row) {
  return row.incompleteMeasurement !== true && !row.qualityRejectedReason && !row.playbackBlockers?.length &&
    hasValidMeasuredCandidateMetrics(row)
}

/** Only these named model versions integrate CAMBI into VMAF. */
export function vmafIncludesCambi(model) {
  return isNativeVmafModel(model)
}

/** Validate the metric identity at persisted and replay evidence boundaries. */
export function isOptimizationMetricBasis(value) {
  if (!value || typeof value !== 'object') return false
  const m = value
  return m.vmafMaximum === VMAF_SCORE_MAXIMUM && (
    (m.model === LEGACY_VMAF_MODEL && m.domain === 'sdr' && m.qualityContract === 'legacy-audit') ||
    (isSdrVmafV1Model(m.model) && m.domain === 'sdr' && ['uncalibrated', 'calibrated'].includes(m.qualityContract)) ||
    (isHdrVmafV1Model(m.model) && m.domain === 'hdr10' && ['uncalibrated','calibrated'].includes(m.qualityContract) &&
      m.colorEvidence==='embedded' && m.rangeEvidence==='embedded')) &&
    ['embedded', 'inferred', 'ambiguous'].includes(m.colorEvidence) &&
    ['embedded', 'measured', 'unknown'].includes(m.rangeEvidence) && validViewingGeometry(m) &&
    (m.cambiContract===undefined || m.cambiContract===CAMBI_ENCODING_CONTRACT&&isNativeVmafModel(m.model))
}

/** Classify an observed difference for review, not for admission or rejection. */
export function uncalibratedQualityReviewBand(delta, bands) {
  if (!Number.isFinite(delta) || !bands) return 'unresolved'
  const { lowPriorityBelow, inspectScenesAt } = bands
  if (!Number.isFinite(lowPriorityBelow) || !Number.isFinite(inspectScenesAt) ||
      lowPriorityBelow <= 0 || inspectScenesAt <= lowPriorityBelow) return 'unresolved'
  const magnitude = Math.abs(delta)
  if (magnitude < lowPriorityBelow) return 'low-priority'
  return magnitude < inspectScenesAt ? 'inconclusive' : 'inspect-scenes'
}

/** Compare the scoring contract, not the route by which color tags were established. */
export function sameOptimizationMetricContract(expected, observed) {
  return isOptimizationMetricBasis(expected) && isOptimizationMetricBasis(observed) &&
    expected.model === observed.model && expected.domain === observed.domain &&
    expected.vmafMaximum === observed.vmafMaximum && expected.qualityContract === observed.qualityContract && expected.cambiContract===observed.cambiContract &&
    (expected.viewingGeometry===undefined ? observed.viewingGeometry===undefined : observed.viewingGeometry!==undefined &&
      Object.keys(expected.viewingGeometry).every(k=>expected.viewingGeometry[k]===observed.viewingGeometry[k]))
}
