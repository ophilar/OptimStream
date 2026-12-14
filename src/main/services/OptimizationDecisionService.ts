import type { AudioTrackForDecision } from './LanguageDecisionService'

export interface OptimizationDecisionAudioTrack extends AudioTrackForDecision {
  codec: string
  profile?: string
  channels: number
  bitrateKbps?: number
  isDefault: boolean
  hasObjectAudio: boolean
  channelLayout?: string
  isCommentary?: boolean
  isAudioDescription?: boolean
  isAccessibility?: boolean
}
