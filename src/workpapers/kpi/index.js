'use strict';
/* Staff scoring for Workpapers: return difficulty units, review rounds and cycle time, Claude
   grading of Round 1 review notes, the manager queue, My Season, badges, monthly awards, the
   team goal and planning-opportunity flags.

   Its data lives in its own top-level collections (kpiStaff, kpiReturns, kpiGrades, kpiFlags,
   kpiPost, kpiAfter, kpiCal, kpiPulls, kpiSurveys, kpiStrategies, kpiSettings, kpiDirChecks). The page's general data
   API refuses those paths, so the only way in is the routes here, which check who may see what:
   - a preparer sees their own scores;
   - a manager sees the people whose roster entry names them as manager, and the review
     notes on returns they reviewed;
   - an owner sees everyone;
   - everyone sees the team goal bar, the top 3 by points and streaks, badges and award winners.
   Criticals are kept on a scoresheet and never change points or awards. Bonuses are left to the
   Director's discretion, so nothing here holds a bonus amount.
   Directors (an owner not on the roster counts as one) have no unit goals and are left
   out of awards and rankings. They can set a weekly signing goal, and give a Director check on a
   return a manager reviewed; those checks make up the manager's review grade.

   Changes after delivery: the final sign-off delivers the return and locks it. Reopening it
   takes a reviewer and a cause. An error of ours counts against the signer and the preparer, a
   client change doesn't. When the return is signed off again (or the amended return in another
   client year is), the return lines are compared with the delivered ones and the change is graded
   Critical, Standard or Cosmetic like a review note, and a manager can change the grade.
   Each signer gets a post-delivery error rate: returns changed for our error out of returns signed.
   Edits made straight in the tax software, never entered here, can't be seen. */
const express = require('express');
const crypto = require('crypto');
const { requireCsrf, atLeast } = require('../../auth');
const { DbError } = require('../query');
const { sendErr } = require('../db');
const R = require('./rules');
const { gradeNotes } = require('./grader');

const ID = /^[A-Za-z0-9_.@+-]{1,200}$/;
const now = () => new Date().toISOString();
const r2 = v => Math.round(v * 100) / 100;

function makeKpi({ store, access, callClaude, clock, taxdome }) {
  const today = () => (clock ? clock() : now());
  const all = async coll => (await store.listColl(coll)).map(d => Object.assign({ id: d.id }, d.data));
  const get = p => store.getDoc(p);
  const bad = (m, code = 'invalid_argument', status = 400) => new DbError(code, m, status);
  const denied = m => new DbError('not_granted', m || 'You can\'t see that.', 403);
  const isOwner = u => atLeast(u, 'Owner');
  const isMgr = u => atLeast(u, 'Admin');

  async function roster() { const list = await all('kpiStaff'); return Object.fromEntries(list.map(s => [s.id, s])); }
  const nameOf = (ro, e) => (ro[e] && ro[e].name) || String(e || '').split('@')[0];
  // An owner with no roster entry is a Director; anyone else off the roster is scored as an Associate.
  const levelOf = (ro, email, u) => (ro[email] && ro[email].level) || (u && u.id === email && isOwner(u) ? 'Director' : 'Associate');
  const isDirector = (u, ro) => levelOf(ro || {}, u.id, u) === 'Director';

  async function ensureRet(id) {
    const r = await get('kpiReturns/' + id);
    if (r) return r;
    const w = await get('workpapers/' + id);
    const fresh = { wpId: id, events: [], flags: {}, sendBacks: 0, sample: !!(w && w.sample), createdAt: now() };
    await store.setDoc('kpiReturns/' + id, fresh);
    return fresh;
  }
  const saveRet = (id, r) => store.setDoc('kpiReturns/' + id, r);

  async function computeUnits(id, ret) {
    const w = (await get('workpapers/' + id)) || {};
    const docs = (await store.listColl('workpapers/' + id + '/documents')).map(d => d.data);
    const yoy = await get('workpapers/' + id + '/yoy/federal');
    const extra = R.extraStatesOf(w);
    if (ret.catBy !== 'reviewer') ret.cat = R.autoCategory(w, ret.flags, docs, yoy && yoy.rows);
    ret.extraStates = extra;
    ret.units = R.unitsFor(ret.cat, extra);
    ret.complex = R.COMPLEX.has(ret.cat) || !!(ret.flags && ret.flags.ajes);
    return w;
  }

  /* ---------- events from ordinary Workpapers writes ---------- */
  async function onWrite(user, op, path, before, after) {
    try {
      const s = path.split('/');
      if (s[0] === 'workpapers' && s.length === 2 && after && /prep/i.test(String(after.status || '')) && !/review/i.test(String(after.status || ''))) {
        const ret = await ensureRet(s[1]);
        if (!ret.prepStartAt) { ret.prepStartAt = now(); ret.events.push({ t: 'prepStart', by: user.id, at: ret.prepStartAt }); await saveRet(s[1], ret); }
        return;
      }
      if (s[0] === 'workpapers' && s.length === 4 && s[2] === 'signoffs' && s[3] === 'preparer') {
        const id = s[1], ret = await ensureRet(id);
        if (op === 'set' && after) {
          const by = after.by || user.id, at = after.at || now();
          const last = ret.events.filter(e => e.t !== 'note').slice(-1)[0];
          ret.events.push({ t: 'prepSign', by, at });
          if (!ret.firstPrepSignAt) {
            const w = await get('workpapers/' + id) || {};
            ret.firstPrepSignAt = at; ret.preparer = by; ret.clientLabel = label(w);
            ret.prepStartAt = ret.prepStartAt || w.createdAt || at;
          } else if (last && last.t === 'sendBack' && !ret.round1EndAt) {
            ret.round1EndAt = at;     // the preparer's first resubmission ends Round 1
          }
          if (!ret.review1At) await computeUnits(id, ret);
          await saveRet(id, ret);
        } else if (op === 'delete' && before) {
          const at = now();
          if (before.by && before.by !== user.id && isMgr(user)) {
            ret.events.push({ t: 'sendBack', by: user.id, at });
            ret.sendBacks = (Number(ret.sendBacks) || 0) + 1;
            ret.reviewer = ret.reviewer || user.id;
          } else ret.events.push({ t: 'withdraw', by: user.id, at });
          await saveRet(id, ret);
        }
        return;
      }
      if (s[0] === 'data' && s[1] === 'reviewer' && s[2] === 'signoff' && s.length === 4) {
        const id = s[3], ret = await ensureRet(id);
        if (op === 'set' && after) {
          const at = after.at || now();
          ret.events.push({ t: 'final', by: after.by || user.id, at });
          ret.finalAt = at; ret.finalBy = after.by || user.id; ret.reviewer = ret.reviewer || after.by || user.id;
          if (!ret.deliveredAt) { ret.deliveredAt = at; ret.deliveredBy = ret.finalBy; }
          ret.reopened = false;
          if (!ret.review1At && ret.firstPrepSignAt) { ret.review1At = at; ret.cycleDays = R.businessDays(ret.prepStartAt || ret.firstPrepSignAt, at); }
        } else if (op === 'delete') { ret.events.push({ t: 'finalUndo', by: user.id, at: now() }); ret.finalAt = null; ret.finalBy = null; }
        await saveRet(id, ret);
        if (op === 'set' && after) kick(id);
        return;
      }
      if (s[0] === 'workpapers' && s.length === 4 && (s[2] === 'documents' || s[2] === 'yoy') && (op === 'update' || op === 'set') && before && after) {
        await autoNotes(user, s[1], s[2], s[3], before, after);
      }
    } catch (e) {
      console.error('workpapers kpi: event not recorded:', e && e.message);
    }
  }

  /* After the preparer signs off, a reviewer's change to an input or a return line becomes a review note. */
  async function autoNotes(user, id, kind, docId, before, after) {
    if (!isMgr(user)) return;
    const prep = await get('workpapers/' + id + '/signoffs/preparer');
    if (!prep || prep.by === user.id) return;
    if (await get('data/reviewer/signoff/' + id)) return;
    const fmt = v => (typeof v === 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : v === null || v === undefined || v === '' ? 'blank' : String(v));
    const changes = [];
    if (kind === 'documents') {
      const key = (f, i) => String(f && f.box !== undefined ? f.box : '#' + i);
      const old = new Map((before.figures || []).map((f, i) => [key(f, i), f]));
      (after.figures || []).forEach((f, i) => {
        const o = old.get(key(f, i));
        const a = f && f.amount, b = o ? o.amount : undefined;
        if (a === b || (o === undefined && (a === undefined || a === null))) return;
        const ref = after.ref || before.ref || '';
        changes.push({ ref, line: [ref, after.form, f.box !== undefined ? 'box ' + f.box : '', f.label ? '(' + f.label + ')' : ''].filter(Boolean).join(' '), before: b, after: a });
      });
    } else {
      const old = new Map((before.rows || []).map(r => [String(r.line), r]));
      (after.rows || []).forEach(r => {
        const o = old.get(String(r.line));
        if (!o || o.cy === r.cy) return;
        const form = docId === 'federal' ? '' : docId.toUpperCase() + ' ';
        changes.push({ ref: 'YoY', line: form + 'line ' + r.line + (r.label ? ' (' + r.label + ')' : ''), before: o.cy, after: r.cy });
      });
    }
    for (const c of changes.slice(0, 20)) {
      const pid = 'auto-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex');
      await store.setDoc('workpapers/' + id + '/points/' + pid, {
        kind: 'point', ref: c.ref, text: 'Reviewer changed ' + c.line + ' from ' + fmt(c.before) + ' to ' + fmt(c.after),
        by: user.id, at: now(), status: 'addressed', replies: [], auto: true, line: c.line,
        before: typeof c.before === 'number' ? c.before : null, after: typeof c.after === 'number' ? c.after : null,
      });
    }
  }

  /* ---------- grading ---------- */
  async function round1Notes(id, ret) {
    const pts = (await store.listColl('workpapers/' + id + '/points')).map(d => Object.assign({ id: d.id }, d.data));
    return pts.filter(p => p.kind === 'point' && p.by !== ret.preparer && (!ret.firstPrepSignAt || String(p.at) >= String(ret.firstPrepSignAt))
      && (!ret.round1EndAt || String(p.at) <= String(ret.round1EndAt))).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  }
  async function gradeReturn(id, ret, user) {
    const notes = await round1Notes(id, ret);
    const have = new Map((await all('kpiGrades')).filter(g => g.wpId === id).map(g => [g.pointId, g]));
    const todo = notes.filter(p => !have.has(p.id));
    if (!todo.length) return { graded: 0 };
    const w = (await get('workpapers/' + id)) || {};
    const yoy = await get('workpapers/' + id + '/yoy/federal');
    const ro = await roster();
    const names = [w.lastName, w.firstName, w.businessName, w.client, ...Object.values(ro).map(s => s.name)];
    const cat = R.CAT[ret.cat];
    const out = await gradeNotes({ callClaude, notes: todo.map(p => ({ text: p.text, replies: (p.replies || []).map(r => r.text), line: p.line || p.ref, before: p.before, after: p.after, auto: p.auto })),
      ctx: { w, yoyRows: yoy && yoy.rows, returnType: (cat ? cat.l : String(w.filingStatus || 'return')) + (ret.extraStates ? ', ' + (ret.extraStates + 1) + ' state or local returns' : ''), firstYear: ret.flags && ret.flags.firstYear, names } });
    if (out.error) throw bad('Grading didn\'t run: ' + out.error + ' The notes stay ungraded until the next review step.', 'unavailable', 503);
    for (let i = 0; i < todo.length; i++) {
      const p = todo[i], g = out.grades[i] || {};
      // Every grade posts and counts at once; a manager changes it on the preparer's My Season.
      const status = g.severity ? 'posted' : 'queue';
      await store.setDoc('kpiGrades/' + id + '__' + p.id, {
        wpId: id, pointId: p.id, preparer: ret.preparer || null, reviewer: ret.reviewer || user.id, text: String(p.text || '').slice(0, 2000),
        line: p.line || p.ref || '', before: typeof p.before === 'number' ? p.before : null, after: typeof p.after === 'number' ? p.after : null, auto: !!p.auto,
        severity: g.severity || null, confidence: g.confidence || 'low', vague: !!g.vague, taxEffect: g.taxEffect, reason: g.reason || '',
        source: out.source, status, gradedAt: now(), sample: !!ret.sample,
      });
    }
    return { graded: todo.length, source: out.source };
  }

  /* ---------- scope helpers ---------- */
  async function canSeePerson(u, email, ro) {
    if (u.id === email || isOwner(u)) return true;
    ro = ro || await roster();
    if (isDirector(u, ro)) return true;
    return isMgr(u) && !!ro[email] && ro[email].managerEmail === u.id;
  }
  const manages = (u, ret, ro) => isOwner(u) || isDirector(u, ro) || (isMgr(u) && (ret.reviewer === u.id || (ro[ret.preparer] && ro[ret.preparer].managerEmail === u.id)));
  async function visibleIds(u) {
    const ws = await store.listColl('workpapers');
    return new Map(ws.filter(d => access.visible(u, 'workpapers/' + d.id, d.data)).map(d => [d.id, d.data]));
  }
  const lblFor = (D, vis, id) => (vis.has(id) ? label(vis.get(id)) : D.wpIds && D.wpIds.has(id) ? 'A return you can no longer open'
    : ((D.rets.find(r => r.wpId === id) || {}).clientLabel || 'A removed return'));
  const label = w => (w ? String(w.businessName || (w.lastName ? w.lastName + (w.firstName ? ', ' + w.firstName : '') : w.client || '')) + (w.taxYear ? ' ' + w.taxYear : '') : '');

  async function load() {
    const [rets, grades, flags, surveys, strategies, posts, ro, settings, checks, afters] = await Promise.all([
      all('kpiReturns'), all('kpiGrades'), all('kpiFlags'), all('kpiSurveys'), all('kpiStrategies'), all('kpiPost'), roster(), get('kpiSettings/main'), all('kpiDirChecks'), all('kpiAfter')]);
    const wpIds = new Set((await store.listColl('workpapers')).map(d => d.id));
    return { rets, grades, flags, surveys, strategies, posts, ro, settings: settings || {}, wpIds, checks, afters };
  }
  const eligible = ro => Object.values(ro).filter(s => s.active !== false && !R.UNSCORED.has(s.level)).map(s => s.id);
  const windowRets = (rets, who, from, to) => rets.filter(r => r.preparer === who && R.inRange(r.firstPrepSignAt, from, to));

  function awardsFor(month, D) {
    return R.monthlyAwards(month, eligible(D.ro), { returns: D.rets, grades: D.grades, surveys: D.surveys, flags: D.flags });
  }
  function monthsWithData(D) {
    const ms = [...new Set(D.rets.map(r => R.monthOf(r.firstPrepSignAt)).filter(Boolean))].sort();
    return ms;
  }
  function badgesFor(who, D, awardsByMonth) {
    const b = [];
    const st = R.streaks(D.rets.filter(r => r.preparer === who), D.grades);
    if (st.best >= 10) b.push({ k: 'cleanStreak', l: 'Clean Streak', why: st.best + ' clean returns in a row' });
    const hl = Object.entries(awardsByMonth).filter(([, a]) => a.some(x => x.k === 'heavyLifter' && x.who === who)).map(([m]) => m);
    if (hl.length) b.push({ k: 'heavyLifter', l: 'Heavy Lifter', why: 'Most complex units in ' + hl.join(', ') });
    const valid = D.flags.filter(f => f.by === who && f.valid === true).length;
    if (valid >= 3) b.push({ k: 'spotter', l: 'Spotter', why: valid + ' planning flags marked valid' });
    D.strategies.filter(s => s.who === who).sort((a, c) => a.n - c.n).forEach(s => b.push({ k: 'strategy' + s.n, l: R.STRATEGIES[s.n - 1] || 'Strategy ' + s.n, strategy: s.n, why: 'Signed off ' + String(s.at).slice(0, 10) }));
    return b;
  }
  /** Small goals within reach: what the next badge or best needs. Only what this person can move. */
  function nextUpFor(who, D, game, badges, streak) {
    const out = [], has = k => badges.some(b => b.k === k);
    if (!has("cleanStreak")) out.push({ k: "cleanStreak", l: "Clean Streak badge", have: streak.current, need: 10, unit: "clean returns in a row" });
    else if (streak.current < streak.best) out.push({ k: "bestStreak", l: "Beat your best clean streak", have: streak.current, need: streak.best + 1, unit: "clean returns in a row" });
    if (!has("spotter")) out.push({ k: "spotter", l: "Spotter badge", have: D.flags.filter(f => f.by === who && f.valid === true).length, need: 3, unit: "planning flags marked valid" });
    out.push({ k: "cleanSheet", l: "In the running for Clean Sheet this month", have: game.monthUnits, need: 8, unit: "units this month" });
    if (game.bestWeek && game.week.units >= game.bestWeek.units / 2) out.push({ k: "bestWeek", l: "Beat your best week", have: game.week.units, need: r2(game.bestWeek.units + 0.25), unit: "units this week", note: "Best so far: " + game.bestWeek.units + " units, week of " + game.bestWeek.from });
    const n = D.strategies.filter(s => s.who === who).length;
    if (n < R.STRATEGIES.length) out.push({ k: "strategies", l: "Planning strategies signed off", have: n, need: R.STRATEGIES.length, unit: "strategies" });
    return out.map(x => Object.assign(x, { done: x.have >= x.need }));
  }
  function allAwards(D) {
    const cur = R.monthOf(today());
    const out = {};
    for (const m of monthsWithData(D)) if (m < cur) out[m] = awardsFor(m, D);
    return out;
  }

  /* ---------- changes after delivery ---------- */
  const AFTER_KINDS = ['change', 'reject', 'notice', 'amendment'];
  const CAUSES = ['ours', 'client', 'early'];
  const AFTER_KIND_L = { change: 'Changed after delivery', reject: 'E-file reject after delivery', notice: 'IRS or state notice after delivery', amendment: 'Amended return' };
  // Once the final sign-off is in, the return's inputs, lines and preparer sign-off are locked.
  const LOCKED = /^workpapers\/([^/]+)\/(documents\/[^/]+|yoy\/[^/]+|signoffs\/preparer)$/;
  const FINAL = /^data\/reviewer\/signoff\/([^/]+)$/;
  /** Called by the data API before a write. Refuses changes to a delivered return, and taking its
      final sign-off off any way but Reopen, which asks for the cause. */
  async function guard(user, op, path) {
    if (op !== 'set' && op !== 'update' && op !== 'delete') return;
    const m = LOCKED.exec(path), f = FINAL.exec(path);
    const id = m ? m[1] : f && op === 'delete' ? f[1] : null;
    if (!id || !(await get('data/reviewer/signoff/' + id))) return;
    throw bad(f ? 'This return was delivered. Use Reopen on the return and say why it\'s changing.'
      : 'This return was delivered and is locked. A reviewer reopens it with the reason for the change.', 'failed_precondition', 409);
  }
  async function yoyAll(id) {
    const docs = await store.listColl('workpapers/' + id + '/yoy');
    return Object.fromEntries(docs.map(d => [d.id, ((d.data && d.data.rows) || []).map(r => ({ line: String(r.line), label: r.label || '', cy: r.cy === undefined ? null : r.cy }))]));
  }
  const blank = v => v === null || v === undefined || v === '';
  const fmtN = v => (typeof v === 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : blank(v) ? 'blank' : String(v));
  function diffLines(before, after) {
    const out = [];
    for (const doc of [...new Set([...Object.keys(before || {}), ...Object.keys(after || {})])]) {
      const old = new Map(((before || {})[doc] || []).map(r => [r.line, r])), seen = new Set();
      for (const r of (after || {})[doc] || []) {
        seen.add(r.line);
        const o = old.get(r.line), b = o ? o.cy : null;
        if (b === r.cy || (blank(b) && blank(r.cy))) continue;
        out.push({ form: doc, line: r.line, label: r.label || (o && o.label) || '', before: blank(b) ? null : b, after: blank(r.cy) ? null : r.cy });
      }
      for (const [line, o] of old) if (!seen.has(line) && !blank(o.cy)) out.push({ form: doc, line, label: o.label || '', before: o.cy, after: null });
    }
    return out;
  }
  const lineName = c => (c.form === 'federal' ? 'Federal' : String(c.form).toUpperCase()) + ' line ' + c.line + (c.label ? ' (' + c.label + ')' : '');
  const delta = c => Math.abs((typeof c.after === 'number' ? c.after : 0) - (typeof c.before === 'number' ? c.before : 0));
  /** Compares the return lines with the delivered ones (when asked) and grades the change like a review note. */
  async function gradeAfter(aid, a, compare) {
    const target = a.amendWpId || a.wpId;
    const changes = compare ? diffLines(a.beforeLines || {}, await yoyAll(target)).slice(0, 40) : (a.changes || []);
    const big = changes.filter(c => typeof c.before === 'number' || typeof c.after === 'number').sort((x, y) => delta(y) - delta(x))[0] || null;
    const text = AFTER_KIND_L[a.kind] + ': ' + a.what + (a.beforeLines ? (changes.length ? '. Return lines changed: ' + changes.slice(0, 12).map(c => lineName(c) + ' ' + fmtN(c.before) + ' to ' + fmtN(c.after)).join('; ') + '.' : '. No return lines changed.') : '');
    const w = (await get('workpapers/' + target)) || {};
    const ret = (await get('kpiReturns/' + a.wpId)) || {};
    const ro = await roster();
    const yoy = await get('workpapers/' + target + '/yoy/federal');
    const cat = R.CAT[ret.cat];
    const out = await gradeNotes({ callClaude, notes: [{ text, replies: [], line: big ? lineName(big) : '', before: big && typeof big.before === 'number' ? big.before : undefined, after: big && typeof big.after === 'number' ? big.after : undefined, auto: false }],
      ctx: { w, yoyRows: yoy && yoy.rows, returnType: (cat ? cat.l : String(w.filingStatus || 'return')) + ', changed after it was delivered to the client', firstYear: ret.flags && ret.flags.firstYear,
        names: [w.lastName, w.firstName, w.businessName, w.client, ...Object.values(ro).map(x => x.name)] } });
    const base = { changes, text: text.slice(0, 3000), line: big ? lineName(big) : '', comparedAt: compare ? now() : (a.comparedAt || null) };
    if (out.error) return store.updateDoc('kpiAfter/' + aid, Object.assign(base, { status: 'queue', gradeError: String(out.error).slice(0, 300) }));
    const g = out.grades[0] || {};
    return store.updateDoc('kpiAfter/' + aid, Object.assign(base, { severity: g.severity || null, confidence: g.confidence || 'low', vague: !!g.vague, taxEffect: typeof g.taxEffect === 'number' ? g.taxEffect : null,
      reason: g.reason || '', source: out.source || null, status: g.severity ? 'posted' : 'queue', gradedAt: now(), gradeError: null }));
  }
  // Grading runs after the write that set it off has answered; idle() lets the tests wait for it.
  const jobs = new Set();
  function track(fn) {
    const p = Promise.resolve().then(fn).catch(e => console.error('workpapers kpi: after-delivery grading failed:', e && e.message)).finally(() => jobs.delete(p));
    jobs.add(p); return p;
  }
  // A final sign-off grades whatever was waiting for this return (or for this amended client year).
  function kick(id) {
    return track(async () => {
      const list = (await all('kpiAfter')).filter(a => a.status === 'waiting' && (a.amendWpId ? a.amendWpId === id : a.wpId === id));
      for (const a of list) await gradeAfter(a.id, a, true);
    });
  }
  const idle = async () => { while (jobs.size) await Promise.all([...jobs]); };
  const managerOf = (ro, e) => (ro[e] && ro[e].managerEmail) || null;
  const seesAfter = (u, a, ro) => isOwner(u) || [a.by, a.signer, a.reviewer, a.preparer].includes(u.id) || [managerOf(ro, a.signer), managerOf(ro, a.preparer)].includes(u.id);
  function afterOut(D, vis, a) {
    return { id: a.id, wpId: a.wpId, client: lblFor(D, vis, a.wpId), amendClient: a.amendWpId ? lblFor(D, vis, a.amendWpId) : null, kind: a.kind, kindL: AFTER_KIND_L[a.kind], cause: R.causeOf(a), what: a.what,
      signer: a.signer, signerName: a.signer ? nameOf(D.ro, a.signer) : null, preparer: a.preparer, preparerName: a.preparer ? nameOf(D.ro, a.preparer) : null, byName: nameOf(D.ro, a.by),
      reopened: !!a.reopened, changes: a.changes || [], line: a.line || '', status: a.status, severity: R.sevAfter(a), claude: a.severity || null, confidence: a.confidence || null, reason: a.reason || '',
      taxEffect: a.taxEffect === undefined ? null : a.taxEffect, source: a.source || null, gradeError: a.gradeError || null, dispute: a.dispute || null, decision: a.decision || null, at: a.at, gradedAt: a.gradedAt || null };
  }
  /** The post-delivery rate and list for My Season, or null when the person has nothing delivered. */
  function afterFor(D, vis, who, role) {
    const rate = R.postDelivery(D.rets, D.afters, who, role);
    if (!rate.signed) return null;
    const k = role === 'preparer' ? 'preparer' : 'signer';
    return Object.assign(rate, { list: D.afters.filter(a => a[k] === who).map(a => afterOut(D, vis, a)).sort((x, y) => String(y.at).localeCompare(String(x.at))).slice(0, 40) });
  }
  function afterWhy(a) {
    const why = [];
    if (a.status === 'waiting') why.push('Waiting for the new sign-off');
    if (a.status === 'queue') why.push('Needs a grade');
    if (R.sevAfter(a) === 'Critical' && a.status !== 'decided' && R.causeOf(a) === 'ours') why.push('Critical');
    return why;
  }

  /* ---------- routes ---------- */
  const router = express.Router();
  const wrap = fn => async (req, res) => { try { res.json(await fn(req, req.body || {})); } catch (e) { sendErr(res, e); } };
  const wpId = v => { const id = String(v || ''); if (!ID.test(id)) throw bad('Say which client year.'); return id; };

  router.get('/api/kpi/units', wrap(async req => {
    const vis = await visibleIds(req.user);
    const rets = new Map((await all('kpiReturns')).map(r => [r.wpId, r]));
    const out = {};
    for (const [id, w] of vis) {
      const r = rets.get(id);
      if (r && typeof r.units === 'number') out[id] = { u: r.units, ok: !!r.difficultyConfirmedAt };
      else out[id] = { u: R.unitsFor(R.autoCategory(w, r && r.flags, [], []), R.extraStatesOf(w)), est: true };
    }
    return { units: out };
  }));

  router.get('/api/kpi/return/:id', wrap(async req => {
    const id = wpId(req.params.id);
    await access.checkRead(req.user, 'workpapers/' + id);
    const w = await get('workpapers/' + id);
    if (!w) throw bad('That client year no longer exists.', 'not_found', 404);
    const r = (await get('kpiReturns/' + id)) || { wpId: id, flags: {}, events: [], sendBacks: 0 };
    if (!r.review1At) await computeUnits(id, r);
    const ro = await roster();
    const mineOrMgr = r.preparer === req.user.id || isMgr(req.user);
    const grades = mineOrMgr ? (await all('kpiGrades')).filter(g => g.wpId === id).map(g => ({ id: g.id, pointId: g.pointId, severity: R.sevOf(g), claude: g.severity, confidence: g.confidence, reason: g.reason, taxEffect: g.taxEffect, status: g.status, dispute: g.dispute || null, decision: g.decision || null, source: g.source, vague: g.vague })) : [];
    return {
      ret: { cat: r.cat, units: r.units, extraStates: r.extraStates, flags: r.flags || {}, catBy: r.catBy || 'auto', confirmed: !!r.difficultyConfirmedAt,
        rounds: r.review1At ? 1 + (Number(r.sendBacks) || 0) : null, sendBacks: Number(r.sendBacks) || 0, cycleDays: r.cycleDays === undefined ? null : r.cycleDays,
        preparer: r.preparer || null, preparerName: r.preparer ? nameOf(ro, r.preparer) : null, review1At: r.review1At || null, firstPrepSignAt: r.firstPrepSignAt || null, round1EndAt: r.round1EndAt || null },
      grades, isPreparer: r.preparer === req.user.id, canManage: manages(req.user, r, ro),
      dirCheck: await dirCheckFor(req.user, id, r, ro),
      delivered: !!r.deliveredAt, reopened: !!r.reopened, locked: !!(await get('data/reviewer/signoff/' + id)), canReopen: isMgr(req.user),
      after: await (async () => {
        const list = (await all('kpiAfter')).filter(a => (a.wpId === id || a.amendWpId === id) && seesAfter(req.user, a, ro));
        if (!list.length) return [];
        const D = { ro, rets: [r], wpIds: null }, vis = await visibleIds(req.user);
        return list.map(a => Object.assign(afterOut(D, vis, a), { mine: a.signer === req.user.id || a.preparer === req.user.id })).sort((x, y) => String(y.at).localeCompare(String(x.at)));
      })(),
    };
  }));

  // The preparer's facts about the return. They set the units until the reviewer confirms them at Review 1.
  router.post('/api/kpi/flags', requireCsrf, wrap(async (req, b) => {
    const id = wpId(b.wpId);
    if (!atLeast(req.user, 'Preparer')) throw denied('Viewers can\'t change this.');
    await access.checkWrite(req.user, 'update', 'workpapers/' + id + '/kpi/flags', {});
    const ret = await ensureRet(id);
    if (ret.review1At) throw bad('The reviewer has already confirmed this return\'s difficulty.', 'failed_precondition', 409);
    const f = {};
    for (const k of R.FLAG_KEYS) f[k] = !!(b.flags && b.flags[k]);
    f.jobKind = R.JOB_KINDS.includes(b.flags && b.flags.jobKind) ? b.flags.jobKind : 'original';
    ret.flags = f;
    await computeUnits(id, ret);
    await saveRet(id, ret);
    return { ok: true, cat: ret.cat, units: ret.units };
  }));

  /* Review 1: the reviewer confirms or overrides the difficulty, then Round 1 notes are graded.
     Runs before the first send-back or the final sign-off, and again at each later reviewer step
     for any Round 1 notes still ungraded. */
  router.post('/api/kpi/review1', requireCsrf, wrap(async (req, b) => {
    const id = wpId(b.wpId);
    if (!isMgr(req.user)) throw denied('Only reviewers do Review 1.');
    await access.checkRead(req.user, 'workpapers/' + id);
    const ret = await ensureRet(id);
    if (!ret.firstPrepSignAt) {
      const prep = await get('workpapers/' + id + '/signoffs/preparer');
      if (!prep) throw bad('The preparer hasn\'t signed off yet.', 'failed_precondition', 409);
      ret.firstPrepSignAt = prep.at || now(); ret.preparer = prep.by;
      const w = await get('workpapers/' + id) || {};
      ret.clientLabel = label(w);
      ret.prepStartAt = ret.prepStartAt || w.createdAt || ret.firstPrepSignAt;
    }
    if (b.cat !== undefined) {
      if (!R.CAT[b.cat]) throw bad('Pick a difficulty from the list.');
      if (ret.review1At && ret.difficultyConfirmedAt && b.cat !== ret.cat && !isOwner(req.user)) throw bad('The difficulty was already confirmed at Review 1.', 'failed_precondition', 409);
      await computeUnits(id, ret);
      if (b.cat !== ret.cat) { ret.catAuto = ret.cat; ret.cat = b.cat; ret.catBy = 'reviewer'; ret.units = R.unitsFor(b.cat, ret.extraStates); ret.complex = R.COMPLEX.has(b.cat) || !!(ret.flags && ret.flags.ajes); }
      if (!ret.difficultyConfirmedAt) { ret.difficultyConfirmedAt = now(); ret.difficultyConfirmedBy = req.user.id; }
    }
    if (!ret.difficultyConfirmedAt) throw bad('Confirm the return\'s difficulty first.', 'failed_precondition', 409);
    ret.reviewer = ret.reviewer || req.user.id;
    if (!ret.review1At) { ret.review1At = now(); ret.cycleDays = R.businessDays(ret.prepStartAt || ret.firstPrepSignAt, ret.review1At); ret.events.push({ t: 'review1', by: req.user.id, at: ret.review1At }); }
    await saveRet(id, ret);

    // Rewrites of vague notes: the review point itself is reworded and graded again.
    const rw = b.rewrites && typeof b.rewrites === 'object' ? b.rewrites : {};
    for (const [pid, text] of Object.entries(rw).slice(0, 50)) {
      const t = String(text || '').trim().slice(0, 2000);
      const g = await get('kpiGrades/' + id + '__' + pid);
      if (!t || !g || !g.vague || g.status === 'decided' || !ID.test(pid)) continue;
      const p = await get('workpapers/' + id + '/points/' + pid);
      if (!p) continue;
      await store.updateDoc('workpapers/' + id + '/points/' + pid, { text: t, rewrittenFrom: p.text, rewrittenAt: now() });
      await store.deleteDoc('kpiGrades/' + id + '__' + pid);
    }
    for (const pid of [].concat(b.toManager || []).slice(0, 50)) {
      const g = await get('kpiGrades/' + id + '__' + String(pid));
      if (g && g.vague) await store.updateDoc('kpiGrades/' + id + '__' + String(pid), { vagueSent: true });
    }
    const run = await gradeReturn(id, ret, req.user);
    const notes = await round1Notes(id, ret);
    const grades = new Map((await all('kpiGrades')).filter(g => g.wpId === id).map(g => [g.pointId, g]));
    return {
      units: ret.units, cat: ret.cat, source: run.source,
      notes: notes.map(p => { const g = grades.get(p.id) || {}; return { pointId: p.id, text: p.text, auto: !!p.auto, line: p.line || p.ref || '', severity: g.severity || null, confidence: g.confidence, reason: g.reason, status: g.status || null, vague: !!g.vague && g.status !== 'decided', source: g.source }; }),
    };
  }));

  // Disputes were taken out: managers change grades directly and talk it through with the preparer.
  const NO_DISPUTE = 'Disputes were removed. Talk to your manager; they can change the grade on your My Season.';
  router.post('/api/kpi/dispute', requireCsrf, wrap(async () => { throw new DbError('gone', NO_DISPUTE, 410); }));

  router.post('/api/kpi/decide', requireCsrf, wrap(async (req, b) => {
    const gid = String(b.gradeId || ''); if (!ID.test(gid)) throw bad('Which note?');
    const g = await get('kpiGrades/' + gid);
    if (!g) throw bad('That grade no longer exists.', 'not_found', 404);
    const ro = await roster();
    const ret = (await get('kpiReturns/' + g.wpId)) || {};
    if (!manages(req.user, Object.assign({}, ret, { reviewer: ret.reviewer || g.reviewer }), ro)) throw denied('Only the reviewer, the preparer\'s manager or an owner decides this.');
    if (g.preparer === req.user.id && !isOwner(req.user)) throw denied('Your manager changes grades on your returns.');
    if (!R.SEV.includes(b.severity)) throw bad('Pick Critical, Standard or Cosmetic.');
    const reason = String(b.reason || '').trim().slice(0, 1000);
    // Back to Claude's grade with no reason: the manager's change comes off.
    if (b.severity === g.severity && !reason) { await store.updateDoc('kpiGrades/' + gid, { status: 'posted', decision: null }); return { ok: true, cleared: true }; }
    await store.updateDoc('kpiGrades/' + gid, { status: 'decided', decision: { by: req.user.id, severity: b.severity, reason, at: now() } });
    return { ok: true };
  }));

  router.get('/api/kpi/queue', wrap(async req => {
    if (!isMgr(req.user)) throw denied('The manager queue is for reviewers and managers.');
    const D = await load();
    const vis = await visibleIds(req.user);
    const rets = new Map(D.rets.map(r => [r.wpId, r]));
    const items = [];
    // Review-note grades no longer queue: they post, and managers change them on My Season.
    const flags = D.flags.filter(f => (isOwner(req.user) || f.manager === req.user.id) && vis.has(f.wpId))
      .map(f => Object.assign({}, f, { byName: nameOf(D.ro, f.by), managerName: nameOf(D.ro, f.manager), client: label(vis.get(f.wpId)) }))
      .sort((a, c) => String(c.at).localeCompare(String(a.at)));
    const posts = D.posts.filter(p => vis.has(p.wpId) && (isOwner(req.user) || p.by === req.user.id || p.reviewer === req.user.id || (D.ro[p.preparer] && D.ro[p.preparer].managerEmail === req.user.id)))
      .map(p => Object.assign({}, p, { client: label(vis.get(p.wpId)), preparerName: nameOf(D.ro, p.preparer), reviewerName: nameOf(D.ro, p.reviewer) }))
      .sort((a, c) => String(c.at).localeCompare(String(a.at)));
    const filed = [...vis.entries()].filter(([id]) => rets.get(id) && rets.get(id).preparer).map(([id, w]) => ({ wpId: id, client: label(w), delivered: !!rets.get(id).deliveredAt })).sort((a, c) => a.client.localeCompare(c.client));
    // Made-up history in the preview has no workpaper behind it, so it is shown by its saved label.
    const after = D.afters.filter(a => (vis.has(a.wpId) || (a.sample && !D.wpIds.has(a.wpId))) && seesAfter(req.user, a, D.ro)).map(a => Object.assign(afterOut(D, vis, a), { why: afterWhy(a), canDecide: (isOwner(req.user) || isDirector(req.user, D.ro) || [managerOf(D.ro, a.signer), managerOf(D.ro, a.preparer)].includes(req.user.id)) && req.user.id !== a.signer && req.user.id !== a.preparer }))
      .sort((a, c) => String(c.at).localeCompare(String(a.at)));
    const people = Object.values(D.ro).filter(s => s.active !== false && (isOwner(req.user) || s.managerEmail === req.user.id || s.id === req.user.id)).map(s => ({ email: s.id, name: s.name, level: s.level, manager: s.managerEmail || '' }));
    return { items, flags, posts, after, filed, people, isOwner: isOwner(req.user), me: req.user.id };
  }));

  /* Calibration: once a quarter a manager blind-grades about 50 graded notes; agreement is the
     share where the manager picks the same severity Claude did. */
  router.get('/api/kpi/calibration', wrap(async req => {
    if (!isMgr(req.user)) throw denied();
    const q = /^\d{4}-Q[1-4]$/.test(String(req.query.quarter || '')) ? String(req.query.quarter) : R.quarterOf(today());
    const D = await load(); const vis = await visibleIds(req.user);
    const pool = D.grades.filter(g => g.severity && vis.has(g.wpId) && R.quarterOf(g.gradedAt) === q && g.source !== 'none')
      .map(g => ({ g, h: crypto.createHash('sha256').update(q + req.user.id + g.id).digest('hex') })).sort((a, c) => a.h.localeCompare(c.h)).slice(0, 50).map(x => x.g);
    const saved = (await get('kpiCal/' + q + '__' + req.user.id)) || { answers: {} };
    const done = pool.length > 0 && pool.every(g => saved.answers[g.id]);
    const items = pool.map(g => {
      const o = { gradeId: g.id, text: g.text, line: g.line, before: g.before, after: g.after, auto: g.auto, mine: saved.answers[g.id] || null };
      if (done) { o.claude = g.severity; o.reason = g.reason; }
      return o;
    });
    const agree = done ? r2(pool.filter(g => saved.answers[g.id] === g.severity).length / pool.length) : null;
    const quarters = [...new Set(D.grades.map(g => R.quarterOf(g.gradedAt)))].sort().reverse();
    return { quarter: q, quarters, items, done, agreement: agree, target: 0.85 };
  }));
  router.post('/api/kpi/calibration', requireCsrf, wrap(async (req, b) => {
    if (!isMgr(req.user)) throw denied();
    const q = String(b.quarter || ''); if (!/^\d{4}-Q[1-4]$/.test(q)) throw bad('Which quarter?');
    const cur = (await get('kpiCal/' + q + '__' + req.user.id)) || { manager: req.user.id, quarter: q, answers: {} };
    for (const [gid, sev] of Object.entries(b.answers || {}).slice(0, 60)) if (ID.test(gid) && R.SEV.includes(sev)) cur.answers[gid] = sev;
    cur.at = now();
    await store.setDoc('kpiCal/' + q + '__' + req.user.id, cur);
    return { ok: true };
  }));

  // Re-review: an owner pulls up to 3 Clean-rated returns per manager per quarter.
  router.get('/api/kpi/pulls', wrap(async req => {
    if (!isOwner(req.user)) throw denied('Re-review pulls are for owners.');
    const q = /^\d{4}-Q[1-4]$/.test(String(req.query.quarter || '')) ? String(req.query.quarter) : R.quarterOf(today());
    const D = await load(); const vis = await visibleIds(req.user);
    const pulls = (await all('kpiPulls')).filter(p => p.quarter === q);
    const byRev = {};
    for (const r of D.rets) {
      if (!r.reviewer || !r.review1At || R.quarterOf(r.review1At) !== q || !vis.has(r.wpId)) continue;
      const qy = R.returnQuality(r, D.grades);
      (byRev[r.reviewer] = byRev[r.reviewer] || { reviewer: r.reviewer, name: nameOf(D.ro, r.reviewer), clean: 0, pulls: [] });
      if (qy.clean) byRev[r.reviewer].clean++;
    }
    for (const p of pulls) {
      (byRev[p.reviewer] = byRev[p.reviewer] || { reviewer: p.reviewer, name: nameOf(D.ro, p.reviewer), clean: 0, pulls: [] });
      byRev[p.reviewer].pulls.push(Object.assign({}, p, { client: label(vis.get(p.wpId)), preparerName: nameOf(D.ro, p.preparer) }));
    }
    return { quarter: q, managers: Object.values(byRev).sort((a, c) => a.name.localeCompare(c.name)) };
  }));
  router.post('/api/kpi/pulls', requireCsrf, wrap(async (req, b) => {
    if (!isOwner(req.user)) throw denied('Re-review pulls are for owners.');
    const q = String(b.quarter || ''); if (!/^\d{4}-Q[1-4]$/.test(q)) throw bad('Which quarter?');
    const rev = String(b.reviewer || '');
    const D = await load(); const vis = await visibleIds(req.user);
    const pulls = (await all('kpiPulls')).filter(p => p.quarter === q && p.reviewer === rev);
    const left = 3 - pulls.length;
    if (left <= 0) throw bad('You have already pulled 3 returns for this manager this quarter.', 'failed_precondition', 409);
    const taken = new Set(pulls.map(p => p.wpId));
    const pool = D.rets.filter(r => r.reviewer === rev && r.review1At && R.quarterOf(r.review1At) === q && vis.has(r.wpId) && !taken.has(r.wpId) && R.returnQuality(r, D.grades).clean);
    const pick = pool.map(r => ({ r, h: crypto.randomBytes(4).readUInt32BE(0) })).sort((a, c) => a.h - c.h).slice(0, left).map(x => x.r);
    for (const r of pick) await store.setDoc('kpiPulls/' + q + '__' + r.wpId, { quarter: q, wpId: r.wpId, reviewer: rev, preparer: r.preparer, by: req.user.id, at: now(), result: null, note: '' });
    return { pulled: pick.length };
  }));
  router.post('/api/kpi/pull-result', requireCsrf, wrap(async (req, b) => {
    if (!isOwner(req.user)) throw denied();
    const id = String(b.id || ''); if (!ID.test(id)) throw bad('Which pull?');
    if (!['confirmed', 'errors'].includes(b.result)) throw bad('Say whether the return held up.');
    await store.updateDoc('kpiPulls/' + id, { result: b.result, note: String(b.note || '').slice(0, 1000), resultAt: now() });
    return { ok: true };
  }));

  /* Changes after delivery. A reviewer or manager logs what happened and whose it was; for a change,
     the return is reopened (the final sign-off comes off) and its lines are kept to compare with
     when it is signed off again. An amendment prepared in another client year is compared with
     the delivered lines when that year is signed off. */
  async function logAfter(req, b) {
    const id = wpId(b.wpId);
    if (!isMgr(req.user)) throw denied('A reviewer or manager logs a change after delivery.');
    await access.checkRead(req.user, 'workpapers/' + id);
    if (!AFTER_KINDS.includes(b.kind)) throw bad('Pick what happened: a change, a reject, a notice or an amendment.');
    if (!CAUSES.includes(b.cause)) throw bad('Say whose it was: our error, a client change, or signed off too early.');
    if (b.cause === 'early' && b.kind !== 'change') throw bad('A reject, notice or amendment means the return went out, so it wasn\'t signed off too early.');
    const what = String(b.what || '').trim().slice(0, 1500);
    if (!what) throw bad('Say what was wrong or what changed.');
    const ret = await ensureRet(id);
    const so = await get('data/reviewer/signoff/' + id);
    if (!so && !ret.deliveredAt) throw bad('This return hasn\'t been delivered. Before the final sign-off, changes are ordinary review notes.', 'failed_precondition', 409);
    const reopen = !!b.reopen;
    if (reopen && !so) throw bad('This return is already open.', 'failed_precondition', 409);
    let amend = null;
    if (b.amendWpId && b.amendWpId !== id) {
      amend = wpId(b.amendWpId);
      await access.checkRead(req.user, 'workpapers/' + amend);
      if (!(await get('workpapers/' + amend))) throw bad('That amended client year no longer exists.', 'not_found', 404);
    }
    const w = (await get('workpapers/' + id)) || {};
    const ours = b.cause === 'ours', later = ours && (reopen || !!amend);
    const aid = id + '__' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex');
    const item = { wpId: id, kind: b.kind, cause: b.cause, what, by: req.user.id, at: now(),
      signer: (so && so.by) || ret.finalBy || ret.deliveredBy || ret.reviewer || null, preparer: ret.preparer || null, reviewer: ret.reviewer || null,
      reopened: reopen, amendWpId: amend, beforeLines: later ? await yoyAll(id) : null, changes: [], status: !ours ? 'none' : later ? 'waiting' : 'grading', clientLabel: label(w), sample: !!ret.sample };
    await store.setDoc('kpiAfter/' + aid, item);
    if (reopen) {
      await store.deleteDoc('data/reviewer/signoff/' + id);
      const next = await store.updateDoc('workpapers/' + id, { reviewedBy: null, reviewedAt: null, status: 'In review' });
      if (access.note) access.note(id, next);
      const cur = await ensureRet(id);
      cur.events.push({ t: 'reopen', by: req.user.id, at: item.at, cause: b.cause, kind: b.kind });
      cur.finalAt = null; cur.finalBy = null; cur.reopened = true;
      await saveRet(id, cur);
    }
    if (item.status === 'grading') track(async () => { const a = await get('kpiAfter/' + aid); if (a) await gradeAfter(aid, a, false); });
    return { ok: true, id: aid, status: item.status, reopened: reopen };
  }
  router.post('/api/kpi/after', requireCsrf, wrap(logAfter));
  // The older post-filing log: a reject, notice or amendment logged as our error, without reopening.
  router.post('/api/kpi/postfiling', requireCsrf, wrap((req, b) => logAfter(req, { wpId: b.wpId, kind: b.kind, cause: 'ours', what: b.note, reopen: false })));

  router.post('/api/kpi/after-dispute', requireCsrf, wrap(async () => { throw new DbError('gone', NO_DISPUTE, 410); }));

  // The owner, a Director, or the signer's or preparer's manager changes it; never the signer or preparer.
  router.post('/api/kpi/after-decide', requireCsrf, wrap(async (req, b) => {
    const aid = String(b.id || ''); if (!ID.test(aid)) throw bad('Which change?');
    const a = await get('kpiAfter/' + aid);
    if (!a) throw bad('That change no longer exists.', 'not_found', 404);
    const ro = await roster();
    const may = isOwner(req.user) || isDirector(req.user, ro) || (isMgr(req.user) && [managerOf(ro, a.signer), managerOf(ro, a.preparer)].includes(req.user.id));
    if (!may) throw denied('The owner or the signer\'s manager decides this.');
    if (req.user.id === a.signer || req.user.id === a.preparer) throw denied('Someone other than the signer or the preparer changes this grade.');
    const cause = b.cause === 'client' ? 'client' : 'ours';
    if (cause === 'ours' && !R.SEV.includes(b.severity)) throw bad('Pick Critical, Standard or Cosmetic.');
    const reason = String(b.reason || '').trim().slice(0, 1000);
    const patch = { status: 'decided', decision: { by: req.user.id, cause, severity: cause === 'ours' ? b.severity : null, reason, at: now() } };
    await store.updateDoc('kpiAfter/' + aid, patch);
    return { ok: true };
  }));
  // Grade again: after a grading failure, or to compare again once the return is signed off.
  router.post('/api/kpi/after-regrade', requireCsrf, wrap(async (req, b) => {
    const aid = String(b.id || ''); if (!ID.test(aid)) throw bad('Which change?');
    const a = await get('kpiAfter/' + aid);
    if (!a) throw bad('That change no longer exists.', 'not_found', 404);
    const ro = await roster();
    if (!isMgr(req.user) || !seesAfter(req.user, a, ro)) throw denied();
    if (R.causeOf(a) !== 'ours' || a.status === 'decided') throw bad('Nothing to grade on this change.', 'failed_precondition', 409);
    const signed = !!(await get('data/reviewer/signoff/' + (a.amendWpId || a.wpId)));
    if (a.status === 'waiting' && !signed) throw bad('The return hasn\'t been signed off again yet.', 'failed_precondition', 409);
    await track(() => gradeAfter(aid, a, !!a.beforeLines && signed));
    return { ok: true };
  }));

  // Planning opportunity flags: assigned to the client's tax manager, who marks them valid and then converted.
  router.post('/api/kpi/flag', requireCsrf, wrap(async (req, b) => {
    if (!atLeast(req.user, 'Preparer')) throw denied('Viewers can\'t flag opportunities.');
    const id = wpId(b.wpId);
    await access.checkRead(req.user, 'workpapers/' + id);
    const note = String(b.note || '').trim().replace(/\s+/g, ' ').slice(0, 300);
    if (!note) throw bad('Write the opportunity in one line.');
    const w = (await get('workpapers/' + id)) || {};
    const ro = await roster();
    const ret = (await get('kpiReturns/' + id)) || {};
    const manager = (w.taxManager && ro[w.taxManager] && w.taxManager) || (ro[ret.preparer] && ro[ret.preparer].managerEmail) || (ro[req.user.id] && ro[req.user.id].managerEmail) || ret.reviewer || null;
    if (!manager) throw bad('This client has no tax manager yet. Ask an owner to set managers on the roster.', 'failed_precondition', 409);
    const fid = Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
    await store.setDoc('kpiFlags/' + fid, { wpId: id, by: req.user.id, note, manager, at: now(), valid: null, converted: null });
    return { ok: true, manager: nameOf(ro, manager) };
  }));
  router.post('/api/kpi/flag-decide', requireCsrf, wrap(async (req, b) => {
    const fid = String(b.id || ''); if (!ID.test(fid)) throw bad('Which flag?');
    const f = await get('kpiFlags/' + fid);
    if (!f) throw bad('That flag no longer exists.', 'not_found', 404);
    if (!(isOwner(req.user) || f.manager === req.user.id)) throw denied('Only the client\'s tax manager decides this flag.');
    const patch = { decidedBy: req.user.id, decidedAt: now() };
    if (b.valid === true || b.valid === false) { patch.valid = b.valid; if (b.valid === false) patch.converted = null; }
    if (b.converted === true || b.converted === false) { if (!(f.valid === true || patch.valid === true)) throw bad('Mark the flag valid first.'); patch.converted = b.converted; }
    await store.updateDoc('kpiFlags/' + fid, patch);
    return { ok: true };
  }));

  router.post('/api/kpi/strategy', requireCsrf, wrap(async (req, b) => {
    const who = String(b.who || ''); const n = Number(b.n);
    if (!(n >= 1 && n <= 20)) throw bad('Pick a strategy.');
    const ro = await roster();
    if (!ro[who]) throw bad('That person isn\'t on the roster.');
    if (who === req.user.id || !(isOwner(req.user) || (isMgr(req.user) && ro[who].managerEmail === req.user.id))) throw denied('The person\'s manager signs off strategies.');
    await store.setDoc('kpiStrategies/' + who + '__' + n, { who, n, by: req.user.id, at: now() });
    return { ok: true };
  }));

  /* Director checks: a Director grades how well the manager reviewed a return, by counting what
     the manager missed. They make up the manager's review grade and change no preparer scores. */
  async function dirCheckFor(u, id, r, ro) {
    const c = await get('kpiDirChecks/' + id);
    const can = isDirector(u, ro) && !!r.review1At && !!r.reviewer && r.reviewer !== u.id;
    const see = !!c && (c.director === u.id || c.manager === u.id || isOwner(u) || (ro[c.manager] && ro[c.manager].managerEmail === u.id));
    return { can, check: see ? { critical: c.critical, standard: c.standard, cosmetic: c.cosmetic, note: c.note, at: c.at, director: nameOf(ro, c.director), mine: c.director === u.id } : null,
      manager: r.reviewer ? nameOf(ro, r.reviewer) : null };
  }
  router.post('/api/kpi/dircheck', requireCsrf, wrap(async (req, b) => {
    const id = wpId(b.wpId);
    const ro = await roster();
    if (!isDirector(req.user, ro)) throw denied('Director checks are for Directors.');
    await access.checkRead(req.user, 'workpapers/' + id);
    const r = await get('kpiReturns/' + id);
    if (!r || !r.review1At || !r.reviewer) throw bad('A manager hasn\'t reviewed this return yet.', 'failed_precondition', 409);
    if (r.reviewer === req.user.id) throw bad('You reviewed this return yourself, so there is no manager review to check.', 'failed_precondition', 409);
    const n = k => Math.max(0, Math.min(99, Math.floor(Number(b[k]) || 0)));
    const prev = await get('kpiDirChecks/' + id);
    if (prev && prev.director !== req.user.id && !isOwner(req.user)) throw denied('Another Director already checked this return.');
    const w = (await get('workpapers/' + id)) || {};
    await store.setDoc('kpiDirChecks/' + id, { wpId: id, director: req.user.id, manager: r.reviewer, preparer: r.preparer || null, critical: n('critical'), standard: n('standard'), cosmetic: n('cosmetic'),
      note: String(b.note || '').slice(0, 2000), at: (prev && prev.at) || today(), updatedAt: now(), clientLabel: label(w), sample: !!r.sample });
    return { ok: true };
  }));
  router.post('/api/kpi/signgoal', requireCsrf, wrap(async (req, b) => {
    const who = String(b.who || req.user.id).trim().toLowerCase();
    const ro = await roster();
    if (!(isOwner(req.user) || (who === req.user.id && isDirector(req.user, ro)))) throw denied('Only a Director sets their own signing goal.');
    if (levelOf(ro, who, who === req.user.id ? req.user : null) !== 'Director') throw bad('Signing goals are for Directors.');
    const goal = Math.max(0, Math.min(200, Math.floor(Number(b.goal) || 0)));
    const cur = Object.assign({ name: nameOf(ro, who), level: 'Director', managerEmail: '', active: true }, ro[who] || {});
    delete cur.id;
    await store.setDoc('kpiStaff/' + who, Object.assign(cur, { signGoal: goal || null }));
    return { ok: true, goal: goal || null };
  }));

  router.get('/api/kpi/roster', wrap(async req => {
    const ro = await roster();
    const full = isMgr(req.user);
    return { me: req.user.id, isOwner: isOwner(req.user), isManager: isMgr(req.user), levels: R.LEVELS,
      people: Object.values(ro).map(s => full ? { email: s.id, name: s.name, level: s.level, manager: s.managerEmail || '', active: s.active !== false } : { email: s.id, name: s.name, level: s.level }) };
  }));
  router.post('/api/kpi/roster', requireCsrf, wrap(async (req, b) => {
    if (!isOwner(req.user)) throw denied('Only an owner changes the roster.');
    const email = String(b.email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw bad('Enter the person\'s Google sign-in email.');
    if (!R.LEVELS.includes(b.level)) throw bad('Pick a level.');
    const was = (await get('kpiStaff/' + email)) || {};
    await store.setDoc('kpiStaff/' + email, { name: String(b.name || email).trim().slice(0, 80), level: b.level, managerEmail: String(b.manager || '').trim().toLowerCase(), active: b.active !== false,
      signGoal: b.level === 'Director' ? (was.signGoal || null) : null });
    return { ok: true };
  }));
  router.post('/api/kpi/settings', requireCsrf, wrap(async (req, b) => {
    if (!isOwner(req.user)) throw denied('Only an owner sets the team goal.');
    const key = String(b.season || ''); if (!/^\d{4}-(spring|fall|summer|winter)$/.test(key)) throw bad('Which season?');
    const cur = (await get('kpiSettings/main')) || {};
    cur.teamGoals = Object.assign({}, cur.teamGoals, { [key]: { units: Math.max(0, Number(b.units) || 0), clean: Math.max(0, Number(b.clean) || 0), reward: String(b.reward || '').slice(0, 120) } });
    await store.setDoc('kpiSettings/main', cur);
    return { ok: true };
  }));

  /* My Season: private to the person and their manager (and owners). */
  router.get('/api/kpi/season', wrap(async req => {
    const who = String(req.query.who || req.user.id);
    const D = await load();
    if (!(await canSeePerson(req.user, who, D.ro))) throw denied('My Season is private to each person and their manager.');
    const st = D.ro[who] || { level: levelOf(D.ro, who, req.user), name: nameOf(D.ro, who) };
    const t = today();
    const vis0 = await visibleIds(req.user);
    const myChecks = D.checks.filter(c => c.manager === who);
    const reviewGrade = myChecks.length ? Object.assign(R.reviewChecks(myChecks), {
      list: myChecks.map(c => ({ client: lblFor(D, vis0, c.wpId), wpId: c.wpId, director: nameOf(D.ro, c.director), preparer: nameOf(D.ro, c.preparer), critical: Number(c.critical) || 0, standard: Number(c.standard) || 0, cosmetic: Number(c.cosmetic) || 0, note: c.note || '', at: c.at }))
        .sort((a, c) => String(c.at).localeCompare(String(a.at))).slice(0, 60) }) : null;
    if (st.level === 'Director') {
      const goal = Number(st.signGoal) || 0;
      const sign = R.signWeek(D.rets, D.checks, who, goal, t, 8);
      const given = D.checks.filter(c => c.director === who).map(c => ({ client: lblFor(D, vis0, c.wpId), manager: nameOf(D.ro, c.manager), critical: Number(c.critical) || 0, standard: Number(c.standard) || 0, cosmetic: Number(c.cosmetic) || 0, note: c.note || '', at: c.at }))
        .sort((a, c) => String(c.at).localeCompare(String(a.at))).slice(0, 40);
      return { who, name: st.name || nameOf(D.ro, who), level: 'Director', director: true, isMe: who === req.user.id, signGoal: goal || null, sign, given,
        canSetGoal: who === req.user.id || isOwner(req.user), reviewGrade, afterDelivery: afterFor(D, vis0, who, 'signer') };
    }
    const win = R.seasonOf(t), bs = R.goalSeasonOf(t);
    const mine = D.rets.filter(r => r.preparer === who);
    const winT = R.totals(windowRets(D.rets, who, win.from, win.to), D.grades);
    const bsT = R.totals(windowRets(D.rets, who, bs.from, bs.to), D.grades);
    const weeks = [];
    for (let i = 3; i >= 0; i--) {
      const end = new Date(Date.parse(t) - i * 7 * 86400000), start = new Date(end.getTime() - 6 * 86400000);
      const from = start.toISOString().slice(0, 10), to = end.toISOString().slice(0, 10);
      weeks.push({ from, to, units: r2(mine.filter(r => R.inRange(r.firstPrepSignAt, from, to)).reduce((a, r) => a + (Number(r.units) || 0), 0)) });
    }
    const awards = allAwards(D);
    const game = R.weekGame(mine, st.level, t, 12);
    // The last 6 months for the charts: units, points and quality by the month of the preparer sign-off.
    const trend = [];
    for (let i = 5; i >= 0; i--) {
      const d0 = new Date(Date.parse(String(t).slice(0, 7) + '-15T12:00:00Z')); d0.setUTCMonth(d0.getUTCMonth() - i);
      const m = d0.toISOString().slice(0, 7), tt = R.totals(mine.filter(r => R.monthOf(r.firstPrepSignAt) === m), D.grades);
      trend.push({ month: m, units: tt.units, points: tt.points, graded: tt.graded, clean: tt.clean, std: tt.std, crit: tt.crit, cleanRate: tt.cleanRate });
    }
    const streak = R.streaks(mine, D.grades);
    const myBadges = badgesFor(who, D, awards);
    const vis = await visibleIds(req.user);
    const grades = D.grades.filter(g => g.preparer === who).map(g => ({ id: g.id, wpId: g.wpId, client: lblFor(D, vis, g.wpId), text: g.text, line: g.line, severity: R.sevOf(g), claude: g.severity, status: g.status, reason: g.reason, taxEffect: g.taxEffect, confidence: g.confidence || null, vague: !!g.vague, decision: g.decision || null, at: g.gradedAt, source: g.source }))
      .sort((a, c) => String(c.at).localeCompare(String(a.at)));
    const crits = grades.filter(g => g.severity === 'Critical').map(g => ({ kind: 'Critical review note', wpId: g.wpId, client: g.client, text: g.text, reason: g.reason, at: g.at }));
    const afterSc = D.afters.filter(a => (a.preparer === who || a.signer === who) && R.afterCounts(a)).map(a => ({ kind: AFTER_KIND_L[a.kind] + ' (' + R.sevAfter(a) + (a.signer === who && a.preparer !== who ? ', as signer' : '') + ')', wpId: a.wpId, client: lblFor(D, vis, a.wpId), text: a.what, reason: a.reason, at: a.gradedAt || a.at }));
    const posts = D.posts.filter(p => p.preparer === who || p.reviewer === who).map(p => ({ kind: 'Post-filing ' + p.kind + (p.reviewer === who && p.preparer !== who ? ' (as signing reviewer)' : ''), wpId: p.wpId, client: lblFor(D, vis, p.wpId), text: p.note, at: p.at }));
    return {
      who, name: st.name || nameOf(D.ro, who), level: st.level || 'Associate', isMe: who === req.user.id,
      canEdit: who !== req.user.id && (isOwner(req.user) || isDirector(req.user, D.ro) || (isMgr(req.user) && st.managerEmail === req.user.id)),
      needsGrade: D.grades.filter(g => g.preparer === who && !g.severity && g.status !== 'decided').length,
      window: Object.assign({}, win, { totals: winT }),
      goalSeason: Object.assign({}, bs, { totals: bsT, goal: R.seasonGoal(st.level, bs.kind, bsT.units), ended: String(t).slice(0, 10) > bs.to }),
      weekly: { weeks, rolling: r2(weeks.reduce((a, w) => a + w.units, 0) / 4), target: R.weeklyTarget(st.level, t) },
      game, trend,
      nextUp: nextUpFor(who, D, game, myBadges, streak),
      streak,
      badges: myBadges,
      awards: Object.entries(awards).flatMap(([m, list]) => list.filter(a => a.who === who).map(a => ({ month: m, l: a.l }))),
      grades: grades.slice(0, 80),
      scoresheet: crits.concat(posts, afterSc).sort((a, c) => String(c.at).localeCompare(String(a.at))),
      flags: D.flags.filter(f => f.by === who).map(f => ({ client: lblFor(D, vis, f.wpId), note: f.note, valid: f.valid, converted: f.converted, at: f.at })).sort((a, c) => String(c.at).localeCompare(String(a.at))),
      strategies: D.strategies.filter(s => s.who === who).map(s => s.n),
      canSignStrategies: who !== req.user.id && (isOwner(req.user) || (isMgr(req.user) && st.managerEmail === req.user.id)),
      reviewGrade,
      afterDelivery: afterFor(D, vis, who, 'signer'),
      afterAsPreparer: afterFor(D, vis, who, 'preparer'),
    };
  }));

  /* The sidebar bar: the signed-in person's own week, nothing else. */
  router.get("/api/kpi/week", wrap(async req => {
    const D = await load();
    const st = D.ro[req.user.id];
    if (isDirector(req.user, D.ro)) {
      const goal = st && st.signGoal;
      return { week: goal && (!st || st.active !== false) ? R.signWeek(D.rets, D.checks, req.user.id, goal, today(), 1).week : null };
    }
    if (!st || st.level === "Manager" || st.active === false) return { week: null };
    return { week: R.weekGame(D.rets.filter(r => r.preparer === req.user.id), st.level, today(), 1).week };
  }));

  /* Everyone: the team goal bar, top 3 by points and streaks, and badges. */
  router.get('/api/kpi/team', wrap(async req => {
    const D = await load();
    const t = today();
    const keys = [...new Set([R.seasonOf(t).key, R.goalSeasonOf(t).key, ...Object.keys((D.settings.teamGoals) || {})])];
    const wants = String(req.query.season || R.seasonOf(t).key);
    const win = R.seasonOf(({ spring: '-03-01', fall: '-09-01', summer: '-06-01', winter: '-11-01' })[wants.split('-')[1]] ? wants.split('-')[0] + ({ spring: '-03-01', fall: '-09-01', summer: '-06-01', winter: '-11-01' })[wants.split('-')[1]] : t);
    const inWin = D.rets.filter(r => R.inRange(r.firstPrepSignAt, win.from, win.to));
    const units = r2(inWin.reduce((a, r) => a + (Number(r.units) || 0), 0));
    const clean = inWin.filter(r => R.returnQuality(r, D.grades).clean).length;
    const goal = (D.settings.teamGoals || {})[win.key] || null;
    const people = eligible(D.ro);
    const pts = people.map(p => ({ who: p, name: nameOf(D.ro, p), v: R.totals(windowRets(D.rets, p, win.from, win.to), D.grades).points })).filter(x => x.v > 0).sort((a, c) => c.v - a.v).slice(0, 3);
    const stk = people.map(p => ({ who: p, name: nameOf(D.ro, p), v: R.streaks(D.rets.filter(r => r.preparer === p), D.grades).current })).filter(x => x.v > 0).sort((a, c) => c.v - a.v).slice(0, 3);
    const wk = people.map(p => R.weekGame(D.rets.filter(r => r.preparer === p), (D.ro[p] || {}).level, t, 1).week);
    const teamWeek = { from: wk[0] ? wk[0].from : null, units: r2(wk.reduce((a, w) => a + w.units, 0)), target: r2(wk.reduce((a, w) => a + (w.target || 0), 0)), hit: wk.filter(w => w.target && w.units >= w.target).length, of: wk.filter(w => w.target).length };
    const awards = allAwards(D);
    const badges = people.map(p => ({ name: nameOf(D.ro, p), badges: badgesFor(p, D, awards).map(b => b.l) })).filter(x => x.badges.length);
    return { season: win, seasons: keys.map(k => ({ key: k, label: R.seasonOf(({ spring: '-03-01', fall: '-09-01', summer: '-06-01', winter: '-11-01' })[k.split('-')[1]] ? k.split('-')[0] + ({ spring: '-03-01', fall: '-09-01', summer: '-06-01', winter: '-11-01' })[k.split('-')[1]] : t).label })),
      progress: { units, clean }, goal, teamWeek, topPoints: pts.map(x => ({ name: x.name, points: x.v })), topStreaks: stk.map(x => ({ name: x.name, streak: x.v })), badges, isOwner: isOwner(req.user) };
  }));

  /* Pod and firm dashboards. A manager sees everyone they manage; a Director (or an owner) sees
     any pod, or the whole firm with one row per pod to compare. Each row opens that person's
     My Season. Grades count as soon as Claude posts them, with any manager change applied. */
  function personRow(D, who, t, bs) {
    const st = D.ro[who] || {};
    const mine = D.rets.filter(r => r.preparer === who);
    const T = R.totals(windowRets(D.rets, who, bs.from, bs.to), D.grades);
    const goal = R.seasonGoal(st.level, bs.kind, T.units);
    const wk = R.weekGame(mine, st.level, t, 1).week;
    let roll = 0;
    for (let i = 0; i < 4; i++) {
      const end = new Date(Date.parse(t) - i * 7 * 86400000), start = new Date(end.getTime() - 6 * 86400000);
      roll += mine.filter(r => R.inRange(r.firstPrepSignAt, start.toISOString().slice(0, 10), end.toISOString().slice(0, 10))).reduce((a, r) => a + (Number(r.units) || 0), 0);
    }
    const pd = R.postDelivery(D.rets, D.afters, who, 'preparer');
    return { who, name: st.name || nameOf(D.ro, who), level: st.level || 'Associate', manager: st.managerEmail || '', managerName: st.managerEmail ? nameOf(D.ro, st.managerEmail) : '',
      units: T.units, goal: goal ? goal.target : null, pctGoal: goal && goal.target ? r2(T.units / goal.target) : null,
      week: { units: wk.units, target: wk.target || null, status: wk.status || null }, rolling: r2(roll / 4),
      returns: T.returns, graded: T.graded, clean: T.clean, cleanRate: T.cleanRate, std: T.std, stdPerReturn: T.stdPerReturn, crit: T.crit, points: T.points,
      avgRounds: T.avgRounds, avgCycle: T.avgCycle, rounds: T.rounds, roundsN: T.roundsN, cycle: T.cycle, cycleN: T.cycleN,
      open: mine.filter(r => !r.deliveredAt).length,
      after: { signed: pd.signed, withErrors: pd.withErrors, rate: pd.rate, critical: pd.critical },
      needsGrade: D.grades.filter(g => g.preparer === who && !g.severity && g.status !== 'decided').length,
      td: tdFor(D.tdJobs, who) };
  }
  // TaxDome jobs assigned to a person (matched by their Google email), open and overdue.
  function tdFor(jobs, who) {
    if (!jobs) return null;
    const mine = jobs.filter(j => j.assignees.some(a => a.email === String(who).toLowerCase()));
    return { open: mine.length, overdue: mine.filter(j => j.overdue).length };
  }
  function rollUp(rows) {
    const sum = k => rows.reduce((a, x) => a + (Number(x[k]) || 0), 0);
    const graded = sum('graded'), roundsN = sum('roundsN'), cycleN = sum('cycleN');
    const signed = rows.reduce((a, x) => a + x.after.signed, 0), withErr = rows.reduce((a, x) => a + x.after.withErrors, 0);
    const goal = rows.reduce((a, x) => a + (x.goal || 0), 0), units = r2(sum('units'));
    const wT = rows.reduce((a, x) => a + (x.week.target || 0), 0);
    return { people: rows.length, units, goal: goal || null, pctGoal: goal ? r2(units / goal) : null,
      week: { units: r2(rows.reduce((a, x) => a + x.week.units, 0)), target: wT || null, hit: rows.filter(x => x.week.target && x.week.units >= x.week.target).length, of: rows.filter(x => x.week.target).length },
      rolling: r2(sum('rolling')), returns: sum('returns'), graded, clean: sum('clean'), cleanRate: graded ? r2(sum('clean') / graded) : null,
      stdPerReturn: graded ? r2(sum('std') / graded) : null, crit: sum('crit'), points: r2(sum('points')),
      avgRounds: roundsN ? r2(sum('rounds') / roundsN) : null, avgCycle: cycleN ? r2(sum('cycle') / cycleN) : null, open: sum('open'),
      after: { signed, withErrors: withErr, rate: signed ? Math.round(withErr / signed * 1000) / 1000 : null }, needsGrade: sum('needsGrade'),
      td: rows.some(x => x.td) ? { open: rows.reduce((a, x) => a + (x.td ? x.td.open : 0), 0), overdue: rows.reduce((a, x) => a + (x.td ? x.td.overdue : 0), 0) } : null };
  }
  router.get('/api/kpi/pod', wrap(async req => {
    const D = await load();
    D.tdJobs = null;
    if (taxdome && taxdome.configured && require('../../taxdome').jobsOn()) { try { D.tdJobs = (await taxdome.openJobs()).jobs; } catch (e) { D.tdErr = e.message; } }
    const t = today(), bs = R.goalSeasonOf(t);
    const boss = isOwner(req.user) || isDirector(req.user, D.ro);
    const scope = req.query.scope === 'firm' ? 'firm' : 'pod';
    const people = Object.values(D.ro).filter(s => s.active !== false && s.level !== 'Director');
    const managers = [...new Set(people.map(s => s.managerEmail).filter(Boolean))].map(e => ({ email: e, name: nameOf(D.ro, e), level: levelOf(D.ro, e) }))
      .sort((a, c) => a.name.localeCompare(c.name));
    const base = { season: bs, managers: boss ? managers : [], canFirm: boss, me: req.user.id, tdOn: !!D.tdJobs, tdErr: D.tdErr || null };
    if (scope === 'firm') {
      if (!boss) throw denied('The firm view is for Directors.');
      const rows = people.map(s => personRow(D, s.id, t, bs));
      const pods = managers.map(m => {
        const mine = rows.filter(r => r.manager === m.email);
        const ck = D.checks.filter(c => c.manager === m.email);
        return Object.assign(rollUp(mine), { manager: m.email, name: m.name, level: m.level, reviewGrade: ck.length ? R.reviewChecks(ck) : null });
      });
      const loose = rows.filter(r => !r.manager);
      if (loose.length) pods.push(Object.assign(rollUp(loose), { manager: '', name: 'No manager set', level: '', reviewGrade: null }));
      return Object.assign(base, { scope, firm: rollUp(rows), pods, rows });
    }
    if (!isMgr(req.user)) throw denied('The pod view is for managers.');
    const mgr = String(req.query.manager || req.user.id);
    if (mgr !== req.user.id && !boss) throw denied('You can see your own pod.');
    const rows = people.filter(s => s.managerEmail === mgr).map(s => personRow(D, s.id, t, bs));
    const ck = D.checks.filter(c => c.manager === mgr);
    return Object.assign(base, { scope, manager: mgr, managerName: nameOf(D.ro, mgr), pod: rollUp(rows), rows, reviewGrade: ck.length ? R.reviewChecks(ck) : null });
  }));

  /* Monthly awards: winners only, never a ranking. */
  router.get('/api/kpi/awards', wrap(async req => {
    const D = await load();
    const t = today();
    const months = monthsWithData(D).filter(m => m < R.monthOf(t)).reverse();
    const month = /^\d{4}-\d{2}$/.test(String(req.query.month || '')) ? String(req.query.month) : months[0] || null;
    const list = month ? awardsFor(month, D).map(a => Object.assign({}, a, { name: a.who ? nameOf(D.ro, a.who) : null, who: undefined, passedOn: undefined })) : [];
    // Preparer of the Year: most monthly awards in the year; the year's points break a tie.
    const year = String(t).slice(0, 4);
    const all12 = allAwards(D);
    const poty = y => {
      const ms = Object.keys(all12).filter(m => m.startsWith(y));
      const wins = {};
      ms.forEach(m => all12[m].forEach(a => { if (a.who) wins[a.who] = (wins[a.who] || 0) + 1; }));
      const pts = p => R.totals(D.rets.filter(r => r.preparer === p && String(r.firstPrepSignAt || '').startsWith(y)), D.grades).points;
      const best = Object.keys(wins).sort((a, c) => wins[c] - wins[a] || pts(c) - pts(a))[0];
      return best ? { name: nameOf(D.ro, best), wins: wins[best] } : null;
    };
    const lastYear = String(Number(year) - 1);
    return { month, months, awards: list, offMonth: month ? R.isOffMonth(month) : false,
      poty: { year: lastYear, winner: poty(lastYear) },
      potyToDate: isOwner(req.user) ? { year, leader: poty(year) } : null };
  }));

  /* Data out: per-person monthly stats for the Staff KPI Tracker sheet. Owners only. This
     returns rows for a download; nothing is written to the sheet. */
  router.get('/api/kpi/export', wrap(async req => {
    if (!isOwner(req.user)) throw denied('Only an owner exports staff stats.');
    const D = await load();
    const month = /^\d{4}-\d{2}$/.test(String(req.query.month || '')) ? String(req.query.month) : R.monthOf(today());
    const vis = await visibleIds(req.user);
    const rows = Object.values(D.ro).filter(s => s.active !== false && s.level !== 'Director').map(s => {
      const rs = D.rets.filter(r => r.preparer === s.id && R.monthOf(r.firstPrepSignAt) === month);
      const T = R.totals(rs, D.grades);
      const fl = D.flags.filter(f => f.by === s.id && R.monthOf(f.at) === month);
      return { month, name: s.name, email: s.id, level: s.level, returns: T.returns, units: T.units, cleanRate: T.cleanRate, stdPerReturn: T.stdPerReturn, avgRounds: T.avgRounds, avgCycle: T.avgCycle,
        flags: fl.length, flagsConverted: fl.filter(f => f.converted === true).length, criticals: T.crit };
    });
    const criticals = D.grades.filter(g => R.sevOf(g) === 'Critical' && R.monthOf(g.gradedAt) === month).map(g => ({ date: String(g.gradedAt).slice(0, 10), preparer: nameOf(D.ro, g.preparer), reviewer: nameOf(D.ro, g.reviewer), client: lblFor(D, vis, g.wpId), note: g.text, reason: g.reason }))
      .concat(D.afters.filter(a => R.afterCounts(a) && R.monthOf(a.gradedAt || a.at) === month).map(a => ({ date: String(a.gradedAt || a.at).slice(0, 10), preparer: nameOf(D.ro, a.preparer), reviewer: nameOf(D.ro, a.signer), client: lblFor(D, vis, a.wpId), note: AFTER_KIND_L[a.kind] + ' (' + R.sevAfter(a) + '): ' + a.what, reason: a.reason || '' })))
      .concat(D.posts.filter(p => R.monthOf(p.at) === month).map(p => ({ date: String(p.at).slice(0, 10), preparer: nameOf(D.ro, p.preparer), reviewer: nameOf(D.ro, p.reviewer), client: lblFor(D, vis, p.wpId), note: 'Post-filing ' + p.kind + ': ' + p.note, reason: '' })));
    const months = monthsWithData(D).reverse();
    return { month, months, rows, criticals };
  }));

  return { router, onWrite, guard, idle };
}

module.exports = { makeKpi };
