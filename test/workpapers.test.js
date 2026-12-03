'use strict';
/* Workpapers on the Google host: the page, the data API with return-group access, live
   streams, Claude and the Drive bridge. Runs against an in-memory store and Drive. */
process.env.AUTH_MODE = 'dev';
process.env.DEV_USER_EMAIL = 'owner@stratvian.com';
process.env.CSRF_SECRET = 'x'.repeat(40);
delete process.env.K_SERVICE;

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { FakeFirestore } = require('./fakeFirestore');
const { makeFakeDrive } = require('./fakeDrive');
const store = require('../src/store');
const { config } = require('../src/config');
const { csrfFor } = require('../src/auth');
const { createApp } = require('../src/server');
const { memoryStore } = require('../src/workpapers/store');
const { makeDrive } = require('../src/workpapers/drive');
const { cleanQuery, runQuery, segments } = require('../src/workpapers/query');

const ROOTS = { general: 'rootGeneral0001', stratvian: 'rootStratvian01', employee: 'rootEmployee001' };
const fake = makeFakeDrive(Object.values(ROOTS));
const claudeCalls = [];
const fakeClaude = async req => { claudeCalls.push(req); return { text: 'Answer from ' + req.model, truncated: false }; };
fakeClaude.isFake = true;
let slots = 0;

let base, server, wp;
const ALL = ['general', 'stratvian', 'employee'];
function as(email, role, groups) { config.dev.email = email; config.dev.role = role; config.dev.returnGroups = groups || ['general']; }
async function call(method, p, body, opts = {}) {
  const headers = Object.assign({ 'content-type': 'application/json' }, opts.headers || {});
  if (opts.csrf !== false) headers['x-csrf-token'] = csrfFor(config.dev.email);
  const r = await fetch(base + p, { method, headers, body: body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body) });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch (e) { /* html or ndjson */ }
  return { status: r.status, body: json, text, type: r.headers.get('content-type') || '' };
}
const op = (o) => call('POST', '/workpapers/api/db/op', o);
const tool = (t, input) => call('POST', '/workpapers/api/mcp/call', { server: 'Google Drive', tool: t, input });

test.before(async () => {
  store.setDb(new FakeFirestore());
  server = createApp({ workpapers: {
    store: memoryStore(),
    drive: makeDrive({ roots: ROOTS, request: fake.request }),
    callClaude: fakeClaude,
    takeSlot: async () => { slots++; return slots <= 1000; },
    streamSeconds: 5,
  } }).listen(0);
  wp = null;
  base = 'http://127.0.0.1:' + server.address().port;
});
test.after(() => { server.closeAllConnections && server.closeAllConnections(); server.close(); });

/* ---------- the page ---------- */
test('the Workpapers page loads with the runtime and only the groups this person can see', async () => {
  const built = fs.existsSync(path.join(__dirname, '..', 'src', 'workpapers', 'web', 'page.html'));
  as('prep@stratvian.com', 'Preparer', ['general']);
  const r = await call('GET', '/workpapers');
  if (!built) { assert.equal(r.status, 503); return; }
  assert.equal(r.status, 200);
  assert.match(r.text, /<script src="\/workpapers\/runtime\.js"><\/script>/);
  assert.match(r.text, /<title>Stratvian Tax · Workpapers<\/title>/);
  const boot = JSON.parse(/window\.WP_BOOT = (\{.*?\});<\/script>/.exec(r.text)[1]);
  assert.deepEqual(Object.keys(boot.roots), ['general']);
  assert.equal(boot.roots.general.id, ROOTS.general);
  assert.equal(boot.user.email, 'prep@stratvian.com');
  assert.equal(boot.sampleOn, true);
  assert.doesNotMatch(r.text, /<!--WP_BOOT-->/);
  assert.doesNotMatch(r.text, /claude\.ai\/artifact\/BkzU6o7Zuu6C8oHrb9ipqS/);
  assert.doesNotMatch(r.text, /claude\.ai Settings, Connectors/);
  as('owner@stratvian.com', 'Owner', ALL);
  const o = await call('GET', '/workpapers/');
  const ob = JSON.parse(/window\.WP_BOOT = (\{.*?\});<\/script>/.exec(o.text)[1]);
  assert.deepEqual(Object.keys(ob.roots).sort(), ALL.slice().sort());
});

test('the runtime script is served', async () => {
  const r = await call('GET', '/workpapers/runtime.js');
  assert.equal(r.status, 200);
  assert.match(r.type, /javascript/);
  assert.match(r.text, /window\.claude/);
});

test('the API needs the CSRF token for changes', async () => {
  as('prep@stratvian.com', 'Preparer', ['general']);
  const r = await call('POST', '/workpapers/api/db/op', { op: 'get', path: 'workpapers/x-2025' }, { csrf: false });
  assert.equal(r.status, 403);
});

/* ---------- data and return groups ---------- */
test('preparers work in their own return group only', async () => {
  as('prep@stratvian.com', 'Preparer', ['general']);
  let r = await op({ op: 'set', path: 'workpapers/smith-pat-2025', data: { lastName: 'Smith', firstName: 'Pat', client: 'Smith, Pat', taxYear: 2025, returnGroup: 'general' } });
  assert.equal(r.status, 200, r.text);
  r = await op({ op: 'set', path: 'workpapers/smith-pat-2025/documents/d1', data: { ref: 'A1', form: 'W-2', figures: [{ box: '1', amount: 85000 }] } });
  assert.equal(r.status, 200, r.text);
  r = await op({ op: 'set', path: 'workpapers/acme-2025', data: { businessName: 'Acme', taxYear: 2025, returnGroup: 'stratvian' } });
  assert.equal(r.status, 403);
  assert.equal(r.body.code, 'not_granted');

  as('owner@stratvian.com', 'Owner', ALL);
  r = await op({ op: 'set', path: 'workpapers/acme-2025', data: { businessName: 'Acme', taxYear: 2025, returnGroup: 'stratvian' } });
  assert.equal(r.status, 200, r.text);
  r = await op({ op: 'set', path: 'workpapers/acme-2025/documents/d1', data: { ref: 'A1', form: '1099-NEC' } });
  assert.equal(r.status, 200, r.text);

  as('prep@stratvian.com', 'Preparer', ['general']);
  r = await op({ op: 'get', path: 'workpapers/acme-2025' });
  assert.equal(r.status, 403);
  r = await op({ op: 'query', path: 'workpapers/acme-2025/documents', query: {} });
  assert.equal(r.status, 403);
  r = await op({ op: 'update', path: 'workpapers/acme-2025/documents/d1', data: { ref: 'B1' } });
  assert.equal(r.status, 403);
  r = await op({ op: 'query', path: 'workpapers', query: {} });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.docs.map(d => d.id), ['smith-pat-2025']);
  // Creating a client that clashes with one in a hidden group says so, without opening it.
  r = await op({ op: 'set', path: 'workpapers/acme-2025', data: { businessName: 'Acme', taxYear: 2025, returnGroup: 'general' } });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'already_exists');
  assert.doesNotMatch(r.text, /stratvian/i);
  r = await op({ op: 'get', path: 'workpapers/acme-2025' });
  assert.equal(r.status, 403);
});

test('a set keeps the group, and only an owner can change it', async () => {
  as('prep2@stratvian.com', 'Preparer', ['general', 'stratvian']);
  let r = await op({ op: 'set', path: 'workpapers/smith-pat-2025', data: { lastName: 'Smith', firstName: 'Pat', client: 'Smith, Pat', taxYear: 2025, status: 'In prep' } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.data.returnGroup, 'general');
  r = await op({ op: 'update', path: 'workpapers/smith-pat-2025', data: { returnGroup: 'stratvian' } });
  assert.equal(r.status, 403);
  r = await op({ op: 'update', path: 'workpapers/smith-pat-2025', data: { status: 'In review', notes: { a: 1 } } });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.status, 'In review');
  r = await op({ op: 'get', path: 'workpapers/smith-pat-2025' });
  assert.equal(r.body.data.lastName, 'Smith');
});

test('viewers read, and firm settings and sign-offs need the right role', async () => {
  as('view@stratvian.com', 'Viewer', ['general']);
  let r = await op({ op: 'get', path: 'workpapers/smith-pat-2025' });
  assert.equal(r.status, 200);
  assert.equal(r.body.exists, true);
  r = await op({ op: 'update', path: 'workpapers/smith-pat-2025', data: { status: 'Filed' } });
  assert.equal(r.status, 403);
  r = await op({ op: 'set', path: 'seen/view@stratvian.com', data: { at: 'now' } });
  assert.equal(r.status, 200, r.text);
  r = await op({ op: 'set', path: 'seen/prep@stratvian.com', data: { at: 'now' } });
  assert.equal(r.status, 403);

  as('prep@stratvian.com', 'Preparer', ['general']);
  r = await op({ op: 'set', path: 'data/firm/settings/main', data: { yoyPct: 1 } });
  assert.equal(r.status, 403);
  r = await op({ op: 'set', path: 'data/reviewer/signoff/smith-pat-2025', data: { by: 'prep' } });
  assert.equal(r.status, 403);
  r = await op({ op: 'set', path: 'other/thing', data: {} });
  assert.equal(r.status, 400);

  as('owner@stratvian.com', 'Owner', ALL);
  r = await op({ op: 'set', path: 'data/firm/settings/main', data: { yoyPct: 1 } });
  assert.equal(r.status, 200);
});

test('locks: only one holder at a time', async () => {
  as('prep@stratvian.com', 'Preparer', ['general']);
  let r = await op({ op: 'acquire', path: 'workpapers/smith-pat-2025/locks/check', holder: 'tab-a', ttlMs: 60000 });
  assert.equal(r.status, 200);
  assert.equal(r.body.acquired, true);
  r = await op({ op: 'acquire', path: 'workpapers/smith-pat-2025/locks/check', holder: 'tab-b', ttlMs: 60000 });
  assert.equal(r.body.acquired, false);
  assert.ok(r.body.expiresAt);
});

test('paths and queries are checked', () => {
  assert.throws(() => segments('workpapers/../data'));
  assert.throws(() => segments('workpapers/__proto__'));
  const docs = [{ id: 'a', data: { n: 3, tag: ['x'] } }, { id: 'b', data: { n: 1 } }, { id: 'c', data: { n: 2, tag: ['y'] } }];
  const q = cleanQuery({ where: [['n', '>=', 2]], orderBy: ['n', 'desc'], limit: 5 });
  assert.deepEqual(runQuery(docs, q).map(d => d.id), ['a', 'c']);
  assert.deepEqual(runQuery(docs, cleanQuery({ where: [['tag', 'array-contains', 'y']] })).map(d => d.id), ['c']);
  assert.throws(() => cleanQuery({ where: [['n', 'like', 1]] }));
});

/* ---------- live streams ---------- */
async function openStream(subs, once) {
  const ctl = new AbortController();
  const r = await fetch(base + '/workpapers/api/db/stream', { method: 'POST', signal: ctl.signal,
    headers: { 'content-type': 'application/json', 'x-csrf-token': csrfFor(config.dev.email) }, body: JSON.stringify({ subs, once }) });
  const reader = r.body.getReader(), dec = new TextDecoder();
  let buf = '';
  const lines = [];
  const next = async (pred, ms = 3000) => {
    const until = Date.now() + ms;
    for (;;) {
      const i = lines.findIndex(pred); if (i >= 0) return lines.splice(i, 1)[0];
      if (Date.now() > until) throw new Error('stream timed out; have ' + JSON.stringify(lines));
      const { value, done } = await Promise.race([reader.read(), new Promise(res => setTimeout(() => res({ value: null, done: false }), 200))]);
      if (done) { if (lines.findIndex(pred) < 0) throw new Error('stream ended; have ' + JSON.stringify(lines)); continue; }
      if (value) { buf += dec.decode(value, { stream: true }); let j; while ((j = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, j); buf = buf.slice(j + 1); if (l) lines.push(JSON.parse(l)); } }
    }
  };
  return { next, close: () => ctl.abort() };
}

test('a stream sends only visible clients, then live changes', async () => {
  as('prep@stratvian.com', 'Preparer', ['general']);
  const s = await openStream([{ id: 'w', kind: 'coll', path: 'workpapers' }, { id: 'd', kind: 'doc', path: 'workpapers/smith-pat-2025' }, { id: 'x', kind: 'coll', path: 'workpapers/acme-2025/documents' }]);
  try {
    const reset = await s.next(l => l.t === 'reset' && l.s === 'w');
    assert.deepEqual(reset.docs.map(d => d.id), ['smith-pat-2025']);
    const doc = await s.next(l => l.t === 'doc' && l.s === 'd');
    assert.equal(doc.exists, true);
    const err = await s.next(l => l.t === 'err' && l.s === 'x');
    assert.equal(err.code, 'not_granted');
    await s.next(l => l.t === 'ready');

    as('owner@stratvian.com', 'Owner', ALL);
    await op({ op: 'set', path: 'workpapers/lee-sam-2025', data: { lastName: 'Lee', firstName: 'Sam', taxYear: 2025, returnGroup: 'general' } });
    await op({ op: 'set', path: 'workpapers/hidden-2025', data: { businessName: 'Hidden', taxYear: 2025, returnGroup: 'employee' } });
    const add = await s.next(l => l.t === 'order' && l.s === 'w' && l.c.some(c => c.id === 'lee-sam-2025'));
    assert.equal(add.c.find(c => c.id === 'lee-sam-2025').type, 'added');
    await op({ op: 'update', path: 'workpapers/smith-pat-2025', data: { status: 'Filed' } });
    const upd = await s.next(l => l.t === 'doc' && l.s === 'd' && l.data && l.data.status === 'Filed');
    assert.ok(upd);
    // Moving a client out of the group removes it from this person's stream.
    await op({ op: 'update', path: 'workpapers/lee-sam-2025', data: { returnGroup: 'stratvian' } });
    const gone = await s.next(l => l.t === 'order' && l.s === 'w' && l.c.some(c => c.id === 'lee-sam-2025' && c.type === 'removed'));
    assert.ok(gone);
  } finally { s.close(); }
});

test('a one-time stream ends after the first contents', async () => {
  as('prep@stratvian.com', 'Preparer', ['general']);
  const s = await openStream([{ id: 'w', kind: 'coll', path: 'workpapers', query: { where: [['taxYear', '==', 2025]] } }], true);
  const reset = await s.next(l => l.t === 'reset');
  assert.ok(reset.docs.every(d => d.id !== 'hidden-2025' && d.id !== 'acme-2025'));
  await s.next(l => l.t === 'ready');
  s.close();
});

/* ---------- Claude ---------- */
test('Claude answers through the server with the model tiers', async () => {
  as('prep@stratvian.com', 'Preparer', ['general']);
  let r = await call('POST', '/workpapers/api/sample', { input: 'Summarize the W-2s.', modelTier: 'quick' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.modelApplied, 'claude-haiku-5-5');
  assert.match(r.body.text, /Answer from claude-haiku-5-5/);
  r = await call('POST', '/workpapers/api/sample', { input: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }] });
  assert.equal(r.status, 400);
  r = await call('POST', '/workpapers/api/sample', { input: 'look', images: [{ type: 'image/png', data: 'not base64!' }] });
  assert.equal(r.body.code, 'image_rejected');
  r = await call('GET', '/workpapers/api/sample/limits');
  assert.equal(r.body.maxPromptBytes, 262144);
});

/* ---------- Google Drive ---------- */
test('Drive: folders and files only inside the groups this person can see', async () => {
  as('prep@stratvian.com', 'Preparer', ['general']);
  let r = await tool('create_file', { title: 'Smith, Pat', contentMimeType: fake.FOLDER, parentId: ROOTS.general });
  assert.equal(r.status, 200, r.text);
  const client = r.body.payload.id;
  r = await tool('create_file', { title: '2025', contentMimeType: fake.FOLDER, parentId: client });
  const year = r.body.payload.id;
  r = await tool('search_files', { query: `parentId = '${client}' and mimeType = '${fake.FOLDER}' and title = '2025'` });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.body.payload.files.map(f => f.id), [year]);
  const listCall = fake.calls[fake.calls.length - 1];
  assert.match(listCall.params.q, new RegExp(`'${client}' in parents`));
  assert.match(listCall.params.q, /name = '2025'/);
  assert.match(listCall.params.q, /trashed = false/);

  r = await tool('create_file', { title: 'W-2 Acme.pdf', contentMimeType: 'application/pdf', parentId: year, base64Content: Buffer.from('%PDF-1.7 test').toString('base64') });
  assert.equal(r.status, 200, r.text);
  const file = r.body.payload.id;
  r = await tool('download_file_content', { fileId: file });
  assert.equal(Buffer.from(r.body.payload.base64Content, 'base64').toString(), '%PDF-1.7 test');

  // Raw upload route (the page sends a Blob this way).
  const hdr = Buffer.from(JSON.stringify({ server: 'Google Drive', tool: 'create_file', input: { title: 'scan.pdf', contentMimeType: 'application/pdf', parentId: year }, type: 'application/pdf', name: 'scan.pdf' })).toString('base64url');
  r = await call('POST', '/workpapers/api/mcp/upload', Buffer.from('%PDF raw'), { headers: { 'content-type': 'application/octet-stream', 'x-wp-call': hdr } });
  assert.equal(r.status, 200, r.text);

  // Other groups, unsupported searches and other connectors are refused.
  r = await tool('create_file', { title: 'Acme', contentMimeType: fake.FOLDER, parentId: ROOTS.stratvian });
  assert.equal(r.status, 400);
  assert.equal(r.body.code, 'tool_error');
  r = await tool('search_files', { query: "fullText contains 'ssn'" });
  assert.equal(r.body.code, 'bad_request');
  r = await tool('search_files', { query: "mimeType = 'application/pdf'" });
  assert.equal(r.body.code, 'bad_request');
  r = await tool('trash_file', { fileId: ROOTS.general });
  assert.equal(r.body.code, 'tool_error');
  r = await call('POST', '/workpapers/api/mcp/call', { server: 'Taxdome', tool: 'x', input: {} });
  assert.equal(r.body.code, 'server_not_connected');

  as('view@stratvian.com', 'Viewer', ['general']);
  r = await tool('create_file', { title: 'x', contentMimeType: fake.FOLDER, parentId: ROOTS.general });
  assert.equal(r.body.code, 'not_granted');
  r = await tool('get_file_metadata', { fileId: file });
  assert.equal(r.status, 200);
});

test('an owner moves a client to another group: Drive folder and every year', async () => {
  as('owner@stratvian.com', 'Owner', ALL);
  const folder = [...fake.files.values()].find(f => f.name === 'Smith, Pat').id;
  await op({ op: 'update', path: 'workpapers/smith-pat-2025', data: { driveClientFolderId: folder, driveRootId: ROOTS.general } });
  await op({ op: 'set', path: 'workpapers/smith-pat-2024', data: { lastName: 'Smith', firstName: 'Pat', taxYear: 2024, returnGroup: 'general' } });

  as('prep@stratvian.com', 'Preparer', ['general']);
  let r = await call('POST', '/workpapers/api/move-group', { id: 'smith-pat-2025', group: 'stratvian' });
  assert.equal(r.status, 403);

  as('owner@stratvian.com', 'Owner', ALL);
  r = await call('POST', '/workpapers/api/move-group', { id: 'smith-pat-2025', group: 'stratvian' });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.body.moved.sort(), ['smith-pat-2024', 'smith-pat-2025']);
  assert.equal(r.body.note, '');
  assert.deepEqual(fake.files.get(folder).parents, [ROOTS.stratvian]);
  r = await op({ op: 'get', path: 'workpapers/smith-pat-2024' });
  assert.equal(r.body.data.returnGroup, 'stratvian');

  as('prep@stratvian.com', 'Preparer', ['general']);
  r = await op({ op: 'get', path: 'workpapers/smith-pat-2025' });
  assert.equal(r.status, 403);
  r = await tool('search_files', { query: `parentId = '${folder}'` });
  assert.equal(r.body.code, 'tool_error');
});

/* ---------- Send to Planner ---------- */
test('send to planner: only after reviewer sign-off, into the right group, checked like any import', async () => {
  const send = body => call('POST', '/workpapers/api/send-to-planner', body);
  as('owner@stratvian.com', 'Owner', ALL);
  let r = await op({ op: 'set', path: 'workpapers/plan-lee-2025', data: { lastName: 'Lee', firstName: 'Sam', client: 'Lee, Sam', taxYear: 2025, filingStatus: 'Single', returnGroup: 'general', returnsCy: [{ code: 'OR' }, { code: 'FED' }] } });
  assert.equal(r.status, 200, r.text);
  const fig = { individual: { f1040: { '1z': 85000, '11': 90123.4, '24': 9000, 'bad key!': 5, '2b': 'x' }, schedule1: { '3': 1000 }, states: [{ code: 'OR', tax: 4100 }] } };

  r = await send(Object.assign({ id: 'plan-lee-2025' }, fig));
  assert.equal(r.status, 409, r.text);
  assert.equal(r.body.code, 'failed_precondition');

  r = await op({ op: 'set', path: 'data/reviewer/signoff/plan-lee-2025', data: { by: 'owner@stratvian.com', at: '2026-03-01T10:00:00Z' } });
  assert.equal(r.status, 200, r.text);

  as('view@stratvian.com', 'Viewer', ['general']);
  r = await send(Object.assign({ id: 'plan-lee-2025' }, fig));
  assert.equal(r.status, 403);

  as('prep@stratvian.com', 'Preparer', ['general']);
  r = await send({ id: 'plan-lee-2025', individual: { f1040: { '11': 90000 } } });
  assert.equal(r.status, 400);
  assert.match(r.body.message, /line 24/);
  r = await call('POST', '/workpapers/api/send-to-planner', Object.assign({ id: 'plan-lee-2025' }, fig), { csrf: false });
  assert.equal(r.status, 403);

  r = await send(Object.assign({ id: 'plan-lee-2025' }, fig));
  assert.equal(r.status, 201, r.text);
  const impId = r.body.id;
  r = await call('GET', '/api/imports');
  const imp = r.body.data.imports.find(x => x.id === impId);
  assert.ok(imp, 'import is in the queue');
  assert.equal(imp.status, 'pending_review');
  const p = imp.payload;
  assert.equal(p.schema, 'stratvian.baseline.v1');
  assert.deepEqual(p.client, { name: 'Lee, Sam', type: 'individual', taxYear: 2025, states: ['OR'], filingStatus: 'S' });
  assert.deepEqual(p.individual.f1040, { '1z': 85000, '11': 90123, '24': 9000 });
  assert.deepEqual(p.individual.schedule1, { '3': 1000 });
  assert.deepEqual(p.individual.states, [{ code: 'OR', tax: 4100 }]);
  assert.equal(p.source.version, '2026-03-01T10:00:00Z');
  assert.equal(p.returnGroup, 'general');
  r = await op({ op: 'get', path: 'workpapers/plan-lee-2025' });
  assert.equal(r.body.data.plannerImport.id, impId);

  r = await send(Object.assign({ id: 'plan-lee-2025' }, fig));
  assert.equal(r.status, 200);
  assert.equal(r.body.duplicate, true);

  // A Stratvian business return: lands in the Stratvian group, hidden from general preparers.
  as('owner@stratvian.com', 'Owner', ALL);
  await op({ op: 'set', path: 'workpapers/plan-acme-2025', data: { businessName: 'Plan Acme LLC', client: 'Plan Acme LLC', taxYear: 2025, filingStatus: 'S Corporation (1120-S)', returnGroup: 'stratvian' } });
  await op({ op: 'set', path: 'data/reviewer/signoff/plan-acme-2025', data: { by: 'owner@stratvian.com', at: '2026-03-02T10:00:00Z' } });
  r = await send({ id: 'plan-acme-2025', business: { page1: { '22': 120000, '7': 60000 }, officerComp: 60000, distributions: 40000 } });
  assert.equal(r.status, 201, r.text);
  const bizId = r.body.id;
  r = await call('GET', '/api/imports');
  const biz = r.body.data.imports.find(x => x.id === bizId).payload;
  assert.equal(biz.client.type, 's_corp');
  assert.equal(biz.business.form, '1120-S');
  assert.equal(biz.business.scheduleK['1'], 120000);
  assert.equal(biz.returnGroup, 'stratvian');
  as('prep@stratvian.com', 'Preparer', ['general']);
  r = await call('GET', '/api/imports');
  assert.ok(!r.body.data.imports.some(x => x.id === bizId));
  r = await send({ id: 'plan-acme-2025', business: { page1: { '22': 1 } } });
  assert.equal(r.status, 403);

  // Trust and nonprofit returns aren't planner clients.
  as('owner@stratvian.com', 'Owner', ALL);
  await op({ op: 'set', path: 'workpapers/plan-trust-2025', data: { businessName: 'Plan Trust', taxYear: 2025, filingStatus: 'Trust or Estate (1041)', returnGroup: 'general' } });
  await op({ op: 'set', path: 'data/reviewer/signoff/plan-trust-2025', data: { by: 'owner@stratvian.com', at: '2026-03-03T10:00:00Z' } });
  r = await send({ id: 'plan-trust-2025', business: { page1: { '22': 1 } } });
  assert.equal(r.status, 400);
});
