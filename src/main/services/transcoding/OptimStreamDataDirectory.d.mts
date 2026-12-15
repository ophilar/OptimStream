export type OptimStreamStorage = { directory: string; ownership: 'explicit' | 'legacy' | 'native' }
export function configuredOptimStreamDataDirectory(): string | undefined
export function nativeOptimStreamCacheDirectory(platform?: NodeJS.Platform, env?: NodeJS.ProcessEnv, home?: string): string
export function resolveOptimStreamStorage(legacyDirectory: string, profileDirectory: string, nativeDirectory?: string): OptimStreamStorage
