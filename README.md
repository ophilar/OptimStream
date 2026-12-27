# OptimStream

Measured video optimization using FFmpeg, Bayesian search, cached evidence and independent output validation.

Imported from Totality at 19a9f391f96bbc92a1b28e7bbadfac4d30a84c16. The original MIT license is preserved.

## Design

[Product design and architecture](docs/design.md) defines the optimization contract, solver boundary and release acceptance. The [mathematical model](docs/optimstream-mathematical-model.html) specifies the search mathematics.

## Run

Requires Git, Node.js 24 or newer (Node.js 26 LTS recommended), and FFmpeg/FFprobe on PATH with the required scoring and encoder support. A consumer may supply an explicit pair of tool paths in its JSON request.

```sh
npm run setup
npm link
optimstream --version
optimstream --request request.json
npm test
```

For a reproducible clean checkout install, run `npm run setup` from the repository
root. It verifies the clean pinned FluxCommon checkout at revision
`c13a38fea67d6b93511d32d9c13f53e6f0217d09`, then installs the committed
`package-lock.json` with `npm ci`. The private CLI distribution is the checkout
itself; `npm link` is only a local convenience and does not publish or fetch a
different package. To smoke-test the installed command without media, run
`optimstream --version` and confirm it reports `{"name":"OptimStream","protocolVersion":2}`.

The JSON request interface uses protocol version 2 and validates against the [public request schema](src/shared/optimstream-protocol.mjs). A minimal request is `{"protocolVersion":2,"sourcePath":"/absolute/input.mkv"}`. This discovers recommendations only; it never starts a full-file output encode. To stage an audited choice, submit a separate protocol-2 `encode-selection` request with its selection receipt and a distinct output path. Legacy direct-output requests retain their explicit `outputPath` contract. Input is read-only. Live discovery and research use local filesystem identity, with no full-source content hashing. This does not replace frame or output integrity checks. Protocol 2 requires a coordinated Totality adapter migration; keep the existing installed protocol 1 executable for the current desktop review route until cutover. The engine returns JSON and exit codes 0 (complete), 1 (error), or 2 (incomplete evidence). JSON request failures include a versioned `{protocolVersion, operation, error: {kind, message}}` terminal envelope; structured progress and terminal status always go to stderr, including supervised calls; stdout carries the protocol receipt. To obtain or validate the canonical local file identity without media probing, use `{"protocolVersion":2,"operation":"identify-source","sourcePath":"/absolute/input.mkv"}` (optionally supply `expectedSourceKey`).

For native 8-bit 4:2:0, FFmpeg reports full range as yuv420p with pc range or as the equivalent yuvj420p. OptimStream uses the same layout and explicit range for both, rejects contradictory metadata, and checks the decoded reference and output. This does not change the eligibility rules for other color domains.

To discover capabilities using a specific tool pair, send `{"protocolVersion":2,"operation":"capabilities","ffmpegPath":"ffmpeg","ffprobePath":"ffprobe","refreshCapabilities":true}`. Absolute tool paths are also accepted. The result is a protocol 2 envelope with the capability report.

Normally the engine automatically resolves its cache. For an explicit migration binding, set `OPTIMSTREAM_DATA_DIR` to the existing absolute canonical observation directory. `TOTALITY_OPTIMSTREAM_DATA_DIR` remains a compatibility alias; conflicting bindings are rejected. With one existing observation store, OptimStream binds that directory directly; multiple distinct stores require explicit reconciliation. Keep the same authoritative directory during migration. The mathematical specification is in [docs/optimstream-mathematical-model.html](docs/optimstream-mathematical-model.html).

### Optional CUDA scoring (Windows SDR)

The default scorer stays on the ordinary FFmpeg CPU backend. For an opt-in run,
set the backend and an absolute path to the separate VMAFx-enabled FFmpeg:

```powershell
$env:OPTIMSTREAM_VMAFX_BACKEND = 'cuda'
$env:OPTIMSTREAM_VMAFX_FFMPEG = 'C:\path\to\private-vmafx-bundle\ffmpeg.exe'
optimstream --request request.json
```

Keep the bundle's matching VMAFx DLL beside its FFmpeg; do not install it onto
PATH or replace the regular FFmpeg/FFprobe. The ordinary tools still handle
probing, encoding and stream checks. The qualified private scorer has an embedded
VMAF v1 model and supports the documented SDR input codecs only. Unsupported
inputs, a missing filter, incomplete scores or CPU fallback in any CUDA
extractor fail the scoring request. Backend and scorer identity are separated
from default CPU measurement evidence. For an already staged output, use the
existing protocol-2 `verify-output` request and approved finalist evidence;
it scores and returns the existing quality decision without encoding again.
The opt-in supports ordinary measurement-only discovery and audited protocol-2
selected execution with the same configured scorer. The selected output must
still pass independent full-file verification. Use a fresh CLI environment
without these variables for ordinary CPU operation.
This release uses an **external, optional scorer**: OptimStream neither ships
nor downloads a CUDA binary. Build and install it separately if you want CUDA;
otherwise use the ordinary CPU backend. Keep the matching `vmafx-1.dll` and
any required runtime dependencies beside the dedicated scorer executable.

#### Build the optional scorer yourself (Windows x64, SDR)

The private validated build used the following upstream source revisions. The
recipe below records that build configuration, not a certified fresh build on
another machine. The tagged rc.3 release alone is not the exact VMAFx revision.

- [FFmpeg n9.0.2](https://github.com/FFmpeg/FFmpeg/tree/n9.0.2), peeled commit `946fcce07b6dcd0331c8cc609192aeff5e1924f8`.
- [VMAFx source](https://github.com/VMAFx/vmafx/tree/7134fe8b7d6953f3c8223ead0cafa7a29eb32921), commit `7134fe8b7d6953f3c8223ead0cafa7a29eb32921`.
- [Shared FFmpeg fixes v0.7.0](https://github.com/VMAFx/ffmpeg-patches/tree/v0.7.0), upstream archive SHA-256 `b880f99128a94bf36a54416a026dcc064e7765d43c9ec96971ddf85580f86d8a` (44 patches), then VMAFx's four `ffmpeg-patches/series.txt` integrations.
- [dav1d 1.5.3](https://download.videolan.org/pub/videolan/dav1d/1.5.3/dav1d-1.5.3.tar.xz), archive SHA-256 `732010aa5ef461fa93355ed2c6c5fedb48ddc4b74e697eaabe8907eaeb943011`, built static for AV1 decoding.
- [nv-codec-headers](https://github.com/FFmpeg/nv-codec-headers/tree/0a6fba9a2820628b8103464f4c8753ee05838baa), commit `0a6fba9a2820628b8103464f4c8753ee05838baa`.

Use a fresh work directory (a short path without spaces), an x64 Visual Studio
Developer PowerShell with MSVC, Windows SDK, compatible NVIDIA CUDA Toolkit
and driver, Python with Meson/Ninja, NASM, Git, and MSYS2 UCRT64 `pkg-config`,
Bash and Make on PATH (plus `xxd` supporting `-n` for embedded models).
Check `Get-Command bash,make,pkg-config` resolves to MSYS2 (Bash/Make from
its `usr/bin` and pkg-config from `ucrt64/bin`), not Git Bash; place those
MSYS2 directories on PATH in this build shell. Configure a local Git committer
name/email for the patched FFmpeg checkout if needed (`git am` requires it).
The validated compiler was MSVC 19.52.37032. In the work directory, obtain
all five sources at the exact revisions above; use folder names `ffmpeg`,
`vmafx`, `ffmpeg-patches`, `dav1d`, `nv-codec-headers`. Verify the two source
archive hashes if using archives, and verify the Git revisions for checkouts.
Use a FFmpeg Git checkout (required by the shared series tool).

Apply the shared series from its own directory using its
[upstream instructions](https://github.com/VMAFx/ffmpeg-patches/tree/v0.7.0#apply-the-series),
then apply the VMAFx integration stack in its listed order. Stop on any patch
error; do not skip a patch or use another release:

```powershell
$env:SCORER_BUILD_ROOT = (Get-Location).Path
Push-Location ffmpeg-patches
python scripts/series.py apply --expect-base ../ffmpeg
if ($LASTEXITCODE -ne 0) { throw 'Shared patch series failed' }
Pop-Location
Get-Content vmafx/ffmpeg-patches/series.txt | Where-Object { $_ -match '^\d{4}-.*\.patch$' } | ForEach-Object {
    $patch = (Resolve-Path "vmafx/ffmpeg-patches/$_").Path
    git -C ffmpeg apply $patch
    if ($LASTEXITCODE -ne 0) { throw "Integration patch failed: $_" }
}

$env:CC = 'cl'
$env:CFLAGS = '/experimental:c11atomics'
$env:CXXFLAGS = '/experimental:c11atomics'
$env:INCLUDE = "$env:SCORER_BUILD_ROOT\nv-codec-headers\include;$env:INCLUDE"
meson setup cuda-build vmafx/core --buildtype=release --prefix="$env:SCORER_BUILD_ROOT\cuda-prefix" --default-library=shared -Dc_std=none -Denable_cuda=true -Denable_zimg=false -Dbuilt_in_models=true -Denable_tests=false -Denable_dnn=disabled -Dnvcc_threads=2
meson compile -C cuda-build -j 2
meson install -C cuda-build --no-rebuild
$env:CFLAGS = '/std:c11 /experimental:c11atomics'
meson setup dav1d-build dav1d --buildtype=release --prefix="$env:SCORER_BUILD_ROOT\dav1d-prefix" --default-library=static -Denable_tools=false -Denable_tests=false -Denable_examples=false
meson compile -C dav1d-build -j 2
meson install -C dav1d-build --no-rebuild
Remove-Item Env:CFLAGS,Env:CXXFLAGS,Env:CC
$env:MSYS2_PATH_TYPE = 'inherit'
bash --noprofile --norc
```

Run each command only after the preceding command succeeds. In that inherited
Bash shell (not a second compiler environment), build the minimal scorer
with the same dynamic MSVC CRT (`/MD`) as its dependencies:

```bash
root=$(cygpath -u "$SCORER_BUILD_ROOT")
export PKG_CONFIG_PATH="$root/cuda-prefix/lib/pkgconfig:$root/dav1d-prefix/lib/pkgconfig"
pkg-config --modversion libvmafx dav1d
cd "$root/ffmpeg"
bash configure --toolchain=msvc --arch=x86_64 --extra-cflags=-MD \
  --disable-autodetect --disable-doc --disable-debug --disable-network \
  --disable-ffplay --disable-ffprobe --disable-everything --enable-ffmpeg \
  --enable-avfilter --enable-swscale --enable-gpl --enable-version3 \
  --enable-libvmafx --enable-libdav1d \
  --enable-filter=vmafx,scale,format,trim,setpts,settb,null,nlmeans,split,vaguedenoiser \
  --enable-demuxer=rawvideo,matroska,mov,nut --enable-decoder=rawvideo,ffv1,h264,hevc,libdav1d \
  --enable-parser=h264,hevc,av1 --enable-encoder=wrapped_avframe \
  --enable-muxer=null --enable-protocol=file,pipe
make -j2 ffmpeg.exe
```

Exit Bash, place `ffmpeg/ffmpeg.exe` and `cuda-prefix/bin/vmafx-1.dll` from
this build together in a dedicated local directory, and check both identities
and filter/decoder registration before configuring OptimStream:

```powershell
$scorer = 'C:\path\to\your-scorer\ffmpeg.exe'
Get-FileHash $scorer, (Join-Path (Split-Path $scorer) 'vmafx-1.dll') -Algorithm SHA256
& $scorer -version
& $scorer -hide_banner -h filter=vmafx
& $scorer -hide_banner -decoders
$env:OPTIMSTREAM_VMAFX_BACKEND = 'cuda'
$env:OPTIMSTREAM_VMAFX_FFMPEG = $scorer
optimstream --request request.json
```

The registered filter and decoder list are prerequisites, not proof of CUDA
execution. An ordinary request must produce real compatible frame scores and
a strict CUDA receipt for every required extractor (no CPU fallback); retain
the resulting tool/measurement identity with the evidence. For verification,
use the existing approved-selection `verify-output` request. The exact
private build qualified SDR with the embedded VMAF v1 3d0h model and the
listed software decode path; this is not a qualification of a fresh binary,
HDR, hardware decode, other backends, or redistribution. See the [actual
qualification evidence](docs/qualification-review.md#native-windows-vmafx-sdr-scorer-validation-2026-12-19).

The release does not redistribute this optional binary. Any future bundle
would still require a matching corresponding-source archive and per-file
license evidence.

Before redistribution, validate that manifest and the bundle itself with
`npm run validate:vmafx-bundle -- <manifest.json> <bundle-root>`. The manifest
must pin the FFmpeg and VMAFx revisions, corresponding-source archive digest,
every shipped runtime file, the adjacent VMAFx DLL, and the license notice covering each file. It is
deliberately identity-based rather than device-based: no adapter ID or host
specific value is part of the release contract.

## Anchored design research

Research, replay, measurement and affinity diagnostics are checkout tools, not installed CLI options. Run `node scripts/optimization-research.mjs --help` for their existing commands. Ordinary discovery does not require a research flag.

The temporal-context study is nonpublishing. Capture exact short/extended windows with
`--capture-context-evidence`, then rerun with `--resume-context-continuous` to compare the
saved scores with a continuous encode of the same configuration on the same source
frames. Both use `--measure-file` and an explicit
`--timeout-seconds` research ceiling. The resume path does not re-encode or rescore the
samples. A size-capped encode records only a lower bound; a completed encode records
actual container bytes and the three center scores. Neither result approves publication
or calibrates production on its own.

An ordinary isolated source-only run can report the compatible title-weighted
residual and measured-cost corpus after search. This diagnostic does not choose
actions or certify the current title. Missing or incompatible evidence is unpriced,
and research-smoke receipts never enter this corpus.

Dec 16 2026, Storos, one Babylon 5 scoring window (24 exact source frames),
AV1 NVENC P7 CQ32.5 10-bit, center-reset denoised VMAF:

| Arm | Mean | P5 | Measured time |
| --- | ---: | ---: | ---: |
| Isolated sample | 98.3940 | 94.0172 | 29.69 s probe |
| Left-extended sample | 98.6838 | 94.5663 | 45.95 s probe |
| Continuous full-file encode | 98.6538 | 93.9137 | 266.73 s encode |

Extended minus continuous error: +0.0300 mean / +0.6526 P5, versus
−0.2598 / +0.1035 for isolated. Extra probe wall time was 16.26 s.
Preparation 16.40 → 22.57 s and scoring 9.93 → 19.48 s dominated.
The continuous container was 1,361,641,543 bytes vs 5,073,196,686 source bytes.
The center P5 fell below the isolated sample; the rejected result is retained,
not an accepted export or evidence that either sampler is generally superior.
Whole-file quality and held-out extrapolation remain unqualified.

On a second title (Lower Decks S05E01, QSV HEVC Medium CQ16 8-bit), the
supported raw Matroska crop preserved all 24 frame hashes, timestamps, and
unspecified range metadata without widening the scorer allowlist. Six prior
probes were reused. Center denoised VMAF mean/P5 was 98.9999/96.5408 isolated,
98.9497/96.7210 extended, and 98.7949/96.4665 continuous. Extending cost
25.47 s more, with mean error +0.1548 vs +0.2050 and P5 error +0.2545 vs
+0.0743. The continuous run took 366.68 s and produced 1,660,727,911 bytes vs
8,242,409,491 source bytes (79.85% smaller). It was retained as rejected.
These two different title/encoder cases are diagnostic; they do not estimate
a qualified covariance for action selection.

Run ordinary local discovery with the same anchored solver as protocol 2 (no strategy flag):

```sh
node scripts/optimization-research.mjs --measure-file /absolute/input.mkv --trace-search
```

Live search and context studies use the same stat-bound filesystem key. Old SHA-bound checkpoints remain historical and cannot be resumed or counted as independent live titles. Statistical modes requiring independent content identity are offline-only; ordinary audited staging is unchanged. An optional `--timeout-seconds` is an operational resource limit rather than a convergence criterion. Export remains gated; production JSON requests and isolated comparison/experiment arms are unchanged.

Add `--capture-context-evidence --timeout-seconds N` to the local file command to select the isolated context-study operation for a nonpublishing smoke trial. If exact compatible tuning observations exist, a content-bound digest freezes one cold pilot before search or audit; Cold admission is unresolved until compatible timing separates setup, duration-dependent encoding and matched-center verification. A single sample duration cannot price a full rehearsal or prove it infeasible. While unpriced, a frozen cold nomination may record only a resumable matched short/refined pair within the explicit deadline, with setup, encode, decode, scoring, and observed media duration recorded separately. It never starts a continuous encode. Without an eligible cached pilot, a fresh isolated search can supply an observed extension; recorded observations can seed a later study. OptimStream replays one transition, scores the same tuning center from the short clip, extended clip and a private continuous encode, and checks the lossless crops for native frame hashes, timing and video tags. The report keeps incremental child probe time, terminal encode time and extra verification time separate. Only the continuous container is measured for actual bytes or a censored lower bound; clip and crop sizes are not substituted. A center regression is research evidence, not an audit failure or approval. A missing matching transition, unsupported crop or interrupted encode remains incomplete. Smoke receipts are not training or promotion evidence.

Existing private OptimStream research traces record a versioned `probe-forecast` before each admitted tuning measurement and link it to the corresponding `probe-result` using a run-local ID. Only `matched-fresh-tuning` is eligible for residual analysis; audit, resumed samples, incomplete, censored and interrupted observations are not joined. The four recorded model centers and their residuals are diagnostic, not a fitted covariance or a new optimizer decision rule.

Existing VMAF review YAML also labels quality-only neighborhoods in traced research reports. Those labels are descriptive: raw VMAF, projected savings and measured encode effort still define the frontier, and practical size/time materiality and material hypervolume stay unresolved. The separately supplied outcome-topology research file is only for explicit historical sensitivity replay, not a default, admission check, or release policy.

The existing isolated calibration research operation uses `--joint-panel-capture`. It visits the entire applicable catalogue on two disjoint panels, including oversized outputs, and reports missing coordinates explicitly. This can be expensive; use an operational budget when needed. The result supplies matched panel observations, not a calibrated adaptive trajectory or export approval.

The protocol 2 request accepts optional `solverKind`: `current-adaptive`, `hybrid-adaptive-lexicographic`, or `anchored-replacement-experimental`. The latter exposes cardinality-aware discovery using production local filesystem identity and the existing observation store; returned recommendations remain provisional until qualification. It cannot request output publication or retained review artifacts. Ordinary protocol-2 discovery (a source request without output or retained review artifacts) defaults to the anchored solver; callers need not select a solver. This exposes audited staging recommendations, not a statistical full-file certificate. Explicit historical comparison and direct-output requests retain their isolated prior contracts temporarily during cutover; these remaining live research routes are scheduled for retirement. The obsolete `--anchored-search` flag is rejected. Independently admitted native discovery can return a `selectionReceipt` (also listed in `selectionReceipts`). Submit it with protocol 2, `operation: "encode-selection"`, the same `sourcePath` and `expectedSourceKey`, and a new absolute `outputPath`. The engine revalidates the source, tools, command and independent cached observations, then executes only that coordinate through the existing full-output verification path; a missing or stale receipt requires renewed qualification. Incomplete anchored results cannot issue a selection receipt. Ordinary anchored discovery with a complete independent audit can issue an audited-staging receipt without a calibration campaign; the existing encode-selection path still verifies actual savings, matched quality, streams and decode before publication. For uncalibrated SDR VMAF v1 verification, matched differences are labeled separately for mean and P5 using the versioned review-only YAML at [quality-review-policy.yaml](src/main/config/quality-review-policy.yaml). These labels do not alter admissibility, output acceptance, or search stopping. A statistical full-file certificate is optional and requires compatible independently validated calibration evidence. The gate recomputes simultaneous bounds, requires separate validation titles and full-file reference evidence, reserves output windows, and records approval digests in the existing observation store. A reserved-panel calibration cannot authorize full-file output. Real-title evidence collection and qualification remain required.

The existing isolated single-source concurrency study uses `--parallel-search`. On verified distinct physical GPU devices, the solver compares joint probe value per elapsed second against other acquisition actions, learns batch costs from compatible receipts, and drains a frozen pair before reconsidering the decision. It can refine the independent-product posterior quadrature when measured computational cost and the compatible opportunity rate justify it. Quadrature estimates are not numerical certificates. Timing evidence is scoped separately from serial and folder runs.

The existing `content-aware` measurement experiment reserves audit windows, partitions a finite source-feature panel, and randomly selects one window per stratum. Its report records the complete strata, selected slots, inclusion probabilities, duration-weighted quality (including pooled P5), video rate and encode effort in `stratifiedPanelEvidence`. These estimates target the declared finite panel and supply the anchored solver's tuning quality, video rate and encode-effort projection. Independent audit receipts retain their own unweighted measurement projection. Anchored progressive audits freeze a randomized order of the reserved disjoint blocks before live measurements; reference replay reuses that exact order. The weighted estimates do not establish full-file statistical coverage or output acceptance. Raw sample receipts remain unchanged; unweighted early size pruning is disabled for the weighted tuning panel.

## Integration cutover

For explicit GPU grain removal, request `grainPolicy: "remove"` together with `grainRemoval: {"backend":"vulkan-nlmeans","gpuId":"<discovered GPU ID>","strength":1,"patchSize":7,"researchSize":15,"parallelism":8}`. All NLMeans controls are explicit; these values illustrate the verified synthetic capability input, not a prescribed creative strength. The stock FFmpeg must expose Vulkan NLMeans and `vulkaninfo --summary` must uniquely identify the actual adapter against the current Windows DirectX physical-device inventory; other platform mappings need qualification. The hardware command route demonstrated on synthetic native frames is same-device NVENC via Vulkan/CUDA; software encoders may consume the GPU-filtered native frames, while unproved hardware routes are excluded. Unsupported explicitly selected GPU transforms fail rather than fall back. The existing wavelet remove preset remains a distinct choice when no GPU transform is requested; preserve-mode structural evaluation is unchanged. Search candidates and final execution apply the same resolved transform to the source; the existing per-window native reference cache prepares a bounded lossless transformed scoring reference for VMAFx without applying the transform a second time. Selected receipts bind device, parameters, native format and FFmpeg fingerprint, and verification re-resolves those fields. Output-size and quality gates do not change.
The executable accepts `encoderPolicy` (automatic, hardware or software) and an optional explicit `gpuId` for hardware. With a request file, `--supervised` uses the open stdin pipe as the caller's lifetime; closing it cancels the search and media processes cooperatively. The caller must wait for exit, including cleanup; capability discovery may finish an outstanding probe before cancellation is observed. Supervised ordinary discovery and selected execution emit JSON stderr events with `event: "optimization-progress"` and a `phase` string. On `phase: "qualified-panel-sealed"`, the engine includes one to three exact source-bound `selectionReceipts` with `qualification: "audited-staging-recommendation"`, `optimalityCertified: false` and `publicationQualified: false`, only after durable approval readback and before optional continuation. A caller may retain these receipts for a subsequent independent `encode-selection` request even if discovery is then cancelled; cancellation remains a terminal error and no output publication is authorized. The current Totality adapter forwards only the phase, so callers requiring this recovery must explicitly retain the receipt event. Only a terminal verified-output receipt authorizes output staging admission.

Cutover acceptance:
1. Install and run the standalone regression suite against the imported revision.
2. Preserve desktop stream selection, target conversion, GPU policy, source identity, sample artifacts and their hashes, playback qualification, cancellation, and final publication evidence across the process boundary.
3. Compare desktop and standalone on identical source/command/window contracts, including cache reuse and failure paths. Then remove the superseded desktop optimizer and its standalone scripts. Until those checks pass, the existing desktop review route remains the active one.

No new algorithm or data store is required for the migration.


For explicit, potentially expensive full-file calibration reference collection, run `node scripts/optimization-research.mjs --measure-file <absolute-video-path> --full-file-reference-capture`. This visits the entire frozen catalogue, one private encode at a time, with actual container byte counts, complete aligned frame scores (including pooled denoised VMAF), encode wall time and stream checks. Oversized reference encodes are retained as signed-savings evidence in the report, not published media. Any missing coordinate or frame coverage prevents a complete reference receipt. Collection can be very costly; the source stays read-only and temporary encodes are removed after confirmed termination. This is reference capture, not calibration or release approval.

For Windows paired VMAFx scoring, the optional local one-shot host headroom helper is built from `scripts/optimstream-host-headroom.c` with the MSVC x64 toolchain (`cl /O2 /MT /W4 optimstream-host-headroom.c Psapi.lib`). Place the verified executable `optimstream-host-headroom.exe` in the single resolved OptimStream data directory. The canonical scheduler admits two-reference batches only for an exact, measured parity/demand receipt bound to the current helper and scorer fingerprint, current commit/physical/VRAM headroom and actual scoring device. Without that evidence, both required metrics are evaluated in one-reference partitions of the same scoring pipeline. This is not a new persistent monitoring service or a setting requiring a user-defined threshold.
