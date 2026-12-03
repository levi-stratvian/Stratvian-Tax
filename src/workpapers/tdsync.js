'use strict';
/* TaxDome inside Workpapers.

   - The read bridge: Workpapers' existing TaxDome panels (checklist request list, TaxDome files,
     Link TaxDome, the communications sweep) call TaxDome tools by name; this answers them from
     the server's TaxDome key. Per-client reads need a workpaper linked to that TaxDome client
     that the person can see, so return groups still decide who sees what.
   - Job moves: an owner maps each TaxDome pipeline's stages to the Workpapers milestones
     (In prep, In review, Signed off) in Admin. When a workpaper reaches a milestone, its client's
     TaxDome job moves to that stage. A move TaxDome wants approved (stage automations that email
     or invoice the client, or unfinished requirements) waits on the workpaper for a manager.
   - The job board and per-workpaper job card read from here too.
   Records: tdSettings/main (the stage map), tdMoves/{wpId} (the last move and its state). */
const express = require('express');
const { requireCsrf, atLeast } = require('../auth');
const { DbError } = require('./query');
const { readConfirmation, approvals, TdError } = require('../taxdome');

const MILESTONES = [
  { k: 'prep', l: 'In prep', test: s => /prep/i.test(s) && !/review/i.test(s) },
  { k: 'review', l: 'In review', test: s => /review/i.test(s) },
  { k: 'signed', l: 'Signed off', test: s => /signed|filed|deliver/i.test(s) },
];
const milestoneOf = s => (MILESTONES.find(m => m.test(String(s || ''))) || {}).k || null;
const ID = /^[A-Za-z0-9_-]{1,80}$/;

function makeTdSync({ store, access, taxdome, clock }) {
  const now = () => (clock ? clock() : new Date().toISOString());
  const td = taxdome;
  const on = () => !!(td && td.configured);
  const bad = (m, code = 'invalid_argument', status = 400) => new DbError(code, m, status);
  const denied = m => new DbError('not_granted', m, 403);
  const settings = async () => (await store.getDoc('tdSettings/main')) || { stageMap: {} };

  async function visibleWps(user) {
    const ws = await store.listColl('workpapers');
    return ws.filter(d => access.visible(user, 'workpapers/' + d.id, d.data));
  }
  async function canSeeClient(user, clientId) {
    if (atLeast(user, 'Owner')) return true;
    return (await visibleWps(user)).some(d => d.data.taxdome && String(d.data.taxdome.clientId) === String(clientId));
  }

  /* ---------- the read bridge ---------- */
  const CLIENT_SCOPED = new Set(['v4_contact_links_list', 'v4_client_notes_list', 'v4_jobs_list', 'v4_tasks_list', 'v4_directories_list', 'v4_documents_list',
    'v4_document_checklists_list', 'v4_organizers_list', 'v4_tax_returns_list', 'v4_contacts_list']);
  const OPEN = new Set(['v4_clients_list', 'v4_pipelines_list', 'v4_pipeline_stages_list', 'v4_job_statuses_list', 'v4_me_show']);
  const BY_ID = new Set(['v4_clients_get', 'v4_contacts_get', 'v4_tasks_list_notes', 'v4_tasks_get', 'v4_jobs_get', 'v4_jobs_list_unfinished_requirements',
    'v4_document_checklist_items_list', 'v4_documents_get', 'v4_job_assignments_list', 'v4_firm_members_list', 'v4_employees_list']);
  async function bridge(user, tool, input) {
    input = input && typeof input === 'object' ? input : {};
    if (!on()) throw new TdError('server_not_connected', 'TaxDome isn\'t connected to Workpapers on this site yet.');
    if (OPEN.has(tool)) {
      if (tool === 'v4_clients_list') { // names only, for linking a workpaper to its TaxDome client
        const r = await td.callTool(tool, Object.assign({}, input, { limit: Math.min(50, Number(input.limit) || 50) }));
        return { data: ((r && r.data) || []).map(c => ({ id: c.id, account_name: c.account_name || c.name || '', account_type: c.account_type || null })), meta: { next_cursor: null } };
      }
      return td.callTool(tool, input);
    }
    if (CLIENT_SCOPED.has(tool)) {
      const f = input.filter && input.filter.client_id;
      const cid = f && (typeof f === 'object' ? f.eq : f);
      if (!cid) throw new TdError('tool_error', 'TaxDome reads here are one client at a time.');
      if (!(await canSeeClient(user, cid))) throw new TdError('not_granted', 'That TaxDome client isn\'t linked to a workpaper you can see.');
      return td.callTool(tool, input);
    }
    if (BY_ID.has(tool)) {
      if (!atLeast(user, 'Preparer')) throw new TdError('not_granted', 'Your role can\'t read that from TaxDome.');
      return td.callTool(tool, input);
    }
    throw new TdError('tool_error', 'That TaxDome action isn\'t available here.');
  }

  /* ---------- job moves ---------- */
  async function pickJob(w, milestone, map) {
    const cid = w.taxdome && w.taxdome.clientId;
    if (!cid) return { state: 'no_link', note: 'This workpaper isn\'t linked to a TaxDome client yet.' };
    if (w.taxdome.jobId) {
      const jobs = await td.clientJobs(cid);
      const j = jobs.find(x => x.id === String(w.taxdome.jobId));
      if (j) return { job: j };
    }
    const jobs = (await td.clientJobs(cid)).filter(j => map[j.pipelineId] && map[j.pipelineId][milestone]);
    const yr = String(w.taxYear || '');
    const byYear = jobs.filter(j => yr && j.name.includes(yr));
    const pick = byYear.length === 1 ? byYear[0] : jobs.length === 1 ? jobs[0] : null;
    if (!pick) return { state: 'pick_job', note: jobs.length ? 'This client has more than one open TaxDome job in a mapped pipeline. Pick the one for this return.' : 'No open TaxDome job for this client in a pipeline mapped in Admin.', options: jobs };
    return { job: pick };
  }
  async function record(wpId, rec) {
    await store.setDoc('tdMoves/' + wpId, Object.assign({ wpId, at: now() }, rec));
    return rec;
  }
  async function moveFor(wpId, milestone, by) {
    if (!on()) return null;
    const w = await store.getDoc('workpapers/' + wpId);
    if (!w || w.sample) return null;
    const { stageMap = {} } = await settings();
    if (!Object.values(stageMap).some(m => m && m[milestone])) return null; // nothing mapped for this milestone
    const p = await pickJob(w, milestone, stageMap);
    const base = { milestone, milestoneL: (MILESTONES.find(m => m.k === milestone) || {}).l, by: by || null };
    if (!p.job) return record(wpId, Object.assign(base, { state: p.state, note: p.note, options: (p.options || []).map(j => ({ id: j.id, name: j.name, stage: j.stage, pipeline: j.pipeline })) }));
    const job = p.job, target = stageMap[job.pipelineId] && stageMap[job.pipelineId][milestone];
    if (!target) return record(wpId, Object.assign(base, { state: 'not_mapped', jobId: job.id, jobName: job.name, note: 'The ' + job.pipeline + ' pipeline has no stage mapped for ' + base.milestoneL + ' in Admin.' }));
    if (job.stageId === String(target)) return record(wpId, Object.assign(base, { state: 'moved', jobId: job.id, jobName: job.name, stageId: String(target), note: 'Already at that stage.' }));
    try {
      await td.moveJob(job.id, target, { intent: 'Stratvian Workpapers: the ' + (w.taxYear || '') + ' return reached ' + base.milestoneL + '.', idempotencyKey: 'wp-' + wpId + '-' + milestone + '-' + target });
      return record(wpId, Object.assign(base, { state: 'moved', jobId: job.id, jobName: job.name, fromStage: job.stage, stageId: String(target) }));
    } catch (e) {
      if (e.code === 'need_confirmation') {
        const conf = readConfirmation(e.details);
        return record(wpId, Object.assign(base, { state: 'needs_approval', jobId: job.id, jobName: job.name, fromStage: job.stage, stageId: String(target), confirm: conf, raw: JSON.stringify(e.details || {}).slice(0, 20000) }));
      }
      return record(wpId, Object.assign(base, { state: 'error', jobId: job.id, jobName: job.name, stageId: String(target), note: e.message }));
    }
  }
  /** Called after every Workpapers write: a status change to a milestone queues the move. */
  function onWrite(user, op, path, before, after) {
    try {
      const s = path.split('/');
      if (!on() || s[0] !== 'workpapers' || s.length !== 2 || !after) return Promise.resolve();
      const was = milestoneOf(before && before.status), is = milestoneOf(after.status);
      if (!is || was === is) return Promise.resolve();
      // In the background: a slow TaxDome never holds up saving the workpaper.
      setImmediate(() => moveFor(s[1], is, user && user.id).catch(e => console.error('taxdome move:', e && e.message)));
    } catch (e) { console.error('taxdome onWrite:', e && e.message); }
    return Promise.resolve();
  }

  /* ---------- routes ---------- */
  const router = express.Router();
  const wrap = fn => async (req, res) => {
    try { res.json(await fn(req, req.body || {})); }
    catch (e) {
      if (e instanceof TdError) return res.status(e.status && e.status < 500 && e.status !== 422 ? e.status : e.code === 'server_not_connected' ? 503 : 400).json({ code: e.code, message: e.message });
      if (e instanceof DbError) return res.status(e.status || 400).json({ code: e.code, message: e.message });
      console.error('taxdome route:', e && e.stack || e);
      res.status(500).json({ code: 'internal', message: 'Something went wrong talking to TaxDome.' });
    }
  };
  async function wpFor(user, id) {
    if (!ID.test(String(id || ''))) throw bad('Which workpaper?');
    const w = await store.getDoc('workpapers/' + id);
    if (!w || !access.visible(user, 'workpapers/' + id, w)) throw denied('You can\'t see that workpaper.');
    return w;
  }

  router.get('/api/taxdome/status', wrap(async () => ({ configured: on() })));

  // One workpaper's TaxDome job: the open jobs, which one moves, and the last move.
  router.get('/api/taxdome/job', wrap(async req => {
    const w = await wpFor(req.user, req.query.wpId);
    const mv = await store.getDoc('tdMoves/' + req.query.wpId);
    const out = { configured: on(), linked: !!(w.taxdome && w.taxdome.clientId), client: w.taxdome ? { id: w.taxdome.clientId, name: w.taxdome.name || '' } : null, jobId: (w.taxdome && w.taxdome.jobId) || null,
      move: mv ? Object.assign({}, mv, { raw: undefined }) : null, canApprove: atLeast(req.user, 'Admin'), canLink: atLeast(req.user, 'Preparer') };
    if (!on() || !out.linked) return out;
    out.jobs = await td.clientJobs(w.taxdome.clientId);
    out.origin = td.origin;
    const j = out.jobs.find(x => x.id === String(out.jobId)) || (out.jobs.length === 1 ? out.jobs[0] : null);
    if (j && req.query.requirements === '1') {
      try { const r = await td.get('/jobs/' + encodeURIComponent(j.id) + '/unfinished_requirements', {}, 60); out.requirements = readConfirmation(r).requirements; } catch (e) { out.requirementsErr = e.message; }
    }
    return out;
  }));
  router.post('/api/taxdome/link-job', requireCsrf, wrap(async (req, b) => {
    if (!atLeast(req.user, 'Preparer')) throw denied('Your role can view Workpapers but not change it.');
    const w = await wpFor(req.user, b.wpId);
    if (!(w.taxdome && w.taxdome.clientId)) throw bad('Link the TaxDome client first.');
    const jobs = await td.clientJobs(w.taxdome.clientId);
    const jobId = b.jobId ? String(b.jobId) : null;
    if (jobId && !jobs.some(j => j.id === jobId)) throw bad('That job isn\'t one of this client\'s open TaxDome jobs.');
    await store.updateDoc('workpapers/' + b.wpId, { taxdome: Object.assign({}, w.taxdome, { jobId }) });
    // A move that was waiting for a job choice runs now.
    const mv = await store.getDoc('tdMoves/' + b.wpId);
    if (jobId && mv && mv.state === 'pick_job') await moveFor(b.wpId, mv.milestone, req.user.id);
    return { ok: true };
  }));
  // A manager approves a waiting move: the stage's automations run and unfinished items are set aside.
  router.post('/api/taxdome/approve', requireCsrf, wrap(async (req, b) => {
    if (!atLeast(req.user, 'Admin')) throw denied('A reviewer or manager approves TaxDome moves.');
    await wpFor(req.user, b.wpId);
    const mv = await store.getDoc('tdMoves/' + b.wpId);
    if (!mv || mv.state !== 'needs_approval') throw bad('Nothing is waiting to move.', 'failed_precondition', 409);
    try {
      await td.moveJob(mv.jobId, mv.stageId, { confirmations: approvals(mv.confirm), intent: 'Approved in Stratvian Workpapers by ' + req.user.id + '.', idempotencyKey: 'wp-' + b.wpId + '-approve-' + mv.stageId + '-' + String(mv.at).replace(/\W/g, '') });
    } catch (e) {
      if (e.code === 'need_confirmation') { // TaxDome now lists something new: show it again
        await record(b.wpId, Object.assign({}, mv, { confirm: readConfirmation(e.details), note: 'TaxDome listed something new. Look again before approving.' }));
        throw bad('TaxDome listed something new since this was shown. Look again before approving.', 'failed_precondition', 409);
      }
      throw e;
    }
    await record(b.wpId, Object.assign({}, mv, { state: 'moved', approvedBy: req.user.id, approvedAt: now(), raw: null }));
    return { ok: true };
  }));
  router.post('/api/taxdome/skip', requireCsrf, wrap(async (req, b) => {
    if (!atLeast(req.user, 'Admin')) throw denied('A reviewer or manager decides this.');
    await wpFor(req.user, b.wpId);
    const mv = await store.getDoc('tdMoves/' + b.wpId);
    if (!mv) throw bad('Nothing is waiting.', 'failed_precondition', 409);
    await record(b.wpId, Object.assign({}, mv, { state: 'skipped', skippedBy: req.user.id, raw: null }));
    return { ok: true };
  }));
  router.post('/api/taxdome/retry', requireCsrf, wrap(async (req, b) => {
    if (!atLeast(req.user, 'Preparer')) throw denied('Your role can view Workpapers but not change it.');
    const w = await wpFor(req.user, b.wpId);
    const ms = milestoneOf(w.status);
    if (!ms) throw bad('This workpaper isn\'t at a mapped milestone yet.');
    return (await moveFor(b.wpId, ms, req.user.id)) || { state: 'not_mapped' };
  }));

  // The job board: open TaxDome jobs. Managers and owners see the firm; everyone else their own.
  router.get('/api/taxdome/jobs', wrap(async req => {
    if (!on() || !require('../taxdome').jobsOn()) return { configured: false, off: true, jobs: [] };
    const snap = await td.openJobs(req.query.refresh === '1');
    const wps = await visibleWps(req.user);
    const linked = {};
    wps.forEach(d => { if (d.data.taxdome && d.data.taxdome.clientId) (linked[String(d.data.taxdome.clientId)] = linked[String(d.data.taxdome.clientId)] || []).push({ id: d.id, year: d.data.taxYear, status: d.data.status || '' }); });
    const all = atLeast(req.user, 'Admin');
    const me = String(req.user.email || req.user.id).toLowerCase();
    const jobs = snap.jobs.filter(j => all || j.assignees.some(a => a.email === me))
      .map(j => Object.assign({}, j, { workpapers: (linked[j.clientId] || []).sort((a, c) => Number(c.year) - Number(a.year)) }));
    return { configured: true, at: snap.at, all, origin: td.origin, jobs };
  }));

  return { router, bridge, onWrite, moveFor, settings, milestoneOf, MILESTONES };
}

module.exports = { makeTdSync, MILESTONES, milestoneOf };
