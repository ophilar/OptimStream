import type { MeasuredCandidate } from './MeasuredOptimizationPolicy'
import type { FileAnalysisResult } from './MediaFileAnalyzer'

export interface TranscodingParams {
  summary: string
  ffmpegArgs?: string[]
  expectedSizeReduction?: string
  warnings?: string[]
  encoder?: string
  crf?: number
  preset?: string
  measuredCandidate?: MeasuredCandidate
  sourceHdrFormat?: string
  expectedAudioCount?: number
  expectedSubtitleCount?: number
  audioTracks?: FileAnalysisResult['audioTracks']
  subtitleTracks?: FileAnalysisResult['subtitleTracks']
}
