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
import { parseStub, analyze, isRosevilleStub, money as stubMoney, isoDate, CATS } from "./paystubParser.js";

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
function StubReader({ C, files, setFiles, title, rawCollapsed, children }) {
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
    downloadCsv("paystub-data.csv", [head, ...body]);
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
          {busy ? "Reading…" : files.length ? "Add more paystubs" : "Open paystub PDF(s)"}
          <input type="file" accept="application/pdf,.pdf" multiple onChange={onPick} style={{ display: "none" }} disabled={busy} />
        </label>
        {files.length > 0 && <button style={S.btn2} onClick={() => { setFiles([]); setQ(""); }}>Clear</button>}
        {files.length > 0 && <span style={{ fontSize: "12.5px", color: C.textDim }}>{files.length} file{files.length > 1 ? "s" : ""} open</span>}
      </div>
      {err && <div style={{ ...S.warn, marginTop: "10px" }}>{err}</div>}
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
// Annual pay the City reported to CalPERS, by calendar year, and the final-
// compensation figure that follows from it.
//
// CAVEAT, stated on the page as well: CalPERS does NOT use calendar years. Final
// compensation is the highest 12 CONSECUTIVE months (Classic) or 36 CONSECUTIVE
// months (PEPRA). A calendar-year reading is a good approximation and is what a
// member can check against their own stubs, but a rolling window straddling two
// years can land higher. Treat this as an estimate, not a CalPERS calculation.
const PERIODS_PER_YEAR = 26;   // Roseville pays bi-weekly
function yearOf(iso) { return (iso && /^\d{4}/.test(iso)) ? iso.slice(0, 4) : null; }
function reportedByYear(stubs) {
  const byYear = {};
  stubs.forEach(st => {
    const y = yearOf(st.sortKey); if (!y) return;
    (byYear[y] = byYear[y] || []).push(st);
  });
  return Object.keys(byYear).sort().map(y => {
    const rows = byYear[y].slice().sort((a, b) => (a.sortKey < b.sortKey ? -1 : 1));
    const last = rows[rows.length - 1].a.pers;
    // YTD on the last stub of the year is the City's own running total - far more
    // reliable than summing periods, which silently undercounts any missing stub.
    const ytd = (last.normalReportableYtd != null || last.specialReportableYtd != null)
      ? (last.normalReportableYtd || 0) + (last.specialReportableYtd || 0) : null;
    return {
      year: y, total: ytd, count: rows.length,
      complete: rows.length >= PERIODS_PER_YEAR,
      lastCheck: rows[rows.length - 1].a.info.checkDate,
      plan: last.plan, derived: !!last.rateDerived,
    };
  });
}
function FinalComp({ C, stubs, plan, setPlan }) {
  const S = useStyles(C);
  const years = reportedByYear(stubs);
  const usable = years.filter(y => y.total != null);
  const complete = usable.filter(y => y.complete);
  const need = plan === "classic" ? 1 : 3;
  const pool = complete.slice().sort((a, b) => b.total - a.total);
  const picked = pool.slice(0, need);
  const enough = picked.length === need;
  const value = enough ? picked.reduce((a, y) => a + y.total, 0) / need : null;
  const money0 = n => "$" + Math.round(n).toLocaleString();
  const detected = usable.length ? usable[usable.length - 1].plan : null;
  const mismatch = detected && ((detected === "Classic") !== (plan === "classic"));
  const btn = on => ({ padding: "7px 16px", fontSize: "13px", fontWeight: 800, cursor: "pointer",
    borderRadius: "8px", fontFamily: "inherit",
    background: on ? C.gold : "transparent", color: on ? "#fff" : C.text,
    border: `1px solid ${on ? C.gold : C.border}` });
  return (
    <div style={{ ...S.card, borderColor: C.gold, marginTop: "16px" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "center", marginBottom: "12px" }}>
        <div style={S.h}>Reported to CalPERS &mdash; final compensation</div>
        <div style={{ marginLeft: "auto", display: "flex", gap: "6px" }}>
          <button style={btn(plan === "classic")} onClick={() => setPlan("classic")}>Classic</button>
          <button style={btn(plan === "pepra")} onClick={() => setPlan("pepra")}>PEPRA</button>
        </div>
      </div>
      <div style={{ fontSize: "40px", fontWeight: 800, color: enough ? C.gold : C.textDim, fontVariantNumeric: "tabular-nums", lineHeight: 1.1 }}>
        {enough ? money0(value) : "\u2014"}
      </div>
      <div style={{ fontSize: "13px", color: C.textMuted, marginTop: "4px" }}>
        {plan === "classic"
          ? (enough ? `Highest full year reported \u2014 ${picked[0].year}` : "Needs one full year of stubs (26 pay periods).")
          : (enough ? `Average of your three highest full years \u2014 ${picked.map(p => p.year).sort().join(", ")}` : `Needs three full years of stubs. You have ${complete.length}.`)}
      </div>
      {mismatch && (
        <div style={{ ...S.warn, marginTop: "12px" }}>
          Your stubs say <b>{detected}</b>, but <b>{plan === "classic" ? "Classic" : "PEPRA"}</b> is selected.
          Your tier is set by when you first entered CalPERS anywhere, not by this button &mdash; switch it to match your stubs.
        </div>
      )}
      {years.length > 0 && (
        <table style={{ width: "100%", borderCollapse: "collapse", marginTop: "14px" }}>
          <thead><tr>
            {["Year", "Pay periods", "Reported to CalPERS", ""].map((h, i) => (
              <th key={h + i} style={{ ...S.th, textAlign: i >= 1 && i <= 2 ? "right" : "left" }}>{h}</th>
            ))}
          </tr></thead>
          <tbody>
            {years.map(y => {
              const used = enough && picked.some(p => p.year === y.year);
              return (
                <tr key={y.year} style={{ background: used ? "rgba(154,118,54,0.10)" : "transparent" }}>
                  <td style={{ ...S.td, fontWeight: 800 }}>{y.year}</td>
                  <td style={{ ...S.td, textAlign: "right" }}>{y.count}{y.complete ? "" : " of 26"}</td>
                  <td style={{ ...S.td, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{y.total != null ? money0(y.total) : "\u2014"}</td>
                  <td style={{ ...S.td, fontSize: "11.5px", color: y.complete ? C.textMuted : C.danger }}>
                    {y.total == null ? "rate not derivable from these stubs"
                      : !y.complete ? "partial year \u2014 not a final-comp candidate"
                      : used ? "counted" : "full year"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p style={{ ...S.p, marginTop: "12px", marginBottom: 0, fontSize: "12.5px" }}>
        <b>This is an estimate, not a CalPERS calculation.</b> CalPERS uses the highest <b>12 consecutive
        months</b> for Classic and <b>36 consecutive months</b> for PEPRA &mdash; not calendar years. A window
        straddling two years can land higher than anything shown here. The figures above are recovered from
        your own PERS deduction divided by your member rate
        {usable.some(y => y.derived) ? ", and for PEPRA that rate is derived from your stub rather than a published table" : ""}.
        PEPRA members are also subject to a statutory compensation cap that is not applied here. Confirm
        anything that matters with CalPERS directly.
      </p>
    </div>
  );
}

export function MyPaycheck({ C }) {
  const S = useStyles(C);
  const [files, setFiles] = useState([]);
  const { stubs, dupes, unknown } = useMemo(() => analyzeFiles(files), [files]);
  const [open, setOpen] = useState(null);
  const shown = stubs.length === 1 ? stubs : stubs.filter((_, i) => open === i);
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
          Nothing is uploaded, sent to the Union, or saved. Close the tab and it's gone.
        </div>

        <div style={S.card}>
          <div style={S.h}>How to use it</div>
          <ol style={{ ...S.p, paddingLeft: "20px" }}>
            <li>Download your paystubs ("Statement of Earnings") as PDFs from the City's payroll self-service site.</li>
            <li>Click <b>Open paystub PDF(s)</b>. Open one, or a whole stack. With more than one you get them side by side.</li>
            <li>Download the summary as a spreadsheet if you want to keep it.</li>
          </ol>
        </div>

        <StubReader C={C} files={files} setFiles={f => { setFiles(f); setOpen(null); }} title="Your paystubs" rawCollapsed>
          {unknown.length > 0 && <div style={{ ...S.warn, marginTop: "10px" }}>Not a City of Roseville Statement of Earnings, so no summary: {unknown.join(", ")}. Its lines are still under "Show every line".</div>}
          {dupes.length > 0 && <div style={{ ...S.warn, marginTop: "10px" }}>Skipped as duplicate pay periods: {dupes.join(", ")}</div>}
          {stubs.length > 0 && <FinalComp C={C} stubs={stubs} plan={persPlan} setPlan={setPersPlan} />}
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
