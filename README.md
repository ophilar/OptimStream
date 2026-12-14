# OptimStream

Measured video optimization using FFmpeg, Bayesian search, cached evidence and independent output validation.

Imported from Totality at 19a9f391f96bbc92a1b28e7bbadfac4d30a84c16. The original MIT license is preserved.

## Design

[Product design and architecture](docs/design.md) defines the optimization contract, solver boundary and release acceptance. The [mathematical model](docs/optimstream-mathematical-model.html) specifies the search mathematics.

## Run

Requires Git, Node.js 24 or newer and FFmpeg/FFprobe on PATH with the required scoring and encoder support. A consumer may supply an explicit pair of tool paths in its JSON request.

```sh
npm run setup
npm link
optimstream --version
optimstream --measure-file /absolute/input.mkv
optimstream --request request.json
npm test
```

The JSON request interface uses protocol version 2 and validates against the [public request schema](src/shared/optimstream-protocol.mjs). A minimal request is `{"protocolVersion":2,"sourcePath":"/absolute/input.mkv"}`. Add `outputPath` to request a distinct verified output. Input is read-only. Production uses local filesystem identity, with no full-source content hashing. Protocol 2 requires a coordinated Totality adapter migration; keep the existing installed protocol 1 executable for the current desktop review route until cutover. The engine returns JSON and exit codes 0 (complete), 1 (error), or 2 (incomplete evidence). To obtain or validate the canonical local file identity without media probing, use `{"protocolVersion":2,"operation":"identify-source","sourcePath":"/absolute/input.mkv"}` (optionally supply `expectedSourceKey`).

Set `TOTALITY_OPTIMSTREAM_DATA_DIR` to the existing absolute canonical observation directory to reuse existing measurements. Keep the same directory during migration. The mathematical specification is in [docs/optimstream-mathematical-model.html](docs/optimstream-mathematical-model.html).

## Integration cutover

The executable accepts `encoderPolicy` (automatic, hardware or software) and an optional explicit `gpuId` for hardware. With a request file, `--supervised` uses the open stdin pipe as the caller's lifetime; closing it cancels the search and media processes cooperatively. The caller must wait for exit, including cleanup; capability discovery may finish an outstanding probe before cancellation is observed.

Cutover acceptance:
1. Install and run the standalone regression suite against the imported revision.
2. Preserve desktop stream selection, target conversion, GPU policy, source identity, sample artifacts and their hashes, playback qualification, cancellation, and final publication evidence across the process boundary.
3. Compare desktop and standalone on identical source/command/window contracts, including cache reuse and failure paths. Then remove the superseded desktop optimizer and its standalone scripts. Until those checks pass, the existing desktop review route remains the active one.

No new algorithm or data store is required for the migration.
