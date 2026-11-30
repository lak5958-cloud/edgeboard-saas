# Fixed prospective study: December 1–14, 2026

Protocol version: `edgeboard-context-prospective-dec2026-v1`.

The coefficient manifest `PROSPECTIVE-CONTEXT-DEC2026-v1.json` was created on November 30 before the evaluation window. Its SHA-256 is `b1681658fdee3ecb78845ec7acb5b4ddefa8db7e34cf9ad5030ea2f1501a2017`. It contains aggregate training counts and fixed coefficients, not private per-selection forecasts.

Training uses 1,093 previously frozen, scored selections across 156 distinct games on 25 dates, November 2–27. Inputs and outcome verification must precede manifest creation. Retrospectively added features are excluded. Older November comparison outcomes have already been inspected and are now development/training data. They are not part of the new untouched window.

Nine sport/market/strategy fits meet the predeclared minimums: NBA counts calibration, workload, defense, pace and usage; NBA scoring calibration, workload, pace and usage. Other fits remain explicitly ineligible, including injury, combined and NFL groups. Each context strategy has a matched calibration-only control trained on the identical feature-complete rows. Minimums remain 100 selections, 30 games, five dates and 20 results of each class, with fixed regularization and equal game weights.

## Evaluation

Reserve Eastern slates December 1–14. Read the window once after it finishes. Apply the saved coefficients to original frozen features only; do not fit again. These are research shadow calculations from frozen inputs, not additional predictions advertised as having been published live. The active live model stays separate.

```sh
node scripts/prospective-evaluation.mjs evaluate /private/december-audits docs/PROSPECTIVE-CONTEXT-DEC2026-v1.json > /private/december-evaluation.json
```

`evaluate` cannot train coefficients. It reports game-weighted Brier error, log loss, sample sizes and matched calibration error. It excludes changes in source-model version, retrospectively reconstructed features, forecasts captured before manifest creation, and results whose verification precedes their forecast. Missing features are excluded from the corresponding paired comparison. Pushes and pending results are not binary wins or losses. Additional graded data can resolve pending outcomes later, but the manifest remains unchanged.

The existing production logger and grader continue collecting frozen inputs/outcomes. No new odds pulls, model promotion, threshold tuning, payment changes or scheduled production job are introduced by this study. A separate follow-up review is scheduled through ChatGPT; it is not a guarantee that all games will be graded by that time.

## Verification

All 273 tests and JavaScript syntax checks passed. Tests verify that later results cannot change the frozen coefficients, scoring cannot mutate the manifest, missing features are not imputed, and revised source models or reconstructed inputs are excluded. Running `freeze` again against an existing manifest fails instead of overwriting it.

At setup, the December evaluator correctly returns zero scored holdout selections because the window has not begun. No future accuracy or player-impact improvement is claimed.
