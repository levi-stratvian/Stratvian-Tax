'use strict';
/* Firestore layout

   firm/settings                 { firmName, website, dataVersion }
   clients/{clientId}            { last, first, name, info, group, externalId, yearList,
                                   version, chunkCount, yearsBytes, updatedAt, updatedBy }
   clients/{clientId}/chunks/{n} { d: Bytes }   the client's tax years, gzipped JSON, split
                                                 into pieces under Firestore's 1 MiB limit
   locks/{clientId}              { userId, userName, acquiredAt, lastActivity }
   imports/{importId}            { group, status, receivedAt, d: Bytes }  one per baseline import
   meta/imports                  { version, audit: Bytes }
   auditLog/{auto}               { at, by, action, clientId, detail }
   rateLimits/{email}            { scans: [timestamps] }

   A client's whole set of years is one value, written and read together, exactly as the
   PHP version treated it (save sends every year of a changed client). Keeping it as a
   compressed blob means one read opens a client, and a client with a long baseline history
   can't hit the per-document size limit. */
const zlib = require('zlib');
const { Firestore, FieldValue } = require('@google-cloud/firestore');
const { config } = require('./config');

let db = null;
function getDb() {
  if (!db) db = new Firestore({ databaseId: config.firestoreDatabase, ignoreUndefinedProperties: true });
  return db;
}
function setDb(fake) { db = fake; }   // tests

const CHUNK_BYTES = 900 * 1024;

function pack(value) {
  const buf = zlib.gzipSync(Buffer.from(JSON.stringify(value), 'utf8'));
  const parts = [];
  for (let i = 0; i < buf.length; i += CHUNK_BYTES) parts.push(buf.subarray(i, i + CHUNK_BYTES));
  if (!parts.length) parts.push(Buffer.alloc(0));
  return { parts, bytes: buf.length };
}
function unpack(parts) {
  const buf = Buffer.concat(parts.map(p => Buffer.from(p)));
  if (!buf.length) return null;
  return JSON.parse(zlib.gunzipSync(buf).toString('utf8'));
}
function chunkId(i) { return String(i).padStart(4, '0'); }

const refs = {
  settings: () => getDb().collection('firm').doc('settings'),
  clients: () => getDb().collection('clients'),
  client: id => getDb().collection('clients').doc(id),
  chunk: (id, i) => getDb().collection('clients').doc(id).collection('chunks').doc(chunkId(i)),
  locks: () => getDb().collection('locks'),
  lock: id => getDb().collection('locks').doc(id),
  imports: () => getDb().collection('imports'),
  importDoc: id => getDb().collection('imports').doc(id),
  importsMeta: () => getDb().collection('meta').doc('imports'),
  auditLog: () => getDb().collection('auditLog'),
  rateLimit: email => getDb().collection('rateLimits').doc(email),
};

/** Reads a client's years. `reader` is the db or a transaction. */
async function readYears(reader, clientId, chunkCount) {
  if (!chunkCount) return {};
  const chunkRefs = [];
  for (let i = 0; i < chunkCount; i++) chunkRefs.push(refs.chunk(clientId, i));
  const snaps = await reader.getAll(...chunkRefs);
  if (snaps.some(s => !s.exists)) throw new Error('Client ' + clientId + ' is missing part of its saved data.');
  return unpack(snaps.map(s => s.get('d'))) || {};
}

/** Queues the writes that store a client's years inside transaction `tx`. */
function writeYears(tx, clientId, years, oldChunkCount) {
  const { parts, bytes } = pack(years || {});
  parts.forEach((p, i) => tx.set(refs.chunk(clientId, i), { d: p }));
  for (let i = parts.length; i < (oldChunkCount || 0); i++) tx.delete(refs.chunk(clientId, i));
  return { chunkCount: parts.length, yearsBytes: bytes };
}

/* Locks: same rules as lock.php. Advisory, self-releasing after 15 minutes idle plus a
   60-second grace. Unlike the PHP version, saves now refuse a client someone else holds. */
const LOCK_IDLE_MINUTES = 15;
const LOCK_GRACE_SECONDS = 60;
function toMillis(v) {
  if (!v) return 0;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  return new Date(v).getTime() || 0;
}
function lockIsLive(lock, now = Date.now()) {
  if (!lock) return false;
  return toMillis(lock.lastActivity) > now - (LOCK_IDLE_MINUTES * 60 + LOCK_GRACE_SECONDS) * 1000;
}
function iso(v) { const ms = toMillis(v); return ms ? new Date(ms).toISOString() : null; }

function audit(tx, entry) {
  const ref = refs.auditLog().doc();
  const data = Object.assign({ at: new Date() }, entry);
  if (tx) tx.set(ref, data); else return ref.set(data);
}

module.exports = {
  getDb, setDb, refs, pack, unpack, readYears, writeYears, lockIsLive, iso, toMillis, audit,
  FieldValue, LOCK_IDLE_MINUTES,
};
