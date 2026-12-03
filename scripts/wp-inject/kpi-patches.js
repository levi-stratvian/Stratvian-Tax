/* Staff scoring hooks. Each one is a small call into window.KPI (src/workpapers/web/kpi.js), so the
   page works unchanged if that script fails to load. Applied after every other patch. */
'use strict';
module.exports = function kpiPatches(patch) {
  patch('kpi scripts', '<script src="/workpapers/runtime.js"></script></head>',
    '<script src="/workpapers/runtime.js"></script><script src="/workpapers/kpi-rules.js"></script><script src="/workpapers/kpi.js"></script><script src="/apps-menu.js"></script></head>');
  patch('kpi bridge', 'let db = null, user = null, me = null, meId = null, isReviewer = false, canWrite = null, readOnly = false;\n',
    'let db = null, user = null, me = null, meId = null, isReviewer = false, canWrite = null, readOnly = false;\n' +
    'window.KPI_CTX = { get isReviewer() { return isReviewer; }, get meId() { return meId; }, get UI() { return UI; }, get S() { return S; }, schedule: () => schedule(), toast: m => toast(m), icon: k => icon(k) };\n');
  patch('kpi nav', '  const side = `<aside class="sidebar">',
    '  if (window.KPI) nav += KPI.nav(inWp);\n  const side = `<aside class="sidebar">');
  patch('kpi goal ring', '${chat}${m ? wpMenu(m) : ""}</div></div>`;',
    '${chat}${m ? wpMenu(m) : ""}${window.KPI && KPI.goalRing ? KPI.goalRing() : ""}</div></div>`;');
  patch('kpi units badge', '<td><span class="pill ${STATUS_TONE(w.status)}">${esc(w.status || "Not started")}</span></td>',
    '<td><span class="pill ${STATUS_TONE(w.status)}">${esc(w.status || "Not started")}</span>${window.KPI ? KPI.badge(w) : ""}</td>');
  patch('kpi point tag', '${stp}<span>${esc(who(p.by))} · ${ftime(p.at)}</span></div>',
    '${stp}${window.KPI ? KPI.pointTag(p) : ""}<span>${esc(who(p.by))} · ${ftime(p.at)}</span></div>');
  patch('kpi prep box', '>Sign off as preparer</button>`}',
    '>Sign off as preparer</button>`}${w && window.KPI ? KPI.prepBox() : ""}');
  patch('kpi reviewer box', 'Reviewers have Editor access to this page.</p>`}',
    'Reviewers have Editor access to this page.</p>`}${w && window.KPI ? KPI.reviewerBox() : ""}');
  patch('kpi gate', '    case "final-sign": if (isReviewer && writable()) {',
    '    case "kpi": e.preventDefault(); if (window.KPI) KPI.act(b, e); return;\n    case "final-sign": if (isReviewer && writable() && (!window.KPI || KPI.gate("final"))) {');
  patch('kpi reopen label', '${isReviewer ? `<button class="btn sm" data-act="final-undo">Unlock</button>` : ""}',
    '${isReviewer ? `<button class="btn sm" data-act="final-undo">${window.KPI ? "Reopen" : "Unlock"}</button>` : ""}');
  patch('kpi reopen', '    case "final-undo": if (isReviewer && db) {',
    '    case "final-undo": if (isReviewer && db && (!window.KPI || KPI.reopen())) {');
  patch('kpi start over', 'function confirmOverwrite(id, doc, label, after){\n',
    'function confirmOverwrite(id, doc, label, after){\n  if (window.KPI && KPI.blockOverwrite(id, label)) return;\n');
};
