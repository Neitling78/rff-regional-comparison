// paystubParser.js — reads the City of Roseville "Statement of Earnings, Deductions and
// City Contributions" layout from rows of text cells, and turns it into a summary.
//
// Built and checked against ten real stubs (one Fire Engineer, Classic PERS,
// July–Dec 2026) supplied with the member's consent. Those stubs are NOT in this repo
// and must never be added to it.
//
// What is read straight off the stub is reported as fact. What is worked out from it
// (PERS-reportable pay, incentive percentages) is labelled "derived" in the UI, along
// with how it was derived.

export function money(s) {
  if (s == null) return null;
  let t = String(s).replace(/\s+/g, "");
  if (!/^\(?-?\$?-?\(?[\d,]*\.?\d+\)?-?$/.test(t)) return null;
  const neg = t.includes("-") || /^\(.*\)$/.test(t);
  const n = parseFloat(t.replace(/[^\d.]/g, ""));
  return isNaN(n) ? null : (neg ? -n : n);
}
const round2 = n => Math.round(n * 100) / 100;
const close = (a, b, tol = 0.02) => Math.abs(a - b) <= tol;

const SECTION_HEADERS = [
  [/^Hours Paid$/i, "hours"],
  [/^Leave Balances$/i, "leave"],
  [/^Gross Earnings and Imputed Earnings$/i, "earn"],
  [/^Pretax Deductions$/i, "pretax"],
  [/^Employee Tax Deductions$/i, "tax"],
  [/^Involuntary and Voluntary Deductions$/i, "vol"],
  [/^Miscellaneous Information$/i, "misc"],
  [/^City Contributions$/i, "city"],
  [/^Summary$/i, "summary"],
  [/^Check\/Deposit #$/i, "deposits"],
];
const IGNORE = /^(Statement of Earnings,|Deductions and City|Contributions|Page: \d+ of \d+)$/i;

export function isRosevilleStub(rows) {
  const text = rows.slice(0, 12).map(r => r.cells.join(" ")).join(" ");
  return /Statement of Earnings/i.test(text) && rows.some(r => r.cells[0] === "Hours Paid");
}

export function parseStub(rows) {
  const s = { info: {}, deposits: [], hours: [], leave: [], earn: [], pretax: [], tax: [], vol: [], misc: [], city: [], summary: {} };
  let section = null, pendingHeader = null;
  for (const r of rows) {
    const c = r.cells.filter(x => !IGNORE.test(x));
    if (!c.length) continue;
    const head = SECTION_HEADERS.find(([re]) => re.test(c[0]));
    // A header row has no money in it ("Pretax Deductions | Current | Year to Date").
    // The same words reappear as money lines inside Summary, so check for that.
    if (head && !c.slice(1).some(x => money(x) !== null)) { section = head[1]; continue; }
    if (c[0] === "Employee Name" || c[0] === "Employee Address" || c[0] === "Period Start Date") { pendingHeader = c[0]; section = null; continue; }
    if (pendingHeader === "Employee Name") { s.info.name = c[0]; s.info.personNumber = c[1]; s.info.jobTitle = c[2]; pendingHeader = null; continue; }
    if (pendingHeader === "Employee Address") { s.info.department = c.length >= 3 ? c[1] : undefined; pendingHeader = c.length >= 3 ? "addr2" : null; continue; }
    if (pendingHeader === "addr2") { pendingHeader = null; continue; }
    if (pendingHeader === "Period Start Date") {
      s.info.periodStart = c[0]; s.info.periodEnd = c[1]; s.info.checkDate = c[2]; s.info.hourlyRate = money(c[3]);
      pendingHeader = null; continue;
    }
    if (!section) continue;
    if (section === "deposits") {
      if (c.length >= 4) s.deposits.push({ bank: c[1], account: c[2], amount: money(c[c.length - 1]) });
    } else if (section === "hours") {
      if (c.length >= 5) s.hours.push({ name: c[0], hours: money(c[1]), rate: money(c[2]), mult: money(c[3]), amount: money(c[4]) });
    } else if (section === "leave") {
      if (c.length >= 2) s.leave.push({ name: c[0], hours: money(c[1]) });
    } else if (section === "summary") {
      if (c.length >= 3) s.summary[c[0]] = { cur: money(c[1]), ytd: money(c[2]) };
    } else if (c.length >= 3) {
      s[section].push({ name: c[0], cur: money(c[1]), ytd: money(c[2]) });
    }
  }
  return s;
}

// ── classification of earnings lines ────────────────────────────────────────
// Order matters: first match wins.
export const CATS = [
  { k: "imputed",  label: "Imputed (not cash)",               re: /Life Insurance over 50K|Medicare Employer Wages/i },
  { k: "flsa64",   label: "FLSA over 64 hours",               re: /FLSA Over 64/i },
  { k: "flsaInc",  label: "FLSA overtime (incentive rate)",   re: /^FLSA Overtime/i },
  { k: "ot",       label: "Overtime",                         re: /^Overtime/i },
  { k: "base",     label: "Regular pay",                      re: /^Regular/i },
  { k: "leave",    label: "Leave used (paid)",                re: /Used\b/i },
  { k: "wc",       label: "Workers' comp (4850) pay",         re: /Workers Comp/i },
  { k: "holiday",  label: "Holiday pay",                      re: /Holiday/i },
  { k: "payoff",   label: "Payoffs / cash-outs",              re: /Payoff|Cash ?out/i },
  { k: "incent",   label: "Incentives & special pay",         re: /Educ|Edu |Engineer|Captain|Haz ?Mat|Longevity|Paramedic|Medic|Rescue|Task Force|Cert\b|Perc\b|Bilingual|Admin Pay|Specialty/i },
  { k: "allow",    label: "Cafeteria, flex & allowances",     re: /Cafeteria|Flex|Uniform|Allowance/i },
  { k: "other",    label: "Other",                            re: /./ },
];
export const catOf = name => CATS.find(c => c.re.test(name)).k;

// Lines the ten test stubs show CalPERS counting as Classic special compensation:
// the employee "PERS Special Comp Classic" deduction = 9% of exactly these lines.
const SPECIAL_COMP_RE = /Educ|Engineer 5 Perc$|Haz Mat Response Team Cert|Longevity$|Paramedic License .* Cert|Rescue Task Force Cert|Holiday Buy Up|Uniform Allowance|FLSA Over 64/i;
const CLASSIC_MEMBER_RATE = 0.09; // verified on all ten test stubs: PERS Normal Wages Classic = 9.00% of Regular + leave used

export function analyze(s) {
  const issues = [];
  const cur = s.earn.filter(e => e.cur);
  const byCat = {};
  for (const e of s.earn) {
    const k = catOf(e.name);
    (byCat[k] ||= { cur: 0, ytd: 0, lines: [] });
    byCat[k].cur += e.cur || 0; byCat[k].ytd += e.ytd || 0; byCat[k].lines.push(e);
  }
  const sum = (arr, f = "cur") => round2(arr.reduce((a, x) => a + (x[f] || 0), 0));
  const S = n => s.summary[n] || { cur: null, ytd: null };

  // ── hours ──
  const hoursBy = re => s.hours.filter(h => re.test(h.name));
  const H = re => round2(hoursBy(re).reduce((a, h) => a + (h.hours || 0), 0));
  const hours = {
    regular: H(/^Regular/i),
    ot: H(/^Overtime 1/i),
    flsa64: H(/FLSA over 64/i),
    flsaInc: H(/^FLSA Overtime/i),
    leaveUsed: hoursBy(/Used\b/i).map(h => ({ name: h.name, hours: h.hours, amount: h.amount })),
    other: s.hours.filter(h => !/^Regular|^Overtime|FLSA|Used\b/i.test(h.name)),
  };
  hours.leaveTotal = round2(hours.leaveUsed.reduce((a, h) => a + h.hours, 0));
  hours.paidStraight = round2(hours.regular + hours.leaveTotal);

  // ── math checks on each hours line ──
  for (const h of s.hours) {
    if ([h.hours, h.rate, h.mult, h.amount].some(v => v == null)) continue;
    const want = round2(h.hours * h.rate * h.mult);
    if (!close(want, h.amount)) issues.push(`${h.name}: ${h.hours} hrs × ${h.rate} × ${h.mult} = $${want.toFixed(2)}, but the stub pays $${h.amount.toFixed(2)}.`);
  }

  // ── totals check ──
  const lineTotal = sum(s.earn);
  const gross = S("Gross Earnings").cur, imputed = S("Imputed Earnings").cur, net = S("Net Payment").cur;
  const pretax = S("Pretax Deductions").cur, taxes = S("Employee Tax Deductions").cur, vol = S("Voluntary Deductions").cur;
  const cash = gross != null && imputed != null ? round2(gross - imputed) : null;
  if (gross != null && !close(lineTotal, gross)) issues.push(`Earnings lines add up to $${lineTotal.toFixed(2)}, but the stub's Gross Earnings is $${gross.toFixed(2)}.`);
  if ([gross, imputed, pretax, taxes, vol, net].every(v => v != null)) {
    const want = round2(gross - imputed - pretax - taxes - vol);
    if (!close(want, net)) issues.push(`Gross minus imputed minus deductions = $${want.toFixed(2)}, but Net Payment is $${net.toFixed(2)}.`);
  }
  const depTotal = sum(s.deposits, "amount");
  if (s.deposits.length && net != null && !close(depTotal, net)) issues.push(`Deposits add up to $${depTotal.toFixed(2)}, but Net Payment is $${net.toFixed(2)}.`);
  const imputedLines = sum(byCat.imputed ? byCat.imputed.lines : []);
  if (imputed != null && !close(imputedLines, imputed)) issues.push(`Imputed lines found add up to $${imputedLines.toFixed(2)}; the stub says $${imputed.toFixed(2)}.`);

  // ── incentives as % of straight-time pay ──
  const straightPay = round2(s.hours.filter(h => /^Regular|Used\b/i.test(h.name)).reduce((a, h) => a + (h.amount || 0), 0));
  const incentives = (byCat.incent ? byCat.incent.lines : []).filter(e => e.cur).map(e => ({
    name: e.name, cur: e.cur, ytd: e.ytd, pct: straightPay ? e.cur / straightPay * 100 : null,
  }));

  // ── PERS ──
  const pers = {};
  const normal = s.pretax.find(d => /^PERS Normal Wages/i.test(d.name));
  const special = s.pretax.find(d => /^PERS Special Comp/i.test(d.name));
  const employer = s.city.filter(d => /Employer PERS/i.test(d.name));
  pers.plan = normal ? (/Classic/i.test(normal.name) ? "Classic" : /PEPRA/i.test(normal.name) ? "PEPRA" : "Unknown") : null;
  pers.normalContrib = normal ? normal.cur : null;
  pers.specialContrib = special ? special.cur : null;
  pers.normalContribYtd = normal ? normal.ytd : null;
  pers.specialContribYtd = special ? special.ytd : null;
  pers.employerContrib = employer.length ? sum(employer) : null;
  pers.employerContribYtd = employer.length ? sum(employer, "ytd") : null;
  pers.survivor = (s.vol.find(d => /PERS Survivor/i.test(d.name)) || {}).cur ?? null;
  // Reportable pay is recovered from the member's own contribution: deduction / rate.
  // Classic uses the verified 9%. PEPRA's member rate is 50% of normal cost and moves with
  // each valuation, so it is DERIVED from this stub - contribution / straight-time pay -
  // and flagged as derived. That keeps the figure honest rather than hardcoding a rate
  // that silently goes stale.
  if (pers.plan === "Classic" || pers.plan === "PEPRA") {
    if (pers.plan === "Classic") {
      pers.rate = CLASSIC_MEMBER_RATE;
      pers.rateDerived = false;
    } else {
      const r = (normal && straightPay) ? normal.cur / straightPay : null;
      // Sanity band: a PEPRA safety member rate outside 5%-20% means the straight-pay
      // basis did not match what CalPERS was reported, so refuse rather than guess.
      pers.rate = (r && r > 0.05 && r < 0.20) ? r : null;
      pers.rateDerived = true;
    }
    if (pers.rate) {
      pers.normalReportable = normal ? round2(normal.cur / pers.rate) : null;
      pers.specialReportable = special ? round2(special.cur / pers.rate) : null;
      pers.normalReportableYtd = normal ? round2(normal.ytd / pers.rate) : null;
      pers.specialReportableYtd = special ? round2(special.ytd / pers.rate) : null;
    }
    // Cross-check against the earnings lines the test stubs show CalPERS counting.
    pers.normalLines = straightPay;
    pers.specialLines = sum(s.earn.filter(e => SPECIAL_COMP_RE.test(e.name) && !/Tax Exempt/i.test(e.name)));
    pers.normalMatches = pers.normalReportable != null && close(pers.normalReportable, pers.normalLines, 0.6);
    pers.specialMatches = pers.specialReportable != null && close(pers.specialReportable, pers.specialLines, 0.6);
  }

  // ── deductions grouped ──
  const deductions = {
    pretax: s.pretax.filter(d => d.cur || d.ytd), tax: s.tax.filter(d => d.cur || d.ytd),
    vol: s.vol.filter(d => d.cur || d.ytd), city: s.city.filter(d => d.cur || d.ytd),
  };
  const ded = re => sum([...s.pretax, ...s.vol].filter(d => re.test(d.name)));
  const keyDeds = {
    deferredComp: ded(/Deferred Comp/i), medical: ded(/^Medical|Dental|Vision|FSA/i),
    dues: ded(/Union Dues/i), disability: ded(/Disability/i),
  };

  return {
    info: s.info, deposits: s.deposits, leaveBalances: s.leave, hours, hoursLines: s.hours, issues,
    gross, cash, imputed, net, pretax, taxes, vol,
    ytd: { gross: S("Gross Earnings").ytd, imputed: S("Imputed Earnings").ytd, net: S("Net Payment").ytd,
           pretax: S("Pretax Deductions").ytd, taxes: S("Employee Tax Deductions").ytd, vol: S("Voluntary Deductions").ytd,
           fedTaxable: S("Federal Taxable Wages").ytd },
    fedTaxable: S("Federal Taxable Wages").cur, stateTaxable: S("State Taxable Wages").cur,
    byCat, straightPay, incentives, pers, deductions, keyDeds,
    flsaLines: s.hours.filter(h => /FLSA/i.test(h.name)),
  };
}

// MM/DD/YYYY → sortable YYYY-MM-DD
export function isoDate(mdy) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(mdy || "");
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : (mdy || "");
}


// ═════════════════════════════════════════════════════════════════════════════
// CALPERS ANNUAL MEMBER STATEMENT
// ═════════════════════════════════════════════════════════════════════════════
// The statement never prints "earnings". It prints the member's contributions for
// the fiscal year, in a table of After Tax / Tax Deferred / Interest / Total /
// Service Credit. For a Classic member at 9%, tax-deferred / 0.09 is the pay the
// City reported. Two layouts exist: through 2025 the "Changes Fiscal Year 2022-2023"
// label and its figures sit on one line; the 2026 redesign wraps the label over
// three lines. Both are handled by gathering money from the label row and the two
// rows after it.
//
// Self-check: ending tax-deferred minus beginning tax-deferred must equal the
// fiscal-year change. If it does not, the row grouping went wrong and the figure is
// refused rather than reported. Verified against four real statements.
export function isCalpersStatement(rows) {
  const t = rows.map(r => r.cells.join(" ")).join(" \n ");
  return /CalPERS/i.test(t) && /Annual Member Statement|Your CalPERS Contributions/i.test(t);
}
function amsMoney(c) {
  if (typeof c !== "string") return null;
  const m = c.replace(/,/g, "").match(/^\$?(-?\d+(?:\.\d{2})?)$/);
  return m ? parseFloat(m[1]) : null;
}
export function parseCalpersStatement(rows) {
  const lines = rows.map(r => ({ text: r.cells.join(" "), cells: r.cells }));
  const grab = (startIdx, span) => {
    const out = [];
    for (let i = startIdx; i < Math.min(lines.length, startIdx + span); i++) {
      lines[i].cells.forEach(c => { const v = amsMoney(c); if (v !== null) out.push(v); });
    }
    return out;
  };
  const find = re => lines.findIndex(l => re.test(l.text));
  const iBeg = find(/Beginning Balance/i);
  const iChg = find(/Changes\s+(in\s+)?Fiscal\s+Year/i);
  const iEnd = find(/Ending Balance/i);
  if (iChg < 0) return { ok: false, reason: "No 'Changes in Fiscal Year' row found. Is this a CalPERS Annual Member Statement?" };
  // Fiscal year label can sit on the Changes row or a line either side of it.
  let fy = null;
  for (let i = Math.max(0, iChg - 1); i < Math.min(lines.length, iChg + 4) && !fy; i++) {
    const m = lines[i].text.match(/(20\d{2})\s*[–—-]\s*(20\d{2}|\d{2})/);
    if (m) fy = m[1] + "–" + m[2].slice(-2);
  }
  const chg = grab(iChg, 3), beg = iBeg >= 0 ? grab(iBeg, 3) : [], end = iEnd >= 0 ? grab(iEnd, 3) : [];
  // Column order: After Tax, Tax Deferred, Interest, Total, Service Credit.
  if (chg.length < 4) return { ok: false, reason: "Found the fiscal-year row but could not read four figures from it." };
  const taxDeferred = chg[1];
  let verified = null, delta = null;
  if (beg.length >= 4 && end.length >= 4) {
    delta = round2(end[1] - beg[1]);
    verified = Math.abs(delta - taxDeferred) < 0.02;
  }
  return {
    ok: true, fiscalYear: fy, afterTax: chg[0], taxDeferred,
    interest: chg[2], total: chg[3],
    serviceCredit: chg.length > 4 ? chg[4] : null,
    beginningTaxDeferred: beg.length >= 4 ? beg[1] : null,
    endingTaxDeferred: end.length >= 4 ? end[1] : null,
    verified, balanceDelta: delta,
  };
}
// Reportable pay the City told CalPERS, recovered from the member's own contribution.
// Classic only - a PEPRA member's rate moves with each valuation and is not 9%.
export const AMS_CLASSIC_RATE = CLASSIC_MEMBER_RATE;
export function amsReportable(taxDeferred, rate) {
  const r = rate || CLASSIC_MEMBER_RATE;
  return (taxDeferred == null) ? null : round2(taxDeferred / r);
}


// ═════════════════════════════════════════════════════════════════════════════
// PENSIONABLE / NOT PENSIONABLE
// ═════════════════════════════════════════════════════════════════════════════
// Sorts every earnings line on a stub into what CalPERS counts and what it does
// not, with the MOU provision behind each call. This is deliberately NOT a
// take-home calculation - no tax, no deductions, no net. It answers one question:
// of what the City paid you, how much counts toward your pension.
//
// Reporting is required by several separate provisions, not one. Ch.2 Art. XI
// covers Articles VI-X excluding IX; base pay is payrate under Ch.2 Art. I;
// regularly scheduled overtime is Ch.2 Art. II A; holiday pay is Ch.3 Art. II C.
const PENSION_RULES = [
  // [test, pensionable, MOU cite, short reason]
  [/^Regular/i,                      true,  "Ch.2 Art. I",     "base pay (payrate)"],
  [/Used\b/i,                        true,  "Ch.2 Art. I",     "paid leave, at base"],
  [/Workers Comp/i,                  true,  "Ch.2 Art. I",     "4850 pay, at base"],
  [/Holiday Buy ?Up|Holiday/i,       true,  "Ch.3 Art. II C",  "holiday pay, base + longevity"],
  [/FLSA Over 64/i,                  true,  "Ch.2 Art. II A",  "regularly scheduled overtime"],
  [/Uniform Allowance/i,             true,  "Ch.2 Art. VII",   "Classic members only"],
  [/Longevity NP/i,                  false, "Ch.2 Art. IX",    "Service Term Bonus - excluded by Art. XI"],
  [/Longevity$/i,                    true,  "Ch.2 Art. VIII",  "longevity pay"],
  [/Engineer 5 Perc|Educ|Edu /i,     true,  "Ch.2 Art. VI",    "education / certification"],
  [/Haz ?Mat|Rescue|Task Force/i,    true,  "Ch.2 Art. VI E/F","hazmat / rescue assignment"],
  [/Paramedic|Engine Boss/i,         true,  "Ch.2 Art. X",     "paramedic / Engine Boss"],
  [/Out of Class|Acting/i,           true,  "Ch.2 Art. V",     "out of class, 960 hr/yr cap"],
  [/^FLSA Overtime/i,                false, "Ch.2 Art. II",    "not regularly scheduled"],
  [/^Overtime/i,                     false, "Ch.2 Art. II",    "overtime"],
  [/Cafeteria|Flex/i,                false, "Ch.4 Art. I C",   "cafeteria plan allowance"],
  [/Life Insurance over 50K|Medicare Employer Wages/i, false, "—", "imputed, not cash"],
];
export function classifyPension(name) {
  for (const [re, pens, cite, why] of PENSION_RULES) if (re.test(name)) return { pensionable: pens, cite, why };
  return { pensionable: null, cite: "—", why: "not classified — check with payroll" };
}
// Walks a stub's earnings lines and returns the split. `which` is "cur" or "ytd".
export function pensionSplit(a, which) {
  const k = which === "ytd" ? "ytd" : "cur";
  const seen = new Set(), rows = [];
  Object.values(a.byCat || {}).forEach(c => (c.lines || []).forEach(e => {
    if (seen.has(e.name)) return; seen.add(e.name);
    const v = e[k] || 0; if (!v) return;
    rows.push(Object.assign({ name: e.name, amount: v }, classifyPension(e.name)));
  }));
  rows.sort((x, y) => y.amount - x.amount);
  const yes = rows.filter(r => r.pensionable === true).reduce((t, r) => t + r.amount, 0);
  const no  = rows.filter(r => r.pensionable === false).reduce((t, r) => t + r.amount, 0);
  const unk = rows.filter(r => r.pensionable === null).reduce((t, r) => t + r.amount, 0);
  return { rows, yes, no, unk, gross: yes + no + unk };
}
