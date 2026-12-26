// MerpTool.jsx — "MERP vs PERS" tab (private: admin / Eboard only).
// Shows the standalone MERP vs PERS calculator inside a sandboxed frame so its own
// styles and script stay separate from the rest of the site. Nothing is sent anywhere;
// every figure is calculated in the viewer's browser.
import { useState, useEffect } from "react";
import merpHtml from "./merpCalculatorHtml.js";

export function MerpTool({ C }) {
  const [height, setHeight] = useState(2200);
  useEffect(() => {
    const onMsg = (e) => {
      const h = e && e.data && e.data.merpHeight;
      if (typeof h === "number" && h > 200 && h < 20000) setHeight(Math.ceil(h) + 8);
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);
  return (
    <section><div className="wrap">
      <div style={{ background: "rgba(151,114,47,0.08)", border: `1px solid ${C.gold}`, borderRadius: "10px",
                    padding: "10px 14px", fontSize: "13px", color: C.text, lineHeight: 1.5, marginTop: "16px" }}>
        <b>Eboard members or designees only.</b> Estimates, never a guarantee of any benefit.
        Do not share outside the Executive Board without the MERP Trustee&rsquo;s approval.
      </div>
      <iframe title="MERP vs PERS sick-leave calculator" srcDoc={merpHtml} sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
              style={{ width: "100%", height: `${height}px`, border: 0, marginTop: "12px", background: "transparent" }} />
    </div></section>
  );
}
