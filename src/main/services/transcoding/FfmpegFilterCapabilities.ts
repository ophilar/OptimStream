
export function parseFfmpegFilterNames(listing: string): string[] {
  return Array.from(listing.matchAll(/^[ \t]?([TSC. ]{3})[ \t]+([a-z0-9_]+)\b/gim), match => match[2])
}

export function requireFfmpegFilters(listing: string, requiredFilters: readonly string[]): void {
  const available = new Set(parseFfmpegFilterNames(listing))
  const missing = requiredFilters.filter(filter => !available.has(filter))
  if (missing.length) {
    throw new Error(`FFmpeg is missing required filter${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}. Install an FFmpeg build that provides these filters.`)
  }
}

/** FFmpeg's decoder inventory names each implementation and explicitly
 * declares aliases with "(codec <name>)". Do not infer support from prose. */
export function parseFfmpegVideoDecoderCodecs(listing: string): Set<string> {
  const codecs = new Set<string>()
  for (const match of listing.matchAll(/^[ \t]*V[A-Z.]{5}[ \t]+([a-z0-9_]+)[ \t]+(.+)$/gim)) {
    codecs.add(match[1].toLowerCase())
    const alias = /\(codec ([a-z0-9_]+)\)\s*$/i.exec(match[2])
    if (alias) codecs.add(alias[1].toLowerCase())
  }
  return codecs
}

/** Inventory presence is only necessary, never sufficient for decoding a
 * particular bitstream; actual decoder/score failures remain authoritative. */
export function requireFfmpegVideoDecoders(listing: string, required: readonly string[]): void {
  const available = parseFfmpegVideoDecoderCodecs(listing)
  const missing = [...new Set(required)].filter(codec => !available.has(codec))
  if (missing.length) {
    throw new Error('Configured frame scorer does not declare video decoder support for: ' + missing.join(', '))
  }
}

/** Preserve the build token, not just the major/minor version. A release
 * requirement is explicit; arbitrary git snapshots do not satisfy it. */
export function ffmpegVersionEvidence(output: string, required?: string): string {
  const version = /^ffmpeg version ([^\s]+)/m.exec(output)?.[1] ?? 'unknown'
  if (required !== undefined) {
    if (!/^\d+\.\d+(?:\.\d+)?$/.test(required)) throw new Error('Invalid required FFmpeg release')
    if (version !== required && !version.startsWith(required + '-') &&
        !version.startsWith(required + '+') && !(required.split('.').length === 2 &&
          version.startsWith(required + '.') && /^\d+(?:[-+].*)?$/.test(version.slice(required.length + 1)))) {
      throw new Error('Required FFmpeg ' + required + '; installed build is ' + version)
    }
  }
  return version
}
