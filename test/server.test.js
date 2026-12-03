'use strict';
process.env.AUTH_MODE = 'dev';
process.env.DEV_USER_EMAIL = 'owner@stratvian.com';
process.env.CSRF_SECRET = 'x'.repeat(40);
delete process.env.K_SERVICE;

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { FakeFirestore } = require('./fakeFirestore');
const store = require('../src/store');
const { config } = require('../src/config');
const { csrfFor } = require('../src/auth');
const { createApp } = require('../src/server');

let base, server, db;
function as(email, role, groups) { config.dev.email = email; config.dev.role = role; config.dev.returnGroups = groups || ['general']; }
async function call(method, path, body, opts = {}) {
  const headers = { 'content-type': 'application/json' };
  if (opts.csrf !== false) headers['x-csrf-token'] = csrfFor(config.dev.email);
  const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch (e) { /* html */ }
  return { status: r.status, body: json, text };
}
const plan = n => ({ '2025': { scenarios: [{ name: 'Baseline', note: n }], showState: false, showLocal: false, estPlan: { m: {} } } });

test.before(async () => {
  db = new FakeFirestore(); store.setDb(db);
  server = createApp().listen(0);
  base = 'http://127.0.0.1:' + server.address().port;
});
test.after(() => server.close());

test('page shows the signed-in user and a CSRF token', async () => {
  as('owner@stratvian.com', 'Owner', ['general', 'stratvian', 'employee']);
  const r = await call('GET', '/');
  assert.equal(r.status, 200);
  assert.match(r.text, /window\.CURRENT_USER = \{"id":"owner@stratvian\.com"/);
  assert.match(r.text, /window\.CSRF_TOKEN = "/);
  assert.doesNotMatch(r.text, /<\?|<!--BOOT-->|__V__/);
});

test('save, list-only load, then open a client', async () => {
  as('prep@stratvian.com', 'Preparer');
  let r = await call('POST', '/api/save.php', { firmName: 'X', clients: [{ id: 'c1', last: 'Smith', first: 'Pat', name: 'Smith, Pat', info: { entity: 'Individual' }, years: plan('a'), version: null }] });
  assert.equal(r.status, 200); assert.equal(r.body.ok, true); assert.equal(r.body.clientVersions.c1, 1);
  r = await call('GET', '/api/load.php');
  assert.equal(r.body.clients.length, 1);
  assert.deepEqual(r.body.clients[0].yearList, ['2025']);
  assert.equal(r.body.clients[0].years, undefined, 'load must not send years');
  assert.equal(r.body.firmName, 'Stratvian', 'a Preparer cannot rename the firm');
  r = await call('GET', '/api/client.php?id=c1');
  assert.equal(r.body.client.years['2025'].scenarios[0].note, 'a');
});

test('a client sent without years keeps its saved years', async () => {
  as('prep@stratvian.com', 'Preparer');
  let r = await call('POST', '/api/save.php', { clients: [{ id: 'c1', last: 'Smith', first: 'Pat', info: { entity: 'Individual', notes: 'hi' }, version: 1 }] });
  assert.equal(r.body.ok, true);
  r = await call('GET', '/api/client.php?id=c1');
  assert.equal(r.body.client.years['2025'].scenarios[0].note, 'a');
  assert.equal(r.body.client.info.notes, 'hi');
  assert.equal(r.body.client.version, 2);
});

test('a stale version is refused for that client only', async () => {
  as('prep@stratvian.com', 'Preparer');
  const r = await call('POST', '/api/save.php', { clients: [
    { id: 'c1', last: 'Smith', years: plan('stale'), version: 1 },
    { id: 'c2', last: 'Jones', years: plan('b'), version: null }] });
  assert.equal(r.body.ok, false);
  assert.equal(r.body.conflicts[0].id, 'c1');
  assert.equal(r.body.clientVersions.c2, 1);
});

test('a client someone else has open cannot be saved over', async () => {
  as('a@stratvian.com', 'Preparer');
  let r = await call('POST', '/api/lock.php', { action: 'claim', clientId: 'c2' });
  assert.equal(r.body.granted, true);
  as('b@stratvian.com', 'Preparer');
  r = await call('POST', '/api/lock.php', { action: 'claim', clientId: 'c2' });
  assert.equal(r.body.granted, false); assert.equal(r.body.heldBy, 'A');
  r = await call('POST', '/api/save.php', { clients: [{ id: 'c2', last: 'Jones', years: plan('b2'), version: 1 }] });
  assert.equal(r.body.ok, false); assert.equal(r.body.conflicts[0].lockedBy, 'A');
  as('a@stratvian.com', 'Preparer');
  r = await call('POST', '/api/save.php', { clients: [{ id: 'c2', last: 'Jones', years: plan('a2'), version: 1 }] });
  assert.equal(r.body.ok, true);
  r = await call('POST', '/api/lock.php', { action: 'release', clientId: 'c2' });
  assert.equal(r.body.ok, true);
});

test('restricted return groups are invisible to everyone else', async () => {
  as('levi@stratvian.com', 'Owner', ['general', 'stratvian', 'employee']);
  let r = await call('POST', '/api/save.php', { clients: [{ id: 's1', last: 'Secret', group: 'stratvian', years: plan('s'), version: null }] });
  assert.equal(r.body.ok, true);
  as('prep@stratvian.com', 'Preparer');
  r = await call('GET', '/api/load.php');
  assert.ok(!r.body.clients.some(c => c.id === 's1'));
  r = await call('GET', '/api/client.php?id=s1');
  assert.equal(r.status, 404);
  r = await call('POST', '/api/save.php', { clients: [{ id: 's1', last: 'Overwrite', years: {}, version: null }] });
  assert.equal(r.body.ok, false);
  r = await call('POST', '/api/lock.php', { action: 'claim', clientId: 's1' });
  assert.equal(r.status, 404);
  as('levi@stratvian.com', 'Owner', ['general', 'stratvian', 'employee']);
  r = await call('GET', '/api/client.php?id=s1');
  assert.equal(r.body.client.last, 'Secret');
});

test('only an Owner or Admin can move a client between return groups', async () => {
  as('prep@stratvian.com', 'Preparer', ['general', 'employee']);
  let r = await call('POST', '/api/save.php', { clients: [{ id: 'c2', last: 'Jones', group: 'employee', version: 2 }] });
  assert.equal(r.body.ok, false);
  as('levi@stratvian.com', 'Owner', ['general', 'stratvian', 'employee']);
  r = await call('GET', '/api/load.php');
  assert.equal(r.body.clients.find(c => c.id === 'c2').group, 'general');
  const v = r.body.clients.find(c => c.id === 'c2').version;
  r = await call('POST', '/api/save.php', { clients: [{ id: 'c2', last: 'Jones', group: 'employee', version: v }] });
  assert.equal(r.body.ok, true);
});

test('Viewers cannot save; Preparers cannot delete; Admins can', async () => {
  as('v@stratvian.com', 'Viewer');
  let r = await call('POST', '/api/save.php', { clients: [{ id: 'c9', last: 'X', years: {} }] });
  assert.equal(r.status, 403);
  as('prep@stratvian.com', 'Preparer');
  r = await call('POST', '/api/save.php', { clients: [], deletedClientIds: ['c1'] });
  assert.equal(r.status, 403);
  as('adm@stratvian.com', 'Admin');
  r = await call('POST', '/api/save.php', { clients: [], deletedClientIds: ['c1'] });
  assert.equal(r.status, 200);
  r = await call('GET', '/api/load.php');
  assert.ok(!r.body.clients.some(c => c.id === 'c1'));
  assert.ok(![...db.store.keys()].some(k => k.startsWith('clients/c1')), 'chunks removed too');
});

test('changes need the CSRF token', async () => {
  as('prep@stratvian.com', 'Preparer');
  const r = await call('POST', '/api/save.php', { clients: [] }, { csrf: false });
  assert.equal(r.status, 403);
});

test('a large client splits across several stored pieces and reads back whole', async () => {
  as('prep@stratvian.com', 'Preparer');
  const big = crypto.randomBytes(1400 * 1024).toString('base64');
  let r = await call('POST', '/api/save.php', { clients: [{ id: 'big', last: 'Big', years: { '2025': { scenarios: [{ blob: big }] } }, version: null }] });
  assert.equal(r.body.ok, true);
  assert.ok([...db.store.keys()].filter(k => k.startsWith('clients/big/chunks/')).length >= 2);
  r = await call('GET', '/api/client.php?id=big');
  assert.equal(r.body.client.years['2025'].scenarios[0].blob, big);
  r = await call('POST', '/api/save.php', { clients: [{ id: 'big', last: 'Big', years: { '2025': { scenarios: [] } }, version: 1 }] });
  assert.equal([...db.store.keys()].filter(k => k.startsWith('clients/big/chunks/')).length, 1, 'old pieces removed');
});

const payload = (wp, group, extra) => Object.assign({
  schema: 'stratvian.baseline.v1',
  source: { app: 'Stratvian Workpapers', workpaperId: wp, version: '2026-11-01T00:00:00Z' },
  client: { externalId: 'ext-' + wp, name: 'Doe, Jo', type: 'individual', taxYear: 2025, filingStatus: 'S' },
  individual: { f1040: { '11': 100000 } },
}, group ? { returnGroup: group } : {}, extra || {});

test('Workpapers posts land as pending, once, and personal data is refused', async () => {
  as('prep@stratvian.com', 'Preparer');
  let r = await call('POST', '/api/baseline-import', payload('wp1'));
  assert.equal(r.status, 201); assert.equal(r.body.status, 'pending_review');
  r = await call('POST', '/api/baseline-import', payload('wp1'));
  assert.equal(r.body.duplicate, true);
  r = await call('POST', '/api/baseline-import', payload('wp2', null, { client: { name: 'Doe 123-45-6789', type: 'individual', taxYear: 2025, filingStatus: 'S' } }));
  assert.equal(r.status, 422);
  r = await call('POST', '/api/baseline-import', payload('wp3', 'stratvian'));
  assert.equal(r.status, 403, 'cannot post into a group you are not in');
  r = await call('GET', '/api/imports.php');
  assert.equal(r.body.data.imports.length, 1);
  assert.equal(r.body.data.audit[0].action, 'received');
});

test('the imports queue hides other return groups and keeps them on save', async () => {
  as('levi@stratvian.com', 'Owner', ['general', 'stratvian', 'employee']);
  let r = await call('POST', '/api/baseline-import', payload('wp9', 'stratvian'));
  assert.equal(r.status, 201);
  const hiddenId = r.body.id;
  as('prep@stratvian.com', 'Preparer');
  r = await call('GET', '/api/imports.php');
  assert.ok(!r.body.data.imports.some(i => i.id === hiddenId));
  assert.ok(!r.body.data.audit.some(a => a.importId === hiddenId));
  const st = r.body.data;
  st.imports[0].status = 'rejected';
  st.audit.unshift({ at: new Date().toISOString(), by: 'Prep', action: 'rejected', importId: st.imports[0].id });
  r = await call('POST', '/api/imports.php', { data: st, baseVersion: r.body.version });
  assert.equal(r.body.ok, true);
  r = await call('POST', '/api/imports.php', { data: st, baseVersion: 0 });
  assert.equal(r.status, 409);
  r = await call('POST', '/api/imports.php', { data: { imports: [], audit: [] }, baseVersion: r.body.version });
  assert.equal(r.body.ok, true);
  as('levi@stratvian.com', 'Owner', ['general', 'stratvian', 'employee']);
  r = await call('GET', '/api/imports.php');
  assert.deepEqual(r.body.data.imports.map(i => i.id), [hiddenId], 'hidden import survived the other user\'s save');
  assert.ok(r.body.data.audit.some(a => a.importId === hiddenId));
});

test('the old staff invite calls explain the change', async () => {
  as('levi@stratvian.com', 'Owner');
  const r = await call('POST', '/api/users.php', { action: 'invite' });
  assert.equal(r.status, 410);
});

test('return reading says when no key is set', async () => {
  as('prep@stratvian.com', 'Preparer');
  const r = await call('POST', '/api/scan-return.php', { prompt: 'x', images: [] });
  assert.equal(r.status, 503);
});

test('dev mode refuses to start on Cloud Run', () => {
  const { assertConfig } = require('../src/config');
  config.onCloudRun = true;
  assert.throws(assertConfig, /not allowed on Cloud Run/);
  config.onCloudRun = false;
});

/* ---------- App access: Tax Planner, Workpapers, or both ---------- */
const appAccess = require('../src/appAccess');
async function getRaw(path) { return fetch(base + path, { redirect: 'manual' }); }

test('everyone gets both apps until an owner changes them', async () => {
  appAccess._clearCache();
  as('prep2@stratvian.com', 'Preparer');
  const r = await call('GET', '/api/session');
  assert.deepEqual(r.body.user.apps, ['planner', 'workpapers']);
});

test('only an owner can set app access, and only to a known choice', async () => {
  as('prep2@stratvian.com', 'Preparer');
  let r = await call('POST', '/api/app-access', { email: 'wp@stratvian.com', apps: 'workpapers' });
  assert.equal(r.status, 403);
  as('owner@stratvian.com', 'Owner', ['general', 'stratvian', 'employee']);
  r = await call('POST', '/api/app-access', { email: 'wp@stratvian.com', apps: 'everything' });
  assert.equal(r.status, 400);
  r = await call('POST', '/api/app-access', { email: 'someone@gmail.com', apps: 'planner' });
  assert.equal(r.status, 400);
  r = await call('POST', '/api/app-access', { email: 'owner@stratvian.com', apps: 'planner' });
  assert.equal(r.status, 400, 'an owner cannot narrow their own access');
  r = await call('POST', '/api/app-access', { email: 'wp@stratvian.com', apps: 'workpapers' }, { csrf: false });
  assert.equal(r.status, 403, 'needs the CSRF token');
  r = await call('POST', '/api/app-access', { email: 'WP@stratvian.com', apps: 'workpapers' });
  assert.equal(r.status, 200); assert.equal(r.body.apps, 'workpapers');
  r = await call('POST', '/api/app-access', { email: 'plan@stratvian.com', apps: 'planner' });
  assert.equal(r.status, 200);
  r = await call('GET', '/api/app-access');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.choices, ['both', 'planner', 'workpapers']);
});

test('a Workpapers-only person is sent to Workpapers and kept out of the planner API', async () => {
  as('wp@stratvian.com', 'Preparer');
  let r = await getRaw('/');
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/workpapers');
  r = await getRaw('/api/load.php');
  assert.equal(r.status, 403);
  const s = await call('GET', '/workpapers/api/session');
  assert.equal(s.status, 200); assert.deepEqual(s.body.user.apps, ['workpapers']);
  const t = await call('GET', '/api/session');
  assert.equal(t.status, 200, 'the session call still answers, so the page can tell who this is');
});

test('a Planner-only person is sent to the planner and kept out of Workpapers', async () => {
  as('plan@stratvian.com', 'Preparer');
  let r = await getRaw('/workpapers');
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/');
  r = await getRaw('/workpapers/api/session');
  assert.equal(r.status, 403);
  r = await getRaw('/');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /"apps":\["planner"\]/);
});

test('setting someone back to both apps clears the restriction; owners always keep both', async () => {
  as('owner@stratvian.com', 'Owner', ['general', 'stratvian', 'employee']);
  let r = await call('POST', '/api/app-access', { email: 'wp@stratvian.com', apps: 'both' });
  assert.equal(r.status, 200);
  as('wp@stratvian.com', 'Preparer');
  r = await getRaw('/');
  assert.equal(r.status, 200);
  // A saved restriction on someone who is now an owner is ignored.
  await appAccess.setChoice('boss@stratvian.com', 'planner', 'test');
  as('boss@stratvian.com', 'Owner', ['general']);
  r = await getRaw('/workpapers/api/session');
  assert.equal(r.status, 200);
});

test('Admin is its own page for owners and admins, with the firm setup and no secrets', async () => {
  as('prep@stratvian.com', 'Preparer');
  assert.equal((await call('GET', '/admin')).status, 403);
  assert.equal((await call('GET', '/api/admin/setup')).status, 403);
  as('admin@stratvian.com', 'Admin');
  let r = await call('GET', '/admin');
  assert.equal(r.status, 200);
  assert.match(r.text, /<title>Stratvian Tax · Admin<\/title>/);
  assert.match(r.text, /window\.CSRF_TOKEN = "/);
  assert.doesNotMatch(r.text, /<!--BOOT-->|__V__/);
  as('owner@stratvian.com', 'Owner', ['general', 'stratvian', 'employee']);
  r = await call('GET', '/api/admin/setup');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.roles.map(x => x.role), ['Owner', 'Admin', 'Preparer', 'Viewer']);
  assert.equal(r.body.returnGroups.length, 3);
  assert.ok(r.body.returnGroups.every(g => /^https:\/\/drive\.google\.com\/drive\/folders\//.test(g.folder)));
  assert.doesNotMatch(JSON.stringify(r.body), new RegExp('x'.repeat(40)));
});

test('the shared Apps menu and theme are never served from a stale cache', async () => {
  for (const f of ['/apps-menu.js', '/stratvian-theme.css']) {
    const r = await fetch(base + f);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-cache');
  }
  const page = await call('GET', '/');
  assert.match(page.text, /stratvian-theme\.css\?v=/);
});
