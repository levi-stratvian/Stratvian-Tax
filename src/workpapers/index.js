'use strict';
/* Workpapers, hosted with the planner on the same Cloud Run service and the same Google
   sign-in. The page is the Workpapers app as it ran on claude.ai, with a small runtime
   (web/runtime.js) standing in for the claude.ai pieces it used:

     claude.ai database   ->  Firestore, through /workpapers/api/db
     claude.ai Claude     ->  the Claude API, through /workpapers/api/sample
     Google Drive         ->  the 09_TAX VAULT shared drive, through /workpapers/api/mcp
     who is signed in     ->  the planner's Google sign-in and Google Groups roles

   web/page.html is made from the Workpapers source by scripts/build-workpapers-page.js. */
const fs = require('fs');
const path = require('path');
const express = require('express');
const { requireUser, requireApp, requireCsrf, csrfFor, atLeast, canSeeGroup, cleanGroup, HttpError } = require('../auth');
const { config } = require('../config');
const { getStore, groupFromData } = require('./store');
const { makeAccess } = require('./access');
const { makeHub } = require('./hub');
const { makeDbRouter, sendErr } = require('./db');
const { makeSampleRouter, callClaudeApi, limits } = require('./sample');
const { makeTdSync } = require('./tdsync');
const { TdError } = require('../taxdome');
const { makeDrive, ToolError } = require('./drive');
const { DbError } = require('./query');
const { makeKpi } = require('./kpi');

const WEB = path.join(__dirname, 'web');
const DRIVE = 'Google Drive';

function defaultTakeSlot(perHour) {
  return async email => {
    const { refs, getDb } = require('../store');
    return getDb().runTransaction(async tx => {
      const ref = refs.rateLimit(email);
      const snap = await tx.get(ref);
      const now = Date.now();
      const recent = (snap.exists ? snap.get('wpSamples') || [] : []).filter(t => t > now - 3600 * 1000);
      if (recent.length >= perHour) return false;
      recent.push(now);
      tx.set(ref, { wpSamples: recent }, { merge: true });
      return true;
    });
  };
}

/* ---------- Send to Planner ---------- */
const FS_CODE = [[/jointly/i, 'MFJ'], [/separately/i, 'MFS'], [/head of household/i, 'HOH'], [/surviving|widow/i, 'QSS'], [/single/i, 'S']];
function entityType(fs) {
  fs = String(fs || '');
  if (/1120-?S/i.test(fs)) return 's_corp';
  if (/1065/.test(fs)) return 'partnership';
  if (/1120/.test(fs)) return 'c_corp';
  if (/1041|990/.test(fs)) return null;
  return 'individual';
}
const LINE = /^[A-Za-z0-9]{1,5}$/;
function cleanNums(o, max = 60) {
  const out = {};
  if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
  for (const k of Object.keys(o).slice(0, max)) {
    const v = o[k];
    if (!LINE.test(k) || typeof v !== 'number' || !isFinite(v) || Math.abs(v) > 1e11) continue;
    out[k] = Math.round(v);
  }
  return out;
}
const num = v => (typeof v === 'number' && isFinite(v) && Math.abs(v) <= 1e11 ? Math.round(v) : undefined);
function plannerPayload(id, w, so, body) {
  const type = entityType(w.filingStatus);
  if (!type) throw new DbError('invalid_argument', 'The planner takes individual, S corporation, partnership and C corporation returns, not trust, estate or nonprofit returns.');
  const states = [...new Set([].concat(w.returnsCy || []).map(r => String((r && r.code) || r || '').toUpperCase()).filter(c => /^[A-Z]{2}$/.test(c)))];
  const name = type === 'individual'
    ? (w.lastName ? w.lastName + (w.firstName ? ', ' + w.firstName : '') : String(w.client || ''))
    : String(w.businessName || w.client || '');
  const client = { name: name.slice(0, 120), type, taxYear: Number(w.taxYear), states };
  if (w.plannerClientId) client.externalId = String(w.plannerClientId).slice(0, 80);
  const payload = {
    schema: 'stratvian.baseline.v1',
    source: { app: 'Stratvian Workpapers', workpaperId: id, version: String(so.at), signedOffAt: String(so.at), signedOffBy: 'reviewer' },
    client,
    returnGroup: groupFromData(w),
  };
  if (w.sample) payload.source.sample = true;
  if (type === 'individual') {
    const f = (FS_CODE.find(([re]) => re.test(String(w.filingStatus || ''))) || [])[1];
    if (!f) throw new DbError('invalid_argument', 'Set the filing status on this workpaper before sending it to the planner.');
    client.filingStatus = f;
    const I = body.individual || {};
    const f1040 = cleanNums(I.f1040), schedule1 = cleanNums(I.schedule1, 30);
    if (f1040['11'] === undefined || f1040['24'] === undefined) throw new DbError('invalid_argument', 'AGI (line 11) and total tax (line 24) are needed to send this return to the planner.');
    payload.individual = { f1040, schedule1 };
    const stTax = Array.isArray(I.states) ? I.states : [];
    payload.individual.states = states.map(code => {
      const x = stTax.find(s => s && String(s.code || '').toUpperCase() === code) || {};
      const o = { code };
      ['taxableIncome', 'tax', 'payments'].forEach(k => { const v = num(x[k]); if (v !== undefined) o[k] = v; });
      return o;
    });
  } else {
    const B = body.business || {};
    const form = type === 's_corp' ? '1120-S' : type === 'partnership' ? '1065' : '1120';
    const scheduleK = cleanNums(B.scheduleK), page1 = cleanNums(B.page1);
    if (scheduleK['1'] === undefined && page1[type === 'c_corp' ? '30' : type === 'partnership' ? '23' : '22'] === undefined) {
      throw new DbError('invalid_argument', type === 'c_corp' ? 'Taxable income (page 1 line 30) is needed to send this return to the planner.' : 'Ordinary business income is needed to send this return to the planner.');
    }
    if (scheduleK['1'] === undefined && type !== 'c_corp') scheduleK['1'] = page1[type === 'partnership' ? '23' : '22'];
    payload.business = { form, page1, scheduleK };
    ['officerComp', 'distributions', 'entityTax'].forEach(k => { const v = num(B[k]); if (v !== undefined) payload.business[k] = v; });
  }
  return payload;
}

function createWorkpapers(opts = {}) {
  const store = opts.store || getStore();
  const access = makeAccess(store);
  const hub = opts.hub || makeHub(store);
  const drive = opts.drive || makeDrive();
  const perHour = Number(process.env.WP_SAMPLE_PER_HOUR) || 300;
  const takeSlot = opts.takeSlot || defaultTakeSlot(perHour);
  const callClaude = opts.callClaude || callClaudeApi;
  const streamSeconds = opts.streamSeconds || Number(process.env.WP_STREAM_SECONDS) || 280;

  const router = express.Router();
  const pageFile = path.join(WEB, 'page.html');
  let pageCache = null;
  const page = () => {
    if (!pageCache || opts.noCache) pageCache = fs.existsSync(pageFile) ? fs.readFileSync(pageFile, 'utf8') : null;
    return pageCache;
  };
  const json = v => JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

  router.get(['/workpapers', '/workpapers/'], requireUser({ html: true }), requireApp('workpapers', { html: true }), (req, res) => {
    const html = page();
    if (!html) return res.status(503).type('text').send('Workpapers has not been built yet. Run: node scripts/build-workpapers-page.js');
    const boot = {
      user: req.user,
      csrf: csrfFor(req.user.email),
      roots: drive.rootsFor(req.user),
      limits: limits(),
      sampleOn: !!(config.anthropicKey || (opts.callClaude && opts.callClaude.isFake)),
      plannerUrl: '/',
      taxdome: !!(opts.taxdome && opts.taxdome.configured),
    };
    res.set('Cache-Control', 'no-store');
    res.set('Content-Security-Policy', "frame-ancestors 'none'");
    // Shared files get the build in their address, so a new deploy is never hidden by a cached copy.
    const v = encodeURIComponent(config.buildId || '');
    res.type('html').send(html.replace('<!--WP_BOOT-->', '<script>window.WP_BOOT = ' + json(boot) + ';</script>')
      .replace('src="/apps-menu.js"', 'src="/apps-menu.js?v=' + v + '"').replace('href="/stratvian-theme.css"', 'href="/stratvian-theme.css?v=' + v + '"'));
  });
  router.get('/workpapers/runtime.js', (req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.type('application/javascript').sendFile(path.join(WEB, 'runtime.js'));
  });
  // Staff scoring screens, and the scoring rules the page shares with the server.
  router.get('/workpapers/kpi.js', (req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.type('application/javascript').sendFile(path.join(WEB, 'kpi.js'));
  });
  router.get('/workpapers/taxdome.js', (req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.type('application/javascript').sendFile(path.join(WEB, 'taxdome.js'));
  });
  router.get('/workpapers/kpi-rules.js', (req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.type('application/javascript').sendFile(path.join(__dirname, 'kpi', 'rules.js'));
  });

  router.use('/workpapers/api', requireUser(), requireApp('workpapers'));
  router.use('/workpapers/api/mcp/upload', express.raw({ type: 'application/octet-stream', limit: '32mb' }));
  router.use('/workpapers/api', express.json({ limit: '32mb' }));

  router.get('/workpapers/api/session', (req, res) => res.json({ user: req.user, csrf: csrfFor(req.user.email) }));
  const kpi = makeKpi({ store, access, callClaude, clock: opts.clock, taxdome: opts.taxdome });
  // TaxDome: the read bridge, job moves at Workpapers milestones, and the job board.
  const tdsync = makeTdSync({ store, access, taxdome: opts.taxdome, clock: opts.clock });
  const watchers = Object.assign({}, kpi, { onWrite: (...a) => Promise.all([kpi.onWrite(...a), tdsync.onWrite(...a)]) });
  router.use('/workpapers', makeDbRouter({ store, access, hub, streamSeconds, kpi: watchers }));
  router.use('/workpapers', tdsync.router);
  router.use('/workpapers', kpi.router);
  router.use('/workpapers', makeSampleRouter({ takeSlot, callClaude }));

  // Connector calls: Google Drive, and TaxDome reads through the server's TaxDome key. The rest answer "not connected".
  async function runTool(req, res, server, tool, input, file) {
    try {
      if (server === 'Taxdome') {
        try { return res.json({ payload: await tdsync.bridge(req.user, tool, input || {}) }); }
        catch (e) { if (e instanceof TdError) throw new ToolError(e.code, e.message); throw e; }
      }
      if (server !== DRIVE) throw new ToolError('server_not_connected', server + ' isn\'t connected to Workpapers on this site yet.');
      const fn = Object.prototype.hasOwnProperty.call(drive.tools, tool) ? drive.tools[tool] : null;
      if (!fn) throw new ToolError('tool_error', 'That Google Drive action isn\'t available here.');
      if (['create_file', 'trash_file', 'update_file'].includes(tool) && !atLeast(req.user, 'Preparer')) throw new ToolError('not_granted', 'Your role can view Workpapers but not change files.');
      const payload = await fn(req.user, input || {}, file);
      res.json({ payload });
    } catch (e) {
      if (e instanceof ToolError) return res.status(e.code === 'server_unavailable' ? 503 : 400).json({ code: e.code, message: e.message });
      console.error('workpapers drive:', e && e.stack || e);
      res.status(503).json({ code: 'server_unavailable', message: 'Google Drive didn\'t answer.' });
    }
  }
  router.post('/workpapers/api/mcp/call', requireCsrf, (req, res) => {
    const b = req.body || {};
    runTool(req, res, String(b.server || ''), String(b.tool || ''), b.input);
  });
  // A file upload: the bytes are the body, the call itself is in the x-wp-call header.
  router.post('/workpapers/api/mcp/upload', requireCsrf, (req, res) => {
    let call = null;
    try { call = JSON.parse(Buffer.from(String(req.header('x-wp-call') || ''), 'base64url').toString('utf8')); } catch (e) { call = null; }
    if (!call || !Buffer.isBuffer(req.body)) return res.status(400).json({ code: 'bad_request', message: 'The upload was malformed.' });
    runTool(req, res, String(call.server || ''), String(call.tool || ''), call.input, { data: req.body, type: String(call.type || 'application/octet-stream'), name: String(call.name || '') });
  });

  // Moving a client to another return group: owners only. Moves the client's Drive folder
  // and updates every tax year of that client.
  router.post('/workpapers/api/move-group', requireCsrf, async (req, res) => {
    try {
      if (!atLeast(req.user, 'Owner')) throw new DbError('not_granted', 'Only an owner can move a client to another return group.', 403);
      const id = String((req.body && req.body.id) || '');
      const group = cleanGroup(req.body && req.body.group);
      if (!id || !group) throw new DbError('invalid_argument', 'Say which client and which group.');
      if (!canSeeGroup(req.user, group)) throw new DbError('not_granted', 'You don\'t have access to that return group.', 403);
      await access.checkRead(req.user, 'workpapers/' + id);
      const w = await store.getDoc('workpapers/' + id);
      if (!w) throw new DbError('not_found', 'That client year no longer exists.', 404);
      const all = await store.listColl('workpapers');
      // Every year of the same client: same Drive folder, or the same client name (the page's clientKey).
      const key = d => String(d.businessName || (d.lastName ? d.lastName + (d.firstName ? ', ' + d.firstName : '') : d.client || '')).toLowerCase();
      const k0 = key(w);
      const years = all.filter(d => d.id === id || (w.driveClientFolderId && d.data.driveClientFolderId === w.driveClientFolderId) || (k0 && key(d.data) === k0));
      for (const y of years) if (!canSeeGroup(req.user, groupFromData(y.data))) throw new DbError('not_granted', 'One of this client\'s years is in a group you can\'t see.', 403);
      let note = '';
      if (w.driveClientFolderId) {
        try { await drive.moveFolder(req.user, w.driveClientFolderId, group); }
        catch (e) { note = 'The Google Drive folder could not be moved (' + (e.message || 'error') + '). Move it in Drive by hand.'; }
      }
      const rootId = drive.roots[group];
      for (const y of years) {
        const patch = { returnGroup: group };
        if (y.data.driveClientFolderId && !note) patch.driveRootId = rootId;
        const next = await store.updateDoc('workpapers/' + y.id, patch);
        access.note(y.id, next);
      }
      res.json({ ok: true, moved: years.map(y => y.id), note });
    } catch (e) { sendErr(res, e); }
  });

  // Send to Planner: the reviewer-signed-off figures go into the planner's Baseline Imports
  // queue as a stratvian.baseline.v1 return. The server, not the page, says who the client is,
  // which year, which group and that the reviewer signed off; the page sends only the figures.
  // It always lands as Pending review, and the version is the sign-off time, so sending the
  // same sign-off twice is refused as a duplicate.
  const receive = opts.receiveBaseline || ((u, p) => require('../routes/imports').receiveBaseline(u, p));
  router.post('/workpapers/api/send-to-planner', requireCsrf, async (req, res) => {
    try {
      if (!atLeast(req.user, 'Preparer')) throw new DbError('not_granted', 'Viewers can\'t send returns to the planner.', 403);
      const id = String((req.body && req.body.id) || '');
      if (!/^[A-Za-z0-9_.-]{1,200}$/.test(id)) throw new DbError('invalid_argument', 'Say which client year to send.');
      await access.checkRead(req.user, 'workpapers/' + id);
      const w = await store.getDoc('workpapers/' + id);
      if (!w) throw new DbError('not_found', 'That client year no longer exists.', 404);
      const so = await store.getDoc('data/reviewer/signoff/' + id);
      if (!so || !so.at) throw new DbError('failed_precondition', 'Only a return the reviewer has signed off can be sent to the planner.', 409);
      const payload = plannerPayload(id, w, so, req.body || {});
      let out;
      try { out = await receive(req.user, payload); }
      catch (e) {
        if (e instanceof HttpError) {
          const det = e.extra && e.extra.details; const extra = det ? ' ' + [].concat(det).slice(0, 4).join(' ') : '';
          throw new DbError(e.status === 403 ? 'not_granted' : 'invalid_argument', e.message + extra, e.status);
        }
        throw e;
      }
      if (!out.duplicate) {
        const next = await store.updateDoc('workpapers/' + id, { plannerImport: { id: out.id, at: new Date().toISOString(), by: req.user.email, version: so.at, matched: !!out.matched } });
        access.note(id, next);
      }
      res.status(out.duplicate ? 200 : 201).json(out);
    } catch (e) { sendErr(res, e); }
  });

  router.use('/workpapers/api', (req, res) => res.status(404).json({ code: 'not_found', message: 'Not found' }));
  router.use('/workpapers/api', (err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (err && err.type === 'entity.too.large') return res.status(413).json({ code: 'invalid_argument', message: 'That request is too large.' });
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ code: 'invalid_argument', message: 'Invalid request.' });
    if (err instanceof HttpError) return res.status(err.status).json({ code: err.status === 403 ? 'not_granted' : err.status === 401 ? 'session_expired' : 'invalid_argument', message: err.message });
    console.error('workpapers:', err && err.stack || err);
    res.status(500).json({ code: 'unavailable', message: 'Something went wrong on the server.' });
  });

  return { router, hub, store, access, drive, tdsync };
}

module.exports = { plannerPayload, createWorkpapers };
