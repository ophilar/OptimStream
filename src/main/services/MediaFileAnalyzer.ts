// Analyzed result types
export interface AnalyzedVideoStream {
  durationMs?: number
  timestampPrecisionMs?: number
  index: number
  codec: string
  profile?: string
  level?: number
  width: number
  height: number
  bitrateKbps?: number
  frameRate?: number
  bitDepth?: number
  pixelFormat?: string
  colorRange?: string
  colorSpace?: string
  colorTransfer?: string
  colorPrimaries?: string
  hdrFormat?: string
  dolbyVisionProfile?: number
}

export interface AnalyzedAudioStream {
  durationMs?: number
  timestampPrecisionMs?: number
  index: number
  codec: string
  profile?: string
  channels: number
  channelLayout?: string
  bitrateKbps?: number
  sampleRate?: number
  bitDepth?: number
  language?: string
  title?: string
  isDefault: boolean
  hasObjectAudio: boolean
  isCommentary?: boolean
  isAudioDescription?: boolean
  isAccessibility?: boolean
}

export interface AnalyzedSubtitleStream {
  index: number
  codec: string
  language?: string
  title?: string
  isDefault: boolean
  isForced: boolean
  isHearingImpaired?: boolean
}

export interface EmbeddedArtwork {
  mimeType?: string
  streamIndex: number
}

/**
 * Embedded metadata tags extracted from file container (MKV, MP4, etc.)
 * These are authoritatively set in the file and should be prioritized over filename parsing
 */
export interface EmbeddedMetadataTags {
  title?: string           // Movie/episode title from container tags
  year?: number            // Release year (from date or year tag)
  description?: string     // Plot synopsis/description
  // TV-specific tags
  showName?: string        // Series name (for TV episodes)
  seasonNumber?: number    // Season number
  episodeNumber?: number   // Episode number (sort order)
  episodeTitle?: string    // Episode title (if different from main title)
}

export interface FileAnalysisResult {
  metadataProbeVersion?: number
  optimizationMeasurement?: {
    preflightId: string
    cacheKey: string
    qualityProfile: import('./MeasuredOptimizationPolicy').OptimizationQualityProfile
    targetCodec?: import('./transcoding/OptimizationCodecPolicy').OptimizationVideoCodec
    nonVideoBytesPerSecond?: number
    sourceSize: number
    sourceMtimeMs: number
    samplingRole: 'measured' | 'projected'
  }
  sourceFingerprint?: { size: number; mtimeMs: number; sha256: string }
  success: boolean
  error?: string
  filePath: string
  container?: string
  durationMs?: number
  fileSizeBytes?: number
  overallBitrateKbps?: number

  video?: AnalyzedVideoStream
  audioTracks: AnalyzedAudioStream[]
  subtitleTracks: AnalyzedSubtitleStream[]
  embeddedArtwork?: EmbeddedArtwork[]
  embeddedMetadata?: EmbeddedMetadataTags
  streamBytes?: Record<number, number>
  deepAnalysis?: {
    peakBitrate?: number
    avgBitrate?: number
    bitrateVariance?: number
    isVariableBitrate?: boolean
    [key: string]: unknown
  }
  fileAnalysisFingerprint?: Partial<import('./utils/FileIdentity').FileIdentity>
  analysisOptions?: { scanBitrate?: boolean; detectVolume?: boolean; includePacketMetrics?: boolean }
}

