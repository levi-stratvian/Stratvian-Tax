'use strict';
/* Where Workpapers keeps its data.

   The Workpapers page was written for the claude.ai artifact database (documents and
   collections addressed by path, like "workpapers/smith-john-2025/documents/w2-1"). On
   Google it runs against Firestore with the same paths, each prefixed "wp_" at the top so
   they sit apart from the planner's own collections:

     workpapers/{id}/documents/{doc}  ->  wp_workpapers/{id}/documents/{doc}

   Each document is stored as { j: <the page's data as JSON>, u: <updated time>, g: <return
   group, on client documents only> }. Keeping the page's data as JSON avoids Firestore's
   rules on nested arrays and odd field names, so the page's data comes back exactly as it
   was written. The return group is copied out to `g` so the server can filter on it.

   Two implementations share one interface: Firestore for Cloud Run, and an in-memory one
   for tests and for running on your own computer. */
const { DbError, segments, isDocPath, assertDoc, assertColl, parentOf, idOf, deepMerge } = require('./query');

const MAX_DOC_BYTES = 900 * 1024;
const TOP_PREFIX = 'wp_';

function encode(path, data) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new DbError('invalid_argument', 'A document must be an object.');
  const j = JSON.stringify(data);
  if (Buffer.byteLength(j) > MAX_DOC_BYTES) throw new DbError('invalid_argument', 'That document is too large to save (over 900 KB).');
  const out = { j, u: new Date() };
  const s = segments(path);
  if (s[0] === 'workpapers' && s.length === 2) out.g = groupFromData(data);
  return out;
}
function groupFromData(data) {
  const g = data && data.returnGroup;
  return g === 'stratvian' || g === 'employee' ? g : 'general';
}

/* ---------------- in memory ---------------- */

function memoryStore() {
  const docs = new Map();            // path -> data
  const leases = new Map();          // path -> {holder, expires, version}
  const docWatch = new Map();        // path -> Set(cb)
  const collWatch = new Map();       // coll path -> Set(cb)
  const clone = v => (v === undefined || v === null ? null : JSON.parse(JSON.stringify(v)));

  function emit(path, before, after) {
    const ds = docWatch.get(path);
    if (ds) ds.forEach(cb => queueMicrotask(() => cb(clone(after))));
    const cs = collWatch.get(parentOf(path));
    if (cs) {
      const type = before == null ? 'added' : after == null ? 'removed' : 'modified';
      const change = { type, id: idOf(path), data: clone(after == null ? before : after) };
      cs.forEach(cb => queueMicrotask(() => cb({ reset: false, changes: [change] })));
    }
  }
  function put(path, data) { const before = docs.get(path); docs.set(path, clone(data)); emit(path, before, data); }

  return {
    kind: 'memory',
    async getDoc(path) { assertDoc(path); return clone(docs.get(path)); },
    async setDoc(path, data) { assertDoc(path); encode(path, data); put(path, data); },
    async updateDoc(path, patch) {
      assertDoc(path);
      if (!docs.has(path)) throw new DbError('not_found', 'That document does not exist.', 404);
      const next = deepMerge(docs.get(path), patch);
      encode(path, next); put(path, next);
      return clone(next);
    },
    async deleteDoc(path) {
      assertDoc(path);
      if (!docs.has(path)) return;
      const before = docs.get(path); docs.delete(path); leases.delete(path); emit(path, before, null);
    },
    async listColl(path) {
      assertColl(path);
      const depth = segments(path).length + 1, pre = path + '/';
      const out = [];
      for (const [p, d] of docs) if (p.startsWith(pre) && p.split('/').length === depth) out.push({ id: idOf(p), data: clone(d) });
      return out;
    },
    async acquire(path, { holder, ttlMs, data }) {
      assertDoc(path);
      const now = Date.now(), cur = leases.get(path);
      if (cur && cur.expires > now && cur.holder !== holder) return { acquired: false, expiresAt: new Date(cur.expires).toISOString() };
      const lease = { holder, expires: now + ttlMs, version: (cur ? cur.version : 0) + 1 };
      leases.set(path, lease);
      const next = deepMerge(docs.get(path) || {}, data || {});
      put(path, next);
      return { acquired: true, version: lease.version, expiresAt: new Date(lease.expires).toISOString(), holder };
    },
    watchDoc(path, cb) {
      assertDoc(path);
      if (!docWatch.has(path)) docWatch.set(path, new Set());
      docWatch.get(path).add(cb);
      queueMicrotask(() => cb(clone(docs.get(path))));
      return () => { const s = docWatch.get(path); if (s) { s.delete(cb); if (!s.size) docWatch.delete(path); } };
    },
    watchColl(path, cb) {
      assertColl(path);
      if (!collWatch.has(path)) collWatch.set(path, new Set());
      collWatch.get(path).add(cb);
      this.listColl(path).then(list => cb({ reset: true, changes: list.map(d => ({ type: 'added', id: d.id, data: d.data })) }));
      return () => { const s = collWatch.get(path); if (s) { s.delete(cb); if (!s.size) collWatch.delete(path); } };
    },
    _dump() { return new Map(docs); },
  };
}

/* ---------------- Firestore ---------------- */

function firestoreStore(db) {
  function ref(path) {
    const s = segments(path).slice();
    s[0] = TOP_PREFIX + s[0];
    const p = s.join('/');
    return s.length % 2 === 0 ? db.doc(p) : db.collection(p);
  }
  const dataOf = snap => (snap && snap.exists ? JSON.parse(snap.get('j') || '{}') : null);
  const err = e => (e instanceof DbError ? e : Object.assign(new DbError('unavailable', 'The database could not be reached. Try again.', 503), { cause: e }));

  return {
    kind: 'firestore',
    async getDoc(path) { assertDoc(path); try { return dataOf(await ref(path).get()); } catch (e) { throw err(e); } },
    async setDoc(path, data) {
      assertDoc(path);
      const enc = encode(path, data);
      try { await ref(path).set(enc); } catch (e) { throw err(e); }
    },
    async updateDoc(path, patch) {
      assertDoc(path);
      const r = ref(path);
      try {
        return await db.runTransaction(async tx => {
          const snap = await tx.get(r);
          if (!snap.exists) throw new DbError('not_found', 'That document does not exist.', 404);
          const next = deepMerge(dataOf(snap), patch);
          tx.set(r, Object.assign(encode(path, next), snap.get('lease') ? { lease: snap.get('lease') } : {}));
          return next;
        });
      } catch (e) { throw err(e); }
    },
    async deleteDoc(path) { assertDoc(path); try { await ref(path).delete(); } catch (e) { throw err(e); } },
    async listColl(path) {
      assertColl(path);
      try { const snap = await ref(path).get(); return snap.docs.map(d => ({ id: d.id, data: dataOf(d) })); } catch (e) { throw err(e); }
    },
    async acquire(path, { holder, ttlMs, data }) {
      assertDoc(path);
      const r = ref(path);
      try {
        return await db.runTransaction(async tx => {
          const snap = await tx.get(r);
          const now = Date.now();
          const cur = snap.exists ? snap.get('lease') : null;
          if (cur && cur.expires > now && cur.holder !== holder) return { acquired: false, expiresAt: new Date(cur.expires).toISOString() };
          const lease = { holder, expires: now + ttlMs, version: (cur ? cur.version || 0 : 0) + 1 };
          const next = deepMerge(dataOf(snap) || {}, data || {});
          tx.set(r, Object.assign(encode(path, next), { lease }));
          return { acquired: true, version: lease.version, expiresAt: new Date(lease.expires).toISOString(), holder };
        });
      } catch (e) { throw err(e); }
    },
    watchDoc(path, cb, onError) {
      assertDoc(path);
      return ref(path).onSnapshot(snap => cb(dataOf(snap)), e => onError && onError(err(e)));
    },
    watchColl(path, cb, onError) {
      assertColl(path);
      let first = true;
      return ref(path).onSnapshot(snap => {
        const changes = snap.docChanges().map(c => ({ type: c.type, id: c.doc.id, data: dataOf(c.doc) }));
        cb({ reset: first, changes: first ? snap.docs.map(d => ({ type: 'added', id: d.id, data: dataOf(d) })) : changes });
        first = false;
      }, e => onError && onError(err(e)));
    },
  };
}

let current = null;
function getStore() {
  if (!current) {
    const { getDb } = require('../store');
    current = firestoreStore(getDb());
  }
  return current;
}
function setStore(s) { current = s; }

module.exports = { memoryStore, firestoreStore, getStore, setStore, groupFromData, MAX_DOC_BYTES };
