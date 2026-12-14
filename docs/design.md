# OptimStream — design and architecture

Status: initial product and system design. This is the target contract; implementation and release qualification are separate.

## 1. Purpose and scope

OptimStream finds the best encoding configurations for an input video using measurements and cost-efficient search. Its primary product is the configuration and supporting evidence, not the transcoded file.

- Single video: recommend a configuration for the input, hardware and constraints.
- Folder: apply the same single-video contract independently to each video, sharing compatible knowledge.
- Selection profiles: best quality and space saver. These select from the same feasible frontier. Retaining a separate balanced profile is an open product decision.
- Optional execution: encode using the selected configuration and verify the output. This is secondary to configuration discovery.

OptimStream is a standalone engine and CLI. Totality and other consumers invoke the engine; FFmpeg and FFprobe perform encoding, decoding and media inspection. The source is read-only.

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
    Engine --> Domain[Source, capabilities, constraints and metric basis]
    Domain --> Solver[Search solver]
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
| Candidate commands | [TranscodeCommandFactory.ts](../src/main/services/transcoding/TranscodeCommandFactory.ts) |
| Observation persistence and reuse | [OptimStreamObservationStore.ts](../src/main/services/transcoding/OptimStreamObservationStore.ts) |
| Source and measurement identity | [OptimStreamSourceIdentity.mjs](../src/main/services/transcoding/OptimStreamSourceIdentity.mjs) |
| Candidate policy and selection | [MeasuredOptimizationPolicy.ts](../src/main/services/MeasuredOptimizationPolicy.ts) |

These are responsibilities of the existing system, not a proposal for additional layers or parallel implementations.

## 5. Data and interfaces

A request identifies the input, optional constraints and profile, and execution environment or resource limits. A recommendation identifies the source, selected parameters and executable command, metric basis, measurements and estimates, evidence scope, frontier and stopping status. Folder results retain the same contract per source, including per-file failures.

Persist completed measurements independently of recommendation, optional export or consumer lifetime. Bind reuse to content identity, metric and sampling contract, encoder command and tool/capability fingerprints. Reuse timing only within a compatible execution context. Partial windows may be resumed when their receipts and artifacts are verified. Similar-source evidence informs the solver but cannot certify an unseen output.

Use one authoritative observation store and one search/measurement path. Totality owns application-specific playback requirements and user-facing review; it supplies constraints and consumes engine results. No second optimization engine in the consumer. Preserve cooperative cancellation, bounded resource use and explicit failure status across the executable boundary.

## 6. Release acceptance

The smallest release is reliable configuration discovery for one video; folder processing and optional encoding must use that same core. Before claiming release readiness:

1. Demonstrate reproducible measurements on fixed source, command, metric and window contracts, including SDR and supported HDR cases. Compare denoised mean and P5, projected and actual bytes, and encoding time.
2. Demonstrate exact-cache reuse, durable checkpoints after interruption, and compatible-prior use without treating priors as measurements.
3. Compare search quality and computational cost on representative held-out videos against exhaustive or sufficiently strong reference searches over a declared catalogue. Measure frontier error, time to a qualified recommendation, probe count, CPU/GPU use and peak memory/scratch space.
4. Verify independent finalist measurements, source preservation, cancellation, invalid inputs, unsupported metrics and no-feasible-result behavior. For optional encoding, verify actual full-file size, streams, decode and matched quality before publication.
5. Verify standalone installation and Totality integration on real hardware, then remove the superseded Totality optimizer. Keep research/benchmark entrypoints separate from the public product contract.

## 7. Reconciliation before release

- The current mathematical model has a primarily P5/size frontier certificate, and its final ranking uses additional quality and time criteria. It does not establish a four-dimensional frontier certificate. Reconcile the reported frontier, selection and stopping evidence with section 2; preserve the scope of existing certificates until then.
- The current CLI supports single-file and folder measurement, optional encoding and three legacy profile names. Establish the final profile semantics and verify that configuration discovery is the primary result.
- Confirm the supported denoised SDR/HDR quality contracts and calibration scope; do not equate unavailable structural measurements or uncalibrated HDR domains with qualified evidence.
- Complete Totality's migration for all supported constraints and verify equivalence on hardware. The existing integration cutover in the [README](../README.md) remains the execution plan.
- Numerical release tolerances, representative benchmark coverage, resource budgets and the disposition of the balanced profile remain to be decided from requirements and evidence.
