'use strict';
/* Client edit locks, same behaviour as lock.php: claim, heartbeat, release, releaseAll,
   status. Advisory and self-releasing after 15 minutes idle, no "take over" button.
   What changed: save now honours the lock on the server too (see routes/clients.js), and
   a lock can only be claimed on a client in a return group you're in. */
const express = require('express');
const { refs, lockIsLive, iso, getDb, LOCK_IDLE_MINUTES } = require('../store');
const { requireCsrf, canSeeGroup, HttpError } = require('../auth');

const router = express.Router();

function result(granted, lock, me) {
  const other = lock && lock.userId !== me;
  return {
    granted,
    heldBy: other ? lock.userName : null,
    heldById: other ? lock.userId : null,
    since: lock ? iso(lock.acquiredAt) : null,
    idleMinutes: LOCK_IDLE_MINUTES,
  };
}

router.post(['/api/lock', '/api/lock.php'], requireCsrf, async (req, res, next) => {
  try {
    const u = req.user;
    const p = req.body || {};
    const action = String(p.action || '');
    if (!action) throw new HttpError(400, 'Invalid request');

    if (action === 'claim' || action === 'heartbeat') {
      const clientId = String(p.clientId || '');
      if (!clientId) throw new HttpError(400, 'Missing clientId');
      const active = action === 'claim' ? true : !!p.active;
      const out = await getDb().runTransaction(async tx => {
        const [clientSnap, lockSnap] = await tx.getAll(refs.client(clientId), refs.lock(clientId));
        if (clientSnap.exists && !canSeeGroup(u, clientSnap.get('group'))) throw new HttpError(404, 'That client was not found.');
        const lock = lockSnap.exists ? lockSnap.data() : null;
        const live = lockIsLive(lock);
        const mine = lock && lock.userId === u.id;
        if (live && !mine) return result(false, lock, u.id);
        const now = new Date();
        if (mine && live) {
          if (active) { lock.lastActivity = now; lock.userName = u.name; tx.set(refs.lock(clientId), { lastActivity: now, userName: u.name }, { merge: true }); }
          return result(true, lock, u.id);
        }
        const fresh = { userId: u.id, userName: u.name, acquiredAt: now, lastActivity: now };
        tx.set(refs.lock(clientId), fresh);
        return result(true, fresh, u.id);
      });
      return res.json(out);
    }

    if (action === 'release') {
      const clientId = String(p.clientId || '');
      if (!clientId) throw new HttpError(400, 'Missing clientId');
      await getDb().runTransaction(async tx => {
        const snap = await tx.get(refs.lock(clientId));
        if (snap.exists && snap.get('userId') === u.id) tx.delete(refs.lock(clientId));
      });
      return res.json({ ok: true });
    }

    if (action === 'releaseAll') {
      await releaseAllFor(u.id);
      return res.json({ ok: true });
    }

    if (action === 'status') {
      const [locksSnap, clientsSnap] = await Promise.all([refs.locks().get(), refs.clients().get()]);
      const hidden = new Set();
      clientsSnap.forEach(d => { if (!canSeeGroup(u, d.get('group'))) hidden.add(d.id); });
      const locks = {};
      locksSnap.forEach(doc => {
        const l = doc.data();
        if (!lockIsLive(l) || hidden.has(doc.id)) return;
        locks[doc.id] = { userId: l.userId, userName: l.userName, since: iso(l.acquiredAt), isMe: l.userId === u.id };
      });
      return res.json({ ok: true, locks, idleMinutes: LOCK_IDLE_MINUTES });
    }

    throw new HttpError(400, 'Unknown action');
  } catch (e) { next(e); }
});

async function releaseAllFor(userId) {
  const snap = await refs.locks().where('userId', '==', userId).get();
  await Promise.all(snap.docs.map(d => d.ref.delete()));
}

module.exports = { router, releaseAllFor };
