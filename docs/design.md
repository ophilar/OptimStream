# OptimStream — design and architecture

Status: product and system design, reconciled against the existing implementation at `e50567b` and the mathematical model. Target requirements are distinguished from current behavior; this document is not a release qualification.

## 1. Purpose and scope

OptimStream finds the best encoding configurations for an input video using measurements and cost-efficient search. Its primary product is the recommended configurations and supporting evidence, not the transcoded file.

- Single video: recommend a configuration for the input, hardware and constraints.
- Folder: apply the same single-video contract independently to each video, sharing compatible knowledge.
- Selection profiles: best quality and space saver. One search yields recommendations for every available profile from the same feasible frontier. Retaining a separate balanced profile is an open product decision.
- Optional execution: encode using the selected configuration and verify the output. This is secondary to configuration discovery.

OptimStream is a standalone engine and CLI. Totality and other consumers invoke the engine; FFmpeg and FFprobe perform encoding, decoding and media inspection. The source is read-only.

### Minimal interface

The only required user input for the first release is a video file path. The existing invocation `optimstream --measure-file <absolute-path>` satisfies this requirement. No setup of encoder names, device IDs, sampling settings, cache paths, solver parameters or search budgets is required. The engine determines these automatically. The primary result is the set of profile recommendations and their evidence.

The versioned JSON request with `protocolVersion: 1` and `sourcePath` is the equivalent machine interface. Keep the machine interface for consumers; expose additional public options only for meaningful user requirements, such as explicit playback constraints. Research, calibration, trace and benchmark controls are not part of the minimal production interface. Normal search has no default wall-time cutoff; the existing solver determines stopping.

## 2. Optimization contract

For source video v, let X(v, h, c) be the encoding configurations supported by the installed hardware and tools h and satisfying the supplied constraints c. A configuration includes the codec, encoder, device, preset, rate-control settings, bit depth and any relevant encoding parameters.

For each feasible x, optimize the vector

```
maximize (Q_mean(x), Q_P5(x), -S(x), -T_encode(x))
```

| Axis | Definition | Direction |
| --- | --- | --- |
| Q_mean | Mean frame quality, using the appropriate denoised VMAF v1 measurement contract for SDR or HDR | Maximize |
| Q_P5 | Fifth percentile of frame quality on the same measurement basis | Maximize |
| S | Encoded file size in bytes, projected from measured samples before full encoding | Minimize |
| T_encode | Encoding time for the video on the specified execution environment, projected from measured samples | Minimize |

A configuration dominates another when it is at least as good on all four axes and strictly better on at least one. The feasible nondominated set is the Pareto frontier. Quality, size and encoding time remain separate dimensions, not an arbitrary weighted score.

The optimization domain and feasibility constraints are explicit: supported codecs and devices, compatible metric basis, output smaller than the source for space-saving optimization, and any requested playback or conversion limits. Preserve source properties unless the request permits a change. Account for retained streams when estimating full-file size. Additional safety or quality checks (such as banding, decode integrity and playback compatibility) are qualification evidence, not replacements for the four objectives.

Profiles are selection policies over the frontier, not different solvers. Discovery returns all available profile recommendations from a single search, without requiring a requested profile. Selecting a profile after discovery does not rerun the search. Qualification may measure distinct finalists on independent windows; identical finalists share that work. An explicitly requested profile may select which already-discovered configuration to encode. Best quality prioritizes quality within feasible configurations; space saver prioritizes size within acceptable quality. Exact tolerances and tie-breaking must be reconciled with the existing mathematical specification before finalizing the public profile contract. A keep-original result is valid when there is no qualified worthwhile conversion.

## 3. Search contract

The solver's objective is distinct from the encoding objectives: minimize the computational cost of discovering sufficiently reliable recommendations and frontier evidence. Search work includes sampling, encoding probes, scoring, validation and solver computation. Encoding time of the recommended configuration does not include search time.

A solver receives the feasible search space, existing compatible evidence, resource limits and stopping criteria. It chooses what to measure next and when to stop. It may reuse exact observations, use compatible historical measurements as priors, and exploit valid censored evidence. It must never present an estimate or a prior as an observed result.

Solvers are interchangeable. Feasibility, metric semantics, observation identity, acceptance criteria and result interpretation belong to the engine. Bayesian acquisition and stopping mechanics are specified in the [mathematical model](optimstream-mathematical-model.html).

Return the observed frontier and clearly distinguish measured, estimated and unmeasured evidence. Distinguish a calibrated stopping certificate, exhausted catalogue, estimated economic stop, operational budget exhaustion and cancellation. The term "best" is relative to the declared domain and demonstrated evidence; a partial search is not a proof of global optimality.

## 4. Architecture

```mermaid
flowchart TD
    Caller[CLI / Totality / other consumer] --> Engine[OptimStream engine]
    Engine --> Domain[Source analysis and constraints]
    Engine --> Capabilities[Verified encoder capabilities]
    Capabilities --> Catalogue[Reusable search catalogue]
    Domain --> Catalogue
    Catalogue --> Solver[Search solver]
    Solver --> Measure[Measurement service]
    Measure --> Tools[FFmpeg / FFprobe]
    Measure --> Store[(Canonical observation store)]
    Store --> Solver
    Solver --> Frontier[Feasible Pareto frontier]
    Frontier --> Select[Profile selection and independent qualification]
    Select --> Result[Configuration and evidence]
    Result --> Optional[Optional encoding and output verification]
```

Logical responsibilities and current implementation owners:

| Responsibility | Current code |
| --- | --- |
| Request parsing and execution entrypoint | [optimization-replay.mjs](../scripts/optimization-replay.mjs) |
| Single-video and folder orchestration | [optimization-measure-synthetic.mjs](../scripts/optimization-measure-synthetic.mjs) |
| Search dispatch and device scheduling | [OptimizationEngine.ts](../src/main/services/OptimizationEngine.ts) |
| Acquisition, prediction and stopping policy | [OptimStreamObjective.ts](../src/main/services/OptimStreamObjective.ts) |
| Measurement, scoring and output quality verification | [MeasuredOptimizationService.ts](../src/main/services/MeasuredOptimizationService.ts) |
| Metric compatibility | [OptimizationMetricBasis.ts](../src/main/services/OptimizationMetricBasis.ts) |
| Hardware/software encoder discovery and verification | [EncoderCapabilityService.ts](../src/main/services/transcoding/EncoderCapabilityService.ts), [EncoderCapabilityProbe.ts](../src/main/services/transcoding/EncoderCapabilityProbe.ts) |
| Capability snapshot persistence | [EncoderCapabilitySnapshotStore.ts](../src/main/services/transcoding/EncoderCapabilitySnapshotStore.ts) |
| Eligible encoder devices and parameter catalogue | [OptimizationEncoderPolicy.ts](../src/main/services/transcoding/OptimizationEncoderPolicy.ts), [MeasuredOptimizationPolicy.ts](../src/main/services/MeasuredOptimizationPolicy.ts) |
| Candidate commands | [TranscodeCommandFactory.ts](../src/main/services/transcoding/TranscodeCommandFactory.ts) |
| Observation persistence and reuse | [OptimStreamObservationStore.ts](../src/main/services/transcoding/OptimStreamObservationStore.ts) |
| Source and measurement identity | [OptimStreamSourceIdentity.mjs](../src/main/services/transcoding/OptimStreamSourceIdentity.mjs) |
| Candidate policy and selection | [MeasuredOptimizationPolicy.ts](../src/main/services/MeasuredOptimizationPolicy.ts) |

These are responsibilities of the existing system, not a proposal for additional layers or parallel implementations.

### Initialization and search space

1. Resolve FFmpeg and FFprobe automatically. Inspect the input video, identify its content, duration, streams, bit depth, color domain and supported measurement basis.
2. Discover the available GPUs and software encoders and verify actual encoder availability. The existing capability service fingerprints FFmpeg and the hardware environment (including drivers and device selectors), reuses a matching persisted verification snapshot, and probes on changes. Automatic mode includes all verified eligible devices and software encoders.
3. Construct the search catalogue using the existing `verifiedOptimizationDevices`, `buildJointComparisonLadder`, `buildMeasuredSearchCatalogue` and `buildOptimStreamControlCatalogue` policies. The catalogue is a deterministic function of capabilities, encoder policy and source-dependent eligibility (including source/target codec rules, bit depth, metric domain and grain policy). Construct it once for each distinct eligible domain, reuse it during search and across compatible folder jobs; invalidate it when those inputs change. Do not persist a large enumeration: persist the verified capability snapshot and actual measurements and reconstruct the catalogue when necessary.
4. Resolve tuning windows and the exact measurement scope; read compatible cache observations, then run the solver against the fixed catalogue. Each probe measures a selected coordinate, persists its receipt and updates the solver. Candidate generation does not depend on a specific solver.

Current behavior: `withPolicy` in `optimization-replay.mjs` memoizes capability discovery for an invocation, including folder jobs; `measureLocalVideo` uses `buildLocalSearchCatalogue` before search. Folder jobs share the catalogue by eligible domain; single-file jobs construct it once. Do not reuse a catalogue across incompatible source domains merely because the same GPU is installed.

## 5. Data and interfaces

### Standalone executable contract

OptimStream and Totality are independently installed, versioned and released applications. OptimStream owns the public protocol; Totality invokes its executable, rather than importing internal modules or sharing its database. Reuse the existing `--version`, `--request <json-file|->` and supervised process protocol. The authoritative runtime request schema is [optimstream-protocol.mjs](../src/shared/optimstream-protocol.mjs), exercised by [protocol tests](../scripts/optimstream-protocol.test.mjs). Evolve the existing schema with explicit protocol-version compatibility checks; any incompatible change requires a new protocol version. The following describes the target public semantics, not an assertion that every field is already implemented.

Minimal request (existing protocol 1 syntax):

```json
{"protocolVersion":1,"sourcePath":"/absolute/input.mkv"}
```

| Input | Contract |
| --- | --- |
| Source path | Required absolute local video path. Optional expected content digest for source binding. |
| FFmpeg and FFprobe paths | Optional pair, `ffmpegPath` and `ffprobePath`; default to PATH. Resolve and report the actual tools used. |
| Output requirements | Optional codec/container, playback constraints, resolution, depth, HDR conversion, bitrate ceilings, audio/subtitle/retained-stream requirements and grain policy, only where supported. Express the required result, not a prescribed search space. |
| Execution constraints | Optional device policy, device choice or explicit resource/time limits. Default to automatic discovery and solver-controlled stopping. |
| Preview artifacts | Optional request for retained samples in a caller-owned workspace. Exact preview request semantics remain to be finalized using the existing review protocol. |
| Optional encoding | A distinct output path and selected profile/configuration when requesting actual encoding. Default discovery never writes a complete encoded video. |

The engine owns measurement windows, metric selection, parameter enumeration, solver configuration, cache access and evidence compatibility. Consumer-specified sampling and version fingerprints in the current migration protocol are not intended prerequisites for ordinary discovery.

### Discovery result

The response includes source identity, source bytes and duration, actual tool/environment identity, the applicable metric contract, measured feasible frontier, recommendations for every supported profile, search cost and stopping/qualification evidence. Folder results use the same per-source contract, including explicit failures.

For each available profile:

| Output | Meaning |
| --- | --- |
| Profile and status | Stable profile identifier, availability and qualification status; explicit reason when unavailable. |
| Configuration | Codec, encoder, device, preset, rate control, bit depth and other relevant parameters. |
| Executable encoding arguments | FFmpeg argument vector or documented template, bound to the reported tool and source/stream constraints. |
| Quality | Denoised VMAF mean and P5, metric model/domain, sample or independent-validation basis. |
| Projected output bytes | Expected whole-file bytes, including planned retained/converted streams and estimated mux overhead where supported. |
| Projected savings | Bytes and percentage relative to the original whole file. |
| Projected encode time | Seconds for the declared execution context, distinct from search wall time. |
| Qualification evidence | Measured candidate reference, validation result and limitations; optional preview artifacts with identities. |

Let original file size be S0 > 0, source duration D and projected output size S_hat = D * (measured video byte rate + projected retained/converted stream byte rates) + estimated container overhead. Projected savings are S0 - S_hat bytes and 100 * (S0 - S_hat) / S0 percent. OptimStream owns these calculations; consumers display them. Keep the projection basis explicit, distinguish actual verified output size from estimates, and represent unknown size/time/savings as unknown with a reason. Never fabricate a savings figure from an unknown stream budget. A profile with no qualified recommendation has an explicit status; coincident profile winners reference the same candidate. Independent qualification is shared across distinct winners rather than running independent searches.

Existing implementation already contains `diagnosticChoices`, `profileValidation`, `heldOutChoices`, `observedFrontier`, `inBudgetTradeoffs` and `summarizeMeasuredOptimizationQualityChoices`. The ordinary file report's `qualityChoices` now carries sample-projected output bytes, savings bytes/percent, encoding seconds when measured, metric basis, structural mean and worst-window P5 where available, and the existing encoding argument template for each available choice. These are sample recommendations, not independent qualification receipts. Projection includes known retained-stream rates but not measured final mux overhead. Reuse these paths and reconcile the single-selected-profile and supervised review result with the all-profile contract. Existing profile IDs are `transparent`, `balanced`, and `maximum_savings`; the final supported set and exact selection semantics remain a separate product decision.

### Process lifecycle and ownership

The public protocol defines operations for configuration discovery, capabilities, optional preview generation/retention, and output verification or optional encoding. Prefer the existing operations and progress messages; add an operation only for a missing contract. Return structured terminal results or errors on stdout, structured progress on stderr, and explicit complete/incomplete/error status (existing exit codes 0/2/1). In supervised mode closing stdin cancels work cooperatively; wait for cleanup and exit. Internal observation keys, calibration manifests and checkpoint schemas are engine implementation details; resumable public receipts may be opaque to callers.

Totality owns library selection, playback requirements, stream preferences, review UI, task scheduling, approval, and final file publication/quarantine. It may execute the returned FFmpeg command with a distinct staging path and request verification. OptimStream owns video configuration search, measurement/qualification, encoder capability discovery, reusable evidence and encoding argument generation under the declared constraints. Totality can perform unrelated library operations, remuxing and audio-only conversions independently. Optimization requires a compatible OptimStream executable and reports an explicit availability/version error when it is absent. Neither project reads the other's internal database or needs the other's source tree.

Persist completed measurements independently of recommendation, optional export or consumer lifetime. Bind reuse to content identity, metric and sampling contract, encoder command and tool/capability fingerprints. Reuse timing only within a compatible execution context. Partial windows may be resumed when their receipts and artifacts are verified. Similar-source evidence informs the solver but cannot certify an unseen output.

### OptimStream-owned cache

The engine automatically resolves one private per-user OS-native cache directory, independent of Totality, the working directory and the input video. Proposed default locations (implementation pending):

| Platform | Cache directory |
| --- | --- |
| Windows | `%LOCALAPPDATA%/OptimStream/Cache` |
| macOS | `~/Library/Caches/OptimStream` |
| Linux | `$XDG_CACHE_HOME/optimstream`, defaulting to `~/.cache/optimstream` |

Keep only reusable compact knowledge: the verified capability snapshot, the existing SQLite observations and valid censored size receipts, including the identities and timing contexts needed for reuse. Keep disposable sample media and scoring files in the existing OS temporary workspace; remove them after confirmed completion. Explicitly retained review artifacts and publication staging remain separate from the knowledge cache. No duplicate databases, persistent catalogue dumps, complete video copies or routine diagnostic traces in the cache.

The existing `OptimStreamObservationStore` already compacts measured candidate payloads, removes sample paths and recursive finalist reports, and stores observations and size rejections in SQLite. Historical retrieval is bounded; however the canonical store defaults to unlimited total entries/bytes and its optional per-identity limits do not establish a global disk cap. Slimness requires a measurable retention policy and a bounded cache footprint; the numerical budget and eviction policy remain open rather than inventing limits. Preserve valid expensive observations when compacting and never treat evicted or archived records as current measurements.

Current storage resolution is in `OptimStreamDataDirectory.mjs` and `EncoderCapabilitySnapshotStore.ts`. It still uses the Totality profile by default and accepts `TOTALITY_OPTIMSTREAM_DATA_DIR`; the standalone cutover must relocate or transactionally import existing evidence into the single OptimStream-owned location, verify reuse, and retire consumer-owned paths. FFmpeg and FFprobe resolve through PATH by default, or through the existing explicit paired paths supplied by a consumer. Tool resolution is independent of Totality. Normal invocation must require neither a path override nor a configuration file.

Use one authoritative observation store and one search/measurement path. Totality owns application-specific playback requirements and user-facing review; it supplies constraints and consumes engine results. No second optimization engine in the consumer. Preserve cooperative cancellation, bounded resource use and explicit failure status across the executable boundary.

## 6. Release acceptance

The smallest release is reliable configuration discovery for one video; folder processing and optional encoding must use that same core. Before claiming release readiness:

1. Demonstrate reproducible measurements on fixed source, command, metric and window contracts, including SDR and supported HDR cases. Compare denoised mean and P5, projected and actual bytes, and encoding time.
2. Demonstrate a file-path-only invocation on a clean installation, automatic capability discovery, verified snapshot reuse and invalidation, catalogue reuse for matching domains, exact-cache reuse, durable checkpoints after interruption, and compatible-prior use without treating priors as measurements. Measure cache bytes, growth and peak scratch use. Verify a migrated cache retains compatible evidence.
3. Compare search quality and computational cost on representative held-out videos against exhaustive or sufficiently strong reference searches over a declared catalogue. Measure frontier error, time to a qualified recommendation, probe count, CPU/GPU use and peak memory/scratch space.
4. Verify independent finalist measurements, source preservation, cancellation, invalid inputs, unsupported metrics and no-feasible-result behavior. For optional encoding, verify actual full-file size, streams, decode and matched quality before publication.
5. Verify standalone installation and Totality integration on real hardware, then remove the superseded Totality optimizer. Keep research/benchmark entrypoints separate from the public product contract.

## 7. Reconciliation before release

- The current mathematical model has a primarily P5/size frontier certificate, and its final ranking uses additional quality and time criteria. It does not establish a four-dimensional frontier certificate. Reconcile the reported frontier, selection and stopping evidence with section 2; preserve the scope of existing certificates until then.
- The current CLI supports single-file and folder measurement, optional encoding and three profile names; it defaults to `balanced`. Establish the final profile semantics and expose all recommendations in one discovery result; only optional execution needs a selected profile. The folder route processes every eligible top-level file by default, with an explicit limit available.
- Move cache ownership from Totality to OptimStream, qualify cache retention, and verify equivalent catalogue reuse across folder jobs. Current source-size estimation subtracts retained-stream bytes only when encoding to an output; reconcile the configuration-only size ceiling with the requested full-file size objective.
- Confirm the supported denoised SDR/HDR quality contracts and calibration scope; do not equate unavailable structural measurements or uncalibrated HDR domains with qualified evidence.
- Complete Totality's migration for all supported constraints and verify equivalence on hardware. The existing integration cutover in the [README](../README.md) remains the execution plan.
- Numerical release tolerances, representative benchmark coverage, resource budgets, preview semantics and the disposition of the balanced profile remain to be decided from requirements and evidence.

## 8. Ordered integration work

1. **Public contract first.** Extract and document the existing request/result schema as the sole public boundary in OptimStream. Specify units, evidence status, optional constraints, version negotiation, progress/cancellation and typed failures. Add producer/consumer contract tests before changing callers. Retain the minimal CLI and existing tool-path pair.
2. **Complete the standalone discovery result.** Reuse the existing profile selection, shared finalist panel, four-axis measured tradeoff computation and savings helpers. Correct retained-stream accounting for configuration-only runs. Return each profile's configuration, command, metrics, projected bytes/savings/time and qualification, sharing one search and measured finalists. Test unknown rates, coincident winners, partial results and keep-original behavior. Do not broaden stopping-certificate claims.
3. **Establish independent ownership.** Move observations and capability snapshots to the OptimStream-owned OS directory, with a coordinated migration preserving compatible existing measurements. Remove Totality-specific paths and dependencies after all active writers are accounted for. Keep a single authoritative cache; defer numeric eviction limits until measured growth justifies them.
4. **Migrate Totality to one executable adapter.** Use the public contract for capability discovery, fresh/resumed review and verification; route the remaining measured-search/calibration and conversion-constraint cases through supported contracts. Use the returned profile recommendations for display and the selected command for execution. Totality retains application-level stream/playback policy and file lifecycle. Verify supported cases and explicit errors on unavailable features.
5. **Qualify and consolidate.** Compare standalone and desktop results on identical real inputs/tool/metric contracts, including cancellation, cache reuse, all-profile output and full-file verification. Once equivalent required behavior and installation are demonstrated, remove the embedded optimizer, its cache writers and redundant research entrypoints in Totality. Publish the independently installable OptimStream and keep research tools outside its minimal public interface.

Implementation status is tracked by the actual source and test evidence; this sequence defines dependencies, not claims of completed integration.
