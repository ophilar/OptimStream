import { nativeOptimizationBitDepth, normalizeFfmpegPixelEvidence, normalizeFfmpegColorTag } from './utils/ffprobeMetadata'
import { LEGACY_VMAF_MODEL, SDR_VMAF_V1_MODEL, HDR_VMAF_V1_MODEL, SDR_VMAF_V1_4K_MODEL, HDR_VMAF_V1_4K_MODEL, VMAF_SCORE_MAXIMUM, scoringViewingGeometry, normalizeScoringSar, CAMBI_ENCODING_CONTRACT, type ViewingGeometry } from './OptimizationMetricContract.mjs'
export { LEGACY_VMAF_MODEL, SDR_VMAF_V1_MODEL, HDR_VMAF_V1_MODEL, SDR_VMAF_V1_4K_MODEL, HDR_VMAF_V1_4K_MODEL, VMAF_SCORE_MAXIMUM, isOptimizationMetricBasis, sameOptimizationMetricContract } from './OptimizationMetricContract.mjs'

export { hasValidMeasuredCandidateMetrics, isComparableOptimStreamObservation } from './OptimizationMetricContract.mjs'

export type OptimizationMetricBasis = ({ viewingGeometry?:ViewingGeometry;cambiContract?:typeof CAMBI_ENCODING_CONTRACT } & (
  | { model: typeof LEGACY_VMAF_MODEL; domain: 'sdr'; vmafMaximum: 100; qualityContract: 'legacy-audit'; colorEvidence: 'embedded' | 'inferred' | 'ambiguous'; rangeEvidence: 'embedded' | 'measured' | 'unknown' }
  | { model: typeof SDR_VMAF_V1_MODEL | typeof SDR_VMAF_V1_4K_MODEL; domain: 'sdr'; vmafMaximum: 100; qualityContract: 'uncalibrated' | 'calibrated'; colorEvidence: 'embedded' | 'inferred' | 'ambiguous'; rangeEvidence: 'embedded' | 'measured' | 'unknown' }
  | { model: typeof HDR_VMAF_V1_MODEL | typeof HDR_VMAF_V1_4K_MODEL; domain: 'hdr10'; vmafMaximum: 100; qualityContract: 'uncalibrated' | 'calibrated'; colorEvidence: 'embedded' | 'inferred' | 'ambiguous'; rangeEvidence: 'embedded' | 'measured' | 'unknown' }))

export const LEGACY_VMAF_AUDIT: OptimizationMetricBasis =
  { model: LEGACY_VMAF_MODEL, domain: 'sdr', vmafMaximum: VMAF_SCORE_MAXIMUM, qualityContract: 'legacy-audit', colorEvidence: 'embedded', rangeEvidence: 'embedded' }

interface MetricFrameEvidence {
  width?: number
  height?: number
  sampleAspectRatio?: string
  pixelFormat?: string
  colorTransfer?: string
  colorPrimaries?: string
  colorSpace?: string
  colorRange?: string
  unsupportedHdrMetadata?: boolean
}

export type OptimizationMetricIneligibility = {
  domain: 'sdr' | 'hdr10' | 'hlg' | 'dynamic-hdr' | 'unknown'
  code: 'dynamic-hdr' | 'missing-frame-evidence' | 'unsupported-hlg' | 'unverified-colorimetry' |
    'unsupported-sdr-domain' | 'unsupported-hdr10-domain'
  message: string
}

export type OptimizationMetricEligibility =
  | { status: 'supported'; metricBasis: OptimizationMetricBasis }
  | { status: 'unsupported'; reason: OptimizationMetricIneligibility }

export class OptimizationMetricEligibilityError extends Error {
  constructor(readonly reason: OptimizationMetricIneligibility) {
    super(reason.message)
    this.name = 'OptimizationMetricEligibilityError'
  }
}

export function assessOptimizationMetricBasis(frame: MetricFrameEvidence): OptimizationMetricEligibility {
  const { width, height, colorTransfer, colorPrimaries, colorSpace, unsupportedHdrMetadata } = frame
  const validGeometry = Number.isSafeInteger(width) && Number(width) >= 2 && Number.isSafeInteger(height) && Number(height) >= 2
  const { pixelFormat, colorRange } = normalizeFfmpegPixelEvidence(frame.pixelFormat, frame.colorRange)
  const bitDepth = nativeOptimizationBitDepth(pixelFormat)
  const normalizedTransfer = normalizeFfmpegColorTag(colorTransfer)
  const normalizedPrimaries = normalizeFfmpegColorTag(colorPrimaries)
  const normalizedSpace = normalizeFfmpegColorTag(colorSpace)
  const normalizedRange = normalizeFfmpegColorTag(colorRange)
  const domain = unsupportedHdrMetadata ? 'dynamic-hdr' : normalizedTransfer === 'smpte2084' ? 'hdr10'
    : normalizedTransfer === 'arib-std-b67' ? 'hlg' : [normalizedTransfer, normalizedPrimaries, normalizedSpace].includes('bt709') ? 'sdr' : 'unknown'
  const unsupported = (code: OptimizationMetricIneligibility['code'], message: string): OptimizationMetricEligibility =>
    ({ status: 'unsupported', reason: { domain, code, message } })
  try { normalizeScoringSar(frame.sampleAspectRatio) } catch { return unsupported('missing-frame-evidence','Invalid sample aspect ratio') }
  if (unsupportedHdrMetadata) return unsupported('dynamic-hdr', 'Dolby Vision, HDR10+ and dynamic HDR are outside the SDR VMAF measurement domain')
  const colorTags = [normalizedTransfer, normalizedPrimaries, normalizedSpace]
  const hasSdrTag = colorTags.includes('bt709')
  const hasHdrTag = colorTags.some(tag => ['smpte2084', 'arib-std-b67', 'bt2020', 'bt2020nc'].includes(tag ?? ''))
  const coherentSdr = colorTags.every(tag => !tag || tag === 'bt709')
  if (hasSdrTag && hasHdrTag) return unsupported('unverified-colorimetry', 'Contradictory SDR and HDR color metadata is blocked')
  // The native HDR model is a distinct measurement contract. Require
  // coherent, explicitly ranged 10-bit PQ evidence; never reinterpret HDR
  // as SDR, infer missing HDR tags, or admit dynamic metadata.
  if (normalizedTransfer === 'smpte2084' && normalizedPrimaries === 'bt2020' && normalizedSpace === 'bt2020nc' &&
      validGeometry &&
      bitDepth === 10 && ['tv','pc'].includes(colorRange ?? '')) {
    const {model,geometry}=scoringViewingGeometry(width!,height!,frame.sampleAspectRatio,'hdr10')
    return {status:'supported',metricBasis:{model,viewingGeometry:geometry,cambiContract:CAMBI_ENCODING_CONTRACT,domain:'hdr10',vmafMaximum:VMAF_SCORE_MAXIMUM,
      qualityContract:'uncalibrated',colorEvidence:'embedded',rangeEvidence:'embedded'}}
  }
  if (normalizedTransfer === 'smpte2084' || normalizedTransfer === 'arib-std-b67' || normalizedPrimaries === 'bt2020' || normalizedSpace === 'bt2020nc') {
    return unsupported(normalizedTransfer === 'arib-std-b67' ? 'unsupported-hlg' : 'unsupported-hdr10-domain', 'Unsupported HDR evidence is outside the SDR and native HDR10 optimization measurement domains')
  }
  if (!validGeometry || !pixelFormat || (normalizedRange !== undefined && !['tv', 'pc'].includes(normalizedRange))) {
    return unsupported('missing-frame-evidence', 'VMAF v1 requires verified geometry, pixel format and compatible range evidence')
  }
  if (!coherentSdr || !bitDepth) {
    return unsupported('unverified-colorimetry', 'SDR classification requires coherent BT.709 metadata or metadata-free 8/10-bit 4:2:0 evidence')
  }
  const colorEvidence = colorTags.every(tag => tag === 'bt709') ? 'embedded' : 'inferred'
  const rangeEvidence = colorRange === 'tv' || colorRange === 'pc' ? 'embedded' : 'unknown'
  const {model,geometry}=scoringViewingGeometry(width!,height!,frame.sampleAspectRatio,'sdr')
  return { status: 'supported', metricBasis: { model,viewingGeometry:geometry,cambiContract:CAMBI_ENCODING_CONTRACT, domain: 'sdr', vmafMaximum: VMAF_SCORE_MAXIMUM,
    // Model eligibility and geometry do not establish a subjective acceptance floor.
    qualityContract: 'uncalibrated', colorEvidence, rangeEvidence } }
}

export function resolveOptimizationMetricBasis(frame: MetricFrameEvidence): OptimizationMetricBasis {
  const result = assessOptimizationMetricBasis(frame)
  if (result.status === 'unsupported') throw new OptimizationMetricEligibilityError(result.reason)
  return result.metricBasis
}
