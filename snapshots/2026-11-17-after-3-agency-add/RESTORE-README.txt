SNAPSHOT: 2026-11-17-after-3-agency-add
=======================================
The 12-agency build. West Sacramento, Lodi and Davis added to the City 55% and
True 55% tabs on 11/17/2026, each with a working include/exclude checkbox and
each DEFAULTED OFF.

  agencyData.js       248,532 bytes   12 agencies   sha256 starts 4f5d1dc0fa50c363
  ComparisonTool.jsx  270,490 bytes                 sha256 starts cc91f3cc6346c691

TO RESTORE THIS BUILD (paste as one line):

  cd ~/Development/rff-regional-comparison && cp snapshots/2026-11-17-after-3-agency-add/agencyData.js snapshots/2026-11-17-after-3-agency-add/ComparisonTool.jsx src/ && npm run deploy

Then wait about 60 seconds and hard refresh with Cmd+Shift+R.

WHAT IS IN THIS BUILD
  Three new rows on both 55% tabs, all three starting UNCHECKED:
    West Sacramento  top step $11,044.00/mo   monthly total $15,508.91
    Davis            top step $10,913.74/mo   monthly total $11,071.99
    Lodi             top step  $9,137.71/mo   monthly total $10,818.36

  Measured effect of checking all three on, read off the live tool at its
  default settings on 11/17/2026:
    City LMA 55th:        $14,430.61  ->  $14,249.45   (-$181.16)
    True Total Comp 55th: $17,851.11  ->  $17,425.86   (-$425.25)
  Including them LOWERS Roseville's ask, largely because their unsourced fields
  are carried as zero. Neither figure is usable until those fields are sourced.

WHY ALL THREE START UNCHECKED
  Every one of the three is missing its CalPERS PEPRA member rate, which the
  tool subtracts as the employee's out-of-pocket. Carrying it as zero overstates
  their net pay and pushes the 55th percentile UP, in Roseville's favour - the
  kind of error the City would find. On top of that:
    Lodi  - medical contribution is NOT computable from its MOU. The City pays
            90% of the LOWEST-cost CalPERS HMO in ZIP 95240, the inverse of the
            study's "most expensive plan" element, and the MOU states no dollar
            amount. Dental, vision and the employee MERP amount are also blank.
    Davis - the MOU could not be retrieved at all. EVERY benefit field is a
            placeholder zero. Davis's monthly total is NOT a usable number.
    West Sacramento - the most nearly complete of the three. Only the PERS
            member rate, life insurance and LTD are unsourced.
  Each row's notes say exactly what is missing and why it matters. Open the note
  icon on any cell.

TO FINISH THE THREE AGENCIES
  1. CalPERS June 30, 2025 actuarial valuations - PEPRA Safety Fire member rate
     for West Sacramento, Lodi and Davis (all three missing)
  2. Davis Fire Local 3494 General Unit MOU 01.2025-06.2028
     cityofdavis.org/home/showpublisheddocument/20494/638878238816370000
  3. Davis salary table 7-6-26, Resolution 26-110
     cityofdavis.org/home/showpublisheddocument/22060/639214380701030000
  4. Lodi - CalPERS 2027 lowest-cost HMO premium for ZIP 95240, plus Lodi's
     dental and VSP premium figures and the employee MERP contribution amount
  5. West Sacramento 26-27 and 27-28 published salary schedules, to replace the
     derived roll-forward currently in the base

TO ROLL BACK TO THE 9-AGENCY BUILD
  See snapshots/2026-11-17-before-3-agency-add/RESTORE-README.txt

CAUTION - DO NOT USE THE OLD DEPLOY COMMAND
  The deploy command stored in the Cowork project instructions begins by copying
  from the Desktop workspace folder into src/. Those Desktop copies are still
  the old 9-agency version. Running it overwrites this build with stale files.
  Use "npm run deploy" on its own, or a restore command above.
