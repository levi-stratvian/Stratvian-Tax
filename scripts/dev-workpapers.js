#!/usr/bin/env node
/* Local try-out of Workpapers with made-up test clients: no Google Cloud, no real Drive and
   no Claude key needed. Data lives in memory and is gone when this stops.

     node scripts/dev-workpapers.js            then open http://localhost:8090/workpapers

   Switch who you are signed in as with
     http://localhost:8090/__as?email=prep@stratvian.com&role=Preparer&groups=general
   This script refuses to run on Cloud Run. */
'use strict';
if (process.env.K_SERVICE) { console.error('dev-workpapers is for a local computer only.'); process.exit(1); }
process.env.AUTH_MODE = 'dev';
process.env.DEV_USER_EMAIL = process.env.DEV_USER_EMAIL || 'owner@stratvian.com';
process.env.CSRF_SECRET = process.env.CSRF_SECRET || 'dev-only-'.repeat(5);

const path = require('path');
const { config } = require('../src/config');
const store = require('../src/store');
const { createApp } = require('../src/server');
const { memoryStore } = require('../src/workpapers/store');
const { makeDrive } = require('../src/workpapers/drive');
const { FakeFirestore } = require(path.join(__dirname, '..', 'test', 'fakeFirestore'));
const { makeFakeDrive } = require(path.join(__dirname, '..', 'test', 'fakeDrive'));

const ROOTS = { general: 'devGeneralRoot01', stratvian: 'devStratvianRoot', employee: 'devEmployeeRoot1' };
const drive = makeFakeDrive(Object.values(ROOTS));
const wpStore = memoryStore();

// A stand-in for Claude: answers JSON requests with an empty result, everything else with a note.
const fakeClaude = async ({ messages }) => {
  const last = messages[messages.length - 1];
  const text = typeof last.content === 'string' ? last.content : last.content.map(c => c.text || '').join(' ');
  return /Reply with only JSON/i.test(text) ? { text: '{}' } : { text: 'This is the local stand-in for Claude. On the real site, Claude answers here.' };
};
fakeClaude.isFake = true;

async function seed() {
  const at = new Date().toISOString(), by = 'owner@stratvian.com';
  const ind = (id, last, first, fs, group, status) => wpStore.setDoc('workpapers/' + id, {
    lastName: last, firstName: first, businessName: '', client: last + ', ' + first, taxYear: 2025, filingStatus: fs, status,
    returnsPy: ['1040'], returnsCy: [], plannedFilingDate: '', address: {}, noPriorYear: true, priorYearReturn: '',
    sample: true, returnGroup: group, createdBy: by, createdAt: at });
  await ind('test-smith-pat-2025', 'Test-Smith', 'Pat', 'Married Filing Jointly', 'general', 'In prep');
  await ind('test-lee-sam-2025', 'Test-Lee', 'Sam', 'Single', 'general', 'Signed off');
  // Test-Lee is signed off by the preparer and the reviewer, so Send to Planner can be tried.
  await wpStore.updateDoc('workpapers/test-lee-sam-2025', { returnsCy: [{ code: 'OR' }], preparedBy: by, preparedAt: at, reviewedBy: by, reviewedAt: at });
  await wpStore.setDoc('workpapers/test-lee-sam-2025/signoffs/preparer', { by, at });
  await wpStore.setDoc('data/reviewer/signoff/test-lee-sam-2025', { by, at });
  await wpStore.setDoc('workpapers/test-lee-sam-2025/yoy/federal', { auto: true, at, threshold: { pct: 0.1, amt: 1000 }, rows: [
    { line: '1a', label: 'Wages', py: 61000, cy: 64250 }, { line: '2b', label: 'Taxable interest', py: 120, cy: 310 },
    { line: '11', label: 'Adjusted gross income', py: 61120, cy: 64560 }, { line: '15', label: 'Taxable income', py: 46520, cy: 49560 },
    { line: '24', label: 'Total tax', py: 5400, cy: 5810 }, { line: '33', label: 'Total payments', py: 6000, cy: 6100 }] });
  await ind('test-jones-kim-2025', 'Test-Jones', 'Kim', 'Head of Household', 'employee', 'Not started');
  await wpStore.setDoc('workpapers/test-acme-2025', { lastName: '', firstName: '', businessName: 'Test Acme LLC', client: 'Test Acme LLC', taxYear: 2025,
    filingStatus: 'S Corporation (1120-S)', status: 'Not started', returnsPy: [], returnsCy: [], plannedFilingDate: '', address: {}, noPriorYear: true,
    priorYearReturn: '', sample: true, returnGroup: 'stratvian', createdBy: by, createdAt: at });
  // Made-up returns for the Tax Compliance Dashboard (it leaves out practice files, so these aren't marked sample).
  const people = ['prep@stratvian.com', 'aman@stratvian.com', 'dugan@stratvian.com', 'dan@stratvian.com'];
  const forms = ['Married Filing Jointly', 'Single', 'S Corporation (1120-S)', 'Partnership (1065)', 'Head of Household', 'C Corporation (1120)'];
  const sts = ['Not started', 'In prep', 'In prep', 'In review', 'Signed off', 'Signed off', 'Signed off'];
  for (let i = 0; i < 28; i++) {
    const id = 'test-dash-' + i + '-2025', fs = forms[i % forms.length], biz = /\(/.test(fs), st = sts[i % sts.length];
    await wpStore.setDoc('workpapers/' + id, { lastName: biz ? '' : 'Test-Client' + (i + 1), firstName: biz ? '' : 'Alex', businessName: biz ? 'Test Company ' + (i + 1) + ' LLC' : '',
      taxYear: 2025, filingStatus: fs, status: st, returnGroup: i % 9 === 0 ? 'stratvian' : 'general', createdBy: people[i % 4], createdAt: at, preparedBy: /Signed|review/.test(st) ? people[i % 4] : undefined });
    const signed = new Date(Date.now() - (i % 7) * 7 * 86400000 - (i % 3) * 3600000).toISOString();
    if (st !== 'Not started') await wpStore.setDoc('kpiReturns/' + id, { wpId: id, preparer: people[i % 4], units: [1, 1.5, 2, 3][i % 4], cycleDays: 3 + (i % 6), review1At: /Signed|review/.test(st) ? at : undefined, sendBacks: i % 3 === 0 ? 1 : 0, firstPrepSignAt: signed, events: [] });
    if (st === 'Signed off' && i % 2 === 0) await wpStore.setDoc('data/reviewer/signoff/' + id, { by, at });
  }
  // A fuller made-up history for prep@ so the Performance charts have something to draw.
  for (let i = 0; i < 40; i++) {
    const id = 'test-hist-' + i, at = new Date(Date.now() - (i * 4 + 2) * 86400000).toISOString();
    await wpStore.setDoc('kpiReturns/' + id, { wpId: id, preparer: 'prep@stratvian.com', units: [1, 1.5, 0.75, 2, 1][i % 5], firstPrepSignAt: at, review1At: at, events: [], sendBacks: i % 6 === 0 ? 1 : 0, cycleDays: 2 + (i % 5) });
    if (i % 3 === 0) await wpStore.setDoc('kpiGrades/g' + i, { wpId: id, preparer: 'prep@stratvian.com', severity: i % 9 === 0 ? 'Cosmetic' : 'Standard', status: 'posted', text: 'Made-up note', at });
  }
  await wpStore.setDoc('kpiReturns/test-dash-week', { wpId: 'test-dash-week', preparer: 'prep@stratvian.com', units: 3, firstPrepSignAt: new Date().toISOString(), events: [] });
  await wpStore.setDoc('kpiSettings/main', { teamGoals: { [require('../src/workpapers/kpi/rules').seasonOf(new Date().toISOString()).key]: { units: 60, clean: 25, reward: 'Team lunch at Nostrana' } } });
  for (const [e, n] of [['prep@stratvian.com', 'Pat Preparer'], ['aman@stratvian.com', 'Aman Amani'], ['dugan@stratvian.com', 'Dugan Sanders'], ['dan@stratvian.com', 'Dan']]) await wpStore.setDoc('kpiStaff/' + e, { name: n, level: 'Associate', active: true });
  const doc = (id, d) => wpStore.setDoc('workpapers/test-smith-pat-2025/documents/' + id, Object.assign({ support: false, owner: 'Pat', createdAt: at }, d));
  await doc('c1', { ref: 'C-1', section: 'C', form: 'W-2', payer: 'Test Employer Inc', desc: 'Wages', figures: [{ box: '1', label: 'Wages', amount: 85000 }, { box: '2', label: 'Federal tax withheld', amount: 9200 }] });
  await doc('d1', { ref: 'D-1', section: 'D', form: '1099-INT', payer: 'Test Savings Bank', desc: 'Interest', figures: [{ box: '1', label: 'Interest income', amount: 412.33 }] });
}

store.setDb(new FakeFirestore());
const app = createApp({ workpapers: { store: wpStore, drive: makeDrive({ roots: ROOTS, request: drive.request }), callClaude: fakeClaude, takeSlot: async () => true } });
// Placed after the app's own routes on purpose: dev only.
const express = require('express');
const outer = express();
outer.get('/__as', (req, res) => {
  config.dev.email = String(req.query.email || 'owner@stratvian.com');
  config.dev.role = String(req.query.role || 'Owner');
  config.dev.returnGroups = String(req.query.groups || 'general,stratvian,employee').split(',');
  res.redirect(String(req.query.to || '/workpapers'));
});
outer.get('/__drive', (req, res) => res.json([...drive.files.values()].map(f => ({ id: f.id, name: f.name, parents: f.parents, size: f.data ? f.data.length : undefined }))));
outer.get('/__store', async (req, res) => res.json(Object.fromEntries([...wpStore._dump()].map(([k, v]) => [k, v]))));
outer.use(app);

config.dev.email = 'owner@stratvian.com'; config.dev.role = 'Owner'; config.dev.returnGroups = ['general', 'stratvian', 'employee'];
const port = Number(process.env.PORT) || 8090;
seed().then(() => outer.listen(port, () => console.log('Workpapers (local test data) at http://localhost:' + port + '/workpapers')));
