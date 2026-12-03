'use strict';
/* Document Vault (opens Google Drive) and the Tax Compliance Dashboard. */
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
const { createApp } = require('../src/server');
const { memoryStore } = require('../src/workpapers/store');
const { makeDrive } = require('../src/workpapers/drive');
const { build, dueDates, formOf } = require('../src/apps/dashboard');

const ROOTS = { general: 'rootGeneral0001', stratvian: 'rootStratvian01', employee: 'rootEmployee001' };
const fake = makeFakeDrive(Object.values(ROOTS));
const wpStore = memoryStore();
let base, server;
function as(email, role, groups) { config.dev.email = email; config.dev.role = role; config.dev.returnGroups = groups || ['general']; }
const get = async p => { const r = await fetch(base + p, { redirect: 'manual' }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { /* html */ } return { status: r.status, body: j, text: t, location: r.headers.get('location') }; };

test.before(async () => {
  store.setDb(new FakeFirestore());
  const at = '2026-03-01T00:00:00Z';
  const w = (id, d) => wpStore.setDoc('workpapers/' + id, Object.assign({ taxYear: 2025, status: 'Not started', returnGroup: 'general', createdBy: 'prep@stratvian.com', createdAt: at }, d));
  await w('smith-2025', { lastName: 'Smith', firstName: 'Pat', filingStatus: 'Married Filing Jointly', status: 'In prep' });
  await w('lee-2025', { lastName: 'Lee', firstName: 'Sam', filingStatus: 'Single', status: 'Signed off', preparedBy: 'prep@stratvian.com' });
  await w('acme-2025', { businessName: 'Acme LLC', filingStatus: 'S Corporation (1120-S)', status: 'In review', returnGroup: 'stratvian' });
  await w('emp-2025', { lastName: 'Staff', firstName: 'Jo', filingStatus: 'Single', returnGroup: 'employee' });
  await w('practice-2025', { lastName: 'Sample', firstName: 'X', filingStatus: 'Single', sample: true });
  await w('smith-2024', { lastName: 'Smith', firstName: 'Pat', filingStatus: 'Married Filing Jointly', taxYear: 2024, status: 'Signed off' });
  await wpStore.setDoc('data/reviewer/signoff/lee-2025', { by: 'owner@stratvian.com', at });
  await wpStore.setDoc('kpiReturns/lee-2025', { wpId: 'lee-2025', preparer: 'prep@stratvian.com', reviewer: 'owner@stratvian.com', units: 1.5, cycleDays: 4, review1At: at, sendBacks: 1, events: [] });
  await wpStore.setDoc('kpiStaff/prep@stratvian.com', { name: 'Pat Preparer', level: 'Associate' });
  server = createApp({ clock: () => '2026-04-01T12:00:00Z', workpapers: { store: wpStore, drive: makeDrive({ roots: ROOTS, request: fake.request }), callClaude: async () => ({ text: '' }), takeSlot: async () => true } }).listen(0);
  base = 'http://127.0.0.1:' + server.address().port;
});
test.after(() => { server.closeAllConnections && server.closeAllConnections(); server.close(); });

/* ---------- Document Vault ---------- */
test('vault: someone in one return group goes straight to that Drive folder', async () => {
  as('prep@stratvian.com', 'Preparer', ['general']);
  const r = await get('/vault');
  assert.equal(r.status, 302);
  assert.equal(r.location, 'https://drive.google.com/drive/folders/' + ROOTS.general);
});
test('vault: someone in several groups goes to the shared drive', async () => {
  as('owner@stratvian.com', 'Owner', ['general', 'stratvian', 'employee']);
  const r = await get('/vault');
  assert.equal(r.status, 302);
  assert.equal(r.location, 'https://drive.google.com/drive/folders/sharedDrive01');
});

/* ---------- Tax Compliance Dashboard ---------- */
test('dashboard: due dates by form, moved off weekends', () => {
  assert.equal(formOf('S Corporation (1120-S)'), '1120-S');
  assert.equal(formOf('Partnership (1065)'), '1065');
  assert.equal(formOf('Married Filing Jointly'), '1040');
  assert.deepEqual(dueDates('1040', 2025), { original: '2026-04-15', extended: '2026-10-15' });
  assert.deepEqual(dueDates('1120-S', 2025), { original: '2026-03-16', extended: '2026-09-15' }); // Mar 15, 2026 is a Sunday
  assert.deepEqual(dueDates('1065', 2026), { original: '2027-03-15', extended: '2027-09-15' });
});

test('dashboard: the page loads for any role, with the apps menu', async () => {
  as('viewer@stratvian.com', 'Viewer', ['general']);
  const r = await get('/dashboard');
  assert.equal(r.status, 200);
  assert.match(r.text, /Tax Compliance Dashboard/);
  assert.match(r.text, /window\.CURRENT_USER/);
  assert.doesNotMatch(r.text, /<!--BOOT-->/);
});

test('dashboard: counts only the return groups this person can see, and leaves out practice files', async () => {
  as('prep@stratvian.com', 'Preparer', ['general']);
  let r = await get('/api/dashboard');
  assert.equal(r.status, 200);
  const D = r.body;
  assert.equal(D.year, 2025);
  assert.deepEqual(D.years, [2025, 2024]);
  assert.deepEqual(D.rows.map(x => x.client).sort(), ['Lee, Sam', 'Smith, Pat']);
  assert.equal(D.totals.total, 2);
  assert.equal(D.totals.stages['In prep'], 1);
  assert.equal(D.totals.stages.Delivered, 1); // the reviewer's final sign-off is on it
  assert.equal(D.totals.done, 1);
  const lee = D.rows.find(x => x.id === 'lee-2025');
  assert.equal(lee.preparerName, 'Pat Preparer');
  assert.equal(lee.units, 1.5);
  assert.equal(lee.rounds, 2);
  const smith = D.rows.find(x => x.id === 'smith-2025');
  assert.equal(smith.next.date, '2026-04-15');
  assert.equal(smith.flag, 'Due in 14 days');
  assert.deepEqual(D.groups.map(g => g.key), ['general']);
  assert.equal(D.taxdome.configured, false);
  // Asking for a group they're not in is ignored.
  r = await get('/api/dashboard?group=employee');
  assert.equal(r.body.totals.total, 2);
  r = await get('/api/dashboard?year=2024');
  assert.equal(r.body.totals.total, 1);
});

test('dashboard: owners see every group and can narrow to one', async () => {
  as('owner@stratvian.com', 'Owner', ['general', 'stratvian', 'employee']);
  let r = await get('/api/dashboard');
  assert.equal(r.body.totals.total, 4);
  assert.equal(r.body.byForm.find(f => f.key === '1120-S').stages['In review'], 1);
  r = await get('/api/dashboard?group=stratvian');
  assert.deepEqual(r.body.rows.map(x => x.client), ['Acme LLC']);
  assert.equal(r.body.rows[0].next.kind, 'Extended');
  assert.equal(r.body.rows[0].flag, null);
});

test('dashboard: TaxDome jobs, the firm for managers and only their own for everyone else', () => {
  const jobs = { at: '2026-04-01T12:00:00Z', jobs: [
    { pipeline: 'Tax', stage: 'Prep', overdue: true, assignees: [{ email: 'prep@stratvian.com' }] },
    { pipeline: 'Tax', stage: 'Review', overdue: false, assignees: [{ email: 'rev@stratvian.com' }] }] };
  const base0 = { wps: [], rets: [], signoffs: new Set(), roster: {}, today: '2026-04-01', jobs };
  const mine = build(Object.assign({ user: { email: 'prep@stratvian.com', role: 'Preparer', returnGroups: ['general'] } }, base0)).taxdome;
  assert.equal(mine.scope, 'mine'); assert.equal(mine.open, 1); assert.equal(mine.overdue, 1);
  const firm = build(Object.assign({ user: { email: 'o@stratvian.com', role: 'Admin', returnGroups: ['general'] } }, base0)).taxdome;
  assert.equal(firm.scope, 'firm'); assert.equal(firm.open, 2); assert.equal(firm.byStage.length, 2);
});

/* ---------- Performance ---------- */
test('performance: its own page for Workpapers users, with the scoring screens loaded in page mode', async () => {
  as('prep@stratvian.com', 'Preparer', ['general']);
  const r = await get('/performance');
  assert.equal(r.status, 200);
  assert.match(r.text, /window\.KPI_PAGE = /);
  assert.match(r.text, /\/workpapers\/kpi\.js/);
  assert.match(r.text, /window\.CURRENT_USER/);
  const js = await get('/workpapers/kpi.js');
  assert.match(js.text, /function vMine\(\)/);
  assert.match(js.text, /function weekChart\(/);
  // The Workpapers sidebar keeps one way in, and no TaxDome Jobs.
  assert.match(js.text, /data-v="perf"/);
  assert.doesNotMatch(js.text, /TDX\.nav\(/);
});

test('dashboard: TaxDome jobs stay off until TAXDOME_JOBS=on', async () => {
  const { jobsOn } = require('../src/taxdome');
  assert.equal(jobsOn({}), false);
  assert.equal(jobsOn({ TAXDOME_JOBS: 'on' }), true);
  as('owner@stratvian.com', 'Owner', ['general', 'stratvian', 'employee']);
  const r = await get('/api/dashboard');
  assert.equal(r.body.taxdome.off, true);
});

/* ---------- StratUs ---------- */
const csrf = () => require('../src/auth').csrfFor(config.dev.email);
const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf() }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
test('stratus: everyone reads the pages; only owners and admins edit; reset brings back the original', async () => {
  as('viewer@stratvian.com', 'Viewer', ['general']);
  assert.equal((await get('/stratus')).status, 200);
  let r = await get('/api/stratus');
  assert.equal(r.status, 200);
  assert.equal(r.body.canEdit, false);
  assert.deepEqual(r.body.pages.map(p => p.key), ['home', 'get-started', 'benefits', 'comms', 'crm', 'faqs', 'glossary', 'core-value-award']);
  const ben = r.body.pages.find(p => p.key === 'benefits');
  assert.match(ben.md, /\$100\.08/);
  assert.equal(ben.edited, false);
  // No passwords in the starting copy.
  assert.ok(!r.body.pages.some(p => /Delavanrocks/i.test(p.md)));
  assert.equal((await post('/api/stratus', { key: 'faqs', md: '# FAQs\nhi' })).status, 403);
  as('admin@stratvian.com', 'Admin', ['general']);
  assert.equal((await post('/api/stratus', { key: 'nope', md: 'x' })).status, 400);
  assert.equal((await post('/api/stratus', { key: 'faqs', md: '   ' })).status, 400);
  assert.equal((await post('/api/stratus', { key: 'faqs', md: '# FAQs\n## Wifi password\nAsk the front desk' })).status, 200);
  r = await get('/api/stratus');
  const faqs = r.body.pages.find(p => p.key === 'faqs');
  assert.equal(faqs.edited, true); assert.equal(faqs.updatedBy, 'admin@stratvian.com'); assert.match(faqs.md, /front desk/);
  assert.equal((await post('/api/stratus', { key: 'faqs', reset: true })).status, 200);
  r = await get('/api/stratus');
  assert.equal(r.body.pages.find(p => p.key === 'faqs').edited, false);
});
