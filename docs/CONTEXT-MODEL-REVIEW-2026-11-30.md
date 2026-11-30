# Context-model review: November 30, 2026

Washington's missing statistics came from a WAS/WSH identity mismatch between sportsbook and ESPN data. Canonical normalization now joins both. Its last ten sourced current-season games before the November 30 matchup show 111.5 PPG scored, 119.9 PPG allowed and 13.6 opponent threes made per game (snapshot through November 28). Unknown values render an empty track rather than a full bar, and opponent-category cards now have the missing layout rules.

## Frozen evaluation

Source: existing private, graded, immutable shortlist/watchlist forecasts for November 2–27. All 26 cached slate reports were read; 25 contain scored observations. Source forecasts and features were captured pregame. Newly fitted candidates are retrospective holdout evaluations, not immutable live predictions. No odds-provider requests were made and no historical lines were fabricated. Forecast and outcome eligibility checks remain those of the existing audit. Across those reports: 1093 deduplicated scored selections from 156 games.

November 26–27 were reserved before this expanded comparison; model fitting uses earlier dates only and requires outcome verification before the first reserved forecast. The reserved reports have 59 rows: 53 scored and six still pending, across seven games. Each context strategy is fitted separately by sport and market family with fixed regularization. Minimum training is 100 feature-complete selections, 30 distinct games, five dates, and 20 observations of each result class. These experimental thresholds do not certify predictive value.

Brier error below is weighted equally by game. Lower is better. Calibration-only comparisons use exactly the same feature-complete training rows and held-out selections as the corresponding context model. Selection counts across books/alternate lines are correlated and are not independent sample sizes.

| Candidate | Holdout selections | Holdout games | Candidate Brier | Same-sample calibration Brier | Active model Brier |
| --- | ---: | ---: | ---: | ---: | ---: |
| calibration | 41 | 6 | 0.242646 | 0.242646 | 0.332105 |
| workload | 38 | 6 | 0.240319 | 0.240442 | 0.337186 |
| defense | 0 | 0 | Unavailable | Unavailable | Unavailable |
| pace | 38 | 6 | 0.241624 | 0.241622 | 0.337186 |
| usage | 38 | 6 | 0.240377 | 0.240442 | 0.337186 |
| injury | 0 | 0 | Unavailable | Unavailable | Unavailable |
| combined | 0 | 0 | Unavailable | Unavailable | Unavailable |

## Interpretation and remaining gaps

The apparent gain versus the active forecast is mainly calibration, not proof that pace or matchup information adds predictive value. Pace is slightly worse than the matched calibration-only control; the workload/usage differences are tiny on only six NBA holdout games. No model was automatically promoted, no live forecast was rewritten, and no winning-percentage tuning occurred. This review does not establish profitability or cover every historical season game.

Defense has at most 75 eligible training selections across 26 games in its largest sport/market-family group. Injury has at most 49 across 15 games; combined context has three across two games. Historical feature coverage and contemporaneous outcome-verification timestamps limit these models. Older missing features must not be backfilled into frozen forecasts using information obtained later. Further dated injury, confirmed lineup and projected-workload snapshots are needed; a current injury list is not a historical training set.

The Research comparison now checks up to 28 completed slates, reserves the last two before reading outcomes for the run, prefers cached grades, and explains feature, sample and verification blockers. Numerical context models remain research-only until a reviewed, versioned promotion has adequate held-out evidence.
