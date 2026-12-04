// PaycheckTool.jsx — "My Paycheck" (public) and "Pay Audit" (private, code-locked).
//
// PRIVACY RULES FOR THIS FILE — do not break these:
//  1. A paystub is read in the member's own browser. Nothing is uploaded, sent or saved.
//  2. No member data goes into localStorage, sessionStorage, cookies or the URL.
//     Everything lives in React state and is gone when the tab closes.
//  3. The Pay Audit code is a curtain, not a lock. This is a public static site; anyone
//     who reads the JavaScript can get past it. That is acceptable ONLY because the audit
//     tab holds no data — it is an empty calculator until Abram types into it.
//     Never hard-code a member's name, schedule or pay figures into this file.
//
// PDF text is extracted with pdfjs-dist 3.11.174, bundled by Vite (no CDN), loaded only
// when someone actually opens a PDF. isEvalSupported:false closes CVE-2024-4367.

import { useState, useMemo } from "react";

// ── Pay Audit unlock code ─────────────────────────────────────────────────────
// SHA-256 of the code, so the code itself is not sitting in plain text in the bundle.
// To change it, run in Terminal (replace NEWCODE):
//   printf '%s' 'NEWCODE' | shasum -a 256
// and paste the 64-character result here.
const AUDIT_CODE_SHA256 = "b566c6fb6d9fe6e026a1e502a59c184a44dae3031ac5328cfbbc1965d350db42";

// ── PDF text extraction ──────────────────────────────────────────────────────
let pdfjsPromise = null;
function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.js?url"),
    ]).then(([lib, worker]) => {
      lib.GlobalWorkerOptions.workerSrc = worker.default;
      return lib;
    });
  }
  return pdfjsPromise;
}

const NUM_RE = /^\(?-?\$?\s?[\d,]*\d(\.\d+)?\)?-?$/;
export function parseNum(s) {
  if (s == null) return null;
  const t = String(s).trim();
  if (!NUM_RE.test(t)) return null;
  const neg = /^\(.*\)$/.test(t) || /-$/.test(t) || /^-/.test(t) || /^\(?-/.test(t);
  const n = parseFloat(t.replace(/[^\d.]/g, ""));
  if (isNaN(n)) return null;
  return neg ? -n : n;
}

// Turns a PDF into rows of cells, using each text item's position on the page.
async function extractPdfRows(file) {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  const rows = [];
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const items = tc.items
        .filter(i => i.str && i.str.trim())
        .map(i => ({ s: i.str.trim(), x: i.transform[4], y: i.transform[5], w: i.width || 0 }))
        .sort((a, b) => (b.y - a.y) || (a.x - b.x));
      const lines = [];
      for (const it of items) {
        const line = lines.find(l => Math.abs(l.y - it.y) <= 2.5);
        if (line) line.items.push(it); else lines.push({ y: it.y, items: [it] });
      }
      lines.sort((a, b) => b.y - a.y);
      for (const l of lines) {
        l.items.sort((a, b) => a.x - b.x);
        const cells = [];
        let prevEnd = null;
        for (const it of l.items) {
          if (prevEnd !== null && it.x - prevEnd < 4 && cells.length) cells[cells.length - 1] += " " + it.s;
          else cells.push(it.s);
          prevEnd = it.x + it.w;
        }
        rows.push({ page: p, cells });
      }
    }
  } finally {
    doc.destroy();
  }
  return rows;
}

// ── small helpers ─────────────────────────────────────────────────────────────
function csvCell(v) {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function downloadCsv(filename, rows) {
  const text = rows.map(r => r.map(csvCell).join(",")).join("\n");
  const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const money = v => (v == null || isNaN(v)) ? "—" :
  (v < 0 ? "−$" : "$") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hrs = v => (v == null || isNaN(v)) ? "—" : v.toLocaleString("en-US", { maximumFractionDigits: 2 });
const num = v => { const n = parseFloat(v); return isNaN(n) ? 0 : n; };

function useStyles(C) {
  return {
    card: { background: C.card, border: `1px solid ${C.border}`, borderRadius: "12px", padding: "18px 20px", marginTop: "16px" },
    h: { fontSize: "12px", fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color: C.gold, marginBottom: "10px" },
    p: { fontSize: "14px", color: C.textMuted, lineHeight: 1.6, margin: "0 0 8px" },
    btn: { background: C.accent, color: "#fff", border: "none", borderRadius: "7px", cursor: "pointer", fontSize: "13px", fontWeight: 700, padding: "8px 14px" },
    btn2: { background: "transparent", color: C.accent, border: `1px solid ${C.accent}`, borderRadius: "7px", cursor: "pointer", fontSize: "13px", fontWeight: 700, padding: "7px 13px" },
    input: { border: `1px solid ${C.border}`, borderRadius: "6px", padding: "6px 8px", fontSize: "13px", background: "#fff", color: C.text, boxSizing: "border-box" },
    th: { textAlign: "left", fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.04em", color: C.textDim, padding: "6px 8px", borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap" },
    td: { fontSize: "13px", color: C.text, padding: "5px 8px", borderBottom: `1px solid ${C.border}`, verticalAlign: "top" },
    privacy: { background: "rgba(79,122,60,0.10)", border: `1px solid ${C.green}`, borderRadius: "10px", padding: "12px 16px", fontSize: "13.5px", color: C.text, lineHeight: 1.55 },
    warn: { background: "rgba(168,30,30,0.07)", border: `1px solid ${C.danger}`, borderRadius: "10px", padding: "12px 16px", fontSize: "13px", color: C.text, lineHeight: 1.55 },
  };
}

// ── Shared: open one or more PDFs and show what's in them ─────────────────────
function StubReader({ C, files, setFiles, title }) {
  const S = useStyles(C);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [numbersOnly, setNumbersOnly] = useState(true);

  async function onPick(e) {
    const picked = Array.from(e.target.files || []);
    e.target.value = "";
    if (!picked.length) return;
    setBusy(true); setErr("");
    const out = [];
    for (const f of picked) {
      try {
        if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") throw new Error("not a PDF");
        out.push({ name: f.name, rows: await extractPdfRows(f) });
      } catch (x) {
        out.push({ name: f.name, rows: [], error: String(x && x.message || x) });
      }
    }
    setFiles(prev => [...prev, ...out]);
    setBusy(false);
    if (out.some(o => o.rows.length === 0 && !o.error)) setErr("One file had no readable text. If it's a scanned image rather than a real PDF, this page can't read it.");
  }

  const needle = q.trim().toLowerCase();
  const view = files.map(f => ({
    ...f,
    rows: f.rows.filter(r =>
      (!numbersOnly || r.cells.some(c => parseNum(c) !== null)) &&
      (!needle || r.cells.join(" ").toLowerCase().includes(needle))),
  }));

  function exportAll() {
    const max = Math.max(1, ...files.flatMap(f => f.rows.map(r => r.cells.length)));
    const head = ["File", "Page", ...Array.from({ length: max }, (_, i) => "Col " + (i + 1))];
    const body = view.flatMap(f => f.rows.map(r => [f.name, r.page, ...r.cells]));
    downloadCsv("paystub-data.csv", [head, ...body]);
  }

  return (
    <div style={S.card}>
      <div style={S.h}>{title}</div>
      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
        <label style={{ ...S.btn, display: "inline-block" }}>
          {busy ? "Reading…" : "Open paystub PDF(s)"}
          <input type="file" accept="application/pdf,.pdf" multiple onChange={onPick} style={{ display: "none" }} disabled={busy} />
        </label>
        {files.length > 0 && <>
          <input style={{ ...S.input, width: "200px" }} placeholder="Search (e.g. OVERTIME)" value={q} onChange={e => setQ(e.target.value)} />
          <label style={{ fontSize: "13px", color: C.textMuted, display: "flex", gap: "5px", alignItems: "center" }}>
            <input type="checkbox" checked={numbersOnly} onChange={e => setNumbersOnly(e.target.checked)} /> Only lines with numbers
          </label>
          <button style={S.btn2} onClick={exportAll}>Download as spreadsheet (CSV)</button>
          <button style={S.btn2} onClick={() => { setFiles([]); setQ(""); }}>Clear</button>
        </>}
      </div>
      {err && <div style={{ ...S.warn, marginTop: "10px" }}>{err}</div>}
      {view.map((f, fi) => (
        <div key={fi} style={{ marginTop: "16px" }}>
          <div style={{ fontSize: "13px", fontWeight: 700, color: C.text, marginBottom: "6px" }}>
            {f.name} <span style={{ color: C.textDim, fontWeight: 400 }}>· {f.error ? "could not read: " + f.error : f.rows.length + " lines shown"}</span>
          </div>
          {f.rows.length > 0 && (
            <div style={{ overflowX: "auto", maxHeight: "460px", overflowY: "auto", border: `1px solid ${C.border}`, borderRadius: "8px" }}>
              <table style={{ borderCollapse: "collapse", width: "100%" }}>
                <tbody>
                  {f.rows.map((r, ri) => (
                    <tr key={ri}>
                      <td style={{ ...S.td, color: C.textDim, fontSize: "11px", width: "34px" }}>p{r.page}</td>
                      {r.cells.map((c, ci) => (
                        <td key={ci} style={{ ...S.td, textAlign: parseNum(c) !== null ? "right" : "left", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{c}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// PART A — MY PAYCHECK (public)
// ═════════════════════════════════════════════════════════════════════════════
export function MyPaycheck({ C }) {
  const S = useStyles(C);
  const [files, setFiles] = useState([]);
  return (
    <section style={{ marginTop: 0, paddingBottom: "12px" }}>
      <div className="wrap">
        <div className="sec-head">
          <div className="sec-tag">Members</div>
          <div style={{ fontFamily: "'Source Serif 4',Georgia,serif", fontSize: "26px", fontWeight: 700, color: C.text }}>My Paycheck</div>
          <div className="sec-sub">Open your own paystub and pull out any number on it. Download it as a spreadsheet to track your pay over time.</div>
        </div>

        <div style={{ ...S.privacy, marginTop: "14px" }}>
          <b>Your paystub never leaves your device.</b> This page reads the PDF inside your own browser.
          Nothing is uploaded, sent to the Union, or saved. Close the tab and it's gone.
        </div>

        <div style={S.card}>
          <div style={S.h}>How to use it</div>
          <ol style={{ ...S.p, paddingLeft: "20px" }}>
            <li>Download your paystub as a PDF from the City's payroll self-service site.</li>
            <li>Click <b>Open paystub PDF(s)</b> below. You can open several pay periods at once.</li>
            <li>Search for any line (overtime, holiday, longevity, PERS) or download everything as a spreadsheet.</li>
          </ol>
          <p style={{ ...S.p, marginBottom: 0 }}>Scanned or photographed stubs won't work — it needs the PDF the City's site gives you.</p>
        </div>

        <StubReader C={C} files={files} setFiles={setFiles} title="Your paystub" />

        <div style={S.card}>
          <div style={S.h}>Think you were paid wrong?</div>
          <p style={{ ...S.p, marginBottom: 0 }}>
            Contact the Local 1592 Secretary for a pay audit. The audit checks your stub against your
            Telestaff schedule for that pay period, line by line. It is done only with your written OK.
          </p>
        </div>
      </div>
    </section>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// PART B — PAY AUDIT (private, code-locked)
// ═════════════════════════════════════════════════════════════════════════════
async function sha256Hex(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

const TYPES = [
  { k: "REG",  label: "Worked – scheduled shift", worked: true,  leave: false },
  { k: "OT",   label: "Worked – overtime",         worked: true,  leave: false },
  { k: "VAC",  label: "Leave – vacation",          worked: false, leave: true },
  { k: "SICK", label: "Leave – sick",              worked: false, leave: true },
  { k: "HOL",  label: "Leave – holiday",           worked: false, leave: true },
  { k: "OTHL", label: "Leave – other paid",        worked: false, leave: true },
  { k: "UNP",  label: "Unpaid",                    worked: false, leave: false },
];
const TYPE_BY_KEY = Object.fromEntries(TYPES.map(t => [t.k, t]));
function guessType(s) {
  const t = (s || "").toUpperCase().trim();
  if (TYPE_BY_KEY[t]) return t;
  if (/OVERTIME|\bOT\b|HIRE|HOLD|CALL/.test(t)) return "OT";
  if (/VAC/.test(t)) return "VAC";
  if (/SICK|\bSL\b/.test(t)) return "SICK";
  if (/HOL/.test(t)) return "HOL";
  if (/UNPAID|LWOP/.test(t)) return "UNP";
  if (/LEAVE|BEREAV|JURY|ADMIN/.test(t)) return "OTHL";
  return "REG";
}
const blankLine = () => ({ date: "", hours: "", type: "REG", note: "" });
const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

const DEFAULT_RATES = {
  base: "", longevity: "0", specialOps: "0", ed: "0", otherHr: "0",
  schedHrs: "112", otMult: "1.5", otBasis: "baseLong", flsaThreshold: "182",
};

export function PayAudit({ C }) {
  const S = useStyles(C);
  const [unlocked, setUnlocked] = useState(false);
  const [code, setCode] = useState("");
  const [codeErr, setCodeErr] = useState("");

  async function tryUnlock(e) {
    e.preventDefault();
    try {
      const h = await sha256Hex(code.trim());
      if (h === AUDIT_CODE_SHA256) { setUnlocked(true); setCode(""); setCodeErr(""); }
      else setCodeErr("Incorrect code.");
    } catch (x) { setCodeErr("This browser can't check the code (needs a secure https page)."); }
  }

  if (!unlocked) {
    return (
      <section style={{ marginTop: 0, paddingBottom: "12px" }}>
        <div className="wrap">
          <div style={{ ...S.card, maxWidth: "420px", margin: "40px auto", textAlign: "center" }}>
            <div style={{ fontSize: "36px" }}>🔒</div>
            <div style={{ ...S.h, marginTop: "8px" }}>Pay Audit</div>
            <p style={S.p}>Enter the audit code.</p>
            <form onSubmit={tryUnlock} style={{ display: "flex", gap: "8px", justifyContent: "center" }}>
              <input type="password" autoComplete="off" style={{ ...S.input, width: "170px" }} value={code} onChange={e => setCode(e.target.value)} />
              <button type="submit" style={S.btn}>Unlock</button>
            </form>
            {codeErr && <div style={{ color: C.danger, fontSize: "13px", marginTop: "8px" }}>{codeErr}</div>}
          </div>
        </div>
      </section>
    );
  }
  return <AuditWorkspace C={C} onLock={() => setUnlocked(false)} />;
}

function AuditWorkspace({ C, onLock }) {
  const S = useStyles(C);
  const [member, setMember] = useState("");
  const [consent, setConsent] = useState(false);
  const [ppStart, setPpStart] = useState("");
  const [ppEnd, setPpEnd] = useState("");
  const [cycleStart, setCycleStart] = useState("");
  const [rates, setRates] = useState(DEFAULT_RATES);
  const [lines, setLines] = useState([blankLine()]);
  const [paste, setPaste] = useState("");
  const [stubFiles, setStubFiles] = useState([]);
  const [stubAmt, setStubAmt] = useState({});
  const setRate = (k, v) => setRates(r => ({ ...r, [k]: v }));

  function clearAll() {
    setMember(""); setConsent(false); setPpStart(""); setPpEnd(""); setCycleStart("");
    setRates(DEFAULT_RATES); setLines([blankLine()]); setPaste(""); setStubFiles([]); setStubAmt({});
  }

  function importPaste() {
    const parsed = paste.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
      const parts = l.split(/\t|,|\s{2,}/).map(s => s.trim());
      return { date: parts[0] || "", hours: parts[1] || "", type: guessType(parts[2]), note: parts.slice(2).join(" ") };
    }).filter(r => parseNum(r.hours) !== null);
    if (parsed.length) { setLines(prev => [...prev.filter(r => r.date || r.hours), ...parsed]); setPaste(""); }
  }

  // ── the arithmetic ──
  const calc = useMemo(() => {
    const base = num(rates.base);
    const longAmt = base * num(rates.longevity) / 100;
    const specAmt = base * num(rates.specialOps) / 100;
    const edAmt = base * num(rates.ed) / 100;
    const otherHr = num(rates.otherHr);
    const straightRate = base + longAmt + specAmt + edAmt + otherHr;
    const otBasisRate = rates.otBasis === "base" ? base
      : rates.otBasis === "baseLong" ? base + longAmt
      : straightRate;

    const inPP = l => !ppStart || !ppEnd || !l.date || (l.date >= ppStart && l.date <= ppEnd);
    const sum = (pred) => lines.filter(l => pred(l) && inPP(l)).reduce((a, l) => a + num(l.hours), 0);
    const h = {
      reg: sum(l => l.type === "REG"), ot: sum(l => l.type === "OT"),
      vac: sum(l => l.type === "VAC"), sick: sum(l => l.type === "SICK"),
      hol: sum(l => l.type === "HOL"), othl: sum(l => l.type === "OTHL"), unp: sum(l => l.type === "UNP"),
    };
    const sched = num(rates.schedHrs);
    const paidSchedHrs = Math.max(0, sched - h.unp);

    const expected = [
      { k: "base",  label: "Base pay (scheduled hours)",  hours: paidSchedHrs, rate: base,    amt: paidSchedHrs * base },
      { k: "long",  label: "Longevity",                   hours: paidSchedHrs, rate: longAmt, amt: paidSchedHrs * longAmt },
      { k: "spec",  label: "Special ops incentive",       hours: paidSchedHrs, rate: specAmt, amt: paidSchedHrs * specAmt },
      { k: "ed",    label: "Education / certification",   hours: paidSchedHrs, rate: edAmt,   amt: paidSchedHrs * edAmt },
      { k: "other", label: "Other hourly add-ons",        hours: paidSchedHrs, rate: otherHr, amt: paidSchedHrs * otherHr },
      { k: "ot",    label: "Overtime",                    hours: h.ot, rate: otBasisRate * num(rates.otMult), amt: h.ot * otBasisRate * num(rates.otMult) },
    ];

    // FLSA 7(k) work-period check — only hours actually worked count; paid leave does not.
    let flsa = null;
    if (cycleStart) {
      const cycleEnd = addDays(cycleStart, 23);
      const worked = lines.filter(l => l.date && l.date >= cycleStart && l.date <= cycleEnd && TYPE_BY_KEY[l.type]?.worked)
        .reduce((a, l) => a + num(l.hours), 0);
      const thr = num(rates.flsaThreshold);
      const over = Math.max(0, worked - thr);
      const undated = lines.filter(l => !l.date && num(l.hours)).length;
      flsa = { cycleEnd, worked, thr, over, regularRate: straightRate, premium: over * 0.5 * straightRate, undated };
    }
    return { base, straightRate, otBasisRate, h, sched, paidSchedHrs, expected, flsa };
  }, [rates, lines, ppStart, ppEnd, cycleStart]);

  const totalExpected = calc.expected.reduce((a, r) => a + r.amt, 0);
  const totalStub = calc.expected.reduce((a, r) => a + (parseNum(stubAmt[r.k]) ?? 0), 0);
  const anyStub = calc.expected.some(r => parseNum(stubAmt[r.k]) != null);

  function exportReport() {
    const rows = [
      ["Local 1592 Pay Audit — working sheet (not an official finding)"],
      ["Member", member], ["Pay period", ppStart, ppEnd], ["Consent on file", consent ? "Yes" : "No"], [],
      ["Rates"], ["Base hourly", calc.base], ["Straight-time rate (all add-ons)", calc.straightRate.toFixed(4)],
      ["OT basis rate", calc.otBasisRate.toFixed(4)], ["OT multiplier", rates.otMult], ["Scheduled hours / period", rates.schedHrs], [],
      ["Schedule (from Telestaff)"], ["Date", "Hours", "Type", "Note"],
      ...lines.filter(l => l.date || l.hours).map(l => [l.date, l.hours, TYPE_BY_KEY[l.type]?.label, l.note]), [],
      ["Line", "Hours", "Rate", "Expected", "On stub", "Difference"],
      ...calc.expected.map(r => { const s = parseNum(stubAmt[r.k]); return [r.label, r.hours, r.rate.toFixed(4), r.amt.toFixed(2), s == null ? "" : s.toFixed(2), s == null ? "" : (s - r.amt).toFixed(2)]; }),
      ["Total", "", "", totalExpected.toFixed(2), totalStub.toFixed(2), (totalStub - totalExpected).toFixed(2)],
    ];
    if (calc.flsa) rows.push([], ["FLSA 24-day work period", cycleStart, calc.flsa.cycleEnd],
      ["Hours worked", calc.flsa.worked], ["Threshold", calc.flsa.thr], ["Hours over", calc.flsa.over],
      ["Regular rate used", calc.flsa.regularRate.toFixed(4)], ["FLSA half-time premium due", calc.flsa.premium.toFixed(2)]);
    const safe = (member || "member").replace(/[^A-Za-z0-9 _-]/g, "").trim().replace(/\s+/g, "-") || "member";
    downloadCsv(`pay-audit-${safe}-${ppStart || "period"}.csv`, rows);
  }

  const L = (label, k, extra = {}) => (
    <label style={{ display: "flex", flexDirection: "column", gap: "3px", fontSize: "11.5px", color: C.textMuted, fontWeight: 700 }}>
      {label}
      <input style={{ ...S.input, width: extra.w || "110px" }} inputMode="decimal" value={rates[k]} onChange={e => setRate(k, e.target.value)} />
    </label>
  );

  return (
    <section style={{ marginTop: 0, paddingBottom: "12px" }}>
      <div className="wrap">
        <div className="sec-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "10px" }}>
          <div>
            <div className="sec-tag">Secretary only</div>
            <div style={{ fontFamily: "'Source Serif 4',Georgia,serif", fontSize: "26px", fontWeight: 700, color: C.text }}>Pay Audit</div>
            <div className="sec-sub">Telestaff schedule vs. paystub for one member, one pay period. Nothing here is saved — export before you close the tab.</div>
          </div>
          <div style={{ display: "flex", gap: "8px" }}>
            <button style={S.btn2} onClick={clearAll}>Clear everything</button>
            <button style={S.btn2} onClick={() => { clearAll(); onLock(); }}>Lock</button>
          </div>
        </div>

        {/* 1. Member & consent */}
        <div style={S.card}>
          <div style={S.h}>1 · Member and consent</div>
          <div style={{ display: "flex", gap: "14px", flexWrap: "wrap", alignItems: "flex-end" }}>
            <label style={{ display: "flex", flexDirection: "column", gap: "3px", fontSize: "11.5px", color: C.textMuted, fontWeight: 700 }}>
              Member (name or initials)
              <input style={{ ...S.input, width: "200px" }} value={member} onChange={e => setMember(e.target.value)} />
            </label>
            <label style={{ display: "flex", gap: "6px", alignItems: "center", fontSize: "13px", color: C.text }}>
              <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
              I have this member's written consent to review their schedule and pay
            </label>
          </div>
          {!consent && <div style={{ ...S.warn, marginTop: "12px" }}>Get the member's written OK before opening their Telestaff schedule or paystub. The rest of the sheet stays hidden until this is checked.</div>}
        </div>

        {consent && <>
          {/* 2. Periods & rates */}
          <div style={S.card}>
            <div style={S.h}>2 · Pay period and rates</div>
            <div style={{ display: "flex", gap: "14px", flexWrap: "wrap", alignItems: "flex-end" }}>
              <label style={{ display: "flex", flexDirection: "column", gap: "3px", fontSize: "11.5px", color: C.textMuted, fontWeight: 700 }}>
                Pay period start<input type="date" style={S.input} value={ppStart} onChange={e => setPpStart(e.target.value)} />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: "3px", fontSize: "11.5px", color: C.textMuted, fontWeight: 700 }}>
                Pay period end<input type="date" style={S.input} value={ppEnd} onChange={e => setPpEnd(e.target.value)} />
              </label>
              {L("Base hourly ($)", "base")}
              {L("Longevity (% of base)", "longevity")}
              {L("Special ops (% of base)", "specialOps")}
              {L("Ed / cert (% of base)", "ed")}
              {L("Other add-ons ($/hr)", "otherHr")}
              {L("Scheduled hrs / period", "schedHrs")}
              {L("OT multiplier", "otMult", { w: "80px" })}
              <label style={{ display: "flex", flexDirection: "column", gap: "3px", fontSize: "11.5px", color: C.textMuted, fontWeight: 700 }}>
                OT paid on
                <select style={S.input} value={rates.otBasis} onChange={e => setRate("otBasis", e.target.value)}>
                  <option value="base">Base only</option>
                  <option value="baseLong">Base + longevity</option>
                  <option value="all">Base + all add-ons</option>
                </select>
              </label>
            </div>
            <p style={{ ...S.p, marginTop: "12px", fontSize: "12.5px" }}>
              Straight-time rate with all add-ons: <b>{money(calc.straightRate)}/hr</b> · OT rate: <b>{money(calc.otBasisRate * num(rates.otMult))}/hr</b>.
              {" "}<span style={{ color: C.danger }}>Defaults to check against the MOU and a real stub before trusting a result:</span> 112 scheduled hours per period, 1.5× OT, and OT on base + longevity.
            </p>
          </div>

          {/* 3. Schedule */}
          <div style={S.card}>
            <div style={S.h}>3 · Schedule from Telestaff</div>
            <p style={S.p}>One line per shift or leave entry. Paste lines as <code>date, hours, type</code> (tab- or comma-separated), or type them in. Dates as YYYY-MM-DD.</p>
            <div style={{ display: "flex", gap: "8px", alignItems: "flex-start", flexWrap: "wrap" }}>
              <textarea style={{ ...S.input, width: "420px", height: "70px", fontFamily: "monospace" }} placeholder={"2026-11-02\t24\tREG\n2026-11-05\t24\tOT hireback\n2026-11-08\t24\tVacation"} value={paste} onChange={e => setPaste(e.target.value)} />
              <button style={S.btn} onClick={importPaste}>Add pasted lines</button>
            </div>
            <div style={{ overflowX: "auto", marginTop: "12px" }}>
              <table style={{ borderCollapse: "collapse", width: "100%" }}>
                <thead><tr><th style={S.th}>Date</th><th style={S.th}>Hours</th><th style={S.th}>Type</th><th style={S.th}>Note</th><th style={S.th}></th></tr></thead>
                <tbody>
                  {lines.map((l, i) => {
                    const upd = (k, v) => setLines(ls => ls.map((x, j) => j === i ? { ...x, [k]: v } : x));
                    const outside = ppStart && ppEnd && l.date && (l.date < ppStart || l.date > ppEnd);
                    return (
                      <tr key={i} style={{ opacity: outside ? 0.5 : 1 }}>
                        <td style={S.td}><input type="date" style={S.input} value={l.date} onChange={e => upd("date", e.target.value)} /></td>
                        <td style={S.td}><input style={{ ...S.input, width: "70px" }} inputMode="decimal" value={l.hours} onChange={e => upd("hours", e.target.value)} /></td>
                        <td style={S.td}>
                          <select style={S.input} value={l.type} onChange={e => upd("type", e.target.value)}>
                            {TYPES.map(t => <option key={t.k} value={t.k}>{t.label}</option>)}
                          </select>
                        </td>
                        <td style={S.td}><input style={{ ...S.input, width: "180px" }} value={l.note} onChange={e => upd("note", e.target.value)} />{outside && <span style={{ fontSize: "11px", color: C.textDim }}> outside pay period</span>}</td>
                        <td style={S.td}><button style={{ ...S.btn2, padding: "3px 8px" }} onClick={() => setLines(ls => ls.length > 1 ? ls.filter((_, j) => j !== i) : [blankLine()])}>✕</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <button style={{ ...S.btn2, marginTop: "10px" }} onClick={() => setLines(ls => [...ls, blankLine()])}>+ Add line</button>
            <p style={{ ...S.p, marginTop: "10px", fontSize: "12.5px" }}>
              In this pay period: worked {hrs(calc.h.reg)} scheduled + {hrs(calc.h.ot)} OT · leave {hrs(calc.h.vac + calc.h.sick + calc.h.hol + calc.h.othl)} · unpaid {hrs(calc.h.unp)}.
            </p>
          </div>

          {/* 4. Stub */}
          <StubReader C={C} files={stubFiles} setFiles={setStubFiles} title="4 · Member's paystub (read in this browser only)" />

          {/* 5. Comparison */}
          <div style={S.card}>
            <div style={S.h}>5 · Expected vs. paid</div>
            <p style={S.p}>Type each amount from the stub into the "On stub" column.</p>
            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", width: "100%" }}>
                <thead><tr><th style={S.th}>Line</th><th style={S.th}>Hours</th><th style={S.th}>Rate</th><th style={S.th}>Expected</th><th style={S.th}>On stub</th><th style={S.th}>Difference</th></tr></thead>
                <tbody>
                  {calc.expected.map(r => {
                    const s = parseNum(stubAmt[r.k]);
                    const d = s == null ? null : s - r.amt;
                    return (
                      <tr key={r.k}>
                        <td style={S.td}>{r.label}</td>
                        <td style={{ ...S.td, textAlign: "right" }}>{hrs(r.hours)}</td>
                        <td style={{ ...S.td, textAlign: "right" }}>{money(r.rate)}</td>
                        <td style={{ ...S.td, textAlign: "right" }}>{money(r.amt)}</td>
                        <td style={S.td}><input style={{ ...S.input, width: "100px", textAlign: "right" }} inputMode="decimal" value={stubAmt[r.k] || ""} onChange={e => setStubAmt(a => ({ ...a, [r.k]: e.target.value }))} /></td>
                        <td style={{ ...S.td, textAlign: "right", fontWeight: 700, color: d == null ? C.textDim : Math.abs(d) < 0.01 ? C.green : C.danger }}>{d == null ? "—" : money(d)}</td>
                      </tr>
                    );
                  })}
                  <tr>
                    <td style={{ ...S.td, fontWeight: 800 }}>Total</td><td style={S.td}></td><td style={S.td}></td>
                    <td style={{ ...S.td, textAlign: "right", fontWeight: 800 }}>{money(totalExpected)}</td>
                    <td style={{ ...S.td, textAlign: "right", fontWeight: 800 }}>{anyStub ? money(totalStub) : "—"}</td>
                    <td style={{ ...S.td, textAlign: "right", fontWeight: 800, color: !anyStub ? C.textDim : Math.abs(totalStub - totalExpected) < 0.01 ? C.green : C.danger }}>{anyStub ? money(totalStub - totalExpected) : "—"}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p style={{ ...S.p, marginTop: "10px", fontSize: "12.5px" }}>A positive difference means the stub paid more than expected; negative means less. Leave pay is assumed to be inside the scheduled hours, not on top of them.</p>
          </div>

          {/* 6. FLSA */}
          <div style={S.card}>
            <div style={S.h}>6 · FLSA 24-day work period</div>
            <div style={{ display: "flex", gap: "14px", flexWrap: "wrap", alignItems: "flex-end" }}>
              <label style={{ display: "flex", flexDirection: "column", gap: "3px", fontSize: "11.5px", color: C.textMuted, fontWeight: 700 }}>
                Work period start<input type="date" style={S.input} value={cycleStart} onChange={e => setCycleStart(e.target.value)} />
              </label>
              {L("Threshold (hrs)", "flsaThreshold", { w: "80px" })}
            </div>
            {calc.flsa ? (
              <div style={{ marginTop: "12px", fontSize: "13.5px", color: C.text, lineHeight: 1.7 }}>
                {cycleStart} to {calc.flsa.cycleEnd}: <b>{hrs(calc.flsa.worked)}</b> hours worked, <b>{hrs(calc.flsa.over)}</b> over {hrs(calc.flsa.thr)}.<br />
                Regular rate used: <b>{money(calc.flsa.regularRate)}/hr</b> (base plus every add-on above).
                {" "}FLSA half-time premium on the hours over: <b>{money(calc.flsa.premium)}</b>.
                {calc.flsa.undated > 0 && <div style={{ color: C.danger }}>{calc.flsa.undated} schedule line(s) have no date and were left out of this count.</div>}
                <div style={{ fontSize: "12px", color: C.textMuted, marginTop: "6px" }}>
                  Only hours actually worked count toward the threshold; paid leave does not. The schedule above must cover the whole 24 days, which usually spans two pay periods.
                  This assumes the straight time for those hours was already paid, and that no lump-sum pay in the period belongs in the regular rate. Check both before relying on it.
                </div>
              </div>
            ) : <p style={{ ...S.p, marginTop: "10px" }}>Enter the start date of the member's 24-day work period.</p>}
          </div>

          <div style={{ ...S.card, display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
            <button style={S.btn} onClick={exportReport}>Export audit sheet (CSV)</button>
            <span style={{ fontSize: "12.5px", color: C.textMuted }}>Saves to your computer only. Keep it out of the GitHub repo.</span>
          </div>
        </>}
      </div>
    </section>
  );
}
