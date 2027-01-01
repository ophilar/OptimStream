# Standalone OptimStream runtime

Totality and other consumers launch this external CLI with an explicit Node 24+ executable. OptimStream owns discovery, measurements, selection previews and selected encoding; the caller owns media selection, naming, publication and replacement policy. No development server is needed at runtime.

## Build and install

1. Check out the intended OptimStream revision and run `npm run setup` to install the pinned dependencies.
2. Run `npm run build:runtime-package -- --out-dir <new-absolute-release-directory>`. The builder requires a clean runtime-source boundary and validates the installed FluxCommon package against the existing pinned checkout. It emits lazy ESM chunks, a locked native SQLite dependency and a SHA-256 receipt for every emitted file.
3. For native distribution, supply `--archive <new-directory>/optimstream-runtime-<platform>-<arch>.zip` to the same builder. The ZIP includes the complete installed production lock closure, native SQLite and both SHA-256 receipts; the producer verifies SQLite from the payload itself. No dependency installation in the payload is needed. Check `node optimstream.mjs --version` and `node optimstream.mjs --help` with an external Node executable at least major 24 and the exact recorded Node ABI. Each platform/architecture requires independent qualification.
4. In Totality Settings > Services configure the standalone `.mjs` entry, native Node, FFmpeg, FFprobe, the qualified VMAFx scorer/backend, and the existing OptimStream data directory. Launch Totality directly, not with an incompatible legacy launcher.

Use only protocol-2 requests. A capability check is not evidence for a qualified recommendation. Discovery, preview, and selected execution have distinct evidence contracts. Do not approve an unissued selection or invent a recommendation when the engine reports insufficient validation.

The distribution receipt includes exact payload file hashes, platform, architecture, Node minimum major and required ABI, and the runtime package digest. An installer must verify the official asset SHA-256 and all receipt claims before atomic installation. The archive includes neither Node nor FFmpeg/VMAFx binaries, development source nor user data. Build from a clean runtime-source boundary. To verify the actual archive, run `node --test scripts/runtime-distribution.test.mjs`.
