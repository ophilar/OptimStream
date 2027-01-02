/**
 * Single Source of Truth (SSOT) for Language Normalization and Mappings
 *
 * Supports ISO 639-1 (2-letter), ISO 639-2/B (3-letter bibliographic),
 * ISO 639-2/T (3-letter terminology), and ISO 639-3 codes.
 */

// Mapping of 3-letter codes, legacy codes, and aliases to canonical 2-letter ISO 639-1 codes
export const LANGUAGE_ALIASES_TO_2: Record<string, string> = {
  // English
  eng: 'en',
  en: 'en',
  english: 'en',
  '英語': 'en',

  // Hebrew
  heb: 'he',
  he: 'he',
  iw: 'he',

  // German
  deu: 'de',
  ger: 'de',
  de: 'de',

  // French
  fra: 'fr',
  fre: 'fr',
  fr: 'fr',

  // Spanish
  spa: 'es',
  es: 'es',

  // Italian
  ita: 'it',
  it: 'it',

  // Japanese
  jpn: 'ja',
  ja: 'ja',
  japanese: 'ja',
  '日本語': 'ja',

  // Korean
  kor: 'ko',
  ko: 'ko',

  // Chinese
  zho: 'zh',
  chi: 'zh',
  zh: 'zh',
  cmn: 'zh',
  yue: 'zh',

  // Russian
  rus: 'ru',
  ru: 'ru',

  // Portuguese
  por: 'pt',
  pt: 'pt',

  // Dutch
  nld: 'nl',
  dut: 'nl',
  nl: 'nl',

  // Polish
  pol: 'pl',
  pl: 'pl',

  // Swedish
  swe: 'sv',
  sv: 'sv',

  // Norwegian
  nor: 'no',
  nob: 'no',
  nno: 'no',
  no: 'no',

  // Danish
  dan: 'da',
  da: 'da',

  // Finnish
  fin: 'fi',
  fi: 'fi',

  // Hindi
  hin: 'hi',
  hi: 'hi',

  // Arabic
  ara: 'ar',
  ar: 'ar',

  // Czech
  ces: 'cs',
  cze: 'cs',
  cs: 'cs',

  // Greek
  ell: 'el',
  gre: 'el',
  el: 'el',

  // Turkish
  tur: 'tr',
  tr: 'tr',

  // Vietnamese
  vie: 'vi',
  vi: 'vi',

  // Thai
  tha: 'th',
  th: 'th',

  // Hungarian
  hun: 'hu',
  hu: 'hu',

  // Indonesian
  ind: 'id',
  id: 'id',

  // Ukrainian
  ukr: 'uk',
  uk: 'uk',

  // Romanian
  ron: 'ro',
  rum: 'ro',
  ro: 'ro',

  // Bulgarian
  bul: 'bg',
  bg: 'bg',

  // Croatian
  hrv: 'hr',
  scr: 'hr',
  hr: 'hr',

  // Serbian
  srp: 'sr',
  scc: 'sr',
  sr: 'sr',

  // Slovak
  slk: 'sk',
  slo: 'sk',
  sk: 'sk',

  // Slovenian
  slv: 'sl',
  sl: 'sl',

  // Persian / Farsi
  fas: 'fa',
  per: 'fa',
  fa: 'fa',

  // Filipino / Tagalog
  tgl: 'tl',
  fil: 'tl',
  tl: 'tl',

  // Undetermined
  und: 'und',
  undetermined: 'und',
  unknown: 'und',
}

const languageDisplayNames =
  typeof Intl !== 'undefined' && Intl.DisplayNames
    ? new Intl.DisplayNames(['en'], { type: 'language' })
    : null

/**
 * Format language code (e.g. "en", "eng", "ja", "heb") to friendly human-readable name (e.g. "English", "Hebrew", "Japanese")
 */
export function formatLanguage(code?: string | null): string {
  if (!code) return 'Unknown'
  const normalized = normalizeLanguage(code)
  if (!normalized || normalized === 'und') return 'Undetermined / Untagged'
  try {
    return languageDisplayNames?.of(normalized) || code.toUpperCase()
  } catch {
    return code.toUpperCase()
  }
}

// Resolve human-readable names using the runtime's CLDR translations.
// Build the index only for text labels; normal ISO tags take the direct path.
let languageCodesByName: Map<string, string | null> | undefined

function languageCodeFromName(name: string): string | undefined {
  if (!languageCodesByName) {
    const english = new Intl.DisplayNames(['en'], { type: 'language' })
    const codes: string[] = []
    for (let a = 97; a <= 122; a++) {
      for (let b = 97; b <= 122; b++) {
        const code = String.fromCharCode(a, b)
        if (english.of(code) !== code) codes.push(code)
      }
    }

    const names = new Map<string, string | null>()
    for (const locale of codes) {
      const localized = new Intl.DisplayNames([locale], { type: 'language' })
      for (const code of codes) {
        const label = localized.of(code)?.normalize('NFKC').toLowerCase()
        const canonical = new Intl.Locale(code).language
        if (!label || !canonical) continue
        if (!names.has(label)) names.set(label, canonical)
        else if (names.get(label) !== canonical) names.set(label, null)
      }
    }
    languageCodesByName = names
  }
  return languageCodesByName.get(name) ?? undefined
}

/**
 * Normalize ISO language codes, BCP 47 language subtags, and recognized
 * language names in any locale supported by the runtime's ICU data.
 */
export function normalizeLanguage(language?: string | null): string | null {
  if (!language) return null
  const cleaned = language.trim().normalize('NFKC').toLowerCase().split(/[-_]/)[0]
  if (!cleaned) return null
  if (LANGUAGE_ALIASES_TO_2[cleaned]) return LANGUAGE_ALIASES_TO_2[cleaned]
  if (/^[a-z]{2,3}$/.test(cleaned)) return new Intl.Locale(cleaned).language ?? cleaned
  return languageCodeFromName(cleaned) ?? cleaned
}

/**
 * Compares two language codes to see if they refer to the exact same language
 */
export function isSameLanguage(codeA?: string | null, codeB?: string | null): boolean {
  if (!codeA || !codeB) return false
  const normA = normalizeLanguage(codeA)
  const normB = normalizeLanguage(codeB)
  if (normA && normB && normA === normB) return true
  const nameA = formatLanguage(codeA)
  const nameB = formatLanguage(codeB)
  if (nameA !== 'Unknown' && nameA !== 'Undetermined / Untagged' && nameA === nameB) {
    return true
  }
  return false
}
