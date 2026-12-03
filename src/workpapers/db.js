'use strict';
/* The Workpapers data API.

   POST /workpapers/api/db/op      one read or write: get, query, set, update, delete, acquire
   POST /workpapers/api/db/stream  live updates for everything the page is watching

   The stream is one long response of JSON lines. The page sends the full list of what it
   watches; whenever that list changes it opens a new stream and drops the old one, so any
   Cloud Run instance can serve any request. Each stream starts with the current contents of
   everything watched ("reset"), then sends changes as they happen, then ends after a few
   minutes so roles and group changes are picked up; the page reconnects by itself. */
const express = require('express');
const { requireCsrf } = require('../auth');
const { DbError, segments, assertDoc, assertColl, runQuery, cleanQuery } = require('./query');

const MAX_SUBS = 64;

function makeDbRouter({ store, access, hub, streamSeconds, kpi }) {
  const router = express.Router();
  // Staff scoring watches sign-offs, the client's status and reviewer edits after the
  // preparer signs off; it needs the document as it was before the write.
  const KPI_PATH = /^(workpapers\/[^/]+|workpapers\/[^/]+\/(signoffs\/preparer|documents\/[^/]+|yoy\/[^/]+)|data\/reviewer\/signoff\/[^/]+)$/;
  const watched = path => !!kpi && KPI_PATH.test(path);
  const before = path => (watched(path) ? store.getDoc(path) : Promise.resolve(null));
  const after = (req, op, path, was, now) => (watched(path) ? kpi.onWrite(req.user, op, path, was, now) : Promise.resolve());
  // A delivered return is locked: staff scoring refuses the write until a reviewer reopens it.
  const guard = (req, op, path) => (kpi && kpi.guard ? kpi.guard(req.user, op, path) : Promise.resolve());

  router.post('/api/db/op', requireCsrf, async (req, res) => {
    const b = req.body || {};
    try {
      const path = String(b.path || '');
      segments(path);
      switch (b.op) {
        case 'get': {
          assertDoc(path);
          await access.checkRead(req.user, path);
          const data = await store.getDoc(path);
          return res.json({ exists: !!data, data: data || null });
        }
        case 'query': {
          assertColl(path);
          await access.checkRead(req.user, path);
          const q = cleanQuery(b.query);
          let docs = await store.listColl(path);
          docs = docs.filter(d => access.visible(req.user, path + '/' + d.id, d.data));
          return res.json({ docs: runQuery(docs, q) });
        }
        case 'set': {
          assertDoc(path);
          const data = await access.checkWrite(req.user, 'set', path, b.data);
          await guard(req, 'set', path);
          const was = await before(path);
          await store.setDoc(path, data);
          await after(req, 'set', path, was, data);
          if (access.wpIdOf(path) && segments(path).length === 2) access.note(segments(path)[1], data);
          return res.json({ ok: true, data });
        }
        case 'update': {
          assertDoc(path);
          if (!b.data || typeof b.data !== 'object' || Array.isArray(b.data)) throw new DbError('invalid_argument', 'update needs an object.');
          const patch = await access.checkWrite(req.user, 'update', path, b.data);
          await guard(req, 'update', path);
          const was = await before(path);
          const next = await store.updateDoc(path, patch);
          await after(req, 'update', path, was, next);
          if (access.wpIdOf(path) && segments(path).length === 2) access.note(segments(path)[1], next);
          return res.json({ ok: true, data: next });
        }
        case 'delete': {
          assertDoc(path);
          await access.checkWrite(req.user, 'delete', path, null);
          await guard(req, 'delete', path);
          const was = await before(path);
          await store.deleteDoc(path);
          await after(req, 'delete', path, was, null);
          if (access.wpIdOf(path) && segments(path).length === 2) access.note(segments(path)[1], null);
          return res.json({ ok: true });
        }
        case 'acquire': {
          assertDoc(path);
          await access.checkWrite(req.user, 'acquire', path, b.data || {});
          const holder = String(b.holder || '').slice(0, 200);
          const ttlMs = Math.min(10 * 60 * 1000, Math.max(1000, Number(b.ttlMs) || 60000));
          if (!holder) throw new DbError('invalid_argument', 'acquire needs a holder.');
          return res.json(await store.acquire(path, { holder, ttlMs, data: b.data || null }));
        }
        default:
          throw new DbError('invalid_argument', 'Unknown operation.');
      }
    } catch (e) { sendErr(res, e); }
  });

  router.post('/api/db/stream', requireCsrf, async (req, res) => {
    const subs = Array.isArray(req.body && req.body.subs) ? req.body.subs : [];
    const once = !!(req.body && req.body.once);
    if (subs.length > MAX_SUBS) return sendErr(res, new DbError('resource_exhausted', 'Too many live views at once.', 400));

    res.status(200).set({
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    if (res.flushHeaders) res.flushHeaders();
    let closed = false;
    const send = obj => { if (!closed) res.write(JSON.stringify(obj) + '\n'); };
    const cleanups = [];
    const finish = () => {
      if (closed) return;
      closed = true;
      cleanups.forEach(f => { try { f(); } catch (e) { /* ignore */ } });
      res.end();
    };
    // Only the response's close means the browser went away: the request's close fires as soon as its body is read.
    res.on('close', finish);

    let pending = subs.length;
    const readyOne = () => { pending--; if (pending === 0) { send({ t: 'ready' }); if (once) finish(); } };
    if (!pending) { send({ t: 'ready' }); if (once) return finish(); }

    for (const raw of subs) {
      const sid = String(raw && raw.id || '');
      try {
        const path = String(raw.path || '');
        if (raw.kind === 'doc') assertDoc(path); else assertColl(path);
        const q = raw.kind === 'doc' ? null : cleanQuery(raw.query);
        await access.checkRead(req.user, path);
        if (closed) return;
        let first = true;
        if (raw.kind === 'doc') {
          const h = hub.subscribe('doc', path, evt => {
            if (evt.error) { send({ t: 'err', s: sid, code: evt.error.code || 'unavailable' }); if (first) { first = false; readyOne(); } return; }
            const d = h.target.data;
            send({ t: 'doc', s: sid, exists: !!d, data: d || null });
            if (first) { first = false; readyOne(); }
          });
          cleanups.push(h.unsubscribe);
        } else {
          const sent = new Map();   // id -> version this stream last sent
          const h = hub.subscribe('coll', path, evt => {
            if (evt.error) { send({ t: 'err', s: sid, code: evt.error.code || 'unavailable' }); if (first) { first = false; readyOne(); } return; }
            const all = [];
            for (const [id, e] of h.target.docs) if (access.visible(req.user, path + '/' + id, e.data)) all.push({ id, data: e.data, v: e.v });
            const now = runQuery(all, q);
            if (first) {
              sent.clear(); now.forEach(d => sent.set(d.id, d.v));
              send({ t: 'reset', s: sid, docs: now.map(d => ({ id: d.id, data: d.data })) });
              first = false; readyOne();
              return;
            }
            const changes = [], keep = new Set();
            for (const d of now) {
              keep.add(d.id);
              const was = sent.get(d.id);
              if (was === d.v) continue;
              changes.push({ type: was === undefined ? 'added' : 'modified', id: d.id, data: d.data });
              sent.set(d.id, d.v);
            }
            for (const id of [...sent.keys()]) if (!keep.has(id)) { sent.delete(id); changes.push({ type: 'removed', id }); }
            if (changes.length || evt.reset) send({ t: 'order', s: sid, ids: q && (q.orderBy || q.limit) ? now.map(d => d.id) : undefined, c: changes });
          });
          cleanups.push(h.unsubscribe);
        }
      } catch (e) {
        send({ t: 'err', s: sid, code: e.code || 'invalid_argument', message: e.code ? e.message : undefined });
        readyOne();
      }
    }

    if (!once) {
      const hb = setInterval(() => send({ t: 'hb' }), 20000);
      const end = setTimeout(() => { send({ t: 'bye' }); finish(); }, streamSeconds * 1000);
      cleanups.push(() => clearInterval(hb), () => clearTimeout(end));
    }
  });

  return router;
}

function sendErr(res, e) {
  if (e instanceof DbError) return res.status(e.status || 400).json({ code: e.code, message: e.message });
  if (e && e.status && e.message) return res.status(e.status).json({ code: e.status === 403 ? 'not_granted' : 'invalid_argument', message: e.message });
  console.error('workpapers db:', e && e.stack || e);
  res.status(500).json({ code: 'unavailable', message: 'Something went wrong on the server. Try again.' });
}

module.exports = { makeDbRouter, sendErr };
