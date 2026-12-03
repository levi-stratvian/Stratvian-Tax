/* Staff scoring screens for Workpapers: the preparer's difficulty facts and units, the reviewer's
   Review 1 step (difficulty and note grading), My Season, Team, Awards, the Manager Queue and
   planning-opportunity flags. The page calls window.KPI from a few small hooks; the rules are
   in kpi-rules.js, shared with the server. Every number comes from /workpapers/api/kpi, which
   decides what this person may see. */
(function () {
  'use strict';
  const API = '/workpapers/api/kpi';
  let csrf = (window.WP_BOOT || {}).csrf || '';
  const RR = () => window.KPIRules;
  /* On the Performance page (/performance) the screens fill the page instead of covering Workpapers.
     That page sets window.KPI_PAGE = { main: element, onView(view) } before loading this file. */
  const PAGE = window.KPI_PAGE || null;
  // TaxDome screens load only when the site has a TaxDome key.
  if ((window.WP_BOOT || {}).taxdome && !document.getElementById('tdx-js')) { const sc = document.createElement('script'); sc.id = 'tdx-js'; sc.src = '/workpapers/taxdome.js'; document.head.appendChild(sc); }
  const K = { units: {}, unitsAt: 0, ret: {}, retAt: {}, ov: null, modal: null, pass: false, roster: null, busy: false };

  /* ---------- server ---------- */
  async function api(path, body, retried) {
    const init = { credentials: 'same-origin', headers: { 'x-csrf-token': csrf } };
    if (body !== undefined) { init.method = 'POST'; init.headers['content-type'] = 'application/json'; init.body = JSON.stringify(body); }
    const r = await fetch(API + path, init);
    const j = await r.json().catch(() => null);
    if (r.ok) return j;
    const msg = (j && j.message) || 'HTTP ' + r.status;
    if (r.status === 403 && !retried && /session token/i.test(msg)) {
      const s = await fetch('/workpapers/api/session', { credentials: 'same-origin' }).then(x => x.json()).catch(() => null);
      if (s && s.csrf) { csrf = s.csrf; return api(path, body, true); }
    }
    const e = new Error(msg); e.code = j && j.code; throw e;
  }
  const H = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  /* The Workpapers page keeps its state inside a closure, so it hands over a small bridge
     (window.KPI_CTX, added by scripts/wp-inject/kpi-patches.js). Bare names are the fallback
     for the preview and the tests. */
  const CTX = () => window.KPI_CTX || null;
  const rer = () => { try { const c = CTX(); if (c) c.schedule(); else if (typeof schedule === 'function') schedule(); } catch (e) { /* page not ready */ } };
  const say = m => { try { const c = CTX(); if (c) c.toast(m); else toast(m); } catch (e) { console.log(m); } };
  const pct = v => (v === null || v === undefined ? '–' : Math.round(v * 100) + '%');
  const num = (v, d = 2) => (v === null || v === undefined ? '–' : Number(v).toLocaleString('en-US', { maximumFractionDigits: d }));
  const day = iso => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '');
  const SEV_TONE = { Critical: 'red', Standard: 'amber', Cosmetic: 'grey' };
  const ico = n => { try { const c = CTX(); if (c) return c.icon(n) || ''; return typeof icon === 'function' ? icon(n) : ''; } catch (e) { return ''; } };
  const reviewer = () => { try { const c = CTX(); return c ? !!c.isReviewer : !!isReviewer; } catch (e) { return false; } };
  const myId = () => { try { const c = CTX(); return c ? c.meId : meId; } catch (e) { return null; } };
  const wpNow = () => { try { const u = CTX() ? CTX().UI : UI; return u.view === 'wp' ? u.wpId : null; } catch (e) { return null; } };
  const owner = () => { try { return (window.WP && window.WP.role && window.WP.role()) === 'Owner'; } catch (e) { return false; } };

  /* ---------- loading ---------- */
  function loadUnits(force) {
    if (!force && Date.now() - K.unitsAt < 30000) return;
    K.unitsAt = Date.now();
    api('/units').then(j => { K.units = j.units || {}; rer(); }).catch(() => {});
  }
  function loadRet(id, force) {
    if (!id) return null;
    if (force || !K.retAt[id] || Date.now() - K.retAt[id] > 20000) {
      K.retAt[id] = Date.now();
      api('/return/' + encodeURIComponent(id)).then(j => { K.ret[id] = j; rer(); }).catch(() => {});
    }
    return K.ret[id] || null;
  }

  /* ---------- styles ---------- */
  const css = `
  .kpi-ov{position:fixed;inset:0;z-index:140;background:var(--bg);overflow:auto;color:var(--ink)}
  .kpi-top{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:10px;padding:12px 20px;background:var(--panel);border-bottom:1px solid var(--line)}
  .kpi-top h2{margin:0;font:700 18px var(--font-display,inherit)}
  .kpi-top .sp{flex:1}
  .kpi-tabs{display:flex;gap:6px;flex-wrap:wrap;padding:10px 20px 0}
  .kpi-tabs button{border:1px solid var(--line);background:var(--panel);border-radius:999px;padding:5px 12px;font-weight:600;font-size:12.5px;cursor:pointer;color:var(--ink)}
  .kpi-tabs button.on{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
  .kpi-body{padding:16px 20px 40px;max-width:1100px;display:flex;flex-direction:column;gap:14px}
  .kpi-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
  .kpi-card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px 16px}
  .kpi-card h4{margin:0 0 6px;font-size:12px;color:var(--muted);font-weight:700;text-transform:uppercase;letter-spacing:.03em}
  .kpi-big{font:700 26px var(--font-display,inherit)}
  .kpi-sub{font-size:12.5px;color:var(--muted)}
  .kpi-bar{height:10px;border-radius:999px;background:var(--line-2);overflow:hidden;margin:8px 0 4px}
  .kpi-bar>i{display:block;height:100%;background:var(--accent);border-radius:999px}
  .kpi-bar.gold>i{background:var(--gold)}
  .kpi-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
  .kpi-tbl{width:100%;border-collapse:collapse;font-size:13px}
  .kpi-pod th .linkbtn{font:inherit;color:inherit;white-space:nowrap}.kpi-pod tr.tot td{border-top:2px solid var(--line);background:var(--bg-2, #f6f7f5)}.kpi-pod td{white-space:nowrap}
  .kpi-tbl th{text-align:left;font-size:11.5px;color:var(--muted);font-weight:700;padding:6px 8px;border-bottom:1px solid var(--line)}
  .kpi-tbl td{padding:7px 8px;border-bottom:1px solid var(--line-2);vertical-align:top}
  .kpi-note{font-size:13px;line-height:1.4}
  .kpi-badge{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);border-radius:999px;padding:4px 10px;font-size:12.5px;background:var(--panel-2)}
  .kpi-badge b{color:var(--gold-ink)}
  .kpi-award{display:flex;gap:12px;align-items:flex-start}
  .kpi-award .tro{font-size:22px;line-height:1}
  .kpi-box{border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-top:10px;background:var(--panel-2)}
  .kpi-box label{display:flex;gap:7px;align-items:center;font-size:13px;margin:3px 0}
  .kpi-units{display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:700;border-radius:999px;padding:1px 7px;margin-left:6px;background:var(--accent-soft);color:var(--accent);border:1px solid rgba(23,63,54,.18);white-space:nowrap}
  .kpi-units.est{background:var(--paper-2,#f2f4f2);color:var(--muted);border-color:var(--line)}
  .kpi-tag{margin-left:4px}
  .kpi-modal{width:min(640px,calc(100vw - 32px))!important;max-height:calc(100vh - 48px);overflow:auto}
  .kpi-modal textarea,.kpi-ov textarea{width:100%;min-height:54px;font:inherit;font-size:13px;border:1px solid var(--line);border-radius:8px;padding:7px 9px;background:var(--panel);color:var(--ink);box-sizing:border-box}
  .kpi-modal select,.kpi-ov select,.kpi-ov input[type=text],.kpi-ov input[type=number],.kpi-modal input[type=text]{font:inherit;font-size:13px;border:1px solid var(--line);border-radius:8px;padding:6px 8px;background:var(--panel);color:var(--ink)}
  .kpi-empty{color:var(--muted);font-size:13px;padding:6px 0}
  .kpi-priv{font-size:12px;color:var(--muted);display:flex;gap:6px;align-items:center}
  .kpi-weeks{display:flex;gap:6px;align-items:flex-end;height:60px;margin-top:8px}
  .kpi-weeks div{flex:1;background:var(--accent-soft);border-radius:4px 4px 0 0;position:relative;min-height:2px}
  .kpi-weeks div span{position:absolute;top:-16px;left:0;right:0;text-align:center;font-size:10.5px;color:var(--muted)}
  .kpi-hero{padding:16px 18px 14px}
  .kpi-hero .kpi-big{font-size:30px}
  .kpi-chip{display:inline-flex;align-items:center;gap:5px;border-radius:999px;padding:3px 10px;font-size:12px;font-weight:700;border:1px solid var(--line);background:var(--panel-2);color:var(--muted);white-space:nowrap}
  .kpi-chip.go{border-color:var(--accent);color:var(--accent);background:var(--accent-soft)}
  .kpi-chip.gold{border-color:var(--gold);color:var(--gold-ink);background:var(--panel-2)}
  .kpi-track{position:relative;height:14px;border-radius:999px;background:var(--line-2);margin:14px 0 26px}
  .kpi-track>i{position:absolute;left:0;top:0;bottom:0;border-radius:999px;background:var(--accent);transform-origin:left center;animation:kpi-grow .8s cubic-bezier(.2,.7,.2,1)}
  .kpi-track.met>i{background:var(--gold)}
  .kpi-track .tk{position:absolute;top:-4px;bottom:-4px;width:2px;margin-left:-1px;background:var(--panel);opacity:.9}
  .kpi-track .tk span{position:absolute;top:22px;left:50%;transform:translateX(-50%);font-size:10.5px;color:var(--muted);white-space:nowrap}
  .kpi-track .tk.end span{left:auto;right:0;transform:none}
  .kpi-track .pace{position:absolute;top:-5px;bottom:-5px;margin-left:-1px;border-left:2px dotted var(--ink);opacity:.45}
  @keyframes kpi-grow{from{transform:scaleX(0)}}
  @media (prefers-reduced-motion:reduce){.kpi-track>i,.kpi-nwk>div>i{animation:none}}
  .kpi-tile .kpi-big{font-size:22px}
  .kpi-new{display:inline-block;margin-left:8px;font-size:11px;font-weight:700;color:var(--gold-ink);border:1px solid var(--gold);border-radius:999px;padding:1px 8px;vertical-align:middle}
  .kpi-next{display:flex;flex-direction:column;gap:10px}
  .kpi-next .ln{display:flex;justify-content:space-between;gap:8px;font-size:13px}
  .kpi-next .ln b{font-weight:600}
  .kpi-next .kpi-bar{height:6px;margin:4px 0 0}
  .kpi-next .done .kpi-bar>i{background:var(--gold)}
  .kpi-hist{display:flex;gap:8px;align-items:stretch;height:96px;margin-top:22px}
  .kpi-hist>div{flex:1;position:relative;display:flex;flex-direction:column;justify-content:flex-end}
  .kpi-hist>div>i{display:block;background:var(--accent-soft);border-radius:4px 4px 0 0;min-height:2px}
  .kpi-hist>div.met>i{background:var(--gold)}
  .kpi-hist>div.cur>i{background:var(--accent)}
  .kpi-hist>div.cur.met>i{background:var(--gold)}
  .kpi-hist>div>b{position:absolute;left:-3px;right:-3px;border-top:2px dashed var(--muted);opacity:.55}
  .kpi-hist>div>span{position:absolute;top:-17px;left:0;right:0;text-align:center;font-size:10.5px;color:var(--muted)}
  .kpi-histx{display:flex;gap:8px;margin-top:4px}
  .kpi-histx span{flex:1;text-align:center;font-size:10.5px;color:var(--muted)}
  .kpi-nwk{display:block;width:calc(100% - 16px);margin:2px 8px 6px;padding:7px 9px;border:1px solid var(--line);border-radius:9px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
  .kpi-nwk:hover{border-color:var(--accent)}
  .kpi-nwk .ln{display:flex;justify-content:space-between;font-size:11.5px;color:var(--muted)}
  .kpi-nwk .ln b{color:var(--ink);font-weight:700}
  .kpi-nwk>div{height:5px;border-radius:999px;background:var(--line-2);overflow:hidden;margin-top:5px}
  .kpi-nwk>div>i{display:block;height:100%;background:var(--accent);border-radius:999px;transform-origin:left center;animation:kpi-grow .8s cubic-bezier(.2,.7,.2,1)}
  .kpi-nwk.met>div>i{background:var(--gold)}
  .kpi-ring{position:relative;display:grid;place-items:center;width:38px;height:38px;flex:none;margin-left:6px;border-radius:50%;text-decoration:none}
  .kpi-ring svg{position:absolute;inset:0;width:38px;height:38px}
  .kpi-ring b{position:relative;font:800 10px Inter,system-ui,sans-serif;color:var(--accent);letter-spacing:-.02em}
  .kpi-ring.won b{font-size:16px;animation:kpibob 1.6s ease-in-out infinite}
  .kpi-ring.t3{filter:drop-shadow(0 0 6px rgba(239,188,71,.8))}
  .kpi-ring i{position:absolute;inset:-3px;border-radius:50%;animation:kpipulse 2s ease-out infinite}
  .kpi-ring:hover{transform:scale(1.08);transition:transform .15s}
  @keyframes kpibob{0%,100%{transform:translateY(0)}50%{transform:translateY(-2px) scale(1.08)}}
  @keyframes kpipulse{0%{box-shadow:0 0 0 0 rgba(239,188,71,.55)}100%{box-shadow:0 0 0 10px rgba(239,188,71,0)}}
  @media (prefers-reduced-motion:reduce){.kpi-ring.won b,.kpi-ring i{animation:none}}
  .kpi-ov.kpi-page{position:static;inset:auto;z-index:auto;background:transparent;overflow:visible}
  .kpi-page .kpi-top{position:static;background:transparent;border:0;padding:0 0 6px}
  .kpi-page .kpi-top h2{font-size:24px;color:var(--accent)}
  .kpi-page .kpi-tabs{padding:4px 0 0}
  .kpi-page .kpi-body{padding:8px 0 40px;max-width:1120px}
  .pf-hero{position:relative;overflow:hidden;border-radius:18px;padding:22px 24px;color:#fff;background:radial-gradient(120% 140% at 100% 0%,#2a7a63 0%,#1e564a 38%,#173f36 100%);display:grid;grid-template-columns:auto 1fr;gap:22px;align-items:center}
  .pf-hero h3{margin:0 0 2px;font:700 22px var(--font-display,inherit);color:#fff}
  .pf-hero .sub{color:#cfe3da;font-size:13.5px}
  .pf-ring{position:relative;width:150px;height:150px}
  .pf-ring svg{width:150px;height:150px;transform:rotate(-90deg)}
  .pf-ring .c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
  .pf-ring .c b{font:800 34px var(--font-display,inherit);line-height:1}
  .pf-ring .c span{font-size:11.5px;color:#cfe3da}
  .pf-stars{display:flex;gap:6px;margin:12px 0 6px}
  .pf-star{width:40px;height:40px;filter:drop-shadow(0 2px 6px rgba(0,0,0,.25))}
  .pf-star.off{opacity:.28}
  .pf-star.pop{animation:pfpop .7s cubic-bezier(.2,1.6,.4,1) both}
  @keyframes pfpop{0%{transform:scale(.2) rotate(-30deg);opacity:0}100%{transform:scale(1) rotate(0);opacity:1}}
  .pf-steps{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
  .pf-step{font-size:12px;padding:4px 10px;border-radius:20px;background:rgba(255,255,255,.12);color:#e8f1ec}
  .pf-step.got{background:#efbc47;color:#3b2a05;font-weight:700}
  .pf-trk{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px}
  .pf-tk{display:flex;flex-direction:column;align-items:center;text-align:center;gap:4px}
  .pf-tk h4{align-self:stretch;text-align:left}
  .pf-gauge{width:100%;max-width:190px;display:block}
  .pf-gauge .gv,.pf-chart .gv{font:800 22px var(--font-display,Inter);fill:var(--accent)}
  .pf-chart{width:100%;height:auto;display:block}
  .pf-chart .ax,.pf-gauge .ax{font:600 10.5px Inter,sans-serif;fill:#7d8a83}
  .pf-chart .ax.cur{fill:var(--accent);font-weight:800}
  .pf-chart .vl{font:700 11px Inter,sans-serif;fill:#3a4a43}
  .pf-chart .st{font:12px Inter,sans-serif;fill:#8a5a12}
  .pf-big{font:800 26px var(--font-display,Inter);color:var(--accent);margin:14px 0 6px}
  .pf-big span{font-size:14px;color:var(--muted)}
  .pf-legend{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--muted)}
  .pf-legend i{display:inline-block;width:10px;height:10px;border-radius:3px}
  .pf-legend b.dash{display:inline-block;width:16px;border-top:2px dashed #173f36}
  .pf-legend b.dot{display:inline-block;width:16px;border-top:2px dotted #b98410}
  .pf-sec{font:800 18px var(--font-display,Inter);color:var(--accent);margin:4px 0}
  .pf-more{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:4px 16px}
  .pf-more summary{cursor:pointer;font-weight:700;padding:10px 0;color:var(--accent)}
  .pf-more-in{display:flex;flex-direction:column;gap:14px;padding-bottom:14px}
  @media (max-width:1100px){.pf-trk{grid-template-columns:repeat(3,minmax(0,1fr))}}
  @media (max-width:700px){.pf-trk{grid-template-columns:repeat(2,minmax(0,1fr))}}
  .pf-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
  .pf-tile{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px 16px;position:relative;overflow:hidden}
  .pf-tile .e{font-size:22px;line-height:1}
  .pf-tile .k{font-size:12px;color:var(--muted);font-weight:600;margin-top:6px}
  .pf-tile .v{font:800 28px var(--font-display,inherit);color:var(--accent);margin-top:2px}
  .pf-tile .d{font-size:12px;color:var(--muted)}
  .pf-two{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:14px}
  .pf-quest{display:flex;gap:12px;align-items:center;padding:10px 0;border-top:1px solid var(--line-2)}
  .pf-quest:first-of-type{border-top:0}
  .pf-quest .ic{width:38px;height:38px;flex:none;border-radius:11px;display:grid;place-items:center;font-size:19px;background:var(--accent-soft)}
  .pf-quest.done .ic{background:#fdf4de}
  .pf-quest .m{flex:1;min-width:0}
  .pf-quest .m b{font-size:13.5px}
  .pf-trophies{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:10px}
  .pf-trophy{border:1px solid var(--line);border-radius:14px;padding:12px 10px;text-align:center;background:var(--panel-2)}
  .pf-trophy .t{font-size:30px;line-height:1.1}
  .pf-trophy b{display:block;font-size:12.5px;margin-top:6px}
  .pf-trophy span{display:block;font-size:11px;color:var(--muted);margin-top:2px}
  .pf-trophy.locked{background:transparent;border-style:dashed}
  .pf-trophy.locked .t{filter:grayscale(1);opacity:.35}
  .pf-trophy.won{background:linear-gradient(180deg,#fff8e6,#fff);border-color:#efd58f}
  .pf-podium{display:flex;align-items:flex-end;justify-content:center;gap:10px;padding-top:6px}
  .pf-podium div{flex:1;max-width:120px;text-align:center}
  .pf-podium .blk{border-radius:10px 10px 0 0;background:var(--accent-soft);display:flex;align-items:flex-start;justify-content:center;padding-top:6px;font-weight:800;color:var(--accent)}
  .pf-podium .p1 .blk{height:78px;background:linear-gradient(180deg,#f7d77a,#efbc47);color:#3b2a05}
  .pf-podium .p2 .blk{height:56px}.pf-podium .p3 .blk{height:40px}
  .pf-podium .nm{font-size:12.5px;font-weight:700;margin-bottom:4px}
  .pf-podium .pt{font-size:11.5px;color:var(--muted);margin-bottom:4px}
  .pf-weeks{display:flex;gap:8px;flex-wrap:wrap}
  .pf-wk{flex:1;min-width:70px;border:1px solid var(--line);border-radius:12px;padding:8px 6px;text-align:center;background:var(--panel)}
  .pf-wk.cur{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent-soft)}
  .pf-wk .s{font-size:14px;letter-spacing:1px;color:#efbc47}
  .pf-wk .s i{color:var(--line);font-style:normal}
  .pf-wk span{display:block;font-size:11px;color:var(--muted);margin-top:2px}
  .pf-confetti{position:fixed;inset:0;pointer-events:none;z-index:400;overflow:hidden}
  .pf-confetti i{position:absolute;top:-12px;width:9px;height:14px;border-radius:2px;animation:pffall linear forwards}
  @keyframes pffall{to{transform:translateY(105vh) rotate(720deg);opacity:.9}}
  @media (max-width:980px){.pf-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.pf-two{grid-template-columns:1fr}.pf-hero{grid-template-columns:1fr}}
  @media (prefers-reduced-motion:reduce){.pf-star.pop{animation:none}.pf-confetti{display:none}}
  `;
  function addCss() { if (document.getElementById('kpi-css')) return; const s = document.createElement('style'); s.id = 'kpi-css'; s.textContent = css; document.head.appendChild(s); }

  /* ---------- hooks used by the page ---------- */
  const STAR = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/></svg>';
  const FLAG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>';
  /* The signed-in person's own week, for the small bar in the menu. */
  function loadWeek(force) {
    if (!force && Date.now() - (K.weekAt || 0) < 60000) return;
    K.weekAt = Date.now();
    api('/week').then(j => { K.week = j.week || null; cheerOnce(K.week); rer(); }).catch(() => {});
  }
  function cheerOnce(w) {
    if (!w || !w.target || w.units < w.target) return;
    const key = 'stratvian-kpi-goal-' + (myId() || '') + '-' + w.from;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch (e) { return; }
    say(w.kind === 'sign' ? `Signing goal reached: ${num(w.units)} of ${num(w.target)} returns signed this week.` : `Weekly goal reached: ${num(w.units)} of ${num(w.target)} units.`);
  }
  function navWeek() {
    const w = K.week;
    if (!w || !w.target) return '';
    const met = w.units >= w.target, p = Math.min(100, Math.round(w.units / w.target * 100)), sign = w.kind === 'sign';
    return `<button type="button" class="kpi-nwk${met ? ' met' : ''}" data-act="kpi" data-v="season" title="${sign ? 'Returns you signed off this week, against your signing goal' : 'Units signed off as preparer this week, against your weekly goal'}">
      <span class="ln"><span>${met ? (sign ? 'Signing goal reached' : 'Weekly goal reached') : (sign ? 'Signed this week' : 'This week')}</span><span><b>${num(w.units)}</b> / ${num(w.target)}</span></span><div><i style="width:${p}%"></i></div></button>`;
  }
  /* The weekly goal tracker, top right of the Workpapers header: a ring that fills toward this week's
     goal. Past the goal it turns gold with a flame, past the 125% stretch a trophy. Opens Performance. */
  function goalRing() {
    addCss(); loadWeek();
    const w = K.week; if (!w || !w.target) return '';
    const f = w.units / w.target, pct = Math.round(f * 100), r = 15, C = 2 * Math.PI * r;
    const tier = f >= 1.25 ? 3 : f >= 1 ? 2 : 0, icon = tier === 3 ? '🏆' : tier === 2 ? '🔥' : '';
    const lab = (w.kind === 'sign' ? 'Returns signed' : 'Units') + ' this week: ' + num(w.units) + ' of ' + num(w.target) + (tier === 3 ? '. Stretch smashed!' : tier === 2 ? '. Weekly goal beaten!' : '') + ' Click for Performance.';
    return `<a class="kpi-ring${tier ? ' won t' + tier : ''}" href="/performance" title="${H(lab)}" aria-label="${H(lab)}">
      <svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="${r}" fill="none" stroke="var(--line)" stroke-width="4"/>
      <circle cx="18" cy="18" r="${r}" fill="none" stroke="${tier ? '#efbc47' : 'var(--accent)'}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${(C * Math.min(1, f)).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 18 18)"/></svg>
      <b>${icon || Math.min(pct, 999) + '%'}</b>${tier ? '<i></i>' : ''}</a>`;
  }
  function nav(inWp) {
    addCss(); loadUnits();
    // Staff scoring lives in the Performance app now; Workpapers keeps one way in.
    // The TaxDome Jobs screens are off until the firm decides how to use the TaxDome connection.
    // The weekly goal now shows as the ring beside the logo (apps-menu.js), so no week bar here.
    let h = `<div class="nav-label">Performance</div>`;
    h += `<button type="button" data-act="kpi" data-v="perf">${STAR}<span>My Performance</span></button>`;
    if (inWp) h += `<button type="button" data-act="kpi" data-v="flag" title="Flag a tax planning opportunity for this client's tax manager">${FLAG}<span>Flag Planning Opp</span></button>`;
    return h;
  }
  function badge(w) {
    if (!w || !w.id) return '';
    const u = K.units[w.id];
    if (!u) return '';
    return `<span class="kpi-units${u.est ? ' est' : ''}" title="${u.est ? 'Estimated difficulty units' : u.ok ? 'Difficulty units, confirmed at Review 1' : 'Difficulty units'}">${num(u.u)} u${u.est ? ' est.' : ''}</span>`;
  }
  function prepBox() {
    addCss();
    const id = wpNow(); const d = loadRet(id);
    if (!d) return `<div class="kpi-box"><span class="kpi-sub">Loading difficulty…</span></div>`;
    const r = d.ret, f = r.flags || {}, locked = !!r.review1At;
    const R = RR(); const cat = R && R.CAT[r.cat];
    const cb = (k, l) => `<label><input type="checkbox" data-kpi-flag="${k}" ${f[k] ? 'checked' : ''} ${locked ? 'disabled' : ''}> ${l}</label>`;
    const kinds = [['original', 'Original return'], ['amended', 'Amended return'], ['extension', 'Extension with projection'], ['projection', 'Projection or quarterly estimate']];
    return `<div class="kpi-box"><div class="kpi-row" style="justify-content:space-between"><b style="font-size:13px">Return difficulty</b><span class="kpi-units">${num(r.units)} units</span></div>
      <div class="kpi-sub" style="margin:4px 0 6px">${H(cat ? cat.l : '')}${r.extraStates ? ` + ${r.extraStates} more state or local return${r.extraStates > 1 ? 's' : ''}` : ''}${locked ? ` · ${r.catBy === 'reviewer' ? 'set' : 'confirmed'} by the reviewer at Review 1` : ' · the reviewer confirms this at Review 1'}</div>
      <select data-kpi-flag="jobKind" ${locked ? 'disabled' : ''} aria-label="Job type">${kinds.map(([k, l]) => `<option value="${k}" ${(f.jobKind || 'original') === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      ${cb('k1s3', '3 or more K-1s')}${cb('rentals', 'Multiple rentals')}${cb('equity', 'Equity compensation')}${cb('ajes', 'Books needed AJEs')}${cb('firstYear', 'First year with Stratvian')}</div>`;
  }
  function reviewerBox() {
    const id = wpNow(); const d = loadRet(id);
    let prep = null, fin = null; try { const st = CTX() ? CTX().S : S; prep = st.prep; fin = st.final; } catch (e) { /* */ }
    if (!d) return '';
    const r = d.ret;
    let h = `<div class="kpi-box"><div class="kpi-row" style="justify-content:space-between"><b style="font-size:13px">Review 1</b>${r.units !== undefined ? `<span class="kpi-units">${num(r.units)} units</span>` : ''}</div>`;
    h += `<div class="kpi-sub" style="margin-top:4px">${r.review1At ? `Done ${day(r.review1At)} · difficulty ${r.catBy === 'reviewer' ? 'overridden' : 'confirmed'} · round ${r.rounds || 1}${r.cycleDays !== null ? ` · ${r.cycleDays} business days from prep start to Review 1` : ''}` : 'Not done yet. Sending back or signing off starts it: you confirm the difficulty and Claude grades the Round 1 notes.'}</div>`;
    if (reviewer() && prep && !fin && prep.by !== myId()) h += `<div style="margin-top:8px"><button class="btn sm" data-act="kpi" data-v="sendback">Send back to preparer</button></div>`;
    const dc = d.dirCheck;
    if (dc && (dc.can || dc.check)) {
      const c = dc.check;
      h += `<div class="kpi-sub" style="margin-top:8px;border-top:1px solid var(--line);padding-top:8px"><b>Director check</b> · ${c ? `${H(c.director)}, ${day(c.at)}: ${missedLine(c)}` : `Grade how well ${H(dc.manager || 'the manager')} reviewed this return.`}</div>`;
      if (dc.can && (!c || c.mine)) h += `<div style="margin-top:6px"><button class="btn sm" data-kpi="dc-open">${c ? 'Change Director check' : 'Director check'}</button></div>`;
    }
    return h + afterBox(d) + `</div>`;
  }
  function pointTag(p) {
    const id = wpNow(); const d = K.ret[id];
    let h = p.auto ? `<span class="pill grey kpi-tag" title="Made automatically when the reviewer changed a figure">Auto</span>` : '';
    const g = d && d.grades && d.grades.find(x => x.pointId === p.id);
    if (!g) return h;
    if (!g.severity) h += `<span class="pill grey kpi-tag" title="${H(g.reason || '')}">Needs a grade</span>`;
    else h += `<span class="pill ${SEV_TONE[g.severity] || 'grey'} kpi-tag" title="${H(g.reason || '')}">${H(g.severity)}${g.decision ? ' (manager)' : ''}</span>`;
    if (g.vague && g.status !== 'decided') h += `<span class="pill amber kpi-tag" title="The note could be clearer: what's wrong and the correct treatment">Vague</span>`;
    return h;
  }
  /* The reviewer's sign-off waits for Review 1. Returns true when the page may go ahead. */
  function gate(kind) {
    if (K.pass) { K.pass = false; return true; }
    const d = K.ret[wpNow()];
    if (kind === 'final' && d && d.reopened) return true;
    openReview(kind);
    return false;
  }

  /* ---------- click and change handling ---------- */
  async function act(b) {
    const v = b.dataset.v;
    if (v && v.indexOf('tdx') === 0 && window.TDX) return window.TDX.act(b);
    if (v === 'perf' || v === 'home') { location.href = '/performance'; return; }
    if (v === 'season' || v === 'team' || v === 'awards' || v === 'queue' || v === 'pod') { if (PAGE) return openOv(v); location.href = '/performance#' + v; return; }
    if (v === 'flag') return openFlag();
    if (v === 'sendback') return openReview('sendback');
  }
  document.addEventListener('change', e => {
    const el = e.target.closest && e.target.closest('[data-kpi-flag]');
    if (!el) return;
    const box = el.closest('.kpi-box'); const id = wpNow(); if (!box || !id) return;
    const flags = {};
    box.querySelectorAll('[data-kpi-flag]').forEach(x => { flags[x.dataset.kpiFlag] = x.type === 'checkbox' ? x.checked : x.value; });
    api('/flags', { wpId: id, flags }).then(j => { if (K.ret[id]) { K.ret[id].ret.flags = flags; K.ret[id].ret.cat = j.cat; K.ret[id].ret.units = j.units; } if (K.units[id]) K.units[id] = { u: j.units, est: false }; rer(); })
      .catch(err => say(err.message));
  }, true);

  /* ---------- modal ---------- */
  let modalEl = null;
  function modal(html) {
    addCss();
    if (!modalEl) { modalEl = document.createElement('div'); modalEl.id = 'kpi-modal-root'; document.body.appendChild(modalEl); }
    modalEl.innerHTML = html ? `<div class="scrim-modal" style="z-index:170" data-kpi="close"></div><div class="modal kpi-modal" style="z-index:180" role="dialog" aria-modal="true">${html}</div>` : '';
  }
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-kpi]');
    if (!b) return;
    e.preventDefault();
    const fn = HANDLERS[b.dataset.kpi];
    if (fn) fn(b, e);
  });
  const HANDLERS = {};
  HANDLERS.close = () => { modal(''); K.modal = null; };

  /* ---------- Director check ---------- */
  function missedLine(c) {
    const parts = [['critical', 'Critical'], ['standard', 'Standard'], ['cosmetic', 'Cosmetic']].filter(([k]) => Number(c[k]) > 0).map(([k, l]) => `${c[k]} ${l}`);
    return parts.length ? 'the manager missed ' + parts.join(', ') : 'nothing missed';
  }
  HANDLERS['dc-open'] = () => {
    const id = wpNow(); const d = id && K.ret[id]; if (!d || !d.dirCheck) return;
    const c = d.dirCheck.check || {}, mgr = H(d.dirCheck.manager || 'the manager');
    const f = (k, l, hint) => `<label class="kpi-row" style="justify-content:space-between;margin:6px 0"><span><b>${l}</b><div class="kpi-sub">${hint}</div></span><input type="number" min="0" max="99" id="kpi-dc-${k}" value="${Number(c[k]) || 0}" style="width:70px"></label>`;
    modal(`<h3>Director check</h3><div class="kpi-sub" style="margin-bottom:8px">Count what ${mgr} missed in their review that you caught before signing. This makes up ${mgr}'s review grade and doesn't change the preparer's scores.</div>
      ${f('critical', 'Critical items missed', '$500+ tax effect, a missed form or election, or a reject, notice or amendment risk')}
      ${f('standard', 'Standard items missed', 'A wrong input or missing support under $500')}
      ${f('cosmetic', 'Cosmetic items missed', 'Labels, wording, tidiness; not counted against the grade')}
      <textarea id="kpi-dc-note" rows="4" placeholder="Feedback for ${mgr} on this review" style="width:100%;margin-top:6px">${H(c.note || '')}</textarea>
      <div class="kpi-row" style="justify-content:flex-end;margin-top:8px"><button class="btn" data-kpi="close">Cancel</button><button class="btn primary" data-kpi="dc-save">Save check</button></div>`);
  };
  HANDLERS['dc-save'] = () => {
    const id = wpNow(), g = k => (document.getElementById('kpi-dc-' + k) || {}).value;
    api('/dircheck', { wpId: id, critical: g('critical'), standard: g('standard'), cosmetic: g('cosmetic'), note: g('note') })
      .then(() => { modal(''); say('Director check saved'); loadRet(id, true); loadWeek(true); }).catch(err => say(err.message));
  };
  HANDLERS['sg-save'] = b => api('/signgoal', { who: b.dataset.v, goal: (document.getElementById('kpi-sg') || {}).value })
    .then(j => { say(j.goal ? `Signing goal set to ${j.goal} a week` : 'Signing goal cleared'); loadWeek(true); refresh(); }).catch(err => say(err.message));

  /* ---------- Review 1 ---------- */
  function openReview(kind) {
    const id = wpNow(); if (!id) return;
    K.modal = { kind, id, step: 'loading' };
    modal(`<h3>Review 1</h3><p>Loading…</p>`);
    api('/return/' + encodeURIComponent(id)).then(d => {
      K.ret[id] = d; K.modal.d = d;
      if (d.ret.confirmed) return runGrade({});
      K.modal.step = 'difficulty'; drawReview();
    }).catch(err => { modal(`<h3>Review 1</h3><div class="banner warn"><span>${H(err.message)}</span></div><div class="kpi-row"><button class="btn" data-kpi="close">Close</button></div>`); });
  }
  function drawReview() {
    const m = K.modal; if (!m) return;
    const R = RR(), r = m.d.ret, kindL = m.kind === 'final' ? 'sign off and lock' : 'send back to the preparer';
    if (m.step === 'difficulty') {
      const f = r.flags || {}, on = ['k1s3:3+ K-1s', 'rentals:multiple rentals', 'equity:equity comp', 'ajes:books needed AJEs', 'firstYear:first year with Stratvian'].filter(s => f[s.split(':')[0]]).map(s => s.split(':')[1]);
      return modal(`<h3>Review 1: confirm the difficulty</h3>
        <p>Before you ${kindL}, confirm the return's difficulty. Each additional state or local return adds 0.25 units${r.extraStates ? ` (this one has ${r.extraStates})` : ''}.</p>
        <p>Preparer's facts: ${on.length ? H(on.join(', ')) : 'none ticked'}${f.jobKind && f.jobKind !== 'original' ? ' · ' + H(f.jobKind) : ''}.</p>
        <select id="kpi-cat" aria-label="Difficulty">${R.CATS.map(c => `<option value="${c.k}" ${c.k === r.cat ? 'selected' : ''}>${H(c.l)}: ${num(R.unitsFor(c.k, r.extraStates))} units${c.k === r.cat ? ' (preparer)' : ''}</option>`).join('')}</select>
        <div class="kpi-row" style="justify-content:flex-end"><button class="btn" data-kpi="close">Cancel</button><button class="btn primary" data-kpi="rv-confirm">Confirm and grade notes</button></div>`);
    }
    if (m.step === 'grading') return modal(`<h3>Review 1</h3><p>Grading the Round 1 review notes…</p>`);
    if (m.step === 'error') return modal(`<h3>Review 1</h3><div class="banner warn"><span>${H(m.err)}</span></div><p>The notes stay ungraded and are graded at your next review step.</p>
      <div class="kpi-row" style="justify-content:flex-end"><button class="btn" data-kpi="close">Cancel</button><button class="btn primary" data-kpi="rv-finish">${m.kind === 'final' ? 'Sign off anyway' : 'Send back anyway'}</button></div>`);
    const res = m.res, notes = res.notes || [];
    const vague = notes.filter(n => n.vague && n.status !== 'decided');
    let h = `<h3>Review 1: ${num(res.units)} units</h3>`;
    if (res.source === 'stub') h += `<div class="banner info"><span><b>Preview:</b> these grades come from a stand-in rule set, not Claude. On the real site Claude grades them.</span></div>`;
    if (!notes.length) h += `<p>No Round 1 review notes on this return, so it counts as clean.</p>`;
    else h += `<table class="kpi-tbl"><thead><tr><th>Note</th><th>Grade</th></tr></thead><tbody>${notes.map(n => `<tr><td class="kpi-note">${n.auto ? '<span class="pill grey">Auto</span> ' : ''}${H(n.text)}${n.vague ? `<div style="margin-top:6px"><textarea data-kpi-rw="${H(n.pointId)}" placeholder="What's wrong + the correct treatment">${H(n.text)}</textarea></div>` : ''}</td>
      <td style="white-space:nowrap">${n.severity ? `<span class="pill ${SEV_TONE[n.severity]}">${H(n.severity)}</span>${n.vague ? ' <span class="pill amber">Vague</span>' : ''}${n.confidence === 'low' ? '<div class="kpi-sub">Claude wasn\'t sure</div>' : ''}` : '<span class="pill grey">Needs a grade</span>'}<div class="kpi-sub" style="white-space:normal;max-width:220px">${H(n.reason || '')}</div></td></tr>`).join('')}</tbody></table>`;
    if (vague.length) h += `<p>${vague.length === 1 ? 'One note is' : vague.length + ' notes are'} vague. The grade already counts; a rewrite (what's wrong and the correct treatment) is graded again and the preparer sees it.</p>
      <div class="kpi-row"><button class="btn sm" data-kpi="rv-rewrite">Submit rewrites</button><button class="btn sm" data-kpi="rv-tomgr">Keep them as written</button></div>`;
    h += `<div class="kpi-row" style="justify-content:flex-end;margin-top:6px"><button class="btn" data-kpi="close">Not yet</button><button class="btn primary" data-kpi="rv-finish">${m.kind === 'final' ? 'Continue to sign-off' : 'Send back to preparer'}</button></div>`;
    modal(h);
  }
  function runGrade(body) {
    const m = K.modal; m.step = 'grading'; drawReview();
    api('/review1', Object.assign({ wpId: m.id }, body)).then(res => { m.res = res; m.step = 'results'; drawReview(); loadRet(m.id, true); loadUnits(true); })
      .catch(err => { if (err.code === 'failed_precondition' && /difficulty/i.test(err.message)) { m.step = 'difficulty'; drawReview(); return; } m.err = err.message; m.step = 'error'; drawReview(); });
  }
  HANDLERS['rv-confirm'] = () => { const s = document.getElementById('kpi-cat'); runGrade({ cat: s ? s.value : undefined }); };
  HANDLERS['rv-rewrite'] = () => {
    const rw = {}; document.querySelectorAll('[data-kpi-rw]').forEach(t => { if (t.value.trim()) rw[t.dataset.kpiRw] = t.value.trim(); });
    runGrade({ rewrites: rw });
  };
  HANDLERS['rv-tomgr'] = () => { const ids = [...document.querySelectorAll('[data-kpi-rw]')].map(t => t.dataset.kpiRw); runGrade({ toManager: ids }); };
  HANDLERS['rv-finish'] = () => {
    const m = K.modal; modal(''); K.modal = null; if (!m) return;
    if (m.kind === 'final') { K.pass = true; const b = document.querySelector('[data-act="final-sign"]'); if (b) b.click(); else K.pass = false; return; }
    // Send back: the preparer's sign-off comes off and the return goes back to prep.
    const id = m.id;
    write('signoffs/preparer', () => col('signoffs').doc('preparer').delete())
      .then(() => write('workpapers/' + id, () => db.collection('workpapers').doc(id).update({ preparedBy: null, preparedAt: null, status: 'In prep' })))
      .then(() => { say('Sent back to the preparer'); loadRet(id, true); });
  };


  /* ---------- changes after delivery ----------
     The final sign-off marks the return Delivered and the server locks it. A manager reopens it
     with a cause; our errors are graded like a review note once it's signed off again, from the
     return lines that changed. Rejects, notices and amendments are logged the same way. */
  const CAUSE_L = { ours: 'Our error', client: 'Client change', early: 'Signed off too early' };
  const KIND_OPTS = [['change', 'Change to the return'], ['reject', 'E-file reject'], ['notice', 'IRS or state notice'], ['amendment', 'Amended return']];
  const formL = f => (f === 'federal' ? 'Federal' : f ? f.charAt(0).toUpperCase() + f.slice(1) : '');
  const amt = v => (v === null || v === undefined || v === '' ? 'blank' : typeof v === 'number' ? num(v) : String(v));
  function changesLine(a) {
    const c = a.changes || [];
    if (!c.length) return '';
    return c.slice(0, 4).map(x => `${formL(x.form)} line ${x.line}${x.label ? ' (' + x.label + ')' : ''}: ${amt(x.before)} → ${amt(x.after)}`).join('; ') + (c.length > 4 ? `; ${c.length - 4} more` : '');
  }
  function afterPill(a) {
    if (a.status === 'waiting') return '<span class="pill grey">Waiting for the new sign-off</span>';
    if (a.cause !== 'ours') return `<span class="pill grey">${H(CAUSE_L[a.cause] || 'Not counted')}</span>`;
    if (a.status === 'grading') return '<span class="pill grey">Grading</span>';
    if (!a.severity || a.status === 'queue') return '<span class="pill grey">Needs a grade</span>';
    return `<span class="pill ${SEV_TONE[a.severity] || 'grey'}">${H(a.severity)}${a.status === 'decided' ? ' (manager)' : ''}</span>`;
  }
  function afterLine(a) {
    const dec = a.decision;
    return `<div class="kpi-sub" style="margin-top:8px">${afterPill(a)} <b>${H(a.kindL)}</b>${a.amendClient && a.amendClient !== a.client ? ` in ${H(a.amendClient)}` : ''} · ${H(a.client)} · ${day(a.at)}${a.cause === 'ours' ? '' : ''}
      <div class="kpi-note">${H(a.what)}</div>${a.changes && a.changes.length ? `<div>${H(changesLine(a))}</div>` : ''}${a.reason && a.cause === 'ours' && !dec ? `<div>${H(a.reason)}</div>` : ''}
      ${dec ? `<div>Manager: ${H(dec.cause === 'ours' ? dec.severity : CAUSE_L[dec.cause] + ', not counted')}${dec.reason ? ' – ' + H(dec.reason) : ''}</div>` : ''}
      ${a.canEdit && a.status !== 'waiting' ? afterEditRow(a) : ''}</div>`;
  }
  /* A manager changes an after-delivery grade in place: cause, severity and an optional reason. */
  function afterEditRow(x) {
    const sid = H(x.id), dec = x.decision;
    return `<div class="kpi-row" style="margin-top:6px"><select data-kpi-acause="${sid}" aria-label="Cause">${[['ours', CAUSE_L.ours], ['client', CAUSE_L.client]].map(([k, l]) => `<option value="${k}" ${k === (dec ? dec.cause : x.cause === 'client' ? 'client' : 'ours') ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <select data-kpi-asev="${sid}" aria-label="Severity">${['Critical', 'Standard', 'Cosmetic'].map(s => `<option ${s === (x.severity || x.claude || 'Standard') ? 'selected' : ''}>${s}</option>`).join('')}</select>
      <input type="text" data-kpi-awhy="${sid}" placeholder="Reason (optional; they see it)" value="${H(dec ? dec.reason || '' : '')}" style="flex:1;min-width:160px"><button class="btn sm" data-kpi="after-decide" data-id="${sid}">Save</button></div>`;
  }
  function afterBox(d) {
    const list = d.after || [];
    if (!d.delivered && !list.length) return '';
    let h = `<div class="kpi-sub" style="margin-top:8px;border-top:1px solid var(--line);padding-top:8px"><b>After delivery</b> · ${d.locked ? 'Delivered and locked. A change goes through Reopen, with the reason.' : d.reopened ? 'Reopened. Sign off again when the fix is in; the return lines are compared with what was delivered.' : 'Delivered.'}</div>`;
    if (d.locked && d.canReopen) h += `<div style="margin-top:6px"><button class="btn sm" data-kpi="after-open">Log a reject, notice or amendment</button></div>`;
    return h + list.map(afterLine).join('');
  }
  function openAfter(reopen, pickReturn) {
    const id = wpNow(), d = K.ret[id];
    if (!pickReturn && d && !d.canReopen) {
      modal(`<h3>Reopen this return</h3><p>A manager reopens a delivered return, with the reason for the change. Ask the return's manager to do it.</p><div class="kpi-row" style="justify-content:flex-end"><button class="btn" data-kpi="close">Close</button></div>`);
      return;
    }
    const filed = ((K.ov && K.ov.data) || {}).filed || [];
    modal(`<h3>${reopen ? 'Reopen this delivered return' : 'Log a change after delivery'}</h3>
      <p>Say what changed and why. Our errors count against the signer and the preparer; client changes don't. Once it's signed off again, the return lines are compared with what was delivered and graded like a review note.</p>
      ${pickReturn ? `<select id="kpi-aw0" aria-label="Return">${filed.filter(f => f.delivered).map(f => `<option value="${H(f.wpId)}">${H(f.client)}</option>`).join('') || '<option value="">No delivered returns yet</option>'}</select>` : ''}
      <select id="kpi-ak" aria-label="What happened">${KIND_OPTS.map(([k, l]) => `<option value="${k}" ${!reopen && k === 'reject' ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <div class="kpi-row" style="margin:6px 0">${Object.entries(CAUSE_L).map(([k, l]) => `<label class="kpi-sub" data-cause="${k}" ${!reopen && k === 'early' ? 'style="display:none"' : ''}><input type="radio" name="kpi-acause" value="${k}"> ${l}${k === 'ours' ? '' : " (doesn't count)"}</label>`).join('')}</div>
      <textarea id="kpi-aw" placeholder="What changed, e.g. Missed the second W-2 from the summer job"></textarea>
      <label class="kpi-sub" id="kpi-ar-row"><input type="checkbox" id="kpi-ar" ${reopen ? 'checked' : ''}> Reopen the return to fix it</label>
      <div class="kpi-row" id="kpi-aa-row" style="display:none;margin-top:6px"><span class="kpi-sub">Amended return is prepared in</span><select id="kpi-aa" aria-label="Where the amended return is prepared"><option value="">This workpaper (reopen it)</option></select></div>
      <div class="kpi-row" style="justify-content:flex-end"><button class="btn" data-kpi="close">Cancel</button><button class="btn primary" data-kpi="after-send">${reopen ? 'Reopen' : 'Log it'}</button></div>`);
    K.afterPick = !!pickReturn;
  }
  function reopen() { openAfter(true); return false; }
  /* A delivered return can't be started over until it's reopened, so nothing is half-deleted. */
  function blockOverwrite(id, label) {
    let w = null; try { const st = CTX() ? CTX().S : S; w = (st.wps || []).find(x => x.id === id); } catch (e) { /* */ }
    if (!w || w.status !== 'Signed off') return false;
    modal(`<h3>Reopen it first</h3><p>The ${H(label)} return was signed off and delivered, so it can't be started over. Open it, use Reopen on the green banner and say why, then start over.</p><div class="kpi-row" style="justify-content:flex-end"><button class="btn" data-kpi="close">Close</button></div>`);
    return true;
  }
  HANDLERS['after-open'] = () => openAfter(false);
  HANDLERS['after-log'] = () => openAfter(false, true);
  document.addEventListener('change', e => {
    if (!e.target || e.target.id !== 'kpi-ak') return;
    const k = e.target.value, early = document.querySelector('[data-cause="early"]');
    if (early) { early.style.display = k === 'change' ? '' : 'none'; if (k !== 'change') { const r = early.querySelector('input'); if (r) r.checked = false; } }
    const row = document.getElementById('kpi-aa-row'); if (row) row.style.display = k === 'amendment' ? '' : 'none';
    if (k === 'amendment' && !K.filedL) {
      K.filedL = 1;
      api('/queue').then(j => {
        const sel = document.getElementById('kpi-aa'); if (!sel) return;
        const me = K.afterPick ? (document.getElementById('kpi-aw0') || {}).value : wpNow();
        sel.innerHTML = '<option value="">This workpaper (reopen it)</option>' + (j.filed || []).filter(f => f.wpId !== me).map(f => `<option value="${H(f.wpId)}">${H(f.client)}</option>`).join('');
      }).catch(() => { K.filedL = 0; });
    }
  });
  document.addEventListener('change', e => { if (e.target && e.target.id === 'kpi-aa') { const r = document.getElementById('kpi-ar'); if (r) r.checked = !e.target.value; } });
  HANDLERS['after-send'] = b => {
    const v = x => (document.getElementById(x) || {}).value || '';
    const id = K.afterPick ? v('kpi-aw0') : wpNow(), c = document.querySelector('input[name="kpi-acause"]:checked');
    const body = { wpId: id, kind: v('kpi-ak'), cause: c ? c.value : '', what: v('kpi-aw').trim(), reopen: !!(document.getElementById('kpi-ar') || {}).checked };
    if (v('kpi-ak') === 'amendment' && v('kpi-aa')) { body.amendWpId = v('kpi-aa'); body.reopen = false; }
    if (!id) return say('Pick the return');
    if (!body.cause) return say('Pick the cause');
    if (!body.what) return say('Say what changed');
    b.disabled = true;
    api('/after', body).then(j => {
      modal(''); K.filedL = 0;
      if (j.reopened && id === wpNow()) { try { const st = CTX() ? CTX().S : S; st.final = null; } catch (e) { /* */ } }
      say(j.reopened ? 'Reopened. Sign off again when the fix is in.' : j.status === 'waiting' ? 'Logged. It is graded when the amended return is signed off.' : 'Logged');
      if (id === wpNow()) loadRet(id, true);
      if (K.ov) refresh();
      rer();
    }).catch(err => { b.disabled = false; say(err.message); });
  };
  function afterCardQ(x) {
    const grade = x.status === 'waiting' ? 'Graded when the return is signed off again.'
      : x.claude ? `${x.source === 'stub' ? 'Stand-in grader' : 'Claude'}: <b>${H(x.claude)}</b>${x.confidence ? ` (${H(x.confidence)} confidence)` : ''}${x.reason ? ' – ' + H(x.reason) : ''}`
      : x.cause !== 'ours' ? `${H(CAUSE_L[x.cause])}: not counted.` : x.gradeError ? 'Not graded: ' + H(x.gradeError) : 'Not graded yet.';
    const sid = H(x.id);
    return `<div class="kpi-card"><div class="kpi-row" style="justify-content:space-between"><div class="kpi-row">${(x.why || []).map(w => `<span class="pill ${w === 'Critical' ? 'red' : w.startsWith('Waiting') ? 'grey' : 'amber'}">${H(w)}</span>`).join('')}<b>${H(x.client)}</b><span class="kpi-sub">${H(x.kindL)} · signed by ${H(x.signerName || '–')} · prepared by ${H(x.preparerName || '–')}</span></div><span class="kpi-sub">${day(x.at)}</span></div>
      <div class="kpi-note" style="margin:8px 0">${H(x.what)}${x.changes.length ? `<div class="kpi-sub">${H(changesLine(x))}</div>` : ''}${x.amendClient && x.amendClient !== x.client ? `<div class="kpi-sub">Amended return in ${H(x.amendClient)}</div>` : ''}</div>
      <div class="kpi-sub">${grade}</div>
      ${x.decision ? `<div class="kpi-sub" style="margin-top:4px">Manager: ${H(x.decision.cause === 'ours' ? x.decision.severity : CAUSE_L[x.decision.cause])}${x.decision.reason ? ' – ' + H(x.decision.reason) : ''}</div>` : ''}
      ${x.canDecide && x.status !== 'waiting' ? `<div class="kpi-row" style="margin-top:8px"><select data-kpi-acause="${sid}" aria-label="Cause">${Object.entries(CAUSE_L).map(([k, l]) => `<option value="${k}" ${k === (x.decision ? x.decision.cause : x.cause) ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <select data-kpi-asev="${sid}" aria-label="Severity">${['Critical', 'Standard', 'Cosmetic'].map(s => `<option ${s === (x.severity || x.claude || 'Standard') ? 'selected' : ''}>${s}</option>`).join('')}</select>
        <input type="text" data-kpi-awhy="${sid}" placeholder="Reason (optional; they see it)" style="flex:1;min-width:180px"><button class="btn sm primary" data-kpi="after-decide" data-id="${sid}">Save</button>${x.cause === 'ours' ? `<button class="btn sm" data-kpi="after-regrade" data-id="${sid}">Grade again</button>` : ''}</div>` : ''}</div>`;
  }
  HANDLERS['after-decide'] = b => {
    const id = b.dataset.id, q = k => document.querySelector(`[data-kpi-${k}="${CSS.escape(id)}"]`);
    api('/after-decide', { id, cause: (q('acause') || {}).value, severity: (q('asev') || {}).value, reason: (q('awhy') || {}).value || '' }).then(() => { say('Grade changed'); refresh(); }).catch(err => say(err.message));
  };
  HANDLERS['after-regrade'] = b => { b.disabled = true; api('/after-regrade', { id: b.dataset.id }).then(() => { say('Graded again'); refresh(); }).catch(err => { b.disabled = false; say(err.message); }); };
  function qAfter(d) {
    let h = `<div class="kpi-card"><div class="kpi-row" style="justify-content:space-between"><div><h4>Changes after delivery</h4><div class="kpi-sub">Reopens, rejects, notices and amendments. Our errors count against the signer and the preparer; client changes don't. To fix a return, open it and use Reopen on the green banner. Edits made only in ProConnect can't be seen here.</div></div>
      <button class="btn sm primary" data-kpi="after-log">Log for a return</button></div></div>`;
    const list = d.after || [];
    h += list.length ? list.map(afterCardQ).join('') : '<div class="kpi-card"><div class="kpi-empty">Nothing logged after delivery.</div></div>';
    if (d.posts && d.posts.length) h += `<div class="kpi-card"><h4>Logged before the delivered lock</h4><table class="kpi-tbl"><tbody>${d.posts.map(p => `<tr><td>${day(p.at)}</td><td>${H(p.client)}</td><td><span class="pill red">${H(p.kind)}</span></td><td class="kpi-note">${H(p.note)}</td></tr>`).join('')}</tbody></table></div>`;
    return h;
  }
  function afterSeasonCard(a, title, isMe, canEdit) {
    return `<div class="kpi-card"><h4>${H(title)}</h4><div class="kpi-row" style="gap:28px;align-items:flex-end">
      <div><div class="kpi-big">${pct(a.rate)}</div><div class="kpi-sub">${a.withErrors} of ${plural(a.signed, 'delivered return')} changed for our error</div></div>
      <div><div class="kpi-big">${a.critical} / ${a.standard}</div><div class="kpi-sub">Critical / Standard</div></div>${a.pending ? `<div><div class="kpi-big">${a.pending}</div><div class="kpi-sub">Waiting or not graded yet</div></div>` : ''}</div>
      <div class="kpi-sub" style="margin-top:6px">Lower is better. Client changes don't count${a.client ? ` (${a.client} logged)` : ''}. Edits made only in ProConnect can't be seen here.</div>
      ${(a.list || []).slice(0, 12).map(x => afterLine(Object.assign({}, x, { mine: isMe, canEdit: !!canEdit && x.cause !== 'early' }))).join('')}</div>`;
  }

  /* ---------- planning opportunity flag ---------- */
  function openFlag() {
    modal(`<h3>Flag a planning opportunity</h3><p>One line on what you spotted. It goes to this client's tax manager, who marks it valid and then converted.</p>
      <input type="text" id="kpi-flag" maxlength="300" placeholder="e.g. Owner pays health insurance personally; S corp could reimburse" style="width:100%;box-sizing:border-box">
      <div class="kpi-row" style="justify-content:flex-end"><button class="btn" data-kpi="close">Cancel</button><button class="btn primary" data-kpi="flag-send">Flag it</button></div>`);
    setTimeout(() => { const i = document.getElementById('kpi-flag'); if (i) i.focus(); }, 0);
  }
  HANDLERS['flag-send'] = () => {
    const note = (document.getElementById('kpi-flag') || {}).value || '';
    api('/flag', { wpId: wpNow(), note }).then(j => { modal(''); say('Flagged for ' + j.manager); }).catch(err => say(err.message));
  };

  /* ---------- full-screen views ---------- */
  let ovEl = null;
  function openOv(view, extra) {
    addCss();
    K.ov = Object.assign({ view, tab: null, data: null }, extra || {});
    if (PAGE) { ovEl = PAGE.main; try { PAGE.onView(view); } catch (e) { /* */ } }
    if (!ovEl) { ovEl = document.createElement('div'); ovEl.id = 'kpi-ov-root'; document.body.appendChild(ovEl); }
    drawOv();
  }
  HANDLERS['ov-close'] = () => { if (PAGE) return openOv('season'); K.ov = null; if (ovEl) ovEl.innerHTML = ''; };
  HANDLERS['ov-tab'] = b => { K.ov.tab = b.dataset.v; K.ov.data = null; drawOv(); };
  HANDLERS['ov-go'] = b => { openOv(b.dataset.v); };
  const TITLES = { home: 'My Performance', season: 'My Performance', team: 'Team', awards: 'Awards', pod: 'Pod & Firm', queue: 'Manager Queue' };
  function frame(title, tabs, body, right) {
    if (PAGE) return `<div class="kpi-ov kpi-page" aria-label="${H(title)}"><div class="kpi-top"><h2>${H(title)}</h2>${right || ''}</div>
      ${tabs ? `<div class="kpi-tabs">${tabs.map(([k, l]) => `<button class="${K.ov.tab === k ? 'on' : ''}" data-kpi="ov-tab" data-v="${k}">${H(l)}</button>`).join('')}</div>` : ''}
      <div class="kpi-body">${body}</div></div>`;
    const nav = ['season', 'team', 'awards'].concat(reviewer() ? ['pod', 'queue'] : []).filter(v => v !== K.ov.view)
      .map(v => `<button class="btn sm" data-kpi="ov-go" data-v="${v}">${TITLES[v]}</button>`).join('');
    return `<div class="kpi-ov" role="dialog" aria-label="${H(title)}"><div class="kpi-top"><h2>${H(title)}</h2>${right || ''}<span class="sp"></span>${nav}<button class="btn sm primary" data-kpi="ov-close">Back to Workpapers</button></div>
      ${tabs ? `<div class="kpi-tabs">${tabs.map(([k, l]) => `<button class="${K.ov.tab === k ? 'on' : ''}" data-kpi="ov-tab" data-v="${k}">${H(l)}</button>`).join('')}</div>` : ''}
      <div class="kpi-body">${body}</div></div>`;
  }
  function paint(html) { if (ovEl && K.ov) ovEl.innerHTML = html; }
  function fetchOnce(key, path) {
    const o = K.ov; if (o.data && o.data.key === key) return o.data.v;
    if (o.loading === key) return null;
    o.loading = key;
    api(path).then(v => { if (K.ov === o) { o.data = { key, v }; o.loading = null; o.err = null; drawOv(); } })
      .catch(err => { if (K.ov === o) { o.loading = null; o.err = err.message; o.data = { key, v: null }; drawOv(); } });
    return null;
  }
  const loading = t => frame(t, null, `<div class="kpi-empty">Loading…</div>`);
  function drawOv() {
    if (!K.ov) return;
    const v = K.ov.view;
    if (v === 'home' || v === 'season') return paint(vMine());
    if (v === 'team' || v === 'awards') return paint(vTeamAll());
    if (v === 'pod') return paint(vPod());
    if (v === 'queue') return paint(vQueue());
  }
  const errBox = () => (K.ov.err ? `<div class="banner warn"><span>${H(K.ov.err)}</span></div>` : '');
  function refresh() { if (K.ov) { K.ov.data = null; drawOv(); } }

  /* ---------- charts (plain SVG, no library) ---------- */
  const STAR_FILL = ['#d9dfdb', '#f3d98c', '#efbc47', '#c8901a'];
  /** Weekly units as bars, coloured by stars, with the goal (dashed) and stretch (dotted) lines. */
  function weekChart(hs) {
    const W = 720, Hh = 230, padL = 34, padB = 34, padT = 18, n = hs.length;
    const max = Math.max(1, ...hs.map(x => Math.max(x.units, (x.target || 0) * 1.25))) * 1.1;
    const y = v => padT + (Hh - padT - padB) * (1 - v / max), bw = (W - padL - 10) / n;
    let g = '';
    [0.25, 0.5, 0.75, 1].forEach(f => { const v = max * f; g += `<line x1="${padL}" x2="${W - 6}" y1="${y(v)}" y2="${y(v)}" stroke="#eef1ef"/><text x="${padL - 6}" y="${y(v) + 4}" text-anchor="end" class="ax">${num(v, 1)}</text>`; });
    hs.forEach((x, i) => {
      const x0 = padL + i * bw + bw * 0.18, w = bw * 0.64, top = y(x.units), st = x.stars || 0;
      if (x.target) g += `<line x1="${padL + i * bw + 2}" x2="${padL + (i + 1) * bw - 2}" y1="${y(x.target)}" y2="${y(x.target)}" stroke="#173f36" stroke-width="2" stroke-dasharray="5 4"/>`
        + `<line x1="${padL + i * bw + 2}" x2="${padL + (i + 1) * bw - 2}" y1="${y(x.target * 1.25)}" y2="${y(x.target * 1.25)}" stroke="#b98410" stroke-width="1.5" stroke-dasharray="2 3"/>`;
      g += `<rect x="${x0}" y="${top}" width="${w}" height="${Math.max(0, y(0) - top)}" rx="6" fill="${STAR_FILL[st]}"${x.current ? ' stroke="#173f36" stroke-width="2"' : ''}><title>${H((x.current ? 'This week' : 'Week of ' + x.from) + ': ' + num(x.units) + ' units' + (x.target ? ' of ' + num(x.target) : '') + ', ' + st + ' star' + (st === 1 ? '' : 's'))}</title></rect>`;
      g += `<text x="${x0 + w / 2}" y="${top - 6}" text-anchor="middle" class="vl">${num(x.units, 1)}</text>`;
      if (st) g += `<text x="${x0 + w / 2}" y="${y(0) - 8}" text-anchor="middle" class="st">${'★'.repeat(st)}</text>`;
      g += `<text x="${x0 + w / 2}" y="${Hh - 12}" text-anchor="middle" class="ax${x.current ? ' cur' : ''}">${x.current ? 'This wk' : day(x.from + 'T12:00:00Z')}</text>`;
    });
    return `<svg class="pf-chart" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Units signed off each week against the weekly goal">${g}</svg>`;
  }
  /** Points by month as an area line, with the value on each point. */
  function pointsChart(tr) {
    const W = 360, Hh = 180, padL = 10, padR = 10, padT = 22, padB = 28, n = tr.length;
    const max = Math.max(1, ...tr.map(t => t.points)) * 1.15, x = i => padL + (W - padL - padR) * (n === 1 ? 0.5 : i / (n - 1)), y = v => padT + (Hh - padT - padB) * (1 - v / max);
    const pts = tr.map((t, i) => [x(i), y(t.points)]);
    const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    const area = line + ` L${x(n - 1)} ${y(0)} L${x(0)} ${y(0)} Z`;
    const ml = m => new Date(m + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
    return `<svg class="pf-chart" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Points by month"><defs><linearGradient id="pfa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#efbc47" stop-opacity=".45"/><stop offset="1" stop-color="#efbc47" stop-opacity="0"/></linearGradient></defs>
      <path d="${area}" fill="url(#pfa)"/><path d="${line}" fill="none" stroke="#c8901a" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
      ${pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="4.5" fill="#fff" stroke="#c8901a" stroke-width="2.5"/><text x="${p[0]}" y="${p[1] - 9}" text-anchor="middle" class="vl">${num(tr[i].points, 1)}</text><text x="${p[0]}" y="${Hh - 8}" text-anchor="middle" class="ax">${ml(tr[i].month)}</text>`).join('')}</svg>`;
  }
  /** Quality by month: clean returns (green) and returns with Standard errors (amber), stacked. */
  function qualityChart(tr) {
    const W = 360, Hh = 180, padT = 16, padB = 28, n = tr.length, bw = (W - 20) / n;
    const max = Math.max(1, ...tr.map(t => t.graded)) * 1.15, y = v => padT + (Hh - padT - padB) * (1 - v / max);
    const ml = m => new Date(m + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
    let g = '';
    tr.forEach((t, i) => {
      const x0 = 10 + i * bw + bw * 0.22, w = bw * 0.56, clean = t.clean || 0, other = Math.max(0, (t.graded || 0) - clean);
      g += `<rect x="${x0}" y="${y(clean)}" width="${w}" height="${y(0) - y(clean)}" rx="4" fill="#3f8f6b"><title>${H(ml(t.month) + ': ' + clean + ' clean')}</title></rect>`;
      g += `<rect x="${x0}" y="${y(clean + other)}" width="${w}" height="${y(clean) - y(clean + other)}" rx="4" fill="#efbc47"><title>${H(ml(t.month) + ': ' + other + ' with Standard errors')}</title></rect>`;
      if (t.graded) g += `<text x="${x0 + w / 2}" y="${y(clean + other) - 5}" text-anchor="middle" class="vl">${Math.round((t.cleanRate || 0) * 100)}%</text>`;
      g += `<text x="${x0 + w / 2}" y="${Hh - 8}" text-anchor="middle" class="ax">${ml(t.month)}</text>`;
    });
    return `<svg class="pf-chart" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Clean returns by month">${g}</svg>`;
  }
  /** A half-circle gauge. */
  function gauge(frac, big, small, color) {
    const f = Math.max(0, Math.min(1, frac || 0)), r = 70, cx = 90, cy = 86, a = Math.PI * (1 - f);
    const ex = cx + r * Math.cos(a), ey = cy - r * Math.sin(a);
    return `<svg class="pf-gauge" viewBox="0 0 180 100" aria-hidden="true"><path d="M20 86 A70 70 0 0 1 160 86" fill="none" stroke="#eef1ef" stroke-width="16" stroke-linecap="round"/>
      ${f > 0 ? `<path d="M20 86 A70 70 0 0 1 ${ex.toFixed(1)} ${ey.toFixed(1)}" fill="none" stroke="${color || '#173f36'}" stroke-width="16" stroke-linecap="round"/>` : ''}
      <text x="90" y="78" text-anchor="middle" class="gv">${big}</text><text x="90" y="96" text-anchor="middle" class="ax">${small}</text></svg>`;
  }
  function donut(frac, label) {
    const f = Math.max(0, Math.min(1, frac || 0)), r = 38, C = 2 * Math.PI * r;
    return `<svg class="pf-gauge" viewBox="0 0 100 100" aria-hidden="true" style="max-width:120px"><circle cx="50" cy="50" r="${r}" fill="none" stroke="#efbc47" stroke-width="13"/>
      <circle cx="50" cy="50" r="${r}" fill="none" stroke="#3f8f6b" stroke-width="13" stroke-dasharray="${(C * f).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 50 50)"/>
      <text x="50" y="55" text-anchor="middle" class="gv" style="font-size:19px">${label}</text></svg>`;
  }

  /* ----- My Performance: one page, charts first -----
     The person's own numbers are private to them and their manager. Criticals never change points or awards. */
  const STAR_SVG = (on, pop, i) => `<svg class="pf-star${on ? '' : ' off'}${on && pop ? ' pop' : ''}" style="${on && pop ? 'animation-delay:' + (i * 0.15) + 's' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path fill="${on ? '#efbc47' : '#ffffff'}" stroke="${on ? '#b98410' : 'none'}" stroke-width="1" d="M12 2.6l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.4l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z"/></svg>`;
  const BADGE_INFO = [
    { k: 'cleanStreak', l: 'Clean Streak', e: '✨', how: '10 clean returns in a row' },
    { k: 'spotter', l: 'Spotter', e: '🔎', how: '3 planning flags marked valid' },
    { k: 'heavyLifter', l: 'Heavy Lifter', e: '🏋️', how: 'Win Heavy Lifter in any month' },
  ];
  const QUEST_ICON = { cleanStreak: '✨', bestStreak: '🔥', spotter: '🔎', cleanSheet: '🧼', bestWeek: '🚀', strategies: '🧠' };
  function greet(name, isMe) {
    if (!isMe) return name || '';
    const h = new Date().getHours(), first = String(name || '').split(/[ @.]/)[0];
    return (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening') + (first ? ', ' + first.charAt(0).toUpperCase() + first.slice(1) : '');
  }
  function confetti(key) {
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch (e) { return; }
    const box = document.createElement('div'); box.className = 'pf-confetti';
    const colors = ['#efbc47', '#173f36', '#2a7a63', '#f7d77a', '#c1492f', '#2c6e8f'];
    for (let i = 0; i < 90; i++) {
      const c = document.createElement('i');
      c.style.left = Math.random() * 100 + 'vw'; c.style.background = colors[i % colors.length];
      c.style.animationDuration = (2.2 + Math.random() * 1.8) + 's'; c.style.animationDelay = (Math.random() * 0.6) + 's';
      box.appendChild(c);
    }
    document.body.appendChild(box); setTimeout(() => box.remove(), 5000);
  }
  function teamStrip(t) {
    if (!t) return '';
    const gl = t.goal, bar = (v, of) => `<div class="kpi-bar gold"><i style="width:${of ? Math.min(100, Math.round(v / of * 100)) : 0}%"></i></div>`;
    const pod = t.topPoints || [], order = [pod[1], pod[0], pod[2]], cls = ['p2', 'p1', 'p3'], rk = [2, 1, 3];
    return `<div class="pf-two"><div class="kpi-card"><h4>Team quest · ${H(t.season.label)}</h4>${gl ? `<div style="margin:8px 0 4px" class="kpi-row"><b>Firm-wide units</b><span style="flex:1"></span><span class="kpi-sub">${num(t.progress.units)} of ${num(gl.units)}</span></div>${bar(t.progress.units, gl.units)}
        <div style="margin:10px 0 4px" class="kpi-row"><b>Clean returns</b><span style="flex:1"></span><span class="kpi-sub">${num(t.progress.clean)} of ${num(gl.clean)}</span></div>${bar(t.progress.clean, gl.clean)}
        <div class="kpi-sub" style="margin-top:10px">🎁 Reach both and the team unlocks <b>${H(gl.reward || 'a team reward')}</b>.</div>` : `<div class="kpi-sub">No team goal set yet. ${num(t.progress.units)} units and ${t.progress.clean} clean returns so far.</div>`}
        ${t.teamWeek && t.teamWeek.target ? `<div class="kpi-sub" style="margin-top:10px">This week together: <b>${num(t.teamWeek.units)}</b> of ${num(t.teamWeek.target)} units · ${t.teamWeek.hit} of ${t.teamWeek.of} people at their goal.</div>` : ''}</div>
      <div class="kpi-card"><h4>Top 3 by season points</h4>${pod.length ? `<div class="pf-podium">${order.map((x, i) => x ? `<div class="${cls[i]}"><div class="nm">${H(x.name)}</div><div class="pt">${num(x.points)} pts</div><div class="blk">${rk[i]}</div></div>` : '<div></div>').join('')}</div>` : '<div class="kpi-empty">Nobody on the board yet. Be the first.</div>'}
        ${(t.topStreaks || []).length ? `<div class="kpi-sub" style="margin-top:10px">🔥 Longest clean streaks: ${t.topStreaks.map(x => H(x.name) + ' (' + x.streak + ')').join(' · ')}</div>` : ''}</div></div>`;
  }
  function vMine() {
    const o = K.ov; o.who = o.who || myId();
    if (!K.roster && !o.rl) { o.rl = 1; api('/roster').then(r => { K.roster = r; drawOv(); }).catch(() => {}); }
    if (!o.team && !o.tl) { o.tl = 1; api('/team').then(t => { o.team = t; drawOv(); }).catch(() => { o.team = { err: true }; drawOv(); }); }
    const me = fetchOnce('season:' + o.who, '/season?who=' + encodeURIComponent(o.who || ''));
    const ro = K.roster;
    const picker = ro && (ro.isManager || o.who !== ro.me) ? `<select data-kpi-who aria-label="Person">${ro.people.filter(p => p.active !== false && (ro.isOwner || p.manager === ro.me || p.email === ro.me || p.email === o.who)).map(p => `<option value="${H(p.email)}" ${p.email === o.who ? 'selected' : ''}>${H(p.name)}${p.email === ro.me ? ' (you)' : ''}</option>`).join('')}</select>` : '';
    const title = 'My Performance';
    if (!me) return o.err ? frame(title, null, errBox(), picker) : loading(title);
    const t = o.team && !o.team.err ? o.team : null;
    if (me.director) return frame(title, null, errBox() + `<div class="pf-hero" style="grid-template-columns:1fr"><div><h3>${H(greet(me.name, me.isMe))}</h3><div class="sub">Directors don't have unit goals. Your signing goal and review checks are below.</div></div></div>` + teamStrip(t) + vDirector(me), picker);
    const g = me.game, w = g.week, S = g.stars || { week: 0, season: 0, at: [] }, T = w.target || 0;
    const bs = me.goalSeason, win = me.window, Q = bs.totals;
    let h = '';
    // 1. This week: the ring, the stars and what the next star needs.
    if (T) {
      const end = T * 1.25, frac = Math.min(1, w.units / end), R0 = 64, C = 2 * Math.PI * R0;
      const labels = ['On the board', 'Weekly goal', 'Stretch'];
      const steps = (S.at || []).map((v, i) => `<span class="pf-step${S.week > i ? ' got' : ''}">${S.week > i ? '★ ' : ''}${labels[i]} · ${num(v)}</span>`).join('');
      const line = S.week >= 3 ? 'Three stars. That is a stretch week. Everything from here is extra.'
        : S.next ? `${num(r2(S.next - w.units))} more unit${r2(S.next - w.units) === 1 ? '' : 's'} for the next star${w.bizLeft ? `, with ${plural(w.bizLeft, 'workday')} left` : ''}.` : '';
      h += `<div class="pf-hero"><div class="pf-ring"><svg viewBox="0 0 150 150"><circle cx="75" cy="75" r="${R0}" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="12"/>
        <circle cx="75" cy="75" r="${R0}" fill="none" stroke="#efbc47" stroke-width="12" stroke-linecap="round" stroke-dasharray="${(C * frac).toFixed(1)} ${C.toFixed(1)}"/></svg>
        <div class="c"><b>${num(w.units)}</b><span>units this week</span></div></div>
        <div><h3>${H(greet(me.name, me.isMe))}</h3><div class="sub">Week of ${day(w.from + 'T12:00:00Z')} · ${S.week ? (S.week === 1 ? 'On the board.' : S.week === 2 ? 'Weekly goal done. Nice work.' : 'Stretch reached!') : 'Every unit counts toward the first star.'}</div>
        <div class="pf-stars">${[0, 1, 2].map(i => STAR_SVG(S.week > i, true, i)).join('')}</div><div class="sub">${H(line)}</div><div class="pf-steps">${steps}</div></div></div>`;
      if (S.week >= 2 && me.isMe) setTimeout(() => confetti('pf-cheer-' + w.from + '-' + S.week), 300);
    }
    // 2. Trackers: season goal gauge, clean-rate donut, stars and streaks.
    const sg = bs.goal ? Q.units / Math.max(1, bs.goal.target) : null;
    h += `<div class="pf-trk">
      <div class="kpi-card pf-tk"><h4>${H(bs.label)} goal</h4>${bs.goal ? gauge(sg, num(Q.units), 'of ' + num(bs.goal.target) + ' units', sg >= 1 ? '#efbc47' : '#173f36') : gauge(0, num(Q.units), 'units')}<div class="kpi-sub">${bs.goal ? (Q.units >= bs.goal.target ? '🎉 Season goal reached' : num(r2(bs.goal.target - Q.units)) + ' to go') : 'No season goal for this level'}</div></div>
      <div class="kpi-card pf-tk"><h4>Clean rate</h4>${donut(Q.cleanRate || 0, Q.graded ? Math.round(Q.cleanRate * 100) + '%' : '–')}<div class="kpi-sub">${Q.clean} of ${Q.graded} returns clean in Round 1</div></div>
      <div class="kpi-card pf-tk"><h4>Stars</h4><div class="pf-big">⭐ ${S.season}</div><div class="kpi-sub">${H(S.seasonLabel || 'This season')} · ${S.all} in all</div></div>
      <div class="kpi-card pf-tk"><h4>Streaks</h4><div class="pf-big">🔥 ${g.weeksInARow.current}<span> wk</span> &nbsp; ✨ ${me.streak.current}</div><div class="kpi-sub">Weeks at goal (best ${g.weeksInARow.best}) · clean returns in a row (best ${me.streak.best})</div></div>
      <div class="kpi-card pf-tk"><h4>Points, ${H(win.label)}</h4><div class="pf-big">🏅 ${num(win.totals.points)}</div><div class="kpi-sub">Units × quality. Clean work earns 1.25×</div></div></div>`;
    // 3. The weekly chart.
    if ((g.history || []).length) h += `<div class="kpi-card"><div class="kpi-row" style="justify-content:space-between"><h4 style="margin:0">Units by week</h4><span class="pf-legend"><i style="background:${STAR_FILL[1]}"></i>1★ <i style="background:${STAR_FILL[2]}"></i>2★ <i style="background:${STAR_FILL[3]}"></i>3★ <b class="dash"></b>goal <b class="dot"></b>stretch</span></div>${weekChart(g.history)}</div>`;
    // 4. Points and quality by month.
    if ((me.trend || []).length) h += `<div class="pf-two"><div class="kpi-card"><h4>Points by month</h4>${pointsChart(me.trend)}</div><div class="kpi-card"><div class="kpi-row" style="justify-content:space-between"><h4 style="margin:0">Quality by month</h4><span class="pf-legend"><i style="background:#3f8f6b"></i>clean <i style="background:#efbc47"></i>Standard errors</span></div>${qualityChart(me.trend)}</div></div>`;
    // 5. Quests and the trophy case.
    const qs = (me.nextUp || []).filter(x => x.need > 0);
    const trophies = BADGE_INFO.map(b => { const got = me.badges.find(x => x.k === b.k); return `<div class="pf-trophy ${got ? 'won' : 'locked'}" title="${H(got ? got.why : 'How to earn it: ' + b.how)}"><div class="t">${b.e}</div><b>${H(b.l)}</b><span>${H(got ? 'Earned' : b.how)}</span></div>`; }).join('')
      + me.awards.map(a => `<div class="pf-trophy won"><div class="t">🏆</div><b>${H(a.l)}</b><span>${H(new Date(a.month + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }))}</span></div>`).join('')
      + `<div class="pf-trophy ${me.strategies.length ? 'won' : 'locked'}"><div class="t">🧠</div><b>Strategies</b><span>${me.strategies.length} of 20 signed off</span></div>`;
    h += `<div class="pf-two"><div class="kpi-card"><h4>Quests</h4>${qs.length ? qs.map(x => { const p = Math.min(100, Math.round(x.have / x.need * 100));
        return `<div class="pf-quest${x.done ? ' done' : ''}"><div class="ic">${x.done ? '🏆' : (QUEST_ICON[x.k] || '🎯')}</div><div class="m"><div class="kpi-row" style="justify-content:space-between"><b>${H(x.l)}</b><span class="kpi-sub">${num(Math.min(x.have, x.need))} / ${num(x.need)}</span></div><div class="kpi-bar${x.done ? ' gold' : ''}"><i style="width:${p}%"></i></div></div></div>`; }).join('') : '<div class="kpi-empty">No quests right now.</div>'}</div>
      <div class="kpi-card"><h4>Trophy case</h4><div class="pf-trophies">${trophies}</div></div></div>`;
    // 6. The team, then the details (grades a manager can change, scoresheet, flags) folded away.
    h += teamStrip(t);
    h += `<details class="pf-more"${o.openMore ? ' open' : ''}><summary>Grades, scoresheet and details</summary><div class="pf-more-in">
      <div class="kpi-grid"><div class="kpi-card"><h4>Standard errors per return</h4><div class="kpi-big">${num(Q.stdPerReturn)}</div></div><div class="kpi-card"><h4>Review rounds</h4><div class="kpi-big">${num(Q.avgRounds)}</div></div><div class="kpi-card"><h4>Cycle time</h4><div class="kpi-big">${num(Q.avgCycle, 1)}</div><div class="kpi-sub">Business days, prep start to Review 1</div></div></div>
      ${seasonDetails(me)}</div></details>`;
    h += `<div class="kpi-priv">🔒 Private to ${me.isMe ? 'you' : H(me.name)} and ${me.isMe ? 'your' : 'their'} manager. Criticals never change points or awards. The team quest and top 3 are for everyone.</div>`;
    return frame(me.isMe ? title : me.name, null, errBox() + h, picker);
  }
  document.addEventListener('toggle', e => { if (e.target && e.target.classList && e.target.classList.contains('pf-more') && K.ov) K.ov.openMore = e.target.open; }, true);

  /* ----- Team & Awards: one page ----- */
  function vTeamAll() {
    const o = K.ov;
    const tk = 't:' + (o.season || ''), ak = 'a:' + (o.month || '');
    const load = (k, cacheK, path, field) => { if (o[cacheK] !== k) { o[cacheK] = k; o[field] = null; api(path).then(v => { if (K.ov === o && o[cacheK] === k) { o[field] = v; drawOv(); } }).catch(err => { o.err = err.message; drawOv(); }); } };
    load(tk, 'tk', '/team' + (o.season ? '?season=' + encodeURIComponent(o.season) : ''), 'td');
    load(ak, 'ak', '/awards' + (o.month ? '?month=' + o.month : ''), 'ad');
    if (!o.td || !o.ad) return o.err ? frame('Team & Awards', null, errBox()) : loading('Team & Awards');
    const tm = vTeam(o.td), aw = vAwards(o.ad), td = o.td;
    let h = teamStrip(td);
    h += `<div class="kpi-card"><h4>Badges around the team</h4>${td.badges.length ? `<div class="pf-trophies">${td.badges.map(p => `<div class="pf-trophy won"><div class="t">🎖️</div><b>${H(p.name)}</b><span>${p.badges.map(H).join(' · ')}</span></div>`).join('')}</div>` : '<div class="kpi-empty">No badges yet. The first Clean Streak or Spotter badge shows up here.</div>'}</div>`;
    if (td.isOwner) h += `<details class="pf-more"><summary>Set the team goal and reward</summary><div class="pf-more-in">${tm.h}</div></details>`;
    return frame('Team & Awards', null, errBox() + h + `<div class="kpi-row" style="margin-top:8px"><h3 class="pf-sec">🏆 Awards</h3><span style="flex:1"></span>${aw.sel}</div>` + aw.h, tm.sel);
  }

  /* ----- My Season ----- */
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  function weekHero(d) {
    const g = d.game, w = g.week, T = w.target;
    const end = T * 1.25, at = v => Math.min(100, v / end * 100).toFixed(1) + '%';
    const met = w.units >= T, stretch = w.units >= end;
    const chip = stretch ? '<span class="kpi-chip gold">★ Stretch reached</span>' : met ? '<span class="kpi-chip gold">★ Goal reached</span>'
      : w.status === 'onPace' ? '<span class="kpi-chip go">On pace</span>' : '<span class="kpi-chip">Behind pace</span>';
    let line;
    if (stretch) line = `That is 125% of your goal${w.bizLeft ? `, with ${plural(w.bizLeft, 'workday')} still to go` : ''}.`;
    else if (met) line = `Stretch is ${num(end)} units, ${num(end - w.units)} more${w.bizLeft ? ` with ${plural(w.bizLeft, 'workday')} left` : ''}.`;
    else if (w.bizLeft) line = `${num(w.toGo)} to go with ${plural(w.bizLeft, 'workday')} left, about ${num(w.toGo / w.bizLeft, 1)} a day.`;
    else line = `${num(w.toGo)} to go. The week closes Sunday night.`;
    const pace = !met && w.bizDone > 0 && w.bizDone < 5 ? `<span class="pace" style="left:${at(T * w.bizDone / 5)}" title="Where a steady pace would be by today"></span>` : '';
    return `<div class="kpi-card kpi-hero"><div class="kpi-row" style="justify-content:space-between"><h4 style="margin:0">Weekly goal · ${day(w.from + 'T12:00:00Z')} to ${day(w.to + 'T12:00:00Z')}</h4>${chip}</div>
      <div class="kpi-big" style="margin-top:6px">${num(w.units)} <span class="kpi-sub">of ${num(T)} units</span>${w.newBest ? '<span class="kpi-new">New personal best</span>' : ''}</div>
      <div class="kpi-track${met ? ' met' : ''}" role="progressbar" aria-valuemin="0" aria-valuemax="${end}" aria-valuenow="${w.units}" aria-label="Units this week">
        <i style="width:${at(w.units)}"></i>${pace}
        <span class="tk" style="left:${at(T / 2)}"><span>Halfway</span></span><span class="tk" style="left:${at(T)}"><span>Goal ${num(T)}</span></span><span class="tk end" style="left:100%"><span>Stretch ${num(end)}</span></span></div>
      <div class="kpi-sub">${line}${d.window.kind === 'off' ? ' Off-season goals are half the season goal.' : ''}</div></div>`;
  }
  function weekTiles(d) {
    const g = d.game, ym = m => (m ? new Date(m + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : '');
    return `<div class="kpi-grid">
      <div class="kpi-card kpi-tile"><h4>Weeks in a row at goal</h4><div class="kpi-big">${g.weeksInARow.current}</div><div class="kpi-sub">Best run ${plural(g.weeksInARow.best, 'week')}</div></div>
      <div class="kpi-card kpi-tile"><h4>Best week</h4><div class="kpi-big">${g.bestWeek ? num(g.bestWeek.units) : '–'}</div><div class="kpi-sub">${g.bestWeek ? 'Units, week of ' + day(g.bestWeek.from + 'T12:00:00Z') : 'Nothing signed off yet'}</div></div>
      <div class="kpi-card kpi-tile"><h4>Best month</h4><div class="kpi-big">${g.bestMonth ? num(g.bestMonth.units) : '–'}</div><div class="kpi-sub">${g.bestMonth ? 'Units in ' + H(ym(g.bestMonth.month)) : 'No full month yet'}</div></div>
      <div class="kpi-card kpi-tile"><h4>Clean streak</h4><div class="kpi-big">${d.streak.current}</div><div class="kpi-sub">Best ${d.streak.best}. Clean returns in a row.</div></div></div>`;
  }
  function weekHistory(d) {
    const hs = d.game.history, wk = d.weekly;
    if (!hs.length) return `<div class="kpi-card"><h4>Last 8 weeks</h4><div class="kpi-empty">No units signed off yet.</div></div>`;
    const max = Math.max(1, ...hs.map(x => Math.max(x.units, x.target || 0))) * 1.08;
    const pc = v => (v / max * 100).toFixed(1) + '%';
    return `<div class="kpi-card"><h4>Last 8 weeks</h4><div class="kpi-sub">${num(wk.rolling)} units a week over the last 4 weeks. Gold weeks met the goal; the dashed line is each week's goal.</div>
      <div class="kpi-hist">${hs.map(x => `<div class="${x.met ? 'met' : ''}${x.current ? ' cur' : ''}" title="Week of ${H(x.from)}: ${num(x.units)} units${x.target ? ', goal ' + num(x.target) : ''}"><span>${num(x.units, 1)}</span>${x.target ? `<b style="bottom:${pc(x.target)}"></b>` : ''}<i style="height:${pc(x.units)}"></i></div>`).join('')}</div>
      <div class="kpi-histx">${hs.map(x => `<span>${x.current ? 'This wk' : day(x.from + 'T12:00:00Z')}</span>`).join('')}</div></div>`;
  }
  function nextUp(d) {
    const rows = (d.nextUp || []).filter(x => x.need > 0);
    if (!rows.length) return '';
    return `<div class="kpi-card"><h4>Next up</h4><div class="kpi-next">${rows.map(x => { const p = Math.min(100, Math.round(x.have / x.need * 100));
      return `<div class="${x.done ? 'done' : ''}"><div class="ln"><b>${x.done ? '★ ' : ''}${H(x.l)}</b><span class="kpi-sub">${num(Math.min(x.have, x.need))} of ${num(x.need)}</span></div><div class="kpi-bar"><i style="width:${p}%"></i></div><div class="kpi-sub">${x.done ? 'Done' : num(r2(x.need - x.have)) + ' more ' + H(x.unit)}${x.note ? ' · ' + H(x.note) : ''}</div></div>`; }).join('')}</div></div>`;
  }
  const r2 = v => Math.round(v * 100) / 100;
  function seasonDetails(d) {
    let h = '';
    if (d.reviewGrade) h += reviewGradeCard(d);
    if (d.afterDelivery) h += afterSeasonCard(d.afterDelivery, 'Changes after delivery, as signer', d.isMe, d.canEdit);
    if (d.afterAsPreparer) h += afterSeasonCard(d.afterAsPreparer, 'Changes after delivery, as preparer', d.isMe, d.canEdit);
    // Badges
    h += `<div class="kpi-card"><h4>Badges</h4>${d.badges.length ? `<div class="kpi-row">${d.badges.map(b => `<span class="kpi-badge" title="${H(b.why)}"><b>★</b>${H(b.l)}</span>`).join('')}</div>` : '<div class="kpi-empty">No badges yet.</div>'}
      ${d.awards.length ? `<div class="kpi-sub" style="margin-top:8px">Awards: ${d.awards.map(a => H(a.l + ' (' + a.month + ')')).join(', ')}</div>` : ''}
      <div class="kpi-sub" style="margin-top:8px">Tax strategies signed off: ${d.strategies.length} of 20</div>
      ${d.canSignStrategies ? `<div class="kpi-row" style="margin-top:6px"><select id="kpi-strat" aria-label="Strategy">${RR().STRATEGIES.map((s, i) => d.strategies.includes(i + 1) ? '' : `<option value="${i + 1}">${i + 1}. ${H(s)}</option>`).join('')}</select><button class="btn sm" data-kpi="strat-sign" data-v="${H(d.who)}">Sign off strategy</button></div>` : ''}</div>`;
    // Grades: Claude's grade counts at once. The preparer's manager can change it right here.
    h += gradesCard(d);
    // Scoresheet
    h += `<div class="kpi-card"><h4>Scoresheet</h4><div class="kpi-sub" style="margin-bottom:6px">Critical review notes and our-error changes after delivery. For coaching; not points.</div>${d.scoresheet.length ? `<table class="kpi-tbl"><tbody>${d.scoresheet.map(x => `<tr><td style="white-space:nowrap">${day(x.at)}</td><td><span class="pill red">${H(x.kind)}</span></td><td>${H(x.client)}</td><td class="kpi-note">${H(x.text)}${x.reason ? `<div class="kpi-sub">${H(x.reason)}</div>` : ''}</td></tr>`).join('')}</tbody></table>` : '<div class="kpi-empty">Nothing on the scoresheet.</div>'}</div>`;
    h += `<div class="kpi-card"><h4>Planning flags</h4>${d.flags.length ? `<table class="kpi-tbl"><tbody>${d.flags.map(f => `<tr><td style="white-space:nowrap">${day(f.at)}</td><td>${H(f.client)}</td><td class="kpi-note">${H(f.note)}</td><td>${f.valid === null || f.valid === undefined ? '<span class="pill grey">Waiting</span>' : f.valid ? `<span class="pill green">Valid</span> ${f.converted === true ? '<span class="pill green">Converted</span>' : f.converted === false ? '<span class="pill grey">Not converted</span>' : ''}` : '<span class="pill grey">Not valid</span>'}</td></tr>`).join('')}</tbody></table>` : '<div class="kpi-empty">No flags yet. Use Flag Planning Opp on any return.</div>'}</div>`;
    return h;
  }
  function gradesCard(d) {
    const ed = d.canEdit;
    const intro = ed ? `Claude's grades count as soon as they post. Change one here if you see it differently; ${H(d.name)} sees your grade and reason. Talk it through with them directly.`
      : `Claude's grades count as soon as they post. If you see one differently, talk to your manager; they can change it.`;
    const row = g => {
      const sev = g.severity ? `<span class="pill ${SEV_TONE[g.severity]}">${H(g.severity)}</span>` : '<span class="pill grey">Needs a grade</span>';
      const who = g.source === 'stub' ? 'Stand-in grader' : 'Claude';
      const claude = g.claude ? `${who}: ${H(g.claude)}${g.confidence === 'low' ? " (wasn't sure)" : ''}` : '';
      const edit = ed ? `<div class="kpi-row" style="margin-top:6px"><select data-kpi-sev="${H(g.id)}" aria-label="Severity">${['Critical', 'Standard', 'Cosmetic'].map(s => `<option ${s === (g.severity || g.claude || 'Standard') ? 'selected' : ''}>${s}</option>`).join('')}</select>
        <input type="text" data-kpi-why="${H(g.id)}" placeholder="Reason (optional; they see it)" value="${H(g.decision ? g.decision.reason || '' : '')}" style="flex:1;min-width:150px"><button class="btn sm" data-kpi="decide" data-id="${H(g.id)}">Save</button></div>` : '';
      return `<tr><td>${H(g.client)}<div class="kpi-sub">${day(g.at)}</div></td><td class="kpi-note">${H(g.text)}${g.decision ? `<div class="kpi-sub">Manager changed it to ${H(g.decision.severity)}${g.decision.reason ? ' – ' + H(g.decision.reason) : ''}</div>` : ''}${edit}</td>
        <td style="white-space:nowrap">${sev}${g.vague && !g.decision ? ' <span class="pill amber">Vague</span>' : ''}${g.decision && claude ? `<div class="kpi-sub">${claude}</div>` : !g.decision && g.confidence === 'low' ? `<div class="kpi-sub">Claude wasn't sure</div>` : ''}<div class="kpi-sub" style="white-space:normal;max-width:220px">${H(g.reason || '')}</div></td></tr>`;
    };
    const need = d.grades.filter(g => !g.severity);
    return `<div class="kpi-card"><h4>Graded review notes${ed && need.length ? ` <span class="pill grey">${need.length} need a grade</span>` : ''}</h4><div class="kpi-sub" style="margin-bottom:6px">${intro}</div>
      ${d.grades.length ? `<table class="kpi-tbl"><thead><tr><th>Return</th><th>Note</th><th>Grade</th></tr></thead><tbody>${need.concat(d.grades.filter(g => g.severity)).slice(0, 60).map(row).join('')}</tbody></table>` : '<div class="kpi-empty">No graded notes yet.</div>'}</div>`;
  }
  function reviewGradeCard(d) {
    const g = d.reviewGrade;
    return `<div class="kpi-card"><h4>Review grade from Director checks</h4>
      <div class="kpi-row" style="gap:28px;align-items:flex-end"><div><div class="kpi-big">${pct(g.cleanRate)}</div><div class="kpi-sub">${g.clean} of ${plural(g.checks, 'check')} with no Critical or Standard item missed</div></div>
      <div><div class="kpi-big">${g.critical} / ${g.standard}</div><div class="kpi-sub">Critical / Standard items missed</div></div></div>
      <table class="kpi-tbl" style="margin-top:8px"><tbody>${g.list.slice(0, 20).map(c => `<tr><td style="white-space:nowrap">${day(c.at)}</td><td>${H(c.client)}<div class="kpi-sub">Prepared by ${H(c.preparer)} · checked by ${H(c.director)}</div></td>
        <td style="white-space:nowrap">${c.critical ? `<span class="pill red">${c.critical} Critical</span> ` : ''}${c.standard ? `<span class="pill amber">${c.standard} Standard</span> ` : ''}${!c.critical && !c.standard ? '<span class="pill green">Nothing material missed</span>' : ''}${c.cosmetic ? `<div class="kpi-sub">${c.cosmetic} Cosmetic</div>` : ''}</td><td class="kpi-note">${H(c.note)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function vDirector(d) {
    const s = d.sign, w = s.week;
    let h = `<div class="kpi-priv">Director level: no unit goals, and you're not in awards or rankings. A signing goal is optional.</div>`;
    if (w.target) {
      const met = w.units >= w.target, p = Math.min(100, Math.round(w.units / w.target * 100));
      const chip = met ? '<span class="kpi-chip gold">★ Goal reached</span>' : w.status === 'onPace' ? '<span class="kpi-chip go">On pace</span>' : '<span class="kpi-chip">Behind pace</span>';
      h += `<div class="kpi-card kpi-hero"><div class="kpi-row" style="justify-content:space-between"><h4 style="margin:0">Signing goal · ${day(w.from + 'T12:00:00Z')} to ${day(w.to + 'T12:00:00Z')}</h4>${chip}</div>
        <div class="kpi-big" style="margin-top:6px">${num(w.units)} <span class="kpi-sub">of ${num(w.target)} returns signed</span></div>
        <div class="kpi-bar gold"><i style="width:${p}%"></i></div>
        <div class="kpi-sub">${met ? 'Goal reached for the week.' : w.bizLeft ? `${num(w.toGo)} to go with ${plural(w.bizLeft, 'workday')} left.` : `${num(w.toGo)} to go. The week closes Sunday night.`} Counts returns you sign off as final reviewer or give a Director check on.</div></div>`;
    }
    if (d.canSetGoal) h += `<div class="kpi-card"><h4>Weekly signing goal</h4><div class="kpi-row"><input type="number" min="0" max="200" id="kpi-sg" value="${d.signGoal || ''}" placeholder="No goal" style="width:110px"><span class="kpi-sub">returns a week</span><button class="btn sm" data-kpi="sg-save" data-v="${H(d.who)}">Save</button></div><div class="kpi-sub" style="margin-top:6px">Leave it empty for no goal. The bar in the left menu only shows when there is one.</div></div>`;
    const hs = s.history;
    if (hs.length) {
      const max = Math.max(1, ...hs.map(x => Math.max(x.signed, w.target || 0))) * 1.08, pc = v => (v / max * 100).toFixed(1) + '%';
      h += `<div class="kpi-card"><h4>Returns signed, last ${plural(hs.length, 'week')}</h4><div class="kpi-hist">${hs.map(x => `<div class="${x.met ? 'met' : ''}${x.current ? ' cur' : ''}" title="Week of ${H(x.from)}: ${x.signed} signed"><span>${x.signed}</span>${w.target ? `<b style="bottom:${pc(w.target)}"></b>` : ''}<i style="height:${pc(x.signed)}"></i></div>`).join('')}</div>
        <div class="kpi-histx">${hs.map(x => `<span>${x.current ? 'This wk' : day(x.from + 'T12:00:00Z')}</span>`).join('')}</div></div>`;
    }
    h += `<div class="kpi-card"><h4>Director checks you gave</h4>${d.given.length ? `<table class="kpi-tbl"><tbody>${d.given.map(c => `<tr><td style="white-space:nowrap">${day(c.at)}</td><td>${H(c.client)}<div class="kpi-sub">Reviewed by ${H(c.manager)}</div></td><td style="white-space:nowrap">${missedLine(c)}</td><td class="kpi-note">${H(c.note)}</td></tr>`).join('')}</tbody></table>` : '<div class="kpi-empty">None yet. Open a return a manager reviewed and use Director check in the Review 1 box.</div>'}</div>`;
    if (d.reviewGrade) h += reviewGradeCard(d);
    if (d.afterDelivery) h += afterSeasonCard(d.afterDelivery, 'Changes after delivery on returns you signed', d.isMe);
    return h;
  }
  document.addEventListener('change', e => {
    if (e.target && e.target.matches && e.target.matches('[data-kpi-who]') && K.ov) { K.ov.who = e.target.value; K.ov.data = null; drawOv(); }
    if (e.target && e.target.matches && e.target.matches('[data-kpi-month]') && K.ov) { K.ov.month = e.target.value; K.ov.data = null; drawOv(); }
    if (e.target && e.target.matches && e.target.matches('[data-kpi-season]') && K.ov) { K.ov.season = e.target.value; K.ov.data = null; drawOv(); }
    if (e.target && e.target.matches && e.target.matches('[data-kpi-quarter]') && K.ov) { K.ov.quarter = e.target.value; K.ov.data = null; drawOv(); }
  });
  HANDLERS['strat-sign'] = b => { const s = document.getElementById('kpi-strat'); if (!s) return; api('/strategy', { who: b.dataset.v, n: Number(s.value) }).then(() => { say('Strategy signed off'); refresh(); }).catch(err => say(err.message)); };

  /* ----- Team ----- */
  function vTeam(dIn) {
    const o = K.ov;
    const d = dIn || fetchOnce('team:' + (o.season || ''), '/team' + (o.season ? '?season=' + encodeURIComponent(o.season) : ''));
    if (!d) return o.err ? frame('Team', null, errBox()) : loading('Team');
    const sel = `<select data-kpi-season aria-label="Season">${d.seasons.map(s => `<option value="${H(s.key)}" ${s.key === d.season.key ? 'selected' : ''}>${H(s.label)}</option>`).join('')}</select>`;
    const g = d.goal;
    const bar = (v, of, l) => { const p = of ? Math.min(100, Math.round(v / of * 100)) : 0; return `<div style="margin:10px 0"><div class="kpi-row" style="justify-content:space-between"><b>${l}</b><span class="kpi-sub">${num(v)}${of ? ' of ' + num(of) : ''}</span></div><div class="kpi-bar"><i style="width:${p}%"></i></div></div>`; };
    let h = `<div class="kpi-card"><h4>Team goal: ${H(d.season.label)}</h4>${g ? `${bar(d.progress.units, g.units, 'Firm-wide units')}${bar(d.progress.clean, g.clean, 'Clean returns')}<div class="kpi-sub">Reaching both unlocks: <b>${H(g.reward || 'a team reward')}</b></div>` : `<div class="kpi-sub">No goal set for this season yet. ${num(d.progress.units)} units and ${d.progress.clean} clean returns so far.</div>`}
      ${d.isOwner ? `<div class="kpi-row" style="margin-top:10px"><input type="number" id="kpi-gu" placeholder="Units goal" value="${g ? g.units : ''}" style="width:110px"><input type="number" id="kpi-gc" placeholder="Clean returns goal" value="${g ? g.clean : ''}" style="width:140px"><input type="text" id="kpi-gr" placeholder="Team reward" value="${H(g ? g.reward : '')}" style="flex:1;min-width:160px"><button class="btn sm" data-kpi="goal-save" data-v="${H(d.season.key)}">Save goal</button></div>` : ''}</div>`;
    if (d.teamWeek && d.teamWeek.target) { const tw = d.teamWeek, p = Math.min(100, Math.round(tw.units / tw.target * 100));
      h += `<div class="kpi-card"><div class="kpi-row" style="justify-content:space-between"><h4 style="margin:0">This week, together</h4>${tw.units >= tw.target ? '<span class="kpi-chip gold">★ Team goal reached</span>' : ''}</div>
        <div class="kpi-big" style="margin-top:6px">${num(tw.units)} <span class="kpi-sub">of ${num(tw.target)} units</span></div><div class="kpi-bar${tw.units >= tw.target ? ' gold' : ''}"><i style="width:${p}%"></i></div>
        <div class="kpi-sub">${tw.hit} of ${tw.of} preparers have hit their own weekly goal so far. Everyone's goals added together.</div></div>`; }
    const top = (t, list, f) => `<div class="kpi-card"><h4>${t}</h4>${list.length ? list.map((x, i) => `<div class="kpi-row" style="justify-content:space-between;padding:4px 0"><span>${['🥇', '🥈', '🥉'][i]} ${H(x.name)}</span><b>${f(x)}</b></div>`).join('') : '<div class="kpi-empty">Nobody yet.</div>'}</div>`;
    h += `<div class="kpi-grid">${top('Top 3 by season points', d.topPoints, x => num(x.points))}${top('Top 3 clean streaks', d.topStreaks, x => x.streak + ' in a row')}</div>`;
    h += `<div class="kpi-card"><h4>Badges</h4>${d.badges.length ? d.badges.map(p => `<div style="padding:4px 0"><b>${H(p.name)}</b> <span class="kpi-sub">${p.badges.map(H).join(' · ')}</span></div>`).join('') : '<div class="kpi-empty">No badges yet.</div>'}</div>`;
    h += `<div class="kpi-sub">Everyone at Stratvian sees this page. Personal numbers stay in My Performance.</div>`;
    if (dIn) return { h, sel };
    return frame('Team', null, errBox() + h, sel);
  }
  HANDLERS['goal-save'] = b => api('/settings', { season: b.dataset.v, units: (document.getElementById('kpi-gu') || {}).value, clean: (document.getElementById('kpi-gc') || {}).value, reward: (document.getElementById('kpi-gr') || {}).value })
    .then(() => { say('Team goal saved'); refresh(); }).catch(err => say(err.message));

  /* ----- Awards ----- */
  function vAwards(dIn) {
    const o = K.ov;
    const d = dIn || fetchOnce('awards:' + (o.month || ''), '/awards' + (o.month ? '?month=' + o.month : ''));
    if (!d) return o.err ? frame('Awards', null, errBox()) : loading('Awards');
    const ml = m => new Date(m + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const sel = d.months.length ? `<select data-kpi-month aria-label="Month">${d.months.map(m => `<option value="${m}" ${m === d.month ? 'selected' : ''}>${ml(m)}</option>`).join('')}</select>` : '';
    let h = '';
    if (!d.month) h += `<div class="kpi-empty">No finished month with returns yet.</div>`;
    else {
      h += `<div class="kpi-sub">${H(ml(d.month))} winners. One award per person a month; a second win passes to the next in line.${d.offMonth ? ' Off-season: Clean Sheet, Heavy Lifter and Most Improved run every other month.' : ''}</div><div class="kpi-grid">`;
      h += d.awards.map(a => `<div class="kpi-card kpi-award"><div class="tro">${a.k === 'cleanSheet' ? '🏆' : '🏅'}</div><div><h4>${H(a.l)}</h4><div class="kpi-big" style="font-size:20px">${a.skipped ? '<span class="kpi-sub">Not run this month</span>' : a.name ? H(a.name) : '<span class="kpi-sub">No winner</span>'}</div><div class="kpi-sub">${a.skipped ? H(a.skipped) : a.name ? H(a.why || '') : 'Nobody met the minimum.'}</div></div></div>`).join('');
      h += `</div>`;
    }
    h += `<div class="kpi-card kpi-award"><div class="tro">🏆</div><div><h4>Preparer of the Year ${H(d.poty.year)}</h4><div class="kpi-big" style="font-size:20px">${d.poty.winner ? H(d.poty.winner.name) : '<span class="kpi-sub">No award for ' + H(d.poty.year) + '</span>'}</div><div class="kpi-sub">Most monthly awards; the year's score breaks a tie.</div>
      ${d.potyToDate ? `<div class="kpi-sub" style="margin-top:6px">Only you see this: ${H(d.potyToDate.year)} so far, ${d.potyToDate.leader ? H(d.potyToDate.leader.name) + ' leads with ' + d.potyToDate.leader.wins + ' award' + (d.potyToDate.leader.wins === 1 ? '' : 's') : 'no awards yet'}.</div>` : ''}</div></div>`;
    if (dIn) return { h, sel };
    return frame('Awards', null, errBox() + h, sel);
  }

  /* ----- Pod & Firm -----
     My pod: everyone the manager manages, one row each, with the pod's totals. Firm (Directors and
     owners): one row per pod to compare, the firm's totals, and everyone in one sortable table.
     A name opens that person's My Season, where the manager can change grades. */
  const POD_COLS = [
    ['name', 'Name'], ['units', 'Season units'], ['pctGoal', '% of goal'], ['week', 'This week'], ['rolling', 'Units / wk (4 wk)'],
    ['cleanRate', 'Clean rate'], ['stdPerReturn', 'Std / return'], ['crit', 'Criticals'], ['avgRounds', 'Rounds'], ['avgCycle', 'Cycle days'],
    ['afterRate', 'Changed after delivery'], ['open', 'Open returns'], ['td', 'TaxDome jobs'], ['needsGrade', 'Need a grade'],
  ];
  const LOWER_BETTER = new Set(['stdPerReturn', 'crit', 'avgRounds', 'avgCycle', 'afterRate', 'needsGrade', 'td']);
  const podVal = (x, k) => (k === 'td' ? (x.td ? x.td.overdue * 10000 + x.td.open : null) : k === 'week' ? x.week.units : k === 'afterRate' ? x.after.rate : k === 'name' ? String(x.name || '').toLowerCase() : x[k]);
  function podCell(x, k) {
    if (k === 'pctGoal') return x.goal ? `${pct(x.pctGoal)}<div class="kpi-bar${x.pctGoal >= 1 ? ' gold' : ''}" style="margin-top:3px"><i style="width:${Math.min(100, Math.round((x.pctGoal || 0) * 100))}%"></i></div>` : '<span class="kpi-sub">No goal</span>';
    if (k === 'units') return `${num(x.units)}${x.goal ? `<span class="kpi-sub"> / ${num(x.goal)}</span>` : ''}`;
    if (k === 'week') return x.week.target ? `${num(x.week.units)}<span class="kpi-sub"> / ${num(x.week.target)}</span>${x.week.hit !== undefined ? `<div class="kpi-sub">${x.week.hit} of ${x.week.of} at goal</div>` : x.week.units >= x.week.target ? ' <span class="pill green">★</span>' : x.week.status === 'behind' ? ' <span class="pill amber">Behind</span>' : ''}` : num(x.week.units);
    if (k === 'cleanRate') return pct(x.cleanRate) + (x.graded ? `<div class="kpi-sub">${x.clean} of ${x.graded}</div>` : '');
    if (k === 'crit') return x.crit ? `<span class="pill red">${x.crit}</span>` : '0';
    if (k === 'afterRate') return x.after.signed ? `${pct(x.after.rate)}<div class="kpi-sub">${x.after.withErrors} of ${x.after.signed}</div>` : '–';
    if (k === 'td') return x.td ? `${num(x.td.open)} open${x.td.overdue ? ` <span class="pill red">${x.td.overdue} overdue</span>` : ''}` : '–';
    if (k === 'needsGrade') return x.needsGrade ? `<span class="pill grey">${x.needsGrade}</span>` : '0';
    if (k === 'avgCycle') return num(x.avgCycle, 1);
    return num(x[k]);
  }
  function podTable(rows, first, opts) {
    const o = K.ov, sk = o.sort || 'units', dir = o.dir || (LOWER_BETTER.has(sk) || sk === 'name' ? 1 : -1);
    const sorted = rows.slice().sort((a, c) => { const va = podVal(a, sk), vc = podVal(c, sk); if (va === null || va === undefined) return 1; if (vc === null || vc === undefined) return -1; return (va > vc ? 1 : va < vc ? -1 : 0) * dir; });
    const cols = POD_COLS.filter(([k]) => !(opts && opts.skip && opts.skip.includes(k)) && !(k === 'td' && !(K.ov.data && K.ov.data.v && K.ov.data.v.tdOn)));
    const head = cols.map(([k, l]) => `<th><button class="linkbtn" data-kpi="pod-sort" data-v="${k}" title="Sort">${H(k === 'name' ? first : l)}${k === sk ? (dir > 0 ? ' ▲' : ' ▼') : ''}</button></th>`).join('');
    const nameCell = x => opts && opts.pods ? `<b>${H(x.name)}</b><div class="kpi-sub">${x.people} ${x.people === 1 ? 'person' : 'people'}${x.reviewGrade ? ` · review grade ${pct(x.reviewGrade.cleanRate)} (${x.reviewGrade.checks} checks)` : ''}</div>${x.manager ? `<button class="linkbtn" data-kpi="pod-open" data-v="${H(x.manager)}">Open pod</button>` : ''}`
      : `<button class="linkbtn" data-kpi="pod-person" data-v="${H(x.who)}"><b>${H(x.name)}</b></button><div class="kpi-sub">${H(x.level)}${opts && opts.showMgr && x.managerName ? ' · ' + H(x.managerName) : ''}</div>`;
    return `<div style="overflow-x:auto"><table class="kpi-tbl kpi-pod"><thead><tr>${head}</tr></thead><tbody>${sorted.map(x => `<tr>${cols.map(([k]) => `<td>${k === 'name' ? nameCell(x) : podCell(x, k)}</td>`).join('')}</tr>`).join('')}
      ${first && opts && opts.total ? `<tr class="tot">${cols.map(([k]) => `<td>${k === 'name' ? `<b>${H(opts.total.label)}</b>` : podCell(opts.total.v, k)}</td>`).join('')}</tr>` : ''}</tbody></table></div>`;
  }
  function podTiles(t, label) {
    return `<div class="kpi-grid">
      <div class="kpi-card kpi-tile"><h4>${H(label)} season units</h4><div class="kpi-big">${num(t.units)}</div><div class="kpi-sub">${t.goal ? `${pct(t.pctGoal)} of ${num(t.goal)} goal` : 'No unit goals this season'}</div></div>
      <div class="kpi-card kpi-tile"><h4>This week</h4><div class="kpi-big">${num(t.week.units)}${t.week.target ? `<span class="kpi-sub"> / ${num(t.week.target)}</span>` : ''}</div><div class="kpi-sub">${t.week.of ? `${t.week.hit} of ${t.week.of} at their weekly goal` : 'No weekly goals'}</div></div>
      <div class="kpi-card kpi-tile"><h4>Clean rate</h4><div class="kpi-big">${pct(t.cleanRate)}</div><div class="kpi-sub">${num(t.stdPerReturn)} Standard errors a return · ${t.crit} Critical</div></div>
      <div class="kpi-card kpi-tile"><h4>Changed after delivery</h4><div class="kpi-big">${pct(t.after.rate)}</div><div class="kpi-sub">${t.after.withErrors} of ${t.after.signed} delivered returns, our error</div></div>
      <div class="kpi-card kpi-tile"><h4>Open returns</h4><div class="kpi-big">${num(t.open)}</div><div class="kpi-sub">${t.needsGrade ? `${t.needsGrade} review notes need a grade` : 'Every review note is graded'}</div></div></div>`;
  }
  function vPod() {
    const o = K.ov;
    if (!o.tab) o.tab = 'pod';
    const q = o.tab === 'firm' ? '/pod?scope=firm' : '/pod' + (o.mgr ? '?manager=' + encodeURIComponent(o.mgr) : '');
    const d = fetchOnce('pod:' + q, q);
    const tabs = d && d.canFirm ? [['pod', 'Pod'], ['firm', 'Whole firm']] : null;
    if (!d) return o.err ? frame('Pod & Firm', tabs, errBox()) : loading('Pod & Firm');
    const s = d.season || {};
    let h = (d.tdErr ? `<div class="banner warn"><span>TaxDome jobs aren't showing: ${H(d.tdErr)}</span></div>` : '') + `<div class="kpi-sub" style="margin-bottom:8px">${H(s.label || '')} season to date. Grades count as soon as Claude posts them, with any manager change applied. Click a column to sort; click a name for their My Season.</div>`;
    let right = '';
    if (d.scope === 'firm') {
      h += podTiles(d.firm, 'Firm');
      h += `<div class="kpi-card"><h4>Pods compared</h4>${d.pods.length ? podTable(d.pods, 'Pod (manager)', { pods: true, skip: ['avgRounds'], total: { label: 'Whole firm', v: d.firm } }) : '<div class="kpi-empty">No managers set on the roster yet. Set each person\'s manager in Admin &gt; Staff scoring.</div>'}</div>`;
      h += `<div class="kpi-card"><h4>Everyone</h4>${d.rows.length ? podTable(d.rows, 'Name', { showMgr: true }) : '<div class="kpi-empty">Nobody on the roster yet.</div>'}</div>`;
    } else {
      if (d.managers && d.managers.length) right = `<select data-kpi-pod aria-label="Pod" style="width:auto;max-width:280px">${(d.managers.some(m => m.email === d.me) ? [] : [{ email: d.me, name: 'My pod' }]).concat(d.managers).map(m => `<option value="${H(m.email)}" ${m.email === d.manager ? 'selected' : ''}>${H(m.email === d.me ? 'My pod' : m.name + "'s pod")}</option>`).join('')}</select>`;
      if (!d.rows.length) h += `<div class="kpi-card"><div class="kpi-empty">${d.manager === d.me ? 'Nobody lists you as their manager yet.' : 'Nobody in this pod yet.'} An owner sets each person's manager in Admin &gt; Staff scoring.</div></div>`;
      else {
        h += podTiles(d.pod, d.manager === d.me ? 'Pod' : d.managerName + "'s pod");
        h += `<div class="kpi-card"><h4>${d.manager === d.me ? 'Your pod' : H(d.managerName) + "'s pod"}</h4>${podTable(d.rows, 'Name', { total: { label: 'Pod total', v: d.pod } })}</div>`;
      }
      if (d.reviewGrade) h += `<div class="kpi-card"><h4>${d.manager === d.me ? 'Your' : H(d.managerName) + "'s"} review grade from Director checks</h4><div class="kpi-big">${pct(d.reviewGrade.cleanRate)}</div><div class="kpi-sub">${d.reviewGrade.clean} of ${d.reviewGrade.checks} checks with nothing Critical or Standard missed</div></div>`;
    }
    return frame('Pod & Firm', tabs, errBox() + h, right);
  }
  HANDLERS['pod-sort'] = b => { const o = K.ov, k = b.dataset.v; if (o.sort === k) o.dir = -(o.dir || (LOWER_BETTER.has(k) || k === 'name' ? 1 : -1)); else { o.sort = k; o.dir = null; } drawOv(); };
  HANDLERS['pod-person'] = b => openOv('season', { who: b.dataset.v });
  HANDLERS['pod-open'] = b => { K.ov.tab = 'pod'; K.ov.mgr = b.dataset.v; K.ov.data = null; drawOv(); };
  document.addEventListener('change', e => { if (e.target && e.target.matches && e.target.matches('[data-kpi-pod]') && K.ov) { K.ov.mgr = e.target.value; K.ov.data = null; drawOv(); } });

  /* ----- Manager Queue ----- */
  function vQueue() {
    const o = K.ov; o.tab = o.tab || 'post';
    const ow = owner();
    const tabs = [['post', 'After delivery'], ['flags', 'Planning flags'], ['cal', 'Calibration']].concat(ow ? [['pulls', 'Re-review'], ['roster', 'Roster'], ['export', 'Export']] : []);
    let body = '';
    if (o.tab === 'flags' || o.tab === 'post' || o.tab === 'roster') {
      const d = fetchOnce('queue', '/queue');
      if (!d) return o.err ? frame('Manager Queue', tabs, errBox()) : frame('Manager Queue', tabs, '<div class="kpi-empty">Loading…</div>');
      body = o.tab === 'flags' ? qFlags(d) : o.tab === 'post' ? qAfter(d) : qRoster(d);
    } else if (o.tab === 'cal') body = qCal();
    else if (o.tab === 'pulls') body = qPulls();
    else if (o.tab === 'export') body = qExport();
    return frame('Manager Queue', tabs, errBox() + body);
  }
  HANDLERS.decide = b => {
    const id = b.dataset.id, sev = document.querySelector(`[data-kpi-sev="${CSS.escape(id)}"]`), why = document.querySelector(`[data-kpi-why="${CSS.escape(id)}"]`);
    api('/decide', { gradeId: id, severity: sev && sev.value, reason: why && why.value }).then(j => { say(j && j.cleared ? "Back to Claude's grade" : 'Grade changed'); refresh(); }).catch(err => say(err.message));
  };
  function qFlags(d) {
    if (!d.flags.length) return `<div class="kpi-card"><div class="kpi-empty">No planning flags assigned to you.</div></div>`;
    return `<div class="kpi-card"><table class="kpi-tbl"><thead><tr><th>Flagged</th><th>Client</th><th>Opportunity</th><th>Valid?</th><th>Converted?</th></tr></thead><tbody>${d.flags.map(f => `<tr><td style="white-space:nowrap">${day(f.at)}<div class="kpi-sub">${H(f.byName)}</div></td><td>${H(f.client)}${d.isOwner ? `<div class="kpi-sub">To ${H(f.managerName)}</div>` : ''}</td><td class="kpi-note">${H(f.note)}</td>
      <td>${f.valid === null || f.valid === undefined ? `<button class="btn sm" data-kpi="flag-dec" data-id="${H(f.id)}" data-k="valid" data-v="1">Valid</button> <button class="btn sm" data-kpi="flag-dec" data-id="${H(f.id)}" data-k="valid" data-v="0">Not valid</button>` : f.valid ? '<span class="pill green">Valid</span>' : '<span class="pill grey">Not valid</span>'}</td>
      <td>${f.valid !== true ? '' : f.converted === null || f.converted === undefined ? `<button class="btn sm" data-kpi="flag-dec" data-id="${H(f.id)}" data-k="converted" data-v="1">Converted</button> <button class="btn sm" data-kpi="flag-dec" data-id="${H(f.id)}" data-k="converted" data-v="0">Not converted</button>` : f.converted ? '<span class="pill green">Converted</span>' : '<span class="pill grey">Not converted</span>'}</td></tr>`).join('')}</tbody></table></div>`;
  }
  HANDLERS['flag-dec'] = b => api('/flag-decide', { id: b.dataset.id, [b.dataset.k]: b.dataset.v === '1' }).then(refresh).catch(err => say(err.message));
  function qRoster(d) {
    const r = K.roster; if (!r && !K.ov.rl2) { K.ov.rl2 = 1; api('/roster').then(x => { K.roster = x; drawOv(); }).catch(() => {}); }
    if (!r) return '<div class="kpi-empty">Loading…</div>';
    return `<div class="kpi-card"><h4>Who is scored, at what level, and who manages them</h4><table class="kpi-tbl"><thead><tr><th>Name</th><th>Google email</th><th>Level</th><th>Manager email</th><th></th></tr></thead><tbody>${r.people.map((p, i) => `<tr><td><input type="text" id="kpi-rn${i}" value="${H(p.name)}"></td><td class="mono">${H(p.email)}<input type="hidden" id="kpi-re${i}" value="${H(p.email)}"></td><td><select id="kpi-rl${i}">${r.levels.map(l => `<option ${l === p.level ? 'selected' : ''}>${l}</option>`).join('')}</select></td><td><input type="text" id="kpi-rm${i}" value="${H(p.manager)}"></td><td><button class="btn sm" data-kpi="ro-save" data-v="${i}">Save</button></td></tr>`).join('')}
      <tr><td><input type="text" id="kpi-rnN" placeholder="Name"></td><td><input type="text" id="kpi-reN" placeholder="name@stratvian.com"></td><td><select id="kpi-rlN">${r.levels.map(l => `<option ${l === 'Associate' ? 'selected' : ''}>${l}</option>`).join('')}</select></td><td><input type="text" id="kpi-rmN" placeholder="manager@stratvian.com"></td><td><button class="btn sm primary" data-kpi="ro-save" data-v="N">Add</button></td></tr></tbody></table>
      <div class="kpi-sub" style="margin-top:6px">Interns and first-year staff use the Associate column at 75% of the throughput target. Managers and Directors aren't in awards or rankings. Directors have no unit goals and can set an optional weekly signing goal on My Season.</div></div>`;
  }
  HANDLERS['ro-save'] = b => { const i = b.dataset.v, g = k => (document.getElementById('kpi-r' + k + i) || {}).value;
    api('/roster', { email: g('e'), name: g('n'), level: g('l'), manager: g('m') }).then(() => { say('Roster saved'); K.roster = null; K.ov.rl2 = 0; refresh(); }).catch(err => say(err.message)); };

  function qCal() {
    const o = K.ov;
    const d = fetchOnce('cal:' + (o.quarter || ''), '/calibration' + (o.quarter ? '?quarter=' + o.quarter : ''));
    if (!d) return '<div class="kpi-empty">Loading…</div>';
    o.calQ = d.quarter;
    const sel = `<select data-kpi-quarter aria-label="Quarter">${(d.quarters.includes(d.quarter) ? d.quarters : [d.quarter].concat(d.quarters)).map(q => `<option ${q === d.quarter ? 'selected' : ''}>${q}</option>`).join('')}</select>`;
    let h = `<div class="kpi-card"><div class="kpi-row" style="justify-content:space-between"><div><h4>Quarterly calibration ${sel}</h4><div class="kpi-sub">Grade each note yourself without seeing Claude's grade. Agreement is the share where you pick the same severity Claude did. Target 85% or more.</div></div>
      ${d.done ? `<div style="text-align:right"><div class="kpi-big" style="color:${d.agreement >= d.target ? 'var(--pos)' : 'var(--neg)'}">${pct(d.agreement)}</div><div class="kpi-sub">agreement on ${d.items.length} notes</div></div>` : `<div class="kpi-sub">${d.items.filter(i => i.mine).length} of ${d.items.length} graded</div>`}</div></div>`;
    if (!d.items.length) return h + `<div class="kpi-card"><div class="kpi-empty">No graded notes this quarter.</div></div>`;
    h += `<div class="kpi-card"><table class="kpi-tbl"><thead><tr><th>Note</th><th>Your grade</th>${d.done ? '<th>Claude</th>' : ''}</tr></thead><tbody>${d.items.map(x => `<tr><td class="kpi-note">${x.auto ? '<span class="pill grey">Auto</span> ' : ''}${H(x.text)}${x.line ? `<div class="kpi-sub">${H(x.line)}${typeof x.before === 'number' ? ` · ${num(x.before)} → ${num(x.after)}` : ''}</div>` : ''}</td>
      <td><select data-kpi-cal="${H(x.gradeId)}" ${d.done ? 'disabled' : ''}><option value="">–</option>${['Critical', 'Standard', 'Cosmetic'].map(s => `<option ${x.mine === s ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
      ${d.done ? `<td><span class="pill ${x.claude === x.mine ? 'green' : 'red'}">${H(x.claude)}</span></td>` : ''}</tr>`).join('')}</tbody></table>
      ${d.done ? '' : `<div class="kpi-row" style="justify-content:flex-end;margin-top:8px"><button class="btn primary" data-kpi="cal-save">Save grades</button></div>`}</div>`;
    return h;
  }
  HANDLERS['cal-save'] = () => { const a = {}; document.querySelectorAll('[data-kpi-cal]').forEach(s => { if (s.value) a[s.dataset.kpiCal] = s.value; });
    api('/calibration', { quarter: K.ov.calQ, answers: a }).then(() => { say('Saved'); refresh(); }).catch(err => say(err.message)); };

  function qPulls() {
    const o = K.ov;
    const d = fetchOnce('pulls:' + (o.quarter || ''), '/pulls' + (o.quarter ? '?quarter=' + o.quarter : ''));
    if (!d) return '<div class="kpi-empty">Loading…</div>';
    let h = `<div class="kpi-card"><h4>Re-review: ${H(d.quarter)}</h4><div class="kpi-sub">Pull up to 3 Clean-rated returns per manager per quarter, picked at random, and re-review them yourself.</div></div>`;
    if (!d.managers.length) return h + `<div class="kpi-card"><div class="kpi-empty">No reviewed returns this quarter.</div></div>`;
    h += d.managers.map(m => `<div class="kpi-card"><div class="kpi-row" style="justify-content:space-between"><b>${H(m.name)}</b><span class="kpi-sub">${m.clean} clean returns · ${m.pulls.length} of 3 pulled</span></div>
      ${m.pulls.length ? `<table class="kpi-tbl" style="margin-top:6px"><tbody>${m.pulls.map(p => `<tr><td>${H(p.client)}<div class="kpi-sub">Prepared by ${H(p.preparerName)}</div></td><td>${p.result ? `<span class="pill ${p.result === 'confirmed' ? 'green' : 'red'}">${p.result === 'confirmed' ? 'Held up' : 'Errors found'}</span> <span class="kpi-sub">${H(p.note)}</span>` : `<button class="btn sm" data-kpi="pull-res" data-id="${H(p.quarter + '__' + p.wpId)}" data-v="confirmed">Held up</button> <button class="btn sm" data-kpi="pull-res" data-id="${H(p.quarter + '__' + p.wpId)}" data-v="errors">Errors found</button>`}</td></tr>`).join('')}</tbody></table>` : ''}
      ${m.pulls.length < 3 ? `<div style="margin-top:8px"><button class="btn sm primary" data-kpi="pull" data-v="${H(m.reviewer)}" ${m.clean ? '' : 'disabled'}>Pull ${3 - m.pulls.length} at random</button></div>` : ''}</div>`).join('');
    o.pullQ = d.quarter;
    return h;
  }
  HANDLERS.pull = b => api('/pulls', { quarter: K.ov.pullQ, reviewer: b.dataset.v }).then(j => { say('Pulled ' + j.pulled); refresh(); }).catch(err => say(err.message));
  HANDLERS['pull-res'] = b => { const note = b.dataset.v === 'errors' ? (window.prompt('What did you find?') || '') : ''; api('/pull-result', { id: b.dataset.id, result: b.dataset.v, note }).then(refresh).catch(err => say(err.message)); };

  const EXP_COLS = [['month', 'Month'], ['name', 'Name'], ['email', 'Email'], ['level', 'Level'], ['returns', 'Returns'], ['units', 'Units'], ['cleanRate', 'Clean rate'], ['stdPerReturn', 'Standard errors per return'], ['avgRounds', 'Review rounds'], ['avgCycle', 'Cycle time (business days)'], ['flags', 'Planning flags'], ['flagsConverted', 'Flags converted'], ['criticals', 'Criticals']];
  function qExport() {
    const o = K.ov;
    const d = fetchOnce('exp:' + (o.month || ''), '/export' + (o.month ? '?month=' + o.month : ''));
    if (!d) return '<div class="kpi-empty">Loading…</div>';
    o.exp = d;
    const months = d.months.includes(d.month) ? d.months : [d.month].concat(d.months);
    let h = `<div class="kpi-card"><div class="kpi-row" style="justify-content:space-between"><div><h4>Staff KPI Tracker export</h4><div class="kpi-sub">Per-person stats for the month, in the columns of the "Stratvian Staff KPI Tracker" sheet. This makes a download only; nothing is written to the sheet.</div></div>
      <div class="kpi-row"><select data-kpi-month aria-label="Month">${months.map(m => `<option ${m === d.month ? 'selected' : ''}>${m}</option>`).join('')}</select><button class="btn sm primary" data-kpi="csv" data-v="stats">Download stats CSV</button><button class="btn sm" data-kpi="csv" data-v="crit">Download Criticals CSV</button></div></div></div>`;
    h += `<div class="kpi-card" style="overflow:auto"><table class="kpi-tbl"><thead><tr>${EXP_COLS.slice(1).map(c => `<th>${c[1]}</th>`).join('')}</tr></thead><tbody>${d.rows.map(r => `<tr>${EXP_COLS.slice(1).map(([k]) => `<td>${k === 'cleanRate' ? pct(r[k]) : H(r[k] === null ? '–' : r[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    h += `<div class="kpi-card"><h4>Criticals list</h4>${d.criticals.length ? `<table class="kpi-tbl"><thead><tr><th>Date</th><th>Preparer</th><th>Reviewer</th><th>Return</th><th>Note</th></tr></thead><tbody>${d.criticals.map(c => `<tr><td>${H(c.date)}</td><td>${H(c.preparer)}</td><td>${H(c.reviewer)}</td><td>${H(c.client)}</td><td class="kpi-note">${H(c.note)}${c.reason ? `<div class="kpi-sub">${H(c.reason)}</div>` : ''}</td></tr>`).join('')}</tbody></table>` : '<div class="kpi-empty">No Criticals this month.</div>'}</div>`;
    return h;
  }
  HANDLERS.csv = b => {
    const d = K.ov.exp; if (!d) return;
    const q = v => { const s = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    let rows;
    if (b.dataset.v === 'stats') rows = [EXP_COLS.map(c => c[1])].concat(d.rows.map(r => EXP_COLS.map(([k]) => r[k])));
    else rows = [['Date', 'Preparer', 'Reviewer', 'Return', 'Note', 'Reason']].concat(d.criticals.map(c => [c.date, c.preparer, c.reviewer, c.client, c.note, c.reason]));
    const blob = new Blob([rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'staff-kpi-' + (b.dataset.v === 'stats' ? 'stats' : 'criticals') + '-' + d.month + '.csv';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };

  document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (modalEl && modalEl.innerHTML) modal(''); else if (K.ov) HANDLERS['ov-close'](); } });
  window.KPI = Object.freeze({ nav, badge, prepBox, reviewerBox, pointTag, gate, act, reopen, blockOverwrite, open: openOv, refresh, goalRing, _state: K });
})();
