// PaycheckTool.jsx — "My Paycheck" (public) and "Pay Audit" (private, code-locked).
//
// PRIVACY RULES FOR THIS FILE — do not break these:
//  1. A paystub is read in the member's own browser. Nothing is uploaded or sent.
//  2. Member data goes into sessionStorage ONLY, and never into localStorage, cookies
//     or the URL. sessionStorage is scoped to the one browser tab and the browser
//     discards it when that tab closes, so the data is still gone when the tab closes.
//     See SESSION-ONLY PERSISTENCE below. Nothing is written to disk by this page.
//  3. The Pay Audit code is a curtain, not a lock. This is a public static site; anyone
//     who reads the JavaScript can get past it. That is acceptable ONLY because the audit
//     tab holds no data — it is an empty calculator until Abram types into it.
//     Never hard-code a member's name, schedule or pay figures into this file.
//
// PDF text is extracted with pdfjs-dist 3.11.174, bundled by Vite (no CDN), loaded only
// when someone actually opens a PDF. isEvalSupported:false closes CVE-2024-4367.

import { useState, useMemo, useEffect } from "react";
import { parseStub, analyze, isRosevilleStub, money as stubMoney, isoDate, CATS, isCalpersStatement, parseCalpersStatement, amsReportable, AMS_CLASSIC_RATE, pensionSplit } from "./paystubParser.js";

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
// ── SESSION-ONLY PERSISTENCE ─────────────────────────────────────────────────
// sessionStorage, deliberately NOT localStorage. It survives a refresh - losing 26
// uploaded stubs to a stray reload is what makes someone give up on this page - but
// it dies with the tab, so the promise above ("close the tab and it's gone") stays
// literally true. localStorage would leave a member's pay sitting on a station
// computer for whoever opens the browser next.
//
// Everything here fails soft. Private windows, blocked site data and quota limits
// all throw, and none of them should break the page: the worst outcome is that a
// refresh loses the stubs, which is exactly where we started.
const SS_STUBS = "rff_paycheck_stubs_session";
const SS_AMS   = "rff_paycheck_ams_session";
function ssLoad(key) {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v : null;
  } catch (e) { return null; }
}
// Returns true if it stuck. A quota failure clears the key rather than leaving a
// half-written set that would silently under-report a fiscal year on reload.
function ssSave(key, value) {
  try {
    if (!value || !value.length) { window.sessionStorage.removeItem(key); return true; }
    window.sessionStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    try { window.sessionStorage.removeItem(key); } catch (e2) {}
    return false;
  }
}

function StubReader({ C, files, setFiles, title, rawCollapsed, notice, openLabel, addLabel, csvName, children }) {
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
      (!numbersOnly || r.cells.some(c => stubMoney(c) !== null)) &&
      (!needle || r.cells.join(" ").toLowerCase().includes(needle))),
  }));

  function exportAll() {
    const max = Math.max(1, ...files.flatMap(f => f.rows.map(r => r.cells.length)));
    const head = ["File", "Page", ...Array.from({ length: max }, (_, i) => "Col " + (i + 1))];
    const body = view.flatMap(f => f.rows.map(r => [f.name, r.page, ...r.cells]));
    downloadCsv(csvName || "paystub-data.csv", [head, ...body]);
  }

  const rawBlock = files.length > 0 && (
    <>
      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center", marginTop: "10px" }}>
        <input style={{ ...S.input, width: "200px" }} placeholder="Search (e.g. OVERTIME)" value={q} onChange={e => setQ(e.target.value)} />
        <label style={{ fontSize: "13px", color: C.textMuted, display: "flex", gap: "5px", alignItems: "center" }}>
          <input type="checkbox" checked={numbersOnly} onChange={e => setNumbersOnly(e.target.checked)} /> Only lines with numbers
        </label>
        <button style={S.btn2} onClick={exportAll}>Download every line (CSV)</button>
      </div>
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
                        <td key={ci} style={{ ...S.td, textAlign: stubMoney(c) !== null ? "right" : "left", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{c}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
    </>
  );

  return (
    <div style={S.card}>
      <div style={S.h}>{title}</div>
      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
        <label style={{ ...S.btn, display: "inline-block" }}>
          {busy ? "Reading…" : files.length ? (addLabel || "Add more paystubs") : (openLabel || "Open paystub PDF(s)")}
          <input type="file" accept="application/pdf,.pdf" multiple onChange={onPick} style={{ display: "none" }} disabled={busy} />
        </label>
        {files.length > 0 && <button style={S.btn2} onClick={() => { setFiles([]); setQ(""); }}>Clear</button>}
        {files.length > 0 && <span style={{ fontSize: "12.5px", color: C.textDim }}>{files.length} file{files.length > 1 ? "s" : ""} open</span>}
      </div>
      {err && <div style={{ ...S.warn, marginTop: "10px" }}>{err}</div>}
      {notice && <div style={{ ...S.warn, marginTop: "10px" }}>{notice}</div>}
      {children}
      {rawBlock && (rawCollapsed
        ? <details style={{ marginTop: "18px" }}><summary style={{ cursor: "pointer", fontSize: "13px", fontWeight: 700, color: C.accent }}>Show every line on the stub</summary>{rawBlock}</details>
        : rawBlock)}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// PART A — MY PAYCHECK (public)
// ═════════════════════════════════════════════════════════════════════════════
const hrs2 = v => (v == null || isNaN(v)) ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = v => (v == null || isNaN(v)) ? "—" : v.toFixed(2) + "%";

function analyzeFiles(files) {
  const out = [], seen = new Set(), dupes = [], unknown = [];
  for (const f of files) {
    if (!f.rows.length) continue;
    if (!isRosevilleStub(f.rows)) { unknown.push(f.name); continue; }
    const a = analyze(parseStub(f.rows));
    const key = (a.info.periodStart || "") + "|" + (a.info.checkDate || "");
    if (seen.has(key)) { dupes.push(f.name); continue; }
    seen.add(key);
    out.push({ file: f.name, a, sortKey: isoDate(a.info.checkDate) });
  }
  out.sort((x, y) => (x.sortKey < y.sortKey ? -1 : 1));
  return { stubs: out, dupes, unknown };
}

function Tile({ C, label, value, sub, color }) {
  return (
    <div style={{ flex: "1 1 150px", background: C.card, border: `1px solid ${C.border}`, borderRadius: "10px", padding: "12px 14px" }}>
      <div style={{ fontSize: "10.5px", fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase", color: C.textDim }}>{label}</div>
      <div style={{ fontSize: "22px", fontWeight: 800, color: color || C.text, fontVariantNumeric: "tabular-nums", marginTop: "2px" }}>{value}</div>
      {sub && <div style={{ fontSize: "11.5px", color: C.textMuted, marginTop: "2px" }}>{sub}</div>}
    </div>
  );
}

function MiniTable({ C, head, rows, foot, right = [] }) {
  const S = useStyles(C);
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ borderCollapse: "collapse", width: "100%" }}>
        <thead><tr>{head.map((h, i) => <th key={i} style={{ ...S.th, textAlign: i && right.includes(i) ? "right" : "left" }}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri}>{r.map((c, ci) => <td key={ci} style={{ ...S.td, textAlign: right.includes(ci) ? "right" : "left", fontVariantNumeric: "tabular-nums" }}>{c}</td>)}</tr>
          ))}
          {foot && <tr>{foot.map((c, ci) => <td key={ci} style={{ ...S.td, fontWeight: 800, textAlign: right.includes(ci) ? "right" : "left", fontVariantNumeric: "tabular-nums" }}>{c}</td>)}</tr>}
        </tbody>
      </table>
    </div>
  );
}

function Block({ C, title, children, note }) {
  const S = useStyles(C);
  return (
    <div style={{ marginTop: "20px" }}>
      <div style={{ ...S.h, borderBottom: `1px solid ${C.border}`, paddingBottom: "5px" }}>{title}</div>
      {children}
      {note && <div style={{ fontSize: "12px", color: C.textMuted, marginTop: "6px", lineHeight: 1.5 }}>{note}</div>}
    </div>
  );
}

function StubSummary({ C, a }) {
  const S = useStyles(C);
  const totalDed = (a.pretax || 0) + (a.taxes || 0) + (a.vol || 0);
  const totalDedYtd = (a.ytd.pretax || 0) + (a.ytd.taxes || 0) + (a.ytd.vol || 0);
  // FLSA overtime (incentive rate) is a premium on hours already counted, so it is not added again.
  const hoursPaid = a.hoursLines.filter(h => !/^FLSA Overtime/i.test(h.name)).reduce((x, h) => x + (h.hours || 0), 0);
  const cat = k => a.byCat[k] || { cur: 0, ytd: 0, lines: [] };
  const lineOf = re => { const l = Object.values(a.byCat).flatMap(c => c.lines).find(e => re.test(e.name)); return l || { cur: 0, ytd: 0 }; };
  const flsa64 = a.flsaLines.find(h => /over 64/i.test(h.name));
  const flsaInc = a.flsaLines.find(h => /^FLSA Overtime/i.test(h.name));
  const otLine = lineOf(/^Overtime 1[._]?5/i);
  const p = a.pers;

  return (
    <div style={{ marginTop: "18px", border: `1px solid ${C.border}`, borderRadius: "12px", padding: "16px 18px", background: "rgba(255,255,255,0.6)" }}>
      {/* header */}
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", alignItems: "baseline" }}>
        <div style={{ fontFamily: "'Source Serif 4',Georgia,serif", fontSize: "20px", fontWeight: 700, color: C.text }}>
          Pay period {a.info.periodStart} – {a.info.periodEnd}
        </div>
        <div style={{ fontSize: "13px", color: C.textMuted }}>
          Paid {a.info.checkDate} · {a.info.jobTitle || ""} · hourly rate {a.info.hourlyRate != null ? "$" + a.info.hourlyRate.toFixed(4) : "—"}
        </div>
      </div>
      <div style={{ marginTop: "8px", fontSize: "13px", fontWeight: 700, color: a.issues.length ? C.danger : C.green }}>
        {a.issues.length ? "⚠ Something on this stub doesn't add up:" : "✓ This stub adds up — every line, the totals, and the deposits all reconcile."}
      </div>
      {a.issues.length > 0 && <ul style={{ margin: "4px 0 0", paddingLeft: "20px", fontSize: "13px", color: C.danger }}>{a.issues.map((x, i) => <li key={i}>{x}</li>)}</ul>}

      {/* tiles */}
      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "14px" }}>
        <Tile C={C} label="Gross pay" value={money(a.gross)} sub={`Year to date ${money(a.ytd.gross)}`} />
        <Tile C={C} label="Deductions" value={money(totalDed)} sub={`Year to date ${money(totalDedYtd)}`} />
        <Tile C={C} label="Net pay (deposited)" value={money(a.net)} sub={`Year to date ${money(a.ytd.net)}`} color={C.green} />
        <Tile C={C} label="Hours paid" value={hrs2(hoursPaid)} sub={`${hrs2(a.hours.regular + a.hours.leaveTotal)} straight + ${hrs2(a.hours.ot + a.hours.flsa64)} OT`} />
        <Tile C={C} label="PERS-reportable" value={p.normalReportable != null ? money(p.normalReportable + (p.specialReportable || 0)) : "—"} sub={p.plan ? `${p.plan} · derived, see below` : "No PERS lines found"} />
      </div>
      {a.imputed ? <div style={{ fontSize: "12px", color: C.textMuted, marginTop: "6px" }}>Gross includes {money(a.imputed)} of imputed earnings (life insurance over $50K and the City's 457 match counted as Medicare wages). That money is not paid to you; it is only taxed.</div> : null}

      {/* hours */}
      <Block C={C} title="Hours paid this period">
        <MiniTable C={C} right={[1, 2, 3, 4]}
          head={["Line", "Hours", "Rate", "× Multiple", "Amount"]}
          rows={a.hoursLines.map(h => [h.name, hrs2(h.hours), h.rate != null ? "$" + h.rate.toFixed(4) : "—", h.mult != null ? h.mult.toFixed(3) : "—", money(h.amount)])}
          foot={["Total", "", "", "", money(a.hoursLines.reduce((x, h) => x + (h.amount || 0), 0))]} />
      </Block>

      {/* overtime & FLSA */}
      <Block C={C} title="Overtime and FLSA"
        note="FLSA overtime (incentive rate) is the extra half-time owed because incentive pay raises your FLSA regular rate. FLSA over 64 hours is paid on hours over the threshold in the FLSA work period. Both lines are reported exactly as the City shows them.">
        <MiniTable C={C} right={[1, 2, 3, 4, 5]}
          head={["", "Hours", "Rate", "× Multiple", "This period", "Year to date"]}
          rows={[
            ["Overtime 1.5", hrs2(a.hours.ot), a.info.hourlyRate != null ? "$" + a.info.hourlyRate.toFixed(4) : "—", "1.500", money(otLine.cur), money(otLine.ytd)],
            ["FLSA over 64 hours", hrs2(a.hours.flsa64), flsa64 ? "$" + flsa64.rate.toFixed(4) : "—", flsa64 ? flsa64.mult.toFixed(3) : "—", money(lineOf(/FLSA Over 64/i).cur), money(lineOf(/FLSA Over 64/i).ytd)],
            ["FLSA overtime (incentive rate)", hrs2(a.hours.flsaInc), flsaInc ? "$" + flsaInc.rate.toFixed(4) : "—", flsaInc ? flsaInc.mult.toFixed(3) : "—", money(lineOf(/^FLSA Overtime/i).cur), money(lineOf(/^FLSA Overtime/i).ytd)],
          ]}
          foot={["All overtime pay", "", "", "", money(cat("ot").cur + cat("flsa64").cur + cat("flsaInc").cur), money(cat("ot").ytd + cat("flsa64").ytd + cat("flsaInc").ytd)]} />
      </Block>

      {/* leave */}
      <Block C={C} title="Leave">
        <div style={{ display: "flex", gap: "24px", flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 260px" }}>
            <div style={{ fontSize: "12px", fontWeight: 700, color: C.textMuted, marginBottom: "4px" }}>Used this period</div>
            {a.hours.leaveUsed.length
              ? <MiniTable C={C} right={[1, 2]} head={["Type", "Hours", "Paid"]} rows={a.hours.leaveUsed.map(h => [h.name, hrs2(h.hours), money(h.amount)])} />
              : <div style={{ fontSize: "13px", color: C.textMuted }}>No leave used.</div>}
          </div>
          <div style={{ flex: "1 1 220px" }}>
            <div style={{ fontSize: "12px", fontWeight: 700, color: C.textMuted, marginBottom: "4px" }}>Balances after this check</div>
            <MiniTable C={C} right={[1]} head={["Bank", "Hours"]} rows={a.leaveBalances.map(l => [l.name, hrs2(l.hours)])} />
          </div>
        </div>
      </Block>

      {/* incentives */}
      <Block C={C} title="Incentives and special pay"
        note={`Percent is of your straight-time pay this period (regular hours plus paid leave: ${money(a.straightPay)}). Lines ending in "NP" are non-pensionable and are paid on other earnings, so no percent is shown for them.`}>
        <MiniTable C={C} right={[1, 2, 3]}
          head={["Line", "This period", "% of straight time", "Year to date"]}
          rows={cat("incent").lines.filter(e => e.cur || e.ytd).map(e => [e.name, money(e.cur), /\bNP$/.test(e.name) || !e.cur ? "—" : pct(e.cur / a.straightPay * 100), money(e.ytd)])}
          foot={["Total incentives", money(cat("incent").cur), "", money(cat("incent").ytd)]} />
      </Block>

      {/* PERS */}
      <Block C={C} title={`CalPERS (${p.plan || "not found"})`}
        note={p.plan === "Classic"
          ? "Reportable pay is worked out from your own contribution: the stub's PERS deduction ÷ the 9% Classic member rate. The ✓ means it matches the earnings lines that should be reported. Special compensation here is your incentives, Holiday Buy Up, uniform allowance and FLSA over 64. Overtime 1.5, FLSA overtime (incentive rate), Longevity NP and cafeteria/flex are not reported."
          : p.plan ? "This page has only been checked against Classic stubs so far, so reportable pay isn't worked out for this plan yet. Your contributions below are straight from the stub." : "No PERS deduction lines were found on this stub."}>
        {p.plan && <MiniTable C={C} right={[1, 2, 3]}
          head={["", "This period", "Year to date", "Check"]}
          rows={[
            ...(p.plan === "Classic" ? [
              ["Reportable — normal wages (derived)", money(p.normalReportable), money(p.normalReportableYtd), p.normalMatches ? "✓ matches regular + leave" : "✗ does not match " + money(p.normalLines)],
              ["Reportable — special compensation (derived)", money(p.specialReportable), money(p.specialReportableYtd), p.specialMatches ? "✓ matches incentives & specials" : "✗ does not match " + money(p.specialLines)],
            ] : []),
            ["Your PERS contribution — normal", money(p.normalContrib), money(p.normalContribYtd), ""],
            ["Your PERS contribution — special comp", money(p.specialContrib), money(p.specialContribYtd), ""],
            ["City's PERS contribution", money(p.employerContrib), money(p.employerContribYtd), ""],
          ]} />}
      </Block>

      {/* where the gross came from */}
      <Block C={C} title="Where your gross pay came from">
        <MiniTable C={C} right={[1, 2]}
          head={["Category", "This period", "Year to date"]}
          rows={CATS.filter(c => a.byCat[c.k] && (a.byCat[c.k].cur || a.byCat[c.k].ytd)).map(c => [c.label, money(a.byCat[c.k].cur), money(a.byCat[c.k].ytd)])}
          foot={["Gross (stub)", money(a.gross), money(a.ytd.gross)]} />
      </Block>

      {/* deductions */}
      <Block C={C} title="Deductions">
        <div style={{ display: "flex", gap: "24px", flexWrap: "wrap" }}>
          {[["Before tax", a.deductions.pretax, a.pretax], ["Taxes", a.deductions.tax, a.taxes], ["Other", a.deductions.vol, a.vol]].map(([t, list, tot]) => (
            <div key={t} style={{ flex: "1 1 260px" }}>
              <div style={{ fontSize: "12px", fontWeight: 700, color: C.textMuted, marginBottom: "4px" }}>{t}</div>
              <MiniTable C={C} right={[1, 2]} head={["", "This period", "YTD"]} rows={list.map(d => [d.name, money(d.cur), money(d.ytd)])} foot={["Total", money(tot), ""]} />
            </div>
          ))}
        </div>
        <div style={{ fontSize: "12px", color: C.textMuted, marginTop: "8px" }}>
          Taxable wages this period: federal {money(a.fedTaxable)}, state {money(a.stateTaxable)}.
          {" "}The City also paid {money(a.deductions.city.reduce((x, d) => x + (d.cur || 0), 0))} on your behalf ({a.deductions.city.filter(d => d.cur).map(d => d.name).join(", ")}).
        </div>
      </Block>
    </div>
  );
}


function MultiSummary({ C, stubs }) {
  const S = useStyles(C);
  const rows = [
    ["Gross pay", a => a.gross, money],
    ["Net pay", a => a.net, money],
    ["Total deductions", a => (a.pretax || 0) + (a.taxes || 0) + (a.vol || 0), money],
    ["Regular hours", a => a.hours.regular, hrs2],
    ["Leave hours used", a => a.hours.leaveTotal, hrs2],
    ["Overtime 1.5 hours", a => a.hours.ot, hrs2],
    ["Overtime 1.5 pay", a => (a.byCat.ot || {}).cur || 0, money],
    ["FLSA over 64 hours", a => a.hours.flsa64, hrs2],
    ["FLSA over 64 pay", a => (a.byCat.flsa64 || {}).cur || 0, money],
    ["FLSA (incentive) hours", a => a.hours.flsaInc, hrs2],
    ["FLSA (incentive) pay", a => (a.byCat.flsaInc || {}).cur || 0, money],
    ["Incentives & special pay", a => (a.byCat.incent || {}).cur || 0, money],
    ["Holiday pay", a => (a.byCat.holiday || {}).cur || 0, money],
    ["PERS-reportable (derived)", a => a.pers.normalReportable != null ? a.pers.normalReportable + (a.pers.specialReportable || 0) : null, money],
    ["Your PERS contribution", a => (a.pers.normalContrib || 0) + (a.pers.specialContrib || 0), money],
    ["457 deferred comp", a => a.keyDeds.deferredComp, money],
    ["Union dues", a => a.keyDeds.dues, money],
  ];
  function exportSummary() {
    const head = ["", ...stubs.map(s => `${s.a.info.periodStart}-${s.a.info.periodEnd}`), "Total"];
    const body = rows.map(([label, f]) => {
      const vals = stubs.map(s => f(s.a));
      return [label, ...vals.map(v => v == null ? "" : (+v).toFixed(2)), vals.reduce((x, v) => x + (v || 0), 0).toFixed(2)];
    });
    downloadCsv("paycheck-summary.csv", [head, ["Check date", ...stubs.map(s => s.a.info.checkDate), ""], ...body]);
  }
  return (
    <div style={{ marginTop: "18px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
        <div style={S.h}>All {stubs.length} pay periods side by side</div>
        <button style={S.btn2} onClick={exportSummary}>Download summary (CSV)</button>
      </div>
      <div style={{ overflowX: "auto", border: `1px solid ${C.border}`, borderRadius: "8px" }}>
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead><tr>
            <th style={S.th}>Check date</th>
            {stubs.map((s, i) => <th key={i} style={{ ...S.th, textAlign: "right" }}>{s.a.info.checkDate}</th>)}
            <th style={{ ...S.th, textAlign: "right" }}>Total</th>
          </tr></thead>
          <tbody>
            {rows.map(([label, f, fmt]) => {
              const vals = stubs.map(s => f(s.a));
              return (
                <tr key={label}>
                  <td style={{ ...S.td, fontWeight: 700, whiteSpace: "nowrap" }}>{label}</td>
                  {vals.map((v, i) => <td key={i} style={{ ...S.td, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{fmt(v)}</td>)}
                  <td style={{ ...S.td, textAlign: "right", fontWeight: 800, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{fmt(vals.reduce((x, v) => x + (v || 0), 0))}</td>
                </tr>
              );
            })}
            <tr>
              <td style={{ ...S.td, fontWeight: 700 }}>Stub adds up?</td>
              {stubs.map((s, i) => <td key={i} style={{ ...S.td, textAlign: "right", color: s.a.issues.length ? C.danger : C.green, fontWeight: 700 }}>{s.a.issues.length ? "⚠ " + s.a.issues.length : "✓"}</td>)}
              <td style={S.td}></td>
            </tr>
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: "12px", color: C.textMuted, marginTop: "6px" }}>Totals cover only the stubs you opened. Duplicate pay periods are counted once. The full breakdown for each period is below.</div>
    </div>
  );
}


// ── FINAL COMPENSATION BANNER ────────────────────────────────────────────────
// CalPERS final compensation is the highest 12 CONSECUTIVE months (Classic) or 36
// CONSECUTIVE months (PEPRA) - not calendar years. Roseville pays bi-weekly, so the
// window is counted in PAY PERIODS back from the member's most recent stub: 26 for
// twelve months, 78 for thirty-six. Counting periods rather than calendar months is
// what matches how reportable earnings actually accumulate on a bi-weekly payroll.
//
// Because a rolling window straddles January, the YTD column cannot be used - YTD
// resets. Each period has to be summed, which means a single missing stub silently
// understates the result. So every expected period is listed, and the missing ones
// are called out in red for the member to go find.
const PERIOD_DAYS = 14;
const WINDOW_PERIODS = { classic: 26, pepra: 78 };
const DAY_MS = 86400000;
function parseIso(iso) { return iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? Date.parse(iso + "T00:00:00Z") : null; }
function fmtIso(ms) {
  const d = new Date(ms);
  return (d.getUTCMonth() + 1) + "/" + d.getUTCDate() + "/" + d.getUTCFullYear();
}
// Build the window back from the newest stub, matching each expected pay date to an
// uploaded stub within a few days - check dates shift around holidays, and an exact
// match would report those as missing.
function buildWindow(stubs, plan) {
  const need = WINDOW_PERIODS[plan] || WINDOW_PERIODS.classic;
  const dated = stubs.map(st => ({ st, ms: parseIso(st.sortKey) })).filter(x => x.ms != null)
                     .sort((a, b) => a.ms - b.ms);
  if (!dated.length) return null;
  const anchor = dated[dated.length - 1];
  const used = new Set();
  const periods = [];
  for (let i = 0; i < need; i++) {
    const want = anchor.ms - i * PERIOD_DAYS * DAY_MS;
    let best = null, bestGap = Infinity;
    dated.forEach((d, idx) => {
      if (used.has(idx)) return;
      const gap = Math.abs(d.ms - want);
      if (gap <= 4 * DAY_MS && gap < bestGap) { best = idx; bestGap = gap; }
    });
    if (best != null) used.add(best);
    periods.push({ want, stub: best != null ? dated[best].st : null });
  }
  periods.reverse();                       // oldest first, reads like a calendar
  const have = periods.filter(p => p.stub);
  const missing = periods.filter(p => !p.stub);
  const amountOf = st => {
    const p = st.a.pers;
    if (p.normalReportable == null && p.specialReportable == null) return null;
    return (p.normalReportable || 0) + (p.specialReportable || 0);
  };
  const amounts = have.map(p => amountOf(p.stub));
  const unpriced = amounts.filter(a => a == null).length;
  const total = amounts.reduce((a, v) => a + (v || 0), 0);
  const last = dated[dated.length - 1].st.a.pers;
  return {
    need, periods, missing, haveCount: have.length, unpriced, total,
    complete: missing.length === 0 && unpriced === 0,
    from: periods[0].want, to: periods[periods.length - 1].want,
    plan: last.plan, derived: !!last.rateDerived,
    // Extrapolated figure: what the window would total if the missing periods paid
    // the average of the ones present. Shown as a guide only, never as the answer.
    projected: have.length ? total / (have.length - unpriced || 1) * need : null,
  };
}
// ── FISCAL YEAR VIEW ─────────────────────────────────────────────────────────
// CalPERS reports on FISCAL years, 1 July to 30 June - not calendar years. A member
// checking this page against an Annual Member Statement is comparing July-June, so
// the tool has to speak the same calendar or the two will never agree.
//
// The statement does not print "earnings". It prints the member's tax-deferred
// CONTRIBUTIONS for the fiscal year. For a Classic member at 9% those are the same
// fact: contributions / 0.09 = reportable earnings. Verified against four of
// A. Neitling's statements, FY2022-23 through FY2025-26.
function fiscalYearOf(ms) {
  const d = new Date(ms);
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;   // 1-12
  return m >= 7 ? `${y}–${String(y + 1).slice(2)}` : `${y - 1}–${String(y).slice(2)}`;
}
const FY_PERIODS = 26;
function byFiscalYear(stubs) {
  const acc = {};
  stubs.forEach(st => {
    const ms = parseIso(st.sortKey); if (ms == null) return;
    const fy = fiscalYearOf(ms);
    const p = st.a.pers;
    const amt = (p.normalReportable == null && p.specialReportable == null)
      ? null : (p.normalReportable || 0) + (p.specialReportable || 0);
    const a = acc[fy] = acc[fy] || { fy, total: 0, count: 0, unpriced: 0 };
    a.count++;
    if (amt == null) a.unpriced++; else a.total += amt;
  });
  return Object.values(acc).sort((x, y) => (x.fy < y.fy ? 1 : -1));
}
function FiscalYears({ C, stubs }) {
  const S = useStyles(C);
  const rows = byFiscalYear(stubs);
  if (!rows.length) return null;
  const money0 = n => "$" + Math.round(n).toLocaleString();
  return (
    <div style={{ ...S.card, marginTop: "16px" }}>
      <div style={S.h}>By CalPERS fiscal year &mdash; check this against your statement</div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr>
          {["Fiscal year (Jul–Jun)", "Pay periods", "Reportable from your stubs", ""].map((h, i) => (
            <th key={h} style={{ ...S.th, textAlign: i === 1 || i === 2 ? "right" : "left" }}>{h}</th>
          ))}
        </tr></thead>
        <tbody>
          {rows.map(r => {
            const full = r.count >= FY_PERIODS;
            return (
              <tr key={r.fy}>
                <td style={{ ...S.td, fontWeight: 800 }}>{r.fy}</td>
                <td style={{ ...S.td, textAlign: "right" }}>{r.count}{full ? "" : ` of ~${FY_PERIODS}`}</td>
                <td style={{ ...S.td, textAlign: "right", fontVariantNumeric: "tabular-nums", color: full ? C.text : C.danger }}>{money0(r.total)}</td>
                <td style={{ ...S.td, fontSize: "11.5px", color: full ? C.textMuted : C.danger }}>
                  {!full ? "partial — upload the rest before comparing"
                    : r.unpriced ? `${r.unpriced} stub(s) with no derivable rate` : "complete"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div style={{ marginTop: "14px", padding: "12px 14px", background: "rgba(37,99,168,0.07)", border: `1px solid ${C.border}`, borderRadius: "10px" }}>
        <div style={{ fontSize: "12px", fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase", color: C.blue, marginBottom: "6px" }}>
          How to check this against CalPERS
        </div>
        <ol style={{ ...S.p, paddingLeft: "20px", marginBottom: "6px" }}>
          <li>Log in to my<b>CalPERS</b> &rarr; Statements &rarr; Annual Member Statements, and open the PDF for the year you want.</li>
          <li>Find <b>&ldquo;Your CalPERS Contributions&rdquo;</b> and the <b>Changes in Fiscal Year</b> row. The statement does not print your earnings &mdash; it prints your <b>Tax Deferred Contributions</b> for that fiscal year.</li>
          <li>Divide that figure by <b>0.09</b>. That is what the City reported you earned. Compare it to the same fiscal year above.</li>
        </ol>
        <p style={{ ...S.p, marginBottom: 0, fontSize: "12.5px" }}>
          <b>If the two disagree, that is a finding, not a bug in this page.</b> Bring it to the Local 1592
          Secretary. Under MOU Ch.2 Art. XIII C a payroll error can be corrected up to three years back, in
          either direction, so a gap is worth chasing promptly. PEPRA members: your rate is not 9%, so this
          division does not apply &mdash; use the rate shown on your own stub.
        </p>
      </div>
    </div>
  );
}
// ── CALPERS STATEMENT RECONCILIATION ─────────────────────────────────────────
// The member downloads his Annual Member Statements from myCalPERS and opens them
// here, exactly like a paystub - parsed in his own browser, nothing uploaded. The
// statement gives what the City SAID it paid him; the stubs give what this page
// derives independently. Where they disagree is the whole point of the feature.
function CalpersReconcile({ C, statements, setStatements, fyRows }) {
  const S = useStyles(C);
  const money0 = n => "$" + Math.round(n).toLocaleString();
  const parsed = useMemo(() => statements.map(f => {
    if (!f.rows || !f.rows.length) return { file: f.name, error: f.error || "no readable text" };
    if (!isCalpersStatement(f.rows)) return { file: f.name, error: "not a CalPERS Annual Member Statement" };
    const r = parseCalpersStatement(f.rows);
    return r.ok ? { file: f.name, ...r } : { file: f.name, error: r.reason };
  }), [statements]);
  const good = parsed.filter(p => !p.error && p.fiscalYear);
  const stubByFy = Object.fromEntries((fyRows || []).map(r => [r.fy, r]));
  return (
    <div style={{ ...S.card, marginTop: "16px" }}>
      <div style={S.h}>Reconcile against your CalPERS statements</div>
      <p style={S.p}>
        In my<b>CalPERS</b> go to <b>Statements &rarr; Annual Member Statements</b> and download the last
        three years as PDFs. Open them below. They are read in your browser like your paystubs &mdash;
        nothing is uploaded, and closing the tab clears them.
      </p>
      <StubReader C={C} files={statements} setFiles={setStatements} title="Your CalPERS statements" rawCollapsed
        openLabel="Open CalPERS statement PDF(s)" addLabel="Add more CalPERS statements" csvName="calpers-statement-data.csv">
        {parsed.some(p => p.error) && (
          <div style={{ ...S.warn, marginTop: "10px" }}>
            {parsed.filter(p => p.error).map((p, i) => <div key={i}>{p.file}: {p.error}</div>)}
          </div>
        )}
        {good.length > 0 && (
          <>
            <table style={{ width: "100%", borderCollapse: "collapse", marginTop: "14px" }}>
              <thead><tr>
                {["Fiscal year", "Contributions", "CalPERS reported", "Your stubs", "Difference", ""].map((h, i) => (
                  <th key={h} style={{ ...S.th, textAlign: i === 0 || i === 5 ? "left" : "right" }}>{h}</th>
                ))}
              </tr></thead>
              <tbody>
                {good.slice().sort((a, b) => (a.fiscalYear < b.fiscalYear ? 1 : -1)).map(p => {
                  const reported = amsReportable(p.taxDeferred, AMS_CLASSIC_RATE);
                  const mine = stubByFy[p.fiscalYear];
                  const full = mine && mine.count >= 26;
                  const diff = (mine && full) ? mine.total - reported : null;
                  const off = diff != null && Math.abs(diff) > 1;
                  return (
                    <tr key={p.fiscalYear}>
                      <td style={{ ...S.td, fontWeight: 800 }}>{p.fiscalYear}</td>
                      <td style={{ ...S.td, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{money0(p.taxDeferred)}</td>
                      <td style={{ ...S.td, textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 700 }}>{money0(reported)}</td>
                      <td style={{ ...S.td, textAlign: "right", fontVariantNumeric: "tabular-nums", color: mine ? (full ? C.text : C.danger) : C.textDim }}>
                        {mine ? money0(mine.total) : "—"}
                        {mine && !full ? ` (${mine.count}/26)` : ""}
                      </td>
                      <td style={{ ...S.td, textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 800, color: diff == null ? C.textDim : off ? C.danger : C.green }}>
                        {diff == null ? "—" : (diff > 0 ? "+" : "") + money0(diff)}
                      </td>
                      <td style={{ ...S.td, fontSize: "11.5px", color: C.textMuted }}>
                        {p.verified === false ? <span style={{ color: C.danger }}>statement did not self-check</span>
                          : !mine ? "no stubs for this year"
                          : !full ? "upload the rest of this year"
                          : off ? "investigate" : "agrees"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p style={{ ...S.p, marginTop: "12px", marginBottom: 0, fontSize: "12.5px" }}>
              <b>&ldquo;CalPERS reported&rdquo;</b> is your tax-deferred contribution for that fiscal year divided by
              the 9% Classic member rate &mdash; the statement prints the contribution, not the pay.
              <b> &ldquo;Your stubs&rdquo;</b> is the same figure built independently from your own paystubs. A year only
              compares once all 26 pay periods are loaded; a partial year will always look short.
              <b> If a full year disagrees, that is a finding.</b> Take it to the Local 1592 Secretary &mdash; MOU
              Ch.2 Art. XIII C allows payroll corrections up to three years back, in either direction, so do not sit on it.
              <b> PEPRA members:</b> your rate is not 9%, so the &ldquo;CalPERS reported&rdquo; column does not apply to you.
            </p>
          </>
        )}
      </StubReader>
    </div>
  );
}
// ── WHAT COUNTS TOWARD YOUR PENSION ──────────────────────────────────────────
// Deliberately not a take-home calculation. No tax, no deductions, no net pay -
// the retirement calculator does that job with the member's own personal detail.
// This answers one question: of what the City paid you, how much counts toward
// your pension, and which MOU provision makes it count.
function PensionSplit({ C, stubs }) {
  const S = useStyles(C);
  const [scope, setScope] = useState("ytd");
  const latest = stubs.length ? stubs[stubs.length - 1] : null;
  const split = useMemo(() => latest ? pensionSplit(latest.a, scope) : null, [latest, scope]);
  if (!split || !split.rows.length) return null;
  const money = n => "$" + n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money0 = n => "$" + Math.round(n).toLocaleString();
  const pct = split.gross ? split.yes / split.gross * 100 : 0;
  const btn = on => ({ padding: "5px 13px", fontSize: "12.5px", fontWeight: 800, cursor: "pointer",
    borderRadius: "7px", fontFamily: "inherit", background: on ? C.gold : "transparent",
    color: on ? "#fff" : C.text, border: `1px solid ${on ? C.gold : C.border}` });
  const Row = ({ r }) => {
    const col = r.pensionable === true ? C.green : r.pensionable === false ? C.textDim : C.danger;
    return (
      <tr>
        <td style={{ ...S.td, fontWeight: 600 }}>{r.name}</td>
        <td style={{ ...S.td, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{money(r.amount)}</td>
        <td style={{ ...S.td, fontSize: "11.5px", color: C.textMuted, whiteSpace: "nowrap" }}>{r.cite}</td>
        <td style={{ ...S.td, fontSize: "11.5px", color: col }}>{r.why}</td>
      </tr>
    );
  };
  return (
    <div style={{ ...S.card, borderColor: C.gold, marginTop: "16px" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center", marginBottom: "12px" }}>
        <div style={{ ...S.h, marginBottom: 0 }}>What counts toward your pension</div>
        <div style={{ marginLeft: "auto", display: "flex", gap: "6px" }}>
          <button style={btn(scope === "cur")} onClick={() => setScope("cur")}>This pay period</button>
          <button style={btn(scope === "ytd")} onClick={() => setScope("ytd")}>Year to date</button>
        </div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", marginBottom: "14px" }}>
        <Tile C={C} label="Counts toward pension" value={money0(split.yes)} sub={`${pct.toFixed(1)}% of what you were paid`} color={C.green} />
        <Tile C={C} label="Does not count" value={money0(split.no)} sub="paid, but not pensionable" color={C.textDim} />
        {split.unk > 0 && <Tile C={C} label="Unclassified" value={money0(split.unk)} sub="not on our list — ask payroll" color={C.danger} />}
      </div>
      <div style={{ height: "10px", borderRadius: "5px", overflow: "hidden", display: "flex", border: `1px solid ${C.border}`, marginBottom: "14px" }}>
        <div style={{ width: pct + "%", background: C.green }} />
        <div style={{ flex: 1, background: C.border }} />
      </div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr>
          {["Pay line", scope === "ytd" ? "Year to date" : "This period", "MOU", "Why"].map((h, i) => (
            <th key={h} style={{ ...S.th, textAlign: i === 1 ? "right" : "left" }}>{h}</th>
          ))}
        </tr></thead>
        <tbody>
          <tr><td colSpan={4} style={{ ...S.td, background: "rgba(79,122,60,0.10)", fontWeight: 800, fontSize: "11.5px", textTransform: "uppercase", letterSpacing: ".05em", color: C.green }}>Counts</td></tr>
          {split.rows.filter(r => r.pensionable === true).map((r, i) => <Row key={"y" + i} r={r} />)}
          <tr><td colSpan={4} style={{ ...S.td, background: "rgba(140,152,166,0.12)", fontWeight: 800, fontSize: "11.5px", textTransform: "uppercase", letterSpacing: ".05em", color: C.textMuted }}>Does not count</td></tr>
          {split.rows.filter(r => r.pensionable === false).map((r, i) => <Row key={"n" + i} r={r} />)}
          {split.unk > 0 && <>
            <tr><td colSpan={4} style={{ ...S.td, background: "rgba(168,30,30,0.08)", fontWeight: 800, fontSize: "11.5px", textTransform: "uppercase", letterSpacing: ".05em", color: C.danger }}>Not classified</td></tr>
            {split.rows.filter(r => r.pensionable === null).map((r, i) => <Row key={"u" + i} r={r} />)}
          </>}
        </tbody>
      </table>
      <p style={{ ...S.p, marginTop: "12px", marginBottom: 0, fontSize: "12.5px" }}>
        This is <b>not</b> a take-home figure &mdash; no tax, no deductions, no net pay. It sorts what the City paid you
        into what CalPERS counts and what it does not, with the MOU provision behind each. Uniform allowance is
        reportable for <b>Classic members only</b>. A line in the red block is one our list does not recognise; that is
        a question for payroll, not proof of an error.
      </p>
    </div>
  );
}
function FinalComp({ C, stubs, plan, setPlan }) {
  const S = useStyles(C);
  const w = buildWindow(stubs, plan);
  const money0 = n => "$" + Math.round(n).toLocaleString();
  const detected = (() => { const d = stubs.map(s => s.a.pers.plan).filter(Boolean); return d.length ? d[d.length - 1] : null; })();
  const mismatch = detected && ((detected === "Classic") !== (plan === "classic"));
  const btn = on => ({ padding: "7px 16px", fontSize: "13px", fontWeight: 800, cursor: "pointer",
    borderRadius: "8px", fontFamily: "inherit",
    background: on ? C.gold : "transparent", color: on ? "#fff" : C.text,
    border: `1px solid ${on ? C.gold : C.border}` });
  if (!w) return null;
  const months = plan === "classic" ? 12 : 36;
  return (
    <div style={{ ...S.card, borderColor: C.gold, marginTop: "16px" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "center", marginBottom: "10px" }}>
        <div style={{ ...S.h, marginBottom: 0 }}>Reported to CalPERS &mdash; final compensation</div>
        <div style={{ marginLeft: "auto", display: "flex", gap: "6px" }}>
          <button style={btn(plan === "classic")} onClick={() => setPlan("classic")}>Classic &middot; 12 mo</button>
          <button style={btn(plan === "pepra")} onClick={() => setPlan("pepra")}>PEPRA &middot; 36 mo</button>
        </div>
      </div>

      <div style={{ fontSize: "40px", fontWeight: 800, color: w.complete ? C.gold : C.textDim, fontVariantNumeric: "tabular-nums", lineHeight: 1.1 }}>
        {w.complete ? money0(w.total) : money0(w.total)}
      </div>
      <div style={{ fontSize: "13px", color: w.complete ? C.textMuted : C.danger, marginTop: "4px", fontWeight: w.complete ? 400 : 700 }}>
        {w.complete
          ? `${months} months ending ${fmtIso(w.to)} — all ${w.need} pay periods accounted for`
          : `INCOMPLETE — ${w.haveCount} of ${w.need} pay periods uploaded. This total is low by whatever the ${w.missing.length} missing period${w.missing.length === 1 ? "" : "s"} paid.`}
      </div>
      {!w.complete && w.projected != null && (
        <div style={{ fontSize: "12.5px", color: C.textMuted, marginTop: "6px" }}>
          If the missing periods paid about what the others did, the window would come to roughly <b>{money0(w.projected)}</b>. That is a guide for finding the stubs, not a number to rely on.
        </div>
      )}

      {mismatch && (
        <div style={{ ...S.warn, marginTop: "12px" }}>
          Your stubs say <b>{detected}</b>, but <b>{plan === "classic" ? "Classic" : "PEPRA"}</b> is selected.
          Your tier is set by when you first entered CalPERS anywhere, not by this button.
        </div>
      )}

      {w.missing.length > 0 && (
        <div style={{ marginTop: "14px", border: `1px solid ${C.danger}`, borderRadius: "10px", background: "rgba(168,30,30,0.06)", padding: "12px 14px" }}>
          <div style={{ fontSize: "12px", fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase", color: C.danger, marginBottom: "7px" }}>
            Missing pay periods &mdash; {w.missing.length} to find
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {w.missing.map((m, i) => (
              <span key={i} style={{ fontSize: "12.5px", fontWeight: 700, color: C.danger, background: C.card, border: `1px solid ${C.danger}`, borderRadius: "6px", padding: "3px 9px", fontVariantNumeric: "tabular-nums" }}>
                {fmtIso(m.want)}
              </span>
            ))}
          </div>
          <div style={{ fontSize: "12px", color: C.textMuted, marginTop: "9px" }}>
            Check dates, give or take a day or two. Pull these from the City's payroll self-service site and open them with the rest &mdash; the figure above corrects itself as they come in.
          </div>
        </div>
      )}

      {w.unpriced > 0 && (
        <div style={{ ...S.warn, marginTop: "12px" }}>
          {w.unpriced} uploaded stub{w.unpriced === 1 ? " has" : "s have"} no derivable reportable pay, so {w.unpriced === 1 ? "it is" : "they are"} counted as zero. That usually means the PERS deduction lines were not found on {w.unpriced === 1 ? "that stub" : "those stubs"}.
        </div>
      )}

      <p style={{ ...S.p, marginTop: "12px", marginBottom: 0, fontSize: "12.5px" }}>
        <b>This is an estimate, not a CalPERS calculation.</b> It totals the {w.need} pay periods ending {fmtIso(w.to)},
        which is the {months}-month window closing on your most recent stub &mdash; not necessarily your <i>highest</i> {months} months.
        Upload more history and compare windows. Figures are recovered from your own PERS deduction divided by your member rate
        {w.derived ? ", and for PEPRA that rate is derived from your stub rather than a published table" : ""}.
        PEPRA members are also subject to a statutory compensation cap that is not applied here. Confirm anything that matters with CalPERS directly.
      </p>
    </div>
  );
}

export function MyPaycheck({ C }) {
  const S = useStyles(C);
  const [files, setFiles] = useState(() => ssLoad(SS_STUBS) || []);
  const [tooBig, setTooBig] = useState(false);
  const { stubs, dupes, unknown } = useMemo(() => analyzeFiles(files), [files]);
  useEffect(() => { setTooBig(!ssSave(SS_STUBS, files)); }, [files]);
  const [open, setOpen] = useState(null);
  const shown = stubs.length === 1 ? stubs : stubs.filter((_, i) => open === i);
  const [statements, setStatements] = useState(() => ssLoad(SS_AMS) || []);
  useEffect(() => { ssSave(SS_AMS, statements); }, [statements]);
  const fyRows = useMemo(() => byFiscalYear(stubs), [stubs]);
  const [persPlan, setPersPlan] = useState("classic");   // Classic is the default: anyone
                                                         // first in CalPERS before 1/1/2013.

  return (
    <section style={{ marginTop: 0, paddingBottom: "12px" }}>
      <div className="wrap">
        <div className="sec-head">
          <div className="sec-tag">Members</div>
          <div style={{ fontFamily: "'Source Serif 4',Georgia,serif", fontSize: "26px", fontWeight: 700, color: C.text }}>My Paycheck</div>
          <div className="sec-sub">Open your City of Roseville paystubs and get a plain summary: gross and net, overtime, FLSA, leave, incentives, and what's being reported to CalPERS. The page also checks that every line on the stub adds up.</div>
        </div>

        <div style={{ ...S.privacy, marginTop: "14px" }}>
          <b>Your paystub never leaves your device.</b> This page reads the PDF inside your own browser.
          Nothing is uploaded and nothing is sent to the Union. What you open is held for this browser tab
          only, so a refresh will not lose your work &mdash; and <b>closing the tab clears it</b>. On a shared
          or station computer, use Clear when you are done rather than leaving the tab open.
        </div>

        <div style={S.card}>
          <div style={S.h}>How to use it</div>
          <ol style={{ ...S.p, paddingLeft: "20px" }}>
            <li>Download your paystubs ("Statement of Earnings") as PDFs from the City's payroll self-service site.</li>
            <li>Click <b>Open paystub PDF(s)</b>. Open one, or a whole stack. With more than one you get them side by side.</li>
            <li>Download the summary as a spreadsheet if you want to keep it.</li>
          </ol>
        </div>

        <StubReader C={C} files={files} setFiles={f => { setFiles(f); setOpen(null); }} title="Your paystubs" rawCollapsed
          notice={tooBig ? "That is more than this browser tab will hold, so your stubs are no longer being kept across a refresh. Everything on this page is still correct right now — but if you refresh, you will have to open the files again. Download the CSV if you want a copy." : ""}>
          {unknown.length > 0 && <div style={{ ...S.warn, marginTop: "10px" }}>Not a City of Roseville Statement of Earnings, so no summary: {unknown.join(", ")}. Its lines are still under "Show every line".</div>}
          {dupes.length > 0 && <div style={{ ...S.warn, marginTop: "10px" }}>Skipped as duplicate pay periods: {dupes.join(", ")}</div>}
          {stubs.length > 0 && <PensionSplit C={C} stubs={stubs} />}
          {stubs.length > 0 && <FinalComp C={C} stubs={stubs} plan={persPlan} setPlan={setPersPlan} />}
          {stubs.length > 0 && <FiscalYears C={C} stubs={stubs} />}
          {stubs.length > 0 && <CalpersReconcile C={C} statements={statements} setStatements={setStatements} fyRows={fyRows} />}
          {stubs.length > 1 && <MultiSummary C={C} stubs={stubs} />}
          {stubs.length > 1 && (
            <div style={{ marginTop: "16px", display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
              <span style={{ fontSize: "12.5px", color: C.textMuted, fontWeight: 700 }}>Full breakdown for:</span>
              {stubs.map((s, i) => (
                <button key={i} onClick={() => setOpen(open === i ? null : i)}
                  style={{ ...(open === i ? S.btn : S.btn2), padding: "4px 10px", fontSize: "12px" }}>{s.a.info.checkDate}</button>
              ))}
            </div>
          )}
          {shown.map((s, i) => <StubSummary key={s.file + i} C={C} a={s.a} />)}
        </StubReader>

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
  const [fillNote, setFillNote] = useState("");
  const auditStub = useMemo(() => {
    const f = stubFiles.find(x => x.rows.length && isRosevilleStub(x.rows));
    return f ? analyze(parseStub(f.rows)) : null;
  }, [stubFiles]);

  // Maps the City's earnings lines onto the audit's expected-pay lines. The mapping is
  // spelled out on screen so nothing is silently folded in or left out.
  const AUDIT_MAP = [
    ["base",  /^Regular|Used\b/i,                         "Regular + leave used"],
    ["long",  /^Longevity$/i,                              "Longevity"],
    ["spec",  /Haz Mat Response Team Cert|Rescue Task Force Cert/i, "Haz Mat + Rescue Task Force cert"],
    ["ed",    /^Educ/i,                                    "Education pay"],
    ["other", /Engineer 5 Perc$|Captain|Paramedic License .* Cert$/i, "Rank + paramedic pay"],
    ["ot",    /^Overtime 1[._]?5/i,                        "Overtime 1.5"],
  ];
  function fillFromStub() {
    const a = auditStub; if (!a) return;
    const lines = Object.values(a.byCat).flatMap(c => c.lines).filter(e => e.cur);
    const used = new Set(); const next = {};
    for (const [k, re] of AUDIT_MAP) {
      const hit = lines.filter(e => re.test(e.name));
      hit.forEach(e => used.add(e.name));
      next[k] = hit.reduce((x, e) => x + e.cur, 0).toFixed(2);
    }
    setStubAmt(next);
    if (a.info.periodStart) setPpStart(isoDate(a.info.periodStart));
    if (a.info.periodEnd) setPpEnd(isoDate(a.info.periodEnd));
    if (a.info.hourlyRate != null) setRate("base", String(a.info.hourlyRate));
    const left = lines.filter(e => !used.has(e.name) && !/Life Insurance over 50K|Medicare Employer Wages/i.test(e.name));
    setFillNote("Mapped: " + AUDIT_MAP.map(m => m[2]).join(" · ") + ". Not in this comparison: " +
      (left.length ? left.map(e => `${e.name} ${money(e.cur)}`).join(", ") : "nothing") + ".");
  }

  function clearAll() {
    setMember(""); setConsent(false); setPpStart(""); setPpEnd(""); setCycleStart("");
    setRates(DEFAULT_RATES); setLines([blankLine()]); setPaste(""); setStubFiles([]); setStubAmt({}); setFillNote("");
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
          <StubReader C={C} files={stubFiles} setFiles={setStubFiles} title="4 · Member's paystub (read in this browser only)" rawCollapsed>
            {auditStub && (
              <div style={{ marginTop: "12px", fontSize: "13px", color: C.text, lineHeight: 1.6 }}>
                Stub for {auditStub.info.periodStart} – {auditStub.info.periodEnd} (paid {auditStub.info.checkDate}), hourly rate {auditStub.info.hourlyRate != null ? "$" + auditStub.info.hourlyRate.toFixed(4) : "—"}.
                {" "}<span style={{ color: auditStub.issues.length ? C.danger : C.green, fontWeight: 700 }}>{auditStub.issues.length ? "⚠ " + auditStub.issues.join(" ") : "✓ Stub reconciles internally."}</span>
                <div style={{ display: "flex", gap: "8px", marginTop: "8px", flexWrap: "wrap" }}>
                  <button style={S.btn} onClick={fillFromStub}>Fill dates, rate and "On stub" column from this stub</button>
                </div>
                {fillNote && <div style={{ fontSize: "12px", color: C.textMuted, marginTop: "6px" }}>{fillNote}</div>}
              </div>
            )}
          </StubReader>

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
