'use strict';
/* A small in-memory stand-in for the parts of Firestore the server uses, so the tests run
   without a Google project. Transactions apply their writes at the end, like Firestore. */
const crypto = require('crypto');
const clone = v => (Buffer.isBuffer(v) ? Buffer.from(v) : v instanceof Date ? new Date(v) : Array.isArray(v) ? v.map(clone)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) : v);

class Snap {
  constructor(ref, data) { this.ref = ref; this.id = ref.id; this._d = data; this.exists = data !== undefined; }
  data() { return this.exists ? clone(this._d) : undefined; }
  get(f) { return this.exists ? clone(this._d[f]) : undefined; }
}
class QuerySnap {
  constructor(docs) { this.docs = docs; this.size = docs.length; this.empty = !docs.length; }
  forEach(fn) { this.docs.forEach(fn); }
}
class DocRef {
  constructor(db, path) { this.db = db; this.path = path; this.id = path.split('/').pop(); }
  collection(name) { return new CollRef(this.db, this.path + '/' + name); }
  async get() { return new Snap(this, this.db.store.get(this.path)); }
  async set(d, o) { this.db._set(this.path, d, o); }
  async delete() { this.db.store.delete(this.path); }
}
class Query {
  constructor(db, path, filters) { this.db = db; this.path = path; this.filters = filters || []; }
  where(f, op, v) { if (op !== '==') throw new Error('fake: only =='); return new Query(this.db, this.path, this.filters.concat([[f, v]])); }
  _run() {
    const docs = [];
    for (const [p, d] of this.db.store) {
      if (!p.startsWith(this.path + '/') || p.slice(this.path.length + 1).includes('/')) continue;
      if (this.filters.every(([f, v]) => d[f] === v)) docs.push(new Snap(new DocRef(this.db, p), d));
    }
    return new QuerySnap(docs.sort((a, b) => a.id.localeCompare(b.id)));
  }
  async get() { return this._run(); }
}
class CollRef extends Query {
  doc(id) { return new DocRef(this.db, this.path + '/' + (id || crypto.randomBytes(8).toString('hex'))); }
}
class FakeFirestore {
  constructor() { this.store = new Map(); }
  collection(name) { return new CollRef(this, name); }
  _set(path, d, o) {
    const cur = this.store.get(path);
    this.store.set(path, o && o.merge && cur ? Object.assign(clone(cur), clone(d)) : clone(d));
  }
  async getAll(...refs) { return refs.map(r => new Snap(r, this.store.get(r.path))); }
  async runTransaction(fn) {
    const writes = [];
    const tx = {
      get: async r => (r instanceof DocRef ? new Snap(r, this.store.get(r.path)) : r._run()),
      getAll: async (...refs) => refs.map(r => new Snap(r, this.store.get(r.path))),
      set: (r, d, o) => { writes.push(() => this._set(r.path, d, o)); return tx; },
      delete: r => { writes.push(() => this.store.delete(r.path)); return tx; },
    };
    const out = await fn(tx);
    writes.forEach(w => w());
    return out;
  }
}
module.exports = { FakeFirestore };
