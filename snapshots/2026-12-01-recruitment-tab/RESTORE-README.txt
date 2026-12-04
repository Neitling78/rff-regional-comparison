SNAPSHOT: 2026-12-01-recruitment-tab
====================================
Adds a 13th tab, "Recruitment" (admin/PIN gated, in the methodology dropdown).

WHAT IT SHOWS
  What a brand-new Firefighter/Paramedic is paid on day one at each agency.
  - Step 1 of the first WORKING firefighter class. Academy, recruit and trainee
    classes excluded; the class used is named on every row.
  - Paramedic pay included. EMT pay added ONLY where the MOU lets them stack:
    Sac Metro (5% EMT + 9.30% medic), Cosumnes ($550 + 1% + 2.5% EMT), Fairfield
    (10% + 2.5%), Vacaville (2% differential). Rocklin excluded - its MOU bars
    EMT pay for paramedics.
  - NO education, specialty or longevity: a day-one hire has none.
  - Leave at the ENTRY tier, not max accrual.
  - PEPRA rates. Benefits otherwise unchanged except where service-conditioned.
  - Today's published schedules, no future raises - what a recruit is quoted.
  Sorted by STARTING PAY. Total comp is the last column.

RESULTS (verified 12/1/2026)
  Starting pay:  Fairfield $9,749.45 > EDH $9,391.20 > Vacaville $9,209.63 >
                 Sac Metro $9,023.49 > Sac City $8,606.31 > Cosumnes $8,596.09 >
                 West Sac $8,547.00 > ROSEVILLE $8,546.26 (8th of 12) >
                 Davis $8,366.59 > Folsom $8,077.37 > Rocklin $7,957.17 > Lodi $7,348.38
  Roseville is $1,203.19/mo behind the top on day one, and 74 CENTS behind West
  Sacramento, whose firefighters need only an EMT.
  Roseville has the 2nd-longest ladder: 9 steps, top step in year 8. Only Rocklin
  is longer (10 steps, year 9). EDH, Fairfield, Vacaville, Lodi and Davis: 5 steps.

ENTRY-TIER VACATION sourced this session
  Vacaville 96 | Fairfield 112 | Sac City 112 | Davis 123.2 | West Sac 144 |
  Lodi 144 | Sac Metro 168* | Roseville 168 | Rocklin 178 | EDH 180 |
  Cosumnes 216 | Folsom 292.08

TWO THINGS FLAGGED ON THE TAB (marked *)
  1. Sac Metro Step 1 $7,894.57 is DERIVED - top step $9,595.90 / 1.05^4, using the
     5-step/5%-per-step structure Abram supplied. No usable Metro salary schedule
     has ever been produced for this project. Its entry vacation (168) came from a
     model summary of the MOU PDF, not verbatim text.
  2. Sacramento City's holiday accrual is tied to its vacation tier, so the holiday
     hours carried elsewhere in the tool are a TOP-TIER figure and overstate a
     recruit. Not corrected.

KNOWN LIMITATION - THE TOTAL COMP COLUMN FOR THREE AGENCIES
  West Sacramento, Lodi and Davis still carry placeholder zeros for fields never
  written into agencyData.js after the 11/18 MOU extraction. All three have pers=0
  (which OVERSTATES them by roughly $950-$1,100/mo) and Lodi and Davis have med=0
  (which UNDERSTATES Davis by about $3,088 - its MOU pays 100% of the Kaiser family
  premium). Their STARTING PAY column is sound; their TOTAL COMP column is not.
  Fixing this is the next job.

VERIFIED
  esbuild clean. All 13 tabs render, zero page errors. Arithmetic hand-checked:
  Fairfield 35.7123 x 242.6667 = 8,666.18; Cosumnes 550 + 3.5% of 7,774 = 822.09;
  Sac Metro 14.3% of 7,894.57 = 1,128.92; Rocklin flat 650 with EMT excluded.
  Baselines unchanged: City LMA 55th $14,430.61, True Comp 55th $17,851.11.

TO RESTORE THIS BUILD
  cd ~/Development/rff-regional-comparison && cp snapshots/2026-12-01-recruitment-tab/agencyData.js snapshots/2026-12-01-recruitment-tab/ComparisonTool.jsx src/ && npm run deploy

TO GO BACK TO BEFORE THE RECRUITMENT TAB
  cd ~/Development/rff-regional-comparison && cp snapshots/2026-11-18-add-department/agencyData.js snapshots/2026-11-18-add-department/ComparisonTool.jsx src/ && npm run deploy
