'use strict';
/* Baseline imports (the review queue for returns sent from Workpapers).

   The browser still sees one list, {data:{imports, audit}, version}, as with imports.php,
   so the review screen works unchanged. Stored differently: one Firestore document per
   import, tagged with its return group. Someone only sees, and can only change, imports
   for return groups they're in, so a Stratvian or Employee return never shows up in a
   general preparer's queue.

   An import's return group is its client's group once it is matched or applied; before
   that, the "returnGroup" Workpapers sends with it ("general", "stratvian" or "employee"),
   or general when none is sent.

   POST /api/baseline-import takes one stratvian.baseline.v1 payload straight from
   Workpapers (the endpoint the PHP site never had). It runs the same PII and format checks
   as the review screen, refuses duplicates (same workpaperId and version), matches on
   externalId only, and always lands as Pending review. Nothing touches a baseline until a
   person applies it. */
const crypto = require('crypto');
const express = require('express');
const { refs, pack, unpack, getDb } = require('../store');
const { requireCsrf, atLeast, canSeeGroup, cleanGroup, HttpError } = require('../auth');
const { impPiiScan, impValidate } = require('../importCheck');

const router = express.Router();
const IMP_MAX_BYTES = 256 * 1024;
const QUEUE_MAX_BYTES = 8 * 1024 * 1024;
const AUDIT_MAX = 1000;

function hashOf(rec) { return crypto.createHash('sha256').update(JSON.stringify(rec)).digest('hex'); }
function decode(doc) { const d = doc.get('d'); return d ? unpack([d]) : null; }

function importClientId(rec) { return (rec && rec.target && rec.target.clientId) || (rec && rec.matchedClientId) || null; }

function groupOf(rec, clientGroups, existingGroup) {
  const cid = importClientId(rec);
  if (cid && clientGroups.has(cid)) return clientGroups.get(cid);
  return cleanGroup(rec && rec.returnGroup) || cleanGroup(rec && rec.payload && rec.payload.returnGroup) || existingGroup || 'general';
}

function readAudit(metaSnap) {
  const a = metaSnap.exists ? metaSnap.get('audit') : null;
  return a ? (unpack([a]) || []) : [];
}

async function visibleImports(user) {
  const [metaSnap, impSnap] = await Promise.all([refs.importsMeta().get(), refs.imports().get()]);
  const imports = [];
  const hiddenIds = new Set();
  impSnap.forEach(doc => {
    if (!canSeeGroup(user, doc.get('group'))) { hiddenIds.add(doc.id); return; }
    const rec = decode(doc);
    if (rec) imports.push(rec);
  });
  imports.sort((a, b) => String(b.receivedAt || '').localeCompare(String(a.receivedAt || '')));
  const audit = readAudit(metaSnap).filter(e => !e.importId || !hiddenIds.has(e.importId)).slice(0, 300);
  return { data: { imports, audit }, version: metaSnap.exists ? (metaSnap.get('version') || 0) : 0 };
}

async function clientGroupsFor(tx, ids) {
  const map = new Map();
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return map;
  const snaps = await tx.getAll(...list.map(id => refs.client(id)));
  snaps.forEach(s => { if (s.exists) map.set(s.id, s.get('group') || 'general'); });
  return map;
}

router.get(['/api/imports', '/api/imports.php'], async (req, res, next) => {
  try { res.json(await visibleImports(req.user)); } catch (e) { next(e); }
});

router.post(['/api/imports', '/api/imports.php'], requireCsrf, async (req, res, next) => {
  try {
    const u = req.user;
    if (!atLeast(u, 'Preparer')) throw new HttpError(403, 'Viewers can\'t change baseline imports.');
    if (Number(req.get('content-length') || 0) > QUEUE_MAX_BYTES) {
      throw new HttpError(413, 'The imports list is too large to save. Reject or clear some old imports first.');
    }
    const p = req.body || {};
    const data = p.data;
    if (!data || !Array.isArray(data.imports) || !Array.isArray(data.audit)) {
      throw new HttpError(400, 'The imports list must have "imports" and "audit" arrays.');
    }
    const baseVersion = p.baseVersion === null || p.baseVersion === undefined ? null : Number(p.baseVersion);

    const out = await getDb().runTransaction(async tx => {
      const metaRef = refs.importsMeta();
      const metaSnap = await tx.get(metaRef);
      const current = metaSnap.exists ? (metaSnap.get('version') || 0) : 0;
      if (baseVersion !== null && baseVersion !== current) {
        return { conflict: true };
      }
      const impSnap = await tx.get(refs.imports());
      const existing = new Map();
      impSnap.forEach(doc => existing.set(doc.id, { group: doc.get('group') || 'general', h: doc.get('h') }));

      const incoming = data.imports.filter(r => r && typeof r.id === 'string' && /^imp_[A-Za-z0-9_-]{1,40}$/.test(r.id));
      const clientGroups = await clientGroupsFor(tx, incoming.map(importClientId));
      const seen = new Set();
      for (const rec of incoming) {
        if (seen.has(rec.id)) continue;
        seen.add(rec.id);
        const ex = existing.get(rec.id);
        if (ex && !canSeeGroup(u, ex.group)) continue;          // can't touch what you can't see
        const group = groupOf(rec, clientGroups, ex && ex.group);
        if (!canSeeGroup(u, group)) continue;                   // can't move an import into a group you aren't in
        const h = hashOf(rec);
        if (ex && ex.h === h && ex.group === group) continue;   // unchanged
        const packed = pack(rec);
        if (packed.parts.length > 1) throw new HttpError(413, 'One import is too large to store.');
        tx.set(refs.importDoc(rec.id), {
          group, h, status: String(rec.status || ''), receivedAt: String(rec.receivedAt || ''),
          wpId: String((rec.payload && rec.payload.source && rec.payload.source.workpaperId) || ''),
          wpVersion: String((rec.payload && rec.payload.source && rec.payload.source.version) || ''),
          d: packed.parts[0],
        });
      }
      // A visible import missing from the list was removed by the person saving.
      for (const [id, ex] of existing) {
        if (!seen.has(id) && canSeeGroup(u, ex.group)) tx.delete(refs.importDoc(id));
      }
      // Audit: the browser sends the entries it can see; entries about imports it can't
      // see are kept as they were.
      const hiddenIds = new Set([...existing].filter(([, ex]) => !canSeeGroup(u, ex.group)).map(([id]) => id));
      const kept = readAudit(metaSnap).filter(e => e.importId && hiddenIds.has(e.importId));
      const sent = data.audit.filter(e => e && typeof e === 'object' && !(e.importId && hiddenIds.has(e.importId)));
      const audit = sent.concat(kept).sort((a, b) => String(b.at || '').localeCompare(String(a.at || ''))).slice(0, AUDIT_MAX);
      tx.set(metaRef, { version: current + 1, audit: pack(audit).parts[0] }, { merge: true });
      return { ok: true, version: current + 1 };
    });

    if (out.conflict) {
      const cur = await visibleImports(u);
      return res.status(409).json({
        error: 'Someone else changed the imports list. It has been reloaded — please repeat your last action.',
        data: cur.data, version: cur.version,
      });
    }
    res.json(out);
  } catch (e) { next(e); }
});

/* One stratvian.baseline.v1 payload into the review queue. Used by POST /api/baseline-import
   and by Workpapers' Send to Planner, so both get the same checks. */
async function receiveBaseline(u, payload) {
  if (!atLeast(u, 'Preparer')) throw new HttpError(403, 'Viewers can\'t send returns to the planner.');
  const text = JSON.stringify(payload || null);
  if (Buffer.byteLength(text) > IMP_MAX_BYTES) throw new HttpError(413, 'The payload is over 256 KB.');
  const pii = impPiiScan(payload);
  if (pii.length) {
    throw new HttpError(422, 'Rejected — the payload appears to contain personal identifiers, which this system never stores. Nothing was saved.', { details: pii.slice(0, 12) });
  }
  const errs = impValidate(payload);
  if (errs.length) throw new HttpError(400, 'The payload is not a valid stratvian.baseline.v1 return.', { details: errs });

  const C = payload.client, S = payload.source;
  const out = await getDb().runTransaction(async tx => {
    const dupSnap = await tx.get(refs.imports().where('wpId', '==', String(S.workpaperId)).where('wpVersion', '==', String(S.version)));
    if (!dupSnap.empty) {
      const doc = dupSnap.docs[0];
      if (!canSeeGroup(u, doc.get('group'))) throw new HttpError(403, 'This return is already in a review queue you don\'t have access to.');
      return { duplicate: true, id: doc.id, status: doc.get('status') };
    }
    let matchedClientId = null, matchHow = 'none', group = cleanGroup(payload.returnGroup) || 'general';
    if (C.externalId) {
      const m = await tx.get(refs.clients().where('externalId', '==', String(C.externalId)));
      if (m.size === 1) {
        const c = m.docs[0];
        group = c.get('group') || 'general';
        matchedClientId = c.id; matchHow = 'externalId';
      } else if (m.size > 1) {
        matchHow = 'ambiguous';
      }
    }
    if (!canSeeGroup(u, group)) throw new HttpError(403, 'You can\'t send a return for that return group.');
    const rec = {
      id: 'imp_' + crypto.randomBytes(6).toString('hex'),
      receivedAt: new Date().toISOString(), receivedBy: u.name,
      payload, status: 'pending_review', matchedClientId, matchHow,
    };
    const metaRef = refs.importsMeta();
    const metaSnap = await tx.get(metaRef);
    const audit = readAudit(metaSnap);
    audit.unshift({ at: rec.receivedAt, by: u.name, action: 'received', importId: rec.id,
      detail: C.name + ' ' + C.taxYear + ' from ' + S.app + ' (' + S.workpaperId + ' @ ' + S.version + ')' });
    tx.set(refs.importDoc(rec.id), {
      group, h: hashOf(rec), status: rec.status, receivedAt: rec.receivedAt,
      wpId: String(S.workpaperId), wpVersion: String(S.version), d: pack(rec).parts[0],
    });
    tx.set(metaRef, { version: (metaSnap.exists ? metaSnap.get('version') || 0 : 0) + 1, audit: pack(audit.slice(0, AUDIT_MAX)).parts[0] }, { merge: true });
    return { ok: true, id: rec.id, status: rec.status, matched: !!matchedClientId };
  });
  return out;
}

router.post(['/api/baseline-import', '/api/baseline-import.php'], requireCsrf, async (req, res, next) => {
  try {
    const payload = req.body && req.body.payload ? req.body.payload : req.body;
    const out = await receiveBaseline(req.user, payload);
    res.status(out.duplicate ? 200 : 201).json(out);
  } catch (e) { next(e); }
});

module.exports = { router, visibleImports, hashOf, groupOf, importClientId, receiveBaseline };
