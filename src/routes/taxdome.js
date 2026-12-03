'use strict';
/* TaxDome routes outside Workpapers: the Admin page's connection test and stage map, and the
   client search Tax Plans uses when a new client is created. The key stays on the server. */
const express = require('express');
const { requireCsrf, atLeast, HttpError } = require('../auth');
const { MILESTONES } = require('../workpapers/tdsync');

function makeTaxDomeRouter({ taxdome, wpStore }) {
  const router = express.Router();
  const td = taxdome;
  const wrap = fn => async (req, res, next) => {
    try { res.json(await fn(req, req.body || {})); }
    catch (e) {
      if (e && e.code && e.message && !(e instanceof HttpError)) return res.status(e.status && e.status < 500 && e.status !== 422 ? e.status : 400).json({ error: e.message, code: e.code });
      next(e);
    }
  };
  const needAdmin = u => { if (!atLeast(u, 'Admin')) throw new HttpError(403, 'Admin is for owners and admins.'); };

  router.get('/api/taxdome/status', wrap(async () => ({ configured: !!(td && td.configured) })));

  // Admin > TaxDome: is the key working, and who does it act as?
  router.get('/api/admin/taxdome', wrap(async req => {
    needAdmin(req.user);
    const out = { configured: !!(td && td.configured), subdomain: td ? td.subdomain : '', milestones: MILESTONES.map(m => ({ k: m.k, l: m.l })) };
    const s = (await wpStore.getDoc('tdSettings/main')) || {};
    out.stageMap = s.stageMap || {}; out.updatedAt = s.updatedAt || null; out.updatedBy = s.updatedBy || null;
    if (!out.configured) return out;
    try {
      const me = await td.get('/me', {}, 30);
      const m = (me && (me.data || me)) || {};
      out.me = { name: [m.first_name, m.last_name].filter(Boolean).join(' ') || m.name || '', email: m.email || '', firm: (m.firm && (m.firm.name || m.firm.title)) || m.firm_name || '' };
      out.ok = true;
    } catch (e) { out.ok = false; out.error = e.message; return out; }
    try { out.stages = await td.stages(); } catch (e) { out.stagesError = e.message; }
    return out;
  }));
  // Owners map each pipeline's stages to the Workpapers milestones.
  router.post('/api/admin/taxdome/stages', requireCsrf, wrap(async (req, b) => {
    if (!atLeast(req.user, 'Owner')) throw new HttpError(403, 'Only an owner maps TaxDome stages.');
    const map = {};
    const valid = new Set((await td.stages()).map(s => s.pipelineId + ':' + s.id));
    for (const [pid, ms] of Object.entries(b.stageMap || {})) {
      if (!/^[0-9A-Za-z_-]{1,40}$/.test(pid) || !ms || typeof ms !== 'object') continue;
      const row = {};
      for (const m of MILESTONES) {
        const sid = ms[m.k] ? String(ms[m.k]) : '';
        if (!sid) continue;
        if (!valid.has(pid + ':' + sid)) throw new HttpError(400, 'A stage doesn\'t belong to its pipeline. Reload Admin and try again.');
        row[m.k] = sid;
      }
      if (Object.keys(row).length) map[pid] = row;
    }
    await wpStore.setDoc('tdSettings/main', { stageMap: map, updatedAt: new Date().toISOString(), updatedBy: req.user.id });
    return { ok: true, stageMap: map };
  }));

  // Tax Plans: find the TaxDome client when creating a planner client, so the two match.
  router.get('/api/taxdome/clients', wrap(async req => {
    if (!atLeast(req.user, 'Preparer') || !(req.user.apps || []).includes('planner')) throw new HttpError(403, 'Your role can\'t add Tax Plans clients.');
    const q = String(req.query.q || '').trim().slice(0, 100);
    if (q.length < 2) return { clients: [] };
    const r = await td.callTool('v4_clients_list', { search: q, limit: 20 });
    return { clients: ((r && r.data) || []).map(c => ({ id: String(c.id), name: c.account_name || c.name || '', type: c.account_type || '' })) };
  }));

  return router;
}

module.exports = { makeTaxDomeRouter };
