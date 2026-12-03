'use strict';
/* TaxDome, server side, for every Stratvian Tax app.

   One TaxDome API key (Settings > API & MCP in TaxDome, created by the firm owner) is kept in
   Secret Manager as TAXDOME_API_KEY, with TAXDOME_SUBDOMAIN naming the firm's TaxDome address.
   The key never reaches a browser: pages ask this server, and the server asks TaxDome.

   What it does
     - Reads: clients, jobs, stages, checklists, documents, organizers, notes and tasks, for
       Workpapers, Tax Plans, the job board and the Pod & Firm dashboards.
     - One kind of write: moving a client's TaxDome job to the stage an owner mapped to a
       Workpapers milestone (In prep, In review, Signed off). A stage with automations (emails,
       invoices, engagement letters) or a job with unfinished requirements is never moved on its
       own: TaxDome answers need_confirmation, the move waits in Workpapers, and a manager
       approves or skips it there.
   Reads are cached briefly; the firm's open jobs are cached for a few minutes. */
const crypto = require('crypto');

const BASE_PATH = '/api/v4';
/** TaxDome job screens (the job board, jobs on the dashboard and in Pod & Firm) are off until the firm
    decides how to use the TaxDome connection. Set TAXDOME_JOBS=on on the service to show them. */
const jobsOn = (env = process.env) => String(env.TAXDOME_JOBS || '').toLowerCase() === 'on';
const READ_TOOLS = {
  // MCP-style tool name -> REST path. Only reads go through the generic bridge.
  v4_me_show: '/me',
  v4_clients_list: '/clients', v4_clients_get: '/clients/{id}',
  v4_contacts_list: '/contacts', v4_contacts_get: '/contacts/{id}', v4_contact_links_list: '/contact_links',
  v4_client_notes_list: '/client_notes',
  v4_jobs_list: '/jobs', v4_jobs_get: '/jobs/{id}', v4_jobs_list_unfinished_requirements: '/jobs/{id}/unfinished_requirements',
  v4_job_assignments_list: '/job_assignments', v4_job_statuses_list: '/job_statuses',
  v4_pipelines_list: '/pipelines', v4_pipeline_stages_list: '/pipeline_stages',
  v4_tasks_list: '/tasks', v4_tasks_get: '/tasks/{id}', v4_tasks_list_notes: '/tasks/{id}/notes',
  v4_directories_list: '/directories', v4_documents_list: '/documents', v4_documents_get: '/documents/{id}',
  v4_document_checklists_list: '/document_checklists', v4_document_checklist_items_list: '/document_checklist_items',
  v4_organizers_list: '/organizers', v4_tax_returns_list: '/tax_returns',
  v4_firm_members_list: '/firm_members', v4_employees_list: '/employees',
};

class TdError extends Error {
  constructor(code, message, status, details) { super(message); this.code = code; this.status = status || 0; this.details = details || null; }
}

/** {filter:{client_id:{eq:'5'}}, limit:50} -> "filter[client_id][eq]=5&limit=50". Arrays join with commas. */
function toQuery(input, brackets) {
  const parts = [];
  const add = (k, v) => parts.push(encodeURIComponent(k).replace(/%5B/g, '[').replace(/%5D/g, ']') + '=' + encodeURIComponent(v));
  const walk = (prefix, v) => {
    if (v === undefined || v === null || v === '') return;
    if (Array.isArray(v)) { if (brackets) { v.forEach(x => add(prefix + '[]', String(x))); return; } return add(prefix, v.map(String).join(',')); }
    if (typeof v === 'object') { for (const [k, x] of Object.entries(v)) walk(prefix + '[' + k + ']', x); return; }
    add(prefix, String(v));
  };
  for (const [k, v] of Object.entries(input || {})) {
    if (k === 'intent' || k === 'fields' || k === 'confirm' || k === 'id') continue; // fields is only a size hint; id goes in the path
    walk(k, v);
  }
  return parts.join('&');
}

function makeTaxDome(opts = {}) {
  const env = opts.env || process.env;
  const subdomain = String(opts.subdomain || env.TAXDOME_SUBDOMAIN || '').trim().toLowerCase().replace(/\.taxdome\.com.*$/, '').replace(/^https?:\/\//, '');
  const key = String(opts.apiKey || env.TAXDOME_API_KEY || '').trim();
  const fetchImpl = opts.fetch || ((...a) => fetch(...a));
  const sleep = opts.sleep || (ms => new Promise(r => setTimeout(r, ms)));
  const now = opts.now || (() => Date.now());
  const configured = !!(subdomain && key && /^[a-z0-9-]+$/.test(subdomain));
  const origin = configured ? 'https://' + subdomain + '.taxdome.com' : '';
  const cache = new Map();

  async function request(method, path, { query, body, intent, idempotencyKey, ttl } = {}) {
    if (!configured) throw new TdError('server_not_connected', 'TaxDome isn\'t connected yet. An owner adds the TaxDome API key to the service.');
    const url = origin + BASE_PATH + path + (query ? '?' + query : '');
    const cacheKey = method === 'GET' && ttl ? url : null;
    if (cacheKey) { const hit = cache.get(cacheKey); if (hit && hit.until > now()) return hit.v; }
    const headers = { Authorization: 'Bearer ' + key, Accept: 'application/json' };
    if (intent) headers['X-TaxDome-Intent'] = String(intent).slice(0, 300);
    if (method !== 'GET') { headers['Content-Type'] = 'application/json'; headers['Idempotency-Key'] = idempotencyKey || crypto.randomUUID(); }
    for (let attempt = 0; ; attempt++) {
      let res;
      try {
        res = await fetchImpl(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(25000) });
      } catch (e) {
        throw new TdError('server_unavailable', 'TaxDome didn\'t answer. Try again in a minute.');
      }
      if (res.status === 429 && attempt < 2) {
        const wait = Math.min(15, Number(res.headers.get('retry-after')) || 2);
        await sleep(wait * 1000); continue;
      }
      const text = await res.text();
      let json = null; try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; }
      if (res.ok) { if (cacheKey) cache.set(cacheKey, { v: json, until: now() + ttl * 1000 }); return json; }
      const msg = (json && (json.message || json.error || (json.errors && json.errors[0] && (json.errors[0].detail || json.errors[0].title)))) || ('HTTP ' + res.status);
      if (res.status === 401) throw new TdError('needs_reauth', 'TaxDome refused the API key. An owner checks it in TaxDome under Settings > API & MCP.', 401);
      if (res.status === 403) throw new TdError('not_granted', 'The TaxDome API key isn\'t allowed to do that. An owner widens its access in TaxDome under Settings > API & MCP.', 403);
      if (res.status === 404) throw new TdError('not_found', 'TaxDome doesn\'t have that record.', 404);
      if (res.status === 422 && json && /need_confirmation/i.test(JSON.stringify(json))) throw new TdError('need_confirmation', 'TaxDome wants a person to approve this move.', 422, json);
      if (res.status === 429) throw new TdError('rate_limited', 'TaxDome is busy. Try again in a minute.', 429);
      throw new TdError('tool_error', 'TaxDome: ' + String(msg).slice(0, 300), res.status, json);
    }
  }
  // TaxDome's list filters take "in" lists; the wire form is tried as a, b first and as a[]=…&a[]=… if refused.
  let brackets = false;
  const hasList = o => !!o && typeof o === 'object' && Object.entries(o).some(([k, v]) => k !== 'fields' && (Array.isArray(v) || (v && typeof v === 'object' && hasList(v))));
  async function get(path, input, ttl) {
    try { return await request('GET', path, { query: toQuery(input, brackets), intent: input && input.intent, ttl }); }
    catch (e) {
      if (brackets || e.code !== 'tool_error' || e.status !== 400 || !hasList(input && input.filter)) throw e;
      brackets = true;
      return request('GET', path, { query: toQuery(input, true), intent: input && input.intent, ttl });
    }
  }

  /** Every page of a list (up to maxPages × 200). */
  async function all(path, input, maxPages = 10, ttl = 0) {
    let out = [], cursor = null;
    for (let i = 0; i < maxPages; i++) {
      const p = await get(path, Object.assign({ limit: 200 }, input, cursor ? { cursor } : {}), ttl);
      out = out.concat(Array.isArray(p && p.data) ? p.data : Array.isArray(p) ? p : []);
      cursor = p && p.meta && p.meta.next_cursor;
      if (!cursor) break;
    }
    return out;
  }

  /** The generic read bridge used by Workpapers' existing TaxDome panels. */
  async function callTool(tool, input) {
    const path = Object.prototype.hasOwnProperty.call(READ_TOOLS, tool) ? READ_TOOLS[tool] : null;
    if (!path) throw new TdError('tool_error', 'That TaxDome action isn\'t available here.');
    let p = path;
    if (p.includes('{id}')) {
      const id = String((input && input.id) || '');
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new TdError('tool_error', 'Which TaxDome record?');
      p = p.replace('{id}', encodeURIComponent(id));
    }
    return get(p, input || {}, 30);
  }

  /* ---------- reference data ---------- */
  async function stages() {
    const [pipes, stg] = await Promise.all([all('/pipelines', {}, 5, 3600), all('/pipeline_stages', {}, 10, 3600)]);
    const pName = Object.fromEntries(pipes.map(p => [String(p.id), p.title || p.name || ('Pipeline ' + p.id)]));
    return stg.map(s => ({ id: String(s.id), title: s.title || s.name || ('Stage ' + s.id), order: Number(s.order) || 0, pipelineId: String(s.pipeline_id || ''), pipeline: pName[String(s.pipeline_id)] || '' }))
      .sort((a, b) => a.pipeline.localeCompare(b.pipeline) || a.order - b.order);
  }
  async function members() {
    const emps = await all('/employees', {}, 5, 3600).catch(() => []);
    let owner = null; try { owner = await get('/owner', {}, 3600); } catch (e) { owner = null; }
    const list = emps.map(e => ({ type: 'Employee', id: String(e.id), name: [e.first_name, e.last_name].filter(Boolean).join(' ') || e.name || '', email: String(e.email || '').toLowerCase() }));
    const o = owner && (owner.data || owner);
    if (o && o.id) list.push({ type: 'Owner', id: String(o.id), name: [o.first_name, o.last_name].filter(Boolean).join(' ') || o.name || '', email: String(o.email || '').toLowerCase() });
    return list;
  }

  /* ---------- the firm's open jobs, for the job board and dashboards ---------- */
  let snap = null, snapAt = 0, snapLoading = null;
  async function openJobs(force) {
    if (!force && snap && now() - snapAt < 5 * 60 * 1000) return snap;
    if (snapLoading) return snapLoading;
    snapLoading = (async () => {
      const [jobs, stg, ppl] = await Promise.all([
        all('/jobs', { filter: { completed_at: { null: 'true' } }, intent: 'Stratvian Tax lists open jobs for its job board.' }, 25),
        stages(), members()]);
      const stageBy = Object.fromEntries(stg.map(s => [s.id, s]));
      const ids = jobs.map(j => String(j.id));
      let assigns = [];
      for (let i = 0; i < ids.length; i += 150) {
        const chunk = ids.slice(i, i + 150);
        assigns = assigns.concat(await all('/job_assignments', { filter: { job_id: { in: chunk } } }, 5).catch(() => []));
      }
      const who = Object.fromEntries(ppl.map(p => [p.type + ':' + p.id, p]));
      const byJob = {};
      assigns.forEach(a => {
        const t = a.actor_type || a.assignee_type || 'Employee', id = String(a.actor_id != null ? a.actor_id : a.assignee_id);
        const p = who[t + ':' + id];
        (byJob[String(a.job_id)] = byJob[String(a.job_id)] || []).push(p ? { name: p.name, email: p.email } : { name: 'Team member ' + id, email: '' });
      });
      const today = new Date(now()).toISOString().slice(0, 10);
      const out = jobs.map(j => {
        const s = stageBy[String(j.pipeline_stage_id)] || {};
        const due = j.due_date ? String(j.due_date).slice(0, 10) : null;
        return { id: String(j.id), name: j.name || '', clientId: String(j.client_id || ''), client: j.client_description || '', stageId: String(j.pipeline_stage_id || ''), stage: s.title || '', pipeline: s.pipeline || '', pipelineId: s.pipelineId || '',
          due, overdue: !!(due && due < today), priority: j.priority || null, movedAt: j.moved_at || null, assignees: byJob[String(j.id)] || [] };
      });
      snap = { at: new Date(now()).toISOString(), jobs: out }; snapAt = now();
      return snap;
    })();
    try { return await snapLoading; } finally { snapLoading = null; }
  }

  /** A client's open jobs, freshest first. */
  async function clientJobs(clientId) {
    const [jobs, stg] = await Promise.all([all('/jobs', { filter: { client_id: { eq: String(clientId) }, completed_at: { null: 'true' } } }, 3, 60), stages()]);
    const stageBy = Object.fromEntries(stg.map(s => [s.id, s]));
    return jobs.map(j => { const s = stageBy[String(j.pipeline_stage_id)] || {};
      return { id: String(j.id), name: j.name || '', stageId: String(j.pipeline_stage_id || ''), stage: s.title || '', pipeline: s.pipeline || '', pipelineId: s.pipelineId || '', due: j.due_date ? String(j.due_date).slice(0, 10) : null, movedAt: j.moved_at || null };
    });
  }

  /** Move a job. confirmations replays a need_confirmation payload a person approved. */
  async function moveJob(jobId, stageId, { confirmations, intent, idempotencyKey } = {}) {
    const move = { stage_id: Number(stageId) };
    if (confirmations) move.confirmations = confirmations;
    const r = await request('POST', '/jobs/' + encodeURIComponent(String(jobId)) + '/move', { body: { move }, intent, idempotencyKey });
    snapAt = 0; cache.clear();
    return r;
  }

  return { configured, subdomain, origin, request, get, all, callTool, stages, members, openJobs, clientJobs, moveJob, toQuery, READ_TOOLS };
}

/** Reads TaxDome's need_confirmation answer into plain lists: what would run, what is unfinished. */
function readConfirmation(details) {
  const root = (details && (details.need_confirmation || (details.error && details.error.details) || details.details || details)) || {};
  const buckets = {};
  const walk = o => { if (!o || typeof o !== 'object') return; for (const [k, v] of Object.entries(o)) { if (Array.isArray(v) && v.length && v.every(x => x && typeof x === 'object' && 'id' in x)) buckets[k] = v; else if (v && typeof v === 'object' && !Array.isArray(v)) walk(v); } };
  walk(root);
  const label = x => String(x.title || x.name || x.description || x.kind || x.type || ('#' + x.id)).slice(0, 160);
  return {
    automations: (buckets.automations || []).map(x => ({ id: x.id, label: label(x) })),
    requirements: Object.entries(buckets).filter(([k]) => k !== 'automations').flatMap(([k, list]) => list.map(x => ({ bucket: k, id: x.id, label: label(x) }))),
    buckets: Object.keys(buckets),
  };
}
/** The confirmations to send when a person approves: automations run, unfinished items are set aside. */
function approvals(conf) {
  const out = {};
  if (conf.automations.length) out.automations = conf.automations.map(a => ({ id: a.id, perform: true }));
  for (const r of conf.requirements) (out[r.bucket] = out[r.bucket] || []).push({ id: r.id });
  return out;
}

module.exports = { makeTaxDome, TdError, toQuery, readConfirmation, approvals, READ_TOOLS, jobsOn };
