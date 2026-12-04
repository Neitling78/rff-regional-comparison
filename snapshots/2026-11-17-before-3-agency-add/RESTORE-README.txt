SNAPSHOT: 2026-11-17-before-3-agency-add
========================================
THIS IS THE ROLLBACK TARGET. The 9-agency build, exactly as it stood before
West Sacramento, Lodi and Davis were added on 11/17/2026.

Taken from the live src/ folder BEFORE any edit was made that day. Verified
byte-identical to the files as they stood at the start of the session.

  agencyData.js       209,160 bytes   9 agencies   sha256 starts bc02319aaf77d2b7
  ComparisonTool.jsx  269,082 bytes                sha256 starts fe3192b8dabbe6b1

TO ROLL BACK TO THIS (paste as one line):

  cd ~/Development/rff-regional-comparison && cp snapshots/2026-11-17-before-3-agency-add/agencyData.js snapshots/2026-11-17-before-3-agency-add/ComparisonTool.jsx src/ && npm run deploy

Then wait about 60 seconds and hard refresh with Cmd+Shift+R. A plain refresh
is not enough - GitHub Pages caches hard.

WHAT ROLLING BACK UNDOES
  - West Sacramento, Lodi and Davis disappear from the City 55% and True 55% tabs
  - The 55th percentile returns to 8 comparison agencies, interpolating at
    position 3.85 (only #4 and #5 set the figure)
  - The "Reset cities to default" button goes back to saying "Reset all cities on"
  - The Engineer / Captain / BC tabs are unaffected either way - the three new
    agencies were deliberately held out of those

YOUR SAVED CHECKBOX STATE IS SAFE EITHER WAY
  The browser stores your checkbox selections in localStorage under
  "rff_agencies_on". Both builds filter that saved list against the agencies
  they actually know about, so rolling back simply ignores the three new names
  and rolling forward again finds them unchecked. Nothing needs clearing.

THE OTHER DIRECTION
  To go back to the 12-agency build, see
  snapshots/2026-11-17-after-3-agency-add/RESTORE-README.txt

CAUTION - DO NOT USE THE OLD DEPLOY COMMAND
  The deploy command stored in the Cowork project instructions begins by copying
  agencyData.js and ComparisonTool.jsx FROM the Desktop workspace folder INTO
  src/. The Desktop workspace copies are still the old 9-agency version and were
  NOT updated on 11/17/2026. Running that command overwrites src/ with stale
  files. Use "npm run deploy" on its own, or one of the restore commands above.
