# OptimStream — design and architecture

Status: product and system design, reconciled against OptimStream `f2779fc` and the mathematical model. Target requirements are distinguished from current behavior; this document is not a release qualification. Complete the standalone OptimStream contract and acceptance before changing Totality.

## 1. Purpose and scope

OptimStream finds the best encoding configurations for an input video using measurements and cost-efficient search. Its primary product is the recommended configurations and supporting evidence, not the transcoded file.

- Single video: recommend a configuration for the input, hardware and constraints.
- Folder: apply the same single-video contract independently to each video, sharing compatible knowledge.
- Selection profiles: higher fidelity (`transparent`), balanced (`balanced`), and smaller file (`maximum_savings`). One search yields all three roles; coincident configurations are measured and qualified once. Higher fidelity and smaller file are the primary choices; retain the existing balanced role for consumers that want a compromise.
- Optional execution: OptimStream encodes using the selected configuration and verifies the output. This is secondary to configuration discovery; the consumer decides whether and when to request execution.

OptimStream is a standalone engine and CLI. Totality and other consumers invoke the engine; FFmpeg and FFprobe perform encoding, decoding and media inspection. The source is read-only.

### Minimal interface

The only required user input for the first release is a video file path. The existing invocation `optimstream --measure-file <absolute-path>` satisfies this requirement. No setup of encoder names, device IDs, sampling settings, cache paths, solver parameters or search budgets is required. The engine determines these automatically. The primary result is the set of profile recommendations and their evidence.

The versioned JSON request with `protocolVersion: 2` and `sourcePath` is the equivalent machine interface. Keep the machine interface for consumers; expose additional public options only for meaningful user requirements, such as explicit playback constraints. Research, calibration, trace and benchmark controls are not part of the minimal production interface. Normal search has no default wall-time cutoff; the existing solver determines stopping.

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

The optimization domain and feasibility constraints are explicit: supported codecs and devices, compatible metric basis, strictly positive projected whole-file savings for a space-saving recommendation, and any requested playback or conversion limits. An estimate is not a proof of final size; a verified space-saving output must actually be smaller than the source. Preserve source properties unless the request permits a change. Account for retained streams when estimating full-file size. Additional safety or quality checks (such as banding, decode integrity and playback compatibility) are qualification evidence, not replacements for the four objectives.

Profiles are selection policies over the frontier, not different solvers. Discovery returns all available profile recommendations from a single search, without requiring a requested profile. Selecting a profile after discovery does not rerun the search. Qualification may measure distinct finalists on independent windows; identical finalists share that work. An explicitly requested profile may select which already-discovered configuration to encode. A keep-original result is valid when there is no qualified worthwhile conversion.

**Profile selection contract.** Use one common measured quality reference: the best comparable, feasible observation, ordered by P5, mean, smaller size, shorter measured encoding time and stable candidate key. When the same symmetric-filtered structural plan is available for every eligible candidate, use structural worst-window P5 and structural mean first, while retaining primary scores and their constraints. Do not mix metric bases. Use the existing configured profile differences as provisional relative loss allowances, not as claims of perceptual transparency:

| Role | Relative loss allowances from the common quality reference | Selection |
| --- | --- | --- |
| Higher fidelity | narrow: P5 ≤ 1 point, mean ≤ 1 point, CAMBI increase ≤ 3 | best ranked candidate in the narrow band for native VMAF; retain the existing narrow-band knee behavior for the legacy metric only |
| Balanced | broad: P5 ≤ 5 points, mean ≤ 3 points, CAMBI increase ≤ 7 | existing chord-deviation knee among eligible candidates no larger than the higher-fidelity choice |
| Smaller file | same broad band | smallest eligible size, then the common quality ordering |

The allowances derive from `qualityGates` in `src/main/config/defaults.json`; the configuration remains the sole numeric authority. Apply the relative limits to both primary and comparable structural quality when present. The existing knee prominence and deterministic tie-break rules remain in the mathematical model and selector. These are sample-relative choices, not absolute source-fidelity guarantees. Independent qualification and final matched-output verification are separate gates. Reuse the same finalist evidence for coincident choices; record each profile's actual qualification or explicit unavailability. Do not authorize an encode based on a prior, estimated frontier point, or an unqualified sample recommendation.

## 3. Search contract

The solver's objective is distinct from the encoding objectives: minimize the computational cost of discovering sufficiently reliable recommendations and frontier evidence. Search work includes sampling, encoding probes, scoring, validation and solver computation. Encoding time of the recommended configuration does not include search time.

A solver receives the feasible search space, existing compatible evidence, resource limits and stopping criteria. It chooses what to measure next and when to stop. It may reuse exact observations, use compatible historical measurements as priors, and exploit valid censored evidence. It must never present an estimate or a prior as an observed result.

Solvers are interchangeable. Feasibility, metric semantics, observation identity, acceptance criteria and result interpretation belong to the engine. Bayesian acquisition and stopping mechanics are specified in the [mathematical model](optimstream-mathematical-model.html).

Return the observed four-axis frontier using only complete, mutually comparable evidence; where a required axis is unknown, report the observation separately as incomplete for that frontier, not as a dominated or superior point. Preserve the existing extended CAMBI/structural diagnostic frontier separately. Clearly distinguish measured, estimated and unmeasured evidence. The current calibrated stopping certificate covers only normalized P5 and relative video-rate savings; it cannot certify mean quality, encoding time, projected whole-file size, the identity of a profile winner or a global four-dimensional optimum. Report the axes, catalogue scope, tolerance and calibration applicability of any certificate. Do not expand the solver objective or claim four-axis convergence until a mathematical and held-out qualification supports it. Distinguish a calibrated stopping certificate, exhausted catalogue, estimated economic stop, operational budget exhaustion and cancellation. The term "best" is relative to the declared domain and demonstrated evidence; a partial search is not a proof of global optimality.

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

Minimal request (existing protocol 2 syntax):

```json
{"protocolVersion":2,"sourcePath":"/absolute/input.mkv"}
```

| Input | Contract |
| --- | --- |
| Source path | Required absolute local video path. Optional expected filesystem identity key for source binding. |
| FFmpeg and FFprobe paths | Optional pair, `ffmpegPath` and `ffprobePath`; default to PATH. Resolve and report the actual tools used. |
| Output requirements | Optional codec/container, playback constraints, resolution, depth, HDR conversion, bitrate ceilings, audio/subtitle/retained-stream requirements and grain policy, only where supported. Express the required result, not a prescribed search space. |
| Execution constraints | Optional device policy, device choice or explicit resource/time limits. Default to automatic discovery and solver-controlled stopping. |
| Preview artifacts | Optional request for retained samples in a caller-owned workspace. Exact preview request semantics remain to be finalized using the existing review protocol. |
| Optional encoding | A distinct output path and selected profile/configuration when requesting actual encoding. Default discovery never writes a complete encoded video. |

The engine owns measurement windows, metric selection, parameter enumeration, solver configuration, cache access and evidence compatibility. Consumer-specified sampling and version fingerprints in the current migration protocol are not intended prerequisites for ordinary discovery.

### Protocol 2: supported requests

The following protocol 2 wire contract evolves the existing OptimStream and Totality `0.9.0` protocol 1 interface. Protocol 2 is incompatible with the old desktop adapter until cutover. The runtime schema remains the authority for accepted values. Preserve existing names rather than inventing another API.

| Operation | Existing invocation / request | Result |
| --- | --- | --- |
| Version | `--version` | `{name, protocolVersion}` |
| Identify | `--request <json-file\|->` with `operation: "identify-source"` | `{protocolVersion, operation, sourceIdentity}`; metadata only |
| Capabilities | `--capabilities`, optionally `--refresh-capabilities` | `{fingerprint, detectedAt, deviceEncoders}` |
| Discover | `--request <json-file\|->` with `sourcePath` | `{protocolVersion, report}` |
| Review | Discovery request with `reviewDirectory`; optionally supervised | Retained sample events and discovery result; supervised terminal envelope additionally has `operation: "review"` |
| Encode | Discovery request with `outputPath`; optional `qualityProfile` selects the requested output | Discovery report plus `encoding` status/evidence |
| Verify | `--request <json-file\|->` with `operation: "verify-output"` | `{protocolVersion, operation, report}` or `{protocolVersion, operation, error}` |
| Folder | `--measure-folder <absolute-path>`, optional `--file-limit` | Per-file reports, skips/errors and batch statistics |

The existing file-path CLI and JSON discovery use the same engine. The identity-only request is optional and local file identification never requires another application. Folder remains a wrapper over that single-file operation. Capability discovery currently uses PATH; providing a consumer tool pair to the capability operation is an identified contract gap, not a supported capability flag.

Discovery request fields:

| Field | Type / units | Existing meaning |
| --- | --- | --- |
| `protocolVersion` | literal integer 2 | Required |
| `sourcePath` | absolute local path | Required; read-only input |
| `expectedSourceKey` | 64 lowercase hex characters | Optional local filesystem identity key; no full-source hash |
| `ffmpegPath`, `ffprobePath` | paired absolute paths or respective executable names | Optional; automatic PATH resolution otherwise |
| `targetCodec` | `hevc` or `av1` | Optional; otherwise search eligible supported target codecs |
| `outputContainer` | `mkv` or `mp4` | Optional; default MKV for discovery |
| `grainPolicy` | `preserve` or `remove` | Optional, source processing requirement |
| `videoRateCeiling` | positive finite bytes/second | Optional explicit output video-only rate constraint; not whole-file bitrate |
| `encoderPolicy` | `automatic`, `hardware`, `software` | Optional; automatic by default |
| `gpuId` | nonempty string | Optional; requires hardware policy |
| `timeoutSeconds` | integer seconds, 1–86400 | Optional operational search budget, not a convergence criterion |
| `qualityProfile` | `transparent`, `balanced`, `maximum_savings` | Existing selected-profile field; retain for execution/review while discovery returns all choices |
| `outputPath` | absolute path, distinct new output | Optional; requests encoding, incompatible with `videoRateCeiling` or `reviewDirectory` |
| `reviewDirectory` | absolute existing workspace path | Optional; requires source filesystem identity key, target codec and video-rate ceiling; incompatible with publication |
| `reviewResume` | existing checkpoint object | Optional; requires supervised review and workspace |
| `samplePositions`, `sampleDurationSeconds` | array of fractions in [0,1], positive seconds | Existing review/integration overrides; ordinary discovery chooses automatically |
| `measurementVersion`, `searchVersion`, `expectedCapabilityFingerprint`, `expectedMeasurementFingerprint` | positive integers, SHA-256 digests | Existing explicit compatibility constraints, currently required for supervised review |

Example of an existing valid discovery request with tools and an output constraint:

```json
{
  "protocolVersion": 2,
  "sourcePath": "/media/input.mkv",
  "ffmpegPath": "/usr/bin/ffmpeg",
  "ffprobePath": "/usr/bin/ffprobe",
  "targetCodec": "av1",
  "outputContainer": "mkv"
}
```

Consumers may obtain the canonical identity through protocol 2 `operation: "identify-source"` using the existing `--request <json-file|->` transport. This read-only operation accepts an absolute `sourcePath` and optional `expectedSourceKey`, returns `{ protocolVersion, operation, sourceIdentity }`, and does not probe media, launch FFmpeg, or access measurement caches. A stale expected key is rejected. Totality runs the same dependency-free filesystem identity module locally from a pinned, byte-identical source snapshot. It does not require OptimStream to be installed. The identity-only operation remains available to external consumers. Keep the shared module and conformance test identical across releases; neither application must load the other's installation or cache. Quarantine transitions retain separate publication evidence until qualified.

The request schema rejects unknown fields. The agreed ownership rule is that the consumer specifies output requirements, including which audio/subtitle streams to retain, remove or convert; OptimStream chooses the video encoding configuration, accounts for the requested streams in whole-file size estimates, and generates and executes the complete FFmpeg plan. Standalone discovery defaults to preserving supported streams and source properties except for video encoding changes. Unsupported requirements must be reported explicitly. Structured conversion/stream requirements beyond the current fields must be designed against Totality's existing target-conversion and stream-selection plans before they are admitted; do not accept arbitrary FFmpeg arguments as a substitute. A versioned public contract must distinguish supported constraints from future ones. Internal sampling/fingerprint/checkpoint requirements on the supervised route are migration dependencies to eliminate or encapsulate, not new required inputs.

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

Existing implementation already contains `diagnosticChoices`, `profileValidation`, `heldOutChoices`, `observedFrontier`, `inBudgetTradeoffs` and `summarizeMeasuredOptimizationQualityChoices`. The ordinary file report's `qualityChoices` now carries sample-projected output bytes, savings bytes/percent, encoding seconds when measured, metric basis, structural mean and worst-window P5 where available, and the existing encoding argument template for each available choice. These are sample recommendations, not independent qualification receipts. Projection includes known retained-stream rates but not measured final mux overhead. Reuse these paths and reconcile the single-selected-profile and supervised review result with the all-profile contract. Existing profile IDs and selection semantics are retained as specified in section 2.

### Protocol 2: report fields and result semantics

Expose the existing report and choice vocabulary, with a stable public subset. Additional diagnostic fields remain optional and are not integration dependencies.

| Existing report field | Meaning |
| --- | --- |
| `sourceIdentity` | `kind: filesystem-v1`, `key` (metadata-derived identifier), `bytes` and `filesystem` stat fields |
| `samplePlan.durationMs`, `elapsedMs` | Source duration and report elapsed time, milliseconds |
| `ffmpegVersion`, `hardwareSnapshotFingerprint`, `measurementFingerprint`, `measurementVersion`, `searchVersion` | Tool and evidence identity |
| `targetCodecs`, `encoderPolicy`, optional `gpuId` | Effective eligible target domain |
| `scoringEvidence`, `grainRankingBasis` | Metric contract and structural/primary ranking basis |
| `observedFrontier`, `inBudgetTradeoffs` | Measured feasible tradeoffs under their existing definitions; not proof of a global four-axis optimum |
| `qualityChoices` | Existing per-profile recommendation array; the public display and selection result |
| `diagnosticChoices`, `profileValidation`, `finalistValidation`, `validatedWinner` | Existing tuning/independent evidence; reuse for profile qualification |
| `decision`, `partial`, `searchCompleteness`, `catalogueCoverage` | Outcome and search completeness; preserve the stopping evidence |
| `retainedRateEvidence`, `savingsBasis` | Full-file projection limitations |
| `reviewArtifacts`, `encoding` | Present when applicable; evidence and outcome of requested side effects |

The profile result is based on the existing `OptimizationQualityChoice` type, not a second recommendation representation.

| Choice field | Type / units | Semantics |
| --- | --- | --- |
| `profile`, `label` | stable profile ID, display string | Existing three IDs; UI may display a subset |
| `status`, optional `reason` | enum and string | `available`, `quality_threshold_unmet`, `no_positive_savings`, `incompatible`, `measurement_incomplete` |
| `qualification` | string | Current `relative-sample-recommendation`; add independent status only from an actual qualification receipt |
| `candidate` | existing compact measured coordinate | `encoder`, optional `gpuId`, `preset`, `quality`, optional measured depth, control and rate-control mode; codec follows the registered encoder |
| `candidate.outputBytes`, `candidate.sampledDurationSeconds`, optional `candidate.encodingDurationMs` | bytes, seconds, milliseconds | Sample observations, not whole-file values |
| `candidate.vmafMean`, `candidate.vmafP5`, `candidate.cambiMean`, `metricBasis` | scores and metric identity | Primary measured scores; never silently relabel them denoised |
| `structuralVmaf.mean`, `structuralVmaf.worstSceneP5` | optional scores | Existing symmetric-filtered evidence; worst window P5 is not the pooled-frame P5 |
| `estimatedOutputBytes`, `estimatedSavingsBytes`, `estimatedSavingsPercent` | integer bytes, integer bytes, percentage 0–100 | Sample projection with known retained streams; missing evidence stays absent |
| `estimatedEncodingSeconds` | optional seconds | Projected encoding only; absent when timing is unavailable |
| `ffmpegArgs`, `outputContainer`, `projectionBasis` | argument array, container, explanation | Existing command template with literal `<input>` and `<output>` placeholders; not a shell string |
| `alternatives` | optional compact candidate array | Existing alternatives; UI does not recompute selection |

Illustrative shape of a sample-qualified choice, using the existing field names (synthetic numbers, not a benchmark):

```json
{
  "profile": "maximum_savings",
  "label": "Smaller file",
  "status": "available",
  "qualification": "relative-sample-recommendation",
  "candidate": {
    "encoder": "x265",
    "preset": "medium",
    "quality": 24,
    "measuredBitDepth": 8,
    "outputBytes": 750000,
    "sampledDurationSeconds": 3,
    "encodingDurationMs": 6000,
    "vmafMean": 97.5,
    "vmafP5": 95.1,
    "cambiMean": 1.2
  },
  "estimatedOutputBytes": 900000000,
  "estimatedSavingsBytes": 1100000000,
  "estimatedSavingsPercent": 55,
  "estimatedEncodingSeconds": 6000,
  "outputContainer": "mkv"
}
```

The example omits the actual command, metric basis and projection basis, which must come from the producer. It assumes a 2 GB source, 3000 seconds and a known retained-stream byte rate of 50,000 bytes/second. Existing savings helpers clamp projected savings to nonnegative values; a zero-savings or larger result must not be promoted as a space-saving conversion.

Do not introduce new status enums without a defined consumer requirement. Reconcile `qualityChoices` with the independent panel by using the existing selector and finalist checks per profile, sharing measured coordinates. The result must distinguish search incompleteness, sample evidence and independent qualification; output approval remains separate. A missing estimate is never interpreted as zero. Represent an unavailable projection by omission of its value plus an explicit field-specific reason; no zero or guessed stream rate. A stable result validator must check every required field, enum, unit, conditional availability and evidence binding in the tables above, and tolerate additive optional diagnostic fields. A complete runtime output schema is implementation work. The current supervised terminal report omits `qualityChoices`; add the same bounded choice result to it using the existing acknowledged sample evidence. Retain raw diagnostics outside the stable consumer result where necessary to meet IPC bounds.

### Process lifecycle and ownership

The public protocol defines operations for configuration discovery, capabilities, optional preview generation/retention, and output verification or optional encoding. Prefer the existing operations and progress messages; add an operation only for a missing contract. Return structured terminal results or errors on stdout, structured progress on stderr, and explicit complete/incomplete/error status (existing exit codes 0/2/1). In supervised mode closing stdin cancels work cooperatively; wait for cleanup and exit. Internal observation keys, calibration manifests and checkpoint schemas are engine implementation details; resumable public receipts may be opaque to callers.

Totality owns library selection, playback requirements, stream preferences, review UI, task scheduling, approval, and final file publication/quarantine. It requests encoding of an approved configuration into a distinct staging path; OptimStream invokes FFmpeg and independently verifies the completed output. OptimStream owns video configuration search, measurement/qualification, encoder capability discovery, reusable evidence, encoding argument generation and execution under the declared constraints. The command template remains public evidence and supports independent consumers, but Totality must not maintain its own OptimStream encoding execution path. Discover and encode are separate logical operations: discovery returns all profiles without publishing video; execution consumes a self-contained recommendation receipt containing the selected configuration and its source identity, tool, constraint and qualification binding, reusing compatible evidence rather than repeating discovery. Stale or incompatible bindings require explicit rejection or renewed qualification. OptimStream already implements combined discovery and encoding through `outputPath`, and verification through `verify-output`; reuse the existing full-file encoder and verification service for the selected-configuration execution contract. Production receipts use local filesystem identity exclusively. Content identity is reserved for research. **Selected execution target contract:** extend the existing JSON transport with an explicit `operation: "encode-selection"` (not yet supported by the runtime schema). The request supplies `protocolVersion`, absolute `sourcePath`, distinct new `outputPath`, `expectedSourceKey`, and a single producer-issued selection receipt from `qualityChoices`. The receipt contains the profile and candidate coordinate, source key, effective stream/container/grain constraints, capability and measurement fingerprints/versions, exact measurement scope, command fingerprint, and independent finalist plan and measured evidence. It is portable between processes on the same compatible host, not a reference to a Totality database. Reuse existing candidate and finalist representations; the receipt is evidence, not trusted executable code. Regenerate arguments using the registered candidate and current tools, compare the command binding, validate all source/tool/constraint/qualification bindings, and reject stale or malformed evidence before encoding. Resolve and verify the final output with the existing full-file encoder and matched-window verification service. Return a terminal result with actual bytes, stream/decode/quality evidence, source identity and the selected configuration, or an explicit failure; never publish over the source or silently rerun search. The existing combined discovery-plus-output request remains a convenience wrapper around the same two phases. Admit this operation only after producer/consumer schema tests; increment protocol version if the final change is incompatible. Neither successful discovery nor successful encoding authorizes replacement of the source; Totality retains publication and quarantine control. Totality can perform unrelated library operations, remuxing and audio-only conversions independently. Optimization requires a compatible OptimStream executable and reports an explicit availability/version error when it is absent. Neither project reads the other's internal database or needs the other's source tree.

### Supervised review and output verification

Use the existing supervised transport: invoke `--request <request-file> --supervised` with stdin/stdout/stderr pipes, no shell. The caller keeps stdin open, cancels by closing it and waits for process exit. Current Totality bounds terminal receipts at 1 MiB, progress lines at 8 MiB and requests at 1 MiB (32 MiB for resume). Preserve these integration bounds until measurements justify changing them.

Review events are newline-delimited JSON on stderr. Each carries protocol version, monotonically increasing sequence, source identity, measurement/search version, measurement scope and workspace binding. The existing event vocabulary is:

| Event | Payload / caller action |
| --- | --- |
| `review-started` | Workspace and sample windows; acknowledge |
| `review-source-prepared` | Preparation receipt; persist and acknowledge |
| `review-resume-admitted` | Completed/partial sample counts and verified checkpoint admission; acknowledge |
| `review-progress` | Phase/stage; acknowledge |
| `review-sample-scored` | Sample path, measurement, SHA-256; verify and persist before acknowledgement |
| `review-validate-sample` | Phase, path, SHA-256; return target playback blockers |
| `review-candidates-measured` | Candidate receipts bound to acknowledged sample paths; acknowledge |

Acknowledgement is `{"sequence":N}`, with `"blockers":[]` (or actual findings) for playback validation, or a nonempty `"error"` on rejection. Preserve source binding, path containment, artifact hashes and acknowledgement order. The review workspace is caller-owned; OptimStream owns transient work and reusable observation storage. Totality owns its user approval and playback findings. Resume currently exchanges detailed checkpoints; encapsulating those as opaque engine-owned receipts is a proposed simplification, not an implemented protocol.

Final verification uses the existing `verifyOutputRequest` schema: required source/output/staging paths, measurement version, duration in milliseconds, profile, approved independent plan and measurement receipt, and paired FFmpeg/FFprobe locations. Optional sample positions and reference filter/input arguments preserve the approved measurement contract. Verification returns the existing measured quality comparison and explicit failure kinds (`verification-failed`, `quality-regression`, `cancelled`, `termination-unconfirmed`). Review failures use `review-failed`, `cancelled`, `termination-unconfirmed`. Exit 0 denotes the operation's completed outcome (including a completed no-qualification result), 2 incomplete evidence, 1 failure. Currently request validation and ordinary discovery failures may return only stderr text, and some discovery operations lack a versioned error envelope; standardizing these is required before complete consumer cutover. A terminal receipt does not by itself authorize source replacement. An unconfirmed termination prohibits publication and unsafe cleanup.

Persist completed measurements independently of recommendation, optional export or consumer lifetime. Bind reuse to source identity, metric and sampling contract, encoder command and tool/capability fingerprints. Local source identity defaults to a domain-separated key over the existing device, inode, size, nanosecond modification/change timestamps and local host/platform. Serialize stat values as decimal strings. This metadata key is not a content SHA-256 and never claims cross-host or identical-copy equivalence. Check source stat at identity resolution, checkpoint boundaries, before and after encoding, and before publication. The source remains read-only. **Decision: remove full-source content hashing from production OptimStream.** Protocol 2 replaces `expectedSourceSha256` and `sourceIdentityMode` with `expectedSourceKey`; review events and receipts bind to this filesystem identity. Missing usable inode identity is an explicit unsupported-filesystem error, never a silent full-read fallback. Content hashing remains only for research captures, solver comparisons, and calibration requiring byte identity; sample artifact hashes and retained-stream verification remain separate integrity checks. Historical content-keyed observations remain intact for research; never relabel them as stat-keyed evidence. Totality's current protocol 1 supervised adapter still binds review checkpoints to source SHA-256. It must migrate its source binding and checkpoint keys together, rejecting stale approvals, before using protocol 2. Until that coordinated cutover retain the existing protocol 1 installed executable for the current desktop route. Totality's independent publication/quarantine recovery hashes are outside this change and require their own safety migration. Ordinary local exact reuse starts in the new namespace. The cache retains legacy internal 64-hex identifier slots without treating a local metadata key as a content digest. Filesystem identity assumes ordinary local OS/filesystem change reporting, not adversarial modification or cryptographic integrity. Reuse timing only within a compatible execution context. Partial windows may be resumed when their receipts and artifacts are verified. Similar-source evidence informs the solver but cannot certify an unseen output.

### OptimStream-owned cache

**Target storage contract (implementation pending).** The engine automatically resolves one private per-user OS-native cache directory, independent of Totality, the working directory and the input video. Default locations:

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
- Numerical release tolerances, representative benchmark coverage and measured resource budgets must be derived from calibration and hardware measurements, not invented in the product design. Until qualified, report limited evidence rather than claim absolute perceptual equivalence or certified four-axis optimality. The existing supervised review workspace is the first supported preview mechanism; independent previews and opaque resume receipts are deferred until a concrete consumer requirement.

## 8. Ordered integration work

1. **Public contract first.** Extract and document the existing request/result schema as the sole public boundary in OptimStream. Specify units, evidence status, optional constraints, version negotiation, progress/cancellation and typed failures. Add producer/consumer contract tests before changing callers. Retain the minimal CLI and existing tool-path pair.
2. **Complete the standalone discovery result.** Reuse the existing profile selection, shared finalist panel, four-axis measured tradeoff computation and savings helpers. Correct retained-stream accounting for configuration-only runs. Return each profile's configuration, command, metrics, projected bytes/savings/time and qualification, sharing one search and measured finalists. Test unknown rates, coincident winners, partial results and keep-original behavior. Do not broaden stopping-certificate claims.
3. **Establish independent ownership and finish selected execution.** Implement the selected-execution contract above, including stale receipt rejection, output verification and source preservation. Then move observations and capability snapshots to the OptimStream-owned OS directory, with a coordinated migration preserving compatible existing measurements. Remove Totality-specific paths and dependencies after all active writers are accounted for. Keep a single authoritative cache; defer numeric eviction limits until measured growth justifies them.
4. **Only after standalone OptimStream qualification, migrate Totality to one executable adapter.** Use the public contract for capability discovery, fresh/resumed review, selected-configuration encoding and verification; route the remaining measured-search/calibration and conversion-constraint cases through supported contracts. Use the returned profile recommendations for display and request OptimStream execution of the approved configuration into staging. Totality retains application-level stream/playback policy and file lifecycle. Verify supported cases and explicit errors on unavailable features.
5. **Qualify and consolidate.** Compare standalone and desktop results on identical real inputs/tool/metric contracts, including cancellation, cache reuse, all-profile output and full-file verification. Once equivalent required behavior and installation are demonstrated, remove the embedded optimizer, its cache writers and redundant research entrypoints in Totality. Publish the independently installable OptimStream and keep research tools outside its minimal public interface.

Implementation status is tracked by actual source and test evidence; this sequence defines dependencies, not claims of completed integration. Standalone release gates are sections 1–4 of release acceptance; Totality integration is a subsequent compatibility milestone, not a prerequisite for standalone operation. Do not change Totality while completing the standalone design and implementation.
