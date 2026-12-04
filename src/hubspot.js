'use strict';
/* HubSpot, server side, read-only, for every Stratvian Tax app (first: Stratvian Leadership).

   The HubSpot service key "stratvian-tax" (read scopes only) is kept in Secret Manager and reaches
   the service as HUBSPOT_TOKEN. It never reaches a browser: pages ask this server, the server asks
   HubSpot. This client only reads. The one POST it sends is HubSpot's batch *read* endpoint. */

const API = 'https://api.hubapi.com';

class HsError extends Error {
  constructor(code, message, status) { super(message); this.code = code; this.status = status || 0; }
}

function makeHubSpot(opts = {}) {
  const env = opts.env || process.env;
  const token = String(opts.token || env.HUBSPOT_TOKEN || '').trim();
  const portalId = String(opts.portalId || env.HUBSPOT_PORTAL_ID || '20728781').trim();
  const fetchImpl = opts.fetch || ((...a) => fetch(...a));
  const sleep = opts.sleep || (ms => new Promise(r => setTimeout(r, ms)));
  const now = opts.now || (() => Date.now());
  const configured = !!token;
  const cache = new Map();

  async function request(method, path, { query, body, ttl } = {}) {
    if (!configured) throw new HsError('server_not_connected', 'HubSpot isn\'t connected yet. An owner adds the HubSpot key to the service.');
    const qs = query ? new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString() : '';
    const url = API + path + (qs ? '?' + qs : '');
    const key = ttl ? method + ' ' + url + ' ' + (body ? JSON.stringify(body) : '') : null;
    if (key) { const hit = cache.get(key); if (hit && hit.until > now()) return hit.v; }
    const headers = { Authorization: 'Bearer ' + token, Accept: 'application/json' };
    if (body) headers['Content-Type'] = 'application/json';
    for (let attempt = 0; ; attempt++) {
      let res;
      try { res = await fetchImpl(url, { method, headers, body: body ? JSON.stringify(body) : undefined }); }
      catch (e) { if (attempt < 2) { await sleep(500 * (attempt + 1)); continue; } throw new HsError('network', 'HubSpot didn\'t answer. Try again in a minute.'); }
      if ((res.status === 429 || res.status >= 500) && attempt < 3) {
        const wait = Number(res.headers && res.headers.get && res.headers.get('retry-after')) || (attempt + 1);
        await sleep(Math.min(10, wait) * 1000); continue;
      }
      let data = null; try { data = await res.json(); } catch (e) { data = null; }
      if (!res.ok) {
        const msg = res.status === 401 ? 'HubSpot didn\'t accept the key. An owner checks the HubSpot service key and the hubspot-stratvian-tax secret.'
          : res.status === 403 ? 'The HubSpot key isn\'t allowed to read that (' + ((data && data.message) || 'missing scope') + ').'
          : (data && data.message) || ('HubSpot answered ' + res.status + '.');
        throw new HsError(res.status === 401 ? 'unauthorized' : res.status === 403 ? 'forbidden' : 'hubspot_error', msg, res.status);
      }
      if (key) cache.set(key, { v: data, until: now() + ttl * 1000 });
      return data;
    }
  }
  const get = (path, query, ttl) => request('GET', path, { query, ttl });

  /** Every record of a CRM object type, with the named properties and associated ids. */
  async function listAll(type, properties, associations, ttl = 300, max = 20000) {
    const out = []; let after;
    do {
      const page = await get('/crm/v3/objects/' + type, { limit: 100, after, archived: 'false', properties: (properties || []).join(','), associations: (associations || []).join(',') }, ttl);
      for (const r of (page && page.results) || []) out.push(r);
      after = page && page.paging && page.paging.next && page.paging.next.after;
    } while (after && out.length < max);
    return out;
  }
  /** Batch read (HubSpot's read endpoint is a POST; it changes nothing). */
  async function batchRead(type, ids, properties, ttl = 300) {
    const out = []; const list = [...new Set((ids || []).map(String))];
    for (let i = 0; i < list.length; i += 100) {
      const page = await request('POST', '/crm/v3/objects/' + type + '/batch/read', { body: { properties, inputs: list.slice(i, i + 100).map(id => ({ id })) }, ttl });
      for (const r of (page && page.results) || []) out.push(r);
    }
    return out;
  }
  /** Active owners, plus people who have left HubSpot (so their old deals still show a name). */
  async function owners(ttl = 600) {
    const out = [];
    for (const archived of ['false', 'true']) {
      let after;
      try {
        do {
          const page = await get('/crm/v3/owners/', { limit: 100, after, archived }, ttl);
          for (const r of (page && page.results) || []) out.push(r);
          after = page && page.paging && page.paging.next && page.paging.next.after;
        } while (after);
      } catch (e) { if (archived === 'false') throw e; }
    }
    return out;
  }
  const pipelines = (type = 'deals', ttl = 600) => get('/crm/v3/pipelines/' + type, {}, ttl).then(d => (d && d.results) || []);
  const recordUrl = (objectTypeId, id) => 'https://app.hubspot.com/contacts/' + encodeURIComponent(portalId) + '/record/' + objectTypeId + '/' + encodeURIComponent(id);
  const clearCache = () => cache.clear();

  return { configured, portalId, get, listAll, batchRead, owners, pipelines, recordUrl, clearCache };
}

module.exports = { makeHubSpot, HsError };
