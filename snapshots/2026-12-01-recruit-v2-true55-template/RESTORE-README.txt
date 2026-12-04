SNAPSHOT: 2026-12-01-recruit-v2-true55-template
===============================================
The Recruitment tab rebuilt as a TRUE PEER of City 55% / True 55%, per Abram 12/1/2026.

HOW IT WORKS NOW
  recruitDataset() in agencyData.js rewrites the dataset for a day-one hire and hands
  it to the SAME buildTrueComp() the True 55% tab uses. Same elements, same columns,
  same PERCENTILE(agencies, 0.55) maths, same include/exclude checkboxes. No bespoke
  table and no special-case arithmetic.

  Exactly four things change from the True 55% tab, and nothing else:
    1. base -> Step 1 of the first WORKING firefighter class. Academy, recruit and
       trainee classes excluded. The class used is named on every row.
    2. ed / special / longevity -> ZERO. A day-one hire has earned none of them.
       Paramedic pay STAYS, and EMT pay stays where the MOU lets the two stack
       (Sac Metro 5%+9.30%, Cosumnes $550+1%+2.5%, Fairfield 10%+2.5%, Vacaville 2%).
       Rocklin excluded - its MOU bars EMT pay for paramedics.
    3. vacation -> ENTRY accrual tier. Sick and holiday UNCHANGED, because no
       comparable agency tiers those by seniority.
    4. deferred comp -> kept for every agency EXCEPT Roseville, whose 3% does not
       begin until completion of year 5 (Ch.4 Art.V B) while the others pay day one.
  Roseville also gets its service-conditioned RHS corrected: $0 City RHS (starts at
  5 years) and 1% rather than 5% employee RHS (ramps 1%/yr to the cap). West
  Sacramento's employer RHS drops to $25/mo, its first-five-years figure.

  "Top Step At Year" column REMOVED per Abram. "Steps" kept, red at 8 or more.

RESULTS (default 8-agency comparison set, verified 12/1/2026)
    55th percentile, day one   $12,553.54
    Roseville day one          $11,824.88      gap  -$728.66
    El Dorado Hills $14,514.46 | Sac Metro $13,963.19 | West Sac $13,166.97
    Vacaville $12,817.34 | Davis $12,787.25 | Fairfield $12,575.84
    Cosumnes $12,427.15 | ROSEVILLE $11,824.88 | Folsom $11,634.76
    Sac City $11,274.36 | Rocklin $11,009.62 | Lodi $8,894.99
  Roseville is 8th of 12 on day one and has the 2nd-longest ladder (9 steps; only
  Rocklin's 10 is longer). Five of the twelve finish in 5 steps.

TAB IS PUBLIC - a visitor with no PIN sees City 55%, True 55% and Recruitment.

STILL UNSOURCED (all flagged on the tab or in the field notes)
  * West Sacramento, Lodi and Davis all have pers = 0. They are DEFAULT OFF so they
    do not touch the percentile, but their totals are overstated by roughly
    $1,000-$1,700/mo if anyone checks them on.
  * Lodi med = 0 - not computable from its MOU (90% of the LOWEST-cost CalPERS HMO
    in ZIP 95240, no dollar figure stated).
  * Davis medical assumes CalPERS REGION 1 for Yolo County - unconfirmed.
  * Sac Metro Step 1 derived (top step / 1.05^4); entry vacation from a model
    summary, not verbatim MOU text. Both marked * on the tab.
  * Sacramento City holiday hours are a top-tier figure and overstate a recruit.
  Three CalPERS valuations remain the highest-value missing data in the project.

VERIFIED
  esbuild clean. All 13 tabs render for a public visitor, zero page errors.
  Percentile hand-checked: ascending over the default 8, position 0.55x7 = 3.85,
  $12,427.15 + 0.85 x ($12,575.84 - $12,427.15) = $12,553.54.
  Other tabs untouched: City LMA 55th $14,430.61, True Comp 55th $17,851.11.

TO RESTORE THIS BUILD
  cd ~/Development/rff-regional-comparison && cp snapshots/2026-12-01-recruit-v2-true55-template/agencyData.js snapshots/2026-12-01-recruit-v2-true55-template/ComparisonTool.jsx src/ && npm run deploy

TO GO BACK TO THE BESPOKE RECRUITMENT TABLE
  cd ~/Development/rff-regional-comparison && cp snapshots/2026-12-01-recruitment-public-davis-fixed/agencyData.js snapshots/2026-12-01-recruitment-public-davis-fixed/ComparisonTool.jsx src/ && npm run deploy

TO GO BACK TO BEFORE THE RECRUITMENT TAB
  cd ~/Development/rff-regional-comparison && cp snapshots/2026-11-18-add-department/agencyData.js snapshots/2026-11-18-add-department/ComparisonTool.jsx src/ && npm run deploy
