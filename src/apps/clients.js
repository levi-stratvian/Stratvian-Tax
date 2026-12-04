'use strict';
/* Stratvian Leadership: client capacity and onboarding, from TaxDome (read-only).

   A relationship is every TaxDome client account that shares a contact (a household and its
   businesses). For each relationship:
     Became a client  the first of: an engagement letter signed, an invoice issued, a return job opened.
     Returns          return jobs (Tax Return - 1040, 1120S, 1065, 1120, 1041, 990, 706) for its latest
                      tax year. Staff returns (1040 Employee Benefit) and R&D reviews are left out.
     Planning         jobs in the Quarterly Planning pipelines (Personal, Personal + Business, Multi-owner).
     Annual fee       the latest signed engagement letter's payment plan (installment x a year's
                      installments), or its invoices, or else what was billed in the last 12 months.
   Staff-only relationships (Stratvian Team tag, or only Employee Benefit returns) are left out. */

const DAY = 86400000;
const ts = v => { const n = v ? Date.parse(v) : NaN; return Number.isFinite(n) ? n : null; };
const iso = t => (t ? new Date(t).toISOString().slice(0, 10) : null);
const ym = t => (t ? new Date(t).toISOString().slice(0, 7) : null);
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const SIZES = [['Under $3k', 0, 3000], ['$3k–5k', 3000, 5000], ['$5k–10k', 5000, 10000], ['$10k–20k', 10000, 20000], ['$20k+', 20000, Infinity]];
const sizeOf = fee => { if (!fee) return 'Unknown'; const s = SIZES.find(x => fee >= x[1] && fee < x[2]); return s ? s[0] : 'Unknown'; };
const DEFAULTS = { goal: 20, managers: [] };

function returnType(pipeline) {
  const m = /^Tax Return\s*-\s*(.+)$/i.exec(String(pipeline || '').trim());
  if (!m) return null;
  const t = m[1].trim();
  if (/employee benefit|r&d|r & d/i.test(t)) return null;
  return t.replace(/^1120S$/i, '1120-S');
}
const planningType = pipeline => { const m = /^Quarterly Planning\s*-\s*(.+)$/i.exec(String(pipeline || '')); return m ? m[1].trim() : null; };
const isOnboarding = pipeline => /^onboarding$/i.test(String(pipeline || '').trim());
const doneStage = stage => /finali[sz]ed|complete/i.test(String(stage || ''));

/** Stratvian's billing year runs Oct 1 – Sep 30; its "year" is the calendar year it starts in. */
function cycleOf(nowMs) {
  const d = new Date(nowMs);
  const year = d.getUTCMonth() >= 9 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  return { year, start: Date.UTC(year, 9, 1), end: Date.UTC(year + 1, 9, 1) };
}

/** A payment plan has stopped when its next installment is more than 20 days late and never came. */
function planStopped(list, nowMs) {
  if (list.length < 2) return false;
  const t = list.map(b => ts(b.posted_at) || 0);
  const gaps = []; for (let k = 1; k < t.length; k++) gaps.push(Math.max(1, Math.round((t[k] - t[k - 1]) / (30.44 * DAY))));
  gaps.sort((a, b) => a - b);
  const every = gaps[Math.floor(gaps.length / 2)];
  const d = new Date(t[t.length - 1]);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + every, d.getUTCDate());
  return next < nowMs - 20 * DAY;
}

/** Group client ids that share a contact (union-find). */
function groupClients(clientIds, links) {
  const parent = {};
  const find = x => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; };
  clientIds.forEach(id => { parent[id] = id; });
  const byContact = {};
  for (const l of links || []) { const c = String(l.client_id), k = String(l.contact_id); if (!(c in parent)) continue; (byContact[k] = byContact[k] || []).push(c); }
  Object.values(byContact).forEach(list => list.slice(1).forEach(c => union(list[0], c)));
  const groups = {};
  clientIds.forEach(id => { const r = find(id); (groups[r] = groups[r] || []).push(id); });
  return Object.values(groups);
}

const NOISE = /\b(llc|l l c|inc|incorporated|corp|corporation|co|company|pllc|pc|ltd|lp|llp|the|and|trust|estate|of|dba)\b/g;
const norm = s => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ').replace(NOISE, ' ').replace(/\s+/g, ' ').trim();
/** "Smith, Pat" and "Pat Smith" read the same. */
const nameKeys = s => { const n = norm(s); if (!n) return []; const parts = String(s || '').split(','); const flip = parts.length === 2 ? norm(parts[1] + ' ' + parts[0]) : ''; return [...new Set([n, flip].filter(x => x && x.length >= 4))]; };

function buildClients(tdIn, { now, settings, deals = [], invoices = [] } = {}) {
  const td = tdIn && !tdIn.error ? tdIn : { stages: [], members: [], tags: [], clientsAll: [], links: [], proposals: [], bills: [], jobs: [], assignments: [] };
  if (!tdIn && !deals.length) return { connected: false };
  const nowMs = now ? Date.parse(now) : Date.now();
  const S = Object.assign({}, DEFAULTS, settings || {});
  const cyc = cycleOf(nowMs);
  const goal = Number(S.goal) > 0 ? Number(S.goal) : DEFAULTS.goal;
  const stageInfo = {}; for (const s of td.stages || []) stageInfo[String(s.id)] = s;
  const memberName = {}; for (const m of td.members || []) memberName[m.type + ':' + m.id] = m.name || m.email || '';
  const tagName = {}; for (const t of td.tags || []) tagName[String(t.id)] = t.name || '';

  const clients = (td.clientsAll || td.clients || []).filter(c => !c.archived_at);
  const cById = {}; clients.forEach(c => { cById[String(c.id)] = c; });
  const groups = groupClients(Object.keys(cById), td.links);

  // Index everything by client.
  const by = (list, key) => { const m = {}; for (const x of list || []) { const k = String(x[key] || ''); (m[k] = m[k] || []).push(x); } return m; };
  const props = by(td.proposals, 'client_id'), bills = by(td.bills, 'client_id'), jobs = by(td.jobs, 'client_id'), roleBy = by(td.roleAssignments, 'client_id');
  const roleName = {}; for (const r of td.roles || []) roleName[String(r.id)] = String(r.name || '');
  const isRole = (a, re) => re.test(roleName[String(a.account_role_id)] || '');
  const who = a => memberName[(a.actor_type || 'Employee') + ':' + a.actor_id] || '';
  // Tax managers: everyone holding the Account Manager role on a client (owners can set the list and capacities).
  const amNames = [...new Set((td.roleAssignments || []).filter(a => isRole(a, /^account manager$/i)).map(who).filter(Boolean))].sort();
  const managers = S.managers && S.managers.length ? S.managers : amNames.map(n => ({ name: n, capacity: null }));

  const rels = [];
  for (const g of groups) {
    const cs = g.map(id => cById[id]);
    const tags = new Set(); cs.forEach(c => (c.tag_ids || []).forEach(t => tags.add(tagName[String(t)] || '')));
    const P = g.flatMap(id => props[id] || []), B = g.flatMap(id => bills[id] || []).filter(b => !['draft', 'scheduled'].includes(String(b.status))), J = g.flatMap(id => jobs[id] || []);
    const jobInfo = J.map(j => { const s = stageInfo[String(j.pipeline_stage_id)] || {}; const y = /^(\d{4})\b/.exec(j.name || ''); return { j, pipeline: s.pipeline || '', stage: s.title || '', year: y ? Number(y[1]) : null, created: ts(j.created_at), done: !!j.completed_at }; });
    const retJobs = jobInfo.filter(x => returnType(x.pipeline));
    const staffOnly = tags.has('Stratvian Team') || (jobInfo.some(x => /employee benefit/i.test(x.pipeline)) && !retJobs.length && !P.length);
    if (staffOnly) continue;
    const signed = P.filter(p => ['signed', 'deposit_required'].includes(String(p.state)));
    const sigAt = p => { const t = (p.signatures || []).map(x => ts(x.signed_at)).filter(Boolean); return t.length ? Math.max(...t) : ts(p.updated_at) || ts(p.created_at); };
    const starts = [...signed.map(sigAt), ...B.map(b => ts(b.posted_at) || ts(b.created_at)), ...retJobs.map(x => x.created)].filter(Boolean);
    const start = starts.length ? Math.min(...starts) : null;
    const onboardingOpen = jobInfo.filter(x => isOnboarding(x.pipeline) && !x.done && !doneStage(x.stage));
    const prospect = !start;
    if (prospect && !onboardingOpen.length) continue; // neither a client nor being onboarded

    // Returns for the latest tax year on file.
    const years = retJobs.map(x => x.year).filter(Boolean);
    const year = years.length ? Math.max(...years) : null;
    const latest = retJobs.filter(x => !year || x.year === year || (!x.year && x.created > nowMs - 400 * DAY));
    const returns = {}; latest.forEach(x => { const t = returnType(x.pipeline); returns[t] = (returns[t] || 0) + 1; });
    const planJobs = jobInfo.filter(x => planningType(x.pipeline) && x.created > nowMs - 400 * DAY);
    const planField = cs.map(c => ((c.custom_fields || []).find(f => String(f.id) === String(td.planningTypeFieldId || 119414)) || {}).value).filter(v => v && !/^(no|none)\b/i.test(String(v)))[0];
    const R = g.flatMap(id => roleBy[id] || []);
    // Planning clients: a Quarterly Planning job, the Planning Client Type field, or a "Planning: Q…" meeting tag.
    const planTag = [...tags].some(t => /^planning: q/i.test(t));
    let planTypes = [...new Set(planJobs.map(x => planningType(x.pipeline)))];
    if (!planTypes.length && (planField || planTag)) planTypes = [String(planField || 'Planning')];
    // Was planning sold? (a planning tag, a signed letter or recent invoice for planning). Is it set up? (a Quarterly Planning job or a "Planning: Q…" meeting tag)
    const recent = nowMs - 450 * DAY;
    const planSold = [];
    [...tags].filter(t => /^(tax planning|tax plan)$/i.test(t)).forEach(t => planSold.push('TaxDome tag "' + t + '"'));
    P.filter(p => ['signed', 'deposit_required'].includes(String(p.state)) && /planning|quarterly/i.test(p.name || '') && (ts(p.created_at) || 0) > recent).forEach(p => planSold.push('Signed letter "' + p.name + '"'));
    B.filter(b => /planning|quarterly/i.test(b.description || '') && (ts(b.posted_at) || ts(b.created_at) || 0) > recent).slice(0, 1).forEach(b => planSold.push('Invoice "' + String(b.description).slice(0, 60) + '"'));
    const planSetup = planJobs.length > 0 || planTag || !!planField;
    const planMeetings = [...tags].filter(t => /^planning: q/i.test(t));

    // Annual fee from the latest signed letter's invoices (a payment plan is annualized).
    let fee = 0;
    const lastSigned = signed.slice().sort((a, b) => (ts(b.created_at) || 0) - (ts(a.created_at) || 0))[0];
    if (lastSigned) {
      const from = (ts(lastSigned.created_at) || 0) - 60000;
      const mine = B.filter(b => (ts(b.created_at) || 0) >= from);
      const plans = {}; mine.forEach(b => { if (b.recurring_invoice_id) (plans[b.recurring_invoice_id] = plans[b.recurring_invoice_id] || []).push(b); });
      let planned = 0;
      for (const list of Object.values(plans)) {
        list.sort((a, b) => (ts(a.posted_at) || 0) - (ts(b.posted_at) || 0));
        if (planStopped(list, nowMs)) { planned += list.reduce((s2, b) => s2 + num(b.amount), 0); continue; }
        const gaps = []; for (let k = 1; k < list.length; k++) gaps.push(Math.max(1, Math.round(((ts(list[k].posted_at) || 0) - (ts(list[k - 1].posted_at) || 0)) / (30.44 * DAY))));
        gaps.sort((a, b) => a - b);
        const inst = num(list[list.length - 1].amount);
        const every = gaps.length ? gaps[Math.floor(gaps.length / 2)] : (inst * 4 < 3000 ? 1 : 3);
        planned += inst * Math.max(1, Math.round(12 / every));
      }
      const oneOff = mine.filter(b => !b.recurring_invoice_id).reduce((s, b) => s + num(b.amount), 0);
      fee = planned + oneOff;
    }
    const planAnnual = fee;
    const td12 = B.filter(b => (ts(b.posted_at) || 0) > nowMs - 365 * DAY).reduce((s, b) => s + num(b.amount), 0);
    fee = Math.max(fee, td12);

    // Entities named on the client's return jobs ("2026 - Petrichor Constructors, LLC") also identify it.
    const jobNames = [...new Set(retJobs.map(x => String(x.j.name || '').replace(/^\d{4}\s*-\s*/, '').trim()).filter(n => n && n.length >= 4))];
    // This billing year (Oct 1 – Sep 30): billed so far, payment-plan rhythm, and whether they're engaged for it.
    const tdBilledCycle = B.filter(b => (ts(b.posted_at) || ts(b.created_at) || 0) >= cyc.start).reduce((s, b) => s + num(b.amount), 0);
    let every = null;
    {
      const recs = {}; B.forEach(b => { if (b.recurring_invoice_id) (recs[b.recurring_invoice_id] = recs[b.recurring_invoice_id] || []).push(b); });
      const live = Object.values(recs).map(l => l.sort((a, b) => (ts(a.posted_at) || 0) - (ts(b.posted_at) || 0))).filter(l => (ts(l[l.length - 1].posted_at) || 0) > nowMs - 150 * DAY && !planStopped(l, nowMs));
      if (live.length) {
        const l = live[0], g2 = [];
        for (let k = 1; k < l.length; k++) g2.push(Math.max(1, Math.round(((ts(l[k].posted_at) || 0) - (ts(l[k - 1].posted_at) || 0)) / (30.44 * DAY))));
        g2.sort((a, b) => a - b);
        every = g2.length ? g2[Math.floor(g2.length / 2)] : (num(l[0].amount) * 4 < 3000 ? 1 : 3);
      }
    }
    const engaged = signed.some(p => (ts(p.created_at) || 0) >= cyc.start - 120 * DAY) || tdBilledCycle > 0 || retJobs.some(x => x.year === cyc.year) || !!every;
    const cycle = { tdBilled: Math.round(tdBilledCycle), hsBilled: 0, every, engaged, contract: 0 };
    const primary = cs.slice().sort((a, b) => (a.account_type === 'individual' ? -1 : 1) - (b.account_type === 'individual' ? -1 : 1))[0];
    const ams = R.filter(a => isRole(a, /^account manager$/i));
    const onPrimary = ams.filter(a => String(a.client_id) === String(primary.id)).map(who).filter(Boolean);
    const counts = {}; ams.map(who).filter(Boolean).forEach(n => { counts[n] = (counts[n] || 0) + 1; });
    const manager = onPrimary[0] || Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || '';
    const team = [...new Set(R.map(who).filter(Boolean))];
    const referral = [...tags].filter(t => /referral/i.test(t)).map(t => t.replace(/\s*-?\s*Referral\s*-?\s*/i, ' ').trim()).concat(cs.map(c => ((c.custom_fields || []).find(f => String(f.id) === String(td.referralFieldId || 110772)) || {}).value).filter(Boolean))[0] || '';
    rels.push({
      id: g.slice().sort()[0], name: (primary.company_name || primary.account_name || 'Client'), accounts: cs.map(c => c.company_name || c.account_name).filter(Boolean),
      start: iso(start), startMonth: ym(start), prospect, onboarding: onboardingOpen.map(x => x.stage).filter(Boolean),
      year, returns, returnCount: latest.length, planning: planTypes, planningCount: planTypes.length ? 1 : 0,
      fee: Math.round(fee), size: sizeOf(fee), manager, team, referral,
      planSold, planSetup, planMeetings, planField: planField || '', clientIds: g.slice(), cycle,
      strategyOnly: tags.has('Strategy Only'), lanes: ['Tax Compliance'], sources: ['TaxDome'], deals: [], tdFee: Math.round(fee), _plan: Math.round(planAnnual), _td12: Math.round(td12), laneStart: start ? { 'Tax Compliance': iso(start) } : {},
      _keys: [...new Set([...cs.flatMap(c => nameKeys(c.company_name || c.account_name)), ...jobNames.flatMap(nameKeys)])],
      _jobNames: jobNames,
    });
  }

  // HubSpot: signed deals join the TaxDome relationship for the same client (by name), or become their own.
  const keyIndex = {};
  rels.forEach(r => r._keys.forEach(k => { if (!keyIndex[k]) keyIndex[k] = r; }));
  // Word match: every name word of the deal's client ("Yeck, Tyson") is in the relationship's names ("Yeck, Tyson & Holly").
  const words = s => new Set(norm(s).split(' ').filter(w => w.length >= 2 && !/^\d+$/.test(w)));
  const relWords = rels.map(r => ({ r, w: new Set([...r.accounts, ...(r._jobNames || [])].flatMap(a => [...words(a)])) }));
  const byWords = name => {
    const w = [...words(name)];
    if (w.length < 2) return null;
    const hits = relWords.filter(x => w.every(t => x.w.has(t)));
    return hits.length === 1 ? hits[0].r : null;
  };
  const clientPart = n => { const i = String(n || '').lastIndexOf(' - '); return i >= 0 ? String(n).slice(i + 3) : ''; };
  const findRel = d => {
    for (const k of [...nameKeys(d.company), ...nameKeys(d.name), ...nameKeys(clientPart(d.name))]) if (keyIndex[k]) return keyIndex[k];
    const w = byWords(d.company) || byWords(clientPart(d.name));
    if (w) return w;
    const dn = norm(d.company + ' ' + d.name);
    return rels.find(r => r._keys.some(k => k.length >= 8 && dn.includes(k))) || null;
  };
  const hsPlanNoTd = [];
  for (const d of deals) {
    if (d.lost || !d.signed || !(d.sources || []).includes('HubSpot')) continue;
    const when = ts(d.signedAt) || ts(d.closed) || ts(d.created);
    let r = findRel(d);
    const planDeal = /planning|quarterly/i.test((d.name || '') + ' ' + (d.pipeline || ''));
    if (planDeal && r && r.planSold) r.planSold.push('HubSpot deal "' + d.name + '"');
    if (planDeal && !r && d.lane === 'Tax Compliance') hsPlanNoTd.push({ name: d.company || d.name, deal: d.name, url: d.url, signedAt: d.signedAt, amount: d.amount, owner: d.owner });
    if (r && d.lane === 'Tax Compliance') {
      // The tax client tracker is TaxDome's; a HubSpot deal only fills in a fee TaxDome doesn't have yet.
      r.deals.push({ name: d.name, url: d.url, lane: d.lane, pipeline: d.pipeline, amount: d.amount, signedAt: d.signedAt, owner: d.owner });
      if (!r.tdFee && d.amount) { r.tdFee = d.amount; r.fee = Math.max(r.fee, d.amount); r.size = sizeOf(r.fee); }
      // A signed HubSpot letter is when they became a client, if it came first.
      const signedOn = ts(d.signedAt);
      const thisYearsLetter = new RegExp('\\b' + (cyc.year + 1) + '\\s+tax planning|\\b' + cyc.year + '\\s+tax return', 'i').test(d.name || '');
      if (r.cycle && ((signedOn && signedOn >= cyc.start - 120 * DAY) || thisYearsLetter)) { r.cycle.engaged = true; r.cycle.contract += d.amount || 0; }
      if (signedOn && (!ts(r.start) || signedOn < ts(r.start))) { r.start = iso(signedOn); r.startMonth = ym(signedOn); r.prospect = false; r.laneStart['Tax Compliance'] = iso(signedOn); }
      continue;
    }
    if (!r && d.lane === 'Tax Compliance' && tdIn && !tdIn.error) continue;
    if (!r) {
      const name = d.company || d.name;
      r = { id: 'hs-' + d.id, name, accounts: d.company ? [d.company] : [], start: null, startMonth: null, prospect: false, onboarding: [], year: null, returns: {}, returnCount: 0,
        planning: [], planningCount: 0, fee: 0, size: 'Unknown', manager: '', team: [], referral: '', strategyOnly: false, lanes: [], sources: [], deals: [], tdFee: 0, laneStart: {}, _keys: nameKeys(name) };
      rels.push(r); r._keys.forEach(k => { if (!keyIndex[k]) keyIndex[k] = r; });
    }
    if (!r.lanes.includes(d.lane)) r.lanes.push(d.lane);
    if (!r.sources.includes('HubSpot')) r.sources.push('HubSpot');
    r.deals.push({ name: d.name, url: d.url, lane: d.lane, pipeline: d.pipeline, amount: d.amount, signedAt: d.signedAt, owner: d.owner });
    if (when && (!ts(r.start) || when < ts(r.start))) { r.start = iso(when); r.startMonth = ym(when); r.prospect = false; }
    if (when && (!r.laneStart[d.lane] || iso(when) < r.laneStart[d.lane])) r.laneStart[d.lane] = iso(when);
    if (!r.sources.includes('TaxDome')) { r.fee += d.amount || 0; r.size = sizeOf(r.fee); }
  }
  // HubSpot invoices for the same client in the last 12 months count toward its annual fee (some clients pay through HubSpot).
  for (const i of invoices || []) {
    if (i.source !== 'HubSpot' || !i.issued || Date.parse(i.issued) < nowMs - 365 * DAY) continue;
    const r = findRel({ company: i.company, name: i.deal || '' });
    if (!r || r.tdFee === undefined || !r.sources.includes('TaxDome')) continue;
    r._hs12 = (r._hs12 || 0) + (i.billed || 0);
    if (r.cycle && Date.parse(i.issued) >= cyc.start) r.cycle.hsBilled += i.billed || 0;
  }
  rels.forEach(r => {
    if (r.cycle && r.cycle.contract > 0) { r.tdFee = Math.round(r.cycle.contract); r.fee = r.tdFee; r.size = sizeOf(r.fee); r.feeFrom = 'contract'; delete r._hs12; }
    if (r.sources.includes('TaxDome') && r._hs12) {
      const f = Math.round(Math.max(r._plan || 0, (r._td12 || 0) + r._hs12, r.tdFee || 0));
      r.tdFee = f; r.fee = f; r.size = sizeOf(f);
      if (!r.sources.includes('HubSpot')) r.sources.push('HubSpot');
    }
    delete r._keys; delete r._jobNames; delete r._plan; delete r._td12; delete r._hs12;
  });

  const clientsNow = rels.filter(r => !r.prospect);
  const months = [];
  const d0 = new Date(nowMs);
  for (let i = 11; i >= 0; i--) months.push(new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() - i, 1)).toISOString().slice(0, 7));
  const sizeNames = SIZES.map(s => s[0]).concat(['Unknown']);
  const byMonth = months.map(m => {
    const n = clientsNow.filter(r => r.startMonth === m);
    const sizes = {}; sizeNames.forEach(s => { sizes[s] = n.filter(r => r.size === s).length; });
    return { month: m, clients: n.length, goal, returns: n.reduce((s, r) => s + r.returnCount, 0), planning: n.filter(r => r.planningCount).length, fees: n.reduce((s, r) => s + r.fee, 0), sizes, started: 0 };
  });
  // Onboarding jobs opened each month (prospects entering the funnel)
  const onbJobs = (td.jobs || []).filter(j => isOnboarding((stageInfo[String(j.pipeline_stage_id)] || {}).pipeline));
  byMonth.forEach(b => { b.started = onbJobs.filter(j => ym(ts(j.created_at)) === b.month).length; });
  const onbStages = {};
  onbJobs.filter(j => !j.completed_at && !doneStage((stageInfo[String(j.pipeline_stage_id)] || {}).title)).forEach(j => { const s = (stageInfo[String(j.pipeline_stage_id)] || {}); const k = s.title || 'Unknown'; (onbStages[k] = onbStages[k] || { stage: k, order: s.order || 0, count: 0 }).count++; });

  const thisMonth = months[months.length - 1];
  const sum = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0);
  const returnsByType = {}; clientsNow.forEach(r => Object.entries(r.returns).forEach(([k, v]) => { returnsByType[k] = (returnsByType[k] || 0) + v; }));
  const planByType = {}; clientsNow.forEach(r => r.planning.forEach(p => { planByType[p] = (planByType[p] || 0) + 1; }));
  // Every tax manager the owners listed, plus anyone else holding the Account Manager role on a client.
  const listed = managers.map(m => m.name);
  const taxClients = clientsNow.filter(r => r.sources.includes('TaxDome'));
  [...new Set(taxClients.map(r => r.manager).filter(n => n && !listed.includes(n)))].sort().forEach(n => managers.push({ name: n, capacity: null }));
  const capacity = managers.map(m => {
    const mine = taxClients.filter(r => r.manager === m.name);
    return { name: m.name, capacity: m.capacity || null, relationships: mine.length, returns: sum(mine, r => r.returnCount), planning: mine.filter(r => r.planningCount).length, fees: sum(mine, r => r.fee), newThisYear: mine.filter(r => (r.start || '').slice(0, 4) === thisMonth.slice(0, 4)).length };
  });
  const unassigned = taxClients.filter(r => !r.manager);
  if (unassigned.length) capacity.push({ name: 'No tax manager', capacity: null, relationships: unassigned.length, returns: sum(unassigned, r => r.returnCount), planning: unassigned.filter(r => r.planningCount).length, fees: sum(unassigned, r => r.fee), newThisYear: unassigned.filter(r => (r.start || '').slice(0, 4) === thisMonth.slice(0, 4)).length });
  const last12 = byMonth.reduce((s, b) => s + b.clients, 0);

  return {
    connected: true, taxdome: !!(tdIn && !tdIn.error), goal, managers, sizes: sizeNames,
    onboardingJobs: onbJobs.map(j => ({ month: ym(ts(j.created_at)), open: !j.completed_at, stage: (stageInfo[String(j.pipeline_stage_id)] || {}).title || '' })),
    totals: {
      relationships: clientsNow.length, returns: sum(clientsNow, r => r.returnCount), planning: clientsNow.filter(r => r.planningCount).length,
      fees: sum(clientsNow, r => r.fee), avgFee: Math.round(sum(clientsNow, r => r.fee) / (clientsNow.filter(r => r.fee).length || 1)),
      newThisMonth: byMonth[byMonth.length - 1].clients, newLastMonth: byMonth[byMonth.length - 2].clients, avg12: Math.round(last12 / 12 * 10) / 10,
      inOnboarding: Object.values(onbStages).reduce((s, x) => s + x.count, 0), returnsByType, planByType,
    },
    planningGaps: {
      notSetUp: clientsNow.filter(r => r.planSold && r.planSold.length && !r.planSetup).map(r => ({ name: r.name, accounts: r.accounts, manager: r.manager, why: [...new Set(r.planSold)], planField: r.planField, fee: r.fee })),
      notInTaxDome: tdIn && !tdIn.error ? hsPlanNoTd : [],
    },
    byMonth, onboardingStages: Object.values(onbStages).sort((a, b) => a.order - b.order), capacity,
    relationships: rels.sort((a, b) => (b.start || '9999').localeCompare(a.start || '9999')),
  };
}

/**
 * Projected revenue from contracts, for Tax Compliance clients (TaxDome relationships):
 *   contracted  this billing year's annual fee not yet billed, on the client's payment-plan rhythm, or else
 *               on the firm's own billing pattern by month from last year, through Sep 30.
 *   renewal     clients with no sign of this billing year yet (no letter, invoice or return job for it),
 *               and every client's fee for next billing year's months inside the 12-month window: estimates.
 */
function projectContracted(C, invoices, { now } = {}) {
  const nowMs = now ? Date.parse(now) : Date.now();
  const cyc = cycleOf(nowMs);
  const monthStart = t => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); };
  const addM = (t, n) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1); };
  const thisMonth = monthStart(nowMs), horizon = addM(thisMonth, 12);
  // The firm's billing pattern: share of last billing year's Tax Compliance billing in each month (Oct = 0 … Sep = 11).
  const w = new Array(12).fill(0);
  for (const i of invoices || []) {
    if (i.lane !== 'Tax Compliance' || !i.issued) continue;
    const t = Date.parse(i.issued);
    if (t < cyc.start - 365 * DAY || t >= cyc.start) continue;
    w[(new Date(t).getUTCMonth() + 3) % 12] += i.billed || 0;
  }
  const wsum = w.reduce((a, b) => a + b, 0);
  const weight = k => (wsum ? w[k] / wsum : 1 / 12);
  const slotOf = t => (new Date(t).getUTCMonth() + 3) % 12;
  const months = []; for (let t = thisMonth; t < horizon; t = addM(t, 1)) months.push(t);
  const inCycle = months.filter(t => t < cyc.end), nextCycle = months.filter(t => t >= cyc.end);
  const items = [];
  const push = (kind, t, amount, r, label, estimated) => { if (amount > 0.5) items.push({ kind, when: iso(Math.max(t, Date.UTC(new Date(nowMs).getUTCFullYear(), new Date(nowMs).getUTCMonth(), new Date(nowMs).getUTCDate()))), amount: Math.round(amount), source: 'TaxDome', sources: r.sources, lane: 'Tax Compliance', pipeline: 'TaxDome engagement letters', owner: r.manager || '', client: r.name, label, estimated: !!estimated }); };
  const spread = (total, slots) => {
    const ws = slots.map(t => weight(slotOf(t))), sw = ws.reduce((a, b) => a + b, 0);
    return slots.map((t, k) => [t, sw ? total * ws[k] / sw : total / slots.length]);
  };
  let contracted = 0, renewals = 0, notRenewed = 0;
  for (const r of C.relationships || []) {
    if (r.prospect || !r.cycle || !r.sources.includes('TaxDome') || !r.fee) continue;
    const billed = (r.cycle.tdBilled || 0) + (r.cycle.hsBilled || 0);
    const left = Math.max(0, r.fee - billed);
    if (r.cycle.engaged) {
      if (left > 0.5 && inCycle.length) {
        if (r.cycle.every) {
          const slots = inCycle.filter((t, k) => k % r.cycle.every === 0);
          slots.forEach(t => push('contracted', t, left / slots.length, r, 'Payment plan, every ' + (r.cycle.every === 1 ? 'month' : r.cycle.every + ' months')));
        } else spread(left, inCycle).forEach(([t, a]) => push('contracted', t, a, r, 'Rest of this year\'s fee'));
        contracted += left;
      }
    } else if (inCycle.length) {
      spread(r.fee, inCycle).forEach(([t, a]) => push('renewal', t, a, r, 'Not renewed for this year yet', true));
      renewals += r.fee; notRenewed++;
    }
    // Next billing year's months inside the window: an estimate at this year's fee and the firm's pattern.
    if (nextCycle.length) nextCycle.forEach(t => push('renewal', t, r.fee * weight(slotOf(t)), r, 'Next year (estimate)', true));
  }
  return { items, notes: { contracted: Math.round(contracted), notRenewed, notRenewedFees: Math.round(renewals), pattern: w.map(x => Math.round(x)) } };
}

module.exports = { buildClients, projectContracted, cycleOf, groupClients, returnType, planningType, sizeOf, SIZES, DEFAULTS };
