SNAPSHOT 2026-12-04-hazmat-toggle
=================================
Taken after the City-LMA hazmat/rescue toggle was added, built and deployed.
Live at neitling78.github.io/rff-regional-comparison/  (bundle index-BAZMOnQV.js)

WHAT IS IN THIS SNAPSHOT
  ComparisonTool.jsx   admin toggle "Metro + Sac City hazmat/rescue" on the City
                       55% tab; also carries the My Paycheck / Pay Audit tabs
  agencyData.js        LMA_SPECIAL_COMPS + lmaSpecialPct(); Vacaville Recruitment
                       entry corrected to Firefighter/Paramedic II (7085) Step 1
  PaycheckTool.jsx     My Paycheck / Pay Audit
  paystubParser.js     paystub parsing
  main.jsx             entry point

VERIFIED STATE OF THE TOGGLE (City 55% tab, admin only, default OFF)
  OFF   raise needed 2.66%   55th percentile $14,430.61
        Sac Metro $14,508.25   Sac City $13,990.64
  ON    raise needed 4.6%    55th percentile $14,652.67
        Sac Metro $15,096.00   Sac City $14,459.98
  Roseville is $14,128.82 in BOTH states - the toggle never changes Roseville.

WHY ONLY THOSE TWO AGENCIES
  MOU Ch.2 Art.I A(3) names the element "Maximum Education/Certification Pay
  Available to All Employees (including Hazmat and Rescue)". computeCity defaults
  the operational incentive to ZERO for every agency and honours only an explicit
  operationalPct override, which the UI passes for Roseville alone - so Roseville's
  5% is measured and no comparable agency's is, though five of the eight pay it.
  Sacramento Metro (7%) and Sacramento City (5%, their MOU Sec. 15.4(b)) are the
  two whose certification reaches the workforce generally rather than a fixed
  number of task-force slots. They also hold 4th and 5th place - the interpolation
  bracket - so they are the ONLY agencies whose inclusion moves the 55th percentile.
  Adding Vacaville, Folsom and Fairfield changes the result by exactly $0.00.

OPEN / UNVERIFIED
  Sacramento Metro's 7% is the dataset's figure. Their Article 50 is not legible
  in any published copy of their MOU. Worth 1.34 points on its own - close this
  before the figure is quoted to the City.
  Sacramento City's 5% is assignment pay (Sec. 15.4(b), "regularly assigned to a
  HAZMAT company"). Their broadly-open tier is the 2.5% certificate pay of
  Sec. 15.4(d), capped at sixty employees. On that conservative reading the raise
  owed is 4.31% rather than 4.62%.

RESTORE
  cp ~/Development/rff-regional-comparison/snapshots/2026-12-04-hazmat-toggle/*.js* \
     ~/Development/rff-regional-comparison/src/ && \
  cd ~/Development/rff-regional-comparison && npm run deploy
  Then wait ~60s and hard refresh (Cmd+Shift+R).
