# Historical context enrichment, November 30, 2026

## Completed work

The production candidate logger now supports additive opposing-team allowance totals for combined props (points + assists, points + rebounds, rebounds + assists, points + rebounds + assists, steals + blocks, rushing + receiving yards). Every component must be measured. Missing values are never treated as zero. This repairs candidate-feature coverage; it does not change the active numerical win model. These are team-wide totals, not defense against one player or position.

`scripts/archive-nba-injuries.mjs` obtains one official NBA report preceding the earliest NBA capture in each saved slate, reuses downloaded PDFs, checks the PDF header against the URL timestamp, and preserves SHA-256 hashes and unsubmitted-team notices. It requires Poppler's `pdftotext`. The source audit obtained 23 reports with 2,147 listed player statuses and no failed downloads/parses. Missing names never become a healthy designation. G League assignments are retained in the source archive but excluded from injury-experiment absence counts.

The downloaded nflverse 2026 injury CSV has 3,834 rows covering 32 teams and weeks 1–12. Its actual columns contain no report timestamp, despite the documentation listing a modification-date field. The release hash matches the downloaded file. It is not eligible to establish availability before an exact historical forecast. No injury effect is fabricated from that file.

Source URLs, timestamps, report counts and hashes are in `HISTORICAL-SOURCE-INVENTORY-2026-11-30.json`. Raw PDFs, private forecasts and private per-selection reconstructions are not published in the repository.

## Reconstruction and comparison

`scripts/replay-context.mjs` reads local frozen audits and sourced team history. It deep-copies the audit rows, preserves original probabilities and frozen features, and fills missing context only in the separately labeled reconstruction. Target-game statistics never enter the numerical inputs. Target fixture identity is joined to the historical frozen roster, including NBA games whose UTC date falls on the following day. Conflicting opponent identity blocks the join.

Two modes are reported: strict input observation before capture, and exploratory earlier-game dates without proven observation timestamps. Optional official NBA reports join by historical team, opponent, Eastern game date and normalized player name. Reports must precede capture and be no more than two hours old. A download today is never mislabeled as a historical fetch.

The 26 saved slates contain 1,137 raw rows and 1,093 scored deduplicated selections across 156 games. Historical context joins 1,026 raw rows; 71 lack eligible frozen identity and 40 lack an eligible fixture. Strict reconstruction adds no new defense or pace features: the currently downloaded team rows were observed or revised after the historical captures, so their current values cannot be certified by an earlier first-seen timestamp alone. Existing frozen features remain usable. Date-only reconstruction adds defense to 800 and pace to 61. Source-observation rejection counts are row/input pairs, not distinct games. Official injury reports join 412 rows, but add only 12 previously unavailable listed own-player statuses. Many unlisted players remain unknown under the current conservative injury model.

The November 26–27 comparison window was already inspected in the previous review. It is development evidence, not a newly untouched holdout. Models retain the existing sport/market-family training groups, fixed ridge regularization, game weights and minimum sample rules. Calibration controls are fitted on exactly the same feature-complete training selections and evaluated on the same test selections.

| Exploratory date-only candidate | Test selections | Games | Candidate Brier | Matched calibration Brier |
| --- | ---: | ---: | ---: | ---: |
| Defense allowance | 41 | 6 | 0.243946 | 0.243845 |
| Pace | 41 | 6 | 0.243848 | 0.243845 |

Lower Brier is better. Neither context adjustment improves on its calibration control in this small comparison. Active-model Brier is 0.332105 on those same 41 selections, so most apparent benefit versus the active forecast is calibration. Strict observation-before-capture data still cannot fit an eligible defense model; injury and combined models remain below their eligibility requirements in both modes. No live model is promoted and no hit-rate improvement is claimed.

## Reproduce

```sh
node scripts/archive-nba-injuries.mjs /private/saved-audits /private/nba-reports
node scripts/replay-context.mjs /private/saved-audits /private/workspace-meta.json 2026-11-26 /private/nba-reports/manifest.json > /private/reconstruction-report.json
npm test
npm run check
```

Both tools are offline research workflows apart from public NBA PDF downloads. They make no odds API requests, require no production keys, and do not upload or overwrite frozen predictions or billing data.

Validation: all 270 automated tests passed. New tests cover combined-stat completeness, historical input cutoffs and revisions, unchanged frozen inputs, UTC/Eastern fixture dates, conflicting opponents, daylight saving time, report-header mismatches, future reports, unsubmitted teams and unknown player availability.

## Next validation boundary

Keep December 1–14, 2026 results out of model selection for this iteration. Use data available before December 1 to fit any candidate, preserve its version/coefficients before evaluation, and assess the entire declared window once. Continue reporting distinct games, calibrated probability error, priced-market coverage and matched controls. This document defines a prospective evaluation boundary; it does not claim a model has already been fitted for that window or create a new scheduled job.

Remaining work includes dated historical player workloads joined to teammate availability, adequate injury-specific training samples, reliable position-specific defense, and authentic missing sportsbook prices. Existing immutable live monitoring continues. The current evidence does not justify guessed player-impact percentages or automatic tuning from winning percentages.
