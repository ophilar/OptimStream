
import type { FileAnalysisResult } from '../MediaFileAnalyzer'
import type { TranscodeOptions } from './types'
import { normalizeLanguage } from '../../constants/languages'
import { isProtectedAudioTrack, isCommentaryTrack, isAudioDescriptionTrack, isAccessibilityTrack } from '../utils/audioTrackUtils'

export type DefaultSubtitleSelection = 'preserve' | 'none' | number

export interface StreamSelectionPlan {
  audioStreamIndexes: number[]
  subtitleStreamIndexes: number[]
  defaultSubtitle: DefaultSubtitleSelection
}

/** Read-only review projection of the stream mappings used by FFmpeg. */
export interface PlannedAudioStream {
  index: number
  action: 'keep' | 'remove' | 'convert'
  targetCodec?: string
}

export function getPlannedAudioStreams(
  analysis: Pick<FileAnalysisResult, 'audioTracks'>,
  plan: Pick<StreamSelectionPlan, 'audioStreamIndexes'>,
  conversions: readonly { sourceIndex: number; codec: string }[] = [],
): PlannedAudioStream[] {
  const retained = new Set(plan.audioStreamIndexes)
  const converted = new Map(conversions.map(({ sourceIndex, codec }) => [sourceIndex, codec]))
  return analysis.audioTracks.map(({ index }) => {
    if (!retained.has(index)) return { index, action: 'remove' }
    const targetCodec = converted.get(index)
    return targetCodec ? { index, action: 'convert', targetCodec } : { index, action: 'keep' }
  })
}

export interface SubtitleSelectionPolicy {
  language?: string
  forced?: boolean
  hearingImpaired?: boolean
  title?: string
}

export type StreamSelectionPolicy =
  | {
      audio: 'all'
      subtitle: 'all'
      subtitleLanguageWhitelist?: string[]
      defaultSubtitle?: 'preserve' | 'none' | SubtitleSelectionPolicy
    }
  | {
      audio: 'original-and-protected'
      originalLanguage: string
      subtitle: 'all'
      subtitleLanguageWhitelist?: string[]
      defaultSubtitle?: 'preserve' | 'none' | SubtitleSelectionPolicy
    }
  | {
      audio: 'explicit'
      audioIndexes: number[]
      subtitle: 'all'
      subtitleLanguageWhitelist?: string[]
      defaultSubtitle?: 'preserve' | 'none' | SubtitleSelectionPolicy
    }

function resolvePolicyIndexes(analysis: FileAnalysisResult, policy: StreamSelectionPolicy): number[] {
  if (policy.audio === 'all') return analysis.audioTracks.map(track => track.index)
  if (policy.audio === 'explicit') return policy.audioIndexes
  const original = normalizeLanguage(policy.originalLanguage)
  if (!original || original === 'und') throw new Error('A known original language is required for original-and-protected audio policy')
  const result = analysis.audioTracks.filter(track => {
    const protectedTrack = isProtectedAudioTrack(track)
    const language = normalizeLanguage(track.language)
    if ((!language || language === 'und') && !protectedTrack) throw new Error(`Audio stream ${track.index} has no reliable language tag`)
    return protectedTrack || language === original
  }).map(track => track.index)
  const originalTracks = analysis.audioTracks.filter(track => normalizeLanguage(track.language) === original)
  if (originalTracks.length === 0) throw new Error(`No audio stream matches original language ${policy.originalLanguage}`)
  if (!originalTracks.some(track => !isCommentaryTrack(track) && !isAudioDescriptionTrack(track) && !isAccessibilityTrack(track))) {
    throw new Error(`No primary audio stream matches original language ${policy.originalLanguage}`)
  }
  return result
}

function resolvePolicySubtitle(policy: StreamSelectionPolicy, analysis: FileAnalysisResult, selected: number[]): number | 'preserve' | 'none' {
  const choice = policy.defaultSubtitle
  if (choice === undefined || choice === 'preserve') return 'preserve'
  if (choice === 'none') return 'none'
  const candidates = analysis.subtitleTracks.filter(track => selected.includes(track.index))
    .filter(track => choice.language === undefined || normalizeLanguage(track.language) === normalizeLanguage(choice.language))
    .filter(track => choice.forced === undefined || track.isForced === choice.forced)
    .filter(track => choice.title === undefined || track.title === choice.title)
  if (choice.hearingImpaired !== undefined && candidates.some(track => track.isHearingImpaired === undefined)) {
    throw new Error('Subtitle policy requires known hearing-impaired disposition for every matching candidate')
  }
  const matching = choice.hearingImpaired === undefined ? candidates : candidates.filter(track => track.isHearingImpaired === choice.hearingImpaired)
  if (matching.length !== 1) throw new Error(`Subtitle policy resolved to ${matching.length} tracks; exactly one is required`)
  return matching[0].index
}

function selectIndexes(
  available: ReadonlyArray<{ index: number }>,
  requested: number[] | undefined,
  label: 'Audio' | 'Subtitle'
): number[] {
  const availableIndexes = new Set(available.map(track => track.index))
  const selected = requested === undefined ? [...availableIndexes] : requested
  const unique = new Set<number>()

  for (const index of selected) {
    if (!Number.isInteger(index) || index < 0) throw new Error(`${label} stream index must be a non-negative integer`)
    if (!availableIndexes.has(index)) throw new Error(`${label} stream ${index} is not available`)
    if (unique.has(index)) throw new Error(`${label} stream ${index} was selected more than once`)
    unique.add(index)
  }

  return selected
}

export function selectSubtitleStreamIndexes(
  subtitleTracks: ReadonlyArray<{ index: number; language?: string; isForced?: boolean }>,
  languageWhitelist: readonly string[],
): number[] {
  const normalizedWhitelist = new Set(languageWhitelist.map(normalizeLanguage).filter((language): language is string => Boolean(language)))
  return subtitleTracks
    .filter(track => track.isForced || (track.language && normalizedWhitelist.has(normalizeLanguage(track.language) ?? '')))
    .map(track => track.index)
}

export function buildStreamSelectionPlan(analysis: FileAnalysisResult, options: TranscodeOptions): StreamSelectionPlan {
  const policy = options.streamSelection
  const policyAudio = policy ? resolvePolicyIndexes(analysis, policy) : undefined
  const audioStreamIndexes = selectIndexes(analysis.audioTracks, policyAudio, 'Audio')

  let subtitleCandidates: number[] | undefined = undefined
  if (
    policy?.subtitleLanguageWhitelist &&
    policy.subtitleLanguageWhitelist.length > 0
  ) {
    subtitleCandidates = selectSubtitleStreamIndexes(analysis.subtitleTracks, policy.subtitleLanguageWhitelist)
  }

  const subtitleStreamIndexes = selectIndexes(analysis.subtitleTracks, subtitleCandidates, 'Subtitle')
  const requestedDefault = policy ? resolvePolicySubtitle(policy, analysis, subtitleStreamIndexes) : undefined
  if (typeof requestedDefault === 'number' && !subtitleStreamIndexes.includes(requestedDefault)) {
    throw new Error(`Subtitle stream ${requestedDefault} is not selected`)
  }

  return {
    audioStreamIndexes,
    subtitleStreamIndexes,
    defaultSubtitle: requestedDefault ?? 'preserve'
  }
}

/** The stock mux witness preserves one PNG attached picture natively in MP4;
 * Matroska remux instead creates a second playable video. Never drop the
 * artwork or claim an unverified conversion. */
export function assertRetainedArtworkTarget(analysis: FileAnalysisResult, outputExtension: string) {
  const artwork=analysis.embeddedArtwork??[]
  if(artwork.length&&(artwork.length!==1||outputExtension!=='.mp4'||artwork.some(row=>row.mimeType!=='image/png'||
      !Number.isSafeInteger(row.streamIndex)||row.streamIndex<0||row.streamIndex===analysis.video?.index)))
    throw new Error('Attached artwork retention is not yet qualified for the target container; refusing to drop it')
  return artwork
}

const attachedArtworkMap='0:disp:attached_pic'
const primaryVideoOptions=new Set(['-fps_mode','-pix_fmt','-color_range','-color_primaries','-color_trc','-colorspace',
  '-tag:v','-b:v','-threads:v','-profile:v','-level:v','-maxrate','-bufsize'])

/** Full command remains the authority; artwork is copied, never filtered or encoded. */
export function appendRetainedArtworkMapping(args: string[], artwork: NonNullable<FileAnalysisResult['embeddedArtwork']>) {
  if(!artwork.length)return
  for(let i=0;i<args.length;i++){
    if(args[i]==='-vf')args[i]='-filter:v:0'
    else if(primaryVideoOptions.has(args[i]))args[i]+=args[i].endsWith(':v')?':0':':v:0'
  }
  const retained=['-map',attachedArtworkMap]
  for(let i=1;i<=artwork.length;i++)retained.push(`-c:v:${i}`,'copy',`-disposition:v:${i}`,'+attached_pic')
  args.splice(args.length-1,0,...retained)
}

/** Remove only the canonical static artwork map from the measured sample
 * artifact; the complete command still identifies the final retention plan. */
export function removeRetainedArtworkMapping(args: string[]) {
  const mapIndex=args.findIndex((arg,index)=>arg==='-map'&&args[index+1]===attachedArtworkMap)
  if(mapIndex<0)return
  args.splice(mapIndex,2)
  let retained=0
  for(let i=args.length-2;i>=0;i--){
    if(/^\-c:v:[1-9]\d*$/.test(args[i])&&args[i+1]==='copy'){
      const disposition=args.indexOf(args[i].replace('-c:','-disposition:'))
      if(disposition<0||args[disposition+1]!=='+attached_pic')throw new Error('Incomplete retained artwork mapping')
      args.splice(disposition,2)
      args.splice(i,2)
      retained++
    }
  }
  if(!retained)throw new Error('Incomplete retained artwork mapping')
}
export function appendStreamMappingArgs(args: string[], analysis: FileAnalysisResult, options: TranscodeOptions): StreamSelectionPlan {
  if (!analysis.video) throw new Error('Transcoding requires an analyzed video stream')
  if (analysis.embeddedArtwork?.length) throw new Error('Attached artwork retention is not yet qualified for the target container; refusing to drop it')
  const plan = buildStreamSelectionPlan(analysis, options)
  args.push('-map', `0:${analysis.video.index}`)
  for (const index of plan.audioStreamIndexes) args.push('-map', `0:${index}`)
  for (const index of plan.subtitleStreamIndexes) args.push('-map', `0:${index}`)
  if (plan.audioStreamIndexes.length > 0) args.push('-c:a', 'copy')
  if (plan.subtitleStreamIndexes.length > 0) args.push('-c:s', 'copy')
  for (const [outputIndex, sourceIndex] of plan.audioStreamIndexes.entries()) {
    const conversion = options.audioConversions?.find(item => item.sourceIndex === sourceIndex)
    if (conversion) args.push(`-c:a:${outputIndex}`, conversion.codec, `-b:a:${outputIndex}`, `${conversion.bitrateKbps}k`, `-ac:a:${outputIndex}`, String(conversion.channels))
  }
  args.push('-map', '0:t?', '-map_chapters', '0', '-map_metadata', '0')

  // FFmpeg may auto-mark the first subtitle if no source subtitle is default.
  const noRetainedDefault = plan.defaultSubtitle === 'preserve' && !analysis.subtitleTracks.some(track =>
    track.isDefault && plan.subtitleStreamIndexes.includes(track.index))
  if (plan.defaultSubtitle !== 'preserve' || noRetainedDefault) {
    // Change only the default bit. Forced, accessibility, and any other
    // dispositions belong to the copied stream, not to the default policy.
    for (const [outputIndex, sourceIndex] of plan.subtitleStreamIndexes.entries()) {
      args.push(`-disposition:s:${outputIndex}`, sourceIndex === plan.defaultSubtitle ? '+default' : '-default')
    }
  }
  return plan
}
