'use strict';
/* Stratvian Leadership: engagements sent, signed and paid, from HubSpot (read-only).

   One row per HubSpot deal.
     Sent    a quote (engagement letter) was published, the deal reached a "sent / awaiting
             signature" stage or a later one, or the deal's Engagement Letter Sent Date is set.
     Signed  a quote was accepted or e-signed, the deal reached an "EL signed / engagement signed /
             closed won" stage or a later one, or the deal's Engagement Letter Signed Date is set.
     Paid    every invoice on the deal is paid (at least one), or the deal reached an
             "invoice paid / fee paid" stage.
   Closed-lost deals are counted as Lost and kept out of the open lists.
   Invoices that aren't on any deal still count in billing and aging (matched by company). */

const express = require('express');
const { atLeast, HttpError, requireCsrf } = require('../auth');
const { buildClients, projectContracted, DEFAULTS: CLIENT_DEFAULTS } = require('./clients');

const DAY = 86400000;
/** Lanes are the firm's QBO classes. HubSpot pipelines map to a lane by name unless an owner sets it. */
const LANES = ['Tax Compliance', 'Tax Strategy', 'Real Estate', 'Property Management', 'Coaching', 'Other'];
const TD_LANE = 'Tax Compliance';
function defaultLane(pipeline) {
  const p = String(pipeline || '');
  if (/taxdome|tax compliance|bookkeeping|tax return|1040/i.test(p)) return 'Tax Compliance';
  if (/property management/i.test(p)) return 'Property Management';
  if (/real estate/i.test(p)) return 'Real Estate';
  if (/coach/i.test(p)) return 'Coaching';
  if (/strategy|specialty|cost seg|r&d|research|deferral|charitable|land|str\b|elk ridge|champ|dual entity|credit/i.test(p)) return 'Tax Strategy';
  return 'Other';
}
const laneFor = (pipeline, map) => (map && LANES.includes(map[pipeline]) ? map[pipeline] : defaultLane(pipeline));
const OBJ = { deal: '0-3', company: '0-2', quote: '0-14', invoice: '0-53' };
const DEAL_PROPS = ['dealname', 'pipeline', 'dealstage', 'amount', 'hubspot_owner_id', 'createdate', 'closedate',
  'engagement_letter_sent_date', 'engagement_letter_signed_date', 'hs_is_closed_won', 'hs_is_closed'];
const QUOTE_PROPS = ['hs_title', 'hs_status', 'hs_quote_esign_status', 'hs_quote_amount', 'hs_esign_date', 'hs_manually_signed',
  'hs_last_published_date', 'hs_createdate', 'hs_lastmodifieddate', 'hs_expiration_date', 'hs_payment_status', 'hs_payment_date', 'hubspot_owner_id'];
const INVOICE_PROPS = ['hs_number', 'hs_invoice_status', 'hs_amount_billed', 'hs_amount_paid', 'hs_balance_due', 'hs_invoice_date',
  'hs_due_date', 'hs_payment_date', 'hs_createdate', 'hubspot_owner_id', 'hs_title'];

const ts = v => { if (v === undefined || v === null || v === '' || v === '0') return null; const n = /^\d+$/.test(String(v)) ? Number(v) : Date.parse(v); return Number.isFinite(n) && n > 0 ? n : null; };
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const iso = t => (t ? new Date(t).toISOString().slice(0, 10) : null);
const ym = t => (t ? new Date(t).toISOString().slice(0, 7) : null);
const ids = (rec, type) => (((rec.associations || {})[type] || {}).results || []).map(a => String(a.id));
const days = (a, b) => (a && b ? Math.max(0, Math.round((b - a) / DAY)) : null);

/** What each pipeline stage means for sent / signed / paid (by label, then "this stage or later"). */
function stageKinds(pipelines) {
  const out = {};
  for (const p of pipelines || []) {
    const stages = (p.stages || []).slice().sort((a, b) => num(a.displayOrder) - num(b.displayOrder));
    const lost = s => String((s.metadata || {}).isClosed) === 'true' && num((s.metadata || {}).probability) === 0;
    const won = s => String((s.metadata || {}).isClosed) === 'true' && num((s.metadata || {}).probability) === 1;
    const first = re => { const i = stages.findIndex(s => !lost(s) && re.test(s.label || '')); return i < 0 ? Infinity : i; };
    const sentAt = first(/\b(sent|awaiting signature|proposal|quote|engagement letter|EL\b)/i);
    let signedAt = first(/(signed|engaged|won|accepted)/i);
    const wonAt = stages.findIndex(won);
    if (wonAt >= 0 && wonAt < signedAt) signedAt = wonAt;
    const paidAt = first(/(paid)/i);
    out[p.id] = { label: p.label, stages: {} };
    stages.forEach((s, i) => {
      out[p.id].stages[s.id] = { label: s.label, order: i, lost: lost(s), won: won(s),
        sent: !lost(s) && i >= Math.min(sentAt, signedAt, paidAt), signed: !lost(s) && i >= Math.min(signedAt, paidAt), paid: !lost(s) && i >= paidAt };
    });
  }
  return out;
}

function invoiceView(inv, nowMs) {
  const p = inv.properties || {};
  const status = String(p.hs_invoice_status || '').toLowerCase();
  const billed = num(p.hs_amount_billed), paid = num(p.hs_amount_paid);
  const balance = p.hs_balance_due !== undefined && p.hs_balance_due !== null && p.hs_balance_due !== '' ? num(p.hs_balance_due) : Math.max(0, billed - paid);
  const issued = ts(p.hs_invoice_date) || ts(p.hs_createdate);
  const due = ts(p.hs_due_date);
  const paidOn = ts(p.hs_payment_date);
  const open = status === 'open' && balance > 0.004;
  return {
    id: String(inv.id), number: p.hs_number || '', status, billed, paid, balance: open ? balance : 0,
    issued: iso(issued), due: iso(due), paidOn: iso(paidOn),
    daysOut: open ? days(issued, nowMs) : null, daysOverdue: open && due && due < nowMs ? days(due, nowMs) : 0,
    daysToPay: status === 'paid' ? days(issued, paidOn) : null,
    voided: status === 'voided', draft: status === 'draft', isPaid: status === 'paid', open, _issued: issued, _paidOn: paidOn,
  };
}

function quoteView(q) {
  const p = q.properties || {};
  const status = String(p.hs_status || '').toUpperCase();
  const esign = String(p.hs_quote_esign_status || '').toUpperCase();
  const signedAt = ts(p.hs_esign_date) || ((status === 'ACCEPTED' || esign === 'SIGNED' || String(p.hs_manually_signed) === 'true') ? ts(p.hs_lastmodifieddate) : null);
  const signed = status === 'ACCEPTED' || esign === 'SIGNED' || String(p.hs_manually_signed) === 'true' || !!ts(p.hs_esign_date);
  const sent = signed || (status !== 'DRAFT' && status !== '' && status !== 'REJECTED');
  return { id: String(q.id), title: p.hs_title || '', status, esign, amount: num(p.hs_quote_amount), signed, sent,
    sentAt: sent ? (ts(p.hs_last_published_date) || ts(p.hs_createdate)) : null, signedAt: signed ? signedAt : null,
    expired: !!(ts(p.hs_expiration_date) && ts(p.hs_expiration_date) < Date.now() && !signed) };
}

/* ---------- TaxDome: proposals (engagement letters) and invoices ---------- */
const TD_OPEN = new Set(['posted', 'partially_paid', 'awaited', 'processing_deprecated']);
function tdBillView(b, nowMs, overdueIds) {
  const status = String(b.status || '').toLowerCase();
  const billed = num(b.amount), paid = num(b.paid_amount);
  const open = TD_OPEN.has(status) && num(b.unpaid_amount) > 0.004;
  const issued = ts(b.posted_at) || ts(b.created_at), paidOn = ts(b.paid_at);
  const overdue = open && overdueIds.has(String(b.id));
  return {
    id: 'td-' + b.id, number: b.invoice_number ? '#' + b.invoice_number : '', status: status === 'paid' ? 'paid' : open ? 'open' : status, source: 'TaxDome',
    billed, paid, balance: open ? num(b.unpaid_amount) : 0, issued: iso(issued), due: null, paidOn: iso(paidOn),
    daysOut: open ? days(issued, nowMs) : null, daysOverdue: overdue ? Math.max(1, days(issued, nowMs) || 1) : 0,
    daysToPay: status === 'paid' ? days(issued, paidOn) : null,
    voided: false, draft: status === 'draft' || status === 'scheduled', isPaid: status === 'paid', open, _issued: issued, _paidOn: paidOn,
    clientId: String(b.client_id || ''), _created: ts(b.created_at), url: '', _rec: b.recurring_invoice_id ? String(b.recurring_invoice_id) : null, _status: status,
  };
}
const NOISE = /\b(llc|l l c|inc|incorporated|corp|corporation|co|company|pllc|pc|ltd|lp|llp|the|and|trust|estate|of|dba)\b/g;
const norm = s => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ').replace(NOISE, ' ').replace(/\s+/g, ' ').trim();

/** Pure: HubSpot and TaxDome records in, the Leadership tracker out. */
function build({ deals = [], quotes = [], invoices = [], pipelines = [], owners = [], companies = [], now, recordUrl,
  td = null, laneMap = null } = {}) {
  const nowMs = now ? Date.parse(now) : Date.now();
  const url = recordUrl || ((t, id) => '#' + t + '/' + id);
  const kinds = stageKinds(pipelines);
  const ownerName = {};
  for (const o of owners) { const nm = [o.firstName, o.lastName].filter(Boolean).join(' ') || o.email || ('Owner ' + o.id); ownerName[String(o.id)] = o.archived ? nm + ' (former)' : nm; }
  const companyName = {};
  for (const c of companies) companyName[String(c.id)] = (c.properties || {}).name || ('Company ' + c.id);
  const qById = {}; for (const q of quotes) qById[String(q.id)] = quoteView(q);
  const iById = {}; for (const i of invoices) { iById[String(i.id)] = Object.assign(invoiceView(i, nowMs), { source: 'HubSpot', url: url(OBJ.invoice, i.id) }); }
  const invOnDeal = new Set();
  const invCompany = {};
  const invCompanyId = {};
  for (const inv of invoices) { const c = ids(inv, 'companies')[0]; if (c) { invCompany[String(inv.id)] = companyName[c] || ''; invCompanyId[String(inv.id)] = c; } }

  // HubSpot deals
  const rows = deals.map(d => {
    const p = d.properties || {};
    const k = (kinds[p.pipeline] || { label: 'Pipeline ' + p.pipeline, stages: {} });
    const st = k.stages[p.dealstage] || { label: p.dealstage || '', sent: false, signed: false, paid: false, lost: false };
    const qs = ids(d, 'quotes').map(id => qById[id]).filter(Boolean);
    const invs = ids(d, 'invoices').map(id => iById[id]).filter(Boolean);
    invs.forEach(i => invOnDeal.add(i.id));
    const comp = ids(d, 'companies')[0];
    const elSent = ts(p.engagement_letter_sent_date), elSigned = ts(p.engagement_letter_signed_date);
    const signedQ = qs.filter(q => q.signed).sort((a, b) => (a.signedAt || 0) - (b.signedAt || 0))[0];
    const sentQ = qs.filter(q => q.sent).sort((a, b) => (a.sentAt || 0) - (b.sentAt || 0))[0];
    return {
      id: String(d.id), name: p.dealname || '(no name)', url: url(OBJ.deal, d.id), sources: ['HubSpot'],
      company: comp ? (companyName[comp] || '') : '', companyId: comp || null,
      pipelineId: p.pipeline, pipeline: k.label, stage: st.label, owner: ownerName[String(p.hubspot_owner_id)] || (p.hubspot_owner_id ? 'Owner ' + p.hubspot_owner_id : 'Unassigned'),
      amount: num(p.amount) || (signedQ || sentQ || {}).amount || 0,
      created: iso(ts(p.createdate)), closed: iso(ts(p.closedate)),
      lost: !!st.lost, _stagePaid: !!st.paid,
      _sent: !!sentQ || st.sent || !!elSent, _signed: !!signedQ || st.signed || !!elSigned,
      _sentAt: (sentQ && sentQ.sentAt) || elSent || null, _signedAt: (signedQ && signedQ.signedAt) || elSigned || null,
      quotes: qs.map(q => ({ id: q.id, title: q.title, source: 'HubSpot', status: q.signed ? 'Signed' : q.sent ? (q.expired ? 'Expired' : 'Awaiting signature') : 'Draft', amount: q.amount, url: url(OBJ.quote, q.id) })),
      _inv: invs, _created: ts(p.createdate),
    };
  });

  // TaxDome proposals, each with the invoices it raised (same client, from the proposal on, until the client's next proposal)
  const tdInv = [];
  const tdLoose = [];
  const tdStats = { proposals: 0, merged: 0, error: td && td.error ? td.error : null };
  if (td && !td.error) {
    const overdueIds = new Set((td.overdueIds || []).map(String));
    const cName = {}; for (const c of td.clients || []) cName[String(c.id)] = c.company_name || c.account_name || ('Client ' + c.id);
    const mName = {}; for (const m of td.members || []) mName[m.type + ':' + m.id] = m.name || m.email || '';
    const bills = (td.bills || []).map(b => tdBillView(b, nowMs, overdueIds));
    bills.forEach(b => { b.company = cName[b.clientId] || ''; tdInv.push(b); });
    const props = (td.proposals || []).map(x => {
      const sigs = (x.signatures || []).map(g => ts(g.signed_at)).filter(Boolean);
      const state = String(x.state || '');
      return { id: String(x.id), name: x.name || 'Proposal', clientId: String(x.client_id || ''), state, created: ts(x.created_at),
        sent: state !== 'draft', signed: state === 'signed' || state === 'deposit_required', signedAt: sigs.length ? Math.max(...sigs) : null,
        owner: mName[(x.assignee_type || 'Employee') + ':' + x.assignee_id] || '' };
    });
    const byClient = {};
    for (const x of props) (byClient[x.clientId] = byClient[x.clientId] || []).push(x);
    Object.values(byClient).forEach(a => a.sort((a1, b1) => (a1.created || 0) - (b1.created || 0)));
    const linked = {};
    for (const b of bills) {
      const list = (byClient[b.clientId] || []).filter(x => x.sent && (x.created || 0) <= (b._created || 0) + 60000);
      const x = list[list.length - 1];
      if (x) (linked[x.id] = linked[x.id] || []).push(b); else tdLoose.push(b);
    }
    // Match to a HubSpot deal for the same client (by name, within 4 months), so an engagement isn't counted twice.
    const hsIndex = rows.filter(r => !r.lost).map(r => ({ r, c: norm(r.company), n: norm(r.name) }));
    const used = new Set();
    for (const x of props) {
      tdStats.proposals++;
      const client = cName[x.clientId] || '';
      const cn = norm(client);
      const invs = linked[x.id] || [];
      let hit = null;
      if (cn.length >= 4) {
        const near = h => !h.r._created || !x.created || Math.abs(h.r._created - x.created) <= 120 * DAY;
        hit = hsIndex.find(h => !used.has(h.r.id) && near(h) && (h.c === cn || (cn.length >= 8 && (h.n.includes(cn) || (h.c && h.c.length >= 8 && cn.includes(h.c))))));
      }
      const q = { id: 'td-' + x.id, title: x.name, source: 'TaxDome', status: x.signed ? (x.state === 'deposit_required' ? 'Signed – deposit due' : 'Signed') : x.sent ? 'Awaiting signature' : 'Draft', amount: invs.reduce((s, b) => s + (b.draft ? 0 : b.billed), 0), url: '' };
      if (hit) {
        used.add(hit.r.id); tdStats.merged++;
        const r = hit.r;
        if (!r.sources.includes('TaxDome')) r.sources.push('TaxDome');
        r._sent = r._sent || x.sent; r._signed = r._signed || x.signed;
        if (x.sent && (!r._sentAt || (x.created && x.created < r._sentAt))) r._sentAt = r._sentAt || x.created;
        if (x.signedAt && !r._signedAt) r._signedAt = x.signedAt;
        r._inv = r._inv.concat(invs); r.quotes.push(q);
        if (!r.amount) r.amount = q.amount;
        continue;
      }
      rows.push({
        id: 'td-' + x.id, name: x.name + (client ? ' – ' + client : ''), url: '', sources: ['TaxDome'],
        company: client, companyId: null, pipelineId: 'taxdome', pipeline: 'TaxDome engagement letters', stage: q.status,
        owner: x.owner || 'Unassigned', amount: q.amount, created: iso(x.created), closed: null, lost: false, _stagePaid: false,
        _sent: x.sent, _signed: x.signed, _sentAt: x.sent ? x.created : null, _signedAt: x.signedAt,
        quotes: [q], _inv: invs, _created: x.created,
      });
    }
  }

  // Finish every row the same way, whatever it came from.
  for (const r of rows) {
    r.lane = laneFor(r.pipeline, laneMap);
    r._inv.forEach(i => { i._row = r; });
    const live = r._inv.filter(i => !i.voided && !i.draft);
    r.sent = !r.lost && (r._sent || r._signed);
    r.signed = !r.lost && r._signed;
    r.paid = !r.lost && ((live.length > 0 && live.every(i => i.isPaid)) || (live.length === 0 && r._stagePaid));
    if (r.paid && !r.signed) r.signed = r.sent = true;
    r.billed = live.reduce((s, i) => s + i.billed, 0);
    r.collected = live.reduce((s, i) => s + i.paid, 0);
    r.balance = live.reduce((s, i) => s + i.balance, 0);
    r.sentAt = iso(r._sentAt); r.signedAt = iso(r._signedAt);
    r.paidAt = r.paid && live.length ? iso(Math.max(...live.map(i => i._paidOn || 0)) || null) : null;
    r.waitingDays = r.sent && !r.signed ? days(r._sentAt || r._created, nowMs) : null;
    r.daysToSign = days(r._sentAt, r._signedAt);
    r.status = r.lost ? 'Lost' : r.paid ? 'Paid' : r.signed ? (live.length ? 'Signed – invoiced' : 'Signed – not invoiced') : r.sent ? 'Awaiting signature' : 'Not sent';
    r.invoices = r._inv.map(i => ({ id: i.id, number: i.number, source: i.source, status: i.status, billed: i.billed, balance: i.balance, issued: i.issued, due: i.due, daysOverdue: i.daysOverdue, url: i.url }));
  }

  const hsInvAll = Object.values(iById);
  const looseHs = hsInvAll.filter(i => !invOnDeal.has(i.id));
  const allInv = hsInvAll.concat(tdInv).filter(i => !i.voided && !i.draft);
  const openInv = allInv.filter(i => i.open);

  const active = rows.filter(r => !r.lost);
  const sum = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0);
  const avg = a => { const v = a.filter(x => x !== null && x !== undefined); return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null; };
  const yearStart = Date.UTC(new Date(nowMs).getUTCFullYear(), 0, 1);

  const totals = {
    deals: rows.length, lost: rows.length - active.length,
    notSent: active.filter(r => !r.sent).length,
    awaiting: active.filter(r => r.sent && !r.signed).length, awaitingAmount: sum(active.filter(r => r.sent && !r.signed), r => r.amount),
    signed: active.filter(r => r.signed).length, signedAmount: sum(active.filter(r => r.signed), r => r.amount),
    signedNotInvoiced: active.filter(r => r.signed && !r.paid && !r.invoices.some(i => i.status !== 'voided' && i.status !== 'draft' && i.status !== 'scheduled')).length,
    paid: active.filter(r => r.paid).length,
    openInvoices: openInv.length, openBalance: sum(openInv, i => i.balance),
    overdueInvoices: openInv.filter(i => i.daysOverdue > 0).length, overdueBalance: sum(openInv.filter(i => i.daysOverdue > 0), i => i.balance),
    billedYtd: sum(allInv.filter(i => (i._issued || 0) >= yearStart), i => i.billed),
    collectedYtd: sum(allInv.filter(i => i.isPaid && (i._paidOn || 0) >= yearStart), i => i.paid),
    avgDaysToSign: avg(active.map(r => r.daysToSign)),
    avgDaysToPay: avg(allInv.map(i => i.daysToPay)),
    looseInvoices: looseHs.filter(i => !i.voided && !i.draft).length + tdLoose.filter(i => !i.draft).length,
  };
  const sources = {
    hubspot: { deals: rows.filter(r => r.sources.includes('HubSpot')).length, invoices: hsInvAll.length },
    taxdome: td ? { connected: !td.error, error: tdStats.error, proposals: tdStats.proposals, merged: tdStats.merged, invoices: tdInv.length } : { connected: false },
  };

  const group = keyFn => {
    const m = {};
    for (const r of rows) {
      const k = keyFn(r); const g = m[k] || (m[k] = { key: k, deals: 0, lost: 0, notSent: 0, awaiting: 0, signed: 0, paid: 0, signedAmount: 0, billed: 0, balance: 0 });
      g.deals++; if (r.lost) { g.lost++; continue; }
      if (!r.sent) g.notSent++; else if (!r.signed) g.awaiting++;
      if (r.signed) { g.signed++; g.signedAmount += r.amount; }
      if (r.paid) g.paid++;
      g.billed += r.billed; g.balance += r.balance;
    }
    return Object.values(m).sort((a, b) => b.deals - a.deals);
  };

  const months = [];
  const d0 = new Date(nowMs);
  for (let i = 11; i >= 0; i--) { const d = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() - i, 1)); months.push(d.toISOString().slice(0, 7)); }
  const byMonth = months.map(m => ({
    month: m,
    sent: active.filter(r => ym(r._sentAt || (r.sent ? r._created : null)) === m).length,
    signed: active.filter(r => ym(r._signedAt) === m).length,
    billed: sum(allInv.filter(i => ym(i._issued) === m), i => i.billed),
    collected: sum(allInv.filter(i => i.isPaid && ym(i._paidOn) === m), i => i.paid),
  }));

  const buckets = [['Not due yet', i => !i.daysOverdue], ['1–30 days late', i => i.daysOverdue >= 1 && i.daysOverdue <= 30], ['31–60', i => i.daysOverdue > 30 && i.daysOverdue <= 60], ['61–90', i => i.daysOverdue > 60 && i.daysOverdue <= 90], ['Over 90', i => i.daysOverdue > 90]];
  const aging = buckets.map(([label, f]) => { const a = openInv.filter(f); return { label, count: a.length, balance: sum(a, i => i.balance) }; });

  const invoiceList = openInv.map(i => {
    const deal = rows.find(r => r.invoices.some(x => x.id === i.id));
    return { id: i.id, number: i.number, source: i.source, balance: i.balance, billed: i.billed, issued: i.issued, due: i.due, daysOut: i.daysOut, daysOverdue: i.daysOverdue,
      deal: deal ? deal.name : '', dealUrl: deal ? deal.url : '', owner: deal ? deal.owner : '', company: (deal && deal.company) || i.company || invCompany[i.id] || '', pipeline: deal ? deal.pipeline : '', url: i.url };
  }).sort((a, b) => b.daysOverdue - a.daysOverdue || b.balance - a.balance);


  /* ---------- every invoice with its lane (for lane views on the page) ---------- */
  const laneByCompany = {};
  for (const r of rows.slice().sort((a, b) => (a._created || 0) - (b._created || 0))) if (r.companyId) laneByCompany[r.companyId] = r.lane;
  const laneOfInv = i => (i._row ? i._row.lane : i.source === 'TaxDome' ? TD_LANE : (laneByCompany[invCompanyId[i.id]] || TD_LANE));
  const pipeOfInv = i => (i._row ? i._row.pipeline : i.source === 'TaxDome' ? 'TaxDome engagement letters' : '');
  const invOut = allInv.map(i => ({
    id: i.id, number: i.number, source: i.source, lane: laneOfInv(i), status: i.status, open: i.open, isPaid: i.isPaid,
    billed: i.billed, paid: i.paid, balance: i.balance, issued: i.issued, due: i.due, paidOn: i.paidOn, daysOut: i.daysOut, daysOverdue: i.daysOverdue, daysToPay: i.daysToPay,
    deal: i._row ? i._row.name : '', dealUrl: i._row ? i._row.url : '', company: (i._row && i._row.company) || i.company || invCompany[i.id] || '', pipeline: pipeOfInv(i), url: i.url,
    owner: i._row ? i._row.owner : '', sources: i._row ? i._row.sources : [i.source],
  }));

  /* ---------- projected revenue: money still to come in from signed work ---------- */
  const proj = [];
  const today = Date.UTC(new Date(nowMs).getUTCFullYear(), new Date(nowMs).getUTCMonth(), new Date(nowMs).getUTCDate());
  const horizon = Date.UTC(new Date(nowMs).getUTCFullYear(), new Date(nowMs).getUTCMonth() + 12, 1);
  const addMonths = (t, n) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, Math.min(d.getUTCDate(), 28)); };
  const payDays = totals.avgDaysToPay == null ? 14 : totals.avgDaysToPay;
  // 1. Open invoices: expected on the due date, or the invoice date plus the firm's average days to pay. Late ones are expected now.
  for (const i of openInv) {
    let when = i.due ? Date.parse(i.due) : (i._issued || today) + payDays * DAY;
    const late = i.daysOverdue > 0;
    if (when < today) when = today;
    proj.push({ kind: late ? 'late' : 'open', when: iso(when), amount: i.balance, source: i.source, lane: laneOfInv(i), pipeline: pipeOfInv(i), owner: i._row ? i._row.owner : '', sources: i._row ? i._row.sources : [i.source], client: (i._row && i._row.company) || i.company || invCompany[i.id] || '', label: (i.number ? 'Invoice ' + i.number : 'Open invoice') + (late ? ' (late)' : '') });
  }
  // 2. TaxDome payment plans from signed engagement letters: the next installments, on the plan's own rhythm, through 12 months from its first invoice.
  const series = {};
  for (const b of tdInv) if (b._rec && !b.draft) (series[b._rec] = series[b._rec] || []).push(b);
  let estimated = 0;
  for (const list of Object.values(series)) {
    list.sort((a, b) => (a._issued || 0) - (b._issued || 0));
    const gaps = [];
    for (let k = 1; k < list.length; k++) gaps.push(Math.max(1, Math.round(((list[k]._issued || 0) - (list[k - 1]._issued || 0)) / (30.44 * DAY))));
    gaps.sort((a, b) => a - b);
    const single = !gaps.length;
    const every = single ? (num(list[0].billed) * 4 < 3000 ? 1 : 3) : gaps[Math.floor(gaps.length / 2)];
    const first = list[0]._issued, last = list[list.length - 1];
    if (!first || !last._issued) continue;
    const end = addMonths(first, 12);
    let next = addMonths(last._issued, every);
    if (next < today - 20 * DAY) continue; // the plan stopped: its next installment never came
    if (single) estimated++;
    while (next < end && next < horizon) {
      proj.push({ kind: 'plan', when: iso(Math.max(next, today) + payDays * DAY), amount: last.billed, source: 'TaxDome', lane: laneOfInv(last), pipeline: pipeOfInv(last), owner: last._row ? last._row.owner : '', sources: last._row ? last._row.sources : ['TaxDome'], client: last.company || '', label: 'Installment' + (single ? ' (estimated every ' + (every === 1 ? 'month' : '3 months') + ')' : ' (every ' + (every === 1 ? 'month' : every + ' months') + ')'), estimated: single });
      next = addMonths(next, every);
    }
  }
  // 3. Signed engagements with nothing (or not everything) billed yet: the unbilled amount, expected next month.
  //    Only deals signed in the last 12 months, and not pipelines whose Amount isn't Stratvian's fee
  //    (Elk Ridge STR = the client's investment, Charitable Land Donation and Real Estate = deal value).
  let unknownAmount = 0, skippedOld = 0, skippedNotFee = 0;
  const NOT_FEE = /elk ridge|charitable|real estate|property management/i;
  for (const r of active) {
    if (!r.signed || r.paid) continue;
    if ((r.sources || []).includes('HubSpot') && NOT_FEE.test(r.pipeline || '')) { skippedNotFee++; continue; }
    const signedOn = r._signedAt || (r.closed ? Date.parse(r.closed) : null) || r._created;
    if (signedOn && signedOn < today - 365 * DAY) { skippedOld++; continue; }
    if (r._inv.some(i => i._rec)) continue; // on a payment plan: its installments are counted above
    const left = (r.amount || 0) - r.billed;
    if (r.billed === 0 && !r.amount) { unknownAmount++; continue; }
    if (left <= 0.5) continue;
    const close = r.closed ? Date.parse(r.closed) : null;
    const when = close && close > today ? close : addMonths(today, 1);
    proj.push({ kind: 'unbilled', when: iso(when), amount: left, source: r.sources.join(' + '), lane: r.lane, pipeline: r.pipeline, owner: r.owner, sources: r.sources, client: r.company || r.name, label: 'Signed, not billed yet' + (r.billed ? ' (rest of ' + r.name + ')' : ''), dealUrl: r.url, deal: r.name });
  }
  proj.sort((a, b) => a.when.localeCompare(b.when));

  const strip = r => { const o = {}; for (const [k, v] of Object.entries(r)) if (k[0] !== '_') o[k] = v; return o; };
  return {
    asOf: new Date(nowMs).toISOString(), totals, sources,
    funnel: [{ k: 'notSent', l: 'Not sent', n: totals.notSent }, { k: 'awaiting', l: 'Awaiting signature', n: totals.awaiting },
      { k: 'signedOpen', l: 'Signed, not paid', n: totals.signed - totals.paid }, { k: 'paid', l: 'Paid', n: totals.paid }],
    byPipeline: group(r => r.pipeline), byOwner: group(r => r.owner), byMonth, aging,
    lanes: LANES.filter(l => rows.some(r => r.lane === l) || invOut.some(i => i.lane === l)),
    pipelines: [...new Set(rows.map(r => r.pipeline))].map(pl => ({ pipeline: pl, lane: laneFor(pl, laneMap), defaultLane: defaultLane(pl), set: !!(laneMap && laneMap[pl]) })),
    invoices: invOut, projection: proj, projectionNotes: { estimatedPlans: estimated, signedNoAmount: unknownAmount, avgDaysToPay: payDays, skippedOld, skippedNotFee },
    deals: rows.map(strip).sort((a, b) => (b.created || '').localeCompare(a.created || '')),
    openInvoices: invoiceList,
  };
}

async function fetchAll(hs) {
  const [deals, quotes, invoices, pipelines, owners] = await Promise.all([
    hs.listAll('deals', DEAL_PROPS, ['quotes', 'invoices', 'companies']),
    hs.listAll('quotes', QUOTE_PROPS, []),
    hs.listAll('invoices', INVOICE_PROPS, ['companies']),
    hs.pipelines('deals'),
    hs.owners().catch(() => []),
  ]);
  const companyIds = new Set();
  for (const r of [...deals, ...invoices]) ids(r, 'companies').forEach(id => companyIds.add(id));
  const companies = companyIds.size ? await hs.batchRead('companies', [...companyIds], ['name']).catch(() => []) : [];
  return { deals, quotes, invoices, pipelines, owners, companies };
}

/** TaxDome proposals, invoices (bills) and the clients and team members they name. Reads only. */
async function fetchTaxDome(td) {
  if (!td || !td.configured) return null;
  try {
    const TTL = 300;
    const proposals = await td.all('/proposals', {}, 20, TTL);
    // Bills page with as_of so a long walk sees one consistent snapshot.
    const bills = []; let cursor = null, asOf = null;
    for (let i = 0; i < 30; i++) {
      const p = await td.get('/bills', Object.assign({ limit: 200 }, cursor ? { cursor, as_of: asOf } : {}), TTL);
      for (const b of (p && p.data) || []) bills.push(b);
      asOf = asOf || (p && p.meta && p.meta.visible_as_of);
      cursor = p && p.meta && p.meta.next_cursor;
      if (!cursor) break;
    }
    const overdue = await td.all('/bills', { filter: { overdue: { eq: 'true' } }, fields: ['id'] }, 10, TTL).catch(() => []);
    const clientIds = [...new Set([...proposals, ...bills].map(x => String(x.client_id || '')).filter(Boolean))];
    const clients = [];
    for (let i = 0; i < clientIds.length; i += 200) {
      const p = await td.get('/clients', { ids: clientIds.slice(i, i + 200).join(',') }, 3600).catch(() => null);
      for (const c of (p && p.data) || []) clients.push(c);
    }
    const members = await td.members().catch(() => []);
    // For the client capacity tracker: every client, how they're linked, their jobs and teams.
    const since = new Date(Date.now() - 800 * DAY).toISOString();
    const [clientsAll, links, jobs, stages, tags] = await Promise.all([
      td.all('/clients', {}, 20, TTL).catch(() => clients),
      td.all('/contact_links', {}, 30, TTL).catch(() => []),
      td.all('/jobs', { filter: { created_at: { gte: since } } }, 40, TTL).catch(() => []),
      td.stages().catch(() => []),
      td.all('/tags', {}, 5, 3600).catch(() => []),
    ]);
    const activeIds = clientsAll.filter(c => !c.archived_at).map(c => String(c.id));
    // Who holds which role on each client (Account Manager is the tax manager; Planning marks planning clients).
    const roles = await td.all('/account_roles', {}, 2, 3600).catch(() => []);
    const roleAssignments = [];
    for (let i = 0; i < activeIds.length; i += 100) {
      const part = await td.all('/account_role_assignments', { filter: { client_id: { in: activeIds.slice(i, i + 100) } } }, 10, TTL).catch(() => []);
      for (const a of part) roleAssignments.push(a);
    }
    return { proposals, bills, overdueIds: overdue.map(b => b.id), clients, members, clientsAll, links, jobs, stages, tags, roles, roleAssignments };
  } catch (e) {
    return { error: 'TaxDome: ' + (e && e.message ? e.message : 'couldn\'t read proposals and invoices') };
  }
}

function makeLeadershipRouter({ hubspot, taxdome, store, clock }) {
  const router = express.Router();
  const hs = hubspot;
  const wrap = fn => async (req, res, next) => {
    try { res.json(await fn(req)); }
    catch (e) {
      if (e && e.code && !(e instanceof HttpError)) return res.status(e.status === 401 || e.status === 403 ? 502 : 400).json({ error: e.message, code: e.code });
      next(e);
    }
  };

  // Admin > HubSpot: is the key working?
  router.get('/api/admin/hubspot', wrap(async req => {
    if (!atLeast(req.user, 'Admin')) throw new HttpError(403, 'Admin is for owners and admins.');
    const out = { configured: !!(hs && hs.configured), portalId: hs ? hs.portalId : '' };
    if (!out.configured) return out;
    const checks = [['Deals', () => hs.get('/crm/v3/objects/deals', { limit: 1 })], ['Quotes', () => hs.get('/crm/v3/objects/quotes', { limit: 1 })],
      ['Invoices', () => hs.get('/crm/v3/objects/invoices', { limit: 1 })], ['Companies', () => hs.get('/crm/v3/objects/companies', { limit: 1 })],
      ['Deal pipelines', () => hs.get('/crm/v3/pipelines/deals')], ['Owners', () => hs.get('/crm/v3/owners/', { limit: 1 })]];
    out.reads = [];
    for (const [name, fn] of checks) { try { await fn(); out.reads.push({ name, ok: true }); } catch (e) { out.reads.push({ name, ok: false, error: e.message }); } }
    out.ok = out.reads.every(r => r.ok);
    return out;
  }));

  // Leadership: owners only.
  router.get('/api/leadership/engagements', wrap(async req => {
    if (!atLeast(req.user, 'Owner')) throw new HttpError(403, 'Stratvian Leadership is for owners.');
    const hsOn = !!(hs && hs.configured), tdOn = !!(taxdome && taxdome.configured);
    if (!hsOn && !tdOn) return { configured: false };
    if (req.query.refresh === '1' && hsOn) hs.clearCache();
    const [data, td, lanes, cset] = await Promise.all([hsOn ? fetchAll(hs) : {}, tdOn ? fetchTaxDome(taxdome) : null,
      store ? store.getDoc('leadership/lanes').catch(() => null) : null, store ? store.getDoc('leadership/clients').catch(() => null) : null]);
    const now = clock ? clock() : undefined;
    const b = build(Object.assign(data, { td, laneMap: (lanes && lanes.map) || null, now, recordUrl: hsOn ? hs.recordUrl : undefined }));
    const clients = buildClients(tdOn ? td : null, { now, settings: cset, deals: b.deals, invoices: b.invoices });
    // Tax Compliance: project from contracts (each client's annual fee still to bill), not from invoices alone.
    if (clients.connected && clients.taxdome) {
      const pc = projectContracted(clients, b.invoices, { now });
      const covered = new Set();
      for (const r of clients.relationships) if ((r.sources || []).includes('TaxDome')) (r.deals || []).forEach(d => covered.add(d.name));
      b.projection = b.projection.filter(p => !(p.lane === 'Tax Compliance' && (p.kind === 'plan' || (p.kind === 'unbilled' && covered.has(p.deal)))))
        .concat(pc.items).sort((x, y) => x.when.localeCompare(y.when));
      b.projectionNotes = Object.assign({}, b.projectionNotes, pc.notes);
    }
    return Object.assign({ configured: true, portalId: hsOn ? hs.portalId : '', hubspot: hsOn, taxdome: tdOn }, b, { clients });
  }));

  // Owners choose which lane each HubSpot pipeline belongs to.
  router.post('/api/leadership/lanes', requireCsrf, wrap(async req => {
    if (!atLeast(req.user, 'Owner')) throw new HttpError(403, 'Only an owner sets lanes.');
    if (!store) throw new HttpError(503, 'Lane settings can\'t be saved right now.');
    const map = {};
    for (const [k, v] of Object.entries((req.body && req.body.map) || {})) {
      if (typeof k !== 'string' || k.length > 200 || !LANES.includes(v)) continue;
      if (v !== defaultLane(k)) map[k] = v;
    }
    await store.setDoc('leadership/lanes', { map, updatedAt: new Date().toISOString(), updatedBy: req.user.email || req.user.id || '' });
    return { ok: true, map };
  }));

  // Owners set the monthly new-client goal and each tax manager's capacity.
  router.post('/api/leadership/clients-settings', requireCsrf, wrap(async req => {
    if (!atLeast(req.user, 'Owner')) throw new HttpError(403, 'Only an owner sets the client goal and capacity.');
    if (!store) throw new HttpError(503, 'Settings can\'t be saved right now.');
    const b = req.body || {};
    const goal = Math.round(Number(b.goal));
    if (!(goal >= 1 && goal <= 500)) throw new HttpError(400, 'The monthly goal must be between 1 and 500 new clients.');
    const managers = (Array.isArray(b.managers) ? b.managers : []).slice(0, 20).map(m => ({ name: String((m && m.name) || '').trim().slice(0, 80), capacity: m && m.capacity !== '' && m.capacity != null && Number(m.capacity) > 0 ? Math.round(Number(m.capacity)) : null })).filter(m => m.name);
    const doc = { goal, managers, updatedAt: new Date().toISOString(), updatedBy: req.user.email || '' };
    await store.setDoc('leadership/clients', doc);
    return { ok: true, goal, managers };
  }));

  return router;
}

module.exports = { LANES, defaultLane, build, stageKinds, fetchAll, fetchTaxDome, norm, makeLeadershipRouter, DEAL_PROPS, QUOTE_PROPS, INVOICE_PROPS };
