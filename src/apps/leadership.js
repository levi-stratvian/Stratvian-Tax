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
const { atLeast, HttpError } = require('../auth');

const DAY = 86400000;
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

/** Pure: HubSpot records in, the Leadership tracker out. */
function build({ deals = [], quotes = [], invoices = [], pipelines = [], owners = [], companies = [], now, recordUrl } = {}) {
  const nowMs = now ? Date.parse(now) : Date.now();
  const url = recordUrl || ((t, id) => '#' + t + '/' + id);
  const kinds = stageKinds(pipelines);
  const ownerName = {};
  for (const o of owners) { const nm = [o.firstName, o.lastName].filter(Boolean).join(' ') || o.email || ('Owner ' + o.id); ownerName[String(o.id)] = o.archived ? nm + ' (former)' : nm; }
  const companyName = {};
  for (const c of companies) companyName[String(c.id)] = (c.properties || {}).name || ('Company ' + c.id);
  const qById = {}; for (const q of quotes) qById[String(q.id)] = quoteView(q);
  const iById = {}; for (const i of invoices) iById[String(i.id)] = invoiceView(i, nowMs);
  const invOnDeal = new Set();

  const rows = deals.map(d => {
    const p = d.properties || {};
    const k = (kinds[p.pipeline] || { label: 'Pipeline ' + p.pipeline, stages: {} });
    const st = k.stages[p.dealstage] || { label: p.dealstage || '', sent: false, signed: false, paid: false, lost: false };
    const qs = ids(d, 'quotes').map(id => qById[id]).filter(Boolean);
    const invs = ids(d, 'invoices').map(id => iById[id]).filter(Boolean);
    invs.forEach(i => invOnDeal.add(i.id));
    const live = invs.filter(i => !i.voided && !i.draft);
    const comp = ids(d, 'companies')[0];
    const elSent = ts(p.engagement_letter_sent_date), elSigned = ts(p.engagement_letter_signed_date);
    const lost = !!st.lost;
    const signedQ = qs.filter(q => q.signed).sort((a, b) => (a.signedAt || 0) - (b.signedAt || 0))[0];
    const sentQ = qs.filter(q => q.sent).sort((a, b) => (a.sentAt || 0) - (b.sentAt || 0))[0];
    const signed = !lost && (!!signedQ || st.signed || !!elSigned);
    const sent = !lost && (signed || !!sentQ || st.sent || !!elSent);
    const billed = live.reduce((s, i) => s + i.billed, 0);
    const collected = live.reduce((s, i) => s + i.paid, 0);
    const balance = live.reduce((s, i) => s + i.balance, 0);
    const paid = !lost && ((live.length > 0 && live.every(i => i.isPaid)) || (live.length === 0 && st.paid));
    const sentAt = (sentQ && sentQ.sentAt) || elSent || null;
    const signedAt = (signedQ && signedQ.signedAt) || elSigned || null;
    const paidAt = paid && live.length ? Math.max(...live.map(i => i._paidOn || 0)) || null : null;
    const status = lost ? 'Lost' : paid ? 'Paid' : signed ? (live.length ? 'Signed – invoiced' : 'Signed – not invoiced') : sent ? 'Awaiting signature' : 'Not sent';
    return {
      id: String(d.id), name: p.dealname || '(no name)', url: url(OBJ.deal, d.id),
      company: comp ? (companyName[comp] || '') : '', companyId: comp || null,
      pipelineId: p.pipeline, pipeline: k.label, stage: st.label, owner: ownerName[String(p.hubspot_owner_id)] || (p.hubspot_owner_id ? 'Owner ' + p.hubspot_owner_id : 'Unassigned'),
      amount: num(p.amount) || (signedQ || sentQ || {}).amount || 0,
      created: iso(ts(p.createdate)), closed: iso(ts(p.closedate)),
      sent, signed, paid, lost, status,
      sentAt: iso(sentAt), signedAt: iso(signedAt), paidAt: iso(paidAt),
      waitingDays: sent && !signed ? days(sentAt || ts(p.createdate), nowMs) : null,
      daysToSign: days(sentAt, signedAt),
      quotes: qs.map(q => ({ id: q.id, title: q.title, status: q.signed ? 'Signed' : q.sent ? (q.expired ? 'Expired' : 'Awaiting signature') : 'Draft', amount: q.amount, url: url(OBJ.quote, q.id) })),
      invoices: invs.map(i => ({ id: i.id, number: i.number, status: i.status, billed: i.billed, balance: i.balance, issued: i.issued, due: i.due, daysOverdue: i.daysOverdue, url: url(OBJ.invoice, i.id) })),
      billed, collected, balance,
      _created: ts(p.createdate), _sentAt: sentAt, _signedAt: signedAt,
    };
  });

  // Invoices that aren't on a deal still count toward billing and aging.
  const loose = Object.values(iById).filter(i => !invOnDeal.has(i.id));
  const allInv = Object.values(iById).filter(i => !i.voided && !i.draft);
  const openInv = allInv.filter(i => i.open);
  const invCompany = {};
  for (const inv of invoices) { const c = ids(inv, 'companies')[0]; if (c) invCompany[String(inv.id)] = companyName[c] || ''; }

  const active = rows.filter(r => !r.lost);
  const sum = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0);
  const avg = a => { const v = a.filter(x => x !== null && x !== undefined); return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null; };
  const yearStart = Date.UTC(new Date(nowMs).getUTCFullYear(), 0, 1);

  const totals = {
    deals: rows.length, lost: rows.length - active.length,
    notSent: active.filter(r => !r.sent).length,
    awaiting: active.filter(r => r.sent && !r.signed).length, awaitingAmount: sum(active.filter(r => r.sent && !r.signed), r => r.amount),
    signed: active.filter(r => r.signed).length, signedAmount: sum(active.filter(r => r.signed), r => r.amount),
    signedNotInvoiced: active.filter(r => r.signed && !r.invoices.some(i => i.status !== 'voided' && i.status !== 'draft') && !r.paid).length,
    paid: active.filter(r => r.paid).length,
    openInvoices: openInv.length, openBalance: sum(openInv, i => i.balance),
    overdueInvoices: openInv.filter(i => i.daysOverdue > 0).length, overdueBalance: sum(openInv.filter(i => i.daysOverdue > 0), i => i.balance),
    billedYtd: sum(allInv.filter(i => (i._issued || 0) >= yearStart), i => i.billed),
    collectedYtd: sum(allInv.filter(i => i.isPaid && (i._paidOn || 0) >= yearStart), i => i.paid),
    avgDaysToSign: avg(active.map(r => r.daysToSign)),
    avgDaysToPay: avg(allInv.map(i => i.daysToPay)),
    looseInvoices: loose.filter(i => !i.voided && !i.draft).length,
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

  // Last 12 months: engagements sent, signed and dollars collected.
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
    return { id: i.id, number: i.number, balance: i.balance, billed: i.billed, issued: i.issued, due: i.due, daysOut: i.daysOut, daysOverdue: i.daysOverdue,
      deal: deal ? deal.name : '', dealUrl: deal ? deal.url : '', company: (deal && deal.company) || invCompany[i.id] || '', pipeline: deal ? deal.pipeline : '', url: url(OBJ.invoice, i.id) };
  }).sort((a, b) => b.daysOverdue - a.daysOverdue || b.balance - a.balance);

  const strip = r => { const o = Object.assign({}, r); delete o._created; delete o._sentAt; delete o._signedAt; return o; };
  return {
    asOf: new Date(nowMs).toISOString(), totals,
    funnel: [{ k: 'notSent', l: 'Not sent', n: totals.notSent }, { k: 'awaiting', l: 'Awaiting signature', n: totals.awaiting },
      { k: 'signedOpen', l: 'Signed, not paid', n: totals.signed - totals.paid }, { k: 'paid', l: 'Paid', n: totals.paid }],
    byPipeline: group(r => r.pipeline), byOwner: group(r => r.owner), byMonth, aging,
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

function makeLeadershipRouter({ hubspot, clock }) {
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
    if (!hs || !hs.configured) return { configured: false };
    if (req.query.refresh === '1') hs.clearCache();
    const data = await fetchAll(hs);
    return Object.assign({ configured: true, portalId: hs.portalId }, build(Object.assign(data, { now: clock ? clock() : undefined, recordUrl: hs.recordUrl })));
  }));

  return router;
}

module.exports = { build, stageKinds, fetchAll, makeLeadershipRouter, DEAL_PROPS, QUOTE_PROPS, INVOICE_PROPS };
