'use strict';
/* TaxDome: the API client, the Workpapers bridge and its privacy rule, job moves at milestones
   (with approval when TaxDome asks for it), the job board, Admin and Tax Plans search.
   TaxDome itself is a fake here; nothing reaches the internet. */
process.env.AUTH_MODE = 'dev';
process.env.DEV_USER_EMAIL = 'owner@stratvian.com';
process.env.CSRF_SECRET = 'x'.repeat(40);
delete process.env.K_SERVICE;

const test = require('node:test');
const assert = require('node:assert');
const { FakeFirestore } = require('./fakeFirestore');
const { makeFakeDrive } = require('./fakeDrive');
const store = require('../src/store');
const { config } = require('../src/config');
const { csrfFor } = require('../src/auth');
const { createApp } = require('../src/server');
const { memoryStore } = require('../src/workpapers/store');
const { makeDrive } = require('../src/workpapers/drive');
const { makeTaxDome, toQuery, readConfirmation, approvals } = require('../src/taxdome');

/* ---------- a fake TaxDome ---------- */
const calls = [];
let jobStage = { j1: '11', j2: '21' }, needConfirm = true, approved = null;
function fakeTd(url, init) {
  const u = new URL(url), p = u.pathname.replace('/api/v4', ''), q = u.searchParams, m = (init && init.method) || 'GET';
  calls.push({ m, p, q: u.search, headers: init.headers, body: init.body });
  const ok = v => ({ ok: true, status: 200, headers: new Map(), text: async () => JSON.stringify(v) });
  const err = (s, v) => ({ ok: false, status: s, headers: new Map(), text: async () => JSON.stringify(v) });
  if (init.headers.Authorization !== 'Bearer test-key') return Promise.resolve(err(401, { message: 'bad key' }));
  if (p === '/me') return Promise.resolve(ok({ data: { first_name: 'Levi', last_name: 'Collins', email: 'levi@stratvian.com' } }));
  if (p === '/pipelines') return Promise.resolve(ok({ data: [{ id: 1, title: '1040 Returns' }, { id: 2, title: 'Business Returns' }], meta: {} }));
  if (p === '/pipeline_stages') return Promise.resolve(ok({ data: [
    { id: 11, title: 'Prep', order: 1, pipeline_id: 1 }, { id: 12, title: 'Review', order: 2, pipeline_id: 1 }, { id: 13, title: 'Client signature', order: 3, pipeline_id: 1 },
    { id: 21, title: 'Prep', order: 1, pipeline_id: 2 }, { id: 22, title: 'Review', order: 2, pipeline_id: 2 }], meta: {} }));
  if (p === '/clients') return Promise.resolve(ok({ data: [{ id: 500, account_name: 'Test-Smith, Pat', account_type: 'individual', email: 'secret@client.com' }], meta: {} }));
  if (p === '/employees') return Promise.resolve(ok({ data: [{ id: 7, first_name: 'Maya', last_name: 'Test', email: 'maya@stratvian.com' }], meta: {} }));
  if (p === '/owner') return Promise.resolve(ok({ data: { id: 1, first_name: 'Levi', last_name: 'Collins', email: 'owner@stratvian.com' } }));
  if (p === '/jobs' && m === 'GET') {
    const all = [
      { id: 'j1', name: '2025 Form 1040', client_id: 500, client_description: 'Test-Smith, Pat', pipeline_stage_id: jobStage.j1, due_date: '2026-11-15' },
      { id: 'j9', name: '2025 1120-S', client_id: 900, client_description: 'Other Co', pipeline_stage_id: '21', due_date: '2027-03-15' }];
    const cid = q.get('filter[client_id][eq]');
    return Promise.resolve(ok({ data: cid ? all.filter(j => String(j.client_id) === cid) : all, meta: {} }));
  }
  if (p === '/job_assignments') {
    if (q.get('filter[job_id][in]')) return Promise.resolve(err(400, { message: 'filter[job_id][in] must be an array' })); // only the [] form works here
    return Promise.resolve(ok({ data: [{ id: 1, job_id: 'j1', actor_type: 'Employee', actor_id: 7 }], meta: {} }));
  }
  if (p === '/jobs/j1/move') {
    const b = JSON.parse(init.body).move;
    if (needConfirm && !b.confirmations) return Promise.resolve(err(422, { error: 'need_confirmation', need_confirmation: { automations: [{ id: 77, title: 'Email client: your return is in review' }], tasks: [{ id: 5, title: 'Upload brokerage statement' }] } }));
    if (b.confirmations) approved = b.confirmations;
    jobStage.j1 = String(b.stage_id);
    return Promise.resolve(ok({ data: { id: 'j1', pipeline_stage_id: b.stage_id } }));
  }
  if (p === '/documents') return Promise.resolve(ok({ data: [{ id: 3, name: 'W-2.pdf' }], meta: {} }));
  return Promise.resolve(err(404, { message: 'no route ' + p }));
}

let base, server, wps;
const OWNER = 'owner@stratvian.com', PREP = 'maya@stratvian.com', MGR = 'mgr@stratvian.com';
function as(email, role, groups) { config.dev.email = email; config.dev.role = role; config.dev.returnGroups = groups || ['general', 'stratvian', 'employee']; }
async function call(method, p, body) {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', 'x-csrf-token': csrfFor(config.dev.email) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
}
const op = o => call('POST', '/workpapers/api/db/op', o);
const wait = ms => new Promise(r => setTimeout(r, ms));

test.before(async () => {
  store.setDb(new FakeFirestore());
  wps = memoryStore();
  const fake = makeFakeDrive(['rootGeneral0001', 'rootStratvian01', 'rootEmployee001']);
  const taxdome = makeTaxDome({ subdomain: 'stratvian', apiKey: 'test-key', fetch: fakeTd, sleep: async () => {} });
  server = createApp({ taxdome, workpapers: { store: wps, drive: makeDrive({ roots: { general: 'rootGeneral0001', stratvian: 'rootStratvian01', employee: 'rootEmployee001' }, request: fake.request }), takeSlot: async () => true, streamSeconds: 5 } }).listen(0);
  base = 'http://127.0.0.1:' + server.address().port;
  await wps.setDoc('kpiStaff/' + PREP, { name: 'Maya Test', level: 'Associate', managerEmail: MGR });
  await wps.setDoc('workpapers/w1', { lastName: 'Test-Smith', firstName: 'Pat', client: 'Test-Smith, Pat', taxYear: 2025, filingStatus: 'Single', status: 'Not started', returnGroup: 'general', taxdome: { clientId: 500, name: 'Test-Smith, Pat' } });
  await wps.setDoc('workpapers/w2', { lastName: 'Secret', client: 'Secret, Emp', taxYear: 2025, filingStatus: 'Single', status: 'Not started', returnGroup: 'employee', taxdome: { clientId: 900, name: 'Other Co' } });
});
test.after(() => { server.closeAllConnections && server.closeAllConnections(); server.close(); });

test('the query string and TaxDome\'s approval answer', () => {
  assert.strictEqual(toQuery({ filter: { client_id: { eq: '5' } }, limit: 200, fields: ['a'], intent: 'x' }), 'filter[client_id][eq]=5&limit=200');
  assert.strictEqual(toQuery({ filter: { job_id: { in: ['1', '2'] } } }, true), 'filter[job_id][in][]=1&filter[job_id][in][]=2');
  const c = readConfirmation({ need_confirmation: { automations: [{ id: 1, title: 'Send invoice' }], organizers: [{ id: 2, name: '2025 organizer' }] } });
  assert.deepStrictEqual(c.automations, [{ id: 1, label: 'Send invoice' }]);
  assert.deepStrictEqual(approvals(c), { automations: [{ id: 1, perform: true }], organizers: [{ id: 2 }] });
});

test('the key is sent as a bearer token, writes carry an idempotency key, and a bad key reads plainly', async () => {
  const td = makeTaxDome({ subdomain: 'stratvian', apiKey: 'test-key', fetch: fakeTd });
  const me = await td.get('/me', {});
  assert.strictEqual(me.data.first_name, 'Levi');
  const bad = makeTaxDome({ subdomain: 'stratvian', apiKey: 'nope', fetch: fakeTd });
  await assert.rejects(bad.get('/me', {}), e => e.code === 'needs_reauth');
  assert.strictEqual(makeTaxDome({ env: {} }).configured, false);
  let tries = 0;
  const busy = makeTaxDome({ subdomain: 'x', apiKey: 'k', sleep: async () => {}, fetch: async () => (++tries < 2 ? { ok: false, status: 429, headers: new Map([['retry-after', '1']]), text: async () => '' } : { ok: true, status: 200, headers: new Map(), text: async () => '{"data":[]}' }) });
  await busy.get('/clients', {});
  assert.strictEqual(tries, 2);
});

test('Workpapers sees TaxDome only for clients linked to workpapers it can see', async () => {
  as(PREP, 'Preparer', ['general']);
  let r = await call('POST', '/workpapers/api/mcp/call', { server: 'Taxdome', tool: 'v4_documents_list', input: { filter: { client_id: { eq: '500' } } } });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.strictEqual(r.body.payload.data[0].name, 'W-2.pdf');
  r = await call('POST', '/workpapers/api/mcp/call', { server: 'Taxdome', tool: 'v4_documents_list', input: { filter: { client_id: { eq: '900' } } } });
  assert.strictEqual(r.status, 400); assert.strictEqual(r.body.code, 'not_granted');
  // Client search hands back names only.
  r = await call('POST', '/workpapers/api/mcp/call', { server: 'Taxdome', tool: 'v4_clients_list', input: { search: 'Test' } });
  assert.deepStrictEqual(Object.keys(r.body.payload.data[0]).sort(), ['account_name', 'account_type', 'id']);
  // No writes through the bridge.
  r = await call('POST', '/workpapers/api/mcp/call', { server: 'Taxdome', tool: 'v4_jobs_move', input: { id: 'j1' } });
  assert.strictEqual(r.status, 400);
});

test('a milestone moves the TaxDome job; automations wait for a manager to approve', async () => {
  as(OWNER, 'Owner');
  assert.strictEqual((await call('POST', '/api/admin/taxdome/stages', { stageMap: { 1: { review: '12', signed: '13' } } })).status, 200);
  assert.strictEqual((await call('POST', '/api/admin/taxdome/stages', { stageMap: { 1: { review: '22' } } })).status, 400); // a stage from another pipeline
  as(PREP, 'Preparer', ['general']);
  await op({ op: 'update', path: 'workpapers/w1', data: { status: 'In review' } });
  await wait(30);
  let j = await call('GET', '/workpapers/api/taxdome/job?wpId=w1');
  assert.strictEqual(j.body.move.state, 'needs_approval', JSON.stringify(j.body.move));
  assert.deepStrictEqual(j.body.move.confirm.automations.map(a => a.label), ['Email client: your return is in review']);
  assert.strictEqual(jobStage.j1, '11');
  assert.strictEqual(j.body.canApprove, false);
  assert.strictEqual((await call('POST', '/workpapers/api/taxdome/approve', { wpId: 'w1' })).status, 403);
  as(MGR, 'Admin', ['general']);
  assert.strictEqual((await call('POST', '/workpapers/api/taxdome/approve', { wpId: 'w1' })).status, 200);
  assert.strictEqual(jobStage.j1, '12');
  assert.deepStrictEqual(approved, { automations: [{ id: 77, perform: true }], tasks: [{ id: 5 }] });
  j = await call('GET', '/workpapers/api/taxdome/job?wpId=w1');
  assert.strictEqual(j.body.move.state, 'moved');
  const mv = calls.filter(c => c.p === '/jobs/j1/move');
  assert.ok(mv.every(c => c.headers['Idempotency-Key']), 'every move has an idempotency key');
  // A move TaxDome takes straight away.
  needConfirm = false;
  await op({ op: 'update', path: 'workpapers/w1', data: { status: 'Signed off' } });
  await wait(30);
  assert.strictEqual(jobStage.j1, '13');
});

test('the job board: managers see the firm, preparers their own; Pod & Firm counts jobs per person', async () => {
  // The job screens are off by default until the firm turns them on.
  process.env.TAXDOME_JOBS = 'on';
  test.after(() => { delete process.env.TAXDOME_JOBS; });
  as(MGR, 'Admin', ['general']);
  let r = await call('GET', '/workpapers/api/taxdome/jobs?refresh=1');
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.strictEqual(r.body.jobs.length, 2);
  const j1 = r.body.jobs.find(j => j.id === 'j1');
  assert.deepStrictEqual(j1.assignees, [{ name: 'Maya Test', email: PREP }]);
  assert.strictEqual(j1.overdue, true);
  assert.strictEqual(j1.workpapers[0].id, 'w1');
  assert.ok(calls.some(c => c.p === '/job_assignments' && /in%5D%5B%5D|in\]\[\]/.test(c.q)), 'fell back to the a[]= list form');
  as(PREP, 'Preparer', ['general']);
  r = await call('GET', '/workpapers/api/taxdome/jobs');
  assert.deepStrictEqual(r.body.jobs.map(j => j.id), ['j1']);
  as(MGR, 'Admin', ['general']);
  const pod = await call('GET', '/workpapers/api/kpi/pod');
  assert.strictEqual(pod.body.tdOn, true);
  assert.deepStrictEqual(pod.body.rows.find(x => x.who === PREP).td, { open: 1, overdue: 1 });
});

test('Admin shows the connection; Tax Plans finds TaxDome clients', async () => {
  as(OWNER, 'Owner');
  const a = await call('GET', '/api/admin/taxdome');
  assert.strictEqual(a.body.ok, true);
  assert.strictEqual(a.body.me.name, 'Levi Collins');
  assert.ok(a.body.stages.length >= 5);
  assert.ok(!JSON.stringify(a.body).includes('test-key'));
  const c = await call('GET', '/api/taxdome/clients?q=Test');
  assert.deepStrictEqual(c.body.clients, [{ id: '500', name: 'Test-Smith, Pat', type: 'individual' }]);
  as('viewer@stratvian.com', 'Viewer');
  assert.strictEqual((await call('GET', '/api/taxdome/clients?q=Test')).status, 403);
  assert.strictEqual((await call('GET', '/api/admin/taxdome')).status, 403);
});
