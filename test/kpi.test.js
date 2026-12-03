'use strict';
/* Staff scoring: units, review rounds, auto-notes, grading, disputes, privacy and awards. */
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
const R = require('../src/workpapers/kpi/rules');
const G = require('../src/workpapers/kpi/grader');

const ROOTS = { general: 'rootGeneral0001', stratvian: 'rootStratvian01', employee: 'rootEmployee001' };
const fake = makeFakeDrive(Object.values(ROOTS));
const sent = [];
const fakeClaude = async req => { sent.push(req); return { text: '{}' }; };
fakeClaude.isFake = true;
let base, server, wps;
const OWNER = 'owner@stratvian.com', PREP = 'maya@stratvian.com', MGR = 'mgr@stratvian.com', OTHER = 'jordan@stratvian.com';
function as(email, role) { config.dev.email = email; config.dev.role = role; config.dev.returnGroups = ['general', 'stratvian', 'employee']; }
async function call(method, p, body) {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', 'x-csrf-token': csrfFor(config.dev.email) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
}
const op = o => call('POST', '/workpapers/api/db/op', o);
const tick = () => new Promise(r => setTimeout(r, 5));

test.before(async () => {
  store.setDb(new FakeFirestore());
  wps = memoryStore();
  server = createApp({ workpapers: { store: wps, drive: makeDrive({ roots: ROOTS, request: fake.request }), callClaude: fakeClaude, takeSlot: async () => true, streamSeconds: 5, clock: () => '2026-12-01T18:00:00Z' } }).listen(0);
  base = 'http://127.0.0.1:' + server.address().port;
  await wps.setDoc('kpiStaff/' + PREP, { name: 'Maya Test', level: 'Associate', managerEmail: MGR });
  await wps.setDoc('kpiStaff/' + OTHER, { name: 'Jordan Test', level: 'Senior', managerEmail: OWNER });
  await wps.setDoc('kpiStaff/' + MGR, { name: 'Morgan Manager', level: 'Manager', managerEmail: OWNER });
  await wps.setDoc('workpapers/t1', { lastName: 'Test-Smith', firstName: 'Pat', client: 'Test-Smith, Pat', taxYear: 2025, filingStatus: 'Married Filing Jointly', status: 'Not started', returnsCy: [{ code: 'OR' }, { code: 'CA' }], returnGroup: 'general', createdAt: '2026-11-20T17:00:00Z', sample: true });
  await wps.setDoc('workpapers/t1/documents/c1', { ref: 'C-1', form: 'W-2', figures: [{ box: '1', label: 'Wages', amount: 85000 }] });
  await wps.setDoc('workpapers/t1/yoy/federal', { rows: [{ line: '15', label: 'Taxable income', cy: 150000 }] });
});
test.after(() => { server.closeAllConnections && server.closeAllConnections(); server.close(); });

test('rules: units, seasons and season goals (no bonus amounts)', () => {
  assert.strictEqual(R.unitsFor('ind_simple', 0), 0.75);
  assert.strictEqual(R.unitsFor('ind_simple', 2), 1.25);
  assert.strictEqual(R.unitsFor('extension', 3), 0.25);
  assert.strictEqual(R.autoCategory({ filingStatus: 'S Corporation (1120-S)', returnsCy: [] }, { ajes: true }), 'biz_ajes');
  assert.strictEqual(R.autoCategory({ filingStatus: 'Single' }, {}, [{ form: 'K-1 (1065)' }]), 'ind_schedule');
  assert.strictEqual(R.autoCategory({ filingStatus: 'Single' }, { equity: true }), 'ind_complex');
  assert.strictEqual(R.autoCategory({ filingStatus: 'Single' }, { jobKind: 'amended' }), 'amended');
  assert.deepStrictEqual(R.seasonGoal('Senior', 'spring', 118), { target: 50, over: 68 });
  // Goals sized so an ordinary busy-season week clears them (30 of 40 hours on returns).
  assert.strictEqual(R.weeklyTarget('Associate', '2026-03-02'), 5);
  assert.strictEqual(R.weeklyTarget('Senior', '2026-03-02'), 6);
  assert.strictEqual(R.weeklyTarget('Intern', '2026-03-02'), 3.75);
  assert.strictEqual(R.weeklyTarget('Associate', '2026-12-02'), 2.5);
  assert.deepStrictEqual(R.seasonGoal('Associate', 'spring', 0), { target: 42, over: 0 });
  assert.deepStrictEqual(R.seasonGoal('Associate', 'fall', 0), { target: 36, over: 0 });
  // Stars: 60% of the goal, the goal, the 125% stretch.
  assert.deepStrictEqual([0, 2.9, 3, 4.9, 5, 6.2, 6.25, 9].map(u => R.starsFor(u, 5)), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.strictEqual(R.starsFor(4, null), 0);
  assert.strictEqual(R.seasonGoal('Manager', 'fall', 200), null);
  assert.strictEqual(R.bonusEstimate, undefined);
  assert.ok(!R.monthlyAwards('2026-11', [], { returns: [], grades: [], surveys: [], flags: [] }).some(a => 'prize' in a || 'amount' in a));
  assert.strictEqual(R.seasonOf('2026-12-01').kind, 'off');
  assert.strictEqual(R.goalSeasonOf('2026-12-01').key, '2026-fall');
  assert.strictEqual(R.qualityAwardsRun('2026-12'), false);
  assert.strictEqual(R.qualityAwardsRun('2026-11'), true);
  assert.strictEqual(R.multiplier(0), 1.25); assert.strictEqual(R.multiplier(2), 1); assert.strictEqual(R.multiplier(3), 0.6);
});

test('grading sends no names, emails, SSNs or ids to Claude', async () => {
  let got = null;
  const real = async req => { got = req; return { text: '[{"n":"n1","severity":"Standard","confidence":"high","vague":false,"taxEffect":120,"reason":"Wrong box"}]' }; };
  const out = await G.gradeNotes({ callClaude: real, notes: [{ text: 'Pat Test-Smith 123-45-6789 pat@x.com 503-555-1212: wages should be 85,500 not 85,000', replies: ['ok Pat'], line: 'C-1 W-2 box 1' }],
    ctx: { w: { filingStatus: 'Single', lastName: 'Test-Smith', firstName: 'Pat' }, yoyRows: [], returnType: '1040', names: ['Test-Smith', 'Pat', 'Maya Test'] } });
  const body = JSON.stringify(got);
  for (const s of ['Pat', 'Test-Smith', '123-45-6789', 'pat@x.com', '503-555-1212']) assert.ok(!body.includes(s), s + ' was sent');
  assert.strictEqual(out.grades[0].severity, 'Standard');
  assert.strictEqual(out.source, 'claude');
});

test('the KPI collections are closed to the general data API', async () => {
  as(OWNER, 'Owner');
  const r = await op({ op: 'get', path: 'kpiGrades/x' });
  assert.strictEqual(r.status, 400);
});

test('prep, auto-note, Review 1 grading, send-back, resubmission and final', async () => {
  as(PREP, 'Preparer');
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/flags', { wpId: 't1', flags: { k1s3: true } })).body.cat, 'ind_complex');
  await op({ op: 'update', path: 'workpapers/t1', data: { status: 'In prep' } });
  await op({ op: 'set', path: 'workpapers/t1/signoffs/preparer', data: { by: PREP, at: '2026-11-24T18:00:00Z' } });
  let ret = await wps.getDoc('kpiReturns/t1');
  assert.strictEqual(ret.preparer, PREP);
  assert.strictEqual(ret.units, 1.75);                // complex 1.5 + one more state
  // The reviewer changes a figure: an auto-note appears.
  as(MGR, 'Admin');
  await op({ op: 'update', path: 'workpapers/t1/documents/c1', data: { figures: [{ box: '1', label: 'Wages', amount: 95000 }] } });
  await op({ op: 'set', path: 'workpapers/t1/points/p1', data: { kind: 'point', ref: 'C-2', text: 'check', by: MGR, at: new Date().toISOString(), status: 'open', replies: [] } });
  await op({ op: 'set', path: 'workpapers/t1/points/p2', data: { kind: 'point', ref: 'C-3', text: 'Typo in the label on C-3, should read Interest', by: MGR, at: new Date().toISOString(), status: 'open', replies: [] } });
  const pts = (await wps.listColl('workpapers/t1/points')).map(d => d.data);
  const auto = pts.find(p => p.auto);
  assert.ok(auto && /Reviewer changed C-1 W-2 box 1 \(Wages\) from 85,000 to 95,000/.test(auto.text), JSON.stringify(pts));
  // Review 1 needs the difficulty first.
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/review1', { wpId: 't1' })).status, 409);
  let r1 = await call('POST', '/workpapers/api/kpi/review1', { wpId: 't1', cat: 'ind_schedule' });
  assert.strictEqual(r1.status, 200, JSON.stringify(r1.body));
  assert.strictEqual(r1.body.units, 1.25);
  const byId = id => r1.body.notes.find(n => n.pointId === id);
  assert.strictEqual(byId(auto && (pts.indexOf(auto), (await wps.listColl('workpapers/t1/points')).find(d => d.data.auto).id)).severity, 'Critical'); // 10,000 × 22%
  assert.strictEqual(byId('p1').status, 'posted');   // every grade posts at once
  assert.strictEqual(byId('p1').vague, true);
  assert.strictEqual(byId('p2').severity, 'Cosmetic');
  // The reviewer rewrites the vague note; it is graded again.
  r1 = await call('POST', '/workpapers/api/kpi/review1', { wpId: 't1', rewrites: { p1: 'Interest on C-2 should be 412 not 4,120; the 1099-INT box 1 shows 412.' } });
  assert.strictEqual(r1.body.notes.find(n => n.pointId === 'p1').vague, false);
  assert.match((await wps.getDoc('workpapers/t1/points/p1')).text, /should be 412/);
  // Send back, resubmit, then a later note is Round 2 and not graded.
  await op({ op: 'delete', path: 'workpapers/t1/signoffs/preparer' });
  as(PREP, 'Preparer');
  await tick();
  await op({ op: 'set', path: 'workpapers/t1/signoffs/preparer', data: { by: PREP, at: new Date(Date.now() + 1000).toISOString() } });
  as(MGR, 'Admin');
  await op({ op: 'set', path: 'workpapers/t1/points/p3', data: { kind: 'point', text: 'Round two point should not count', by: MGR, at: new Date(Date.now() + 5000).toISOString(), status: 'open', replies: [] } });
  r1 = await call('POST', '/workpapers/api/kpi/review1', { wpId: 't1' });
  assert.ok(!r1.body.notes.find(n => n.pointId === 'p3'));
  await op({ op: 'set', path: 'data/reviewer/signoff/t1', data: { by: MGR, at: new Date().toISOString() } });
  ret = await wps.getDoc('kpiReturns/t1');
  assert.strictEqual(ret.sendBacks, 1);
  assert.ok(ret.round1EndAt && ret.finalAt && ret.review1At);
  assert.strictEqual(typeof ret.cycleDays, 'number');
});

test('no disputes: grades post, and the manager changes them on My Season', async () => {
  as(PREP, 'Preparer');
  const mine = await call('GET', '/workpapers/api/kpi/return/t1');
  const g = mine.body.grades.find(x => x.pointId === 'p2');
  assert.strictEqual(g.status, 'posted');
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/dispute', { gradeId: g.id, reason: 'This was a label only' })).status, 410);
  // The preparer can't change their own grade; another preparer can't either.
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/decide', { gradeId: g.id, severity: 'Cosmetic' })).status, 403);
  const own = await call('GET', '/workpapers/api/kpi/season');
  assert.strictEqual(own.body.canEdit, false);
  as(OTHER, 'Preparer');
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/decide', { gradeId: g.id, severity: 'Standard' })).status, 403);
  assert.strictEqual((await call('GET', '/workpapers/api/kpi/queue')).status, 403);
  as(MGR, 'Admin');
  const s = await call('GET', '/workpapers/api/kpi/season?who=' + PREP);
  assert.strictEqual(s.body.canEdit, true);
  assert.ok(s.body.grades.some(x => x.id === g.id));
  // The queue no longer lists review-note grades.
  assert.deepStrictEqual((await call('GET', '/workpapers/api/kpi/queue')).body.items, []);
  // A change with no reason is fine, and counts at once.
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/decide', { gradeId: g.id, severity: 'Standard' })).status, 200);
  let d = await wps.getDoc('kpiGrades/' + g.id);
  assert.deepStrictEqual([d.status, d.decision.severity], ['decided', 'Standard']);
  // Picking Claude's grade again with no reason takes the change off.
  const back = await call('POST', '/workpapers/api/kpi/decide', { gradeId: g.id, severity: 'Cosmetic' });
  assert.strictEqual(back.body.cleared, true);
  d = await wps.getDoc('kpiGrades/' + g.id);
  assert.deepStrictEqual([d.status, d.decision], ['posted', null]);
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/decide', { gradeId: g.id, severity: 'Cosmetic', reason: 'Agreed, label only.' })).status, 200);
});

test('My Season is private to the person, their manager and owners', async () => {
  as(OTHER, 'Preparer');
  assert.strictEqual((await call('GET', '/workpapers/api/kpi/season?who=' + PREP)).status, 403);
  as(MGR, 'Admin');
  const s = await call('GET', '/workpapers/api/kpi/season?who=' + PREP);
  assert.strictEqual(s.status, 200);
  assert.strictEqual(s.body.level, 'Associate');
  assert.ok(s.body.scoresheet.some(x => x.kind === 'Critical review note'));
  as(PREP, 'Preparer');
  const me = await call('GET', '/workpapers/api/kpi/season');
  assert.strictEqual(me.body.window.totals.units, 1.25);
  assert.ok(me.body.window.totals.crit >= 1);
  const team = await call('GET', '/workpapers/api/kpi/team');
  assert.strictEqual(team.status, 200);
  assert.ok(!JSON.stringify(team.body).includes('cleanRate'));
  assert.strictEqual((await call('GET', '/workpapers/api/kpi/export')).status, 403);
  // The weekly goal: own week only, and the team card is a count with no names.
  assert.strictEqual(me.body.game.week.target, 2.5);
  assert.ok(Array.isArray(me.body.nextUp) && me.body.nextUp.some(x => x.k === 'cleanStreak'));
  const wk = await call('GET', '/workpapers/api/kpi/week');
  assert.strictEqual(wk.status, 200);
  assert.deepStrictEqual(Object.keys(wk.body), ['week']);
  assert.strictEqual(wk.body.week.from, '2026-11-30');
  assert.ok(team.body.teamWeek && typeof team.body.teamWeek.hit === 'number');
  assert.ok(!JSON.stringify(team.body.teamWeek).includes('@'));
});

test('the week as a game: goal, pace, weeks in a row and bests', () => {
  const ret = (at, units) => ({ preparer: 'a@x', firstPrepSignAt: at, units });
  const rets = [ret('2026-11-02T18:00:00Z', 3.5), ret('2026-11-10T18:00:00Z', 3), ret('2026-11-17T18:00:00Z', 1), ret('2026-11-24T18:00:00Z', 3.25),
    ret('2026-12-01T09:00:00Z', 2), ret('2026-12-02T09:00:00Z', 1.5)];
  // Wednesday Dec 2: two workdays over, 3.5 of 2.5 units (off-season Associate goal), past the stretch.
  const g = R.weekGame(rets, 'Associate', '2026-12-02T20:00:00Z', 8);
  assert.strictEqual(R.weekStart('2026-12-06'), '2026-11-30');
  assert.strictEqual(g.week.target, 2.5);
  assert.strictEqual(g.week.units, 3.5);
  assert.strictEqual(g.week.status, 'stretch');
  assert.deepStrictEqual(g.history.map(w => w.stars), [3, 2, 0, 3, 3]);
  assert.strictEqual(g.stars.week, 3);
  assert.strictEqual(g.stars.season, 11);
  assert.deepStrictEqual(g.stars.at, [1.5, 2.5, 3.13]);
  assert.strictEqual(g.stars.next, null);
  assert.strictEqual(g.week.bizDone, 2);
  assert.strictEqual(g.week.bizLeft, 3);
  assert.strictEqual(g.weeksInARow.current, 2); // Nov 23 week, then this week once met
  assert.strictEqual(g.weeksInARow.best, 2);
  assert.strictEqual(g.bestWeek.units, 3.5);
  assert.strictEqual(g.week.newBest, false);
  assert.strictEqual(g.history.length, 5);
  assert.strictEqual(g.bestMonth.month, '2026-11');
  // Monday morning with nothing signed off is not behind pace.
  assert.strictEqual(R.weekGame([], 'Associate', '2026-11-30T08:00:00Z').week.status, 'onPace');
  // Thursday with less than three-fifths of the goal is behind.
  assert.strictEqual(R.weekGame([ret('2026-12-01T09:00:00Z', 1)], 'Associate', '2026-12-03T20:00:00Z').week.status, 'behind');
  // Managers have no weekly goal.
  assert.strictEqual(R.weekGame(rets, 'Manager', '2026-12-02T20:00:00Z').week.status, null);
});

test('planning flags go to the manager and feed Spotter', async () => {
  as(PREP, 'Preparer');
  const f = await call('POST', '/workpapers/api/kpi/flag', { wpId: 't1', note: 'Owner could use an accountable plan' });
  assert.strictEqual(f.body.manager, 'Morgan Manager');
  as(MGR, 'Admin');
  const q = await call('GET', '/workpapers/api/kpi/queue');
  const fl = q.body.flags[0];
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/flag-decide', { id: fl.id, converted: true })).status, 400);
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/flag-decide', { id: fl.id, valid: true })).status, 200);
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/flag-decide', { id: fl.id, converted: true })).status, 200);
});

test('monthly awards: one per person, quality awards skip the middle off-season month', () => {
  const rets = [], grades = [];
  for (let i = 0; i < 10; i++) { rets.push({ wpId: 'a' + i, preparer: 'a', units: 1, firstPrepSignAt: '2026-09-0' + (i % 9 + 1), review1At: '2026-09-20', cat: 'ind_complex' }); }
  for (let i = 0; i < 10; i++) { rets.push({ wpId: 'b' + i, preparer: 'b', units: 0.9, firstPrepSignAt: '2026-09-1' + (i % 9), review1At: '2026-09-25', cat: 'ind_simple' }); grades.push({ wpId: 'b' + i, status: 'posted', severity: i < 5 ? 'Standard' : 'Cosmetic' }); }
  const aw = R.monthlyAwards('2026-09', ['a', 'b'], { returns: rets, grades, surveys: [], flags: [] });
  assert.strictEqual(aw.find(x => x.k === 'cleanSheet').who, 'a');
  assert.strictEqual(aw.find(x => x.k === 'heavyLifter').who, null);  // a already won; b has no complex units
  const dec = R.monthlyAwards('2026-12', ['a', 'b'], { returns: rets, grades, surveys: [], flags: [] });
  assert.ok(dec.find(x => x.k === 'cleanSheet').skipped);
});

test('grader reads the last array when Claude adds a correction after its answer', () => {
  const G = require('../src/workpapers/kpi/grader.js');
  const t = '[{"n":"n1","severity":"Standard","confidence":"low","vague":false,"taxEffect":1008,"reason":"see [note]"}]\n\nCorrection: n1 is Critical.\n[{"n":"n1","severity":"Critical","confidence":"high","vague":false,"taxEffect":1008,"reason":"omitted income"}]';
  const g = G.parse(t, ['n1']);
  assert.strictEqual(g.n1.severity, 'Critical');
  assert.strictEqual(G.parse('```json\n[{"n":"n1","severity":"Cosmetic","reason":"a ] b"}]\n```', ['n1']).n1.severity, 'Cosmetic');
  assert.strictEqual(G.parse('nothing here', ['n1']), null);
});

test('Director level: optional signing goal, Director checks grade the manager, left out of rankings', async () => {
  // t1 was reviewed and signed off by MGR in the flow test above. An owner off the roster is a Director.
  as(OWNER, 'Owner');
  assert.strictEqual((await call('GET', '/workpapers/api/kpi/week')).body.week, null);
  let s = await call('GET', '/workpapers/api/kpi/season');
  assert.strictEqual(s.body.director, true);
  assert.strictEqual(s.body.signGoal, null);
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/signgoal', { goal: 3 })).body.goal, 3);
  let w = (await call('GET', '/workpapers/api/kpi/week')).body.week;
  assert.deepStrictEqual([w.kind, w.units, w.target], ['sign', 0, 3]);
  const dc = await call('POST', '/workpapers/api/kpi/dircheck', { wpId: 't1', critical: 0, standard: 2, cosmetic: 1, note: 'Missed the state credit' });
  assert.strictEqual(dc.status, 200, JSON.stringify(dc.body));
  w = (await call('GET', '/workpapers/api/kpi/week')).body.week;
  assert.strictEqual(w.units, 1);
  // The manager sees the grade; the preparer can't give checks.
  as(MGR, 'Admin');
  s = await call('GET', '/workpapers/api/kpi/season');
  assert.deepStrictEqual([s.body.reviewGrade.checks, s.body.reviewGrade.clean, s.body.reviewGrade.standard], [1, 0, 2]);
  assert.strictEqual((await call('GET', '/workpapers/api/kpi/return/t1')).body.dirCheck.check.note, 'Missed the state credit');
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/dircheck', { wpId: 't1', standard: 0 })).status, 403);
  as(PREP, 'Preparer');
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/signgoal', { goal: 5 })).status, 403);
  // Directors stay out of the team board and the export.
  await wps.setDoc('kpiStaff/' + OWNER, Object.assign(await wps.getDoc('kpiStaff/' + OWNER), { name: 'Owner Director' }));
  as(OWNER, 'Owner');
  const ex = await call('GET', '/workpapers/api/kpi/export');
  assert.ok(!ex.body.rows.some(r => r.email === OWNER));
  assert.strictEqual((await wps.getDoc('kpiStaff/' + OWNER)).level, 'Director');
  assert.strictEqual(R.plan('Director'), null);
});

test('after delivery: locked, reopened with a cause, compared at the new sign-off and graded against the signer', async () => {
  const waitFor = async (path, ok) => { for (let i = 0; i < 200; i++) { const d = await wps.getDoc(path); if (d && ok(d)) return d; await tick(); } return wps.getDoc(path); };
  const afters = async wp => (await wps.listColl('kpiAfter')).map(d => Object.assign({ id: d.id }, d.data)).filter(a => a.wpId === wp);
  as(OWNER, 'Owner');
  await wps.setDoc('workpapers/t9', { lastName: 'Test-Lee', firstName: 'Sam', client: 'Test-Lee, Sam', taxYear: 2025, filingStatus: 'Single', status: 'Not started', returnGroup: 'general', createdAt: '2026-11-20T17:00:00Z', sample: true });
  await wps.setDoc('workpapers/t9/yoy/federal', { rows: [{ line: '1z', label: 'Wages', cy: 60000 }, { line: '15', label: 'Taxable income', cy: 120000 }] });
  as(PREP, 'Preparer');
  await op({ op: 'set', path: 'workpapers/t9/signoffs/preparer', data: { by: PREP, at: '2026-11-25T18:00:00Z' } });
  as(MGR, 'Admin');
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/review1', { wpId: 't9', cat: 'ind_simple' })).status, 200);
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/after', { wpId: 't9', kind: 'change', cause: 'ours', what: 'x', reopen: true })).status, 409);   // not delivered yet
  await op({ op: 'set', path: 'data/reviewer/signoff/t9', data: { by: MGR, at: '2026-11-26T18:00:00Z' } });
  assert.strictEqual((await wps.getDoc('kpiReturns/t9')).deliveredBy, MGR);

  // Delivered means locked: no edits, and the sign-off only comes off through Reopen.
  const rows2 = [{ line: '1z', label: 'Wages', cy: 70000 }, { line: '15', label: 'Taxable income', cy: 130000 }];
  assert.strictEqual((await op({ op: 'update', path: 'workpapers/t9/yoy/federal', data: { rows: rows2 } })).status, 409);
  assert.strictEqual((await op({ op: 'delete', path: 'data/reviewer/signoff/t9' })).status, 409);
  as(PREP, 'Preparer');
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/after', { wpId: 't9', kind: 'change', cause: 'ours', what: 'x', reopen: true })).status, 403);
  as(MGR, 'Admin');
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/after', { wpId: 't9', kind: 'change', what: 'x', reopen: true })).status, 400);   // no cause

  // A client change is logged and never counts.
  const cl = await call('POST', '/workpapers/api/kpi/after', { wpId: 't9', kind: 'notice', cause: 'client', what: 'Client sent a corrected 1099 after filing' });
  assert.strictEqual(cl.body.status, 'none');

  // Our error: reopen, fix the lines, sign off again; the change is compared and graded.
  const re = await call('POST', '/workpapers/api/kpi/after', { wpId: 't9', kind: 'change', cause: 'ours', what: 'Missed the second W-2 from the summer job', reopen: true });
  assert.deepStrictEqual([re.status, re.body.status, re.body.reopened], [200, 'waiting', true]);
  assert.strictEqual(await wps.getDoc('data/reviewer/signoff/t9'), null);
  assert.strictEqual((await wps.getDoc('workpapers/t9')).status, 'In review');
  assert.strictEqual((await op({ op: 'update', path: 'workpapers/t9/yoy/federal', data: { rows: rows2 } })).status, 200);
  const rt = await call('GET', '/workpapers/api/kpi/return/t9');
  assert.deepStrictEqual([rt.body.reopened, rt.body.locked, rt.body.after.length], [true, false, 2]);
  await op({ op: 'set', path: 'data/reviewer/signoff/t9', data: { by: MGR, at: '2026-11-28T18:00:00Z' } });
  let a = await waitFor('kpiAfter/' + re.body.id, d => d.status !== 'waiting');
  assert.deepStrictEqual(a.changes.find(c => c.line === '1z'), { form: 'federal', line: '1z', label: 'Wages', before: 60000, after: 70000 });
  assert.strictEqual(a.severity, 'Critical', JSON.stringify(a));        // 10,000 of wages at 22%
  assert.match(a.text, /Federal line 1z \(Wages\) 60,000 to 70,000/);
  if (a.status === 'queue') { as(OWNER, 'Owner'); await call('POST', '/workpapers/api/kpi/after-decide', { id: re.body.id, severity: 'Critical' }); as(MGR, 'Admin'); }

  // The signer's rate: t1 and t9 signed, one changed for our error.
  let s = (await call('GET', '/workpapers/api/kpi/season')).body.afterDelivery;
  assert.deepStrictEqual([s.signed, s.withErrors, s.critical, s.client], [2, 1, 1, 1]);
  as(PREP, 'Preparer');
  s = (await call('GET', '/workpapers/api/kpi/season')).body;
  assert.ok(s.scoresheet.some(x => /Changed after delivery \(Critical\)/.test(x.kind)));
  assert.strictEqual(s.afterAsPreparer.withErrors, 1);

  // The queue shows it. No disputes: the signer can't change their own grade; the owner can, reason optional.
  as(MGR, 'Admin');
  assert.ok((await call('GET', '/workpapers/api/kpi/queue')).body.after.some(x => x.id === re.body.id && x.why.includes('Critical')));
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/after-dispute', { id: re.body.id, reason: 'The client never sent that W-2' })).status, 410);
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/after-decide', { id: re.body.id, cause: 'client', reason: 'x' })).status, 403);
  as(PREP, 'Preparer');
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/after-decide', { id: re.body.id, cause: 'client' })).status, 403);
  as(OWNER, 'Owner');
  assert.strictEqual((await call('POST', '/workpapers/api/kpi/after-decide', { id: re.body.id, cause: 'client' })).status, 200);
  as(MGR, 'Admin');
  s = (await call('GET', '/workpapers/api/kpi/season')).body.afterDelivery;
  assert.deepStrictEqual([s.withErrors, s.client], [0, 2]);

  // An amendment prepared in another client year is compared with the delivered lines when it is signed off.
  as(OWNER, 'Owner');
  await wps.setDoc('workpapers/t9a', { lastName: 'Test-Lee', firstName: 'Sam', client: 'Test-Lee, Sam', taxYear: 2025, filingStatus: 'Single', status: 'In review', returnGroup: 'general', createdAt: '2026-11-29T17:00:00Z', sample: true });
  await wps.setDoc('workpapers/t9a/yoy/federal', { rows: [{ line: '1z', label: 'Wages', cy: 70300 }, { line: '15', label: 'Taxable income', cy: 130300 }] });
  as(MGR, 'Admin');
  const am = await call('POST', '/workpapers/api/kpi/after', { wpId: 't9', kind: 'amendment', cause: 'ours', what: 'Amended for interest left off', amendWpId: 't9a' });
  assert.strictEqual(am.body.status, 'waiting');
  await op({ op: 'set', path: 'data/reviewer/signoff/t9a', data: { by: MGR, at: '2026-11-30T18:00:00Z' } });
  a = await waitFor('kpiAfter/' + am.body.id, d => d.status !== 'waiting');
  assert.deepStrictEqual(a.changes.map(c => [c.line, c.before, c.after]), [['1z', 70000, 70300], ['15', 130000, 130300]]);
  assert.strictEqual(a.severity, 'Critical', JSON.stringify(a));        // it drew an amendment, which the rubric makes Critical
  assert.strictEqual(a.signer, MGR);
  // No bonus amounts anywhere in what staff see.
  as(PREP, 'Preparer');
  const seen = JSON.stringify([(await call('GET', '/workpapers/api/kpi/season')).body, (await call('GET', '/workpapers/api/kpi/awards')).body]);
  const hit = seen.match(/.{0,60}(bonus|prize|award amount).{0,60}/i); assert.ok(!hit, hit && hit[0]);
});

test('pod and firm dashboards: a manager sees their pod, a Director the whole firm', async () => {
  as(PREP, 'Preparer');
  assert.strictEqual((await call('GET', '/workpapers/api/kpi/pod')).status, 403);
  assert.strictEqual((await call('GET', '/workpapers/api/kpi/pod?scope=firm')).status, 403);
  as(MGR, 'Admin');
  const pod = await call('GET', '/workpapers/api/kpi/pod');
  assert.strictEqual(pod.status, 200, JSON.stringify(pod.body));
  assert.ok(pod.body.rows.some(r => r.who === PREP));
  assert.ok(pod.body.rows.every(r => r.manager === MGR));
  assert.strictEqual(typeof pod.body.pod.units, 'number');
  assert.strictEqual(pod.body.canFirm, false);
  assert.strictEqual((await call('GET', '/workpapers/api/kpi/pod?scope=firm')).status, 403);
  assert.strictEqual((await call('GET', '/workpapers/api/kpi/pod?manager=' + encodeURIComponent(OWNER))).status, 403);
  as(OWNER, 'Owner');
  const firm = await call('GET', '/workpapers/api/kpi/pod?scope=firm');
  assert.strictEqual(firm.status, 200);
  assert.ok(firm.body.pods.some(p => p.manager === MGR && p.people >= 1));
  assert.ok(firm.body.rows.length >= pod.body.rows.length);
  const mgrPod = await call('GET', '/workpapers/api/kpi/pod?manager=' + encodeURIComponent(MGR));
  assert.deepStrictEqual(mgrPod.body.rows.map(r => r.who).sort(), pod.body.rows.map(r => r.who).sort());
  // A Director opens anyone's My Season from the dashboard.
  assert.strictEqual((await call('GET', '/workpapers/api/kpi/season?who=' + PREP)).status, 200);
});
