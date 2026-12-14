export const PROVIDER_TYPES = ['plex', 'jellyfin', 'emby', 'kodi', 'kodi-local', 'kodi-mysql', 'local', 'mediamonkey'] as const
export type ProviderType = typeof PROVIDER_TYPES[number]

export interface AudioTrack {
  index: number
  codec: string
  channels: number
  bitrate: number
  language?: string
  title?: string
  profile?: string
  sampleRate?: number
  streamIndex?: number
  isDefault?: boolean
  hasObjectAudio?: boolean
}

// Subtitle track information
export interface SubtitleTrack {
  index: number
  codec: string
  language?: string
  title?: string
  isDefault?: boolean
  isForced?: boolean
}

export type EvidenceStatus = 'measured' | 'estimated' | 'insufficient'
export type EvidenceConfidence = 'high' | 'medium' | 'low' | 'none'
export type SavingsCoverage = 'complete' | 'partial' | 'insufficient'
export type SavingsBasis =
  | 'audio_stream_removal'
  | 'subtitle_stream_removal'
  | 'audio_stream_removal_and_transcode_model'
  | 'audio_transcode_model'
  | 'video_sample_encode'
  | 'representative_video_sample_projection'
  | 'video_bitrate_estimate'
  | 'audio_bitrate_estimate'
  | 'mixed_estimates'
  | 'mixed_measured'
  | 'mixed_measured_and_estimated'
  | 'insufficient_data'

export interface MediaItem {
  id?: number

  // Source tracking (for multi-provider support)
  source_id?: string
  source_type?: ProviderType
  library_id?: string // Library ID within the source

  // Provider item ID (was plex_id, now generic but kept for compatibility)
  plex_id: string
  title: string
  sort_title?: string
  year?: number
  type: 'movie' | 'episode'
  series_title?: string
  season_number?: number
  episode_number?: number

  // File information
  file_path: string
  file_size_bytes: number
  duration_ms: number

  // Video quality
  resolution: string
  width: number
  height: number
  video_codec: string
  video_bitrate_kbps: number

  // Audio quality
  audio_codec: string
  audio_channels: number
  audio_bitrate_kbps: number

  // Enhanced video quality metadata
  video_frame_rate?: number      // 23.976, 24, 60 fps
  color_bit_depth?: number        // 8, 10, 12 bits
  hdr_format?: string             // "None", "HDR10", "Dolby Vision", "HLG"
  color_space?: string            // "bt709", "bt2020nc"
  video_profile?: string          // "high", "main 10"
  video_level?: number            // 41, 50, 51
  dolby_vision_profile?: number | null // 0 means probed and absent; null means unavailable or not probed

  // Enhanced audio quality metadata
  audio_profile?: string          // "lc", "he", "truehd"
  audio_sample_rate?: number      // 48000, 96000 Hz
  has_object_audio?: boolean      // Atmos/DTS:X flag

  // All audio tracks (JSON string in DB, parsed here)
  audio_tracks?: string           // JSON array of AudioTrack

  // All subtitle tracks (JSON string in DB, parsed here)
  subtitle_tracks?: string        // JSON array of SubtitleTrack

  // Container metadata
  container?: string              // "mkv", "mp4", "avi"

  // File modification tracking (for skip-unchanged optimization)
  file_mtime?: number             // Unix timestamp of file modification time

  // Deep FFprobe/FFmpeg analysis (JSON) and measurement timestamp
  deep_analysis?: string
  deep_analysis_at?: string

  // Metadata
  imdb_id?: string
  tmdb_id?: string
  series_tmdb_id?: string // Show-level TMDB ID for episodes (from Plex show metadata)
  series_identity_key?: string | null
  original_language?: string | null
  audio_language?: string | null
  quality_tier?: string
  tier_quality?: string
  tier_score?: number | null
  efficiency_score?: number | null
  video_savings_bytes?: number | null
  needs_upgrade?: boolean
  poster_url?: string
  episode_thumb_url?: string
  season_poster_url?: string
  summary?: string

  // Estimated savings
  evidence_status?: string | null
  savings_coverage?: SavingsCoverage

  // Ratings
  tmdb_rating?: number            // 0-10 scale from TMDB vote_average

  // User override flag (preserves user-selected metadata during rescans)
  user_fixed_match?: boolean

  // Watch history
  play_count?: number
  last_watched_at?: string        // ISO 8601

  // Multi-version support
  version_count?: number          // Cached count of versions (default 1)

  // Timestamps
  created_at: string
  updated_at: string
}
