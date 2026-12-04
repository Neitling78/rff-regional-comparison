SNAPSHOT: 2026-11-18-add-department
===================================
Adds an "+ Add department" button to the bottom of BOTH 55% tabs (next to
"Reset cities to default"), admin/PIN gated like every other editing control.

WHAT IT DOES
  A department you add is appended to the same dataset the built-in agencies
  live in, so it runs through the identical computeCity / computeTrue path, the
  same 18 elements, the same 55th-percentile maths and the same include/exclude
  checkbox. No special cases.
  - It starts UNCHECKED, so nothing moves until you tick the box.
  - Its 2026 / 2027 / 2028 raise cells render and edit like any other agency's.
  - Edit or remove it later from the pencil chip beside the Add button.
  - Saved in THIS BROWSER ONLY (localStorage key "rff_custom_agencies").
    It is not in the deployed source, will not follow you to another device,
    and is lost if site data is cleared.

VERIFIED 11/18/2026
  Build clean; no page errors. Added a test department at $12,000 base with a
  10% medic and a 3% 2027 raise: hourly $50.93, FF+Medic $13,596.00
  (12,000 x 1.03 x 1.10) - correct. Persisted across reload with its checkbox
  state. Edit and remove both work. Baselines unchanged:
    True Comp  8 agencies $17,851.11 / 11 agencies $17,425.86
    City LMA   8 agencies $14,430.61 / 11 agencies $14,249.45

TO RESTORE THIS BUILD
  cd ~/Development/rff-regional-comparison && cp snapshots/2026-11-18-add-department/agencyData.js snapshots/2026-11-18-add-department/ComparisonTool.jsx src/ && npm run deploy

TO GO BACK TO BEFORE THE ADD BUTTON
  cd ~/Development/rff-regional-comparison && cp snapshots/2026-11-17-after-3-agency-add/agencyData.js snapshots/2026-11-17-after-3-agency-add/ComparisonTool.jsx src/ && npm run deploy

TO GO BACK TO THE 9-AGENCY BUILD
  see snapshots/2026-11-17-before-3-agency-add/RESTORE-README.txt
