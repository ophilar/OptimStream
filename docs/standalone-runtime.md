# Standalone OptimStream runtime

Totality and other consumers launch this external CLI with an explicit Node 24+ executable. OptimStream owns discovery, measurements, selection previews and selected encoding; the caller owns media selection, naming, publication and replacement policy. No development server is needed at runtime.

## Build and install

1. Check out the intended OptimStream revision and run `npm run setup` to install the pinned dependencies.
2. Run `npm run build:runtime-package -- --out-dir <new-absolute-release-directory>`. The builder requires a clean runtime-source boundary and validates the installed FluxCommon package against the existing pinned checkout. It emits lazy ESM chunks, a locked native SQLite dependency and a SHA-256 receipt for every emitted file.
3. In the release directory run `npm ci --omit=dev` with the generated lockfile. Check `node optimstream.mjs --version` and `node optimstream.mjs --help`. Native packages and platform ABI must be qualified independently.
4. In Totality Settings > Services configure the standalone `.mjs` entry, native Node, FFmpeg, FFprobe, the qualified VMAFx scorer/backend, and the existing OptimStream data directory. Launch Totality directly, not with an incompatible legacy launcher.

Use only protocol-2 requests. A capability check is not evidence for a qualified recommendation. Discovery, preview, and selected execution have distinct evidence contracts. Do not approve an unissued selection or invent a recommendation when the engine reports insufficient validation.

The package does not distribute FFmpeg or VMAFx binaries.
