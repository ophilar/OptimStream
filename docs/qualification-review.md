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

1. Freeze the four sources, tools, device configuration, scoring model, timing mode and 180-second search budget. Use one predeclared sampling plan per title. Before either arm, run the following once per fresh destination using the same source plan. The seed tool reads only the sampling plan. It requires a new destination with an existing parent.

   ```powershell
   node scripts/seed-qualification-plan.mjs $sourceDatabase $samplingPlanKey $newProfile
   ```

   Bind both OptimStream data directory variables to the same new profile for that arm. Never point a qualification run at the live library cache. Compare the emitted plan digests. Verify actual tuning and ordered audit windows, inclusion probabilities, metric and measurement scopes, and the digest of ordered catalogue coordinates. Instrument an older comparison build to emit the same catalogue digest if absent. A count alone cannot establish parity.

2. Run cold then warm per arm, alternating arm order across titles. Use isolated stores and retain all 16 results, including failures. Compare against a named runnable control with the baseline initialization defect corrected, or explicitly keep the historical baseline failures as missing comparisons. Cold runs must have zero reused measurements. Check warm reuse against eligible exact observations. Record probe time, reserve, actual audit wall time, blocks, replacements, concurrent batches, outstanding actions and stop reason. A deadline can coexist with an audited selection. It cannot prove convergence.

3. For repeated Lower Decks coordinates, issue cold and warm approvals in the same profile. Validate both after warm discovery, including a case with different audit timings. Altering the command, source, metric, panel or approval must still fail. Test missing and changed tuning observations separately. Verify no reserved block is consulted before nominations freeze. Use new independent evidence if prior outcomes influenced the decision.

4. Run only current independently approved selections, each to a new output path. Protocol 2 encode-selection accepts optional integer encodeTimeoutSeconds and verificationTimeoutSeconds from 1 through 86400. Set both explicitly for reproducibility. Budget for quality, packet analysis, stream checks and full decode together and give the outer supervisor sufficient headroom. Test deliberate interruption at each stage and confirm no incomplete file is published. Staged bytes and completed matched scores are diagnostic only.

5. Require measured positive container savings, unchanged source, retained streams and metadata, full decode, range and grain checks, matched primary and denoised scores, independent output windows and successful publication checks. Report the primary and pooled comparisons separately at full precision. Record rejections and test the next independently qualified choice. Preserve originals throughout. Test a complete keep-original result separately from a run with insufficient evidence.

6. For convergence tests, use matched longer runs and replay withheld later observations to measure missed improvements and premature stops. Verify unsupported actions remain unpriced. Report economic stopping, statistical coverage and output acceptance independently. Certification additionally needs a frozen policy, independently authenticated disjoint title cohorts, complete reference trajectories, a numerical error bound, passing held-out coverage and current-run simultaneous bounds. The four-title comparison cannot supply that certificate.
