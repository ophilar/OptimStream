# OptimStream qualification review

## Latest matched Transparent validation: December 21, 2026

The search cap was increased to **600 seconds per arm** and a matched Transparent-tier comparison was completed for all four pinned titles. Each title used one frozen sampling plan, equal baseline/current arms, cold and warm lanes, and the same source identity. A longer cap produced more candidate and audit evidence, but every arm remained `incomplete` and stopped on `measurement-deadline`; no stopping rule is promoted and no convergence certificate exists.

**Operational acceptance rule:** a measurement deadline is an acceptable terminal search reason when the report carries an independently audited, receipt-valid staging recommendation. It does not certify convergence. Provisional, incomplete, or technically verified-but-quality-inconclusive results remain non-release evidence and must not be executed or published as successful outputs.

| Title | Baseline cold | Current cold | Current warm | Baseline warm |
|---|---|---|---|---|
| Harlock | 42 measurements, 0 recs; insufficient validation | 31, 0; insufficient validation | 50, 2; audited staging recommendation | 90, 0; insufficient validation |
| Babylon-5 | 30, 3; sample-relative recommendation | 27, 0; insufficient validation | 39, 0; insufficient validation | 55, 3; sample-relative recommendation |
| Lower-Decks | 24, 3; sample-relative recommendation | 15, 3; audited staging recommendation | 22, 3; audited staging recommendation | 48, 3; adaptively audited relative recommendation |
| Kings-Speech | 25, 3; sample-relative recommendation | 26, 1; audited staging recommendation | 39, 1; audited staging recommendation | 46, 3; sample-relative recommendation |

These results are exploration evidence, not proof that the revised solver dominates the baseline. They do show that the 600-second cap exposes materially different candidate sets across arms; recommendation counts and measured coordinates are not stable enough to justify stopping-rule promotion. Size and encode time remain continuous measured axes; no calibration cohort, learned band, or new hardcoded threshold was introduced.

#### Equal-measurement prefix check

Using only retained measurement order, each cold pair was truncated to the smaller arm's count. The table reports the best raw VMAF mean/P5 and smallest measured output bytes in that equal prefix; these are exploratory raw observations, not independently audited recommendations.

| Title | Equal probes | Baseline max mean / P5 | Current max mean / P5 | Baseline min bytes | Current min bytes |
|---|---:|---:|---:|---:|---:|
| Harlock | 31 | 99.3003 / 98.0800 | 98.3772 / 97.1887 | 16,510 | 21,747 |
| Babylon-5 | 27 | 99.7537 / 98.9595 | 99.2569 / 97.0085 | 48,705 | 85,890 |
| Lower-Decks | 15 | 99.7563 / 98.8250 | 99.9468 / 99.6630 | 95,727 | 82,912 |
| Kings-Speech | 25 | 99.0978 / 97.6439 | 99.4164 / 98.2723 | 59,046 | 85,357 |

The current arm is better on the raw quality prefix for Lower Decks and King's Speech, while baseline is better for Harlock and Babylon 5. This is mixed evidence, not dominance; it reinforces that stopping promotion and release claims require more than the current four-title corpus.

**Terminology and tier contract.** An arm is a baseline/current implementation lane with a cold/warm cache pass; it is not a quality tier. The production anchored search measures one shared evidence set and derives Transparent, Balanced, and Maximum Savings as tier views. The later profile-specific Babylon 5 runs were bounded admission experiments only; they are not three production searches and are not evidence that tiers require separate encodes.

### Reserve starvation correction

The retained Babylon 5 diagnostics showed why some long runs made little search progress: current warm spent about 223 seconds on completed probes while reserving about 369 seconds for speculative finalist replacements. The reserve planner now reserves current finalist-panel work during discovery and defers omitted-replacement catch-up until a finalist panel has actually completed. This remains fail-closed—unqualified or incomplete finalists still cannot publish—but prevents speculative replacements from consuming the exploration budget.

A bounded post-fix current-arm check reached **four measured probes** by the 120-second search deadline; the earlier matched baseline arm reached two in a comparable wall interval. It still ended incomplete and spent roughly 40 seconds in result assembly, so this is a throughput signal, not a convergence or release result. No further long matrix was started.

The post-deadline path now refuses to start a new finalist panel after the total deadline has expired. It returns the explicit incomplete result instead of doing additional audit work that cannot qualify a release candidate. A regression test covers both the live and expired deadline cases.

Stopping activation is now opt-in throughout the objective, engine, and policy layers: an omitted `activateStopping` value remains shadow-only. Tests that intentionally exercise a stopping rule set it to `true`; ordinary discovery continues to report economic and convergence evidence without terminating on it.

Every anchored discovery report now exposes its terminal `stopReason` at the public top level. Older receipts remain readable through the existing `catalogueCoverage.stop` field, but new reports no longer require consumers to traverse diagnostic data to distinguish a deadline, catalogue exhaustion, economic shadow result, or unresolved continuation.

Tier choices with no compatible encode-time measurement now carry `estimatedEncodingSecondsUnavailableReason` instead of silently omitting the effort axis.

Convergence diagnostics now also record `anchoredHypervolumeGain`, the change from the prior decision's anchored hypervolume on the same normalized reference scale. The first decision is explicitly null; this is diagnostic only and does not activate stopping.

Independent finalist admission now applies the existing tier quality gate before relative ranking. A single poor finalist therefore cannot establish its own reference and survive merely because the panel contains no better candidate; it is rejected or the tier remains unavailable.

Implicit lookahead tolerance was removed as well. The solver no longer derives a probe-cost fraction as a hidden numerical/materiality threshold; refinement requires an explicit research option and otherwise remains observational.

Regression evidence after the driver changes is green: Vitest reports **362 passed / 8 skipped**, and the host-permission benchmark/protocol suite reports **309 passed / 9 skipped / 0 failed**.

### Balanced-tier follow-up: Babylon 5

The same matched 600-second protocol was run with the configured `balanced` profile. Baseline cold/warm produced 24/50 measurements and three sample-relative recommendations in each lane; current cold/warm produced 12/21 measurements and no recommendations. All four reports still exposed `transparent`, `balanced`, and `maximum_savings` slots, each explicitly marked `measurement_incomplete`. This validates abstention for an incomplete shared search, but does not qualify any tier or demonstrate current-over-baseline superiority.

## Earlier post-admission validation: December 21, 2026

The revised admission path was rerun in a matched **16-arm matrix**: four pinned titles, cold and warm lanes, and baseline/current arms under equal 180-second search budgets. The current arm emitted no invalid quality recommendation. Babylon 5 abstained because no candidate passed the configured quality gate; the other current arms emitted one or two admissible staging recommendations. Every arm stopped on a deadline, insufficient validation, or a recycled-reserve boundary. None established convergence.

| Title | Current cold | Current warm | Interpretation |
|---|---|---|---|
| Babylon 5 | 4 measured, 0 recommendations | 6 measured, 0 recommendations | Correct abstention; no admissible finalist was established |
| Harlock | 8 measured, 1 recommendation | 14 measured, 1 recommendation | Admissible staging result; both runs stopped on the measurement deadline |
| The King's Speech | 6 measured, 1 recommendation | 10 measured, 2 recommendations | Admissible staging results; both runs stopped on the measurement deadline |
| Lower Decks | 3 measured, 1 recommendation | 6 measured, 2 recommendations | Admissible staging results; cold stopped at a recycled-reserve boundary, warm at the deadline |

The matrix is an exploration comparison, not a convergence certificate. Size and encode time remain continuous measured axes; no calibration cohort, learned band, or new hardcoded threshold was added. Stopping rules remain shadow-only.

Regression evidence is green: Vitest reports **362 passed / 8 skipped**, and the complete benchmark/protocol suite reports **309 passed / 9 skipped / 0 failed** on the host. The two restricted-environment failures from the sandbox rerun (hardlink creation and PowerShell authorization) both pass when executed on the host.

### Nine-phase implementation audit

This is an implementation and qualification audit, not a release claim.

| Phase | Current evidence | Status / unresolved blocker |
|---|---|---|
| 1. Single admission and ranking policy | `MeasuredOptimizationPolicy.meetsConfiguredQualityGate`, finalist admission, replay and output activation use the same configured quality authority. | Implemented; independent B5 gate regression now passes. |
| 2. Outcome topology | `OptimizationOutcomeResolution` keeps VMAF topology separate; size/time remain continuous unless an explicit research policy is supplied. | Implemented; no calibration or new defaults. |
| 3. Joint posterior uncertainty | Joint mean/P5/rate/effort forecasts, explicit-axis covariance input (`estimateJointOutcomeCovariance`), residual provenance and posterior diagnostics are retained. | Implemented as replay/shadow by default, with explicit acquisition-mode steering; empirical title-level validation of all four axes remains incomplete. |
| 4. Exploration | Local monotonicity/feasibility-boundary candidates, neglected-region checks and cost-aware acquisition are present. | Implemented; matched longer-run improvement is not yet demonstrated. |
| 5. Tier-aware frontier selection | Anchored raw/meaningful hypervolume, quality anchor protection, bounded finalist selection, and same-search tier views are implemented. | Implemented; current deadline-limited matrix remains incomplete for all three tier outcomes, so frontier superiority is unproven. |
| 6. Independent audits and output verification | Disjoint finalist/output panels, retained receipts, stream/decode checks and configured output admission are exercised. | Technically implemented; Harlock/Lower Decks/King's Speech matched-quality reviews remain incomplete. |
| 7. Convergence and stopping | Hypervolume bounds, stability/regret diagnostics and economic stop receipts are recorded. | Shadow-only; every matched arm stopped on deadline, incomplete evidence, or reserve boundary. |
| 8. Matched exploration qualification | Four-title, cold/warm, current/baseline Transparent matrix completed under equal 600-second budgets; prior 180-second matrix retained below. | Evidence exists, but no better/equivalent Transparent result or convergence certificate was demonstrated. |
| 9. Release qualification | Independent staging receipts exist for three titles; GPU capability paths are exercised. | Blocked by B5 rejection, unresolved HDR, packaging/licensing, reproducible-build and Totality integration qualification. |

### Joint-payoff replay math (shadow)

The design's joint payoff is implemented as a deterministic replay primitive, exposed through `--replay-joint-payoff`. It draws the mean, pooled P5, source-normalized rate and optional encode-effort outcomes from one correlated posterior draw, applies the same-draw materiality policy, recomputes the anchored recommendation hypervolume, and optionally divides the expected gain by one supplied measured action cost. The replay reports raw and meaningful expected gain, feasibility, approximation gap and observed regret when retained outcomes are supplied. It is explicitly marked `statisticalCoverage:false` and `optimalityCertified:false`; it never authorizes stopping. Live acquisition remains marginal by default. An explicit research-only `--joint-payoff-mode acquisition` opt-in now ranks probes with that same joint payoff using explicit Monte Carlo integration (low-order quadrature remains replay-compatible only), while retaining the existing admission, audit and deadline controls; promotion still requires matched retained traces and longer held-out continuations at equal budgets.

The payoff evaluator treats normalized VMAF draws outside `[0,1]` as infeasible rather than clamping them into the domain. Directed material improvement is also distinct from symmetric neighborhood distance: a larger output or slower encode can be materially different without being counted as an improvement. These guards preserve the meaning of the expected payoff without adding product thresholds. Quality-discovery decisions now emit the same shadow replay payload as replacement decisions, so a run that has not yet reached replacement search can still be compared mathematically without changing its active policy.

A bounded synthetic-media smoke subsequently emitted three quality-discovery joint-payoff checkpoints and replayed them through the CLI. The replay reported mean expected joint raw gain `0.1577` versus marginal approximation gain `0`, with feasibility probabilities between `0.7222` and `0.8333`. This is an end-to-end math/trace check only: it is not title evidence, has no observed regret, and remains `statisticalCoverage:false` / `optimalityCertified:false`.

A bounded warm Harlock trace then emitted one real quality-discovery checkpoint. Its same-draw replay estimated joint raw gain `0.08066` versus marginal gain `0.01522` (gap `0.06544`), at `0.00669` expected gain per second and `0.2083` feasible-draw probability. Trace handling now joins a later exact probe result to its shadow checkpoint as an observed outcome, allowing realized gain/regret to be computed without fabricating a counterfactual. The candidate was not subsequently measured in that bounded run, so observed regret and recommendation stability remain unavailable; this is real-source acquisition evidence, not release qualification.

The explicit acquisition-mode Harlock smoke used the same 120-second operational budget and 1,024 deterministic Monte Carlo draws. It emitted one checkpoint with mode `acquisition`, joint expected raw gain `0.44430`, standard error `0.00259`, feasible probability `0.98340`, and cost `11.6318` seconds. The matched marginal 120-second trace measured seven candidates; the joint-steered trace measured six, and both correctly returned no recommendation because finalist evidence was incomplete. This verifies steering and receipt binding, not superiority; the mode remains research-only until matched decision utility and regret are demonstrated.

The same opt-in smoke was run on the other three pinned titles under equal 120-second budgets. Babylon 5 measured 4 candidates with no recommendation, Lower Decks measured 2 with no recommendation, and King's Speech measured 4 with one recommendation; none reached the covariance/frontier state needed to emit a joint checkpoint. Their marginal controls measured 4, 1 and 4 candidates respectively. These runs confirm explicit mode compatibility and correct abstention, but only Harlock provides a live joint-steering observation; no matched superiority claim follows.

A follow-up synthetic smoke exercised that join with 11 shadow checkpoints and 11 observed outcomes; matched rows contained realized raw gains after the VMAF 0–100 to normalized 0–1 conversion. This validates the observation path only and supplies no title-level regret comparison.

The numerical-integration audit found that low-order Gaussian quadrature is not itself an accuracy certificate when feasibility/materiality are discontinuous. On a fixed correlated three-axis replay fixture, order-3 and order-5 rules produced raw gains `0.18366` and `0.15170`; deterministic Monte Carlo with `65,536` joint draws produced `0.16471` with reported standard error `0.00084`. The evaluator now supports explicit Monte Carlo draws with deterministic seeds and exposes the sampling error, while retaining the old quadrature modes for compatible replay. This is a numerical-sensitivity diagnostic, not a calibrated bound or live acquisition authority.

The objective policy can select that integration method explicitly for a research shadow (`jointPayoffIntegration`); Monte Carlo requires an explicit positive sample count. The default remains marginal acquisition, while the explicit acquisition mode is opt-in. Stopping behavior remains untouched and shadow-only.

The first real Harlock run through that policy used 1,024 deterministic Monte Carlo draws. It measured seven candidates in 120 seconds and emitted one shadow plus its exact observed probe join. The shadow estimated raw joint gain `0.12788` versus the active marginal approximation `0.02669`, feasible probability `0.29297`, and Monte Carlo standard error `0.00631`; the run still stopped at `measurement-deadline` with `optimalityCertified:false`. Replay now preserves the checkpoint's frozen source-rate scale (rather than defaulting it to `1`), reproducing the same estimate. The observed candidate was not a supported positive-savings outcome under the frozen whole-file projection, so no realized-gain or regret claim is made.

A matched 120-second Babylon 5 run with the same integration settings measured four candidates and emitted no joint shadow because the measured covariance/frontier was not yet eligible. It stopped at the same operational deadline. This is an explicit missing-evidence result, not a zero-payoff or convergence result.

Lower Decks under the same nominal 120-second command was operationally split by its reserved finalist budget: tuning ended after about 60 seconds with one measured candidate and no eligible joint shadow. It likewise stopped at a deadline. This confirms that nominal wall-clock equality is not enough for matched acquisition comparisons; the usable tuning budget and reserve must be reported separately.

King's Speech used the full 120-second tuning window, measured four candidates, and emitted no eligible joint shadow before its deadline stop. Across these three titles, only Harlock reached the covariance/frontier state needed for a shadow within the short budget; that is evidence about admission coverage, not title-independent convergence.

A 300-second Babylon 5 continuation with the same 1,024-draw policy measured seven candidates and emitted two joint shadows. Their expected gains were `0.12649` (SE `0.00555`) and `0.18221` (SE `0.00566`), versus marginal approximations `0.03251` and `0.05494`; the replay mean gap was `0.11062`. One observed join was invalid/infeasible under the whole-file projection and the other was unobserved, so there is still no regret oracle. The run stopped at the measurement deadline, not convergence.

Replaying those same frozen checkpoints with order-3 Gaussian quadrature instead of Monte Carlo changed the mean expected gain from `0.15938` (4,096-draw Monte Carlo) to `0.26072`. This is why the quadrature result is retained only as a compatibility comparator; it is not treated as a numerical guarantee for discontinuous feasibility/materiality payoffs.

The replicated replay (four independent deterministic seeds, 2,048 draws each) gave mean expected gain `0.15989`, with between-replicate standard errors `0.00154` and `0.00185` for the two checkpoints. This narrows numerical sampling uncertainty but does not provide statistical coverage, regret, or convergence authority.

A fresh 300-second Harlock `--parallel-search` run measured eight candidates and emitted two joint shadows plus two observed joins, but the scheduler dispatched no concurrent batch. Therefore it still supplied no same-decision alternative and no regret oracle; its terminal reason remained `measurement-deadline` with a reserved finalist budget.

The scheduler admission was corrected so `--parallel-search` keeps score capacity one by default and an explicit `--parallel-scoring` opts into the verified two-score capacity. The explicit-capacity Harlock rerun still emitted no batch because compatible batch pricing was missing; it recorded that unresolved reason rather than manufacturing concurrency or regret.

A 300-second warm Harlock trace produced **13 shadow and 13 observed** joint checkpoints. Replay showed mean expected joint gain `0.13` versus marginal gain `0.01`; matched rows include realized gains (for example, expected/realized `0.3395/0.4430`, `0.1380/0.4168`, and `0.3846/0.3812`). These are first real observed-payoff diagnostics, not a regret oracle: no unchosen alternatives were observed at the same decision states, and the run still stopped operationally.

Replay now derives oracle gain and regret only when alternatives are members of the same observed concurrent batch. It does not compare sequential candidates with different baselines or infer unmeasured alternatives.

### Independent full-file verification

Babylon 5's extended discovery run did reach an audited staging recommendation (99 measurements and 3/3 independent audit blocks), but its independent full-file output was not admissible. The output was **3,984,376,678 bytes** with valid decode and retained streams (one audio, three subtitles), yet its full-file VMAF was mean **94.1114** and P5 **85.6106**. P5 is below the existing `balanced` quality gate used by this selection. The corrected activation path now resolves the metric contract from either the full quality result or its matched-audit receipt, applies that same configured gate to independent output evidence, and emitted a terminal **`no-verified-output`** result with no published output. This is a quality-admission correction, not a new threshold or calibration step; Babylon 5 has no release-valid recommendation from this run.

The current Harlock cold selection was independently encoded and verified. The output was **214,701,878 bytes**, saving **68,363,015 bytes** from the pinned source. Full output quality used VMAF v1.0.16 3D0h over 2,160 frames: mean **96.1087**, P5 **93.7624**, and CAMBI **2.0675**. One audio stream and one subtitle stream were retained; stream and decode checks completed successfully and the source was not overwritten. The matched-finalist quality review remains **inconclusive**, so this is staging evidence rather than release approval.

The current Lower Decks cold selection was also independently encoded and verified. The output was **2,812,806,330 bytes**, saving **5,429,603,161 bytes** from the pinned source. Full output quality over 2,160 frames was mean **98.7232**, P5 **97.0462**, and CAMBI **0.1781**. Two audio streams and seven subtitle streams were retained; stream, decode, and retained-packet checks completed successfully. Its matched-finalist review is not a release certificate: mean differences were low-priority, while P5 differences require scene inspection.

The current King’s Speech cold selection was independently encoded and verified. The output was **5,668,120,284 bytes**, saving **576,264,109 bytes** from the pinned source. Full output quality over 2,250 frames was mean **95.0830**, P5 **92.4493**, and CAMBI **0.8907**. Three audio streams and one subtitle stream were retained; stream, decode, and retained-packet checks completed successfully. Its matched-finalist mean/P5 review remains **inconclusive**, so it is staging evidence rather than release approval.

## Latest matched validation: December 18, 2026

The matched rerun returned **16/16 discovery reports**: four titles, cold and warm, across baseline `d71400b` and revised `f70cabd`. The 180-second search budget, pinned source and measured sampling geometry were matched; each revision used its own cache. The older baseline did not emit an ordered catalogue digest, so ordered catalogue parity is unverified. All 16 reported `measurement-deadline`, not convergence. Staging receipts increased **6 → 17** overall and **0 → 9** on warm runs. Receipts authorize staged verification, not publication. No new full-file result was produced by this matrix.

| Title | Revision | Cache | Solver s | Tuning rows / exact hits | Audit saved / reused | Receipts | Recommendation VMAF mean / P5 | CAMBI | Projected savings |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| Babylon-5 | baseline | cold | 136.7 | 3 / 0 | 9 / 0 | 1 | 90.34 / 87.36 | 10.53 | 68.80% |
| Babylon-5 | baseline | warm | 180.0 | 9 / 3 | 9 / 6 | 0 | 95.95 / 92.55 | 12.34 | 9.02% |
| Babylon-5 | current | cold | 162.4 | 4 / 0 | 12 / 0 | 2 | 90.34 / 87.36 | 10.53 | 68.80% |
| Babylon-5 | current | warm | 173.8 | 9 / 4 | 12 / 12 | 3 | 93.19 / 91.21 | 9.85 | 36.69% |
| Harlock | baseline | cold | 184.6 | 15 / 0 | 0 / 0 | 0 | — / — | — | — |
| Harlock | baseline | warm | 193.1 | 32 / 15 | 0 / 0 | 0 | — / — | — | — |
| Harlock | current | cold | 185.9 | 15 / 0 | 0 / 0 | 0 | — / — | — | — |
| Harlock | current | warm | 182.2 | 31 / 15 | 0 / 0 | 0 | — / — | — | — |
| Kings-Speech | baseline | cold | 178.1 | 5 / 0 | 9 / 0 | 3 | 94.37 / 93.00 | 1.27 | 7.37% |
| Kings-Speech | baseline | warm | 178.1 | 10 / 5 | 9 / 3 | 0 | 94.87 / 92.92 | 1.28 | 4.43% |
| Kings-Speech | current | cold | 179.2 | 5 / 0 | 9 / 0 | 3 | 94.37 / 93.00 | 1.27 | 7.37% |
| Kings-Speech | current | warm | 145.1 | 9 / 5 | 6 / 6 | 3 | 94.87 / 92.92 | 1.28 | 4.43% |
| Lower-Decks | baseline | cold | 136.0 | 3 / 0 | 9 / 0 | 2 | 97.99 / 94.53 | 0.67 | 58.78% |
| Lower-Decks | baseline | warm | 112.0 | 5 / 3 | 6 / 6 | 0 | 97.99 / 94.53 | 0.67 | 58.78% |
| Lower-Decks | current | cold | 168.3 | 4 / 0 | 12 / 0 | 3 | 97.99 / 94.53 | 0.67 | 58.78% |
| Lower-Decks | current | warm | 159.3 | 8 / 4 | 9 / 9 | 3 | 98.01 / 96.06 | 0.09 | 57.83% |

Quality and savings refer to the first reported recommendation, not necessarily the highest-quality candidate or a staged selection. VMAF uses the stratified denoised recommendation metric, not the pooled diagnostic. CAMBI is the first recommendation's reported CAMBI, not a full-file result. Solver elapsed excludes the entire run's preflight and teardown.

### Harlock attachment repair: separate cold follow-up

Local revision `0105f1c` accounted for 412,452 bytes of retained attachment data. With the same frozen sampling plan, the cold follow-up measured 10 tuning settings, saved 15 independent audit blocks and produced **3 staging receipts**, versus zero in the matrix. Its highest-quality staged candidate, NVENC AV1 10-bit P5 CQ31.5, scored **93.45 mean / 89.15 P5**, with **38.72% projected savings**. It reached the measurement deadline. At 19:36 Israel the separate warm follow-up did not start (3.19 GiB available RAM, below the 8 GiB admission floor).

The matched run took about 48 minutes. Peak process-tree working set was 1.33 GiB; peak private commit was 1.53 GiB. Sampled CPU time was 2,132 s for FFmpeg scoring, 1,121 s for other FFmpeg work and 230 s for Node. NVIDIA and Intel encoders were exercised; GPU utilization was not measured.

**Release stays on hold.** Verify staged outputs independently for actual container savings, complete decode, stream and attachment preservation, and the agreed quality contract. The matrix establishes staging behavior, not full-file acceptance or a calibrated convergence claim.

## Four-run Harlock follow-up on 0105f1c

Three of four planned recommendation-only runs returned valid reports. Both pairs used the same source, catalogue, measurement and audit scopes, frozen sampling geometry, and 180-second search budget. Cold caches were isolated and did not reuse measurements. Each warm case used its own pair's cache. All three finished reports confirmed the unchanged source and accounted for 412,452 retained attachment bytes.

| Run | Wall s | Tuning rows / exact hits | Audit saved / reused | Staging receipts | Stratified denoised VMAF mean / P5 | CAMBI | Projected savings | Stop |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| pair-a-cold | 189.2 | 8 / 0 | 13 / 0 | 0 | 94.74 / 92.44 | 1.77 | 43.52% | measurement-deadline |
| pair-a-warm | 158.1 | 15 / 8 | 9 / 6 | 3 | 93.45 / 89.15 | 1.67 | 38.72% | measurement-deadline |
| pair-b-cold | 184.2 | 9 / 0 | 15 / 0 | 3 | 93.45 / 89.15 | 1.67 | 38.72% | measurement-deadline |
| pair-b-warm | — | — | — | — | — | — | — | Low-memory watchdog; empty report |

The table shows each report's first recommendation. Pair A cold's 43.52% projection did not receive a staging receipt. Pair A warm and Pair B cold both staged NVENC AV1 10-bit P5 CQ31.5 at 93.45 / 89.15 and 38.72% projected savings. Six receipts across those runs do not imply six distinct settings. Every valid run reached its measurement deadline; none established search convergence or verified an encoded full-file output.

**Same setting, different panels.** Pair A cold's 92.44 P5 and Pair A warm's 89.15 P5 are both NVENC AV1 P5 CQ31.5 10-bit. The cold value represents the tuning sample; 2/3 finalist audit blocks finished by its deadline. The complete audit gave 89.15 P5 in both Pair A warm and Pair B cold. The weakest audit window began at 936.381 s (15:36.381), with 86.09 P5 over 24 frames. That repeatable result does not show nondeterministic encoding or establish full-file quality. The revised size projection (38.72% vs 43.52%) is also panel-dependent.

Pair B warm launched with 8.40 GiB available RAM and 10.75 GiB commit headroom, then the low-memory watchdog fired; no valid fourth result was available. Keep that attempt separate from the result set. To repeat the matched warm test, use a preserved cold-only cache or repeat the second pair in a fresh cache; do not treat the interrupted warm cache as untouched.


## Policy 80 audit reserve

Local commit `a082936` reserves independent audit time using completed compatible audit costs or measured per-window tuning cost when audit timings are unavailable. This corrects an estimate that can omit per-window launch overhead; it is not a statistical guarantee that a given audit fits. The Harlock control reserved about 65 seconds and completed only two of three blocks in the affected run. Quality admission rules are unchanged. The revised local validation harness separates RAM from commit-floor events and snapshots cold evidence before warming it. The first policy-80 Harlock admission check stopped before launch with 4.06 GiB RAM and 4.49 GiB commit headroom; comparison remains pending. The 20:52 Israel retry also stopped before launch: 2.40 GiB available RAM and 0.30 GiB commit headroom against the 8 GiB launch floor for each. After retired MT processes were cleaned up, the next preflight measured 4.42 GiB available RAM and 12.80 GiB commit headroom. RAM remained below the floor; no policy-80 run started.

## Historical review: earlier December 18 matrix

Release remains on hold. The December 18 matrix compared d71400b with ababf0d. Search policy 79 needs a new trial. Never reuse an earlier policy's execution approval.

## Evidence checked

The supplied report and local matrix report had identical SHA-256 digests. The discovery JSON files confirm 14 deadline stops, two baseline warm request failures and eight receipt entries. None of the six comparable pairs shared actual tuning geometry and measurement scope. A matching sampling plan key identifies the sampling contract. Separate cold stores drew different windows under that key.

| Title | Revised cold | Revised warm | Interpretation |
|---|---|---|---|
| Captain Harlock | 14 measurements | 29, including 14 exact hits | Neither run nominated a feasible set. Inspect retained bytes, projected rate, playback and quality eligibility before attributing this to validation time. |
| The King's Speech | 2 of 3 blocks | 3 of 3, two tuning-time audit actions | Requalify on an independent panel. The earlier warm result cannot establish independence. |
| Lower Decks | 2 receipts | 3 receipts | Two coordinates repeat. Both cold approval hashes changed after remeasurement. |
| Babylon 5 | 2 of 3 blocks | 2 of 3, seven exact hits | Neither run completed qualification. Inspect remaining block costs and contention. |

Both failed baseline requests report a pairOptions initialization error. Current code initializes it before the valuation reads it. Preserve the historical failures and identify any patched control by its own revision.

All eight output records were checked. Five verification deadlines occurred after quality scoring consumed 432–537 seconds of the shared 600-second allowance. Two cold selections failed their observation binding. Recomputing both cold and warm Lower Decks fingerprints showed only audit encoding duration changed in each repeated audit. The remaining output saved 79.85% but lost 0.2531 primary mean and 0.05059 primary P5. The pooled denoised scores improved. Keep the primary gate and the original. Neither a receipt nor measured savings authorizes publication.

## Implementation status and remaining fixes

1. **Approval identity and independence.** Policy 79 stores approved panels under the complete approval fingerprint. Ordinary discovery reserves separate finalist blocks and defers reading their outcomes until nomination freezes. Renew old approvals. Still verify cross-run exposure when earlier results affected selection, including overlapping windows and changes to the replacement pool. If exposure cannot be excluded, draw a fresh panel and record its lineage.
2. **Validation scheduling.** The revised reserve prices remaining blocks and preparation using measured timings and supported concurrency. Compare estimates with actual elapsed time under contention. Warm reserves can overestimate work because reserved outcomes remain hidden until nomination. If material, expose only compatible completion and timing metadata to scheduling. Keep scores unavailable to acquisition. Report missing prices and incomplete panels explicitly.
3. **Economic stopping.** Estimate changes in admissible utility per measured second for probes, context, fidelity, independent qualification and authorized verification. Include rejection, replacement and retaining the source in outcome estimates. Learn from matched historical transitions outside the reserved panel. Record coverage by action family and unresolved catalogue region. An unpriced decision-changing action blocks a convergence claim. Define the minimum worthwhile return in the policy and validate it against longer trajectories before enabling the claim.
4. **Quality comparisons.** Keep current publication gates during qualification. Centralize the comparison rules in the metric contract and use them in finalist and completed-output evaluation. Estimate mean and P5 uncertainty separately by resampling matched temporal blocks and recomputing pooled percentiles. Declare practical tolerances independently of uncertainty. Report regression, equivalence, improvement or inconclusive evidence with the threshold and provenance. Request more independent measurements for inconclusive comparisons where feasible. Test both sides of each boundary without rounding.
5. **Execution.** Separate encode and verification deadlines and stage diagnostics are available. Verify that a rejection persists against the exact output and contract, excludes that attempt and permits the next valid selection. Exercise exhausted alternatives and interrupted verification. A timeout must leave the decision incomplete.
6. **Optional certification.** Reuse the campaign registry, cohort assignment, trajectory collection and receipt installation. Add independent content identity across copies, resource scheduling, resumable collection and requalification on contract changes. Freeze policy before holdout evaluation. Check simultaneous bounds against every unresolved region in the declared domain on each certified run. Ordinary staging must remain available without a campaign.

## Qualification procedure

### Offline sample-to-full quality pilot

Before outcomes are visible, freeze one content group per title (different
copies or cuts of the same title stay in one group), its cohort, the selected
coordinates, the viewing/measurement policy and the quality floors. Collect
an ordinary discovery report with independent audit receipts. Then run
`node scripts/optimization-research.mjs --measure-file <source> --full-file-reference-capture <pilot.json>`.
The private pilot file contains `sourceKey`, `candidateKeys` from those receipts,
and a positive integer `timeoutSeconds` for the reference capture. The runner
uses the existing full-reference encoder and checkpoint store and processes
one coordinate at a time, even if a reference gets larger or scores worse.
It verifies frame coverage and streams and publishes no media.

Run `node scripts/optimization-research.mjs --evaluate-output-quality-shadow <cohort.json>`.
The cohort manifest has `training`, `calibration`, and untouched `validation`
arrays of `{ titleGroup, discovery, capture }`. The last two fields are report
paths relative to the manifest. Specify `floors` for `primaryMean`, `primaryP5`,
`denoisedMean`, and `denoisedP5`, and optionally `alpha` (default 0.05).
Each axis uses the same model and aggregation in both measurements. The
shadow fits scales only on training titles and calibrates the maximum
one-sided quality overstatement across the axes and measured settings for
each title. It reports joint coverage on untouched titles, a one-sided
Wilson lower bound and decisions relative to the predeclared floors.

A 95% split-conformal bound needs at least 19 calibration titles before
validation, and a pilot with few validation titles does not demonstrate
95% coverage. Content grouping here is declared, not certified by the
filesystem key. A bounded pilot is neither whole-catalogue evidence nor a
live calibration receipt. It cannot alter publication or activate a model.
The research bands of <0.5, 0.5–2 and ≥2 VMAF points prioritize review only.

The existing full-file campaign can also register an optional frozen
`outputQualityPolicy` with contract `calibrated-output-quality-v1`, the
discovery report’s `outputQualityBinding`, and four verification floors
in primary mean/P5, then denoised mean/P5 order. This is an output
acceptance policy, not a fixed floor on the recommendation frontier.
Installation requires the campaign’s independent content provenance,
complete held-out coverage, and a one-sided 95% lower confidence bound at
least as high as the target. At a 95% target, this requires at least 59
independent validation titles with no misses. The local filesystem-only
pilot does not qualify for installation.

When an exact-scope policy is installed, selected execution verifies all
aligned frames against the quality the audited sample supports. Matched
windows still establish frame and scoring alignment, but the fixed 0.05
numeric comparison is not a second gate. A missing, incompatible or
inconclusive measurement cannot authorize publication; actual size, stream
and decode requirements remain in force. Without an active policy,
ordinary audited execution retains its existing verification route.
Reported encode seconds use exact completed-output evidence where it
exists. A sample-encode rate is labeled separately and is not a full-file ETA.

### Matched discovery and output checks

1. Freeze the four sources, tools, device configuration, scoring model, timing mode and 180-second search budget. Use one predeclared sampling plan per title. Before either arm, run the following once per fresh destination using the same source plan. The seed tool reads only the sampling plan. It requires a new destination with an existing parent.

   ```powershell
   node scripts/seed-qualification-plan.mjs $sourceDatabase $samplingPlanKey $newProfile
   ```

   Bind both OptimStream data directory variables to the same new profile for that arm. Never point a qualification run at the live library cache. Compare the emitted plan digests. Verify actual tuning and ordered audit windows, inclusion probabilities, metric and measurement scopes, and the digest of ordered catalogue coordinates. Instrument an older comparison build to emit the same catalogue digest if absent. A count alone cannot establish parity.

2. Run cold then warm per arm, alternating arm order across titles. Use isolated stores and retain all 16 results, including failures. Compare against a named runnable control with the baseline initialization defect corrected, or explicitly keep the historical baseline failures as missing comparisons. Cold runs must have zero reused measurements. Check warm reuse against eligible exact observations. Record probe time, reserve, actual audit wall time, blocks, replacements, concurrent batches, outstanding actions and stop reason. A deadline can coexist with an audited selection. It cannot prove convergence.

3. For repeated Lower Decks coordinates, issue cold and warm approvals in the same profile. Validate both after warm discovery, including a case with different audit timings. Altering the command, source, metric, panel or approval must still fail. Test missing and changed tuning observations separately. Verify no reserved block is consulted before nominations freeze. Use new independent evidence if prior outcomes influenced the decision.

4. Run only current independently approved selections, each to a new output path. Protocol 2 encode-selection accepts optional integer encodeTimeoutSeconds and verificationTimeoutSeconds from 1 through 86400. Set both explicitly for reproducibility. Budget for quality, packet analysis, stream checks and full decode together and give the outer supervisor sufficient headroom. Test deliberate interruption at each stage and confirm no incomplete file is published. Staged bytes and completed matched scores are diagnostic only.

   Run the drivers from the current checkout. Keep the source-pin JSON private and outside the repository; entries contain `label`, absolute `sourcePath`, `bytes` and integer `modifiedMs`. For discovery include the absolute `samplingPlanDatabase` and `samplingPlanKey` for each source. The discovery driver uses the geometry-only seeder above for both arms before either acquires measurements; it records whether the reported geometry actually matches. Set `OPTIMSTREAM_MATRIX_INPUTS`, `OPTIMSTREAM_MATRIX_BASELINE` (baseline checkout) and `OPTIMSTREAM_MATRIX_OUTPUT` (new directory) to absolute paths. The staging driver requires the same inputs file, `OPTIMSTREAM_MATRIX_ROOT` (existing discovery directory), `OPTIMSTREAM_VERIFICATION_OUTPUT` (new directory), `OPTIMSTREAM_VERIFICATION_REPORT` (one current cold or warm report filename) and `OPTIMSTREAM_VERIFICATION_ORDINAL` (one-based receipt index). Run `node scripts/verify-matrix-outputs.mjs` for each approved selection explicitly; it never launches a batch of encodes. Choose a fresh output directory under an existing parent for every attempt. Originals and published library paths are not staging targets.

5. Require measured positive container savings, unchanged source, retained streams and metadata, full decode, range and grain checks, matched primary and denoised scores, independent output windows and successful publication checks. Report the primary and pooled comparisons separately at full precision. Record rejections and test the next independently qualified choice. Preserve originals throughout. Test a complete keep-original result separately from a run with insufficient evidence.

6. For convergence tests, use matched longer runs and replay withheld later observations to measure missed improvements and premature stops. Verify unsupported actions remain unpriced. Report economic stopping, statistical coverage and output acceptance independently. Certification additionally needs a frozen policy, independently authenticated disjoint title cohorts, complete reference trajectories, a numerical error bound, passing held-out coverage and current-run simultaneous bounds. The four-title comparison cannot supply that certificate.

### Supplemental 2 GiB capped native smoke (2026-12-18)

At local revision `a082936`, a Windows Job Object capped aggregate committed memory at 2,048 MiB for the native test runner and all children. The low-resolution SDR measurement and standalone protocol-2 discovery-deadline tests both passed in 45.7 s, peaking at 945.47 MiB of job commit; no scratch fixture remained. The host had 7,522 MiB available at launch and was not intentionally stressed. This validates those fixtures under a process-tree cap, not operation with only 2 GiB of host-wide memory available, full-size Harlock qualification, or a lower production launch floor.

### Policy 80 uncapped Harlock cold retest (2026-12-18)

One uncapped, recommendation-only protocol-2 run on local `a082936` / policy 80 completed with a valid measurement-deadline report in 187.485 s supervised (180.022 s reported search). The source was unchanged. The policy 79 pair-A cold scope matched source identity, FFmpeg version, hardware fingerprint, measurement version, catalogue digest, sampling key, exact tuning windows and finalist audit plan. Both runs reused zero measurements. Policy 80 saved 11 tuning and 16 audit observations versus 8 and 13; it nominated six candidates versus five. Final reserve was 65.779 s versus 64.971 s and actual validation took 58.763 s versus 64.716 s. Both finished 2/3 audit blocks and issued no staging approval. This single pair does not establish faster qualification or convergence.

The best tuning recommendation in both runs was NVENC AV1 10-bit P5 CQ31.5: denoised recommendation mean/P5 94.7421/92.4374, projected container savings 43.5212%. This is not independent full-output quality or actual savings. No full encode or publication was performed.

The job used no memory cap and recorded 845.58 MiB peak process-tree commit. Machine-wide monitoring started at 8.268 GiB available RAM and 14.884 GiB commit headroom; minimum sampled available RAM was 7.560 GiB. A prior attempt stopped before scoring under transient reported commit pressure. The completed run does not establish a minimum host-RAM requirement.


## Extended release checks: 540-second Harlock match and Lower Decks (2026-12-18)

The two cold Harlock runs matched source identity, FFmpeg, hardware fingerprint, measurement version and scope, ordered catalogue digest, exact tuning windows and finalist audit plan. They used isolated caches with zero exact tuning or audit hits and a 540-second search budget. The original was unchanged. Host load was not matched: available RAM at launch was 4.16 GiB for control and 8.44 GiB for revised. The control retained its original host guard (not triggered); the revised run had no fixed memory launch or abort threshold. Neither run had a per-job memory cap.

| Harlock build | Solver s / supervised s | Tuning saved / audit saved | Audit reserved / spent (s) | Completed blocks | Staging approvals | Peak job commit |
|---|---:|---:|---:|---:|---:|---:|
| 0105f1c, policy 79 | 540.036 / 548.797 | 26 / 17 | 93.043 / 92.748 | 2/3 | 0 | 894.47 MiB |
| a082936, policy 80 | 537.285 / 544.687 | 42 / 18 | 65.933 / 63.002 | 3/3 | 3 | 931.68 MiB |

Both reported measurement-deadline, not convergence. The revised first staged recommendation, NVENC AV1 10-bit P5 CQ28 with full-resolution multipass and lookahead 32, had denoised VMAF mean/P5 95.99/93.70, CAMBI 1.68, and projected savings 12.38%. Other staged tradeoffs were NVENC AV1 P5 CQ35.5 10-bit with lookahead off (91.63/86.97, CAMBI 1.62, 47.56% projected), and x265 medium CQ26 8-bit (86.60/81.89, CAMBI 2.90, 51.42% projected). The control first recommendation (94.74/92.44, 43.52% projected) was tuning-only, so it is not an audited quality or savings comparison. Harlock was not full-encoded or published.

Phase-event intervals account for 396.85 s scoring and 97.24 s sample encoding in the control, versus 427.11 s scoring and 78.60 s encoding in the revised run. These are approximate wall-time allocations, not CPU utilization or GPU profiling. The aborted revised attempt (separate evidence) hit the former host cutoff after 288.562 s at 2.89 GiB available RAM, despite 827.10 MiB job peak; no discovery result was issued. That cutoff was removed for the revised retry.

Lower Decks policy 80 cold discovery completed in 423.093 s supervised (360.029 s solver), with 13 saved tuning and 14 audit observations. It used 100.522 s of a 100.698 s audit reserve, finished 2/3 blocks, and issued zero approvals. Job commit peaked at 1551.51 MiB. The first tuning result was NVENC AV1 P5 CQ10 10-bit, denoised VMAF 99.63/97.45, CAMBI 0.35 and 5.45% projected savings; it was not qualified for a full encode. The failed initial scratch setup was corrected in this run.


### Lower Decks warm and full-output attempts

On policy 80 / a082936, warm discovery finished all three independent audit blocks and issued three staging approvals. It reused 13 tuning and 6 audit observations, reported 526.097 s solver time (529.516 s supervised), and used 104.093 s of a 118.226 s audit reserve. It still reported a measurement deadline, not convergence.

| Approved selection | Build at launch | Full container bytes (source: 8,242,409,491) | Savings | Primary mean / P5 delta | Denoised mean / P5 delta | Attempt wall s | Result |
|---|---|---:|---:|---|---|---:|---|
| NVENC HEVC P5 CQ1 10-bit, quarter-res multipass + AQ4 | a082936 | 2,879,434,863 | 65.07% | -0.2563 / +0.02715 | -0.2776 / -0.01569 | 214.719 | Matched primary mean rejection |
| NVENC AV1 P5 CQ22.5 10-bit, lookahead off | a082936 | 2,073,943,985 | 74.84% | -0.1132 / +0.05876 | +0.009541 / +0.2127 | 220.788 | Matched primary mean rejection |
| NVENC HEVC P5 CQ1 10-bit, lookahead off + AQ4 | ee93844 | 2,843,674,363 | 65.50% | -0.09278 / -0.4563 | -0.04328 / -0.5190 | 294.890 | Matched primary mean and P5 rejection |

Deltas compare the fully encoded output against its own approved finalist on the same 72 frames; they are not deltas against the original. The third attempt used the same policy-80 approval after the catalogue-diagnostics commit, not a new discovery. All three attempts stopped at matched primary quality with no verified output; full decode, retained-stream acceptance and independent-output quality were not reached. All three rejected staging files were absent after completion. Keep the original and hold release. For follow-up, investigate matched sample-to-full mean shifts without weakening the acceptance rule on these same results; candidate 2 is a useful paired case because both denoised measures improved while the primary mean fell.

## Corrected discovery matrix and independent-output queue (2026-12-19)

The corrected baseline/current matrix has 16 valid reports, all ending at `measurement-deadline`. None establishes economic convergence. Across all eight pairs, source identity, FFmpeg version, hardware fingerprint, measurement version and scope, tuning starts, audit windows, and 314,560 catalogue coordinates match. The current runs share an ordered catalogue digest. The baseline reports and retained logs do not supply that digest or the ordered replay seed, so exact catalogue order remains unverified; matching counts and scopes are not a substitute.

The current build produced 16 staging receipt entries. Exact receipt comparison gives **13 unique** selections: Babylon 5 cold #1 equals warm #2; Lower Decks cold #1 equals warm #1, and cold #2 equals warm #3. Each distinct receipt is verified once. The staging driver now allows 1,800 seconds for independent verification, up from 900; source admission and output checks are unchanged. The prior Harlock warm #1 attempt used 114.810 seconds to encode, then hit the 900-second quality-verification budget and finished without a staged output.

| Selection | Actual bytes / savings | Primary mean / P5 | Denoised mean / P5 | CAMBI | Wall time | Verdict |
|---|---:|---:|---:|---:|---:|---|
| Babylon 5 cold #1 (same receipt as warm #2) | 1,515,685,024 / 70.12% | 84.1513 / 73.8429 | 91.8228 / 84.1821 | 10.9051 | 644.359 s | Verified output; full decode and retained-stream checks passed, 1 audio and 3 subtitle streams. Independent quality measured on 2,160 held-out frames; observed quality review, not a release approval. |

The Harlock warm #1 retry is first; the other 11 remaining receipts are queued serially. Record actual bytes, integrity, retained streams and metadata, both quality score pairs, CAMBI, stage durations, and verdict from each terminal protocol report. A timeout does not imply quality rejection or convergence. No release approval or source replacement is implied. VMAFx CPU/CUDA parity remains a separate host check after the serial outputs.
### Harlock independent output results

All three warm receipts completed full decode and retained-stream verification, preserved one audio and one subtitle stream, and scored 2,160 held-out frames. The results are staged verification, not release approval.

| Receipt | Actual bytes / savings | Primary mean / P5 | Denoised mean / P5 | CAMBI | Wall time |
|---|---:|---:|---:|---:|---:|
| Harlock warm #1 | 147,967,006 / 47.73% | 94.0168 / 91.3603 | 95.0756 / 92.5273 | 2.0909 | 299.696 s |
| Harlock warm #2 | 71,291,838 / 74.81% | 48.2818 / 20.0432 | 50.7579 / 22.0210 | 1.6199 | 343.447 s |
| Harlock warm #3 | 111,028,011 / 60.78% | 90.7638 / 86.1685 | 92.1200 / 87.9494 | 2.0650 | 321.427 s |

#1 leads on measured quality. #2's poor absolute quality warrants excluding it from release consideration, despite successful technical verification. The independent primary review flagged P5 scene inspection for all three, and mean scene inspection for #2. Do not interpret the verify-output status as perceptual acceptance or reintroduce an unrelated fixed consistency threshold. The remaining serial queue continues under the same verification rules.
### King's Speech independent output results

Warm #1 completed technical verification in 1,421.904 s: 5,668,120,284 bytes, saving 576,264,109 bytes (9.23%). Full decode and retained-packet checks passed; 3 audio and 1 subtitle streams were retained. Primary VMAF mean/P5 were 95.0830/92.4493; denoised pooled mean/P5 were 96.1864/94.1641 (2,250 frames); CAMBI was 0.8907. The primary comparison remained in the inconclusive review bands. Encoding took 557.523 s, quality scoring 440.166 s, stream/decode 327.964 s and retained-packet verification 66.863 s. This is technical verification, not release approval.

### NVENC AV1 interoperability: Intel QSV (2026-12-19)

FFmpeg 9.1 used av1_qsv with D3D11 hardware surfaces on Intel UHD 770 (PCI 8086:4680, driver 32.0.101.7095, Intel oneVPL implementation 2.15); no software fallback. Software reference was libdav1d. Six completed av1_nvenc outputs (Harlock ×3, King's Speech ×2, Babylon 5 ×1; 8- and 10-bit) each contributed 120 decoded frames at the beginning, middle and late in the file. With original PTS retained (copyts, noaccurate_seek, explicit same-time frame selection, fps_mode passthrough), all 2,160 paired timestamps, durations and decoded-plane checksums matched. No non-increasing timestamp or QSV-only adjacent repeated frame was observed. Harlock and B5 had 41–42 ms gaps; King's Speech had 40 ms. The opening repeated images on King's Speech and B5 also occurred in software.

The default input accurate-seek comparison showed shifts in six of 15 windows before timestamp-preserving controls. In focused repeats of Harlock #3 and King's Speech #1 the same decoded images were offset by three frames in that test. Explicit source timestamps aligned every controlled window; these results isolate the comparison to the FFmpeg seek path and do not establish whether a particular player uses that path. Keep a separate target-player playback check for display pacing, dropped/late frames and A/V sync. FFmpeg null-output decoding cannot establish that layer. Nothing was re-encoded, published or substituted.

### Additional independent output results (12:19 Israel)

| Receipt | Actual bytes / savings | Primary mean / P5 | Denoised pooled mean / P5 | CAMBI | Wall time | Evidence |
|---|---:|---:|---:|---:|---:|---|
| King's Speech warm #2 | 5,795,424,545 / 7.19% | 90.2356 / 85.1064 | 95.7405 / 93.5731 | 8.1687 | 1,151.320 s | Full decode and retained-stream checks passed: 3 audio, 1 subtitle. 2,250 held-out frames. Primary review inconclusive. |
| Lower Decks warm #1 (same receipt as cold #1) | 2,812,806,330 / 65.87% | 98.7232 / 97.0462 | 98.5656 / 96.8046 | 0.1781 | 818.941 s | Full decode and retained-stream checks passed: 2 audio, 7 subtitles. 2,160 held-out frames. Primary P5 flagged for scene inspection. |

King's Speech #2 took 365.084 s encoding, 437.269 s quality scoring, 250.534 s stream/decode and 68.730 s retained-packet verification. Lower Decks #1 spent 175.668 s, 429.878 s, 139.225 s and 63.375 s respectively in the same stages. Technical verification now covers every title (7 of 13 distinct selections); Lower Decks warm #2 is running. This is not release approval.

### Lower Decks alternatives and Harlock playback feedback (12:47 Israel)

| Receipt | Actual bytes / savings | Primary mean / P5 | Denoised pooled mean / P5 | CAMBI | Wall time | Evidence |
|---|---:|---:|---:|---:|---:|---|
| Lower Decks warm #2 | 1,210,804,553 / 85.31% | 96.8353 / 94.2112 | 97.3001 / 95.2309 | 1.7393 | 821.894 s | Full decode and retained-stream checks passed: 2 audio, 7 subtitles; 2,160 held-out frames. Primary P5 review inconclusive. |
| Lower Decks warm #3 (same receipt as cold #2) | 2,834,010,765 / 65.62% | 95.9257 / 91.7020 | 98.3495 / 96.4658 | 4.1700 | 904.321 s | Full decode and retained-stream checks passed: 2 audio, 7 subtitles; 2,160 held-out frames. Primary P5 flagged for scene inspection. |

Lower Decks #2 encoding/scoring/full decode + stream checks/retained-packet stages: 197.420 / 459.779 / 96.024 / 59.279 s. For #3: 181.178 / 480.586 / 162.111 / 67.129 s. Nine of thirteen distinct selections have completed technical checks; Lower Decks cold #3 is running. No release approval implied.

Harlock playback A/B: the owner reported both the original A and NVENC AV1 candidate B looked very good, for the matched 18.6-second scene at 15:19.668. Both AV1 clips matched software on all 445 frames in the separate Intel QSV decoder comparison. The owner's visual result is for this scene; player, active decoder, and dropped-frame telemetry were not reported. The B scene's primary VMAF mean/P5 were 95.41/93.79; the deliberately low-quality C was 57.62/37.59.

### Objective audit and full-output trade-offs (12:50 Israel)

The design optimizes quality (denoised mean and P5), whole-file savings, and encoding effort, not savings alone. Source trace: `AnchoredReplacementOptimizationSolver.nextProbe` enables recommendation acquisition; `OptimStreamObjective` models encode effort separately from probe/qualification cost; `OptimStreamRecommendationSet` passes mean, P5, savings and compatible measured effort to the anchored set. It only uses that effort axis when the participating set has compatible evidence and a usable reference; timings invalidated by resource-context differences are not reused. Exact compatible completed output timing, where available, is disclosed separately from sample encode effort. All eight corrected current-build discovery reports explicitly list all four axes. None claims optimality. Focused recommendation tests for effort gain/missing effort and timing invalidation: 2 passed.

On disk, compare actual size savings, denoised pooled mean/P5 and **encode-only** elapsed time, not total validation wall time. Primary scores, CAMBI, scene review and technical checks above remain part of qualification. These are the observed trade-offs for completed staged outputs, not certified dominance or a final recommendation.

| Title / receipt | Denoised mean / P5 | Actual savings | Encode only |
|---|---:|---:|---:|
| Harlock warm #1 | 95.08 / 92.53 | 47.73% | 22.617 s |
| Harlock warm #2 | 50.76 / 22.02 | 74.81% | 36.683 s (quality too low for release) |
| Harlock warm #3 | 92.12 / 87.95 | 60.78% | 35.597 s |
| King's Speech warm #1 | 96.19 / 94.16 | 9.23% | 557.523 s |
| King's Speech warm #2 | 95.74 / 93.57 | 7.19% | 365.084 s |
| Lower Decks warm #1 | 98.57 / 96.80 | 65.87% | 175.668 s |
| Lower Decks warm #2 | 97.30 / 95.23 | 85.31% | 197.420 s |
| Lower Decks warm #3 | 98.35 / 96.47 | 65.62% | 181.178 s |
| Babylon 5 cold #1 | 91.82 / 84.18 | 70.12% | See staged receipt |

On Lower Decks, #1 is the better-quality, faster encode; #2 saves more disk while taking 21.752 s longer to encode and giving up 1.27 mean / 1.57 P5. #1 is nominally ahead of #3 on all four listed dimensions; the P5 review flags and uncertainty remain separate. This is why maximum savings is not a winner label.

### Recommendation cap and additional staged receipts (13:20 Israel)

The three-choice cap is per discovery request, not per title across multiple runs. All eight corrected current discovery responses passed the native protocol validator (2–3 returned recommendations each, some provisional; 0–3 independently audited staging receipts). Adding a fourth recommendation to each of the six three-choice reports was rejected as invalid cardinality. Two focused selector tests passed. Lower Decks' fourth unique output, below, came from combining separate cold and warm validations; it is not a fourth recommendation in either response.

| Receipt | Actual bytes / savings | Primary mean / P5 | Denoised pooled mean / P5 | CAMBI | Encode / verification wall | Evidence |
|---|---:|---:|---:|---:|---:|---|
| Lower Decks cold #3 | 1,248,339,905 / 84.85% | 91.58 / 87.17 | 96.99 / 94.73 | 9.5141 | 197.857 / 858.218 s | Full decode and retained streams passed: 2 audio, 7 subtitles. Primary P5 review inconclusive. |
| Babylon 5 warm #1 | 2,841,776,150 / 43.98% | 92.73 / 84.36 | 94.25 / 87.91 | 1.9380 | 181.123 / 887.077 s | Full decode and retained streams passed: 1 audio, 3 subtitles. Primary review inconclusive. |

Lower Decks cold #3 took 510.329 s to score, 79.854 s to verify stream/decode and 59.175 s for retained packets. Babylon 5 warm #1 took 381.780 s, 276.020 s and 34.621 s respectively. Eleven of thirteen distinct staged outputs have technically verified; Babylon 5 warm #3 is running. No release decision follows from these checks alone.

### Terminal staged-output validation (13:36 Israel, 2026-12-19)

The serial queue finished. All 13 distinct configurations across the four titles passed technical staged-output checks (16 receipts before exact deduplication). Final retries did not time out. Discovery remains 16/16 valid deadline stops, not economic convergence. Exact ordered baseline catalogue parity is still unverified. Technical verification is distinct from perceptual acceptance or publication authorization.

| Receipt | Actual bytes / savings | Primary mean / P5 | Denoised pooled mean / P5 | CAMBI | Encode / total wall | Evidence |
|---|---:|---:|---:|---:|---:|---:|---|
| Babylon 5 warm #3 | 397,131,323 / 92.17% | 55.04 / 41.25 | 58.53 / 45.31 | 2.5465 | 184.876 / 731.100 s | Full decode and streams passed (1 audio, 3 subtitles); both primary measures flagged for scene review. Too low in absolute quality to consider for release. |
| Babylon 5 cold #2 | 1,502,590,551 / 70.38% | 89.74 / 79.81 | 91.89 / 84.14 | 2.3357 | 222.209 / 919.134 s | Full decode and streams passed (1 audio, 3 subtitles); primary P5 review inconclusive. |

Both used 2,160 held-out frames. Babylon 5 warm #3 scoring, stream/decode and retained comparison took 410.306, 101.359 and 27.780 s. Cold #2 took 425.530, 227.689 and 32.335 s respectively. Exclude Babylon 5 warm #3 and Harlock warm #2 from release consideration on visual-quality grounds despite successful technical execution. Preserve B5 warm #1 as the higher-quality observed trade-off over the larger savings of cold choices; do not choose by savings alone. The Harlock A/B viewer check covered one scene only.

The independent CPU staged-output report is complete. CUDA VMAFx build and parity remain separate open release gates: demonstrate the actual per-feature backend without fallback and compare identical frames and decisions before changing the deployed scoring path. No source replacement or media publication was performed.

### Native Windows VMAFx SDR scorer validation (2026-12-19)

This closes the short-fixture CUDA execution and score-parity checks noted above. A private native FFmpeg n9.0.2 build uses VMAFx commit 7134fe8b7d6953f3c8223ead0cafa7a29eb32921, 44 shared FFmpeg fixes, and four VMAFx integration patches. It uses the embedded VMAF v1 3d0h model. The binary is under %LOCALAPPDATA%/OptimStream/vmafx-rc3-stage/patch-replay/FFmpeg-n9.0.2/ffmpeg.exe and uses the sibling staging prefix cuda-prefix/bin for runtime DLLs. No system FFmpeg was replaced. The verified fix quotes the native model option value before FFmpeg parses the filtergraph.

| Matched comparison | Frames | VMAF mean / interpolated P5 | CAMBI mean | Maximum CPU-CUDA per-frame delta (VMAF / CAMBI) |
|---|---:|---:|---:|---:|
| Netflix real-content golden pair | 48 | 82.81606 / 79.27676 | 0.259684 | 0 / 0 |
| Harlock A/B, primary | 48 | 95.89607 / 95.25373 | 1.870144 | 0 / 0 |
| Harlock A/B, denoised | 48 | 96.67146 / 96.02449 | 1.082254 | 0 / 0 |

The Harlock clips had identical relative timestamps for the 48 compared frames. The existing FFmpeg decoded and normalized both to shared 640x480 full-range 10-bit comparison inputs; the denoised arm also applied the existing vaguedenoiser filter. Every accelerator receipt identifies all five extractor instances as CUDA, including both CAMBI instances, with no CPU fallback. The Netflix fixture also matched the stock CPU path exactly at reported frame precision. Native JSON receipts are retained in golden-real-pair and harlock-ab-48 under the staging root. The embedded-ID OptimStream adapter regression passed with strict receipts; its focused test file recorded 79 passed and six unrelated optional tests skipped.

This was SDR scorer validation, not full-title decision parity or a decode-to-score speedup test. The minimal build consumes software-decoded raw inputs; hardware decode, HDR, Intel SYCL, and release deployment were not validated. Keep the existing release gates and scoring default unchanged.

### Matched CLI timing and ordered catalogue closure (2026-12-19)

Local commit `74f6233` wires opt-in VMAFx scoring into ordinary discovery and output verification. CPU remains the default. The private Windows CUDA bundle was not published. Corresponding-source and third-party licensing review must precede redistribution.

The release gate is now executable without a media run: `npm run validate:vmafx-bundle -- <manifest.json> <bundle-root>` verifies pinned FFmpeg/VMAFx revisions, corresponding-source digest, every shipped runtime digest, and license ownership. No production bundle manifest has yet been supplied, so this gate remains unpassed; the validator does not encode adapter IDs or host-specific assumptions.

Lower Decks warm #1, existing staged output, same pinned scorer build and protocol-2 verify-output request: CPU 608.536 s, CUDA 422.449 s from request start to terminal exit (1.44×; 30.6% less wall time). Both scored 2,160 aligned independent frames; primary VMAF mean/P5 98.723163/97.046198, denoised 98.565596/96.804617, CAMBI mean 0.1781435769, identical verdict. The P5 scene-review band was triggered by a **positive** matched-audit P5 change from 93.977903 to 96.892656. It is not a failed gate. Timings are sequential observed host timings, not an isolated throughput experiment or an encoding speedup. The 13 staged technical results and the two explicitly excluded low-quality candidates are unchanged.

The ordered initial catalogue is now verified for all eight baseline/current pairs. Forward recomputation of the d71400b joint scope using the current ordered digest and retained baseline report inputs matched six direct historical scope fields; for the two Harlock reports it matched the historical full-file calibration-policy scope wrapping the joint scope. This does not imply identical adaptive traversal. The existing 16 deadline stops are not convergence: 98 revised audit alternatives lacked a supported price, and no revised run resolved the full action domain. Keep unsupported actions unpriced. Qualify estimates by linking action-to-outcome trajectories and bounding unresolved regions before claiming convergence.

### Intel UHD 770 VMAFx scoring (2026-12-19)

The official portable Windows VMAFx v1.0.0-rc.3 SYCL tester (source 40e87b1) initially failed runtime initialization. Its bundled Level Zero loader could not initialize the installed driver, while the Windows loader enumerated the UHD 770 and driver API 1.6. Using the Windows loader only in a private copy of the tester restored SYCL execution; no driver, system path, or OptimStream default was changed.

Strict per-feature receipts record all five extractors on the Intel GPU, including both CAMBI instances. Per-frame VMAF v1 and CAMBI matched CPU and prior CUDA exactly on 48 Netflix 8-bit frames and 96 Harlock 10-bit frames across the primary and denoised tracks. Harlock short-clip SYCL wall time was about 0.99–1.07 s versus 0.24–0.33 s CPU in alternating runs. This qualifies the standalone Intel backend on these inputs, not the OptimStream FFmpeg import path, a full-title speed claim, or automatic hardware selection.

For Lower Decks warm #1, the three downscaled source/output still pairs sampled within matched audit windows showed no obvious visual deterioration. This is a visual spot-check, not a rendered playback or release-approval test.

### Harlock rendered AV1 playback check (2026-12-19)

FFplay rendered the same 18.6-second NVENC AV1 sample through SDL/Direct3D, with audio as clock and volume muted. The explicit av1_qsv decoder initialized Intel oneVPL hardware with a system-memory output surface. Its dropped-frame counter reached 24 (bursts near 0.48, 7.81 and 14.13 seconds); the libdav1d software control finished with zero. Both runs exited normally. The test is one matched pair on this host; it establishes pacing loss in that tested QSV playback setup, not corrupt encoded frames or recurrence in another player. Previous timestamp-preserving decode parity remains valid.

FFplay's separate Vulkan playback attempt hit the same access violation with both QSV and the libdav1d software control. This renderer failure is not attributed specifically to the codec or to QSV. No media, system settings, or default decoder was changed.

### Harlock QSV timing isolation (2026-12-19)

Serial matched replay of the same 18.6-second 640x480 10-bit NVENC AV1 sample in FFplay SDL/Direct3D. Default audio-clock QSV runs dropped 14 and 10 frames, both near startup; the earlier QSV run dropped 24 in three bursts. Libdav1d dropped zero. QSV with async depth 1 dropped 15. Video-clock QSV with frame dropping still enabled reported zero drops, but up to 0.432 s observed A/V difference versus 0.027 s for the software audio-clock control. The FFplay counter adds early and late frame drops; the logs do not identify the precise stage of the stall.

The file has 445 video packets with 41–42 ms presentation intervals. Offline QSV and libdav1d each decoded 445 frames, at 8.12x and 56.3x real time on this short fixture. Earlier same-time raster parity remains applicable. The result isolates the failure to the tested real-time playback path rather than absent frames or insufficient average decode throughput. Software decoding is the tested workaround. Do not change the encoding recommendation or quality rule on this evidence alone.

### Bayesian cache transfer replay (2026-12-19)

A read-only leave-one-source-out replay exercised the existing hierarchical acquisition forecast on stored isolated measurements. Each fold used one measured target coordinate, then forecast its other recorded coordinates with and without eligible historical rows. Other sources were restricted to the same warm-source compatibility key and isolated timing; no holdout rows from the target entered its prior. Outcomes assess tuning forecasts only. The replay does not assume a counterfactual encode or audit result.

- Three compatibility groups, twelve held-out source folds, 36 forecast targets. The no-transfer arm produced 22 usable P5/rate forecasts; the transfer arm produced 33. Three targets were unsupported by either arm.
- On the same 22 targets, mean absolute P5 error was 14.30 without transfer and 9.14 with it; absolute log-rate error was 0.324 and 0.166 respectively. These are descriptive estimates on a small observed-only panel, not independent calibration, a quality pass, or evidence of fewer probes to a verified winner.
- The four titles in the current parallel matrix have distinct warm-source compatibility keys, with no other source in the corresponding timing scopes across the retained matrix and inspected cache. All 98 revised audit-shadow entries remained unpriced. Isolated timing is not pooled into the parallel benchmark, and missing probe-to-audit-to-output links are not treated as zero gain.

The next discriminating experiment is a frozen matched capture on independent, compatible sources, with full linked probe, held-out audit, and output-verification outcomes; compare expected utility per second and verified decisions before allowing transfer evidence to affect stopping. Keep the independent audit, quality rules, and production stopping behavior unchanged.

### Babylon 5 frozen third audit (2026-12-19)

The same B5 source, catalogue, scoring fingerprint, tuning windows and ordered audit windows were used for the 300-second control and 600-second warm continuation. The continuation reused all ten prior tuning measurements but searched additional configurations, so this is not an isolated audit-block contrast. Both stopped at two completed audit blocks and issued no staging receipt.

The audit-only diagnostic then froze the continuation's eight observed finalists, exact tuning receipts, audit order and effort reference. It reproduced the two-block checkpoint and reused 21 exact audit observations; only three additional observations were measured. The third block changed one selected member and lowered same-scale anchored hypervolume from 0.48406 to 0.46732. Source, measurement, capability, catalogue and audit scope were checked before resumption. Discovery did not run again. The panel is independent measured evidence, not a convergence certificate, staging approval or a verified output. The normal public resume contract remains implementation work; see Design section 3.4.

### Quality-only topology readback (2026-12-20)

The versioned SDR VMAF v1 review policy labels mean and P5 neighborhoods in traced research results. It does not alter raw recommendation axes, rankings, probe acquisition, acceptance, or stopping. Size and encode-time practical tolerances remain unresolved, so the ordinary result does not report meaningful hypervolume or a neighborhood representative count. Four-axis tolerances remain an explicit historical sensitivity input only.

A fresh cold Harlock run with the unchanged anchored policy and CPU scoring used 292.965 solver seconds under a 300 s cap (302.942 s wall including setup), ended at a measurement deadline, and completed all three sample audit blocks without staging. Replay on the exact tuning and audited candidates preserved raw axes, hypervolume, ordering and membership. There were no jointly low-priority mean/P5 differences among 55 tuning or three audited pairs. Its best audited denoised mean/P5 was 94.40/90.87 with 31.53% projected savings, not an output verification. The retained Babylon 5 replay found one near pair among 15 tuning and one among three audited pairs without changing raw selection. No new Babylon 5 CUDA result, renderer qualification, covariance fit, or release decision is inferred.


### Phase-specific joint posterior payoff (2026-12-22)

Quality discovery integrates two-dimensional mean/P5 hypervolume over size-feasible posterior draws; size itself is not rewarded in that phase. Anchored replacement keeps the separate cardinality-aware quality, savings and optional effort objective. Replay binds the objective explicitly and does not aggregate gains across unlike objective spaces. Old records without an objective retain their anchored payoff interpretation and do not establish quality-discovery evidence.

A deterministic equal-quality, smaller-file fixture previously gave a quality-discovery payoff of 0.6768; the corrected payoff is zero, while the anchored replacement payoff remains positive. On a retained Harlock quality-discovery checkpoint with the corrected whole-container projection, 1,024 identical Monte Carlo draws yield 0.00244213 quality hypervolume gain rather than 0.02223118 anchored replacement gain; size feasibility is unchanged (0.953125). These are matched offline objective calculations, not evidence of improved full-file convergence.

The focused recommendation (156), solver/objective/policy (202), and joint replay CLI (5) checks pass. No media encode, promotion, or new stopping rule is authorized by these results.

### Native scorer cache and feasible-frontier separation (2026-12-22)

Ordinary configured-scorer measurements now use the existing fingerprint-bound observation store. SQLite regression evidence admits compatible cross-title CUDA observations, rejects incompatible CPU/scorer contracts, and preserves isolation for explicit measurement experiments. No live CUDA transfer or speed claim follows from this storage test.

The empirical covariance uses complete comparable tuning outcomes without conditioning on the size-feasible incumbent frontier. An 80/120/160 byte fixture contributes all three scores to log-rate sample variance while only the 80-byte point is feasible. Incomplete and censored outcomes are excluded; later fidelity projections alter measured utility without changing the tuning covariance. This is paired empirical dependence, not a calibrated joint posterior or statistical coverage guarantee.

With no feasible incumbent and enough scored paired observations, joint quality discovery starts from the empty frontier with zero baseline. A deterministic normalized 0.9/0.8 quality draw contributes 0.72 gain only when size-feasible; replacement remains undefined without an incumbent. Pairwise materiality and its regret are unresolved until a comparator exists; replay separates raw first-discovery and meaningful comparison payoff bases. No new materiality threshold or stopping rule is implied.

The combined changes pass the complete repository suite: 372 unit tests and 340 benchmark/replay tests; 8 and 9 skipped respectively, zero failures. The native held-out forecast import regression found during this run was corrected by moving shared comparable-measurement validation to the existing native metric contract. Real-media smoke checks remain opt-in and were not run. A separate noncanonical TypeScript compiler invocation (no repository tsconfig) reports pre-existing declaration/control-flow issues at unchanged code locations; type checking is not claimed to pass.

### Prepared posterior replacement performance (2026-12-22)

The joint payoff uses the same measured-domain greedy selector as public recommendation reporting. It now projects validated baseline coordinates and caches their immutable singleton values and first two greedy prefix geometries once per payoff evaluator. Lexicographic quality maximization is itself a quality-Pareto anchor; the seed changes only if the added coordinate outranks the original seed. Cached marginal gains apply only when the actual selected prefix is identical; otherwise the common selector recomputes the geometry. Exact tie order and diagnostic bounds remain unchanged. No heuristic pruning or thresholds were introduced.

Two synthetic 160-coordinate mixed encoder/preset/CQ cases (broad tradeoff and rare feasible islands), four arms and 24 probes per arm, three runs each at explicit 128/1024 Monte Carlo draws. All 60 non-timing replay summary rows matched exactly across before/after runs. The median total wall times improved from 3.658 to 2.280 seconds and 22.048 to 13.488 seconds, respectively; median 1024-draw process peak RSS decreased from 366328 to 236508 KiB. These are synthetic proposal-path measurements, not media throughput or convergence evidence. The added direct regression compares the prepared payoff with the full measured selector under identical draws, including three and four axes, rank-deficient and near-singular dependence, and tiny values.

A portable Rust/WASM staged experiment, not deployed through the pinned shared package, compiled the finite normalized marginal hypervolume and Gaussian linear transform batch loops without architecture-specific intrinsics. On Windows x64 Node, 163840 marginal and 12288 Gaussian outputs matched the reference exactly. The 1024-draw geometry microbenchmark medians (983040 rows, copying included) were 479.34 ms shipped reference, 95.35 ms lean JS, 66.11 ms WASM; 150 Gaussian batches measured 7.14, 3.20, 2.21 ms, respectively. The native Windows x64 Rust unit test passed. Linux/macOS/ARM64 execution, portable package/loader, integration and end-to-end compiled speedup remain unqualified. No FluxCommon pin changed, no Python use, and no compiled implementation promoted.

The full repository suite passed: 372 unit tests plus 341 benchmark/replay tests, 17 opt-in/platform skips, zero failures. No media encode or production stopping change.

### Isolated compiled dependency qualification (2026-12-22)

The proposed FluxCommon release packages a single finite-domain Rust/WASM numerical implementation as a deterministic embedded ESM artifact, required at runtime without a silent fallback. Batched marginal geometry and Gaussian latent transforms preserve operation and callback order. Package tarball installation, the existing Python bridge wheel resource layout, and a browser-like ESM context without Node globals passed locally. The candidate build and shared tests passed in the staged upstream tree; the canonical pinned dependency remains unchanged. The cross-platform CI job is staged, not executed here; Windows, Linux and macOS on x64 and ARM64 remain release targets, not a verified six-target claim.

A disposable OS source consumer loaded the actual staged tarball and used its batch geometry API; the entire unit/replay suite passed (713 passed, 17 skips). Across the identical synthetic known-answer fixture, all 60 non-timing result rows matched the already-optimized JS baseline exactly. At 1024 draws, three-run median whole-process wall time was 13.488 s for optimized JS vs 10.602 s for the staged compiled package (1.27x incremental, 2.08x relative to preoptimization 22.048 s), user CPU 13.718 vs 10.891 s, peak RSS 236508 vs 245700 KiB. At 128 draws the median was 2.280 vs 2.575 s, a small-workload regression, not evidence supporting unconditional speed improvement. No alternate runtime backend was introduced to mask the tradeoff.

Canonical installation requires a verified shared release commit, the resulting pinned revision/dependency lock and the isolated-tested batch integration patch. An unpublished dependency was not installed into the canonical checkout. These CPU-only synthetic results do not qualify media quality, real encode throughput, stopping or statistical coverage.

### Published and installed compiled optimization dependency (2026-12-22)

FluxCommon optimization 0.10.0 is published at `f7a67c5a8fbaa871e79c6be41939dd23c20e3a03`. The canonical OS setup pin and dependency lock now use that revision; npm required an explicit refresh of the existing file dependency rather than a general install. The installed WASM module matches the vendor artifact byte-for-byte. All 58 shared tests and the reproducible 16,901-byte WASM build passed. In the canonical OS checkout the complete unit/replay suite passed (713 passed, 17 skips, zero failures). A new matched replay at 128 and 1024 draws returned 20 non-timing rows identical to every corresponding staged repeat. No media throughput or convergence claim is made. The remote cross-platform workflow is the release evidence for platform qualification; Windows and Ubuntu jobs passed, macOS was still queued at the time of this entry. This is not full six-target native qualification.

### Staged mixed-domain qualification protocol

1. **Structural and numerical qualification.** Freeze the actual encoder/device catalogue, legal control dependencies, quality coordinate resolution, mode, bit depth, measurement/reference scope and objective axes. Test categorical relabelling, mode-conditional ordered coordinates, positive-semidefinite kernel geometry, singular covariance, exact/changed-prefix cache parity, invalid controls, unsupported coordinates and no duplicate/illegal proposals. Candidate kernel registration is research-only until its invariance and numerical parity pass.
2. **Synthetic discovery and selection.** Run the reproducible artificial 750-coordinate mixed-v1 fixture using the canonical replay, not a second optimizer:
   - `node scripts/optimstream-synthetic-qualification.mjs smooth 0 none 100`
   - `node scripts/optimstream-synthetic-qualification.mjs rare 0 cross-group 100`
   - Run the same fixed title variants -2, 0 and 2 with none/cross-group/partial-same-group and registered solver IDs. Use 750 as the extended finite-catalogue cap where needed; compare checkpoints 20/50/100 and terminal, first feasible hit or explicit censor, actual selection time and matched probe-wall cost. A candidate kernel requires a separate explicit research adapter with the same once-frozen candidate domain, prior receipt and objective; no model may inspect unrevealed target outcomes. The synthetic partial tier tests namespace/provenance only; its artificial prior values are intentionally identical to cross-group, so it is not evidence of real partial-transfer improvement. The full four-axis evaluator uses one declared training-derived effort reference solely to evaluate the realized selected set and canonical full-recorded-set comparator; never pass target oracle or fixed evaluation reference into the proposal engine. Raw quality front, selected-set utility, canonical comparison and prequential rate-feasibility Brier/log loss are separate; infinite or unavailable scores remain explicit. Report negative transfer and calibration limitations rather than inventing acceptance thresholds.
3. **Real-media transfer.** Use the already frozen private grouped fold manifest. Revalidate exact source/content identity, title/series aliases, technical/scoring scope, resource context and independent windows without changing final-reserve membership. No exposure = all rows from held title and exact target excluded. Partial = qualified disjoint earlier episodes in same series, held-out episodes/content aliases excluded. Same-source = independent prior windows, disjoint sealed evaluation windows; exact reuse = exact cache reproducibility only, not held-out predictive performance. Record training allowlists separately; no unlisted historical rows. Current synthetic replay supports only distinct-source synthetic tiers; real same-source and exact-reuse evidence use existing source-bound capture/replay and must not be passed as synthetic transfer.
4. **Independent calibration and final qualification.** Fit model structure/parameters on development training groups only; test on held-out title groups and separately independent calibration groups (finite split-conformal rank requires at least 19 independent calibration groups for a declared 5% example). Rank candidate variants on frozen objective, matched 4D selected-set utility, quality frontier, rare-discovery censoring, proper forecast score, resource use and measured output/verification. Final reserved groups are sealed until the design and evidence protocol are frozen. Run only actual qualified capture and full-file reference protocols; no target-derived objective reference, arbitrary watchability or regression tolerance, or promotion from synthetic evidence alone. Keep all incomplete results explicit.
### Rate-control measurement contract (measurement semantics 34)

Ordinary automatic quality search uses the encoder's unconstrained quality control; the measured output size is compared against the source-derived external feasibility ceiling after encoding. Source bitrate metadata is not an internal encoder bitrate target. Explicit playback conversion supplies its own validated `maximumVideoBitrate`, including a matching libaom bitrate target for constrained-quality operation. Its command fingerprint differs from pure mode and changes with the explicit target. This playback plan is not an additional standalone optimizer or a currently enumerated source-only search coordinate. A generalized constrained-rate search coordinate (mode and numerical rate together, with conditional domain legality, posterior covariance and matching transfer identity) requires one common candidate/measurement contract before admission to automatic search; the existing experimental constant-QP mode is not repurposed for it. Measurement version 33 contains source-capped software responses and cannot seed version 34 measurements or cross-source transfer. No prior data is relabeled.

## Incumbent correctness and scoring integration update

The default optimizer is unchanged. Explicitly declared constrained-quality rate-control coordinates are supported separately from ordinary unconstrained quality search. Their target rates are part of candidate, command, cache and replay identity; they do not inject a bitrate cap into normal CQ encoding. Focused coordinate, command and acquisition tests cover legal and illegal combinations and exact frozen-domain nominations.

Measurement integrity now rejects malformed metric geometry, sparse frozen coordinates, incomplete weighted sample evidence, mismatched resumed source/frame/control evidence and inconsistent audit summaries derived from raw frames. Exact stream-plan checks precede expensive verification, and incomplete packet scans cannot certify a bitrate budget. The final container must independently satisfy the positive-savings, retained-stream, decode and quality contracts.

Measurement version 37 binds the declared VMAF viewing model, active-picture aspect-fit geometry, sample aspect ratio, color interpretation and actual encoded-side CAMBI dimensions and bit depth. SDR scoring uses the model-appropriate 1080p or 2160p viewing canvas without artificial padding; HDR conversion remains model-owned. Incompatible previous scores cannot silently mix. Focused metric and observation-store tests cover geometry, alignment, metadata and cache identity. Retained low-resolution and native 1080p inputs exercised actual CUDA scoring; short 4K SDR and HDR source-self checks verified model/backend initialization using the zimg-enabled single scorer build. Source-self checks are implementation checks, not relative quality qualification.

Raw and structural scores now share one scheduler and partitioned scoring pipeline. The existing paired operation can be admitted only with an exact workload-bound measured demand receipt and current resource headroom; otherwise both scores use single-reference partitions. Actual retained-frame parity showed identical ordered metrics in separate and paired CUDA scoring. The paired operation reduced scoring wall time on that workload but increased peak resource use; measured admission cost was below the measured saving. These are workload-specific results, not an unconditional performance claim. Three directly affected scheduler tests passed.

The ordinary progressive finalist planner prices prospective audit expansion before admitting a tuning probe. If the probe plus expanded independent audit reserve cannot fit, it defers to the committed finalist panel, without pruning the candidate or claiming convergence. An actual overrun preserves that committed panel until completion; only completed audit work earns reserve re-entry. Two focused deterministic tests cover the recorded budget defect and the actual engine dispatch boundary, including fitting, uncertain and overrun cases. This is a dispatch accounting correction, not a solver promotion.

Separate bounded mixed-space experiments exhibited conditional response plateaus; product nomination did not improve the matched recorded replay. These results are scope-limited and do not justify global pruning, calibration or an additional production solver. Ordinary real-media qualification remained incomplete: a prior interruption was recovered through exact saved tuning evidence, with eleven of twelve independent audit blocks completed and no independently authorized staging receipt. Short sample effort is not a certified full-file ETA. No full-file output was staged or accepted; original inputs remained unchanged. The full-file acceptance and held-out solver comparison remain open. Detailed development source identities, raw timings and private experiment evidence are retained separately. No full repository test-suite rerun is claimed for this update; the affected focused tests and scoped hardware checks are the available evidence.

### Acquisition coverage is not an action gate (search v81)

A bounded warm ordinary discovery exposed a structural starvation: the terminal measured recommendation set included mean, P5, savings and encode effort, but all 13 acquisition decisions remained quality-only under restricted incomplete coverage. A fast, high-quality hardware probe was oversized; subsequent measured feasible software probes were much slower. No independent staging receipt or full-file output was produced. The trace showed that nominal whole-domain quality coverage gated the already-computed anchored replacement score, even with a measured feasible anchor and compatible effort evidence.

Use the existing frozen four-axis anchored recommendation payoff for candidate actions as soon as a supported positive replacement action exists. This ranks the same legal candidate domain, including possible quality improvements, in one comparable utility rather than comparing two-dimensional quality area with four-dimensional hypervolume. The quality-first terminal anchor and independent feasibility/verification, operational budgets, meaningful outcome margins, fallback quality discovery and whole-domain coverage/stopping requirements are unchanged. Search semantics are version 81; raw measurement version 37 and exact source/window/metric cache identities are unchanged. No forced codec, target rate, solver or monotonicity assumption.

The current hybrid kernel uses encoder-normalized ordinal quality, categorical Hamming and control-set distances, separate encoder/device lanes and an active-rate-coordinate block. Fixed within-lane cross-preset/control correlations and shared lane mean are prior assumptions, not evidence of global smoothness or validated cross-stratum transfer. They are not changed by this admission fix.

One focused synthetic mixed-domain regression and eight directly affected existing objective regressions passed: feasible fast conditional alternatives can be nominated with incomplete coverage, a higher-quality action remains admissible on the same four-axis geometry, missing anchor or insufficient compatible effort retains quality discovery, and incomplete coverage supplies no global stopping bound. No fresh media run or solver-win claim is made.

### Cross-container size-authority preflight

A cold short-source run produced valid quality and effort measurements, including several high-tier candidates below the optimistic retained-payload-only video rate. Source packet bytes and the physical source-container bytes were independently measured, with a positive source residual. However, the requested output container differed, the paired target-mux estimate was not admitted, and no valid target-mux receipt or independent finalist approval was produced. The run was cooperatively cancelled for measured host pressure; no full output was staged. The failed pair's individual comparison fields were not persisted by that earlier ordinary protocol, so the exact failing condition remains unknown. No timestamp-matching relaxation or source-container residual substitution is justified from this run.

The existing matched estimator now emits a deterministic first failure witness from its actual pair comparison, alongside the original packet-budget outcome. The ordinary path returns incomplete before futile tuning/audit acquisition if size authority remains missing. The retained valid source packet and tuning measurements are unchanged, as are the matching criteria and measurement identity. Two focused deterministic value-based regressions cover the positive source residual, matched estimate, explicit failure witness and pre-dispatch size prerequisite; no fresh media re-run or full-file qualification is claimed.

A single bounded stream-copy diagnostic on the same saved panel subsequently established the exact rejection: the video-only and retained-stream arms had equal aggregate video bytes and equal presentation-span ticks under the same timebase, but the target mux shifted its video timestamp origin by 80 ms. Aggregate counts alone do not establish identical video packets. The target-mux receipt contract therefore advances to v3: the same streaming packet scan computes ordered video content and exact relative PTS/DTS/duration identities, retains the absolute origin offset separately, and checks the planned retained timed stream metadata and complete byte evidence. The source packet accounting key and raw quality measurement identities are unchanged. Deterministic fixtures use the observed aggregate values alongside synthetic, explicitly labelled packet sequences; actual packet identity and a corrected real target-mux receipt remain unverified until an authorized short comparison. No final-file qualification is claimed.

The subsequent bounded matched-copy comparison admitted all three v3 panel pairs with exact ordered video payload and relative timing identity, despite independently recorded absolute mux origin offsets. The ordinary discovery then reused previously measured tuning and independent finalist blocks. The scheduler now completes a priced initial independent panel before speculative control contrast, seals a qualified staging receipt before optional reentry, and binds the report to the frozen fidelity snapshot. Search remains incomplete when staging handoff occurs; no global convergence is inferred.

**Selected full-file qualification (2026-12-25).** One 157.257-second 480p development source completed ordinary selected SVT-AV1 preset 6, CQ16 execution from its saved audited receipt (measurement 37, search 85). The original remained unchanged; the separately staged, verified output saves 55.80% (33.90 MB to 14.99 MB). Encoding took 14.003 s, independent quality verification 88.598 s, and supervised end-to-end execution 115.156 s. Held-out quality over three 30 s windows (2,700 frames) measured primary VMAF v1 mean/P5 96.319/94.577 and paired structural mean/P5 96.509/95.168. The matched independent finalist evidence was also verified. Actual output size, retained audio metadata, ordered packet payload and intrinsic AC3 service semantics, stream timing and full decode passed. The selected result and positive output feedback were persisted; no tuning/audit observations were added during the selected execution.

This closes the observed selected-execution correctness regression for this source. Earlier deterministic failures led to correcting container spelling of undetermined language, streamhash report-timebase formatting, and the equivalence of missing container-level AC3 service-type metadata with proved intrinsic semantics; the actual output is now verified without relaxing packet identity, contradictory declarations, stream timing or decode gates. One scoped source-only intrinsic proof verified all 4,914 AC3 frames and bound the uniform service type to the existing ordered packet identity; the scoped proof is persisted separately from discovery. The held-out measurement is not all-frame quality, and one development-source result does not establish cross-title solver improvement, generalization, global convergence or release approval. No original replacement, publication or production installation occurred.

**Measured recommendation coverage and payoff correction (search 86).** The earlier search-85 480p selected result remains the actual full-file evidence above. Its audited sample projected 25.92% savings (about 25.12 MB output), while actual savings were 55.80% (14.99 MB). The comparable sample encode effort was 0.288 s per media second; multiplying by source duration gives about 45.29 s, unlike the actual 14.003 s encode. These discrepancies are not a calibrated correction or a general throughput estimate. Ordinary pinned native-scorer recommendation reporting now reads the existing exactly scoped completed-output feedback and exposes matched sample/full-output discrepancies and compatible completed timing without enabling broader cross-title learning or inventing an ETA. Missing or incompatible evidence remains explicit.

Search 86 protects the quality leader and, if distinct and comparable, the fastest observed sample-effort point in the existing maximum-three set and its measured subset refinement. This is not a guaranteed fastest full-file setting. Practical size/time preference margins remain unresolved unless supplied, and the explicit effort reference is a normalization extent rather than a hard feasibility deadline. The deterministic feasible faster-point witness reduces constrained hypervolume by about 0.08778; separate signed displacement from the existing positive-part expected-improvement statistic, without treating zero EI as zero effect. The single joint integration reports both when no materiality policy is active; under active materiality the signed expectation is explicitly unavailable, but actual signed replay is preserved. No convergence certificate follows.

On the exact hash-verified read-only source snapshot, 166 recommendation-module tests and one affected protocol test passed (167/167 distinct tests; Linux x86_64, Node 24.24.0). The focused corrected run took 2.950 s (82.2 MiB peak RSS); the remaining 151 passing cases took under 1 s with the prior obsolete slow-effort assertion separately corrected and verified in 0.265 s. The final assertion change did not alter production code; the combined coverage is nonrepeating. These are pure software checks, not Windows hardware, full-media, cross-title or release qualification. Measurement version 37 and prior source/mux/packet evidence remain unchanged. No new media run, source replacement, publication or installation was performed for search 86.

**Cold quality/size boundary discovery correction (search 87).** A previously unseen 369.331 s 1080p development source was evaluated using ordinary search 86 for 606.125 s. All 33 tuning coordinates were measured and saved; no independent finalist or staging approval was produced, and no full encode was attempted. The measured source container budget was 55,123,018 B less 4,446,035 B retained payload and 118,993 B source residual allowance, yielding 136,890.729 B/s video allowance. Eleven weighted primary-VMAF mean/P5 measurements above the ordinary 95/92 floor exceeded that sampled allowance; the nearest such point measured 171,756 B/s. The best observed fitting primary-quality point measured 93.38/89.12 and 123,627 B/s, below the ordinary floor; no lower-tier qualification follows without the missing meaningful comparison. Every probe measured three one-second windows stratified over a finite nine-window panel; no nested fidelity or paired discrepancies were observed. These are adaptively chosen sample observations, not evidence of full-file infeasibility or an unbiased rarity estimate.

The source trace showed 28 restricted control-contrast gates blocked comparable continuation, while the scheduler structurally omitted all nested-fidelity actions in that stage. Admission-empty and actual size-feasible quality-frontier-empty were conflated; the marginal receipt and refinement valuation must instead use the same full comparable quality frontier. Search 87 corrects these source paths and allows bounded unknown-value boundary-pair bootstrap using the existing measured cost and independent audit reserve, distinct support minimum and exact transition geometry. Supported paired refinement competes using expected positive-part gain with separately reported signed displacement. No quality/size gate, materiality default, or measurement/packet/mux identity changed.

The exact five-path source/test diff was SHA-256 `ee1902cef63eb13046f7c3e8407bb49a14ca998f196b8a80a5acad010ce8cbe4` before documentation; all 1,102 source/dependency files were verified against the private disposable test manifest. Linux x86_64 Node 24.24.0 passed all 167 distinct recommendation-module tests, including the deterministic observed-data-shaped boundary bootstrap with explicitly hypothetical paired outcomes, signed/positive-part utility and unpriced qualification recourse. Four focused cases passed in 0.400 s (64.4 MiB peak RSS); the full file returned 166 passes and one scratch-file case failed in the read-only invocation, then that exact case passed with permitted isolated temporary writes. This combined coverage does not double-count repeated cases. Search 87 has no actual media or Windows runtime qualification yet, and no generalization, convergence or release claim follows.

**Independent review corrections.** The protocol-2 standalone `verify-output` terminal now uses the same configured output-quality gate as selected execution and returns a typed `quality-regression` error and nonzero exit status on a below-floor measured result. Explicit software-only encoding no longer shares or invokes hardware capability discovery; scoring-device configuration is separate. Two TypeScript parameter-property constructors in the packet accounting scanner were made native strip-compatible without changing the accounting algorithm. Windows Node 26.15.1 passed the three distinct affected named regressions (terminal gate, explicit software scope, existing mux accounting); the exact scanner also imported on Linux Node 24.24.0 and both constructor paths produced the expected ordered two-packet AC3 evidence. An isolated npm 11.21.3 offline install dry run with the canonical `.npmrc` and pinned vendor dependency succeeded without a lockfile change; this is not a full clean install. No fresh media, hardware or release qualification is claimed. Long-file execution/verification deadlines and safe continuation after an initial qualified panel remain separate issues.

## 2026-12-25 — independent review, restriction audit and mathematical follow-through

This inventory reconciles the independent review of a supplied copy, the current source audit at 0013330 (search 87 / measurement 37), the actual isolated format/scorer proof and the mathematical review. It records proposed changes separately from measured or shipped behavior. No user source was replaced and no release qualification is implied.

### Clear corrections and implementation work

- **Standalone output quality bypass — fixed in 0013330.** The protocol adapter previously returned a successful report for a severely degraded independently measured file, while selected encoding used a configured quality gate. Reuse the same measured admission authority at the terminal boundary and emit typed quality-regression/nonzero exit without an acceptance report. The focused real-policy terminal test passed; the independent review's degraded-file VMAF mean 8.7/P5 0 was its own supplied-copy witness, not a new production media test.
- **Runtime and install — partially resolved.** Node 24 native type stripping could not load two TypeScript parameter-property constructors in StreamByteAccounting.ts; explicit fields fixed the actual strip-only import and retained-packet witness on Node 24.24.0. Node 26.15.1 LTS is the recommended primary runtime, Windows focused tests passed, declared >=24 compatibility stays without a legacy branch. The independent reviewer reported npm ci lock incompatibility, but an isolated npm 11.21.3 canonical manifest/vendor/.npmrc install-links=true offline dry run succeeded and left all inputs unchanged. Do not change the lockfile without a reproducible full clean-install defect; full install/build/test on supported platforms remains unverified.
- **Software-only capability scope — fixed in 0013330.** The explicit protocol software encoder policy had not selected the existing software-only discovery authority. It now excludes hardware enumeration and shared hardware-snapshot persistence, without changing the independent scoring device. Focused policy and terminal coverage passed; full Linux no-lspci media verification remains a distinct platform check.
- **Container and decoder restriction — confirmed, implementation in progress.** The historical MKV/MP4/WebM extension set (optimization-measure-synthetic.mjs:321, 1113, 1605, 2043, 5989) rejects decodable AVI before measurement, and calibration/ordinary callers duplicate fixed demuxer arguments (1125–1179, 2097). Filename also drove a same-container size assumption (2399). The pinned CUDA VMAFx binary cannot itself read the AVI/MPEG-4 Part 2 input or use the seekable fd protocol. The solution is one actual stock FFmpeg/FFprobe single-file read-only descriptor authority, actual probed container/stream metadata, and the existing exact verified native lossless scoring-reference provider for self-control, tuning and independent held-out scoring. Do not simply delete security constraints, allow arbitrary playlist/external references, relabel/remux the source, or silently fall back. Scope and bind all source reads and external verification operands using the same authority. Preserve prior evidence only on compatible proven scoring/measurement contracts; version the changed contract otherwise. Existing synthetic AVI proof: four stock-FD decoded native 320×240 frames, exact frame SHA-256 and PTS (0, .25, .5, .75 s) match the existing verified FFV1 reference; pinned CUDA scorer self scores all 100, actual paired candidate primary/structural scores and CAMBI finite. Elapsed 1.318 s, peak Node private 195.5 MiB. A local non-video and a manifest trying to open another local file were rejected. This is a primitive witness, not yet ordinary integrated discovery/encode/verification or cross-platform qualification.
- **Primary video versus artwork and minimum duration — clear source defects, open.** The actual preflight (optimization-measure-synthetic.mjs:2104–2127) rejects every second video stream including attached pictures, and rejects duration below two seconds even when a valid sample is possible. Classify primary timed video separately from cover art/attachments with the existing stream accounting; retain supported artwork or report exact mux incompatibility, never discard it. Determine sample/independent-verification feasibility from actual frame/duration/metric contract rather than a fixed minimum. Unknown FPS/depth must be resolved by actual decoder evidence or explicitly deferred. No direct focused regression for cover art or short source was located.
- **AV1-to-AV1 — explicit product-policy change approved and focused software verification passed.** OptimizationCodecPolicy.ts and design previously allowed same-codec HEVC but forbade same-codec AV1 (d54f5fc, existing tests). The same registered-target, technical admission, meaningful saving and quality gates should govern both. Keep the original when no qualified benefit; do not force a new encode or codec. Search 88 binds the widened domain, measurement 37 remains unchanged. Four focused tests passed (689 ms): existing shared eligibility, actual command generation, planned output/stream verification and cache identity. No actual AV1-to-AV1 media run yet; unchanged measurement evidence may be reused only if compatible.
- **Fixed preset, rate and control subsets — confirmed, capability design required.** The ordinary OptimizationEncoderPolicy/buildMeasuredSearchCatalogue/buildJointComparisonLadder restrict NVENC to p4–p7, QSV to medium/slow/veryslow, x265 to medium/slow/slower, software AV1 to a small speed subset, restrict CQ/CRF ranges and fixed const-QP coordinates, and omit many legal conditional controls. Installed stock FFmpeg 9.1 help exposes NVENC p1–p7 (HEVC CQ 0[auto]–51, AV1 CQ 0[auto]–63), QSV veryfast through veryslow, SVT preset -2..13/CRF 0..63 and libaom cpu-used 0..8; help does not prove actual device/mode admission or x265/ICQ quality ranges. Build one hardware/binary/mode capability authority, exclude auto sentinel/aliases where appropriate, qualify new legal families on actual hardware and adaptively refine meaningful ranges with the existing solver and budget. Do not expand into a dense Cartesian grid or promise an unobserved fastest result. The current fastest-observed sample role is already wired and tested; it cannot find an excluded preset.
- **Fixed stage and process deadlines — confirmed, open.** Direct export sets absent caller deadlines to 600 s each for encoding and verification (optimization-measure-synthetic.mjs:5365–5366 at baseline). Selected requests support explicit timeout; direct output requests do not. The full encode runner already has actual progress/inactivity, whereas non-progress media children have a separate 30-minute hard limit in OptimStreamMediaProcess.ts. Use one explicit caller/time/cancellation authority plus actual progress/inactivity; bound non-progress long verification stages by a justified operation contract. Do not remove termination/cancellation or replace it with another arbitrary global ceiling. Qualify long source with real elapsed progress before claiming it works.
- **Qualified-panel handoff and useful continuation — open.** The existing deliberate early handoff/refusal to recycle the reserve after a validated panel avoids losing an accepted result (OptimizationFinalistValidation.mjs:130–138). Independent supplied-copy 75 s search measured three of 3,126 settings and stopped after 27 s with tiers measurement-incomplete despite one recommendation. Retain/seal the actual approved panel before optional further work; select only worthwhile comparable costed actions within the remaining reserve/budget, and keep the previous approval on incomplete speculative reentry. Return all available distinct useful recommendations up to three, empty slots explicit. Do not fill a quota, burn time blindly or label the handoff convergence.

### Findings whose exact operational solution requires separate evidence

- **Source scoring eligibility versus source decoding.** ffprobeMetadata.ts and OptimizationMetricBasis.ts currently narrow planar 4:2:0, 8/10-bit and color-tag combinations, including fully untagged 8-bit only despite a broader diagnostic. Coherent SDR BT.601/BT.2020, other pixel layouts/depth, HLG/dynamic HDR and ambiguous metadata need an explicit model-valid geometry/color conversion or a correctly qualified scoring model. A stock decoder working is not evidence that a metric is valid. Correct contradictory diagnostics now; prove conversion/model parity and playback on actual inputs before broadening eligibility. Treat the declared CAMBI extractor dimensions/depth limits as technical, not invented media restrictions.
- **Viewing geometry.** The scoring contract fits active picture to 1080p SDR or 2160p HDR in OptimizationMetricContract.mjs. That is a model/viewing assumption, not a source encode dimension restriction. Preserve native encode resolution; avoid unnecessary scaling/padding, and verify native-versus-model geometry on appropriate resolutions/SDR/HDR with meaningful paired differences before changing the scorer contract. No arbitrary cross-resolution VMAF correction.
- **Stream and mux scope.** Protocol output currently MKV/MP4; retained stream accounting admits timed audio/subtitles and MKV attachments, with explicit rejection for unsupported data or attachment/container combinations. This is verified-scope admission, not permission to silently drop tracks. Extend only with actual packet/order/timing/decode/metadata and quality verification plus exact size authority; otherwise explicitly report unsupported. Source input decodability and supported output formats are separate.
- **Resources.** FfmpegCpuBudget.ts applies an 8-logical-CPU topology/affinity ceiling and software builder also caps threads. This is an existing resource policy, not measured universal optimum. Audit actual wall time, CPU, RAM/commit, GPU/VRAM and concurrent workloads across representative hardware; one measured/configured resource authority, no duplicated caps or surprise oversubscription. Reference cache should reuse exact verified content without expanding an entire movie into an unbounded lossless intermediate; use bounded clips and demand-driven release. Never treat system free-memory guard as application allocation.
- **Type check and maintenance.** Supplied-copy strict TypeScript experiment reported 53 errors with reviewer-chosen settings; current repo lacks checked-in tsconfig/type-check command, but has a security workflow that the supplied copy did not include. Reproduce on actual supported dependency/runtime and adopt the minimal real type-check authority before claiming all errors; add tests/build to existing CI as appropriate. Production orchestration in optimization-measure-synthetic.mjs is over 6,000 lines and Vite SSR loads TS at runtime; profile startup and actual module boundaries and factor only real repeated responsibilities, not a cosmetic rewrite or another runtime engine.
- **Qualification coverage.** Independent supplied-copy synthetic four-minute 480×270 output saved 84%, reported VMAF mean 95.4/P5 93.9 (x265 medium CRF 18). This is one valid outcome, not real-film, GPU, HDR, platform or release qualification. Supplied copy reported Vitest 433 pass/9 skipped, native benchmark 241 pass/one file load failure/2 skipped, rewrote constructors in scratch (129 pass/7 skipped), vendor 76 pass, zero npm audit vulnerabilities; do not sum these with current regression receipts or claim all current tests/clean installs pass. Search 87 cold boundary has software evidence but no current real-media proof: the second approved AVI stopped before measuring. Need actual ordinary integrated AVI proof, unseen media and held-out matched tests; report all qualified and provisional candidates separately.

### Mathematical research — concrete implementation direction, not a proven production policy

- **Convergence and rare-event discovery.** A finite frozen legal catalogue has exhaustive optimum under fixed feasible objective; bounded monotone unrestricted measured hypervolume converges to its observed limit, not necessarily global optimum. Directed additive frontier gap at epsilon bounds unit-box hypervolume gap by d epsilon, not conversely. Changing mandatory anchors can reduce constrained utility; signed displacement, positive-part expected improvement, common-oracle regret and Cauchy frontier stability remain distinct. With conditional per-step probability p_t of hitting an acceptable region, miss probability is bounded by exp(-sum p_t); arbitrary rare regions without lower-bound exploration cannot be guaranteed rapidly discovered. A single uniformly hidden feasible configuration among 750 requires 713 distinct samples for 95% hit probability. Ensure bounded positive exploration of unresolved legal strata and report unresolved regions, not globally smooth assumptions or false convergence.
- **Joint actual admission/utility.** Existing marginal hierarchical GP, mixed conditional controls, guarded historical transfer and joint payoff integration should remain. Model primary mean/P5 admission jointly with structural mean/P5 ranking, rate and effort, including supported residual/fidelity cross-covariance, censoring and uncertainty in predictions. Conditional prior transfer uses prequential log likelihood and retains mixture disagreement; held-out title leakage prohibited. Existing replay P5 MAE 14.30→9.14 (22 common targets) and log-rate MAE .324→.166 show predictive promise, not time-to-qualified benefit. Compare matched marginal/joint/challenger models rather than assume a fixed multivariate prior is always superior.
- **Adaptive temporal samples.** Existing weighted finite panel covers only declared sample population; stratified probability sampling with duration/inclusion weights and paired comparisons supports finite-population inference. Estimate paired variance and meaningful non-inferiority margin, not absolute hundredths. Fixed-sample illustrative one-sided 2.5% error/90% power and SD 2 VMAF points require approximately 43 independent paired intervals for a one-point allowance at true difference zero (not a required OS count); count varies with variance, margin and finite population. Choose interval length with measured between/within-scene variance and startup/throughput costs; under V(L)=a+b/L, C(L)=c0+c1L, the interior optimum is sqrt(b c0/(a c1)), conditional on the model. Separate temporal dependence, duration weights and systematic isolated-sample/full-file context bias. More clips do not by themselves remove context bias.
- **P5 and repeated inspection.** Estimate pooled weighted frame CDF across probability-sampled blocks, not averages of block quantiles; invert simultaneous CDF bounds. Three independent intervals miss a 5%-prevalence scene class with 85.74% probability, 59 intervals give at least 95% hit probability; this is a discovery illustration, not sufficient accurate P5 estimation or a fixed target. Allocate declared uncertainty across candidates/metrics/strata/prefixes or use anytime-valid finite-population confidence sequences with actual assumptions; independent held-out scoring remains necessary. No fixed arbitrary acceptance margin or calibration cohort.
- **Value and stopping.** The decision utility after observing evidence, not a second observation of hypervolume, should price the expected value of a new configuration, temporal refinement or independent qualification against measured incremental cost and downstream reserve. Integrate correlated outcomes and actual admission under the same candidate; separate signed displacement and positive-part EI, protect committed approvals. Valid conditional cost upper bounds/quantiles can bound deadline miss probability; historical average by itself cannot. Keep statistical/economic stopping in shadow until matched continuation on held-out titles quantifies missed meaningful recommendations.
- **Evaluation gates.** Matched equal-wall-time and equal-measurement comparisons of search 86/87, joint/marginal, transfer/target-only, adaptive/fixed temporal policy, exploration and shadow stop/continuation; freeze catalogue, hardware, metric, source, constraints, audit cost, provenance and source splits. Report all observed/rejected/censored/unpriced outcomes, actual sample→file discrepancy, independent verification, quality/savings/effort, time to first valid recommendation, common-oracle regret, confidence coverage, calibration and unresolved support. Existing evidence is not sufficient for global convergence, calibrated posterior intervals, all-title transfer benefit, or promotion of stopping policy. No unconditional proof can replace these measurements.

Relevant primary mathematical sources: Ru et al. (2020), Bayesian Optimisation over Multiple Continuous and Categorical Inputs; Waudby-Smith and Ramdas, Confidence Sequences for Sampling Without Replacement (arXiv:2006.04347); Bardenet and Maillard, Concentration Inequalities for Sampling Without Replacement (arXiv:1309.4029); Howard and Ramdas, Sequential Estimation of Quantiles (arXiv:1906.09712); Daulton et al., Parallel Bayesian Optimization of Multiple Noisy Objectives with Expected Hypervolume Improvement (arXiv:2105.08195); Sen et al., Multi-fidelity Black-box Optimization with Hierarchical Partitions (PMLR 89). These justify conditional methods and experiments, not claims that the current implementation has established their assumptions.

**Native single-file input integration (measurement 38, search 88).** The ordinary input path now binds stock decoder/probe operands as seekable read-only file descriptors, scopes every input to the fd protocol and uses the existing proved native reference clip before pinned scoring, including completion verification. Exact source container uses actual native metadata; ambiguous demuxer aliases require the existing matched target-mux evidence rather than a filename guess. Folder admission reuses the first actual probe and does not spend its video-job count on skipped non-video inputs. Short duration alone no longer causes rejection. Unsupported attached artwork is explicitly reported rather than dropped; actual artwork retention remains unqualified. The two focused policy/metadata tests passed on Windows (1.36 s, 264.15 MB peak parent private memory). One ordinary 1.5 s synthetic 320×240 MPEG-4 AVI protocol run passed (34.218 s total, 231.63 MB peak parent Node private memory, 10.21 GiB minimum physical headroom, 32.47 GiB commit headroom, 15,698 MiB GPU free). Real CUDA scoring returned finite nonzero mean/P5 at measurement 38; exact source bytes and identity remained unchanged, no fabricated independent selection. Non-video and external-reference concat input were rejected with structured exit 1. A preceding scratch-fixture-only failure stopped before measurement (missing isolated store/scratch); one corrected test was run. The exact short source has no qualified independent full-file selection, and the test does not prove full-file encode/verify, all decoders, all muxed artwork, Linux/macOS runtime, or release qualification. Preserve historical observations as historical evidence; do not reuse a different scoring/reference contract as current measurement 38.
**First actual unseen AVI discovery after input integration (search 88, measurement 38).** On one 245.2 s, 42,742,464 B MPEG-4 AVI development source, the ordinary CUDA-scored run completed at the requested 600 s search budget (606.000 s elapsed, exit 2/incomplete, no cancellation). Seventy-seven durable observations (71 NVENC AV1, two NVENC HEVC, four x265), ten measured size-fitting settings, and zero qualified recommendations or independent finalist audits. Three matched target-mux pairs over nine seconds measured retained rate 16,333.22 B/s and video allowance 157,983.52 B/s. Highest actual weighted symmetric-filtered size-fitting observation NVENC AV1 p5 CQ23.5 10-bit had mean/P5 93.27/87.92, primary raw 90.11/82.34 and estimated total saving 1.82%; another p6 CQ25.5 measured structural 92.61/87.23 and estimated saving 17.24%. Neither qualifies against ordinary 95/92 or provisional lower 93/88, including the primary quality requirement; none of the ten measured size-fitting points did. A single actual paired boundary refinement CQ31.5 extended from 3 to 4 seconds (structural mean +0.679, P5 +0.196, measured rate −16.5%), but no second comparable pair established the estimator or convergence. QSV source control reported an actual D3D11VA/QSV reverse hardware-map failure, explicitly rejected with no fallback. Resource minima: 7.77 GiB physical, 30.0 GiB commit headroom, GPU 15,447 MiB free; peak CPU 73%. Original bytes remained unchanged, no encoding or installed release. The observed concentration on NVENC AV1 and absence of a qualified point motivate the existing capability-domain, sampling and continuation work, not a claim of infeasibility or permission to weaken quality. Do not repeat this title without a new comparison scope.
