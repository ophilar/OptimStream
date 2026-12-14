import { defineConfig } from 'vitest/config'
import { buildAliases } from './buildAliases.mts'

export default defineConfig({ resolve: { alias: buildAliases }, test: { environment: 'node', include: ['tests/unit/**/*.test.ts'] } })
