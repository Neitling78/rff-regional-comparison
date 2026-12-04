SNAPSHOT: 2026-12-01-recruitment-public-davis-fixed
===================================================
Two changes on top of 2026-12-01-recruitment-tab:

1. RECRUITMENT TAB IS NOW PUBLIC. It no longer carries private:true and its render
   no longer requires admin, so a visitor with no PIN sees three tabs:
   City 55%, True 55%, Recruitment.

2. DAVIS BENEFIT DATA WRITTEN IN, replacing placeholder zeros carried since 11/17.
   All from the 11/18 MOU extraction (Res. 25-069) and Res. 26-110:
     base      $10,913.74 -> $11,186.59   (Res. 26-110 eff. 7/6/2026)
     longevity {z:1} -> 5.0%  (Sec.1.5: 2.5% at 5 yrs PLUS 2.5% at 10 - the study
                               element is "Longevity Pay (Year 10)", so 5.0%)
     medical   0 -> $3,087.84 (Sec.15, 100% of the Kaiser family premium)
     eeRHS     {z:1} -> -3.0% (Sec.16.1.1, IRC 115 irrevocable trust)
     uniform   0 -> $1,000    (Sec.3)
     holiday   0 -> 156.8 hrs (Sec.8.2 134.4 + Sec.8.3 floating 22.4)
     vacation  0 -> 257.6 hrs (Exhibit B, 20th yr+)
     sick      0 -> 134.4 hrs (Sec.14, 11.2 hrs/month, flat)
     r27       0 -> 2% floor, editable (Sec.1.3 CPI COLA 2-4%, eff. 7/1/2027,
                               BEFORE the 9/1/2027 survey date, so it counts)
     medic / deferred confirmed as VERIFIED zeros, not blanks.
   20 field notes written, each citing its MOU section.

EFFECT MEASURED 12/1/2026
   Davis recruit total   $8,487.91  -> $11,324.75
   Davis City-method     $11,071.99 -> $14,891.82
   BUT: Davis still has pers = 0. At any realistic PEPRA member rate (12.25-15.25%)
   Davis drops OUT of the interpolation bracket and the all-11 City 55th settles at
   $14,100.72 - exactly the November figure. The apparent +$258.81 improvement is
   entirely an artifact of the missing PERS rate. The Davis fix matters for accuracy
   and for the Recruitment tab; it does NOT change Roseville's LMA position.

STILL UNSOURCED AND NOW PUBLIC - READ BEFORE DEPLOYING
   The Total Comp column is not reliable for three agencies, and this tab is now
   visible to anyone, including the City:
     * West Sacramento  pers = 0  -> OVERSTATED by roughly $1,700/mo. It sits at #3
       on the City method, INSIDE the interpolation bracket, so correcting it would
       pull the 55th percentile DOWN. This is now the single largest distortion.
     * Davis            pers = 0  -> overstated by roughly $1,440/mo (outside bracket)
     * Lodi             med = 0, dv = 0, pers = 0 - medical is not computable from
       its MOU at all (90% of the LOWEST-cost CalPERS HMO in ZIP 95240, no dollar
       figure stated)
     * Davis medical assumes CalPERS REGION 1 for Yolo County - NOT CONFIRMED
     * Sac Metro Step 1 is DERIVED (top step / 1.05^4) and its entry vacation came
       from a model summary, not verbatim MOU text - both marked * on the tab
     * Sacramento City holiday hours are a top-tier figure and overstate a recruit
   The STARTING PAY column is sound for all twelve. The TOTAL COMP column is not.

TO RESTORE THIS BUILD
  cd ~/Development/rff-regional-comparison && cp snapshots/2026-12-01-recruitment-public-davis-fixed/agencyData.js snapshots/2026-12-01-recruitment-public-davis-fixed/ComparisonTool.jsx src/ && npm run deploy

TO PUT THE TAB BACK BEHIND THE PIN
  In ComparisonTool.jsx change the recruit line in METHODOLOGIES back to
    { id: "recruit",   label: "Recruitment", active: true, private: true },
  and restore the admin guard:
    {activeMethodology === "recruit" && admin && (() => {

TO GO BACK TO BEFORE THE RECRUITMENT TAB
  cd ~/Development/rff-regional-comparison && cp snapshots/2026-11-18-add-department/agencyData.js snapshots/2026-11-18-add-department/ComparisonTool.jsx src/ && npm run deploy
