# Standalone OptimStream runtime

Totality and other consumers launch this external CLI with an explicit Node 24+ executable. OptimStream owns discovery, measurements, selection previews and selected encoding; the caller owns media selection, naming, publication and replacement policy. No development server is needed at runtime.

## Build and install

1. Check out the intended OptimStream revision and run `npm run setup` to install the pinned dependencies.
2. Run `npm run build:runtime-package -- --out-dir <new-absolute-release-directory>`. The builder requires a clean runtime-source boundary and validates the installed FluxCommon package against the existing pinned checkout. It emits lazy ESM chunks, a locked native SQLite dependency and a SHA-256 receipt for every emitted file.
3. For native distribution, supply `--archive <new-directory>/optimstream-runtime-<platform>-<arch>.zip` to the same builder. The ZIP includes the complete installed production lock closure, native SQLite and both SHA-256 receipts; the producer verifies SQLite from the payload itself. No dependency installation in the payload is needed. Check `node optimstream.mjs --version` and `node optimstream.mjs --help` with an external Node executable at least major 24 and the exact recorded Node ABI. Each platform/architecture requires independent qualification.
4. In Totality Settings > Services configure the standalone `.mjs` entry, native Node, FFmpeg, FFprobe, the qualified VMAFx scorer/backend, and the existing OptimStream data directory. Launch Totality directly, not with an incompatible legacy launcher.

Use only protocol-2 requests. A capability check is not evidence for a qualified recommendation. Discovery, preview, and selected execution have distinct evidence contracts. Do not approve an unissued selection or invent a recommendation when the engine reports insufficient validation.

The distribution receipt includes exact payload file hashes, platform, architecture, Node minimum major and required ABI, and the runtime package digest. An installer must verify the official asset SHA-256 and all receipt claims before atomic installation. The archive includes neither Node nor FFmpeg/VMAFx binaries, development source nor user data. Build from a clean runtime-source boundary. To verify the actual archive, run `node --test scripts/runtime-distribution.test.mjs`.

## Official managed release candidate (Windows x64)

After normal CI passes on committed `main`, explicitly dispatch **Native OptimStream runtime candidate**. It runs the existing producer once, using the Windows CI Node ABI, verifies the actual extracted archive and real CLI version/help, and retains only `optimstream-runtime-win32-x64.zip` and its SHA-256 sidecar as a workflow artifact. No FFmpeg/VMAFx executable or DLL, Node executable, media, user data or installation is involved. The workflow has read-only repository permissions and cannot publish a GitHub Release.

With the candidate downloaded, verify its exact digest and the consumer's managed-runtime archive verification against those same bytes. Naming the release tag must match the candidate's `optimstream-runtime-receipt.json` version and commit. Only after explicit release approval, attach that unchanged ZIP (not the outer workflow artifact) to the stable, non-draft/non-prerelease GitHub release for the matching version; confirm the API reports exactly one Windows x64 asset with the identical `sha256:` digest, byte length and official release identity. Totality can then discover the official asset through its existing managed-release endpoint and verify the archive and payload before activation. External Node must match the receipt's native ABI; FFmpeg, FFprobe, the individually qualified VMAFx scorer and its dependencies remain user-supplied. This proves the package only, not hardware encoding or recommendation quality.
