SNAPSHOT: 2026-12-01-recruit-v3-no-specialops
=============================================
Fixes a REAL BUG on the Recruitment tab and removes the Special Operations column,
per Abram 12/1/2026: "a new member will not have hazmat or rescue pay."

THE BUG
  recruitDataset() correctly set special:{z:1} for every agency, but computeTrue lets
  a per-cell edit override the dataset:
      const special = (edit && edit.specialPct != null) ? B*edit.specialPct : specialNative;
  The Special Operations / Longevity / Other Pay editors on the City 55% and True 55%
  tabs were being passed straight through, so Roseville's 5% operational incentive
  re-inflated its own row - $427.31 on Roseville while every other agency read $0.00.
  It inflated ROSEVILLE ONLY, i.e. in the direction that made Roseville look better and
  understated the gap.

THE FIX
  stripEarned() removes specialPct, longevityPct and otherAmt from both edit objects
  before they reach buildTrueComp, for this tab only. The other tabs are untouched.
  The Special Operations column is also dropped from the Recruitment view (22 columns
  now instead of 23) - it is zero for everyone and only invites the misreading that it
  was counted. Ed/Cert Incentive and Longevity 10yr are KEPT at $0, because showing
  them at zero is the point: a day-one hire has earned none of it.

EFFECT (default 8-agency comparison set)
  Roseville day-one total   $11,824.88  ->  $11,462.74   (-$362.14)
  Roseville gap to 55th        -$728.66  ->  -$1,090.80
  55th percentile            $12,553.54  ->  $12,553.54   (UNCHANGED - Roseville is
                                                           excluded from it, and no
                                                           comparable carried an edit)
  No other agency's total moved, which confirms the leak was Roseville-only.

  The drop is $362.14 rather than the full $427.31 because specialty pay sits inside
  the PERS base (E + ed + special + longevity), so removing it also claws back
  0.1525 x $427.31 = $65.17 of the PERS deduction. 427.31 - 65.17 = 362.14. Verified.

VERIFIED
  esbuild clean. All 13 tabs render for a public visitor, zero page errors.
  Other tabs untouched: City LMA 55th $14,430.61, True Comp 55th $17,851.11.

TO RESTORE THIS BUILD
  cd ~/Development/rff-regional-comparison && cp snapshots/2026-12-01-recruit-v3-no-specialops/agencyData.js snapshots/2026-12-01-recruit-v3-no-specialops/ComparisonTool.jsx src/ && npm run deploy

PREVIOUS BUILDS
  2026-12-01-recruit-v2-true55-template          (has the specialty-pay leak)
  2026-12-01-recruitment-public-davis-fixed      (bespoke recruit table)
  2026-11-18-add-department                      (before the Recruitment tab)
