/* Staff scoring rules for Workpapers, from the Stratvian Staff KPI framework.
   Pure functions with no storage: the server uses them, and the page loads this same file
   (served at /workpapers/kpi-rules.js) so the units a preparer sees match what is counted. */
(function (root) {
  'use strict';

  /* ---------- return difficulty units ---------- */
  const CATS = [
    { k: 'ind_simple', l: '1040, W-2 and investments only', u: 0.75 },
    { k: 'ind_schedule', l: '1040 with Sch C/E or 1–2 K-1s', u: 1.0 },
    { k: 'ind_complex', l: '1040 complex (3+ K-1s, multiple rentals, equity comp, trusts)', u: 1.5 },
    { k: 'biz_clean', l: '1065/1120-S, clean books', u: 1.5 },
    { k: 'biz_ajes', l: '1065/1120-S with AJEs, basis schedules or multistate', u: 2.5 },
    { k: 'c_corp', l: '1120', u: 2.0 },
    { k: 'fiduciary', l: '1041, 709 or 990', u: 1.5 },
    { k: 'amended', l: 'Amended return', u: 0.75 },
    { k: 'extension', l: 'Extension with projection', u: 0.25 },
    { k: 'projection', l: 'Projection or quarterly estimate', u: 0.5 },
  ];
  const CAT = Object.fromEntries(CATS.map(c => [c.k, c]));
  const NO_STATE_ADD = new Set(['extension', 'projection']);
  // "Complex / books cleanup" work for the Heavy Lifter award.
  const COMPLEX = new Set(['ind_complex', 'biz_ajes', 'c_corp']);
  const FLAG_KEYS = ['k1s3', 'rentals', 'equity', 'ajes', 'firstYear'];
  const JOB_KINDS = ['original', 'amended', 'extension', 'projection'];

  function statesOf(w) {
    const codes = [].concat((w && w.returnsCy) || []).map(r => String((r && r.code) || r || '').trim().toUpperCase()).filter(c => c && c !== '1040' && c !== 'FED');
    return [...new Set(codes)];
  }
  const isBiz = fs => /1120-?S|1065/i.test(fs);
  /** Has a Schedule C or E, or a K-1: from the documents' forms or Schedule 1 lines 3 and 5. */
  function hasSchedules(docs, yoyRows) {
    if ((docs || []).some(d => /k-?1|1099-?(nec|k|misc)|schedule\s*[ce]\b|sch\.?\s*[ce]\b/i.test(String(d.form || '') + ' ' + String(d.desc || '')))) return true;
    return (yoyRows || []).some(r => /sch(edule)?\.?\s*1\D*?\b(3|5)\b/i.test(String(r.line || '')) && Number(r.cy));
  }
  /** The category the preparer's facts point to. */
  function autoCategory(w, flags, docs, yoyRows) {
    flags = flags || {};
    if (flags.jobKind && flags.jobKind !== 'original' && CAT[flags.jobKind]) return flags.jobKind;
    const fs = String((w && w.filingStatus) || '');
    if (isBiz(fs)) return flags.ajes || flags.basis || statesOf(w).length > 1 ? 'biz_ajes' : 'biz_clean';
    if (/1120/.test(fs)) return 'c_corp';
    if (/1041|709|990|trust|estate|gift|exempt/i.test(fs)) return 'fiduciary';
    if (flags.k1s3 || flags.rentals || flags.equity) return 'ind_complex';
    return hasSchedules(docs, yoyRows) ? 'ind_schedule' : 'ind_simple';
  }
  function unitsFor(cat, extraStates) {
    const c = CAT[cat] || CAT.ind_simple;
    const add = NO_STATE_ADD.has(c.k) ? 0 : 0.25 * Math.max(0, extraStates || 0);
    return Math.round((c.u + add) * 100) / 100;
  }
  function extraStatesOf(w) { return Math.max(0, statesOf(w).length - 1); }

  /* ---------- seasons and targets ---------- */
  const ymd = iso => String(iso || '').slice(0, 10);
  function seasonOf(iso) {
    const s = ymd(iso); const y = Number(s.slice(0, 4)), md = s.slice(5, 10);
    if (!y) return null;
    if (md >= '02-01' && md <= '04-15') return { key: y + '-spring', kind: 'spring', label: 'Spring ' + y, from: y + '-02-01', to: y + '-04-15' };
    if (md >= '08-15' && md <= '10-15') return { key: y + '-fall', kind: 'fall', label: 'Fall ' + y, from: y + '-08-15', to: y + '-10-15' };
    if (md > '04-15' && md < '08-15') return { key: y + '-summer', kind: 'off', label: 'Summer ' + y + ' off-season', from: y + '-04-16', to: y + '-08-14' };
    const y0 = md > '10-15' ? y : y - 1;
    return { key: y0 + '-winter', kind: 'off', label: 'Winter ' + y0 + '–' + String(y0 + 1).slice(2) + ' off-season', from: y0 + '-10-16', to: (y0 + 1) + '-01-31' };
  }
  /** The latest spring or fall season that has started by this date (its season goal is the one shown). */
  function goalSeasonOf(iso) {
    const s = seasonOf(iso); if (!s) return null;
    if (s.kind !== 'off') return s;
    const y = Number(ymd(iso).slice(0, 4)), md = ymd(iso).slice(5);
    return md > '04-15' && md < '08-15' ? seasonOf(y + '-03-01') : seasonOf((md > '10-15' ? y : y - 1) + '-09-01');
  }
  const inRange = (iso, from, to) => { const d = ymd(iso); return !!d && d >= from && d <= to; };
  const OFF_MONTHS = new Set([5, 6, 7, 11, 12, 1]);
  const isOffMonth = month => OFF_MONTHS.has(Number(String(month).slice(5, 7)));
  // In an off-season block (May–Jul, Nov–Jan) the quality awards run every other month: the first and the third.
  const qualityAwardsRun = month => { const m = Number(String(month).slice(5, 7)); return !(m === 6 || m === 12); };
  function quarterOf(iso) { const s = ymd(iso); return s.slice(0, 4) + '-Q' + (Math.floor((Number(s.slice(5, 7)) - 1) / 3) + 1); }

  const LEVELS = ['Intern', 'Associate', 'Senior', 'Manager', 'Director'];
  // Managers and Directors have no unit goals, and aren't in awards or rankings. Bonuses are left to
  // the Director's discretion, so no bonus amount, rate or cap is kept here.
  const UNSCORED = new Set(['Manager', 'Director']);
  /* Goals set to be won most weeks (Dec 2026 recalibration).
     A busy-season week is 40 hours, and 75% of it (30 hours) goes to preparing or reviewing returns.
     - Associate: about 4 hours of prep per unit (a 1040 with a Schedule C or E is 1 unit), so
       30 hours is room for about 7.5 units. The weekly goal is 5, two-thirds of that, so an
       ordinary week clears it; the stretch (125%) is 6.25, still inside the week.
     - Senior: part of the 30 hours goes to reviewing others' work, which earns no prep units. Say
       20 hours of prep at about 3 hours a unit: room for about 6.7 units. The weekly goal is 6.
     - Season goals allow for the slow first weeks (documents trickle in through February and in
       August): 80% of weekly goal x weeks. Spring (Feb 1 to Apr 15) is about 10.5 weeks, fall
       (Aug 15 to Oct 15) about 9: Associate 42 and 36, Senior 50 and 43.
     - Off-season weekly goals are half. Interns and first-years get 75% of the Associate goals.
     - Every week also pays out stars: 1 for getting 60% of the goal on the board, 2 at the goal,
       3 at the stretch. Most weeks earn at least one. */
  const TARGETS = {
    Associate: { spring: 42, fall: 36, weekly: 5 },
    Senior: { spring: 50, fall: 43, weekly: 6 },
  };
  const STAR_AT = [0.6, 1, 1.25];
  /** 0 to 3 stars for a week: 60% of the goal, the goal, and the 125% stretch. */
  function starsFor(units, target) {
    if (!target) return 0;
    return STAR_AT.filter(f => Number(units) >= target * f - 1e-9).length;
  }
  // Interns and first-year staff use the Associate column at 75% of the throughput target.
  function plan(level) {
    if (level === 'Senior') return Object.assign({ col: 'Senior', scale: 1 }, TARGETS.Senior);
    if (UNSCORED.has(level)) return null;
    const scale = level === 'Intern' ? 0.75 : 1;
    const a = TARGETS.Associate;
    return { col: 'Associate', scale, spring: a.spring * scale, fall: a.fall * scale, weekly: a.weekly * scale };
  }
  function weeklyTarget(level, iso) {
    const p = plan(level); if (!p) return null;
    const s = seasonOf(iso);
    return Math.round(p.weekly * (s && s.kind === 'off' ? 0.5 : 1) * 100) / 100;
  }
  /** The season's units goal for a level: units signed off as preparer in spring or fall. No money attaches to it. */
  function seasonGoal(level, seasonKind, units) {
    const p = plan(level);
    if (!p || (seasonKind !== 'spring' && seasonKind !== 'fall')) return null;
    const target = p[seasonKind];
    return { target, over: Math.round(Math.max(0, units - target) * 100) / 100 };
  }

  /* ---------- quality ---------- */
  const SEV = ['Critical', 'Standard', 'Cosmetic'];
  const sevOf = g => (g.decision && g.decision.severity) || g.severity || null;
  /** A grade counts once it is posted or a manager decided it; a grade still in the queue doesn't count yet. */
  const counted = g => g.status === 'posted' || g.status === 'decided';
  function multiplier(std) { return std === 0 ? 1.25 : std <= 2 ? 1.0 : 0.6; }

  /** Per-return quality from its Round 1 grades. pending: some notes still wait on a manager. */
  function returnQuality(ret, grades) {
    const mine = (grades || []).filter(g => g.wpId === ret.wpId);
    let std = 0, crit = 0, cos = 0, pending = 0;
    for (const g of mine) {
      if (!counted(g)) { pending++; continue; }
      const s = sevOf(g);
      if (s === 'Standard') std++; else if (s === 'Critical') crit++; else if (s === 'Cosmetic') cos++;
    }
    const graded = !!ret.review1At;
    const clean = graded && !pending && std === 0;
    const units = Number(ret.units) || 0;
    const mult = graded ? multiplier(std) : 1;
    return { std, crit, cos, pending, graded, clean, mult, units, points: Math.round(units * (graded ? mult : 0) * 100) / 100 };
  }

  function businessDays(a, b) {
    if (!a || !b) return null;
    const d0 = new Date(ymd(a) + 'T12:00:00Z'), d1 = new Date(ymd(b) + 'T12:00:00Z');
    if (!(d1 >= d0)) return 0;
    let n = 0;
    for (let d = new Date(d0); d < d1; d.setUTCDate(d.getUTCDate() + 1)) { const w = d.getUTCDay(); if (w !== 0 && w !== 6) n++; }
    return n;
  }

  /** Totals for one person over returns already filtered to a window. */
  function totals(rets, grades) {
    const o = { returns: rets.length, units: 0, graded: 0, clean: 0, std: 0, crit: 0, rounds: 0, roundsN: 0, cycle: 0, cycleN: 0, points: 0, complexUnits: 0, pending: 0 };
    for (const r of rets) {
      const q = returnQuality(r, grades);
      o.units += q.units; o.points += q.points;
      if (COMPLEX.has(r.cat) || (r.flags && r.flags.ajes)) o.complexUnits += q.units;
      if (q.graded) { o.graded++; o.std += q.std; o.crit += q.crit; if (q.clean) o.clean++; if (q.pending) o.pending++; }
      if (r.review1At) { o.rounds += 1 + (Number(r.sendBacks) || 0); o.roundsN++; }
      if (typeof r.cycleDays === 'number') { o.cycle += r.cycleDays; o.cycleN++; }
    }
    const r2 = v => Math.round(v * 100) / 100;
    o.units = r2(o.units); o.points = r2(o.points); o.complexUnits = r2(o.complexUnits);
    o.cleanRate = o.graded ? r2(o.clean / o.graded) : null;
    o.stdPerReturn = o.graded ? r2(o.std / o.graded) : null;
    o.avgRounds = o.roundsN ? r2(o.rounds / o.roundsN) : null;
    o.avgCycle = o.cycleN ? r2(o.cycle / o.cycleN) : null;
    return o;
  }

  /** Clean returns in a row, newest first, and the longest run ever. */
  function streaks(rets, grades) {
    const done = rets.filter(r => r.review1At).sort((a, b) => String(a.review1At).localeCompare(String(b.review1At)));
    let run = 0, best = 0;
    for (const r of done) {
      const q = returnQuality(r, grades);
      if (q.pending) continue;
      if (q.clean) { run++; best = Math.max(best, run); } else run = 0;
    }
    return { current: run, best };
  }

  /* ---------- changes after delivery ---------- */
  /** Whose the change was, after any manager decision: 'ours', 'client' or 'early'. */
  const causeOf = a => (a.decision && a.decision.cause) || a.cause;
  const sevAfter = a => (causeOf(a) !== 'ours' ? null : (a.decision && a.decision.severity) || a.severity || null);
  /** An error of ours counts once it is graded and posted, or a manager decided it. Cosmetic never counts. */
  const afterCounts = a => causeOf(a) === 'ours' && (a.status === 'posted' || a.status === 'decided') && !!sevAfter(a);
  /** Post-delivery error rate for a signer (or, with role 'preparer', a preparer): returns changed
      after delivery for our error, Critical or Standard, out of the delivered returns they signed or prepared. */
  function postDelivery(rets, items, who, role) {
    const k = role === 'preparer' ? 'preparer' : 'signer';
    const base = new Set(rets.filter(r => r.deliveredAt && (k === 'preparer' ? r.preparer === who : r.deliveredBy === who)).map(r => r.wpId));
    const mine = items.filter(a => a[k] === who);
    mine.forEach(a => base.add(a.wpId));
    const hit = mine.filter(a => afterCounts(a) && sevAfter(a) !== 'Cosmetic');
    const withErrors = new Set(hit.map(a => a.wpId)).size;
    return { signed: base.size, withErrors, rate: base.size ? Math.round(withErrors / base.size * 1000) / 1000 : null,
      critical: hit.filter(a => sevAfter(a) === 'Critical').length, standard: hit.filter(a => sevAfter(a) === 'Standard').length,
      cosmetic: mine.filter(a => afterCounts(a) && sevAfter(a) === 'Cosmetic').length,
      pending: mine.filter(a => causeOf(a) === 'ours' && ['waiting', 'queue', 'grading'].includes(a.status)).length,
      client: mine.filter(a => causeOf(a) === 'client').length };
  }

  /* ---------- monthly awards ---------- */
  const AWARDS = [
    { k: 'cleanSheet', l: 'Clean Sheet', quality: true },
    { k: 'heavyLifter', l: 'Heavy Lifter', quality: true },
    { k: 'clientChampion', l: 'Client Champion' },
    { k: 'spotter', l: 'Spotter' },
    { k: 'mostImproved', l: 'Most Improved', quality: true },
  ];
  const monthOf = iso => ymd(iso).slice(0, 7);
  function prevMonths(month, n) {
    let y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7)); const out = [];
    for (let i = 0; i < n; i++) { m--; if (!m) { m = 12; y--; } out.push(y + '-' + String(m).padStart(2, '0')); }
    return out;
  }

  /** Who wins each award in a month. people: emails on the roster who can win (not managers).
      Each award ranks everyone who qualifies; a person who already won this month passes it to the next in line. */
  function monthlyAwards(month, people, { returns, grades, surveys, flags }) {
    const runQuality = qualityAwardsRun(month);
    const mine = (email, m) => returns.filter(r => r.preparer === email && monthOf(r.firstPrepSignAt) === m);
    const rank = {};
    const T = Object.fromEntries(people.map(p => [p, totals(mine(p, month), grades)]));
    rank.cleanSheet = people.filter(p => T[p].units >= 8 && T[p].graded > 0)
      .sort((a, b) => T[b].cleanRate - T[a].cleanRate || T[b].units - T[a].units)
      .map(p => ({ who: p, why: Math.round(T[p].cleanRate * 100) + '% clean on ' + T[p].units + ' units' }));
    rank.heavyLifter = people.filter(p => T[p].complexUnits > 0 && T[p].graded > 0 && T[p].cleanRate >= 0.5)
      .sort((a, b) => T[b].complexUnits - T[a].complexUnits || T[b].cleanRate - T[a].cleanRate)
      .map(p => ({ who: p, why: T[p].complexUnits + ' complex and books-cleanup units, ' + Math.round(T[p].cleanRate * 100) + '% clean' }));
    const sv = p => (surveys || []).filter(s => s.preparer === p && monthOf(s.at) === month);
    const avg = list => list.reduce((a, s) => a + (Number(s.q1) + Number(s.q2)) / 2, 0) / list.length;
    rank.clientChampion = people.filter(p => sv(p).length >= 5)
      .sort((a, b) => avg(sv(b)) - avg(sv(a)) || sv(b).length - sv(a).length)
      .map(p => ({ who: p, why: avg(sv(p)).toFixed(2) + ' average on ' + sv(p).length + ' surveys' }));
    const fl = p => (flags || []).filter(f => f.by === p && monthOf(f.at) === month && f.valid !== false);
    const conv = p => fl(p).filter(f => f.converted === true).length;
    rank.spotter = people.filter(p => fl(p).length >= 2)
      .sort((a, b) => fl(b).length - fl(a).length || conv(b) - conv(a))
      .map(p => ({ who: p, why: fl(p).length + ' planning flags, ' + conv(p) + ' converted' }));
    const prior = p => { const ts = prevMonths(month, 3).map(m => totals(mine(p, m), grades)).filter(t => t.graded); if (!ts.length) return null; return ts.reduce((a, t) => a + t.stdPerReturn, 0) / ts.length; };
    rank.mostImproved = people.filter(p => T[p].units >= 8 && T[p].graded > 0 && prior(p) !== null && prior(p) - T[p].stdPerReturn > 0)
      .sort((a, b) => (prior(b) - T[b].stdPerReturn) - (prior(a) - T[a].stdPerReturn))
      .map(p => ({ who: p, why: 'Standard errors per return down from ' + prior(p).toFixed(2) + ' to ' + T[p].stdPerReturn.toFixed(2) }));
    const won = new Set(), out = [];
    for (const a of AWARDS) {
      if (a.quality && !runQuality) { out.push({ k: a.k, l: a.l, skipped: 'Off-season: this award runs every other month.' }); continue; }
      const list = rank[a.k] || [];
      const pick = list.find(x => !won.has(x.who));
      if (pick) { won.add(pick.who); out.push({ k: a.k, l: a.l, who: pick.who, why: pick.why, passedOn: list[0] && list[0].who !== pick.who }); }
      else out.push({ k: a.k, l: a.l, who: null });
    }
    return out;
  }

  /* ---------- badges ---------- */
  const STRATEGIES = [
    'S election and reasonable compensation', 'QBI basics and wage/UBIA limits', 'Accountable plan', 'SEP, Solo 401(k) and SIMPLE',
    'Estimated tax safe harbors', 'Health insurance and HSA for >2% S corp owners', 'Oregon PTE-E/PTET elections', 'Augusta rule §280A(g)',
    'Hiring the owner\'s children', 'Cost segregation and bonus depreciation', 'STR material participation', 'Real estate professional status',
    'Cash balance and defined benefit plans', 'Entity conversions and timing', 'Partnership basis, at-risk and passive loss',
    'Charitable DAF bunching and appreciated stock', 'Equity compensation (RSU/ISO/NSO/83(b))', 'Installment sales and 1031',
    'Multistate residency (OR/WA/AZ)', 'Gifting, grantor trusts and step-up',
  ];


  /* ---------- the week as a game: goal bar, weeks in a row, personal bests ---------- */
  const DAY = 86400000;
  /** Monday (UTC date) of the week holding iso. */
  function weekStart(iso) {
    const d = new Date(ymd(iso) + "T00:00:00Z"); const k = (d.getUTCDay() + 6) % 7;
    return new Date(d.getTime() - k * DAY).toISOString().slice(0, 10);
  }
  const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
  const r2 = v => Math.round(v * 100) / 100;
  /**
   * One preparer's week: units signed off as preparer this week against the weekly target, where
   * they stand against a steady pace through Friday, weeks in a row at target, and personal bests.
   * rets are this person's kpiReturns; units count on the first preparer sign-off.
   */
  function weekGame(rets, level, nowIso, nWeeks) {
    const today = ymd(nowIso), mon = weekStart(today), sun = addDays(mon, 6);
    const unitsIn = (from, to) => r2(rets.filter(r => inRange(r.firstPrepSignAt, from, to)).reduce((a, r) => a + (Number(r.units) || 0), 0));
    const units = unitsIn(mon, sun), target = weeklyTarget(level, today);
    const dow = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7; // 0 Mon .. 6 Sun
    // Pace counts the workdays already over (not today), so a Monday morning never reads as behind.
    const bizDone = Math.min(5, dow), bizLeft = 5 - bizDone;
    let status = null, toGo = null;
    if (target) {
      toGo = r2(Math.max(0, target - units));
      status = units >= target * 1.25 ? "stretch" : units >= target ? "goal" : units >= target * bizDone / 5 ? "onPace" : "behind";
    }
    // Every week since the first sign-off, oldest first.
    const firsts = rets.map(r => ymd(r.firstPrepSignAt)).filter(Boolean).sort();
    const weeks = [];
    if (firsts.length) for (let w = weekStart(firsts[0]); w <= mon; w = addDays(w, 7)) {
      const t = weeklyTarget(level, w); const u = unitsIn(w, addDays(w, 6));
      weeks.push({ from: w, to: addDays(w, 6), units: u, target: t, met: !!t && u >= t, current: w === mon, stars: starsFor(u, t) });
    }
    // Weeks in a row at target. This week counts once it is met; until then the run is the one before it.
    let run = 0, best = 0;
    for (const w of weeks) {
      if (w.current && !w.met) continue;
      if (!w.target) continue;
      if (w.met) { run++; best = Math.max(best, run); } else run = 0;
    }
    const past = weeks.filter(w => !w.current);
    const bestWeek = past.reduce((b, w) => (w.units > (b ? b.units : 0) ? w : b), null);
    const months = {};
    for (const r of rets) { const m = monthOf(r.firstPrepSignAt); if (m) months[m] = r2((months[m] || 0) + (Number(r.units) || 0)); }
    const curM = monthOf(today);
    const bestMonth = Object.entries(months).filter(([m]) => m < curM).reduce((b, [m, u]) => (u > (b ? b.units : 0) ? { month: m, units: u } : b), null);
    // Stars in the season under way (spring, fall or an off-season block) and in all.
    const cs = seasonOf(today) || {};
    const inSeason = weeks.filter(w => w.to >= (cs.from || '') && w.from <= (cs.to || ''));
    const stars = { week: starsFor(units, target), season: inSeason.reduce((a, w) => a + w.stars, 0), seasonLabel: cs.label || '', all: weeks.reduce((a, w) => a + w.stars, 0),
      next: target ? (STAR_AT.map(f => r2(target * f)).find(v => units < v - 1e-9) || null) : null, at: target ? STAR_AT.map(f => r2(target * f)) : [] };
    return {
      stars,
      week: { from: mon, to: sun, units, target, toGo, status, bizLeft, bizDone, newBest: !!bestWeek && units > bestWeek.units },
      weeksInARow: { current: run, best },
      history: weeks.slice(-(nWeeks || 8)),
      bestWeek: bestWeek ? { units: bestWeek.units, from: bestWeek.from } : null,
      bestMonth,
      monthUnits: months[curM] || 0,
    };
  }

  /**
   * A Director's optional weekly signing goal: returns they signed off as final reviewer or gave a
   * Director check on, counted once per return on the earlier of the two dates.
   * rets are all kpiReturns, checks all kpiDirChecks; goal may be 0 or empty (no goal).
   */
  const finalByOf = r => r.finalBy || ((r.events || []).filter(e => e.t === 'final').slice(-1)[0] || {}).by || null;
  function signDates(rets, checks, who) {
    const at = {};
    for (const r of rets) if (r.finalAt && finalByOf(r) === who) at[r.wpId] = ymd(r.finalAt);
    for (const c of checks) if (c.director === who && c.at) { const d = ymd(c.at); if (!at[c.wpId] || d < at[c.wpId]) at[c.wpId] = d; }
    return Object.values(at).filter(Boolean).sort();
  }
  function signWeek(rets, checks, who, goal, nowIso, nWeeks) {
    const today = ymd(nowIso), mon = weekStart(today), sun = addDays(mon, 6);
    const dates = signDates(rets, checks, who);
    const inW = (from, to) => dates.filter(d => d >= from && d <= to).length;
    const target = Number(goal) > 0 ? Number(goal) : null, signed = inW(mon, sun);
    const dow = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7;
    const bizDone = Math.min(5, dow), bizLeft = 5 - bizDone;
    let status = null, toGo = null;
    if (target) { toGo = Math.max(0, target - signed); status = signed >= target ? 'goal' : signed >= target * bizDone / 5 ? 'onPace' : 'behind'; }
    const weeks = [];
    const start = dates.length ? weekStart(dates[0]) : mon;
    for (let w = start; w <= mon; w = addDays(w, 7)) { const n = inW(w, addDays(w, 6)); weeks.push({ from: w, to: addDays(w, 6), signed: n, met: !!target && n >= target, current: w === mon }); }
    let run = 0, best = 0;
    if (target) for (const w of weeks) { if (w.current && !w.met) continue; if (w.met) { run++; best = Math.max(best, run); } else run = 0; }
    return { week: { kind: 'sign', from: mon, to: sun, units: signed, target, toGo, status, bizLeft, bizDone }, weeksInARow: { current: run, best }, history: weeks.slice(-(nWeeks || 8)), total: dates.length };
  }
  /** Director checks on one manager's reviews: a check is clean when the director found no Critical or Standard item the manager missed. */
  function reviewChecks(checks) {
    const n = checks.length, clean = checks.filter(c => !(Number(c.critical) > 0) && !(Number(c.standard) > 0)).length;
    const sum = k => checks.reduce((a, c) => a + (Number(c[k]) || 0), 0);
    return { checks: n, clean, cleanRate: n ? Math.round(clean / n * 1000) / 1000 : null, critical: sum('critical'), standard: sum('standard'), cosmetic: sum('cosmetic') };
  }

  const R = {
    CATS, CAT, COMPLEX, FLAG_KEYS, JOB_KINDS, SEV, AWARDS, STRATEGIES, LEVELS, TARGETS, STAR_AT, starsFor,
    statesOf, extraStatesOf, hasSchedules, autoCategory, unitsFor,
    seasonOf, goalSeasonOf, inRange, isOffMonth, qualityAwardsRun, quarterOf, monthOf, prevMonths,
    plan, weeklyTarget, seasonGoal, causeOf, sevAfter, afterCounts, postDelivery, sevOf, counted, multiplier, returnQuality, businessDays, totals, streaks, monthlyAwards,
    weekStart, weekGame, UNSCORED, finalByOf, signWeek, reviewChecks,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = R; else root.KPIRules = R;
})(typeof window !== 'undefined' ? window : this);
