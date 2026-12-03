/* TaxDome screens for Workpapers (loaded by kpi.js when the site has a TaxDome key).
   - TaxDome Job (in a workpaper): the client's open TaxDome jobs, which one this return moves,
     the last move, and a waiting move for a manager to approve or skip, with exactly what
     TaxDome says it will run.
   - TaxDome Jobs (firm): open jobs by stage and due date. Managers and owners see the firm;
     everyone else sees jobs assigned to them.
   Everything comes from /workpapers/api/taxdome; the server holds the TaxDome key. */
(function () {
  'use strict';
  const API = '/workpapers/api/taxdome';
  let csrf = (window.WP_BOOT || {}).csrf || '';
  const T = { job: {}, jobAt: {}, board: null, boardAt: 0, ov: null, busy: false, q: '', only: 'all' };
  const H = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const CTX = () => window.KPI_CTX || null;
  const rer = () => { try { const c = CTX(); if (c) c.schedule(); } catch (e) { /* */ } };
  const say = m => { try { const c = CTX(); if (c) c.toast(m); } catch (e) { console.log(m); } };
  const wpNow = () => { try { const u = CTX() && CTX().UI; return u && u.view === 'wp' ? u.wpId : null; } catch (e) { return null; } };
  const ico = n => { try { const c = CTX(); return (c && c.icon(n)) || ''; } catch (e) { return ''; } };
  const day = d => (d ? new Date(String(d).length === 10 ? d + 'T12:00:00Z' : d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '–');
  const TD_ICO = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 9h8M8 13h5M3 8h18"/></svg>';

  async function api(path, body, retried) {
    const init = { credentials: 'same-origin', headers: { 'x-csrf-token': csrf } };
    if (body !== undefined) { init.method = 'POST'; init.headers['content-type'] = 'application/json'; init.body = JSON.stringify(body); }
    const r = await fetch(API + path, init);
    const j = await r.json().catch(() => null);
    if (r.ok) return j;
    const msg = (j && (j.message || j.error)) || 'HTTP ' + r.status;
    if (r.status === 403 && !retried && /session token/i.test(msg)) {
      const s = await fetch('/workpapers/api/session', { credentials: 'same-origin' }).then(x => x.json()).catch(() => null);
      if (s && s.csrf) { csrf = s.csrf; return api(path, body, true); }
    }
    const e = new Error(msg); e.code = j && j.code; throw e;
  }
  function loadJob(id, force, reqs) {
    if (!id) return null;
    if (force || !T.jobAt[id] || Date.now() - T.jobAt[id] > 30000) {
      T.jobAt[id] = Date.now();
      api('/job?wpId=' + encodeURIComponent(id) + (reqs ? '&requirements=1' : '')).then(j => { T.job[id] = j; rer(); draw(); })
        .catch(err => { T.job[id] = { err: err.message }; rer(); draw(); });
    }
    return T.job[id] || null;
  }

  /* ---------- side menu ---------- */
  function nav(inWp) {
    let h = `<div class="nav-label">TaxDome</div>`;
    if (inWp) {
      const d = loadJob(wpNow());
      const st = d && d.move && d.move.state;
      const flag = st === 'needs_approval' ? '<span class="cnt hot">Approve</span>' : st === 'pick_job' ? '<span class="cnt hot">Pick job</span>' : st === 'error' ? '<span class="cnt hot">!</span>' : '';
      h += `<button type="button" data-act="kpi" data-v="tdx-job">${TD_ICO}<span>TaxDome Job</span>${flag}</button>`;
    }
    h += `<button type="button" data-act="kpi" data-v="tdx-board">${ico('clients') || TD_ICO}<span>TaxDome Jobs</span></button>`;
    return h;
  }
  function act(b) {
    const v = b.dataset.v;
    if (v === 'tdx-job') { T.ov = { view: 'job', id: wpNow() }; loadJob(T.ov.id, true, true); draw(); }
    if (v === 'tdx-board') { T.ov = { view: 'board' }; loadBoard(false); draw(); }
  }

  /* ---------- overlay ---------- */
  let el = null;
  function frame(title, body, right) {
    return `<div class="kpi-ov" role="dialog" aria-label="${H(title)}"><div class="kpi-top"><h2>${H(title)}</h2>${right || ''}<span class="sp"></span><button class="btn sm primary" data-tdx="close">Back to Workpapers</button></div><div class="kpi-body">${body}</div></div>`;
  }
  function draw() {
    if (!T.ov) { if (el) el.innerHTML = ''; return; }
    if (!el) { el = document.createElement('div'); el.id = 'tdx-ov-root'; document.body.appendChild(el); }
    el.innerHTML = T.ov.view === 'job' ? vJob() : vBoard();
  }
  const STATE = {
    moved: ['green', 'Moved'], needs_approval: ['amber', 'Waiting for approval'], pick_job: ['amber', 'Pick the job'], error: ['red', 'Didn\'t move'],
    skipped: ['grey', 'Skipped'], not_mapped: ['grey', 'Stage not mapped'], no_link: ['grey', 'Not linked'],
  };
  function vJob() {
    const id = T.ov.id, d = T.job[id];
    if (!id) return frame('TaxDome Job', '<div class="kpi-empty">Open a workpaper first.</div>');
    if (!d) return frame('TaxDome Job', '<div class="kpi-empty">Reading TaxDome…</div>');
    if (d.err) return frame('TaxDome Job', `<div class="banner warn"><span>${H(d.err)}</span></div>`);
    if (!d.configured) return frame('TaxDome Job', '<div class="kpi-card"><div class="kpi-empty">TaxDome isn\'t connected on this site yet. An owner adds the TaxDome key; see Admin > Setup & services.</div></div>');
    let h = '';
    if (!d.linked) return frame('TaxDome Job', '<div class="kpi-card"><h4>Not linked to a TaxDome client</h4><div class="kpi-sub">Use Link TaxDome on this workpaper\'s Documents page. Workpapers also links it on its own when exactly one TaxDome client has this name.</div></div>');
    const mv = d.move;
    if (mv) {
      const [tone, label] = STATE[mv.state] || ['grey', mv.state];
      h += `<div class="kpi-card"><div class="kpi-row" style="justify-content:space-between"><h4 style="margin:0">Last move · ${H(mv.milestoneL || '')}</h4><span class="pill ${tone}">${H(label)}</span></div>
        <div class="kpi-sub" style="margin-top:6px">${mv.jobName ? `<b>${H(mv.jobName)}</b>` : ''}${mv.fromStage ? ` · from ${H(mv.fromStage)}` : ''} · ${day(mv.at)}${mv.approvedBy ? ` · approved by ${H(mv.approvedBy)}` : ''}${mv.skippedBy ? ` · skipped by ${H(mv.skippedBy)}` : ''}</div>
        ${mv.note ? `<div class="kpi-sub" style="margin-top:4px">${H(mv.note)}</div>` : ''}`;
      if (mv.state === 'needs_approval') {
        const c = mv.confirm || { automations: [], requirements: [] };
        h += `<div style="margin-top:10px">${c.automations.length ? `<div class="kpi-sub"><b>Moving runs these TaxDome automations.</b> They can email or text the client, send an invoice or an engagement letter, and can't be taken back:</div><ul class="kpi-sub" style="margin:4px 0 8px 18px;padding:0">${c.automations.map(a => `<li>${H(a.label)}</li>`).join('')}</ul>` : ''}
          ${c.requirements.length ? `<div class="kpi-sub"><b>Still unfinished on the job.</b> Approving moves it anyway and leaves these as they are:</div><ul class="kpi-sub" style="margin:4px 0 8px 18px;padding:0">${c.requirements.map(r => `<li>${H(r.label)} <span class="faint">(${H(r.bucket.replace(/_/g, ' '))})</span></li>`).join('')}</ul>` : ''}
          ${d.canApprove ? `<div class="kpi-row"><button class="btn sm primary" data-tdx="approve">Approve and move</button><button class="btn sm" data-tdx="skip">Skip, I'll move it in TaxDome</button></div>` : '<div class="kpi-sub">A reviewer or manager approves this.</div>'}</div>`;
      }
      if (mv.state === 'error' || mv.state === 'not_mapped') h += `<div class="kpi-row" style="margin-top:8px"><button class="btn sm" data-tdx="retry">Try again</button></div>`;
      h += `</div>`;
    }
    const jobs = d.jobs || [];
    h += `<div class="kpi-card"><h4>${H((d.client && d.client.name) || 'TaxDome client')} · open jobs</h4><div class="kpi-sub" style="margin-bottom:6px">The checked job is the one this return moves at In prep, In review and Signed off${d.jobId ? '' : '. With none checked, Workpapers uses the only open job in a mapped pipeline, or the one with this tax year in its name'}.</div>`;
    h += jobs.length ? `<table class="kpi-tbl"><thead><tr><th></th><th>Job</th><th>Pipeline</th><th>Stage</th><th>Due</th></tr></thead><tbody>${jobs.map(j => `<tr><td><input type="radio" name="tdx-job" data-tdx-pick="${H(j.id)}" ${String(d.jobId) === j.id ? 'checked' : ''} ${d.canLink ? '' : 'disabled'} aria-label="This return's job: ${H(j.name)}"></td><td><b>${H(j.name)}</b></td><td>${H(j.pipeline)}</td><td>${H(j.stage)}</td><td>${day(j.due)}</td></tr>`).join('')}</tbody></table>`
      : '<div class="kpi-empty">No open TaxDome jobs for this client.</div>';
    if (d.jobId && d.canLink) h += `<div class="kpi-row" style="margin-top:6px"><button class="linkbtn" data-tdx="unpick">Let Workpapers choose</button></div>`;
    h += `</div>`;
    if (d.requirements && d.requirements.length) h += `<div class="kpi-card"><h4>What's keeping the job from moving on its own</h4><ul class="kpi-sub" style="margin:4px 0 0 18px;padding:0">${d.requirements.map(r => `<li>${H(r.label)} <span class="faint">(${H(r.bucket.replace(/_/g, ' '))})</span></li>`).join('')}</ul></div>`;
    return frame('TaxDome Job', h, `<button class="btn sm" data-tdx="refresh-job">Refresh</button>`);
  }

  function loadBoard(force) {
    if (!force && T.board && Date.now() - T.boardAt < 60000) return;
    T.boardAt = Date.now(); T.busy = true;
    api('/jobs' + (force ? '?refresh=1' : '')).then(j => { T.board = j; T.busy = false; draw(); }).catch(err => { T.board = { err: err.message, jobs: [] }; T.busy = false; draw(); });
  }
  function vBoard() {
    const d = T.board;
    if (!d) return frame('TaxDome Jobs', '<div class="kpi-empty">Reading TaxDome… the first read of the firm\'s jobs can take a minute.</div>');
    if (d.err) return frame('TaxDome Jobs', `<div class="banner warn"><span>${H(d.err)}</span></div>`);
    if (!d.configured) return frame('TaxDome Jobs', '<div class="kpi-card"><div class="kpi-empty">TaxDome isn\'t connected on this site yet.</div></div>');
    const q = T.q.toLowerCase();
    let jobs = d.jobs.filter(j => !q || (j.name + ' ' + j.client + ' ' + j.stage + ' ' + j.assignees.map(a => a.name).join(' ')).toLowerCase().includes(q));
    if (T.only === 'overdue') jobs = jobs.filter(j => j.overdue);
    if (T.only === 'week') { const wk = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10); jobs = jobs.filter(j => j.due && j.due <= wk); }
    jobs.sort((a, b) => (b.overdue - a.overdue) || String(a.due || '9999').localeCompare(String(b.due || '9999')));
    const byStage = {};
    d.jobs.forEach(j => { const k = (j.pipeline ? j.pipeline + ' · ' : '') + (j.stage || 'No stage'); byStage[k] = byStage[k] || { n: 0, late: 0 }; byStage[k].n++; if (j.overdue) byStage[k].late++; });
    const over = d.jobs.filter(j => j.overdue).length;
    let h = `<div class="kpi-sub" style="margin-bottom:8px">${d.all ? 'Every open TaxDome job in the firm.' : 'Open TaxDome jobs assigned to you.'} Read ${day(d.at)} ${d.at ? new Date(d.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : ''}; refreshed every few minutes.</div>`;
    h += `<div class="kpi-grid"><div class="kpi-card kpi-tile"><h4>Open jobs</h4><div class="kpi-big">${d.jobs.length}</div></div><div class="kpi-card kpi-tile"><h4>Overdue</h4><div class="kpi-big"${over ? ' style="color:var(--neg)"' : ''}>${over}</div><div class="kpi-sub">Past their TaxDome due date</div></div></div>`;
    h += `<div class="kpi-card"><h4>By stage</h4><table class="kpi-tbl"><tbody>${Object.entries(byStage).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `<tr><td>${H(k)}</td><td style="text-align:right"><b>${v.n}</b>${v.late ? ` <span class="pill red">${v.late} overdue</span>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
    h += `<div class="kpi-card"><div class="kpi-row" style="justify-content:space-between;margin-bottom:8px"><input type="text" id="tdx-q" value="${H(T.q)}" placeholder="Search jobs, clients, stages or people" style="flex:1;min-width:220px;max-width:420px">
      <div class="kpi-row">${[['all', 'All'], ['overdue', 'Overdue'], ['week', 'Due this week']].map(([k, l]) => `<button class="btn sm${T.only === k ? ' primary' : ''}" data-tdx="only" data-v="${k}">${l}</button>`).join('')}</div></div>
      ${jobs.length ? `<div style="overflow-x:auto"><table class="kpi-tbl"><thead><tr><th>Client</th><th>Job</th><th>Stage</th><th>Due</th><th>Assigned</th><th>Workpaper</th></tr></thead><tbody>${jobs.slice(0, 400).map(j => `<tr>
        <td><b>${H(j.client || '–')}</b></td><td>${H(j.name)}</td><td>${H(j.stage)}<div class="kpi-sub">${H(j.pipeline)}</div></td>
        <td style="white-space:nowrap">${day(j.due)}${j.overdue ? ' <span class="pill red">Overdue</span>' : ''}</td>
        <td>${H(j.assignees.map(a => a.name).join(', ') || '–')}</td>
        <td>${j.workpapers.length ? j.workpapers.slice(0, 2).map(w => `<span class="pill grey">${H(w.year)} · ${H(w.status || 'Not started')}</span>`).join(' ') : '<span class="kpi-sub">Not linked</span>'}</td></tr>`).join('')}</tbody></table></div>${jobs.length > 400 ? `<div class="kpi-sub">Showing the first 400 of ${jobs.length}. Search to narrow it.</div>` : ''}`
      : '<div class="kpi-empty">No jobs match.</div>'}</div>`;
    return frame('TaxDome Jobs', h, `<button class="btn sm" data-tdx="refresh-board">${T.busy ? 'Reading…' : 'Refresh'}</button>`);
  }

  /* ---------- clicks ---------- */
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-tdx]'); if (!b) return;
    const a = b.dataset.tdx, id = T.ov && T.ov.id;
    const after = msg => () => { if (msg) say(msg); loadJob(id, true, true); };
    const fail = err => { say(err.message); loadJob(id, true, true); };
    if (a === 'close') { T.ov = null; draw(); return; }
    if (a === 'refresh-job') { loadJob(id, true, true); return; }
    if (a === 'refresh-board') { loadBoard(true); draw(); return; }
    if (a === 'only') { T.only = b.dataset.v; draw(); return; }
    if (a === 'approve') { b.disabled = true; api('/approve', { wpId: id }).then(after('Moved in TaxDome'), fail); return; }
    if (a === 'skip') { api('/skip', { wpId: id }).then(after('Skipped'), fail); return; }
    if (a === 'retry') { api('/retry', { wpId: id }).then(after(''), fail); return; }
    if (a === 'unpick') { api('/link-job', { wpId: id, jobId: null }).then(after('Workpapers will choose the job'), fail); return; }
  });
  document.addEventListener('change', e => {
    const r = e.target.closest && e.target.closest('[data-tdx-pick]'); if (!r || !T.ov) return;
    api('/link-job', { wpId: T.ov.id, jobId: r.dataset.tdxPick }).then(() => { say('This return now moves that job'); loadJob(T.ov.id, true, true); }, err => { say(err.message); loadJob(T.ov.id, true, true); });
  });
  document.addEventListener('input', e => { if (e.target && e.target.id === 'tdx-q') { T.q = e.target.value; const pos = e.target.selectionStart; draw(); const i = document.getElementById('tdx-q'); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch (x) { /* */ } } } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && T.ov) { T.ov = null; draw(); } });

  window.TDX = Object.freeze({ nav, act, _state: T });
  rer();
})();
