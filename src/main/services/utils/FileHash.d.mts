import type { BigIntStats } from 'node:fs'
import type { FileHandle } from 'node:fs/promises'

export const readBytes: number
export function withStableFile<T>(filePath: string, expected: BigIntStats | undefined, signal: AbortSignal | undefined,
  action: (handle: FileHandle, before: BigIntStats) => Promise<T>): Promise<T>
export function readExactHash(handle: FileHandle, size: bigint, signal?: AbortSignal): Promise<string>
export function hashFileIdentity(filePath: string, options?: {
  expected?: BigIntStats; signal?: AbortSignal
}): Promise<{ sha256: string; bytes: string; method: 'full-sha256' }>
export function sha256File(filePath: string, signal?: AbortSignal): Promise<string>
