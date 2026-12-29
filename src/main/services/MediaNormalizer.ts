/**
 * Normalize video codec to a standard display name
 * Maps various codec identifiers to consistent names
 */
export function normalizeVideoCodec(codec: string | null | undefined): string {
  if (!codec) return ''

  const codecLower = codec.toLowerCase().trim()

  // HEVC / H.265
  if (
    codecLower === 'hevc' ||
    codecLower === 'h265' ||
    codecLower === 'h.265' ||
    codecLower === 'x265' ||
    codecLower.includes('hevc')
  ) {
    return 'HEVC'
  }

  // H.264 / AVC
  if (
    codecLower === 'h264' ||
    codecLower === 'h.264' ||
    codecLower === 'avc' ||
    codecLower === 'x264' ||
    codecLower.includes('avc') ||
    codecLower.includes('h264')
  ) {
    return 'H.264'
  }

  // AV1
  if (codecLower === 'av1' || codecLower.includes('av01')) {
    return 'AV1'
  }

  // VP9
  if (codecLower === 'vp9' || codecLower.includes('vp9')) {
    return 'VP9'
  }

  // VP8
  if (codecLower === 'vp8' || codecLower.includes('vp8')) {
    return 'VP8'
  }

  // MPEG-4 Part 2 (DivX, Xvid)
  if (
    codecLower === 'mpeg4' ||
    codecLower === 'mp4v' ||
    codecLower === 'divx' ||
    codecLower === 'xvid' ||
    codecLower.includes('mpeg4') ||
    codecLower.includes('divx') ||
    codecLower.includes('xvid')
  ) {
    return 'MPEG-4'
  }

  // MPEG-2
  if (
    codecLower === 'mpeg2' ||
    codecLower === 'mpeg2video' ||
    codecLower === 'mp2v' ||
    codecLower.includes('mpeg2')
  ) {
    return 'MPEG-2'
  }

  // VC-1 (Windows Media Video 9)
  if (
    codecLower === 'vc1' ||
    codecLower === 'vc-1' ||
    codecLower === 'wmv3' ||
    codecLower === 'wvc1' ||
    codecLower.includes('vc1') ||
    codecLower.includes('wmv')
  ) {
    return 'VC-1'
  }

  // MPEG-1
  if (codecLower === 'mpeg1' || codecLower === 'mpeg1video') {
    return 'MPEG-1'
  }

  // ProRes
  if (codecLower.includes('prores')) {
    return 'ProRes'
  }

  // DNxHD/DNxHR
  if (codecLower.includes('dnxh')) {
    return 'DNxHD'
  }

  // Return uppercase version of unknown codec
  return codec.toUpperCase()
}

/**
 * Detect if audio track has object-based audio (Atmos, DTS:X)
 */
export function hasObjectAudio(
  codec: string | null | undefined,
  profile: string | null | undefined,
  title: string | null | undefined,
  channelLayout: string | null | undefined
): boolean {
  const codecLower = (codec || '').toLowerCase()
  const profileLower = (profile || '').toLowerCase()
  const titleLower = (title || '').toLowerCase()
  const layoutLower = (channelLayout || '').toLowerCase()

  // Explicit object-audio codec labels are evidence even without a separate
  // profile/title. Channel count alone is not evidence of object audio.
  if (codecLower.includes('atmos') || /dts[: -]?x/.test(codecLower)) return true

  // Atmos detection
  const hasAtmos =
    profileLower.includes('atmos') ||
    titleLower.includes('atmos') ||
    layoutLower.includes('atmos')

  // Explicit DTS:X profile/title evidence, not arbitrary occurrences of x (e.g. DTS Express).
  const hasDtsX = profileLower.trim() === 'x' || /dts[: -]?x/.test(profileLower) || /dts[: -]?x/.test(titleLower)

  // Atmos can be in TrueHD or E-AC-3
  if (hasAtmos && (codecLower.includes('truehd') || codecLower.includes('eac3') || codecLower.includes('ec3'))) {
    return true
  }

  // DTS:X is based on DTS-HD MA
  if (hasDtsX && codecLower.includes('dts')) {
    return true
  }

  return false
}
