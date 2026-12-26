import type { Stats } from 'node:fs'

/** Stable source identity for reuse of filesystem-derived media evidence. */
export type FileIdentity = Pick<Stats, 'size' | 'mtimeMs' | 'ctimeMs' | 'ino'>
