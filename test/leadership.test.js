'use strict';
/* Stratvian Leadership (HubSpot, read-only): engagements sent, signed and paid. */
process.env.AUTH_MODE = 'dev';
process.env.DEV_USER_EMAIL = 'owner@stratvian.com';
process.env.CSRF_SECRET = 'x'.repeat(40);
delete process.env.K_SERVICE;

const test = require('node:test');
const assert = require('node:assert');
const { FakeFirestore } = require('./fakeFirestore');
const store = require('../src/store');
const { config } = require('../src/config');
const { createApp } = require('../src/server');
const { memoryStore } = require('../src/workpapers/store');
const { makeHubSpot } = require('../src/hubspot');
const { build, stageKinds } = require('../src/apps/leadership');

const NOW = '2026-12-03T12:00:00Z';
const D = s => String(Date.parse(s));
const assoc = (type, list) => ({ [type]: { results: list.map(id => ({ id: String(id), type: 'x' })) } });
const PIPES = [{
  id: 'tax', label: 'Tax Compliance - New Engagement', stages: [
    { id: 's1', label: 'Discovery', displayOrder: 0, metadata: { isClosed: 'false', probability: '0.1' } },
    { id: 's2', label: 'EL Sent/ Awaiting Signature', displayOrder: 1, metadata: { isClosed: 'false', probability: '0.5' } },
    { id: 's3', label: 'EL Signed', displayOrder: 2, metadata: { isClosed: 'false', probability: '0.9' } },
    { id: 's4', label: 'Onboarding', displayOrder: 3, metadata: { isClosed: 'true', probability: '1' } },
    { id: 'lost', label: 'Closed Lost', displayOrder: 4, metadata: { isClosed: 'true', probability: '0' } },
  ],
}, {
  id: 'cs', label: 'Cost Segregation', stages: [
    { id: 'c1', label: 'Proposal', displayOrder: 0, metadata: { isClosed: 'false', probability: '0.3' } },
    { id: 'c2', label: 'Engagement Signed', displayOrder: 1, metadata: { isClosed: 'false', probability: '0.8' } },
    { id: 'c3', label: 'Invoice Sent', displayOrder: 2, metadata: { isClosed: 'false', probability: '0.9' } },
    { id: 'c4', label: 'Invoice Paid', displayOrder: 3, metadata: { isClosed: 'true', probability: '1' } },
  ],
}];
const deal = (id, stage, pipe, extra = {}, assocs = {}) => ({ id, properties: Object.assign({ dealname: 'Deal ' + id, pipeline: pipe || 'tax', dealstage: stage, amount: '1000', hubspot_owner_id: '7', createdate: '2026-10-01T00:00:00Z' }, extra), associations: assocs });
const DATA = {
  pipelines: PIPES,
  owners: [{ id: '7', firstName: 'Levi', lastName: 'Collins', email: 'levi@stratvian.com' }, { id: '8', firstName: 'Justin', lastName: 'Rupple' }],
  companies: [{ id: '100', properties: { name: 'Acme LLC' } }, { id: '101', properties: { name: 'Loose Co' } }],
  deals: [
    deal('1', 's1'), // not sent
    deal('2', 's2', 'tax', {}, assoc('quotes', ['q2'])), // quote published, awaiting signature
    deal('3', 's2', 'tax', {}, Object.assign(assoc('quotes', ['q3']), assoc('invoices', ['i3']), assoc('companies', ['100']))), // signed by quote, invoice open
    deal('4', 's4', 'tax', { hubspot_owner_id: '8' }, assoc('invoices', ['i4'])), // won stage, paid
    deal('5', 'lost'), // lost
    deal('6', 'c4', 'cs'), // paid stage, no invoice
    deal('7', 's1', 'tax', { engagement_letter_signed_date: '2026-11-01' }), // signed by EL date
  ],
  quotes: [
    { id: 'q2', properties: { hs_status: 'APPROVAL_NOT_NEEDED', hs_quote_esign_status: 'PENDING_SIGNATURE', hs_last_published_date: D('2026-11-01T00:00:00Z'), hs_quote_amount: '2500' } },
    { id: 'q3', properties: { hs_status: 'ACCEPTED', hs_quote_esign_status: 'SIGNED', hs_last_published_date: D('2026-10-05T00:00:00Z'), hs_esign_date: D('2026-10-15T00:00:00Z') } },
  ],
  invoices: [
    { id: 'i3', properties: { hs_number: 'INV-3', hs_invoice_status: 'open', hs_amount_billed: '1000', hs_amount_paid: '0', hs_balance_due: '1000', hs_invoice_date: '2026-10-20', hs_due_date: '2026-11-03' } },
    { id: 'i4', properties: { hs_number: 'INV-4', hs_invoice_status: 'paid', hs_amount_billed: '800', hs_amount_paid: '800', hs_balance_due: '0', hs_invoice_date: '2026-11-01', hs_payment_date: '2026-11-11' } },
    { id: 'i9', properties: { hs_number: 'INV-9', hs_invoice_status: 'open', hs_amount_billed: '300', hs_balance_due: '300', hs_invoice_date: '2026-11-25', hs_due_date: '2026-12-10' }, associations: assoc('companies', ['101']) },
    { id: 'i10', properties: { hs_number: 'INV-10', hs_invoice_status: 'voided', hs_amount_billed: '999', hs_balance_due: '999' } },
  ],
};

test('stages: a stage counts as sent / signed / paid from its label onward, and lost is never signed', () => {
  const k = stageKinds(PIPES);
  assert.deepStrictEqual([k.tax.stages.s1.sent, k.tax.stages.s2.sent, k.tax.stages.s2.signed, k.tax.stages.s3.signed, k.tax.stages.s4.signed], [false, true, false, true, true]);
  assert.strictEqual(k.tax.stages.lost.signed, false);
  assert.deepStrictEqual([k.cs.stages.c2.signed, k.cs.stages.c3.paid, k.cs.stages.c4.paid], [true, false, true]);
});

test('build: each deal is sent, signed and paid from quotes, stages, EL dates and invoices', () => {
  const b = build(Object.assign({ now: NOW }, DATA));
  const r = Object.fromEntries(b.deals.map(x => [x.id, x]));
  assert.strictEqual(r['1'].status, 'Not sent');
  assert.strictEqual(r['2'].status, 'Awaiting signature'); assert.strictEqual(r['2'].sentAt, '2026-11-01'); assert.strictEqual(r['2'].waitingDays, 33);
  assert.strictEqual(r['3'].status, 'Signed – invoiced'); assert.strictEqual(r['3'].daysToSign, 10); assert.strictEqual(r['3'].balance, 1000); assert.strictEqual(r['3'].company, 'Acme LLC');
  assert.strictEqual(r['4'].status, 'Paid'); assert.strictEqual(r['4'].owner, 'Justin Rupple');
  assert.strictEqual(r['5'].status, 'Lost');
  assert.strictEqual(r['6'].status, 'Paid');
  assert.strictEqual(r['7'].status, 'Signed – not invoiced');
  const T = b.totals;
  assert.deepStrictEqual([T.deals, T.lost, T.notSent, T.awaiting, T.signed, T.paid, T.signedNotInvoiced], [7, 1, 1, 1, 4, 2, 1]);
  assert.strictEqual(T.openInvoices, 2); assert.strictEqual(T.openBalance, 1300); // the voided one doesn't count; the loose one does
  assert.strictEqual(T.overdueInvoices, 1); assert.strictEqual(T.overdueBalance, 1000);
  assert.strictEqual(T.collectedYtd, 800); assert.strictEqual(T.avgDaysToPay, 10); assert.strictEqual(T.looseInvoices, 1);
  assert.strictEqual(b.openInvoices[0].number, 'INV-3'); assert.strictEqual(b.openInvoices[0].daysOverdue, 31);
  assert.strictEqual(b.openInvoices[1].company, 'Loose Co'); assert.strictEqual(b.openInvoices[1].deal, '');
  assert.deepStrictEqual(b.aging.map(a => a.count), [1, 0, 1, 0, 0]);
  assert.strictEqual(b.byMonth.length, 12); assert.strictEqual(b.byMonth[11].month, '2026-12');
  assert.strictEqual(b.byMonth.find(m => m.month === '2026-11').collected, 800);
  const tax = b.byPipeline.find(p => p.key === 'Tax Compliance - New Engagement');
  assert.deepStrictEqual([tax.deals, tax.lost, tax.signed, tax.awaiting], [6, 1, 3, 1]);
});

/* ---------- Routes, with a fake HubSpot ---------- */
function fakeHubSpotFetch(calls) {
  const page = (results) => ({ ok: true, status: 200, json: async () => ({ results }), headers: { get: () => null } });
  return async (url, init) => {
    calls.push({ url, method: init.method, auth: init.headers.Authorization });
    const u = new URL(url);
    if (init.method !== 'GET' && !/\/batch\/read$/.test(u.pathname)) throw new Error('write attempted: ' + url);
    if (u.pathname === '/crm/v3/objects/deals') return page(DATA.deals);
    if (u.pathname === '/crm/v3/objects/quotes') return page(DATA.quotes);
    if (u.pathname === '/crm/v3/objects/invoices') return page(DATA.invoices);
    if (u.pathname === '/crm/v3/objects/companies') return page([]);
    if (u.pathname === '/crm/v3/objects/companies/batch/read') return page(DATA.companies);
    if (u.pathname === '/crm/v3/pipelines/deals') return page(DATA.pipelines);
    if (u.pathname === '/crm/v3/owners/') return page(DATA.owners);
    return { ok: false, status: 404, json: async () => ({ message: 'nope' }), headers: { get: () => null } };
  };
}
let base, server, base2, server2; const calls = [];
function as(email, role) { config.dev.email = email; config.dev.role = role; config.dev.returnGroups = ['general']; }
const get = async (b, p) => { const r = await fetch(b + p, { redirect: 'manual' }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { /* html */ } return { status: r.status, body: j, text: t }; };

test.before(async () => {
  store.setDb(new FakeFirestore());
  const hubspot = makeHubSpot({ token: 'test-token', portalId: '20728781', fetch: fakeHubSpotFetch(calls) });
  const wp = { store: memoryStore(), callClaude: async () => ({ text: '' }), takeSlot: async () => true };
  server = createApp({ clock: () => NOW, hubspot, workpapers: wp }).listen(0);
  base = 'http://127.0.0.1:' + server.address().port;
  server2 = createApp({ clock: () => NOW, hubspot: makeHubSpot({ env: {} }), workpapers: Object.assign({}, wp, { store: memoryStore() }) }).listen(0);
  base2 = 'http://127.0.0.1:' + server2.address().port;
});
test.after(() => { for (const s of [server, server2]) { s.closeAllConnections && s.closeAllConnections(); s.close(); } });

test('leadership: owners get the tracker; it only reads HubSpot and links to the records', async () => {
  as('owner@stratvian.com', 'Owner');
  const r = await get(base, '/api/leadership/engagements');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.configured, true);
  assert.strictEqual(r.body.totals.signed, 4);
  assert.match(r.body.deals.find(d => d.id === '3').url, /app\.hubspot\.com\/contacts\/20728781\/record\/0-3\/3$/);
  assert.ok(calls.length > 0);
  assert.ok(calls.every(c => c.method === 'GET' || /batch\/read$/.test(c.url)));
  assert.ok(calls.every(c => c.auth === 'Bearer test-token'));
  assert.doesNotMatch(r.text, /test-token/);
  const page = await get(base, '/leadership');
  assert.strictEqual(page.status, 200); assert.match(page.text, /Stratvian Leadership/); assert.doesNotMatch(page.text, /test-token/);
});

test('leadership: admins, preparers and viewers can\'t open it', async () => {
  for (const role of ['Admin', 'Preparer', 'Viewer']) {
    as('someone@stratvian.com', role);
    assert.strictEqual((await get(base, '/api/leadership/engagements')).status, 403, role);
    assert.strictEqual((await get(base, '/leadership')).status, 403, role);
  }
});

test('admin > HubSpot: shows what the key can read; not connected says so', async () => {
  as('admin@stratvian.com', 'Admin');
  const r = await get(base, '/api/admin/hubspot');
  assert.strictEqual(r.status, 200); assert.strictEqual(r.body.ok, true); assert.strictEqual(r.body.reads.length, 6);
  const off = await get(base2, '/api/admin/hubspot');
  assert.strictEqual(off.body.configured, false);
  as('owner@stratvian.com', 'Owner');
  assert.strictEqual((await get(base2, '/api/leadership/engagements')).body.configured, false);
  as('prep@stratvian.com', 'Preparer');
  assert.strictEqual((await get(base, '/api/admin/hubspot')).status, 403);
});
