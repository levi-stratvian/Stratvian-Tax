'use strict';
/* load, client and save.

   load sends the client LIST only: names, info, return group, which tax years exist and the
   version. The PHP version sent every year and scenario of every client on every page load
   (with one database query per year), which at 500+ clients is the slow part. A client's
   years now come from /api/client when it is opened.

   save enforces on the server what the PHP version left to the browser:
   - Viewers can't save at all.
   - Nobody can read, save or create a client in a return group they aren't in.
   - Only Owners and Admins can delete a client or move it to another return group.
   - A client someone else has open (live edit lock) is refused, not overwritten.
   - Per-client version check, as before: a conflict skips that one client only.
   - A client sent WITHOUT a "years" key keeps its saved years. Only a client sent with
     "years" has them replaced, so a list-only client can never wipe its own data. */
const express = require('express');
const { refs, readYears, writeYears, lockIsLive, iso, audit, getDb } = require('../store');
const { requireCsrf, atLeast, canSeeGroup, cleanGroup, HttpError } = require('../auth');
const { listStaff } = require('../groups');
const { visibleImports } = require('./imports');
const { config } = require('../config');

const router = express.Router();

function clientLabel(c) {
  const last = String(c.last || '').trim(), first = String(c.first || '').trim();
  if (last) return first ? last + ', ' + first : last;
  return String(c.name || '').trim() || 'Untitled client';
}

function listShape(id, d) {
  return {
    id, last: d.last ?? null, first: d.first ?? null, name: d.name ?? null,
    info: d.info && typeof d.info === 'object' ? d.info : {},
    group: d.group || 'general',
    yearList: Array.isArray(d.yearList) ? d.yearList : [],
    version: d.version || 0,
  };
}

async function liveLocks(user, visibleIds) {
  const snap = await refs.locks().get();
  const out = {};
  snap.forEach(doc => {
    const l = doc.data();
    if (!lockIsLive(l) || (visibleIds && !visibleIds.has(doc.id))) return;
    out[doc.id] = { userId: l.userId, userName: l.userName, since: iso(l.acquiredAt), isMe: l.userId === user.id };
  });
  return out;
}

router.get(['/api/load', '/api/load.php'], async (req, res, next) => {
  try {
    const u = req.user;
    const [settingsSnap, clientsSnap] = await Promise.all([refs.settings().get(), refs.clients().get()]);
    const settings = settingsSnap.exists ? settingsSnap.data() : {};
    const clients = [];
    clientsSnap.forEach(doc => {
      const d = doc.data();
      if (canSeeGroup(u, d.group)) clients.push(listShape(doc.id, d));
    });
    clients.sort((a, b) => String(a.last || '').localeCompare(String(b.last || ''), undefined, { sensitivity: 'base' })
      || String(a.first || '').localeCompare(String(b.first || ''), undefined, { sensitivity: 'base' }));
    const visibleIds = new Set(clients.map(c => c.id));
    let users;
    try { users = config.authMode === 'dev' ? [u] : await listStaff(); }
    catch (e) { console.error('listStaff failed:', e.message); users = [u]; }
    const [locks, imports] = await Promise.all([liveLocks(u, visibleIds), visibleImports(u)]);
    res.json({
      firmName: settings.firmName || config.firmName,
      website: settings.website || '',
      dataVersion: settings.dataVersion || 0,
      users,
      clients,
      currentUser: u,
      loadedAt: new Date().toISOString(),
      locks,
      capabilities: {
        clientVersions: true, locks: true, yearExtra: true, imports: true,
        scanReturn: !!config.anthropicKey, lazyYears: true, returnGroups: true,
      },
      imports,
    });
  } catch (e) { next(e); }
});

router.get(['/api/client', '/api/client.php'], async (req, res, next) => {
  try {
    const id = String(req.query.id || '');
    if (!id) throw new HttpError(400, 'Missing client id.');
    const snap = await refs.client(id).get();
    if (!snap.exists || !canSeeGroup(req.user, snap.get('group'))) throw new HttpError(404, 'That client was not found.');
    const d = snap.data();
    const years = await readYears(getDb(), id, d.chunkCount || 0);
    res.json({ client: Object.assign(listShape(id, d), { years }) });
  } catch (e) { next(e); }
});

router.post(['/api/save', '/api/save.php'], requireCsrf, async (req, res, next) => {
  try {
    const u = req.user;
    const p = req.body;
    if (!p || typeof p !== 'object') throw new HttpError(400, 'Invalid payload');
    if (!atLeast(u, 'Preparer')) throw new HttpError(403, 'Viewers can\'t change client data.');

    const conflicts = [];
    const clientVersions = {};
    const denied = [];

    // ---- Firm-level fields: Owners and Admins only, and only when they change ----
    const settingsRef = refs.settings();
    let dataVersion = 0;
    await getDb().runTransaction(async tx => {
      const s = await tx.get(settingsRef);
      const cur = s.exists ? s.data() : {};
      dataVersion = (cur.dataVersion || 0) + 1;
      const next = { dataVersion };
      if (atLeast(u, 'Admin')) {
        if (typeof p.firmName === 'string' && p.firmName !== cur.firmName) next.firmName = p.firmName.slice(0, 200);
        if (typeof p.website === 'string' && p.website !== cur.website) next.website = p.website.slice(0, 500);
      }
      tx.set(settingsRef, next, { merge: true });
    });

    // ---- Deletions: explicit list only, Owners and Admins only ----
    const deletes = Array.isArray(p.deletedClientIds) ? p.deletedClientIds.filter(Boolean).map(String) : [];
    if (deletes.length && !atLeast(u, 'Admin')) throw new HttpError(403, 'Only an Owner or Admin can delete a client.');
    for (const id of deletes) {
      await getDb().runTransaction(async tx => {
        const ref = refs.client(id);
        const [snap, lockSnap] = await tx.getAll(ref, refs.lock(id));
        if (!snap.exists) return;
        const d = snap.data();
        if (!canSeeGroup(u, d.group)) { denied.push({ id, name: clientLabel(d), reason: 'group' }); return; }
        const lock = lockSnap.exists ? lockSnap.data() : null;
        if (lockIsLive(lock) && lock.userId !== u.id) {
          conflicts.push({ id, name: clientLabel(d), lockedBy: lock.userName });
          return;
        }
        for (let i = 0; i < (d.chunkCount || 0); i++) tx.delete(refs.chunk(id, i));
        tx.delete(ref);
        tx.delete(refs.lock(id));
        audit(tx, { by: u.email, action: 'delete client', clientId: id, detail: clientLabel(d) });
      });
    }

    // ---- Changed clients: one transaction each, so one conflict never blocks the rest ----
    const incoming = Array.isArray(p.clients) ? p.clients : [];
    for (const c of incoming) {
      if (!c || !c.id) continue;
      const id = String(c.id);
      await getDb().runTransaction(async tx => {
        const ref = refs.client(id);
        const [snap, lockSnap] = await tx.getAll(ref, refs.lock(id));
        const existing = snap.exists ? snap.data() : null;

        // Return group: new clients take the one sent (default general); existing clients
        // keep theirs unless an Owner/Admin moves them, into a group they are in themselves.
        let group = existing ? (existing.group || 'general') : (cleanGroup(c.group) || 'general');
        if (!canSeeGroup(u, group)) { denied.push({ id, name: clientLabel(c), reason: 'group' }); return; }
        const wanted = cleanGroup(c.group);
        let groupNote = null;
        if (existing && wanted && wanted !== group) {
          if (atLeast(u, 'Admin') && canSeeGroup(u, wanted)) { groupNote = group + ' -> ' + wanted; group = wanted; }
          else denied.push({ id, name: clientLabel(c), reason: 'move' });
        }

        const lock = lockSnap.exists ? lockSnap.data() : null;
        if (lockIsLive(lock) && lock.userId !== u.id) {
          conflicts.push({ id, name: clientLabel(c), lockedBy: lock.userName });
          return;
        }
        const sentVer = c.version === null || c.version === undefined ? null : Number(c.version);
        if (existing && sentVer !== null && sentVer !== (existing.version || 0)) {
          conflicts.push({ id, name: clientLabel(c), yours: sentVer, current: existing.version || 0 });
          return;
        }

        const info = c.info && typeof c.info === 'object' && !Array.isArray(c.info) ? c.info : {};
        const data = {
          last: c.last ?? null, first: c.first ?? null, name: c.name ?? null, info, group,
          externalId: info.externalId ? String(info.externalId) : null,
          version: (existing ? existing.version || 0 : 0) + 1,
          updatedAt: new Date(), updatedBy: u.email,
        };
        if (!existing) { data.createdAt = new Date(); data.createdBy = u.email; }
        const hasYears = c.years && typeof c.years === 'object';
        if (hasYears) {
          const years = Array.isArray(c.years) ? Object.assign({}, c.years) : c.years;
          Object.assign(data, writeYears(tx, id, years, existing ? existing.chunkCount : 0));
          data.yearList = Object.keys(years).sort();
        } else if (!existing) {
          Object.assign(data, writeYears(tx, id, {}, 0));
          data.yearList = [];
        }
        tx.set(ref, data, { merge: true });
        audit(tx, { by: u.email, action: existing ? 'save client' : 'create client', clientId: id,
          detail: clientLabel(c) + ' v' + data.version + (hasYears ? '' : ' (details only)') + (groupNote ? ' group ' + groupNote : '') });
        clientVersions[id] = data.version;
      });
    }

    res.json({
      ok: conflicts.length === 0 && denied.length === 0,
      savedAt: new Date().toISOString(),
      dataVersion,
      perClient: true,
      clientVersions,
      conflicts: conflicts.concat(denied.map(d => ({ id: d.id, name: d.name,
        reason: d.reason === 'move' ? 'Only an Owner or Admin in that return group can move a client to it.' : 'You do not have access to this client\'s return group.' }))),
    });
  } catch (e) { next(e); }
});

module.exports = { router, clientLabel };
