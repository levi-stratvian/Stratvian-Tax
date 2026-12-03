'use strict';
/* Tax Compliance Dashboard: where every return stands, for the tax compliance lane.

   Reads what Workpapers already knows (each client year's status, preparer and reviewer
   sign-offs, staff-scoring units, cycle time and review rounds) and, when TaxDome is connected,
   the open TaxDome jobs. Nothing here writes.

   Who sees what: the same return-group rule as everywhere else. Each person sees the returns in
   the groups they belong to. TaxDome jobs: managers and owners see the firm, everyone else the
   jobs they are assigned to (matched by sign-in email), as on the Workpapers job board.

   Stages, in order: Not started, In prep, In review, Signed off, Delivered. A return is Delivered
   once the reviewer's final sign-off is on it (or staff scoring recorded the delivery).

   Due dates are the federal ones for a calendar-year return, moved off weekends (holidays such
   as Emancipation Day are not counted): 1040, 1041 and 1120 on April 15 (extended October 15;
   1041 to September 30), 1065 and 1120-S on March 15 (extended September 15), 990 on May 15
   (extended November 15). Whether an extension was actually filed isn't tracked here yet. */
const express = require('express');
const { atLeast, cleanGroup, canSeeGroup, RETURN_GROUPS } = require('../auth');
const { groupFromData } = require('../workpapers/store');
const { jobsOn } = require('../taxdome');

const STAGES = ['Not started', 'In prep', 'In review', 'Signed off', 'Delivered'];
const GROUP_NAMES = { general: 'Client Returns', stratvian: 'Stratvian Returns', employee: 'Employee Returns' };

function formOf(fs) {
  fs = String(fs || '');
  if (/1120-?S/i.test(fs)) return '1120-S';
  if (/1065/.test(fs)) return '1065';
  if (/1120/.test(fs)) return '1120';
  if (/1041/.test(fs)) return '1041';
  if (/990/.test(fs)) return '990';
  return '1040';
}
// [month, day] of the original and extended due dates, in the year after the tax year.
const DUE = { '1040': [[4, 15], [10, 15]], '1120': [[4, 15], [10, 15]], '1041': [[4, 15], [9, 30]], '1065': [[3, 15], [9, 15]], '1120-S': [[3, 15], [9, 15]], '990': [[5, 15], [11, 15]] };
function businessDay(y, m, d) {
  const t = new Date(Date.UTC(y, m - 1, d));
  const wd = t.getUTCDay();
  if (wd === 6) t.setUTCDate(t.getUTCDate() + 2);
  if (wd === 0) t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}
function dueDates(form, taxYear) {
  const y = Number(taxYear);
  if (!y) return { original: null, extended: null };
  const [o, e] = DUE[form] || DUE['1040'];
  return { original: businessDay(y + 1, o[0], o[1]), extended: businessDay(y + 1, e[0], e[1]) };
}
const daysBetween = (from, to) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000);

function stageOf(w, delivered) {
  if (delivered) return 'Delivered';
  const s = String(w.status || '');
  if (/signed/i.test(s)) return 'Signed off';
  if (/review/i.test(s)) return 'In review';
  if (/prep/i.test(s)) return 'In prep';
  return 'Not started';
}
const label = w => String(w.businessName || (w.lastName ? w.lastName + (w.firstName ? ', ' + w.firstName : '') : w.client || 'Untitled client'));
const person = e => String(e || '').toLowerCase();
const r1 = v => Math.round(v * 10) / 10;

/** Builds the dashboard from plain data, so it can be tested without a server. */
function build({ user, wps, rets, signoffs, roster, today, year, group, jobs }) {
  const seen = wps.filter(d => canSeeGroup(user, groupFromData(d.data)));
  const years = [...new Set(seen.map(d => Number(d.data.taxYear)).filter(Boolean))].sort((a, b) => b - a);
  const y = Number(year) && years.includes(Number(year)) ? Number(year) : years[0] || null;
  const g = group && canSeeGroup(user, group) ? group : null;
  const retBy = new Map(rets.map(r => [r.wpId || r.id, r]));
  const nameOf = e => (roster[person(e)] && roster[person(e)].name) || (e ? String(e).split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : '');

  const rows = seen.filter(d => Number(d.data.taxYear) === y && (!g || groupFromData(d.data) === g) && !d.data.sample).map(d => {
    const w = d.data, r = retBy.get(d.id) || {};
    const delivered = !!(signoffs.has(d.id) || r.deliveredAt);
    const stage = stageOf(w, delivered);
    const form = formOf(w.filingStatus);
    const due = dueDates(form, w.taxYear);
    const done = stage === 'Signed off' || stage === 'Delivered';
    const next = !due.original ? null : today <= due.original ? { kind: 'Original', date: due.original } : { kind: 'Extended', date: due.extended };
    const daysLeft = next ? daysBetween(today, next.date) : null;
    const preparer = person(r.preparer || w.preparedBy || (r.events || []).filter(e => e.t === 'prepStart').map(e => e.by)[0] || w.createdBy);
    let flag = null;
    if (!done && next) {
      if (daysLeft < 0) flag = 'Past extended due';
      else if (daysLeft <= 14) flag = 'Due in ' + daysLeft + ' day' + (daysLeft === 1 ? '' : 's');
    }
    if (!done && !flag && w.plannedFilingDate && String(w.plannedFilingDate).slice(0, 10) < today) flag = 'Past planned filing date';
    return {
      id: d.id, client: label(w), form, group: groupFromData(w), groupName: GROUP_NAMES[groupFromData(w)], stage, done,
      preparer, preparerName: nameOf(preparer), reviewer: person(r.reviewer || w.reviewedBy), reviewerName: nameOf(r.reviewer || w.reviewedBy),
      units: typeof r.units === 'number' ? r.units : null, cycleDays: typeof r.cycleDays === 'number' ? r.cycleDays : null,
      rounds: r.review1At ? 1 + (Number(r.sendBacks) || 0) : null,
      due, next, daysLeft, planned: w.plannedFilingDate ? String(w.plannedFilingDate).slice(0, 10) : null, flag,
      taxdomeClientId: w.taxdome && w.taxdome.clientId ? String(w.taxdome.clientId) : null,
    };
  });

  const count = list => Object.fromEntries(STAGES.map(s => [s, list.filter(x => x.stage === s).length]));
  const sum = (list, k) => list.reduce((a, x) => a + (typeof x[k] === 'number' ? x[k] : 0), 0);
  const avg = (list, k) => { const v = list.filter(x => typeof x[k] === 'number'); return v.length ? r1(sum(v, k) / v.length) : null; };
  const summarize = list => ({
    total: list.length, stages: count(list), done: list.filter(x => x.done).length,
    pctDone: list.length ? Math.round(list.filter(x => x.done).length / list.length * 100) : null,
    units: r1(sum(list, 'units')), unitsDone: r1(sum(list.filter(x => x.done), 'units')),
    avgCycle: avg(list, 'cycleDays'), avgRounds: avg(list, 'rounds'),
    attention: list.filter(x => x.flag).length,
  });

  const groupBy = (key, nameKey) => {
    const m = new Map();
    rows.forEach(x => { const k = x[key] || ''; if (!m.has(k)) m.set(k, []); m.get(k).push(x); });
    return [...m.entries()].map(([k, list]) => Object.assign({ key: k, name: (list[0] && list[0][nameKey]) || (k ? k : 'Not assigned yet') }, summarize(list)))
      .sort((a, b) => b.total - a.total || String(a.name).localeCompare(String(b.name)));
  };

  // Deadlines coming up: the next original or extended due date for open returns, by date.
  const byDate = new Map();
  rows.filter(x => !x.done && x.next && x.daysLeft >= 0).forEach(x => {
    const k = x.next.date + '|' + x.next.kind;
    if (!byDate.has(k)) byDate.set(k, { date: x.next.date, kind: x.next.kind, forms: new Set(), open: 0 });
    const b = byDate.get(k); b.open++; b.forms.add(x.form);
  });
  const deadlines = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6)
    .map(b => ({ date: b.date, kind: b.kind, forms: [...b.forms].sort(), open: b.open, daysLeft: daysBetween(today, b.date) }));

  const attention = rows.filter(x => x.flag).sort((a, b) => (a.daysLeft == null ? 1e9 : a.daysLeft) - (b.daysLeft == null ? 1e9 : b.daysLeft) || a.client.localeCompare(b.client)).slice(0, 40);

  let taxdome = { configured: false, off: !jobs };
  if (jobs) {
    const all = atLeast(user, 'Admin'), me = person(user.email || user.id);
    const mine = jobs.jobs.filter(j => all || j.assignees.some(a => person(a.email) === me));
    const stages = new Map();
    mine.forEach(j => { const k = (j.pipeline || 'Pipeline') + '|' + (j.stage || 'No stage'); if (!stages.has(k)) stages.set(k, { pipeline: j.pipeline || 'Pipeline', stage: j.stage || 'No stage', open: 0, overdue: 0 }); const s = stages.get(k); s.open++; if (j.overdue) s.overdue++; });
    taxdome = { configured: true, at: jobs.at, scope: all ? 'firm' : 'mine', open: mine.length, overdue: mine.filter(j => j.overdue).length, byStage: [...stages.values()].sort((a, b) => a.pipeline.localeCompare(b.pipeline) || b.open - a.open) };
    if (jobs.error) taxdome.error = jobs.error;
  }

  return {
    today, year: y, years, group: g,
    groups: RETURN_GROUPS.filter(k => canSeeGroup(user, k)).map(k => ({ key: k, name: GROUP_NAMES[k] })),
    stages: STAGES, totals: summarize(rows),
    byPreparer: groupBy('preparer', 'preparerName'), byForm: groupBy('form', 'form'),
    deadlines, attention, rows: rows.sort((a, b) => STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage) || a.client.localeCompare(b.client)),
    taxdome,
  };
}

function makeDashboardRouter({ wpStore, taxdome, clock }) {
  const router = express.Router();
  const today = () => (clock ? clock() : new Date().toISOString()).slice(0, 10);
  router.get('/api/dashboard', async (req, res) => {
    try {
      const [wps, rets, signoffs, roster] = await Promise.all([
        wpStore.listColl('workpapers'),
        wpStore.listColl('kpiReturns').then(l => l.map(d => Object.assign({ id: d.id }, d.data))),
        wpStore.listColl('data/reviewer/signoff').then(l => new Set(l.filter(d => d.data && d.data.at).map(d => d.id))).catch(() => new Set()),
        wpStore.listColl('kpiStaff').then(l => Object.fromEntries(l.map(d => [person(d.id), d.data]))),
      ]);
      let jobs = null;
      if (taxdome && taxdome.configured && jobsOn()) {
        try { jobs = await taxdome.openJobs(req.query.refresh === '1'); }
        catch (e) { jobs = { jobs: [], at: null, error: 'TaxDome didn\'t answer: ' + e.message }; }
      }
      res.set('Cache-Control', 'no-store');
      res.json(build({ user: req.user, wps, rets, signoffs, roster, today: today(), year: req.query.year, group: cleanGroup(req.query.group), jobs }));
    } catch (e) {
      console.error('dashboard:', e && e.stack || e);
      res.status(500).json({ error: 'The dashboard couldn\'t be loaded. Reload the page.' });
    }
  });
  return router;
}

module.exports = { makeDashboardRouter, build, dueDates, formOf, stageOf, STAGES };
