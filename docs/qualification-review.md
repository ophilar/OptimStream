# OptimStream qualification review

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
