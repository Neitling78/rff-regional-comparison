// readyToRetire.jsx — "Am I Ready to Retire?" make-up section.
//
// PRIVACY: paystubs and CalPERS statements are read in the member's own browser with
// pdfjs (bundled, no CDN, isEvalSupported:false). Nothing is uploaded, sent or saved to
// disk. Parsed figures live in React state for this tab only. Reuses the verified parser
// in paystubParser.js (Classic = 9%, PEPRA derived from the stub). All figures ESTIMATES.
import { useState, useMemo } from "react";
import { parseStub, analyze, isRosevilleStub, isCalpersStatement, parseCalpersStatement } from "./paystubParser.js";

// ── pdf.js (same loader pattern as PaycheckTool) ──
let pdfjsPromise = null;
function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.js?url"),
    ]).then(([lib, worker]) => { lib.GlobalWorkerOptions.workerSrc = worker.default; return lib; });
  }
  return pdfjsPromise;
}
async function extractPdfRows(file) {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  const rows = [];
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const tc = await (await doc.getPage(p)).getTextContent();
      const items = tc.items.filter(i => i.str && i.str.trim())
        .map(i => ({ s: i.str.trim(), x: i.transform[4], y: i.transform[5], w: i.width || 0 }))
        .sort((a, b) => (b.y - a.y) || (a.x - b.x));
      const lines = [];
      for (const it of items) { const line = lines.find(l => Math.abs(l.y - it.y) <= 2.5); if (line) line.items.push(it); else lines.push({ y: it.y, items: [it] }); }
      lines.sort((a, b) => b.y - a.y);
      for (const l of lines) {
        l.items.sort((a, b) => a.x - b.x);
        const cells = []; let prev = null;
        for (const it of l.items) { if (prev !== null && it.x - prev < 4 && cells.length) cells[cells.length - 1] += " " + it.s; else cells.push(it.s); prev = it.x + it.w; }
        rows.push({ page: p, cells });
      }
    }
  } finally { doc.destroy(); }
  return rows;
}

// ── 2026 tax tables (update yearly; CA indexed, FTB finalizes late Dec) ──
const FED = {
  single: { std: 16100, b: [[0,.10],[12400,.12],[50400,.22],[105700,.24],[201775,.32],[256225,.35],[640600,.37]] },
  mfj:    { std: 32200, b: [[0,.10],[24800,.12],[100800,.22],[211400,.24],[403550,.32],[512450,.35],[768700,.37]] },
};
const CA = {
  single: { std: 5900,  b: [[0,.01],[11456,.02],[27157,.04],[42861,.06],[59498,.08],[75197,.093],[384109,.103],[460927,.113],[768213,.123]] },
  mfj:    { std: 11800, b: [[0,.01],[22912,.02],[54314,.04],[85722,.06],[118996,.08],[150394,.093],[768218,.103],[921854,.113],[1536426,.123]] },
};
const TAX_YEAR = 2026;
function taxOn(t, b){ if(t<=0) return 0; let x=0; for(let i=0;i<b.length;i++){ const lo=b[i][0], r=b[i][1], hi=i+1<b.length?b[i+1][0]:Infinity; if(t>lo) x+=(Math.min(t,hi)-lo)*r; } return x; }
const fedTax=(t,f)=>taxOn(t,FED[f].b);
function caTax(t,f){ let x=taxOn(t,CA[f].b); if(t>1e6) x+=(t-1e6)*.01; return x; }
function householdMarginal(member, spouse, other, f){
  const fs=FED[f].std, cs=CA[f].std, base=(spouse||0)+(other||0);
  const fed=fedTax(Math.max(0,member+base-fs),f)-fedTax(Math.max(0,base-fs),f);
  const ca =caTax (Math.max(0,member+base-cs),f)-caTax (Math.max(0,base-cs),f);
  return { fed, ca, total: fed+ca };
}
function marginalRate(member, s, o, f, which){ const d=100, a=householdMarginal(member,s,o,f), b=householdMarginal(member+d,s,o,f); return which==="fed"?(b.fed-a.fed)/d:(b.ca-a.ca)/d; }

// ── pull make-up inputs out of the parser's analyze() output (YTD = annual for a Dec stub) ──
function mkInputs(a){
  const dedYtd=(re)=>[...a.deductions.pretax,...a.deductions.vol].filter(d=>re.test(d.name)).reduce((t,d)=>t+(d.ytd||0),0);
  const earnYtd=(re)=>Object.values(a.byCat).flatMap(c=>c.lines||[]).filter(e=>re.test(e.name)).reduce((t,e)=>t+(e.ytd||0),0);
  return {
    pensionable: (a.pers.normalReportableYtd||0)+(a.pers.specialReportableYtd||0),
    ot: (a.byCat.ot?.ytd||0)+(a.byCat.flsaInc?.ytd||0),
    longevNp: earnYtd(/Longevity NP/i),
    flex: earnYtd(/Cafeteria|Flex/i),
    def457: dedYtd(/Deferred Comp/i),
    dues: dedYtd(/Union Dues/i),
    medical: dedYtd(/^Medical|Dental|Vision/i),
    disability: dedYtd(/Disability/i),
    fedTaxable: a.ytd.fedTaxable||0,
    plan: a.pers.plan, rate: a.pers.rate, rateDerived: a.pers.rateDerived,
    checkDate: a.info.checkDate,
  };
}
const yearOf = d => { const m=/\/(\d{4})$/.exec(d||""); return m?+m[1]:null; };

export function ReadyToRetire({ C }) {
  const S = {
    card:{ background:C.card, border:`1px solid ${C.border}`, borderRadius:12, padding:"18px 20px", marginTop:16 },
    h:{ fontSize:12, fontWeight:800, letterSpacing:".08em", textTransform:"uppercase", color:C.gold, marginBottom:10 },
    p:{ fontSize:14, color:C.textMuted, lineHeight:1.6, margin:"0 0 8px" },
    privacy:{ background:"rgba(79,122,60,0.10)", border:`1px solid ${C.green}`, borderRadius:10, padding:"12px 16px", fontSize:13.5, color:C.text, lineHeight:1.55 },
    label:{ display:"block", fontSize:11, fontWeight:700, textTransform:"uppercase", letterSpacing:".04em", color:C.textDim, marginBottom:4 },
    input:{ border:`1px solid ${C.border}`, borderRadius:6, padding:"7px 9px", fontSize:14, background:"#fff", color:C.text, boxSizing:"border-box", width:"100%" },
    row:{ display:"flex", justifyContent:"space-between", padding:"5px 0", borderBottom:`1px solid ${C.border}`, fontSize:14 },
    k:{ color:C.textMuted }, v:{ fontVariantNumeric:"tabular-nums", color:C.text },
    small:{ fontSize:12, color:C.textDim, lineHeight:1.6 },
    btn:(on)=>({ background:on?C.accent:"transparent", color:on?"#fff":C.accent, border:`1px solid ${C.accent}`, borderRadius:7, cursor:"pointer", fontSize:12, fontWeight:700, padding:"6px 12px" }),
    big:(pos)=>({ fontSize:40, fontWeight:800, lineHeight:1.1, color: pos?C.danger:C.green }),
  };
  const [years, setYears] = useState({});   // { 2026: inputs }
  const [ams, setAms] = useState(null);
  const [status, setStatus] = useState("");
  const [filing, setFiling] = useState("mfj");
  const [spouseInc, setSpouseInc] = useState("");
  const [otherInc, setOtherInc] = useState("");
  const [healthMo, setHealthMo] = useState(400);
  const [pensionEst, setPensionEst] = useState("");   // myCalPERS monthly estimate
  const [pensionPct, setPensionPct] = useState(90);    // formula fallback %
  const [otOverride, setOtOverride] = useState(null);

  const yearKeys = Object.keys(years).map(Number).sort();
  const perYear = yearKeys.map(k => ({ year:k, ...years[k] }));
  const latest = perYear.length ? perYear[perYear.length-1] : null;
  const plan = latest?.plan || "Classic";

  const otVals = perYear.map(p => p.ot + p.longevNp);
  const otAvg = otVals.length ? otVals.reduce((a,b)=>a+b,0)/otVals.length : 0;
  const otHi = otVals.length ? Math.max(...otVals) : 0;
  const otLo = otVals.length ? Math.min(...otVals) : 0;
  const ot = otOverride!=null ? otOverride : Math.round(otAvg);

  // final comp: Classic = highest 12 months; PEPRA = highest 36-month average
  const pensVals = perYear.map(p => p.pensionable).sort((a,b)=>b-a);
  const finalCompAnnual = !pensVals.length ? 0 : (plan==="PEPRA"
    ? pensVals.slice(0,3).reduce((a,b)=>a+b,0)/Math.min(3,pensVals.length)
    : pensVals[0]);
  const pensionFormulaMo = finalCompAnnual/12 * (parseFloat(pensionPct)||0)/100;
  const pensionMonthly = (parseFloat(pensionEst)||0) > 0 ? parseFloat(pensionEst) : pensionFormulaMo;
  const pensionAnnual = pensionMonthly*12;

  const Y = latest || { pensionable:0, def457:0, dues:0, medical:0, disability:0, flex:0, fedTaxable:0, ot:0, longevNp:0, rate:0.09 };
  const persRate = Y.rate || 0.09;
  const persContribAnnual = Y.pensionable * persRate;
  const sp = parseFloat(spouseInc)||0, oth = parseFloat(otherInc)||0;

  const calc = useMemo(()=>{
    if (!latest) return null;
    const grossCashNow = Y.pensionable + ot + Y.flex;
    const actualOT = Y.ot + Y.longevNp;
    const fedTaxableNow = Math.max(0, Y.fedTaxable - actualOT + ot);
    const medWages = fedTaxableNow + Y.def457;
    const medicareNow = .0145*medWages + .009*Math.max(0, medWages-200000);
    const taxNow = householdMarginal(fedTaxableNow, sp, oth, filing);
    const benefitDeducts = Y.medical;
    const takeHomeNow = grossCashNow - persContribAnnual - Y.def457 - medicareNow - Y.dues - Y.disability - benefitDeducts - taxNow.total;
    const taxRet = householdMarginal(pensionAnnual, sp, oth, filing);
    const healthAnnual = (parseFloat(healthMo)||0)*12;
    const takeHomeRet = pensionAnnual - healthAnnual - taxRet.total;
    const makeUp = takeHomeNow - takeHomeRet;
    const fm = marginalRate(fedTaxableNow, sp, oth, filing, "fed"), cm = marginalRate(fedTaxableNow, sp, oth, filing, "ca");
    const w2Net = Math.max(.2, 1 - fm - cm - .0765), seNet = Math.max(.2, 1 - fm - cm - .153*.9235);
    return { grossCashNow, fedTaxableNow, medicareNow, taxNow, persContribAnnual, benefitDeducts, takeHomeNow,
      taxRet, healthAnnual, takeHomeRet, makeUp, sideW2: makeUp>0?makeUp/w2Net:0, sideSE: makeUp>0?makeUp/seNet:0 };
  }, [latest, ot, Y.flex, Y.def457, Y.dues, Y.disability, Y.medical, Y.pensionable, Y.fedTaxable, persContribAnnual, sp, oth, filing, pensionAnnual, healthMo]);

  async function onStubs(fileList){
    const files=[...fileList]; if(!files.length) return;
    setStatus(`Reading ${files.length} paystub${files.length>1?"s":""}…`);
    const next={...years}; let skipped=0;
    try{
      for (const f of files){
        const rows=await extractPdfRows(f);
        if(!isRosevilleStub(rows)){ skipped++; continue; }
        const a=analyze(parseStub(rows)); const inp=mkInputs(a); const yr=yearOf(inp.checkDate);
        if(!yr) continue;
        const ex=next[yr];
        if(!ex || new Date(inp.checkDate) > new Date(ex.checkDate)) next[yr]=inp;
      }
      setYears(next);
      setStatus(`Loaded ${Object.keys(next).length} year(s)${skipped?` · ${skipped} non-Roseville file(s) skipped`:""}. Everything stayed in your browser.`);
    }catch(e){ setStatus("Could not read a file: "+e.message); }
  }
  async function onAms(fileList){
    const files=[...fileList]; if(!files.length) return;
    setStatus("Reading CalPERS statement…");
    try{
      let best=null;
      for (const f of files){ const rows=await extractPdfRows(f); if(!isCalpersStatement(rows)) continue; const p=parseCalpersStatement(rows); if(p.ok && (!best || (p.fiscalYear||"")>(best.fiscalYear||""))) best=p; }
      setAms(best); setStatus(best?"CalPERS statement loaded (browser only).":"That didn't look like a CalPERS Annual Member Statement.");
    }catch(e){ setStatus("Could not read CalPERS file: "+e.message); }
  }

  const fmt = v => (v==null||isNaN(v)) ? "—" : (v<0?"−$":"$")+Math.abs(Math.round(v)).toLocaleString("en-US");
  const have = !!latest;

  return (
    <section style={{ marginTop:0, paddingBottom:12 }}>
      <div className="wrap">
        <div className="sec-head">
          <div className="sec-tag">Members</div>
          <div style={{ fontFamily:"'Source Serif 4',Georgia,serif", fontSize:26, fontWeight:700, color:C.text }}>Am I Ready to Retire?</div>
          <div className="sec-sub">Open your paystubs and get one honest number: if you retire, how much (if anything) would you have to replace each year to keep living the way you do now? Overtime is treated like a side job that ends when you retire.</div>
        </div>

        <div style={{ ...S.privacy, marginTop:14 }}>
          <b>Your paystub never leaves your device.</b> It is read inside your own browser — nothing is uploaded or sent to the Union.
          Figures are <b>estimates</b>; confirm your pension with a myCalPERS retirement estimate.
        </div>

        <div style={S.card}>
          <div style={S.h}>1 · Open your paystubs</div>
          <p style={S.p}>Open a December stub for each of the last few years so overtime averages out. The tool reads Classic vs. PEPRA and the 9% (or PEPRA) rate straight off the stub.</p>
          <input type="file" accept="application/pdf" multiple onChange={e=>onStubs(e.target.files)} />
          <div style={{ marginTop:10 }}>
            <div style={S.label} >CalPERS Annual Member Statement (optional)</div>
            <input type="file" accept="application/pdf" multiple onChange={e=>onAms(e.target.files)} />
          </div>
          {status && <div style={{ ...S.small, color:C.green, marginTop:8 }}>{status}</div>}
          {perYear.length>0 && (
            <div style={{ marginTop:10, fontSize:13, color:C.text }}>
              <b style={{color:C.accent}}>Loaded:</b>{" "}
              {perYear.map(p=>`${p.year} — ${plan} ${Math.round(persRate*1000)/10}% · pensionable ${fmt(p.pensionable)} · OT ${fmt(p.ot+p.longevNp)}`).join("   ·   ")}
            </div>
          )}
          {ams && <div style={{ marginTop:6, fontSize:13, color:C.text }}><b style={{color:C.accent}}>CalPERS {ams.fiscalYear}:</b> reportable pay ≈ {fmt((ams.taxDeferred||0)/0.09)} (tax-deferred {fmt(ams.taxDeferred)} ÷ 9%){ams.verified?" · self-check passed":""}</div>}
        </div>

        {!have && <div style={{ ...S.card, color:C.textMuted }}>Open at least one paystub above to see your make-up number.</div>}

        {have && calc && (
          <div style={{ display:"grid", gridTemplateColumns:"1fr", gap:16 }}>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(280px,1fr))", gap:16 }}>
              {/* inputs */}
              <div style={S.card}>
                <div style={S.h}>2 · Your numbers</div>
                <div style={S.label}>Overtime in a year (before tax)</div>
                <input type="range" min={0} max={Math.max(100000, Math.round(otHi*1.2))} step={500} value={ot} onChange={e=>setOtOverride(+e.target.value)} style={{width:"100%"}} />
                <div style={{ display:"flex", justifyContent:"space-between", fontSize:13, marginBottom:6 }}>
                  <span style={{ color:C.accent, fontWeight:700 }}>{fmt(ot)}/yr</span>
                  <span style={S.small}>your range {fmt(otLo)}–{fmt(otHi)} · avg {fmt(otAvg)}</span>
                </div>
                <div style={{ display:"flex", gap:6, marginBottom:14, flexWrap:"wrap" }}>
                  <button style={S.btn(false)} onClick={()=>setOtOverride(Math.round(otAvg))}>Avg</button>
                  <button style={S.btn(false)} onClick={()=>setOtOverride(0)}>No OT</button>
                  <button style={S.btn(false)} onClick={()=>setOtOverride(Math.round(otHi))}>High year</button>
                </div>
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
                  <div><div style={S.label}>Filing status</div>
                    <select style={S.input} value={filing} onChange={e=>setFiling(e.target.value)}>
                      <option value="mfj">Married filing jointly</option><option value="single">Single</option>
                    </select></div>
                  <div><div style={S.label}>Retiree health ($/mo)</div><input style={S.input} type="number" value={healthMo} onChange={e=>setHealthMo(e.target.value)} /></div>
                  <div><div style={S.label}>Spouse income ($/yr)</div><input style={S.input} type="number" placeholder="0" value={spouseInc} onChange={e=>setSpouseInc(e.target.value)} /></div>
                  <div><div style={S.label}>Other income ($/yr)</div><input style={S.input} type="number" placeholder="0" value={otherInc} onChange={e=>setOtherInc(e.target.value)} /></div>
                  <div><div style={S.label}>myCalPERS est. ($/mo)</div><input style={S.input} type="number" placeholder="best input" value={pensionEst} onChange={e=>setPensionEst(e.target.value)} /></div>
                  <div><div style={S.label}>…or pension % of pay</div><input style={S.input} type="number" step="1" value={pensionPct} onChange={e=>setPensionPct(e.target.value)} /></div>
                </div>
                <div style={{ ...S.small, marginTop:10 }}>
                  Pension used: <b style={{color:C.accent}}>{fmt(pensionMonthly)}/mo</b>{" "}
                  {(parseFloat(pensionEst)||0)>0 ? "(your myCalPERS estimate)" : `(estimate: ${plan==="PEPRA"?"highest 36-mo avg":"highest 12 months"} ${fmt(finalCompAnnual/12)}/mo × ${pensionPct}% — paste a myCalPERS estimate for the real number)`}
                </div>
              </div>

              {/* answer */}
              <div style={S.card}>
                <div style={S.h}>3 · The answer</div>
                {calc.makeUp>0 ? (
                  <><div style={S.big(true)}>{fmt(calc.makeUp)}/yr</div><div style={{ color:C.danger, fontWeight:700 }}>to make up in retirement</div><div style={S.small}>{fmt(calc.makeUp/12)}/mo after tax</div></>
                ) : (
                  <><div style={S.big(false)}>{fmt(-calc.makeUp)}/yr</div><div style={{ color:C.green, fontWeight:700 }}>retirement pays you MORE</div><div style={S.small}>{fmt(-calc.makeUp/12)}/mo after tax</div></>
                )}
                {calc.makeUp>0 && (
                  <div style={{ marginTop:12, padding:"10px 14px", background:"rgba(16,185,129,0.06)", border:`1px solid ${C.border}`, borderRadius:8 }}>
                    <div style={S.row}><span style={S.k}>Side job needed (W-2)</span><span style={S.v}>{fmt(calc.sideW2)}/yr</span></div>
                    <div style={{ ...S.row, borderBottom:"none" }}><span style={S.k}>Self-employed (realtor, etc.)</span><span style={S.v}>{fmt(calc.sideSE)}/yr</span></div>
                  </div>
                )}
              </div>
            </div>

            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(280px,1fr))", gap:16 }}>
              <div style={S.card}>
                <div style={{ ...S.label, color:C.accent }}>Working now (per year)</div>
                {[["Pensionable pay",Y.pensionable],["Overtime (+ longevity on OT)",ot],["Cafeteria / flex credit",Y.flex],
                  ["− PERS contribution",-calc.persContribAnnual],["− 457 deferrals",-Y.def457],["− Medicare",-calc.medicareNow],
                  ["− Union dues",-Y.dues],["− Medical/dental/vision",-calc.benefitDeducts],["− Income tax (fed+CA)",-calc.taxNow.total]
                 ].map(([k,v],i)=><div key={i} style={S.row}><span style={S.k}>{k}</span><span style={S.v}>{v<0?"−":""}{fmt(Math.abs(v))}</span></div>)}
                <div style={{ ...S.row, fontWeight:800, borderBottom:"none" }}><span>Take-home now</span><span style={S.v}>{fmt(calc.takeHomeNow)}</span></div>
              </div>
              <div style={S.card}>
                <div style={{ ...S.label, color:C.accent }}>Retired (per year)</div>
                <div style={S.row}><span style={S.k}>Pension</span><span style={S.v}>{fmt(pensionAnnual)}</span></div>
                <div style={S.row}><span style={S.k}>− Retiree health</span><span style={S.v}>−{fmt(calc.healthAnnual)}</span></div>
                <div style={S.row}><span style={S.k}>− Income tax (fed+CA)</span><span style={S.v}>−{fmt(calc.taxRet.total)}</span></div>
                <div style={{ ...S.row, fontWeight:800, borderBottom:"none" }}><span>Take-home retired</span><span style={S.v}>{fmt(calc.takeHomeRet)}</span></div>
                <div style={{ ...S.small, marginTop:10 }}>Overtime, PERS, 457, Medicare and dues all stop at retirement. Income tax uses {TAX_YEAR} federal + California brackets on your household. Estimate only — confirm your pension at myCalPERS.</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
