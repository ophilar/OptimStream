import path from 'node:path'

// Shared by the standalone CLI and Vitest.
export const buildAliases = {
  '@main': path.resolve(import.meta.dirname, 'src/main'),
  '@shared': path.resolve(import.meta.dirname, 'src/shared')
}
