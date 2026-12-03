const PL_IND = [["1z","Wages"],["2b","Taxable interest"],["3a","Qualified dividends"],["3b","Ordinary dividends"],["4b","Taxable IRA distributions"],["5b","Taxable pensions"],["6b","Taxable Social Security"],["7","Capital gain or loss"],["s1-3","Business income (Sch 1 line 3)"],["s1-5","Rental, partnership, S corp (Sch 1 line 5)"],["8","Other income"],["10","Adjustments to income"],["11","Adjusted gross income"],["12","Standard or itemized deduction"],["13","QBI deduction"],["15","Taxable income"],["24","Total tax"],["25d","Federal tax withheld"],["26","Estimated tax payments"],["33","Total payments"],["34","Overpaid"],["37","Amount owed"]];
const PL_REQ = new Set(["11", "24"]);
const plNum = v => { const t = String(v ?? "").replace(/[$,\s]/g, ""); if (t === "" || t === "-") return undefined; const neg = /^\(.*\)$/.test(t) || /^-/.test(t); const n = parseFloat(t.replace(/[()-]/g, "")); return isFinite(n) ? Math.round(neg ? -n : n) : undefined; };
function plLineKey(line){ const s = String(line || "").trim(); const m = s.match(/sch(?:edule)?\.?\s*1\D*?(\d+)/i); if (m) return "s1-" + m[1]; const k = s.toLowerCase().replace(/^line\s*/, ""); return k === "1a" ? "1z" : k; }
function plFigures(){
  const m = S.meta || {}, fs = String(m.filingStatus || "");
  if (/1041|990/.test(fs)) return {kind: null};
  const states = [...new Set((m.returnsCy || []).map(r => String((r && r.code) || r || "").toUpperCase()).filter(c => /^[A-Z]{2}$/.test(c)))];
  if (!isBiz(m)) {
    const pre = {};
    ((S.yoy.federal && S.yoy.federal.rows) || []).forEach(r => { if (typeof r.cy === "number") { const k = plLineKey(r.line); if (pre[k] === undefined) pre[k] = Math.round(r.cy); } });
    const rows = PL_IND.map(([k, l]) => ({k, l, pre: pre[k], req: PL_REQ.has(k)}));
    states.forEach(c => rows.push({k: "st-" + c, l: c + " state tax", pre: undefined}));
    return {kind: "individual", rows, states, fromReturn: Object.keys(pre).length > 0};
  }
  const kind = /1120-?S/i.test(fs) ? "s" : /1065/.test(fs) ? "p" : "c";
  const B = bizB(); let c = null; try { c = B ? bizCalc(B) : null; } catch (e) { c = null; }
  const L = (c && c.L) || {}, r = v => typeof v === "number" && isFinite(v) ? Math.round(v) : undefined;
  const rows = kind === "c"
    ? [{k: "obi", l: "Taxable income (line 30)", pre: r(L["30"]), req: true}, {k: "oc", l: "Officer compensation", pre: r(L["12"])}, {k: "dist", l: "Dividends paid", pre: r(c && c.dist)}, {k: "tax", l: "Total tax (line 31)", pre: r(L["31"])}]
    : [{k: "obi", l: "Ordinary business income", pre: r(L[kind === "p" ? "23" : "22"]), req: true}, kind === "s" ? {k: "oc", l: "Officer compensation", pre: r(L["7"])} : {k: "gp", l: "Guaranteed payments", pre: r(L["10"])}, {k: "dist", l: "Distributions", pre: r(c && c.dist)}];
  return {kind: "business", ent: kind, rows, states, c, fromReturn: !!c};
}
const plVal = x => { const d = UI.drafts["pl-" + x.k]; return d != null ? plNum(d) : x.pre; };
function plBody(F){
  const v = {}; F.rows.forEach(x => { v[x.k] = plVal(x); });
  if (F.kind === "individual") {
    const f1040 = {}, schedule1 = {};
    F.rows.forEach(x => { if (v[x.k] === undefined || /^st-/.test(x.k)) return; if (/^s1-/.test(x.k)) schedule1[x.k.slice(3)] = v[x.k]; else f1040[x.k] = v[x.k]; });
    const states = F.states.map(code => Object.assign({code}, v["st-" + code] !== undefined ? {tax: v["st-" + code]} : {}));
    return {individual: {f1040, schedule1, states}};
  }
  const c = F.c, nums = o => { const out = {}; Object.keys(o || {}).forEach(k => { if (/^[A-Za-z0-9]{1,5}$/.test(k) && typeof o[k] === "number" && isFinite(o[k]) && Math.round(o[k])) out[k] = Math.round(o[k]); }); return out; };
  const page1 = c ? nums(c.L) : {}, scheduleK = c ? nums(c.K) : {};
  const obiLine = F.ent === "c" ? "30" : F.ent === "p" ? "23" : "22";
  if (v.obi !== undefined) { page1[obiLine] = v.obi; if (F.ent !== "c") scheduleK["1"] = v.obi; }
  if (v.gp !== undefined) page1["10"] = v.gp;
  const b = {page1, scheduleK};
  if (v.oc !== undefined) b.officerComp = v.oc;
  if (v.dist !== undefined) b.distributions = v.dist;
  if (v.tax !== undefined) b.entityTax = v.tax;
  return {business: b};
}
function vPlanner(){
  const role = window.WP && window.WP.role ? window.WP.role() : "", can = ["Owner", "Admin", "Preparer"].includes(role), m = S.meta || {}, sent = m.plannerImport;
  const head = `<div class="panel" style="margin-top:16px"><div class="panel-h"><h3>Send to Planner</h3><span class="sub">The signed-off figures go straight into this client's Baseline in Tax Plans</span></div><div class="panel-b">`;
  if (!S.final) return head + `<p class="muted" style="margin:0;font-size:13px">This opens once the reviewer signs off.</p></div></div>`;
  const F = plFigures();
  if (!F.kind) return head + `<p class="muted" style="margin:0;font-size:13px">The planner takes individual, S corporation, partnership and C corporation returns, so this return isn't sent.</p></div></div>`;
  const sentNow = sent && sent.version === S.final.at;
  const done = sent ? `<div class="done">${sentNow ? "Sent" : "Last sent"} on ${ftime(sent.at)} by ${esc(sent.by === meId ? "you" : (names[sent.by] || String(sent.by || "someone").split("@")[0]))}. Tax Plans makes it this client's ${esc(String((S.meta && S.meta.taxYear) || ""))} Baseline automatically (the Baseline it replaces is kept)${sent.matched ? "" : "; if Tax Plans has no client by this name, it creates one"}.${sentNow ? "" : " The reviewer signed off again since, so these figures can be sent again."}${window.WP && window.WP.canUsePlanner && !window.WP.canUsePlanner() ? "" : ` <a href="${esc((window.WP && window.WP.plannerUrl) || "/")}" target="_blank" rel="noopener">Open the planner</a>`}</div>` : "";
  if (sentNow) return head + done + `</div></div>`;
  const rows = F.rows.map(x => { const d = UI.drafts["pl-" + x.k]; const val = d != null ? d : (x.pre !== undefined ? String(x.pre) : "");
    return `<tr><td>${esc(x.l)}${x.req ? ` <span class="faint">(needed)</span>` : ""}</td><td>${can ? `<input type="text" inputmode="decimal" id="pl-${esc(x.k)}" data-draft="pl-${esc(x.k)}" value="${esc(val)}" placeholder="–" style="text-align:right;min-width:120px" aria-label="${esc(x.l)}">` : `<span class="num">${val ? esc(val) : "–"}</span>`}</td></tr>`; }).join("");
  const note = F.fromReturn ? (F.kind === "business" ? "Filled in from the books. Correct anything that changed on the final return." : "Filled in from this year's column of the year-over-year comparison. Check them against the final return.")
    : (F.kind === "business" ? "There are no books on this workpaper, so type the figures from the final return." : "This year's return figures aren't on the workpaper yet, so type them from the final return.");
  return head + done + `<p class="hint" style="margin:0 0 10px">${note} Whole dollars. Nothing in the planner changes until someone applies it.${m.sample ? " This is a test client." : ""}</p>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Line</th><th class="r">${esc(String(m.taxYear || ""))} return</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${can ? `<div class="actions" style="margin-top:12px"><button class="btn primary" data-act="pl-send" ${UI.plBusy ? "disabled" : ""}>${UI.plBusy ? "Sending…" : "Send to Planner"}</button></div>` : `<p class="muted" style="margin:10px 0 0;font-size:13px">Preparers, admins and owners can send this.</p>`}
  </div></div>`;
}
