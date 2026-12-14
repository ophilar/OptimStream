# OptimStream — design and architecture

Status: product and system design, revised after the optimization/convergence design review of 2026-12-14. Sections 2–3 specify the agreed target and initial mathematical policy to qualify; the existing mathematical model and code describe the baseline solver until the new strategy is verified. Target requirements are distinguished from current behavior; this document is not a release qualification. Complete the standalone OptimStream contract and acceptance before changing Totality.

## 1. Purpose and scope

OptimStream finds the best encoding configurations for an input video using measurements and cost-efficient search. Its primary product is the recommended configurations and supporting evidence, not the transcoded file.

- Single video: recommend a configuration for the input, hardware and constraints.
- Folder: apply the same single-video contract independently to each video, sharing compatible knowledge.
- Recommendations: one search returns zero to three distinct, independently measured feasible configurations, selected jointly to represent useful trade-offs. Three is a maximum, not a required count. The existing named profiles are legacy selection policy and wire vocabulary until the recommendation-set strategy is qualified.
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

### 2.1 Feasibility and evidence

For every recommendation, projected **whole-file** output bytes must be strictly less than original bytes S0. Actual output bytes must satisfy the same strict inequality before verified success. A candidate projected or measured to violate its applicable ceiling is infeasible; equality is not savings. Use the effective stream plan, including retained/converted streams and container overhead. An unknown whole-file projection cannot establish positive savings; distinguish unmeasured evidence from a proven rejection. A valid censored size lower bound may reject a coordinate without scoring its quality; it is not an exact observation. Check hardware/tool capability, compatible metric domain, source properties and requested playback/stream constraints. Preserve the input. Keep-original is a valid outcome when no useful qualified candidate exists.

For the target SDR VMAF v1 and HDR-VMAF v1 models, CAMBI is already a model feature. Remove standalone CAMBI from optimization, acquisition, ranking, qualification gates and stopping. It may remain historical/diagnostic evidence. Check the exact model contract rather than infer this property for every VMAF version; legacy measurements and experimental metric domains cannot be silently relabelled. Use denoised VMAF on the declared common measurement basis; mean and pooled-frame P5 are separate objectives. Structural worst-window P5 is not pooled P5. Preserve source self-comparison and independent matched-output checks. No fixed absolute perceptual floor or fixed relative profile-loss bands were agreed for the new selector. A statistically resolved comparison is not proof of perceptual equivalence; retain actual quality scores and explicit qualification scope.

### 2.2 Quality reference and recommendation utility

Let the catalogue be X, duration D, original bytes S0, and projected whole-file output bytes S(x). Let

```
q(x) = (Q_mean(x)/100, Q_P5(x)/100)
s(x) = 1 - S(x)/S0
e(x) = T_encode(x)/D
f(x) = (q_mean(x), q_P5(x), s(x), -e(x))
```

These are affine changes of units for a fixed source; there is no nonlinear transform of encoding effort. The engine reports all measured axes, even if a solver optimizes fewer. Missing effort is unknown, not zero. A solver declares its objective subset, metric basis and certification scope; the four-axis observed frontier requires comparable complete measurements.

Begin by jointly exploring mean and P5 over feasible configurations, without lexicographic quality ranking. Maintain the entire measured two-dimensional quality Pareto frontier Fq as the source-specific quality reference. When quality discovery converges, prioritize savings and effort trade-offs; continue updating Fq whenever new evidence improves it. An improved reference can reopen quality discovery. Retain the full measured frontier internally, independently of the number of public recommendations.

**Initial recommendation-set policy to qualify.** Adapt cardinality-aware Bayesian optimization ([MOBO-CAPS](https://arxiv.org/abs/2611.19999), which studies fixed cardinality) to a maximum of three. For a measured feasible nondominated set P and k in {1,2,3}, maximize the dominated hypervolume of a subset R of P with at most k distinct configurations. Require R to contain a member of Fq or a candidate equivalent to one within the calibrated joint quality resolution. This protects a high-quality option while the remaining slots cover savings/effort compromises; do not collapse Fq to a weighted quality score. With incomplete measurements report the actual objective subset. Tie-break equal utility by fewer redundant coordinates and stable candidate keys. Do not require a fixed number of profiles, use unmeasured candidates as recommendations, or replace the quality anchor with a forecast.

**Quality-frontier reference.** The reference is the joint feasible quality frontier Fq, not a weighted quality score or a fixed VMAF floor. Record the paired quality deficits of each recommendation relative to the frontier; a candidate can trade mean for P5 without either metric being silently discarded. Freeze Fq and the common effort reference for the comparisons within each decision, and update both only when new measured evidence warrants it. A changed reference invalidates previously computed utility bounds, not the underlying observations.

For the initial experimental implementation, evaluate normalized cardinality-constrained hypervolume with a quality-reference component: at each distinct frontier reference point z, use quality lower reference coordinates max(0,z_j-epsilon_j), savings reference 0, and the common linear effort reference -e_ref. The joint frontier is approximated at the calibrated quality resolution (not weighted by how densely the solver sampled it); use equal weight over the resulting deterministic reference representatives. The resulting reference-conditioned coverage measures the ability of a set to retain near-frontier quality while saving space and effort. Also compute broad-domain hypervolume with the physical quality lower bounds zero, to distinguish larger quality/compression trade-offs. Preserve at least one quality-frontier representative within empirical resolution. Use the broad-domain utility for selecting the remaining choices when reference-conditioned coverage is equivalent within its calibrated resolution. Do not assert that this particular aggregation is uniquely optimal: compare it with ordinary capped hypervolume and directed coverage on held-out titles. A reference rule, its resolution, and its aggregation are frozen within each experiment and explicitly versioned. Use e_ref only as a finite worse-than-measured effort reference, not a nonlinear speed preference. When timing is unavailable, use the declared lower-dimensional projection. No fixed absolute quality threshold is inferred from any reference.

Write H_k(P;r) for the optimal anchored k-set utility. Find the best set with up to three; choose the smallest k whose certified upper bound on H_3-H_k is no larger than the empirical utility measurement resolution (section 3.2). If that redundancy bound is unavailable, return at most three distinct qualified choices, not an assertion that fewer suffice. No recommendation is required when there is no qualified candidate. Deduplicate by configuration identity and reuse independent validation across coincident/equivalent selections. Exhaustive subset enumeration is suitable only for small measured fronts; otherwise use existing hypervolume/coverage primitives with bounded subset optimization and an explicit optimality gap. Numerical approximation error counts against the stopping bound.

## 3. Search and convergence contract

Search minimizes the computational cost of obtaining sufficiently reliable recommendations. This is distinct from minimizing the encoding time of a recommended configuration. Search cost includes input preparation, probe encoding, scoring, solver computation, independent validation and necessary I/O. Record wall time, relevant device occupancy, and projected final encoding effort separately. The solver owns dispatch and stopping; no default fixed probe count, preset, wall-time cutoff or hand-picked winner. Resource safety constraints, explicit cancellation and caller budgets remain separate. Reuse existing compatible exact observations before deciding whether to explore; same/similar-source historical settings and scores can inform priors but never substitute for an observation under the current measurement contract. Store each completed measurement and valid censored receipt before subsequent decisions, independently of optional encoding or the terminal report.

### 3.1 Adaptive sampling and empirical resolution

Reuse the existing `TuningWindowPlanner` and canonical independent-validation planning, rather than create another measurement engine. The current baseline is three 1-second tuning windows at 10%, 50%, 90%; three 1-second audit windows at 25%, 65%, 75%; and, for completed output verification, three 30-second windows at 20%, 40%, 80%, shortened or declared overlapping for short sources as appropriate. These are baseline experimental controls, not mandatory target sample budgets.

- Characterize source content cheaply using bounded decoded probes and existing metadata: temporal motion, spatial texture/detail, grain/noise, scene changes, brightness/contrast, resolution, frame rate and source compression characteristics. Track temporal duration and sampling inclusion probabilities. Reuse compatible source preparation and feature extraction across probes and historical learning.
- Partition or cluster source intervals by these characteristics, preserving temporal coverage, scene variation and rare difficult content. Start with a small common set of representative windows. Select without using candidate quality outcomes from reserved validation intervals; freeze deterministic split, feature version and window identities before tuning. Any extra targeted difficult windows are labelled as such, not silently given equal population weight.
- Treat measuring a new encoding configuration and extending the common sampling panel as alternative solver actions. Compare expected reduction in recommendation uncertainty per incremental cost, including encoding, scoring and I/O. Extend the panel where uncertainty is consequential; reuse previously completed compatible window observations. Compare candidates on the same panel or on explicitly justified compatible paired estimates. Do not equate a partially sampled candidate with one measured across all required strata.
- Estimate duration-weighted mean and the weighted pooled frame-quality distribution for P5 when stratified sampling is used; never average window P5 values. Estimate full-file rate using appropriate duration weights and include retained streams. Report sampling design, effective coverage, uncertainty and any unsupported weighting assumptions. Preserve per-window scores/receipts required for aggregation without duplicating media artifacts or raw data unnecessarily.
- Reserve disjoint qualification windows before search and keep separate independent final-output verification evidence. On very short or homogeneous clips, measure the complete clip when appropriate; report the actual lack of independent temporal evidence rather than falsely claim independence. No fixed number or duration of additional samples is required; choose them using the same cost and resolution policy. Qualify content-aware sampling against the fixed-window baseline at matched sample cost and against representative full-file measurements.

### 3.2 Empirical resolution and calibrated statistical convergence

Use matched temporal sampling windows for all candidates within a scope, and independent held-out temporal blocks for validation. Preserve within-scene/frame correlation: estimate variation through paired temporal blocks or independent windows, not IID frame bootstraps. For each compatible metric/content/timing domain, use repeated independent panels and held-out titles to estimate the joint error of mean, pooled P5, projected whole-file rate and encode effort. Include scene variability, repeat timing variability and sample-to-full-file projection error where full-file evidence exists. Quantile estimation must preserve the pooled P5 contract, not average window P5s.

Define epsilon_j from the empirical upper quantile of the absolute difference between matched independent panel estimates on axis j. For quality comparisons use the paired differences between candidate estimates across panels, preserving shared reference and sampling variation. Use the maximum residual over the compared candidates/axes/prefixes per independent calibration title, scaled by empirically measured positive axis resolution (degenerate exact axes are treated separately). Use the existing split-conformal rank k=ceil((n+1)(1-alpha)) to calibrate simultaneous envelopes over the frozen acquisition policy and domain; provisionally retain the existing 5% risk example as the experimental level, requiring at least 19 independent calibration titles in addition to training titles. Freeze risk, scope, reference policy and validation rules before examining holdout outcomes. Insufficient independent data, unsupported HDR/grain domains, missing axis evidence or an invalidated calibration mean no finite certificate. Do not reuse the existing P5/size-only calibration as a joint-quality or four-axis certificate.

For the quality phase, let L_q(p) be simultaneous lower quality bounds for measured feasible candidates and U_q(x) simultaneous upper quality bounds for all unresolved possibly feasible coordinates (including omitted or deferred actions). Include measurement uncertainty for already observed candidates as well. The quality phase is statistically converged when for every potentially feasible optimistic quality point there exists a measured feasible point p such that

```
U_mean(x) <= L_mean(p) + epsilon_mean
U_P5(x)   <= L_P5(p)   + epsilon_P5
```

The same p must cover both axes. Do not eliminate a coordinate merely because its predicted size exceeds the ceiling; a sound feasibility exclusion needs a valid lower size bound. Check the entire applicable catalogue, not only a solver shortlist. Retain unresolved failures, incompatible timing contexts and missing evidence explicitly.

For the recommendation phase, use the same frozen reference for the measured lower-bound utility and the optimistic upper-bound utility:

```
G_3 = upper_bound(best feasible <=3-set utility over full catalogue)
      - lower_bound(best measured qualified <=3-set utility)
```

The optimistic bound may relax the quality-anchor requirement for safety; the measured lower bound must satisfy it. Include unresolved observations, statistical uncertainty, numerical subset-selection error and model approximation error. Calibrate epsilon_H from the upper quantile of matched independent-panel differences in H_k across k and the declared reference policy, using a held-out title-level maximum or another validated simultaneous procedure. The recommendation set is statistically converged when G_3 <= epsilon_H and the quality-phase coverage still holds. These tolerances represent empirically distinguishable improvements, not subjective perceptual guarantees or fixed quality thresholds. If a solver lacks an admissible bound for its declared subset, report an estimated stop rather than a certificate.

### 3.3 Economic convergence and acquisition

For either phase define V(E) as its current decision utility on evidence E: two-axis quality hypervolume for quality discovery, or H_3 for recommendation discovery. For a candidate probe a, estimate the expected increase in the corresponding utility after receiving its uncertain measurement, including the option value of subsequent measurements via the existing lookahead machinery where affordable. Use the actual conditional joint forecasts of quality, size and effort; censored outcomes only convey their observed inequalities. Compare the **replacement-aware** gain, not hypervolume improvement of the unlimited frontier. Each fantasy may reselect the up-to-three set. The gain of a new candidate can be zero even if it expands the unlimited frontier. For quality discovery use the full joint quality frontier, not the three-slot limit.

Let c(a)>0 be predicted incremental decision/probe cost in seconds (including scoring, solver overhead and any necessary validation); calibrate from actual compatible stage timings. Let lambda be utility per compute second, not a VMAF point threshold. The initial experimental automatic valuation extends the existing measured-opportunity-cost policy: on comparable historical/current evidence, compute the attainable singleton utility per measured final encode second, take the best quality-frontier productivity per title and the median across independent titles. Use the same phase utility, reference policy and units for those observations and current acquisition. If an explicit existing bytes/compute-second valuation is supplied, interpret S0 times dimensionless utility as a utility-equivalent byte scale and divide the valuation by S0; this is an economic proxy, not literal expected bytes saved. Document and qualify this policy against actual search cost and recommendation quality. Learn the default valuation from compatible historical and current measurements; no manual valuation is required. Missing compatible timings or valuation preclude an economic stop. A decision based on uncertain or incomplete cost evidence is provisional.

```
net(a) = E[V(E after a) - V(E)] + continuation_option_value(a)
         - lambda * c(a)
```

Choose positive-value probes by net gain per predicted second, including necessary exploration when calibrated coverage is unresolved. Cost estimates must include the cost of lookahead itself; retain bounded numerical refinement and whole-catalogue omission bounds from the existing implementation. Avoid double-counting probe cost or continuation gain. Stop economically only when every admissible action has nonpositive estimated net continuation value with resolved numerical sign/coverage, not merely a nonpositive shortlist maximum. An estimated negative net value is not a statistical proof of optimality.

### 3.4 Decision lifecycle and status

- Establish a feasible measured incumbent from existing evidence or solver-directed exploration. If no incumbent exists, prioritize feasibility; no fabricated quality baseline.
- Prioritize joint quality discovery until **both** statistical quality coverage and economic adequacy hold, then switch priority to the cardinality-aware trade-off search. Continue updating quality evidence; reopen quality discovery if the reference coverage fails.
- Declare calibrated recommendation convergence only when **both** the recommendation/quality statistical bounds and economic stopping conditions hold under the same scope. If economic value is exhausted before coverage is established, the solver may return an explicitly provisional economic stop (never calibrated convergence); an explicit budget, cancellation, unsupported domain or inability to resolve evidence is a distinct incomplete outcome. A finite, fully resolved catalogue supplies exact sampled-domain coverage; it still does not establish full-file perceptual equivalence.
- Return actual stop reason, objective axes, calibration/risk/epsilon values and domain, measured lower and optimistic upper utility, net gain/cost evidence, covered/unresolved counts and recommendation cardinality. Preserve the existing distinctions between exact, prior, censored and unmeasured evidence. Report measured recommendations and qualification status independently of optional export.

### 3.5 Independent qualification and feedback

Progressively measure distinct finalists on reserved independent windows with the same denoised metric contract. Use the paired empirical uncertainty envelope for quality, whole-file size projection and encoding effort; accept qualification only when feasibility is supported and remaining uncertainty cannot materially change the recommendation set within the calibrated utility resolution. Include plausible replacements when their uncertainty could change the selected set. Use additional independent samples when they can resolve a consequential decision, not a fixed audit count. Economic stopping with unresolved qualification returns provisional or insufficient evidence, not a qualified recommendation. Recompute the measured recommendation set after qualification; a failed finalist is rejected in that qualification scope, not globally deleted from historical observations. Qualify replacement candidates through the same solver and measurement path; persist comparable evidence and reuse matching observations. Encode only a selected independently qualified configuration to a distinct staging path, compare matched source/output windows with its qualified sample evidence, and verify actual bytes, source integrity, streams and decode. A failed size/quality/stream check invalidates that output; record the evidence and let the solver decide between remaining qualified candidates, renewed exploration or keep-original. Never present an unverified output as successful.

### 3.6 Historical learning and source-conditioned transfer

Use one authoritative observation store. Exact reuse requires the current source identity, command, window, metric and applicable timing/measurement contracts; changing search strategy alone need not invalidate compatible measurements. Same-source incompatible observations may suggest settings but must be remeasured. Cross-source data is prior evidence only. Never transfer exact measured quality or timing from another title.

Extend the existing technical-compatibility and bitrate-similarity transfer in `OptimStreamObservationStore.ts` and `OptimStreamObjective.ts` using a content-conditioned Gaussian process. Use source features from section 3.1 and a joint covariance

```
k((v,x),(v',x')) = k_video(v,v') * k_config(x,x')
```

where v is a versioned source-feature vector/distribution and x the canonical encoding coordinate. Learn video-kernel length scales or embeddings from observed encoding responses across independent titles (held-out title split, not random rows); reuse existing encoder/configuration kernels and hard compatibility gates. Model mean, P5, rate and effort on their declared bases; treat censored rate bounds as censored likelihood observations, not fabricated exact values. Do not use incompatible metric domains or hardware timing as direct observations. Bound retrieval and model fitting by actual cost; use local candidate retrieval or existing sparse/approximate primitives when justified by measurements. Update the new title's posterior with actual measurements and calibrated discrepancy, so historical predictions lose influence when evidence conflicts. If content features or suitable training evidence are missing, use the already supported compatibility/bitrate prior or an explicit cold start; report the chosen prior scope. Persist only reusable compact features, versioned model parameters and observations in the existing knowledge store. Compare calibration, negative transfer, probe count, wall time and final recommendation regret against current priors on held-out titles. Promotion requires measured benefit and preserved uncertainty coverage.

### 3.7 Relationship to the existing implementation

The current adaptive solver, existing alternative strategies, shared optimization primitives, exact/censored observation store and finalist panel remain the implementation baseline. The existing `OptimStreamObjective.ts` economic utility includes CAMBI, optionally encode effort, and uses unrestricted-frontier gain with optional lookahead; the existing calibrated certificate covers P5 and video-rate savings only. The current selector uses relative loss bands and knees. These are concrete migration gaps, not requirements for the new strategy. Implement cardinality-aware acquisition as an interchangeable strategy, first replay on existing matched observations, compare with the existing solver and post-hoc subset selection, and qualify before making it the production default. Reuse one measurement, feasibility, cache and verification path. The [existing mathematical model](optimstream-mathematical-model.html) records baseline formulas and calibration procedure; this document is authoritative for the target recommendation/convergence policy until implementation and mathematical model are reconciled.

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
    Frontier --> Select[Up to three recommendations and independent qualification]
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

The response includes source identity, source bytes and duration, actual tool/environment identity, the applicable metric contract, measured feasible frontier, up to three distinct recommendations, search cost and stopping/qualification evidence. Legacy profile fields remain existing wire fields pending a qualified result-schema migration. Folder results use the same per-source contract, including explicit failures.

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

Existing implementation already contains `diagnosticChoices`, `profileValidation`, `heldOutChoices`, `observedFrontier`, `inBudgetTradeoffs` and `summarizeMeasuredOptimizationQualityChoices`. The ordinary file report's `qualityChoices` now carries sample-projected output bytes, savings bytes/percent, encoding seconds when measured, metric basis, structural mean and worst-window P5 where available, and the existing encoding argument template for each available choice. These are sample recommendations, not independent qualification receipts. Projection includes known retained-stream rates but not measured final mux overhead. Reuse these paths and reconcile the single-selected-profile and supervised review result with the all-profile contract. The existing profile IDs, relative bands and knee selector are baseline behavior; the target is the cardinality-aware set specified in sections 2–3.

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

The smallest release is reliable configuration discovery for one video; folder processing and optional encoding must use that same core. For the new strategy, freeze matched benchmark manifests, training/calibration/holdout title groups, measurement versions, verified catalogue, reference policy, declared objective axes and risk before comparisons. Compare quality coverage and <=3-set utility regret against exhaustive or strongest available reference evidence, separately from unlimited-frontier regret. Require calibrated coverage on held-out domains and statistical noninferiority within measured resolution to the existing solver, with lower actual search cost demonstrated before promoting the new default. Measure false stopping, recommendation cardinality, exact-cache reuse, independent quality agreement, encode outcomes, search/encode/verification timings and peak resources. No invented pass counts or speedups. Before claiming release readiness:

1. Demonstrate reproducible measurements on fixed source, command, metric and window contracts, including SDR and supported HDR cases. Compare denoised mean and P5, projected and actual bytes, and encoding time.
2. Demonstrate a file-path-only invocation on a clean installation, automatic capability discovery, verified snapshot reuse and invalidation, catalogue reuse for matching domains, exact-cache reuse, durable checkpoints after interruption, and compatible-prior use without treating priors as measurements. Measure cache bytes, growth and peak scratch use. Verify a migrated cache retains compatible evidence.
3. Compare search quality and computational cost on representative held-out videos against exhaustive or sufficiently strong reference searches over a declared catalogue. Measure frontier error, time to a qualified recommendation, probe count, CPU/GPU use and peak memory/scratch space.
4. Verify independent finalist measurements, source preservation, cancellation, invalid inputs, unsupported metrics and no-feasible-result behavior. For optional encoding, verify actual full-file size, streams, decode and matched quality before publication.
5. Verify standalone installation and Totality integration on real hardware, then remove the superseded Totality optimizer. Keep research/benchmark entrypoints separate from the public product contract.

## 7. Reconciliation before release

- Remove independent CAMBI objective/gates for the verified VMAF v1 metric contracts, while preserving diagnostic and historical evidence. Align measured feasible frontier and full-file size accounting; current discovery cap subtracts retained rate only on output requests.
- Implement and qualify the joint-quality envelope, empirical resolutions, cardinality-aware utility, replacement-aware acquisition and combined convergence against the existing solver. Calibrated two-axis receipts remain valid only in their original scope.
- Reuse one independent finalist panel and matched-output verification path. Qualify up to three distinct configurations and report actual evidence; legacy relative profile thresholds are baseline, not new target selection policy.
- Finish independent cache ownership and verify compatibility and reuse. Keep filesystem identity, measurement contracts, exact evidence and priors distinct.
- The design decisions are settled at the policy level: adaptive content-aware sampling, frontier-conditioned recommendation utility, learned compute valuation, content-conditioned transfer and progressive independent qualification. Experimental parameters and implementations still require matched qualification: reference aggregation/sensitivity, feature and kernel choice, opportunity-cost proxy, empirical resolution, 5% calibration risk and sufficient held-out coverage. Absolute perceptual acceptance criteria remain separate from measured relative recommendation quality. Do not promote an unqualified solver.
- Defer Totality changes until standalone OptimStream behavior is qualified.

## 8. Ordered integration work

1. **Public contract first.** Extract and document the existing request/result schema as the sole public boundary in OptimStream. Specify units, evidence status, optional constraints, version negotiation, progress/cancellation and typed failures. Add producer/consumer contract tests before changing callers. Retain the minimal CLI and existing tool-path pair.
2. **Complete and qualify standalone search and discovery.** Reconcile feasibility and CAMBI usage; implement the new strategy against existing replay and measurement paths. Implement the adaptive common sampling actions and content-conditioned transfer, calibrate quality/utility resolution and learned economic convergence, compare with the existing solver, then expose up to three distinct recommendations from one search and progressive independent finalist panel. Correct whole-file accounting, test unknown rates, duplicate coordinates, incomplete evidence and keep-original. Do not change unrelated APIs or broaden stopping claims.
3. **Establish independent ownership and finish selected execution.** Implement the selected-execution contract above, including stale receipt rejection, output verification and source preservation. Then move observations and capability snapshots to the OptimStream-owned OS directory, with a coordinated migration preserving compatible existing measurements. Remove Totality-specific paths and dependencies after all active writers are accounted for. Keep a single authoritative cache; defer numeric eviction limits until measured growth justifies them.
4. **Only after standalone OptimStream qualification, migrate Totality to one executable adapter.** Use the public contract for capability discovery, fresh/resumed review, selected-configuration encoding and verification; route the remaining measured-search/calibration and conversion-constraint cases through supported contracts. Use the returned profile recommendations for display and request OptimStream execution of the approved configuration into staging. Totality retains application-level stream/playback policy and file lifecycle. Verify supported cases and explicit errors on unavailable features.
5. **Qualify and consolidate.** Compare standalone and desktop results on identical real inputs/tool/metric contracts, including cancellation, cache reuse, all-profile output and full-file verification. Once equivalent required behavior and installation are demonstrated, remove the embedded optimizer, its cache writers and redundant research entrypoints in Totality. Publish the independently installable OptimStream and keep research tools outside its minimal public interface.

Implementation status is tracked by actual source and test evidence; this sequence defines dependencies, not claims of completed integration. Standalone release gates are sections 1–4 of release acceptance; Totality integration is a subsequent compatibility milestone, not a prerequisite for standalone operation. Do not change Totality while completing the standalone design and implementation.
