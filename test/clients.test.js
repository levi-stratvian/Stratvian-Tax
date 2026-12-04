'use strict';
/* Stratvian Leadership: client capacity and onboarding (TaxDome, read-only). */
const test = require('node:test');
const assert = require('node:assert');
const { buildClients, groupClients, returnType, sizeOf } = require('../src/apps/clients');

const NOW = '2026-12-04T12:00:00Z';
const STAGES = [
  { id: 1, title: 'Prepare', pipeline: 'Tax Return - 1040', order: 1 },
  { id: 2, title: 'Prepare', pipeline: 'Tax Return - 1120S', order: 1 },
  { id: 3, title: 'Prepare', pipeline: 'Tax Return - 1040 (Employee Benefit)', order: 1 },
  { id: 4, title: 'Q1', pipeline: 'Quarterly Planning - Personal + Business', order: 1 },
  { id: 5, title: 'Initial review', pipeline: 'Onboarding', order: 1 },
  { id: 6, title: 'Proposal sent', pipeline: 'Onboarding', order: 2 },
  { id: 7, title: 'Review', pipeline: 'Tax Return - R&D Tax Credit Review', order: 1 },
];
const TD = {
  stages: STAGES,
  members: [{ type: 'Employee', id: '1', name: 'Dugan Sanders' }, { type: 'Employee', id: '2', name: 'Aman Amani' }, { type: 'Employee', id: '3', name: 'Clover Stout' }],
  tags: [{ id: 10, name: 'Stratvian Team' }, { id: 11, name: 'BNI Referral - Dina Y.' }, { id: 12, name: 'Prospect' }],
  clientsAll: [
    { id: 1, account_name: 'Smith, Pat', account_type: 'individual', tag_ids: [11] },
    { id: 2, account_name: 'Smith Plumbing LLC', company_name: 'Smith Plumbing LLC', account_type: 'company', tag_ids: [] },
    { id: 3, account_name: 'Lee, Sam', account_type: 'individual', tag_ids: [] },
    { id: 4, account_name: 'Staff, Jo', account_type: 'individual', tag_ids: [10] },
    { id: 5, account_name: 'Prospect, New', account_type: 'individual', tag_ids: [12] },
    { id: 6, account_name: 'Old, Archived', account_type: 'individual', tag_ids: [], archived_at: '2026-01-01' },
  ],
  links: [{ client_id: 1, contact_id: 100 }, { client_id: 2, contact_id: 100 }, { client_id: 3, contact_id: 101 }, { client_id: 4, contact_id: 102 }, { client_id: 5, contact_id: 103 }],
  proposals: [
    // Smiths signed this month: a new client.
    { id: 900, client_id: 1, state: 'signed', created_at: '2026-12-01T10:00:00Z', signatures: [{ signed_at: '2026-12-02T10:00:00Z' }] },
    { id: 901, client_id: 3, state: 'signed', created_at: '2025-10-01T10:00:00Z', signatures: [{ signed_at: '2025-10-03T10:00:00Z' }] },
  ],
  bills: [
    // Smith: a monthly plan of $600 = $7,200 a year.
    { id: 1, client_id: 1, amount: 600, status: 'paid', recurring_invoice_id: 77, created_at: '2026-12-02T10:00:00Z', posted_at: '2026-10-03T00:00:00Z' },
    { id: 2, client_id: 1, amount: 600, status: 'posted', recurring_invoice_id: 77, created_at: '2026-12-02T10:00:00Z', posted_at: '2026-11-03T00:00:00Z' },
    // Lee: $2,500 billed this year, no plan.
    { id: 3, client_id: 3, amount: 2500, status: 'paid', created_at: '2026-03-01T00:00:00Z', posted_at: '2026-03-01T00:00:00Z' },
  ],
  jobs: [
    { id: 1, client_id: 1, name: '2026 - Smith, Pat', pipeline_stage_id: 1, created_at: '2026-12-03T00:00:00Z' },
    { id: 2, client_id: 2, name: '2026 - Smith Plumbing LLC', pipeline_stage_id: 2, created_at: '2026-12-03T00:00:00Z' },
    { id: 3, client_id: 2, name: 'Planning', pipeline_stage_id: 4, created_at: '2026-12-03T00:00:00Z' },
    { id: 4, client_id: 3, name: '2025 - Lee, Sam', pipeline_stage_id: 1, created_at: '2025-12-03T00:00:00Z' },
    { id: 5, client_id: 3, name: '2024 - Lee, Sam', pipeline_stage_id: 1, created_at: '2024-12-03T00:00:00Z' },
    { id: 6, client_id: 3, name: 'R&D', pipeline_stage_id: 7, created_at: '2026-06-03T00:00:00Z' },
    { id: 7, client_id: 4, name: '2026 - Staff, Jo', pipeline_stage_id: 3, created_at: '2026-12-03T00:00:00Z' },
    { id: 8, client_id: 5, name: 'Onboarding', pipeline_stage_id: 6, created_at: '2026-12-01T00:00:00Z' },
    { id: 9, client_id: 1, name: 'Onboarding', pipeline_stage_id: 5, created_at: '2026-11-20T00:00:00Z', completed_at: '2026-12-02T00:00:00Z' },
  ],
  roles: [{ id: 10505, name: 'Account Manager' }, { id: 10506, name: 'Planning' }, { id: 14491, name: 'Admin' }],
  roleAssignments: [
    { client_id: 1, account_role_id: 10505, actor_type: 'Employee', actor_id: 1 }, { client_id: 1, account_role_id: 14491, actor_type: 'Employee', actor_id: 3 },
    { client_id: 3, account_role_id: 10505, actor_type: 'Employee', actor_id: 2 }, { client_id: 2, account_role_id: 14491, actor_type: 'Employee', actor_id: 2 },
  ],
};

test('relationships: accounts sharing a contact are one relationship', () => {
  const g = groupClients(['1', '2', '3'], [{ client_id: 1, contact_id: 9 }, { client_id: 2, contact_id: 9 }, { client_id: 3, contact_id: 8 }]);
  assert.deepStrictEqual(g.map(x => x.sort()).sort(), [['1', '2'], ['3']]);
  assert.strictEqual(returnType('Tax Return - 1120S'), '1120-S');
  assert.strictEqual(returnType('Tax Return - 1040 (Employee Benefit)'), null);
  assert.strictEqual(returnType('Tax Return - R&D Amendments'), null);
  assert.strictEqual(sizeOf(7200), '$5k–10k'); assert.strictEqual(sizeOf(0), 'Unknown');
});

test('clients: new this month, size, returns, planning, tax manager and onboarding', () => {
  const c = buildClients(TD, { now: NOW });
  assert.strictEqual(c.connected, true);
  const smith = c.relationships.find(r => r.name === 'Smith, Pat');
  assert.deepStrictEqual(smith.accounts.sort(), ['Smith Plumbing LLC', 'Smith, Pat']);
  assert.strictEqual(smith.startMonth, '2026-10'); // first invoice (Oct) is earlier than the signature (Dec)
  assert.strictEqual(smith.fee, 7200); assert.strictEqual(smith.size, '$5k–10k');
  assert.deepStrictEqual(smith.returns, { '1040': 1, '1120-S': 1 }); assert.strictEqual(smith.returnCount, 2);
  assert.deepStrictEqual(smith.planning, ['Personal + Business']);
  assert.strictEqual(smith.manager, 'Dugan Sanders'); assert.strictEqual(smith.referral, 'BNI Dina Y.');
  const lee = c.relationships.find(r => r.name === 'Lee, Sam');
  assert.strictEqual(lee.year, 2025); assert.strictEqual(lee.returnCount, 1); assert.strictEqual(lee.fee, 2500); assert.strictEqual(lee.manager, 'Aman Amani');
  assert.ok(!c.relationships.some(r => r.name === 'Staff, Jo'));
  assert.ok(!c.relationships.some(r => r.name === 'Old, Archived'));
  const pros = c.relationships.find(r => r.name === 'Prospect, New');
  assert.strictEqual(pros.prospect, true); assert.deepStrictEqual(pros.onboarding, ['Proposal sent']);
  assert.strictEqual(c.totals.relationships, 2); assert.strictEqual(c.totals.returns, 3); assert.strictEqual(c.totals.planning, 1);
  assert.strictEqual(c.totals.inOnboarding, 1);
  assert.strictEqual(c.goal, 20);
  const oct = c.byMonth.find(b => b.month === '2026-10');
  assert.strictEqual(oct.clients, 1); assert.strictEqual(oct.fees, 7200); assert.strictEqual(oct.sizes['$5k–10k'], 1);
  assert.strictEqual(c.byMonth.find(b => b.month === '2026-12').started, 1);
  assert.strictEqual(c.byMonth.find(b => b.month === '2026-11').started, 1);
  const dugan = c.capacity.find(x => x.name === 'Dugan Sanders');
  assert.deepStrictEqual([dugan.relationships, dugan.returns, dugan.planning], [1, 2, 1]);
});

test('clients: owners\' goal and capacity settings apply', () => {
  const c = buildClients(TD, { now: NOW, settings: { goal: 25, managers: [{ name: 'Aman Amani', capacity: 60 }] } });
  assert.strictEqual(c.goal, 25); assert.strictEqual(c.byMonth[0].goal, 25);
  assert.deepStrictEqual(c.capacity.map(x => x.name), ['Aman Amani', 'Dugan Sanders']);
  // Without settings, the tax managers are whoever holds the Account Manager role.
  assert.deepStrictEqual(buildClients(TD, { now: NOW }).managers.map(m => m.name), ['Aman Amani', 'Dugan Sanders']);
  assert.strictEqual(c.capacity[0].capacity, 60);
});

test('clients: HubSpot deals join the matching TaxDome relationship or become new clients, by lane', () => {
  const deals = [
    { id: 'd1', name: 'Smith 2026 strategy', company: 'Pat Smith', lane: 'Tax Strategy', pipeline: 'Cost Segregation', signed: true, lost: false, sources: ['HubSpot'], signedAt: '2026-11-10', amount: 9000, owner: 'Justin Rupple' },
    { id: 'd2', name: 'Ng Family 2026', company: 'Ng Family', lane: 'Tax Compliance', pipeline: 'Tax Compliance - New Engagement', signed: true, lost: false, sources: ['HubSpot'], signedAt: '2026-12-01', amount: 4000, owner: 'Levi Collins' },
    { id: 'd3', name: 'Not signed', company: 'Nobody', lane: 'Tax Compliance', signed: false, lost: false, sources: ['HubSpot'], amount: 9999 },
  ];
  const c = buildClients(TD, { now: NOW, deals });
  const smith = c.relationships.find(r => r.name === 'Smith, Pat');
  assert.deepStrictEqual(smith.lanes, ['Tax Compliance', 'Tax Strategy']);
  assert.deepStrictEqual(smith.sources, ['TaxDome', 'HubSpot']);
  assert.strictEqual(smith.laneStart['Tax Strategy'], '2026-11-10');
  assert.strictEqual(smith.tdFee, 7200);
  // Tax Compliance clients come from TaxDome: a HubSpot-only tax deal doesn't add a client.
  assert.ok(!c.relationships.some(r => r.name === 'Ng Family'));
  assert.ok(!c.relationships.some(r => r.name === 'Nobody'));
  // HubSpot alone is enough to build the tracker.
  const h = buildClients(null, { now: NOW, deals });
  assert.strictEqual(h.connected, true); assert.strictEqual(h.taxdome, false);
  assert.strictEqual(h.relationships.length, 2);
  const ng = h.relationships.find(r => r.name === 'Ng Family');
  assert.deepStrictEqual([ng.startMonth, ng.fee, ng.size, ng.lanes[0]], ['2026-12', 4000, '$3k–5k', 'Tax Compliance']);
});

test('clients: planning comes from a planning meeting tag or the Planning Client Type field when there is no planning job (not the Planning role)', () => {
  const t2 = JSON.parse(JSON.stringify(TD));
  t2.roleAssignments.push({ client_id: 3, account_role_id: 10506, actor_type: 'Employee', actor_id: 3 });
  assert.deepStrictEqual(buildClients(t2, { now: NOW }).relationships.find(r => r.name === 'Lee, Sam').planning, []);
  const td = JSON.parse(JSON.stringify(TD));
  td.tags.push({ id: 20, name: 'Planning: Q1 Jan' });
  td.clientsAll.find(c => c.id === 3).tag_ids.push(20);
  const c = buildClients(td, { now: NOW });
  assert.deepStrictEqual(c.relationships.find(r => r.name === 'Lee, Sam').planning, ['Planning']);
  td.clientsAll.find(c => c.id === 3).tag_ids = [];
  td.clientsAll.find(c => c.id === 3).custom_fields = [{ id: 119414, value: 'No planning' }];
  assert.deepStrictEqual(buildClients(td, { now: NOW }).relationships.find(r => r.name === 'Lee, Sam').planning, []);
  td.clientsAll.find(c => c.id === 3).custom_fields = [{ id: 119414, value: 'Personal' }];
  assert.deepStrictEqual(buildClients(td, { now: NOW }).relationships.find(r => r.name === 'Lee, Sam').planning, ['Personal']);
});

test('clients: HubSpot invoices for the same client add to its annual fee', () => {
  const invoices = [{ source: 'HubSpot', company: 'Sam Lee', deal: '', issued: '2026-06-01', billed: 2000 }, { source: 'HubSpot', company: 'Sam Lee', issued: '2025-01-01', billed: 9999 }];
  const c = buildClients(TD, { now: NOW, invoices });
  const lee = c.relationships.find(r => r.name === 'Lee, Sam');
  assert.strictEqual(lee.fee, 4500); assert.strictEqual(lee.size, '$3k–5k');
  assert.deepStrictEqual(lee.sources, ['TaxDome', 'HubSpot']);
});

test('planning gaps: planning sold (HubSpot deal, tag, letter or invoice) but no Quarterly Planning job or meeting tag', () => {
  const td = JSON.parse(JSON.stringify(TD));
  td.tags.push({ id: 30, name: 'Tax Planning' }, { id: 31, name: 'Planning: Q1 Jan' });
  td.clientsAll.find(c => c.id === 3).tag_ids.push(30); // Lee: tagged Tax Planning, nothing set up
  const deals = [
    { id: 'p1', name: '2027 Tax Planning & 2026 Tax Return Preparation - Pat Smith', company: '', lane: 'Tax Compliance', pipeline: 'Tax Compliance - New Engagement', signed: true, lost: false, sources: ['HubSpot'], signedAt: '2026-12-01', amount: 6000 },
    { id: 'p2', name: '2027 Tax Planning & 2026 Tax Return Preparation - Zed Unknown', company: '', lane: 'Tax Compliance', pipeline: 'Tax Compliance - New Engagement', signed: true, lost: false, sources: ['HubSpot'], signedAt: '2026-12-01', amount: 5000 },
  ];
  const c = buildClients(td, { now: NOW, deals });
  const names = c.planningGaps.notSetUp.map(g => g.name);
  assert.ok(names.includes('Lee, Sam'));
  assert.ok(!names.includes('Smith, Pat')); // Smith has a Quarterly Planning job
  assert.deepStrictEqual(c.planningGaps.notInTaxDome.map(g => g.deal), [deals[1].name]);
  // Setting up the meeting tag clears it.
  td.clientsAll.find(c => c.id === 3).tag_ids.push(31);
  assert.ok(!buildClients(td, { now: NOW, deals }).planningGaps.notSetUp.some(g => g.name === 'Lee, Sam'));
});

test('capacity counts TaxDome clients only', () => {
  const deals = [{ id: 's9', name: 'Big strategy', company: 'Strategy Only Co', lane: 'Tax Strategy', pipeline: 'Cost Segregation', signed: true, lost: false, sources: ['HubSpot'], signedAt: '2026-11-01', amount: 20000 }];
  const c = buildClients(TD, { now: NOW, deals });
  assert.ok(c.relationships.some(r => r.name === 'Strategy Only Co'));
  assert.ok(!c.capacity.some(m => m.name === 'No tax manager'));
});

test('matching: HubSpot names match TaxDome names word for word; Finalized onboarding is not "in onboarding"', () => {
  const td = JSON.parse(JSON.stringify(TD));
  td.clientsAll.push({ id: 7, account_name: 'Yeck, Tyson & Holly', account_type: 'individual', tag_ids: [] }, { id: 8, account_name: 'Hussell, John & Alyson Kil', account_type: 'individual', tag_ids: [] });
  td.links.push({ client_id: 7, contact_id: 107 }, { client_id: 8, contact_id: 108 });
  td.jobs.push({ id: 70, client_id: 7, name: '2026 - Yeck', pipeline_stage_id: 1, created_at: '2026-11-17T00:00:00Z' }, { id: 80, client_id: 8, name: '2026 - Hussell', pipeline_stage_id: 1, created_at: '2026-11-03T00:00:00Z' });
  td.stages.push({ id: 9, title: 'Finalized', pipeline: 'Onboarding', order: 9 });
  td.jobs.push({ id: 90, client_id: 3, name: 'Onboarding', pipeline_stage_id: 9, created_at: '2026-11-01T00:00:00Z' });
  const deals = [
    { id: 'y', name: '2027 Tax Planning & 2026 Tax Return Preparation - Yeck, Tyson', company: '', lane: 'Tax Compliance', signed: true, lost: false, sources: ['HubSpot'], signedAt: '2026-11-13', amount: 3500 },
    { id: 'k', name: '2027 Tax Planning & 2026 Tax Return Preparation - Alyson Kil & John Hussell', company: '', lane: 'Tax Compliance', signed: true, lost: false, sources: ['HubSpot'], signedAt: '2026-10-14', amount: 3000 },
  ];
  const c = buildClients(td, { now: NOW, deals });
  assert.strictEqual(c.relationships.find(r => r.name === 'Yeck, Tyson & Holly').fee, 3500);
  assert.strictEqual(c.relationships.find(r => r.name === 'Hussell, John & Alyson Kil').fee, 3000);
  assert.ok(!c.onboardingStages.some(s => s.stage === 'Finalized'));
  assert.strictEqual(c.totals.inOnboarding, 1);
});

test('matching: a HubSpot deal under a business name finds the client whose return jobs name that business', () => {
  const td = JSON.parse(JSON.stringify(TD));
  td.clientsAll.push({ id: 9, account_name: 'Timmins, Mitch & Katie', account_type: 'individual', tag_ids: [] });
  td.links.push({ client_id: 9, contact_id: 109 });
  td.jobs.push({ id: 91, client_id: 9, name: '2026 - Timmins, Mitch & Katie', pipeline_stage_id: 1, created_at: '2026-11-03T00:00:00Z' }, { id: 92, client_id: 9, name: '2026 - Petrichor Constructors, LLC', pipeline_stage_id: 2, created_at: '2026-11-03T00:00:00Z' });
  const deals = [{ id: 'pc', name: '2027 Tax Planning & 2026 Tax Return Preparation - Petrichor Constructors, LLC', company: '', lane: 'Tax Compliance', signed: true, lost: false, sources: ['HubSpot'], signedAt: '2026-10-23', amount: 7000 }];
  const t = buildClients(td, { now: NOW, deals }).relationships.find(r => r.name === 'Timmins, Mitch & Katie');
  assert.strictEqual(t.fee, 7000);
  assert.strictEqual(t.start, '2026-10-23');
});

/* ---------- Projected revenue from contracts ---------- */
const { projectContracted, cycleOf } = require('../src/apps/clients');
test('projection from contracts: annual fee minus billed since Oct 1, on the plan rhythm or last year\'s pattern; not renewed and next year are estimates', () => {
  const now = '2026-12-04T12:00:00Z';
  assert.strictEqual(cycleOf(Date.parse(now)).year, 2026);
  const rel = (name, fee, cycle) => ({ name, fee, prospect: false, sources: ['TaxDome'], manager: 'Dugan Sanders', cycle });
  const C = { relationships: [
    rel('Plan Co', 12000, { tdBilled: 3000, hsBilled: 0, every: 1, engaged: true }),     // 9,000 left, monthly Dec–Sep = 10 slots
    rel('Lump Co', 6000, { tdBilled: 0, hsBilled: 1000, every: null, engaged: true }),   // 5,000 left, on the pattern
    rel('Gone Co', 4000, { tdBilled: 0, hsBilled: 0, every: null, engaged: false }),     // not renewed: estimate
    { name: 'HubSpot only', fee: 9000, prospect: false, sources: ['HubSpot'] },          // not a Tax Compliance contract here
  ] };
  // Last billing year's pattern: everything billed in March.
  const invoices = [{ lane: 'Tax Compliance', issued: '2026-03-15', billed: 100 }];
  const r = projectContracted(C, invoices, { now });
  const by = (kind, client) => r.items.filter(i => i.kind === kind && i.client === client);
  const plan = by('contracted', 'Plan Co');
  assert.strictEqual(plan.length, 10); assert.strictEqual(plan.reduce((s, i) => s + i.amount, 0), 9000);
  const lump = by('contracted', 'Lump Co');
  assert.strictEqual(lump.length, 1); assert.strictEqual(lump[0].when.slice(0, 7), '2027-03'); assert.strictEqual(lump[0].amount, 5000);
  const gone = by('renewal', 'Gone Co').filter(i => i.label.startsWith('Not renewed'));
  assert.strictEqual(gone.reduce((s, i) => s + i.amount, 0), 4000);
  // Oct–Nov 2027 are next billing year: estimates only (the March-only pattern gives them nothing here).
  assert.ok(!r.items.some(i => i.kind === 'contracted' && i.when >= '2027-10-01'));
  assert.ok(!r.items.some(i => i.client === 'HubSpot only'));
  assert.strictEqual(r.notes.contracted, 14000); assert.strictEqual(r.notes.notRenewed, 1);
});

test('fee: this billing year\'s signed HubSpot letter is the contract; a stopped payment plan is not annualized', () => {
  const td = JSON.parse(JSON.stringify(TD));
  // Lee: a $7,450 monthly plan in Aug and Sep that stopped, plus the 2027 letter in HubSpot for $19,900.
  td.bills.push({ id: 80, client_id: 3, amount: 7450, status: 'paid', recurring_invoice_id: 88, created_at: '2026-08-01T00:00:00Z', posted_at: '2026-08-12T00:00:00Z' },
    { id: 81, client_id: 3, amount: 7450, status: 'paid', recurring_invoice_id: 88, created_at: '2026-08-01T00:00:00Z', posted_at: '2026-09-12T00:00:00Z' });
  const c0 = buildClients(td, { now: NOW });
  assert.ok(c0.relationships.find(r => r.name === 'Lee, Sam').fee < 30000); // not 7,450 x 12
  const deals = [{ id: 'l', name: '2027 Tax Planning & 2026 Tax Return Preparation - Lee, Sam', company: '', lane: 'Tax Compliance', signed: true, lost: false, sources: ['HubSpot'], signedAt: null, amount: 19900 }];
  const lee = buildClients(td, { now: NOW, deals }).relationships.find(r => r.name === 'Lee, Sam');
  assert.strictEqual(lee.fee, 19900); assert.strictEqual(lee.feeFrom, 'contract'); assert.strictEqual(lee.cycle.engaged, true);
});
