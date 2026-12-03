'use strict';
/* Path checks, deep merge and query evaluation for the Workpapers data store.
   The same rules run in the browser (public/workpapers/runtime.js) for instant local
   updates, so keep the two in step. */

const SEG = /^[^/]{1,300}$/;

class DbError extends Error {
  constructor(code, message, status) { super(message || code); this.code = code; this.status = status || 400; }
}

function segments(path) {
  if (typeof path !== 'string' || !path) throw new DbError('invalid_argument', 'A path is required.');
  const s = path.split('/');
  if (s.length > 40 || s.some(x => !SEG.test(x) || x === '.' || x === '..' || x === '__proto__')) {
    throw new DbError('invalid_argument', 'That path is not allowed: ' + path);
  }
  return s;
}
function isDocPath(path) { return segments(path).length % 2 === 0; }
function assertDoc(path) { if (!isDocPath(path)) throw new DbError('invalid_argument', 'Not a document path: ' + path); }
function assertColl(path) { if (isDocPath(path)) throw new DbError('invalid_argument', 'Not a collection path: ' + path); }
function parentOf(docPath) { const s = segments(docPath); return s.slice(0, -1).join('/'); }
function idOf(docPath) { const s = segments(docPath); return s[s.length - 1]; }

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Nested objects merge, arrays and everything else replace. */
function deepMerge(base, patch) {
  const out = isObj(base) ? Object.assign({}, base) : {};
  for (const k of Object.keys(patch || {})) {
    if (k === '__proto__' || k === 'constructor') continue;
    const v = patch[k];
    out[k] = isObj(v) && isObj(out[k]) ? deepMerge(out[k], v) : v;
  }
  return out;
}

function getField(obj, path) {
  return String(path).split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

const TYPE_RANK = v => v === null || v === undefined ? 0 : typeof v === 'boolean' ? 1 : typeof v === 'number' ? 2 : typeof v === 'string' ? 3 : Array.isArray(v) ? 4 : 5;
function compare(a, b) {
  const ra = TYPE_RANK(a), rb = TYPE_RANK(b);
  if (ra !== rb) return ra - rb;
  if (ra === 1 || ra === 2) return a === b ? 0 : a < b ? -1 : 1;
  if (ra === 3) return a < b ? -1 : a > b ? 1 : 0;
  const sa = stableStringify(a), sb = stableStringify(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}
function same(a, b) { return stableStringify(a) === stableStringify(b); }

function stableStringify(v) {
  if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
  if (isObj(v)) return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + stableStringify(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}

const OPS = ['==', '!=', '<', '<=', '>', '>=', 'in', 'not-in', 'array-contains'];
function cleanQuery(q) {
  q = q || {};
  const where = Array.isArray(q.where) ? q.where : [];
  if (where.length > 10) throw new DbError('invalid_argument', 'Too many filters.');
  where.forEach(w => {
    if (!Array.isArray(w) || w.length !== 3 || typeof w[0] !== 'string' || !OPS.includes(w[1])) throw new DbError('invalid_argument', 'Bad filter.');
    if ((w[1] === 'in' || w[1] === 'not-in') && (!Array.isArray(w[2]) || w[2].length > 30)) throw new DbError('invalid_argument', 'Bad "in" filter.');
  });
  let orderBy = null;
  if (q.orderBy) {
    if (!Array.isArray(q.orderBy) || typeof q.orderBy[0] !== 'string') throw new DbError('invalid_argument', 'Bad orderBy.');
    orderBy = [q.orderBy[0], q.orderBy[1] === 'desc' ? 'desc' : 'asc'];
  }
  let limit = null;
  if (q.limit !== undefined && q.limit !== null) {
    limit = Number(q.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new DbError('invalid_argument', 'limit must be 1 to 1000.');
  }
  return { where, orderBy, limit };
}

function matchOne(data, [field, op, value]) {
  const v = field === '__name__' ? undefined : getField(data, field);
  switch (op) {
    case '==': return same(v, value);
    case '!=': return v !== undefined && !same(v, value);
    case '<': return v !== undefined && TYPE_RANK(v) === TYPE_RANK(value) && compare(v, value) < 0;
    case '<=': return v !== undefined && TYPE_RANK(v) === TYPE_RANK(value) && compare(v, value) <= 0;
    case '>': return v !== undefined && TYPE_RANK(v) === TYPE_RANK(value) && compare(v, value) > 0;
    case '>=': return v !== undefined && TYPE_RANK(v) === TYPE_RANK(value) && compare(v, value) >= 0;
    case 'in': return value.some(x => same(v, x));
    case 'not-in': return v !== undefined && !value.some(x => same(v, x));
    case 'array-contains': return Array.isArray(v) && v.some(x => same(x, value));
    default: return false;
  }
}

/** docs: [{id, data}] -> the docs the query returns, in order. */
function runQuery(docs, q) {
  const { where, orderBy, limit } = cleanQuery(q);
  let out = docs.filter(d => where.every(w => matchOne(d.data, w)));
  if (orderBy) {
    const [f, dir] = orderBy;
    out = out.filter(d => getField(d.data, f) !== undefined);
    out.sort((a, b) => { const c = compare(getField(a.data, f), getField(b.data, f)); return (dir === 'desc' ? -c : c) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
  } else {
    out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  if (limit) out = out.slice(0, limit);
  return out;
}

module.exports = {
  DbError, segments, isDocPath, assertDoc, assertColl, parentOf, idOf, deepMerge, getField,
  stableStringify, same, cleanQuery, runQuery,
};
