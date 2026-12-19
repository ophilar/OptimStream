# OptimStream qualification review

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
