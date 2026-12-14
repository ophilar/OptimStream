# OptimStream

Measured video optimization using FFmpeg, Bayesian search, cached evidence and independent output validation.

Imported from Totality at 19a9f391f96bbc92a1b28e7bbadfac4d30a84c16. The original MIT license is preserved.

## Run

Requires Git, Node.js 24 or newer and FFmpeg/FFprobe with the required scoring and encoder support.

```sh
npm run setup
npm link
optimstream --version
optimstream --measure-file /absolute/input.mkv
optimstream --request request.json
npm test
```

The JSON request interface uses protocol version 1. A minimal request is `{"protocolVersion":1,"sourcePath":"/absolute/input.mkv"}`. Add `outputPath` to request a distinct verified output. Input is read-only. The engine returns JSON and exit codes 0 (complete), 1 (error), or 2 (incomplete evidence).

Set `TOTALITY_OPTIMSTREAM_DATA_DIR` to the existing absolute canonical observation directory to reuse existing measurements. Keep the same directory during migration. The mathematical specification is in [docs/optimstream-mathematical-model.html](docs/optimstream-mathematical-model.html).

Migration checkpoint: standalone source imported; Totality's existing review/publication integration remains until equivalence tests and the executable cutover are complete.
