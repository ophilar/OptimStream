# OptimStream — design and architecture

Status: product and system design, revised after the optimization/convergence design review and subsequent design audit of 2026-12-14. Sections 2–3 specify the agreed target and initial mathematical policy to qualify; the existing mathematical model and code describe the baseline solver until the new strategy is verified. Target requirements are distinguished from current behavior; this document is not a release qualification. Complete the standalone OptimStream contract and acceptance before changing Totality.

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

For every recommendation, projected **whole-file** output bytes must be strictly less than original bytes S0. Actual output bytes must satisfy the same strict inequality before verified success. For a candidate's whole-file size interval [L_S,U_S], classify feasible only if U_S < S0, infeasible only if L_S >= S0, and uncertain otherwise. Distinguish estimated intervals from statistically calibrated bounds and deterministic bounds. A point prediction over the cap does not justify permanent exclusion. Explore uncertain candidates when valuable, but qualify only those with supported positive savings at their declared evidence level. The final actual byte count is decisive; equality is not savings. Use the effective stream plan, including retained/converted streams and container overhead. An unknown whole-file projection cannot establish positive savings; distinguish unmeasured evidence from a proven rejection. A valid censored size lower bound may reject a coordinate without scoring its quality; it is not an exact observation. Check hardware/tool capability, compatible metric domain, source properties and requested playback/stream constraints. Preserve the input. Keep-original is a valid outcome when no useful qualified candidate exists.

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

**Single operational utility.** In a decision epoch freeze Fq, its empirical joint quality resolution, the objective axes, and a common finite positive effort reference e_ref. Define U_r(R) as the ordinary dominated hypervolume of the union of boxes from (0,0,0,-e_ref) to f(x), x in R, divided by e_ref when effort is included; points outside the reference box contribute only their intersection with that box. In the three-axis projection omit effort and its normalization. The source-specific frontier is the quality reference through the required anchor: at least one measured member of R belongs to Fq or is jointly equivalent to a member within supported resolution. This preserves the quality benchmark without multiplying separate ad hoc quality weights. The reference box is a declared utility domain, not a feasibility threshold; retain points outside it and report sensitivity to its effort extent. Derive e_ref from compatible measured/predicted effort coverage and measured effort resolution; expand and restart utility comparisons when evidence requires it. Compare only under the same frozen reference; preserve observations across epochs. In the quality-discovery phase use the corresponding two-dimensional quality hypervolume. In the recommendation phase use this one scalar U_r for acquisition, replacement, cardinality, stopping and qualification. The former near-frontier-only reference-box aggregation is a research comparator, not a second production scoring rule. If a valid anchor or required resolution is unknown, use only a measured frontier anchor and report the unresolved evidence level. Qualify this concrete initial hypervolume policy against reference alternatives and measured preference coverage before promotion.

Write H_k(P;r) for the optimal anchored k-set utility. Find the best set with up to three; choose the smallest k whose certified upper bound on H_3-H_k is no larger than the empirical utility measurement resolution (section 3.2). If that redundancy bound is unavailable, return at most three distinct qualified choices, not an assertion that fewer suffice. No recommendation is required when there is no qualified candidate. Deduplicate by configuration identity and reuse independent validation across coincident/equivalent selections. Exhaustive subset enumeration is suitable only for small measured fronts; otherwise use existing hypervolume/coverage primitives with bounded subset optimization and an explicit optimality gap. Numerical approximation error counts against the stopping bound.

## 3. Search and convergence contract

Search minimizes the computational cost of obtaining sufficiently reliable recommendations. This is distinct from minimizing the encoding time of a recommended configuration. Search cost includes input preparation, probe encoding, scoring, solver computation, independent validation and necessary I/O. Record wall time, relevant device occupancy, and projected final encoding effort separately. The solver owns dispatch and stopping; no default fixed probe count, preset, wall-time cutoff or hand-picked winner. Resource safety constraints, explicit cancellation and caller budgets remain separate. Reuse existing compatible exact observations before deciding whether to explore; same/similar-source historical settings and scores can inform priors but never substitute for an observation under the current measurement contract. Store each completed measurement and valid censored receipt before subsequent decisions, independently of optional encoding or the terminal report.

### 3.1 Adaptive multi-fidelity sampling

Reuse the existing `TuningWindowPlanner` and canonical independent-validation planning, rather than create another measurement engine. The current baseline is three 1-second tuning windows at 10%, 50%, 90%; three 1-second audit windows at 25%, 65%, 75%; and, for completed output verification, three 30-second windows at 20%, 40%, 80%, shortened or declared overlapping for short sources as appropriate. These are baseline experimental controls, not mandatory target sample budgets.

- Characterize source content cheaply using bounded decoded probes and existing metadata: temporal motion, spatial texture/detail, grain/noise, scene changes, brightness/contrast, resolution, frame rate and source compression characteristics. Track temporal duration and sampling inclusion probabilities. Reuse compatible source preparation and feature extraction across probes and historical learning.
- Partition or cluster source intervals by these characteristics, preserving temporal coverage, scene variation and rare difficult content. Start with a small common set of representative windows. Select without using candidate quality outcomes from reserved validation intervals; freeze deterministic split, feature version and window identities before tuning. Any extra targeted difficult windows are labelled as such, not silently given equal population weight.
- Treat measuring a new encoding configuration and extending the common sampling panel as alternative solver actions. Compare expected reduction in recommendation uncertainty per incremental cost, including encoding, scoring and I/O. Extend the panel where uncertainty is consequential; reuse previously completed compatible window observations. Compare candidates on the same panel or on explicitly justified compatible paired estimates. Do not equate a partially sampled candidate with one measured across all required strata.
- Estimate duration-weighted mean and the weighted pooled frame-quality distribution for P5 when stratified sampling is used; never average window P5 values. Estimate full-file rate using appropriate duration weights and include retained streams. Report sampling design, effective coverage, uncertainty and any unsupported weighting assumptions. Preserve per-window scores/receipts required for aggregation without duplicating media artifacts or raw data unnecessarily.
- Fidelity includes encoded context, scored interval, temporal coverage, encoder/GOP initialization and rate-control history. Use short isolated probes for inexpensive exploration; increase context and contiguous segment length when their expected value justifies cost. Treat full-file output measurements as the highest fidelity when execution or a benchmark requires them. Score the same interior frames across fidelities to learn systematic discrepancies; retain context boundaries, fidelity identity and paired costs. A longer segment is not automatically a comparable receipt for an isolated segment. Model sample-to-full differences (including startup overhead and projected bytes) with paired evidence; absent evidence report unsupported extrapolation. Never assume short clips are unbiased merely because they are representative. Extend temporal panels with known inclusion probabilities and use design-consistent estimates; use targeted deterministic probes as model evidence rather than claiming probability-sample coverage from them. Reuse the shared measurement engine.
- Reserve disjoint qualification windows before search and keep separate independent final-output verification evidence. Ordinary anchored filesystem discovery freezes its content-stratified sampling geometry, inclusion probabilities and randomized audit order in the authoritative observation database before scoring. Exact cache reuse and calibrated selected execution use the same frozen plan; research comparison arms keep their declared sampling policy. Insufficient independent geometry or content features explicitly falls back to native sampling without claiming stratified coverage. On very short or homogeneous clips, measure the complete clip when appropriate; report the actual lack of independent temporal evidence rather than falsely claim independence. No fixed number or duration of additional samples is required; choose them using the same cost and resolution policy. Qualify content-aware sampling against the fixed-window baseline at matched sample cost and against representative full-file measurements.

### 3.2 Empirical resolution and calibrated statistical convergence

Use matched temporal sampling windows for all candidates within a scope, and independent held-out temporal blocks for validation. Preserve within-scene/frame correlation: estimate variation through paired temporal blocks or independent windows, not IID frame bootstraps. For each compatible metric/content/timing domain, use repeated independent panels and held-out titles to estimate the joint error of mean, pooled P5, projected whole-file rate and encode effort. Include scene variability, repeat timing variability and sample-to-full-file projection error where full-file evidence exists. Quantile estimation must preserve the pooled P5 contract, not average window P5s.

Define epsilon_j from the empirical upper quantile of the absolute difference between matched independent panel estimates on axis j. For quality comparisons use the paired differences between candidate estimates across panels, preserving shared reference and sampling variation. Use the maximum residual over the compared candidates/axes/prefixes per independent calibration title, scaled by empirically measured positive axis resolution (degenerate exact axes are treated separately). Use the existing split-conformal rank k=ceil((n+1)(1-alpha)) to calibrate simultaneous envelopes over the frozen acquisition policy and domain; provisionally retain the existing 5% risk example as the experimental level, requiring at least 19 independent calibration titles in addition to training titles. Freeze risk, scope, reference policy and validation rules before examining holdout outcomes. All numerical resolutions, discrepancy scales, costs, similarity parameters and model calibration are estimated automatically from compatible data; no user-supplied tuning is required. The documented risk level is a policy choice, not a parameter identifiable from observations. Fit preprocessing/scales on training data or within a valid symmetric calibration procedure; never fit them asymmetrically to the calibration residuals and then claim ordinary split-conformal validity. The guarantee is marginal over exchangeable new titles and the calibrated adaptive trajectory, not a distribution-free conditional guarantee for an arbitrary single title. Insufficient independent data, unsupported HDR/grain domains, missing axis evidence or an invalidated calibration mean no finite certificate. Do not reuse the existing P5/size-only calibration as a joint-quality or four-axis certificate.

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

For evidence E, define V(E) as the maximum posterior expected decision utility of an admissible measured set under the frozen reference and evidence scope, including keep-original with utility zero. In quality discovery use the full joint quality frontier; in recommendation discovery use the anchored <=3-set. For each action a (new coordinate, additional windows, increased fidelity, or independent qualification), estimate the expected improvement in the best subsequent decision, allowing replacement of recommendations and accounting for feasibility. Evaluate fantasies against the same utility, not unrestricted-frontier gain, and use signed gains before averaging. Distinguish value of information from realized improvement in noisy point estimates. Include continuation value only once, and charge its expected incremental cost when used. An admissible action can also reduce uncertainty enough to establish feasibility or qualification; do not mistake unchanged point estimates for zero information value.

Let C(a) be incremental wall-clock computational seconds (preparation, dispatch, encoding, scoring, acquisition, validation, I/O and any included continuation), estimated from actual compatible stage timings. Learn costs online and keep search cost separate from final encode effort. Define the acquisition rate rho(a)=E[delta V(a)]/E[C(a)] for positive expected cost. Rank useful actions by this rate; resolve numerical uncertainty in comparisons when worthwhile.

The opportunity-cost policy is automatic: estimate marginal attainable utility per second from completed search trajectories at comparable evidence stages, fidelity, reference and hardware scope, including zero improvements and accounting for incomplete/censored trajectories. Use held-out replay of prefixes and later evidence to compare predicted information gains with actual decision improvement, preventing winner-only selection bias. Learn an opportunity-cost rate lambda from the distribution of these marginal returns and the trade-off against measured search cost; the initial experimental baseline is the median compatible per-title marginal return at the current decision stage, supplemented by compatible current-title observations (one title must not dominate through many repeated probes). Fit and test this rule on held-out titles; version its estimator and report uncertainty. Neither historical average singleton productivity nor a user-configured threshold is required. Data alone cannot identify an absolute preference for saving time versus improving quality: lambda is an explicit learned-policy proxy, not a theorem or an intrinsic property of the source. Compare alternative automatic policies against matched search cost and recommendation regret. Do not invent lambda on a cold start; when there is insufficient evidence, gather solver-selected measurements, use measured-domain bounds or exhaust the finite action space, or return an explicit incomplete result at a resource/cancellation boundary.

Economic stopping requires the estimated net continuation value E[delta V(a)]-lambda*E[C(a)] to be nonpositive across admissible actions, including omitted regions and uncertainty in cost and value estimates. Where coverage is heuristic, report estimated stopping rather than certified coverage. Use numerical refinement only when its expected decision value exceeds its own measured cost. Do not equate a nonpositive shortlist maximum with whole-catalogue stopping. No manual tuning, fixed default probe cap or elapsed-time deadline is part of this policy.

#### Resource-aware concurrent acquisition

Parallel device usage is part of the canonical adaptive policy, not a separate solver or a user-selected encoder strategy. Anchored standalone discovery automatically admits jointly valued GPU/GPU (including same-device staged pipelines) and CPU/GPU probe pairs through the existing stage scheduler. CPU encoding stays exclusive; automatic operation initially admits one host scorer, with contended timing evidence kept separate from isolated observations. Calibrated receipts bind their original timing context. Folder workers retain their shared admission authority. Discover verified physical devices and supported encoder/decoder capabilities automatically. Reuse the existing device scheduler and measurement engine for both single-file and folder searches.

- Treat a dispatch as an action with a configuration, evidence stage, fidelity, resource requirements and predicted incremental wall time. Schedule compatible exploration, refinement and qualification actions concurrently when their joint expected decision value justifies their cost.
- Use physical device identities rather than codec names as scheduling lanes. Account for shared CPU decoding/scoring, memory, storage bandwidth, source preparation, GPU memory, and hardware encode/decode capacity. Begin with safe admission and learn resource contention from actual overlapping executions; do not presume that separate GPU IDs imply independent throughput. Retain CPU-only work and serial execution as valid scheduling choices.
- Schedule the stages of a measurement independently: shared reference preparation, candidate encoding, output decoding, primary/structural quality scoring and receipt aggregation. A completed encode releases its encode capacity before quality scoring; retain its temporary artifact until scoring and verification consumers finish. Pipeline encodes and scores of distinct candidate settings across available resources, and score distinct eligible settings concurrently when capacity permits. Use the existing frame metric scorer and measurement service; choose CPU or accelerated scoring only when the actual backend is available and its metric contract has been verified. A GPU-accelerated decode path alone does not establish GPU VMAF support.
- Represent stage dependencies and actual resource demands explicitly, including multiple engines within one physical device when verified. Reuse prepared reference inputs safely, bound queued artifact bytes and outstanding scoring work, and apply backpressure based on measured resource capacity. Persist completed comparable receipts as soon as they are available; partial samples and unfinished scores remain distinct from complete observations. Verify parallel and serial results against identical windows, frame alignment, pooled P5, metric basis and size evidence. Keep encode-only time distinct from contended scoring latency and end-to-end time to usable evidence.
- Evaluate a concurrent action set against the same frozen utility and posterior, integrating joint outcomes and accounting for redundant information. Price incremental elapsed time to useful evidence, including queueing, synchronization, contention and shared preparation, rather than summing isolated per-probe seconds or independently maximizing each device's acquisition score. Reassess on completion; avoid duplicate in-flight measurements and preserve already completed evidence on cancellation.
- A single coordinator owns the catalogue, posterior, marginal-cost history, pending-action set and convergence decision for each source. Across files use the same resource admission authority. Reserve qualification blocks before dispatch; freeze nominations and evidence scope for simultaneous actions, record actual reveal order, and preserve risk accounting across asynchronous completions. In-flight or deferred actions remain unresolved for full-domain stopping unless a sound exclusion applies.
- Persist overlapping execution context, resource usage, stage timing, individual action costs and elapsed batch cost. Do not merge isolated and contended timing evidence as interchangeable measurements. Recalibrate the adaptive trajectory under its concurrency policy before claiming statistical convergence; report estimated or incomplete outcomes when scope or evidence is insufficient.

Qualify automatic scheduling against the same serial policy at matched hardware and evidence budgets: measure time to qualified recommendations, utility regret, false stopping, resource peaks, contention, fairness, cancellation, and cache reuse. Claim acceleration only from actual elapsed-time measurements. Existing folder-level parallel dispatch and per-device admission are implementation foundations, not evidence of single-source concurrent adaptive acquisition.

### 3.4 Decision lifecycle and status

- Establish a feasible measured incumbent from compatible evidence or solver-directed exploration; prioritize feasibility when none exists. Maintain measured feasible, infeasible and uncertain classifications.
- Prioritize joint quality discovery until its statistical and economic criteria hold, or until a clearly labelled estimated quality stop is supported on a cold start. The latter permits trade-off search without waiting for unavailable historical calibration; reopen quality discovery when the joint frontier or coverage changes. Reuse exact receipts before probing.
- Distinguish three terminal search outcomes: **calibrated convergence** (statistical recommendation/quality bounds and economic adequacy satisfied in the same scope; the economic component remains an estimated policy decision, not a deterministic time or optimality guarantee); **estimated convergence** (data-supported estimated marginal value exhausted but full statistical coverage unavailable); **catalogue exhaustion** (every coordinate in the declared finite catalogue resolved at the declared measurement fidelity, including supported exclusions). Catalogue exhaustion certifies only that sampled-domain search space, not whole-file quality. Incomplete/cancelled/resource-blocked/unsupported outcomes are separate. Missing evidence alone is never a convergence criterion.
- Cold-start operation learns from current-title matched panels, paired fidelity measurements and actual timings, progressively updating priors and empirical uncertainty. It may report estimated decisions with transparent limitations; title-level calibration becomes available automatically after sufficient compatible independent titles. Full-file measurement or deterministic bounds can resolve some quantities without historical calibration. Keep calibration training, independent evaluation and automatic policy updates versioned; a changed policy cannot inherit an invalid certificate.
- Search status and qualification status are independent fields. Return actual reason, axes, risk/resolution if available, coverage, utility bounds, net value/cost, evidence types, unresolved coordinates/actions, fidelity, and recommendation cardinality. Unqualified measured candidates can be returned as provisional findings, never labelled qualified or silently executed. Optional export remains separate.

### 3.5 Independent qualification and feedback

For isolated experimental acquisition, compatible ordinary matched-output audits (including comparable quality rejections) can supply a source-weighted joint empirical mean/P5 residual mixture. Keep exact encoder coordinates separate, exclude conflicting repeats and the current source identity, and require matching metric and audit-duration geometry. Integrate paired shifts into the existing quality/replacement utility; preserve the sample posterior, size/effort evidence and publication gates. This is an empirical transfer heuristic, not independent-title certification or a guarantee about the current title. Center-reset research-smoke transitions remain separate from ordinary audit evidence.

Progressively measure distinct finalists on reserved independent windows with the same denoised metric contract. Before revealing audit outcomes, fix the eligible finalist/replacement scope and an independently randomized block order within source strata (or a valid probability-sampling design). For bounded quality/CDF observations use time-uniform confidence sequences or simultaneous bounds over the predeclared finite sampling prefixes; obtain P5 bounds by inverting the simultaneous CDF bounds. For rate/effort and sample-to-full discrepancy, use supported bounded-design or empirically validated title-level simultaneous envelopes, with assumptions stated. Allocate the declared risk across candidates, axes, prefixes and successive audit rounds (e.g. a summable risk-spending sequence); alternatively qualify the entire adaptive algorithm via held-out title-level maximum residuals over those decisions. Do not assume IID frames or that nonoverlap implies statistical independence. Revealed validation evidence may enter the tuning store, but subsequent independent qualification must use unrevealed blocks and valid remaining risk accounting. If the reserved pool is exhausted, use complete measurement when justified, or return the actual estimated/insufficient status. Never reset the risk budget when selecting a replacement. Use the paired empirical uncertainty envelope for quality, whole-file size projection and encoding effort; accept qualification only when feasibility is supported and remaining uncertainty cannot materially change the recommendation set within the calibrated utility resolution. Include plausible replacements when their uncertainty could change the selected set. Use additional independent samples when they can resolve a consequential decision, not a fixed audit count. Economic stopping with unresolved qualification returns provisional or insufficient evidence, not a qualified recommendation. Recompute the measured recommendation set after qualification; a failed finalist is rejected in that qualification scope, not globally deleted from historical observations. Qualify replacement candidates through the same solver and measurement path; persist comparable evidence and reuse matching observations. An ordinary independently audited feasible recommendation can authorize a reversible staging attempt without a separate calibration campaign or statistical certificate. Encode only an independently admitted selected configuration to a distinct staging path, compare matched source/output windows with its qualified sample evidence, and verify actual bytes, source integrity, streams and decode. A failed size/quality/stream check invalidates that output; record the evidence and let the solver decide between remaining qualified candidates, renewed exploration or keep-original. Never present an unverified output as successful.

### 3.6 Historical learning and source-conditioned transfer

Use one authoritative observation store. Exact reuse requires the current source identity, command, window, metric and applicable timing/measurement contracts; changing search strategy alone need not invalidate compatible measurements. Same-source incompatible observations may suggest settings but must be remeasured. Cross-source data is prior evidence only. Never transfer exact measured quality or timing from another title.

Extend the existing technical-compatibility and bitrate-similarity transfer in `OptimStreamObservationStore.ts` and `OptimStreamObjective.ts` using a content-conditioned Gaussian process. Use source features from section 3.1 and a joint covariance

```
k((v,x),(v',x')) = k_video(v,v') * k_config(x,x')
```

where v is a versioned source-feature vector/distribution and x the canonical encoding coordinate. Learn video-kernel length scales or embeddings from observed encoding responses across independent titles (held-out title split, not random rows); reuse existing encoder/configuration kernels and hard compatibility gates. Model mean, P5, rate and effort on their declared bases; treat censored rate bounds as censored likelihood observations, not fabricated exact values. Do not use incompatible metric domains or hardware timing as direct observations. Bound retrieval and model fitting by actual cost; use local candidate retrieval or existing sparse/approximate primitives when justified by measurements. Maintain target-only and transferable predictive components within one model interface and evidence store. Before each new observation score both predictive distributions prequentially, then update; use learned relative predictive likelihood (including the appropriate censored likelihood) to update mixture weights, with a nonzero target-only component so it can recover from misleading transfer. Learn prior mixture weights and any forgetting/robustness parameters from held-out title trajectories; absent evidence start from the target-only model or the existing explicitly labelled compatible prior without claiming calibrated transfer. Check joint calibration and regret, not just marginal likelihood; predictive intervals include between-model disagreement. Transfer-only predictions cannot qualify a candidate or justify hard exclusions. When the historical component fails qualification, reduce its influence or select the target-only component with the scope and evidence reported. A posterior weight is not a certificate. If content features or suitable training evidence are missing, use the already supported compatibility/bitrate prior or an explicit cold start; report the chosen prior scope. Persist only reusable compact features, versioned model parameters and observations in the existing knowledge store. Compare calibration, negative transfer, probe count, wall time and final recommendation regret against current priors on held-out titles. Promotion requires measured benefit and preserved uncertainty coverage.

### 3.7 Computational scalability and one decision loop

Reuse existing solver and shared optimization primitives; one canonical measurement/feasibility/cache path serves all strategies. Measure inference, candidate generation, subset selection, feature extraction, scoring, memory/VRAM and scratch costs. The catalogue is large and grows with hardware/options: do not enumerate all triples or construct an unbounded dense historical covariance matrix. Use compatible indexed retrieval, incremental factorization and sparse/local inference only when profiling justifies them. For a fixed reference, hypervolume is monotone submodular on feasible measured points. Seed with each admissible quality anchor (or use bounded anchor groups), then use lazy marginal-gain greedy selection up to three; retain an admissible upper bound, including omitted anchors, and refine with exact search when inexpensive. Greedy alone does not certify the optimum. Use the same lower/upper-bound machinery for cardinality reduction and coverage; if no valid omission bound exists, report approximate search. Include model approximations in uncertainty and numerical error.

Each iteration chooses among probe, fidelity increase, qualification, model refinement and stop using the same utility and incremental cost accounting. First reuse observations, fit/update predictive components, construct decision bounds and estimate action values; dispatch the chosen action, persist receipts, update evidence, then re-evaluate. Avoid repeated feature extraction, redundant encodes, full-catalogue rescans and refits without new evidence. Bound optimization overhead by its predicted marginal decision value and actual measured resource availability; adapt batch sizes and precision accordingly. Resource limits protect the machine and are distinct from convergence. For finite sources, declare the finite catalogue, admissible window/context units and refinement resolution; deduplicate equivalent actions and do not repeat an exact receipt merely to prolong search. Legitimate repeated timing samples have distinct replicate identities. Report inability to resolve a decision when no safe useful action remains.

### 3.8 Relationship to the existing implementation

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

The existing file-path CLI and JSON discovery use the same engine. The identity-only request is optional and local file identification never requires another application. Folder remains a wrapper over that single-file operation. Capability discovery also accepts a protocol 2 JSON request with `operation: "capabilities"`, optional paired `ffmpegPath`/`ffprobePath` and optional boolean `refreshCapabilities`. It returns `{protocolVersion, operation, report: {fingerprint, detectedAt, deviceEncoders}}` through the same capability path as the standalone CLI. The request does not accept a source or publication path.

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

The response includes source identity, source bytes and duration, actual tool/environment identity, the applicable metric contract, measured feasible frontier, up to three distinct recommendations, search cost and stopping/qualification evidence. Anchored discovery returns `recommendationSet` and `recommendations` from its own measured selector, including projected bytes, savings, measured quality basis, encode effort when available, command template and qualification. An interrupted or unavailable independent panel can return tuning-only provisional recommendations; explicit audit rejections are excluded, and completed empty panels are never replaced by tuning winners. Only an authoritative independently qualified selection receipt permits selected execution. Legacy profile fields remain existing wire fields; anchored discovery marks them unavailable rather than running a competing profile selector. Folder results use the same per-source contract, including explicit failures.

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

Existing implementation already contains `diagnosticChoices`, `profileValidation`, `heldOutChoices`, `observedFrontier`, `inBudgetTradeoffs` and `summarizeMeasuredOptimizationQualityChoices`. The ordinary file report's `qualityChoices` now carries sample-projected output bytes, savings bytes/percent, encoding seconds when measured, metric basis, structural mean and worst-window P5 where available, and the existing encoding argument template for each available choice. These are sample recommendations, not independent qualification receipts. Anchored filesystem discovery measures retained packet payload with the existing streaming scanner and caches it under source/tool identity. For matching source/target containers it includes the observed source-container residual as an additional conservative point allowance; video-only samples already include their own mux overhead, so this is not a calibrated size bound. When the output container differs or expanded source packets exceed the physical file size, measure paired video-only and retained-stream target mux samples using the canonical stream plan. Require matching video bytes, timestamp origin, timebase, and presentation span; normalize the incremental container residual by the observed span, not the requested trim, before weighting the sample panel. No source mux residual is credited when the source accounting bases differ. Cache the raw paired receipts in the canonical observation database and use the declared inclusion weights; incompatible or unmatched mux evidence remains explicitly unmeasured. This sample-based proxy does not certify actual whole-file size. Actual verified output and held-out whole-file discrepancy remain decisive. Reuse these paths and reconcile the single-selected-profile and supervised review result with the all-profile contract. The existing profile IDs, relative bands and knee selector are baseline behavior; the target is the cardinality-aware set specified in sections 2–3.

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

Totality owns library selection, playback requirements, stream preferences, review UI, task scheduling, approval, and final file publication/quarantine. It requests encoding of an approved configuration into a distinct staging path; OptimStream invokes FFmpeg and independently verifies the completed output. OptimStream owns video configuration search, measurement/qualification, encoder capability discovery, reusable evidence, encoding argument generation and execution under the declared constraints. The command template remains public evidence and supports independent consumers, but Totality must not maintain its own OptimStream encoding execution path. Discover and encode are separate logical operations: discovery returns all profiles without publishing video; execution consumes a self-contained recommendation receipt containing the selected configuration and its source identity, tool, constraint and qualification binding, reusing compatible evidence rather than repeating discovery. Stale or incompatible bindings require explicit rejection or renewed qualification. OptimStream already implements combined discovery and encoding through `outputPath`, and verification through `verify-output`; reuse the existing full-file encoder and verification service for the selected-configuration execution contract. Production receipts use local filesystem identity exclusively. Content identity is reserved for research. **Selected execution contract:** the standalone JSON transport supports `operation: "encode-selection"`. This schema and execution path do not establish release qualification or Totality cutover. The request supplies `protocolVersion`, absolute `sourcePath`, distinct new `outputPath`, `expectedSourceKey`, and a single producer-issued selection receipt from `qualityChoices`. The receipt contains the profile and candidate coordinate, source key, effective stream/container/grain constraints, capability and measurement fingerprints/versions, exact measurement scope, command fingerprint, and independent finalist plan and measured evidence. It is portable between processes on the same compatible host, not a reference to a Totality database. Reuse existing candidate and finalist representations; the receipt is evidence, not trusted executable code. Regenerate arguments using the registered candidate and current tools, compare the command binding, validate all source/tool/constraint/qualification bindings, and reject stale or malformed evidence before encoding. Resolve and verify the final output with the existing full-file encoder and matched-window verification service. Return a terminal result with actual bytes, stream/decode/quality evidence, source identity and the selected configuration, or an explicit failure; never publish over the source or silently rerun search. The existing combined discovery-plus-output request remains a convenience wrapper around the same two phases. Admit this operation only after producer/consumer schema tests; increment protocol version if the final change is incompatible. Neither successful discovery nor successful encoding authorizes replacement of the source; Totality retains publication and quarantine control. Totality can perform unrelated library operations, remuxing and audio-only conversions independently. Optimization requires a compatible OptimStream executable and reports an explicit availability/version error when it is absent. Neither project reads the other's internal database or needs the other's source tree.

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

Final verification uses the existing `verifyOutputRequest` schema: required source/output/staging paths, measurement version, duration in milliseconds, profile, approved independent plan and measurement receipt, and paired FFmpeg/FFprobe locations. Optional sample positions and reference filter/input arguments preserve the approved measurement contract. Verification returns the existing measured quality comparison and explicit failure kinds (`verification-failed`, `quality-regression`, `cancelled`, `termination-unconfirmed`). Review failures use `review-failed`, `cancelled`, `termination-unconfirmed`. Exit 0 denotes the operation's completed outcome (including a completed no-qualification result), 2 incomplete evidence, 1 failure. Protocol 2 JSON requests return a versioned terminal error envelope for invalid request input and ordinary execution failures, including the operation, error kind and message. Invalid input uses `operation: "request"` and `kind: "invalid-request"`; execution failures use their validated operation and `kind: "request-failed"` unless a more specific existing error kind applies. Cancellation and unconfirmed termination remain distinct. Diagnostics may also be written to stderr. CLI-only research invocations retain their existing stderr behavior. A terminal receipt does not by itself authorize source replacement. An unconfirmed termination prohibits publication and unsafe cleanup.

Persist completed measurements independently of recommendation, optional export or consumer lifetime. Bind reuse to source identity, metric and sampling contract, encoder command and tool/capability fingerprints. Local source identity defaults to a domain-separated key over the existing device, inode, size, nanosecond modification/change timestamps and local host/platform. Serialize stat values as decimal strings. This metadata key is not a content SHA-256 and never claims cross-host or identical-copy equivalence. Check source stat at identity resolution, checkpoint boundaries, before and after encoding, and before publication. The source remains read-only. **Decision: remove full-source content hashing from production OptimStream.** Protocol 2 replaces `expectedSourceSha256` and `sourceIdentityMode` with `expectedSourceKey`; review events and receipts bind to this filesystem identity. Missing usable inode identity is an explicit unsupported-filesystem error, never a silent full-read fallback. Content hashing remains only for research captures, solver comparisons, and calibration requiring byte identity; sample artifact hashes and retained-stream verification remain separate integrity checks. Historical content-keyed observations remain intact for research; never relabel them as stat-keyed evidence. Totality's current protocol 1 supervised adapter still binds review checkpoints to source SHA-256. It must migrate its source binding and checkpoint keys together, rejecting stale approvals, before using protocol 2. Until that coordinated cutover retain the existing protocol 1 installed executable for the current desktop route. Totality's independent publication/quarantine recovery hashes are outside this change and require their own safety migration. Ordinary local exact reuse starts in the new namespace. The cache retains legacy internal 64-hex identifier slots without treating a local metadata key as a content digest. Filesystem identity assumes ordinary local OS/filesystem change reporting, not adversarial modification or cryptographic integrity. Reuse timing only within a compatible execution context. Partial windows may be resumed when their receipts and artifacts are verified. Similar-source evidence informs the solver but cannot certify an unseen output.

### OptimStream-owned cache

**Target storage contract.** New installations automatically use one private per-user OS-native cache directory, independent of Totality, the working directory and the input video. During cutover the resolver binds the sole existing observation directory (including legacy JSON evidence) directly, rather than cloning it through a live profile import. Multiple distinct existing roots require coordinated reconciliation or an explicit authoritative binding. Alias paths to the same directory count once. Physical relocation requires confirmed writer quiescence and verification on the deployment host. Default locations:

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

The smallest release is reliable configuration discovery for one video; folder processing and optional encoding must use that same core. For the new strategy, freeze matched benchmark manifests, training/calibration/holdout title groups, measurement versions, verified catalogue, reference policy, declared objective axes and risk before comparisons. Compare quality coverage and <=3-set utility regret against exhaustive or strongest available reference evidence, separately from unlimited-frontier regret. Require calibrated coverage on held-out domains and statistical noninferiority within measured resolution to the existing solver, with lower actual search cost demonstrated before promoting the new default. Measure cold-start outcomes, feasibility errors, adaptive qualification coverage, negative transfer, acquisition overhead, false stopping, recommendation cardinality, exact-cache reuse, independent quality agreement, encode outcomes, search/encode/verification timings and peak resources. No invented pass counts or speedups. Before claiming release readiness:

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
- The design decisions are settled at the policy level: adaptive content-aware sampling, frontier-conditioned recommendation utility, learned compute valuation, content-conditioned transfer and progressive independent qualification. Experimental parameters and implementations still require matched qualification: reference extent and sensitivity, multi-fidelity discrepancy, feature/kernel and transfer mixture choice, automatic marginal opportunity-cost policy, empirical resolution, sequential risk coverage and sufficient held-out titles. The initial 5% risk example is a documented policy rather than a fitted value. Cold-start and negative-transfer replay, qualification after adaptive finalist replacement, and measured acquisition overhead are explicit acceptance cases. Absolute perceptual acceptance criteria remain separate from measured relative recommendation quality. Do not promote an unqualified solver.
- Defer Totality changes until standalone OptimStream behavior is qualified.

## 8. Ordered integration work

1. **Public contract first.** Extract and document the existing request/result schema as the sole public boundary in OptimStream. Specify units, evidence status, optional constraints, version negotiation, progress/cancellation and typed failures. Add producer/consumer contract tests before changing callers. Retain the minimal CLI and existing tool-path pair.
2. **Complete and qualify standalone search and discovery.** Reconcile feasibility and CAMBI usage; implement the new strategy against existing replay and measurement paths. Implement adaptive multi-fidelity actions, resource-aware concurrent acquisition, sequential qualification, guarded content-conditioned transfer and bounded cardinality optimization; automatically learn quality/utility resolution and marginal economic convergence, compare with the existing solver, then expose up to three distinct recommendations from one search and progressive independent finalist panel. Correct whole-file accounting, test unknown rates, duplicate coordinates, incomplete evidence and keep-original. Do not change unrelated APIs or broaden stopping claims.
3. **Establish independent ownership and finish selected execution.** Implement the selected-execution contract above, including stale receipt rejection, output verification and source preservation. Then move observations and capability snapshots to the OptimStream-owned OS directory, with a coordinated migration preserving compatible existing measurements. Remove Totality-specific paths and dependencies after all active writers are accounted for. Keep a single authoritative cache; defer numeric eviction limits until measured growth justifies them.
4. **Only after standalone OptimStream qualification, migrate Totality to one executable adapter.** Use the public contract for capability discovery, fresh/resumed review, selected-configuration encoding and verification; route the remaining measured-search/calibration and conversion-constraint cases through supported contracts. Use the returned profile recommendations for display and request OptimStream execution of the approved configuration into staging. Totality retains application-level stream/playback policy and file lifecycle. Verify supported cases and explicit errors on unavailable features.
5. **Qualify and consolidate.** Compare standalone and desktop results on identical real inputs/tool/metric contracts, including cancellation, cache reuse, all-profile output and full-file verification. Once equivalent required behavior and installation are demonstrated, remove the embedded optimizer, its cache writers and redundant research entrypoints in Totality. Publish the independently installable OptimStream and keep research tools outside its minimal public interface.

Implementation status is tracked by actual source and test evidence; this sequence defines dependencies, not claims of completed integration. Standalone release gates are sections 1–4 of release acceptance; Totality integration is a subsequent compatibility milestone, not a prerequisite for standalone operation. Do not change Totality while completing the standalone design and implementation.


Anchored discovery now completes and scores sampled panels even when their measured rate exceeds the projected whole-file ceiling. A censored sample receipt alone cannot resolve whole-file feasibility; prior censored receipts remain reusable as censored historical evidence, while anchored exact reuse requires scored observations. Matched solver comparisons involving anchored search use the same complete-sample admission policy. The changed adaptive calibration and marginal-value scopes require fresh compatible trajectory evidence.

The simultaneous decision envelope now classifies strict whole-file savings as supported feasible, uncertain or infeasible. Uncertain audited nominees remain in the optimistic full-catalogue bound but cannot contribute to the feasible lower-bound set or receive execution approval. A smaller independently audited subset may qualify only when its utility loss against the full three-slot upper bound is within the calibrated resolution.

### Full-file calibration collection

Use `--measure-file <source> --full-file-reference-capture` to collect all-aligned-frame full-file truth under the frozen ordinary anchored scope, then `--measure-file <source> --full-file-reference <report.json>` to collect a fresh adaptive trajectory against that hidden truth. The observer never supplies reference outcomes to acquisition and skips same-source seed reuse. Assemble explicit source-disjoint `training`, `calibration`, and `validation` trajectory reports using `--assemble-full-file-calibration <manifest.json>`, with declared `axes`, `alpha` and a supplied `numericalError` bound. The existing validator recomputes the envelope and checks independent validation; only an available compatible receipt can be configured for live qualification. Incomplete reference trajectories remain incomplete.

Native HDR10 anchored discovery uses `hdr_vmaf_v1.1.8_3d0h` only for explicitly ranged, coherent 10-bit PQ/BT.2020 frames. It shares the sample, symmetric denoised scoring, cache, full-reference and output-verification implementations while retaining a separate metric/calibration scope. The profile-based standalone production route remains SDR-only. HDR selected execution requires authoritative calibrated anchored evidence; dynamic HDR, missing color/range evidence and unavailable native HDR model builds fail explicitly. Actual HDR runtime and held-out coverage must be established before promotion.

The terminal matched audit panel uses the same stage scheduler for cost-selected pairs. Mandatory prefix actions are dispatched together only when an observed compatible cost or explicitly labelled cold GPU-overlap estimate predicts a lower elapsed cost, and completed receipts are revealed together before another decision. Existing receipts are replayed first; exclusive CPU encode and operational budgets remain enforced. A configured but incompatible full-file calibration leaves discovery available with an explicit insufficient-calibration reason.

Concurrent tuning-time fidelity and qualification pairs share the singleton empirical information-value estimator. A physical-lane shortlist nominates pairs, then joint product-resampled residual outcomes determine information value against one frozen stage projection; actual numerical work is charged and bounded by the economic/operational budget. Pair cost census includes unpriced and omitted compatible lanes. Incompatible stage projections remain serial; cross-stage heterogeneous posterior combinations require a common projection before admission. Product resampling is uncalibrated; held-out trajectories must cover this scheduling revision.

The protocol-2 anchored discovery result is validated before serialization: source bytes/duration and identity, at most three distinct candidate coordinates, one measured set, compatible native metric evidence, whole-file savings arithmetic, explicit effort/availability reasons, regenerated-command binding, and authoritative calibrated selection receipt bindings. Additional diagnostic fields remain extensible. Unsupported or empty results explicitly state availability rather than inventing recommendations.

Full-file reference collection accepts an explicit, separate historical training corpus (`--reference-prior-sources` JSON array of local source keys; empty means target-only). The existing database fingerprints the ordered admitted observations, censored receipts and utility trajectories under a single read snapshot. Calibration and validation titles may not overlap this corpus. Reference replay binds the exact initial tuning evidence and cold/cache seed policy; live calibration requires the identical frozen prior corpus and compatible seed policy, while ordinary unqualified discovery continues to use compatible adaptive history. Changes during prior retrieval disable calibrated approval rather than silently mixing snapshots. Cache-based reference collection uses `--reference-seed-policy cache`; default cold collection does not reuse current-title measurement or refinement receipts.

The qualified cardinality decision now compares the simultaneous three-slot upper bound with each anchored audited subset's lower bound plus the declared numerical error. The smallest supported slot limit is returned only after full-file statistical adequacy and independent audit/output-plan gates succeed. The original measured-domain bounds and pre-reduction keys remain visible; without an admissible redundancy bound the original up-to-three set is preserved. This is a calibration-conditional statement, not deterministic optimality.

Mixed refinement/qualification pairs now use a single immutable measured model panel, prioritizing observed audit prefixes then nested fidelity then original tuning. Only exact action-baseline matches enter joint empirical pricing; the residual contracts remain stage-specific. Same-coordinate actions and unsupported resource combinations are excluded; other unpriced mixed pairs remain unresolved in the convergence census. Mixed pair costs persist separately. New-configuration probes can now share a dispatch with a measured refinement or qualification. The coordinator compares Gaussian/empirical product outcomes on one frozen panel, excludes unmeasured coordinates from pre-dispatch decisions, charges numerical and elapsed costs, and uses the existing probe admission and stage scheduler. Mixed timing receipts are separated by action kind and included in the whole-domain cost census. The independent-product model remains experimental until held-out qualification.

Full-file reference capture checkpoints each fully verified coordinate before continuing, under exact reference scope, source filesystem/content identity, frame count, coordinate, command and metric contract. Resume validates each receipt before reuse, without using hidden full-file truth as tuning evidence or transfer priors. The reference fingerprint is unchanged by checkpoint reuse. Live calibration also checks source content identity against reference-title splits, so copying a calibration title does not make it an independent evaluation title.

Policy-bound full-file reference reports carry a source-independent `fullFilePolicyScope` and a qualification scope binding the prior corpus and seed policy. `--install-full-file-calibration <manifest.json>` assembles the explicitly assigned independent titles, revalidates held-out coverage and the frozen prior corpus, then activates the immutable receipt in the existing observation database. Ordinary anchored discovery resolves the active compatible receipt automatically; incompatible seed or prior context remains unqualified. Manual installation remains an explicit research/host action. Alternatively, register a frozen source-key roster with `--register-full-file-calibration-plan <manifest.json|->` before collecting trajectories. The manifest fixes `policyScope`, `priorEvidence`, `seedPolicy`, `axes`, `alpha`, `numericalError`, and the disjoint `training`, `calibration`, `validation` source-key arrays. The canonical database accepts only the first complete assigned trajectory; when all arrive, the existing qualification validator automatically assembles and activates a passing receipt. A failed complete holdout cannot be replaced by a more favorable rerun. A stale plan cannot overwrite a concurrent explicit activation. Successive explicitly registered cohorts retain immutable assignments and outcomes in the same database. A successor requires a terminal preceding cohort and fresh source keys; duplicate previously observed content is rejected. Each cohort's statistical guarantee is conditional on its own frozen design, not a guarantee over repeated policy selection. Previous unbound calibration versions cannot be installed; their sample observations remain reusable. The existing environment-file path remains an explicit override.

Ordinary verified staged encodes automatically persist sample-to-output discrepancies in the authoritative observation database under compatible metric, source-domain, timing and mux evidence. Additional output quality is measured on held-out windows, actual bytes are container bytes, and encode effort is actual elapsed encoding-stage time. Subsequent ordinary discovery widens model uncertainty from these empirical observations; reference trajectories remain frozen. These selected successful outcomes are not an independent calibration population and do not establish simultaneous coverage. No separate campaign is required for staged encoding.

### Temporal-context qualification (open)

- **Identify the discrepancy first.** Use the same frame-accurate evaluation interval, color/geometry, filter/model configuration and pooling for isolated probes, context-preserving probes and continuous full-file encodes. Record decoded source hashes and match frame indices and timestamps across arms. With encoded center frames fixed, vary only denoiser history and VMAF history separately, and pool only the scored center frames. Then vary encoder history with scoring fixed; record keyframe/GOP position, rate-control state, lookahead and filter initialization. Guard frames are context, not scored evidence.
- **Measure the learning signal.** Record paired signed quality and byte/effort discrepancies for complete compatible outcomes, whether accepted or rejected. Preserve the outcome and which axes are actually measured. A rejection can inform prediction error and cost, never supply a selection approval, independent calibration label, or an accepted output. Aborted, unaligned or incomplete axes must not masquerade as complete observations.
- **Price the existing actions.** Compare alternative placements and frame-aligned context extensions through the existing nested-fidelity and acquisition paths. Condition discrepancies on observed context and encoder characteristics, key observations by the exact parent-to-child panel transition, and use expected decision-uncertainty reduction per incremental measured wall second, including decoding, filtering, scoring and I/O. Unpriced or unresolved actions do not establish convergence. No fixed lead-in, title-specific preset or user calibration is required.
- **Qualify before promotion.** Freeze training and held-out titles separately. Compare existing and experimental solvers on identical source, metric, mux-accounting, budget and device contracts, with independent full-file reference evidence hidden from tuning. Compare cold and identical frozen-prior/cache lanes separately and reverse run order. Measure quality, savings, feasibility errors, stopping, retained evidence and elapsed work; validate the source-only workflow without weakening the existing quality/size/stream/decode gates. No production default changes until this evidence supports them.
