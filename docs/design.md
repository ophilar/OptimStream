# OptimStream — design and architecture

Status: product and system design, reconciled against the existing implementation at `e50567b` and the mathematical model. Target requirements are distinguished from current behavior; this document is not a release qualification.

## 1. Purpose and scope

OptimStream finds the best encoding configurations for an input video using measurements and cost-efficient search. Its primary product is the configuration and supporting evidence, not the transcoded file.

- Single video: recommend a configuration for the input, hardware and constraints.
- Folder: apply the same single-video contract independently to each video, sharing compatible knowledge.
- Selection profiles: best quality and space saver. These select from the same feasible frontier. Retaining a separate balanced profile is an open product decision.
- Optional execution: encode using the selected configuration and verify the output. This is secondary to configuration discovery.

OptimStream is a standalone engine and CLI. Totality and other consumers invoke the engine; FFmpeg and FFprobe perform encoding, decoding and media inspection. The source is read-only.

### Minimal interface

The only required user input for the first release is a video file path. The intended invocation is `optimstream <video-path>`; relative paths are resolved by the entrypoint. No setup of encoder names, device IDs, sampling settings, cache paths, solver parameters or search budgets is required. The engine determines these automatically. The primary result is the recommended configuration and its evidence.

The current equivalents are `optimstream --measure-file <absolute-path>` and the versioned JSON request with `protocolVersion: 1` and `sourcePath`. The positional invocation is a target simplification, not an implemented command. Keep the machine interface for consumers; expose additional public options only for meaningful user requirements, such as a selection profile or explicit playback constraint. Research, calibration, trace and benchmark controls are not part of the minimal production interface. Normal search has no default wall-time cutoff; the existing solver determines stopping.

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

Profiles are selection policies over the frontier, not different solvers. Best quality prioritizes quality within feasible configurations; space saver prioritizes size within acceptable quality. Exact tolerances and tie-breaking must be reconciled with the existing mathematical specification before finalizing the public profile contract. A keep-original result is valid when there is no qualified worthwhile conversion.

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

Current behavior: `withPolicy` in `optimization-replay.mjs` memoizes capability discovery for an invocation, including folder jobs; `measureLocalVideo` expands the catalogue per video before search. The catalogue is fixed within that search. Reusing equivalent catalogues across videos is the remaining implementation refinement. Do not reuse a catalogue across incompatible source domains merely because the same GPU is installed.

## 5. Data and interfaces

A request identifies the input, optional constraints and profile, and execution environment or resource limits. A recommendation identifies the source, selected parameters and executable command, metric basis, measurements and estimates, evidence scope, frontier and stopping status. Folder results retain the same contract per source, including per-file failures.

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

Current storage resolution is in `OptimStreamDataDirectory.mjs` and `EncoderCapabilitySnapshotStore.ts`. It still uses the Totality profile by default and accepts `TOTALITY_OPTIMSTREAM_DATA_DIR`; the standalone cutover must relocate or transactionally import existing evidence into the single OptimStream-owned location, verify reuse, and retire consumer-owned paths. FFmpeg resolution currently checks the Totality-bundled pair before PATH; the standalone distribution must own its own tool discovery. Normal invocation must require neither a path override nor a configuration file.

Use one authoritative observation store and one search/measurement path. Totality owns application-specific playback requirements and user-facing review; it supplies constraints and consumes engine results. No second optimization engine in the consumer. Preserve cooperative cancellation, bounded resource use and explicit failure status across the executable boundary.

## 6. Release acceptance

The smallest release is reliable configuration discovery for one video; folder processing and optional encoding must use that same core. Before claiming release readiness:

1. Demonstrate reproducible measurements on fixed source, command, metric and window contracts, including SDR and supported HDR cases. Compare denoised mean and P5, projected and actual bytes, and encoding time.
2. Demonstrate a path-only invocation on a clean installation, automatic capability discovery, verified snapshot reuse and invalidation, catalogue reuse for matching domains, exact-cache reuse, durable checkpoints after interruption, and compatible-prior use without treating priors as measurements. Measure cache bytes, growth and peak scratch use. Verify a migrated cache retains compatible evidence.
3. Compare search quality and computational cost on representative held-out videos against exhaustive or sufficiently strong reference searches over a declared catalogue. Measure frontier error, time to a qualified recommendation, probe count, CPU/GPU use and peak memory/scratch space.
4. Verify independent finalist measurements, source preservation, cancellation, invalid inputs, unsupported metrics and no-feasible-result behavior. For optional encoding, verify actual full-file size, streams, decode and matched quality before publication.
5. Verify standalone installation and Totality integration on real hardware, then remove the superseded Totality optimizer. Keep research/benchmark entrypoints separate from the public product contract.

## 7. Reconciliation before release

- The current mathematical model has a primarily P5/size frontier certificate, and its final ranking uses additional quality and time criteria. It does not establish a four-dimensional frontier certificate. Reconcile the reported frontier, selection and stopping evidence with section 2; preserve the scope of existing certificates until then.
- The current CLI supports single-file and folder measurement, optional encoding and three profile names; it defaults to `balanced`. Establish the final profile semantics and default, provide the path-only invocation, and verify that configuration discovery is the primary result. The existing folder route defaults to eight files; the folder extension must explicitly define complete processing versus a bounded subset.
- Move cache and bundled-tool discovery from Totality to OptimStream, qualify cache retention, and reuse equivalent catalogues across folder jobs without changing the domain. Current source-size estimation subtracts retained-stream bytes only when encoding to an output; reconcile the configuration-only size ceiling with the requested full-file size objective.
- Confirm the supported denoised SDR/HDR quality contracts and calibration scope; do not equate unavailable structural measurements or uncalibrated HDR domains with qualified evidence.
- Complete Totality's migration for all supported constraints and verify equivalence on hardware. The existing integration cutover in the [README](../README.md) remains the execution plan.
- Numerical release tolerances, representative benchmark coverage, resource budgets and the disposition of the balanced profile remain to be decided from requirements and evidence.
