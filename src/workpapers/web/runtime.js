/* Stratvian Workpapers runtime for Google hosting.

   The Workpapers page was written for claude.ai, where window.claude.use(name) handed it a
   database, Claude, the viewer's identity and their Google Drive connector. This file gives
   the page the same calls, backed by the Stratvian server:

     use("db")     Firestore through /workpapers/api/db, with live updates
     use("user")   the Google sign-in and the planner roles from Google Groups
     use("sample") Claude through /workpapers/api/sample
     use("mcp")    Google Drive (09_TAX VAULT) through /workpapers/api/mcp
     use("assets") not offered: client files go to Google Drive only

   Path, merge and query rules mirror src/workpapers/query.js. Keep them in step. */
(function () {
  'use strict';
  var BOOT = window.WP_BOOT || {};
  var API = '/workpapers/api';
  var csrf = BOOT.csrf || '';
  var me = BOOT.user || {};

  function err(code, message, extra) { var e = new Error(message || code); e.code = code; if (extra) for (var k in extra) e[k] = extra[k]; return e; }

  async function refreshSession() {
    var r = await fetch(API + '/session', { credentials: 'same-origin' });
    if (!r.ok) throw err('session_expired', 'Your sign-in has expired. Reload the page.');
    var j = await r.json(); csrf = j.csrf; me = j.user || me;
  }
  async function request(path, init, retried) {
    init = init || {};
    var headers = Object.assign({ 'x-csrf-token': csrf }, init.headers || {});
    var r;
    try { r = await fetch(API + path, Object.assign({}, init, { headers: headers, credentials: 'same-origin' })); }
    catch (e) {
      if (e && e.name === 'AbortError') throw err('cancelled', 'Cancelled.');
      throw err('unavailable', 'Couldn\'t reach the Stratvian server. Check your connection.');
    }
    var j = null;
    try { j = await r.json(); } catch (e) { j = null; }
    if (r.ok) return j;
    var msg = (j && (j.message || j.error)) || ('HTTP ' + r.status);
    if (r.status === 403 && !retried && /session token/i.test(msg)) { await refreshSession(); return request(path, init, true); }
    if (r.status === 401) throw err('session_expired', 'Your sign-in has expired. Reload the page.');
    throw err((j && j.code) || (r.status === 403 ? 'not_granted' : r.status >= 500 ? 'unavailable' : 'invalid_argument'), msg, j && j.text !== undefined ? { text: j.text } : null);
  }
  function postJson(path, body, signal) {
    return request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: signal });
  }

  /* ---------------- shared rules (mirror of query.js) ---------------- */
  var SEG = /^[^/]{1,300}$/;
  function segs(path) {
    if (typeof path !== 'string' || !path) throw err('invalid_argument', 'A path is required.');
    var s = path.split('/');
    if (s.length > 40 || s.some(function (x) { return !SEG.test(x) || x === '.' || x === '..' || x === '__proto__'; })) throw err('invalid_argument', 'That path is not allowed: ' + path);
    return s;
  }
  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function deepMerge(base, patch) {
    var out = isObj(base) ? Object.assign({}, base) : {};
    Object.keys(patch || {}).forEach(function (k) {
      if (k === '__proto__' || k === 'constructor') return;
      var v = patch[k];
      out[k] = isObj(v) && isObj(out[k]) ? deepMerge(out[k], v) : v;
    });
    return out;
  }
  function stable(v) {
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (isObj(v)) return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + stable(v[k]); }).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  function getField(o, p) { return String(p).split('.').reduce(function (a, k) { return a == null ? undefined : a[k]; }, o); }
  function rank(v) { return v === null || v === undefined ? 0 : typeof v === 'boolean' ? 1 : typeof v === 'number' ? 2 : typeof v === 'string' ? 3 : Array.isArray(v) ? 4 : 5; }
  function cmp(a, b) {
    var ra = rank(a), rb = rank(b);
    if (ra !== rb) return ra - rb;
    if (ra >= 1 && ra <= 3) return a === b ? 0 : a < b ? -1 : 1;
    var sa = stable(a), sb = stable(b); return sa < sb ? -1 : sa > sb ? 1 : 0;
  }
  function same(a, b) { return stable(a) === stable(b); }
  function matchOne(d, w) {
    var v = getField(d, w[0]), op = w[1], x = w[2];
    switch (op) {
      case '==': return same(v, x);
      case '!=': return v !== undefined && !same(v, x);
      case '<': return v !== undefined && rank(v) === rank(x) && cmp(v, x) < 0;
      case '<=': return v !== undefined && rank(v) === rank(x) && cmp(v, x) <= 0;
      case '>': return v !== undefined && rank(v) === rank(x) && cmp(v, x) > 0;
      case '>=': return v !== undefined && rank(v) === rank(x) && cmp(v, x) >= 0;
      case 'in': return x.some(function (y) { return same(v, y); });
      case 'not-in': return v !== undefined && !x.some(function (y) { return same(v, y); });
      case 'array-contains': return Array.isArray(v) && v.some(function (y) { return same(y, x); });
    }
    return false;
  }
  function runQuery(docs, q) {
    q = q || {};
    var out = docs.filter(function (d) { return (q.where || []).every(function (w) { return matchOne(d.data, w); }); });
    var byId = function (a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; };
    if (q.orderBy) {
      var f = q.orderBy[0], desc = q.orderBy[1] === 'desc';
      out = out.filter(function (d) { return getField(d.data, f) !== undefined; });
      out.sort(function (a, b) { var c = cmp(getField(a.data, f), getField(b.data, f)); return (desc ? -c : c) || byId(a, b); });
    } else out.sort(byId);
    if (q.limit) out = out.slice(0, q.limit);
    return out;
  }
  var clone = function (v) { return v === undefined || v === null ? v : JSON.parse(JSON.stringify(v)); };

  /* ---------------- live views ---------------- */
  // One shared view per (kind, path, query); each onSnapshot call is a listener on it.
  var views = new Map();
  var nextViewId = 1;
  var stream = null;          // { ctrl, keys }
  var streamTimer = null, retryMs = 1000, pollMode = false, pollTimer = null;

  function viewKey(kind, path, query) { return kind + '|' + path + '|' + (query ? stable(query) : ''); }

  function docSnap(path, data, pending) {
    var s = segs(path);
    return { id: s[s.length - 1], ref: makeDoc(path), exists: data !== null && data !== undefined, data: function () { return data == null ? undefined : clone(data); }, get: function (f) { return data == null ? undefined : clone(getField(data, f)); }, metadata: { fromCache: false, hasPendingWrites: !!pending } };
  }
  function querySnap(path, list, prev, pending) {
    var docs = list.map(function (d) { return docSnap(path + '/' + d.id, d.data, pending); });
    var changes = null;
    return {
      docs: docs, size: docs.length, empty: !docs.length,
      forEach: function (fn) { docs.forEach(fn); },
      metadata: { fromCache: false, hasPendingWrites: !!pending },
      docChanges: function () {
        if (changes) return changes;
        changes = [];
        var before = new Map((prev || []).map(function (d, i) { return [d.id, { i: i, sig: stable(d.data) }]; }));
        var after = new Set();
        list.forEach(function (d, i) {
          after.add(d.id);
          var b = before.get(d.id);
          if (!b) changes.push({ type: 'added', doc: docs[i], oldIndex: -1, newIndex: i });
          else if (b.sig !== stable(d.data) || b.i !== i) changes.push({ type: 'modified', doc: docs[i], oldIndex: b.i, newIndex: i });
        });
        (prev || []).forEach(function (d, i) { if (!after.has(d.id)) changes.push({ type: 'removed', doc: docSnap(path + '/' + d.id, d.data), oldIndex: i, newIndex: -1 }); });
        return changes;
      },
    };
  }

  function notify(view, pending) {
    if (!view.ready) return;
    var list = view.kind === 'doc' ? null : runQuery(Array.from(view.docs, function (e) { return { id: e[0], data: e[1] }; }), view.query);
    var sig = view.kind === 'doc' ? stable(view.data === undefined ? null : view.data) : stable(list);
    view.listeners.forEach(function (l) {
      if (l.sig === sig) return;
      var prev = l.prev; l.sig = sig; l.prev = list;
      try {
        if (view.kind === 'doc') l.next(docSnap(view.path, view.data, pending));
        else l.next(querySnap(view.path, list, prev, pending));
      } catch (e) { setTimeout(function () { throw e; }); }
    });
  }
  function failView(view, code) {
    var e = err(code || 'unavailable', 'This live view stopped.');
    view.listeners.forEach(function (l) { try { if (l.error) l.error(e); else console.error(e); } catch (x) { /* ignore */ } });
    view.listeners.clear();
    views.delete(view.key);
    scheduleStream();
  }

  function listen(kind, path, query, next, error) {
    var key = viewKey(kind, path, query);
    var view = views.get(key);
    if (!view) {
      view = { id: 'v' + (nextViewId++), key: key, kind: kind, path: path, query: query, ready: false, data: null, docs: new Map(), listeners: new Set() };
      views.set(key, view);
      scheduleStream();
    }
    var l = { next: typeof next === 'function' ? next : (next && next.next ? next.next.bind(next) : function () {}), error: typeof error === 'function' ? error : (next && next.error ? next.error.bind(next) : null), sig: null, prev: [] };
    view.listeners.add(l);
    if (view.ready) setTimeout(function () { notify(view); }, 0);
    return function unsubscribe() {
      view.listeners.delete(l);
      if (!view.listeners.size && views.get(key) === view) { views.delete(key); scheduleStream(); }
    };
  }

  function scheduleStream(delay) {
    clearTimeout(streamTimer);
    streamTimer = setTimeout(openStream, delay === undefined ? 40 : delay);
  }
  function currentKeys() { return Array.from(views.keys()).sort().join('\n'); }

  function handleLine(line, byId) {
    if (!line) return;
    var m; try { m = JSON.parse(line); } catch (e) { return; }
    if (m.t === 'ready') { retryMs = 1000; return 'ready'; }
    if (m.t === 'bye') return 'bye';
    var view = byId.get(m.s);
    if (!view || views.get(view.key) !== view) return;
    if (m.t === 'doc') { view.data = m.exists ? m.data : null; view.ready = true; notify(view); }
    else if (m.t === 'reset') { view.docs = new Map(m.docs.map(function (d) { return [d.id, d.data]; })); view.ready = true; notify(view); }
    else if (m.t === 'order') {
      (m.c || []).forEach(function (c) { if (c.type === 'removed') view.docs.delete(c.id); else view.docs.set(c.id, c.data); });
      notify(view);
    } else if (m.t === 'err') failView(view, m.code);
  }

  async function openStream() {
    var keys = currentKeys();
    if (stream && stream.keys === keys && !stream.dead) return;
    if (stream) { stream.dead = true; try { stream.ctrl.abort(); } catch (e) { /* ignore */ } }
    clearTimeout(pollTimer);
    if (!views.size) { stream = null; return; }
    var list = Array.from(views.values());
    var byId = new Map(list.map(function (v) { return [v.id, v]; }));
    var subs = list.map(function (v) { return { id: v.id, kind: v.kind === 'doc' ? 'doc' : 'coll', path: v.path, query: v.query || undefined }; });
    var ctrl = new AbortController();
    var me2 = { ctrl: ctrl, keys: keys, dead: false };
    stream = me2;
    var gotReady = false;
    var watchdog = pollMode ? null : setTimeout(function () {
      // Some networks hold streamed answers back. Fall back to asking every few seconds.
      if (!gotReady && !me2.dead) { pollMode = true; me2.dead = true; ctrl.abort(); scheduleStream(0); }
    }, 12000);
    try {
      var r = await fetch(API + '/db/stream', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify({ subs: subs, once: pollMode }), signal: ctrl.signal });
      if (r.status === 403) { await refreshSession(); throw new Error('retry'); }
      if (r.status === 401) { list.forEach(function (v) { failView(v, 'session_expired'); }); return; }
      if (!r.ok || !r.body) throw new Error('HTTP ' + r.status);
      var reader = r.body.getReader(), dec = new TextDecoder(), buf = '';
      for (;;) {
        var x = await reader.read();
        if (x.done) break;
        buf += dec.decode(x.value, { stream: true });
        var i;
        while ((i = buf.indexOf('\n')) >= 0) {
          var res = handleLine(buf.slice(0, i), byId);
          buf = buf.slice(i + 1);
          if (res === 'ready') { gotReady = true; clearTimeout(watchdog); }
        }
      }
      clearTimeout(watchdog);
      if (me2.dead) return;
      me2.dead = true;
      if (pollMode) { pollTimer = setTimeout(function () { openStream(); }, 8000); return; }
      scheduleStream(250);
    } catch (e) {
      clearTimeout(watchdog);
      if (me2.dead && ctrl.signal.aborted) return;
      me2.dead = true;
      retryMs = Math.min(retryMs * 2, 30000);
      scheduleStream(e && e.message === 'retry' ? 0 : retryMs);
    }
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && (!stream || stream.dead)) scheduleStream(0); });

  // Own writes show at once. The server's copy follows on the stream and matches.
  function localApply(path, data) {
    var s = segs(path), parent = s.slice(0, -1).join('/'), id = s[s.length - 1];
    views.forEach(function (v) {
      if (!v.ready) return;
      if (v.kind === 'doc' && v.path === path) { v.data = data === undefined ? null : clone(data); notify(v, true); }
      else if (v.kind !== 'doc' && v.path === parent) {
        if (data === null || data === undefined) v.docs.delete(id); else v.docs.set(id, clone(data));
        notify(v, true);
      }
    });
  }
  function cachedDoc(path) {
    var s = segs(path), parent = s.slice(0, -1).join('/'), id = s[s.length - 1], found;
    views.forEach(function (v) {
      if (found !== undefined || !v.ready) return;
      if (v.kind === 'doc' && v.path === path) found = v.data;
      else if (v.kind !== 'doc' && v.path === parent && !v.query && v.docs.has(id)) found = v.docs.get(id);
    });
    return found;
  }
  function resync() { if (stream) stream.dead = true; scheduleStream(0); }

  /* ---------------- references ---------------- */
  function autoId() {
    var c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', a = new Uint8Array(20), s = '';
    crypto.getRandomValues(a);
    for (var i = 0; i < 20; i++) s += c[a[i] % 62];
    return s;
  }
  function checkData(d) { if (!isObj(d)) throw err('invalid_argument', 'A document must be an object.'); return JSON.parse(JSON.stringify(d)); }

  function makeDoc(path) {
    var s = segs(path);
    if (s.length % 2) throw err('invalid_argument', 'Not a document path: ' + path);
    return {
      id: s[s.length - 1], path: path,
      parent: null,
      get: async function () { var r = await postJson('/db/op', { op: 'get', path: path }); return docSnap(path, r.exists ? r.data : null); },
      set: async function (data) {
        data = checkData(data);
        localApply(path, data);
        try { var r = await postJson('/db/op', { op: 'set', path: path, data: data }); if (r && r.data) localApply(path, r.data); }
        catch (e) { resync(); throw e; }
      },
      update: async function (patch) {
        patch = checkData(patch);
        var cur = cachedDoc(path);
        if (cur) localApply(path, deepMerge(cur, patch));
        try { var r = await postJson('/db/op', { op: 'update', path: path, data: patch }); if (r && r.data) localApply(path, r.data); }
        catch (e) { if (cur) resync(); throw e; }
      },
      delete: async function () {
        var had = cachedDoc(path);
        localApply(path, null);
        try { await postJson('/db/op', { op: 'delete', path: path }); }
        catch (e) { if (had) resync(); throw e; }
      },
      acquire: function (o) { o = o || {}; return postJson('/db/op', { op: 'acquire', path: path, holder: o.holder, ttlMs: o.ttlMs, data: o.data }); },
      onSnapshot: function (next, error) { return listen('doc', path, null, next, error); },
      collection: function (sub) { return makeColl(path + '/' + sub); },
    };
  }
  function makeQuery(path, q) {
    var self = {
      where: function (f, op, v) { var n = Object.assign({}, q); n.where = (q.where || []).concat([[f, op, v]]); return makeQuery(path, n); },
      orderBy: function (f, dir) { var n = Object.assign({}, q); n.orderBy = [f, dir === 'desc' ? 'desc' : 'asc']; return makeQuery(path, n); },
      limit: function (n) { var o = Object.assign({}, q); o.limit = n; return makeQuery(path, o); },
      get: async function () {
        var r = await postJson('/db/op', { op: 'query', path: path, query: q });
        var list = r.docs || [];
        return querySnap(path, list, [], false);
      },
      onSnapshot: function (next, error) { return listen('coll', path, (q.where || q.orderBy || q.limit) ? q : null, next, error); },
    };
    return self;
  }
  function makeColl(path) {
    var s = segs(path);
    if (s.length % 2 === 0) throw err('invalid_argument', 'Not a collection path: ' + path);
    var c = makeQuery(path, {});
    c.id = s[s.length - 1]; c.path = path;
    c.doc = function (id) { return makeDoc(path + '/' + (id === undefined ? autoId() : id)); };
    c.add = async function (data) { var d = c.doc(); await d.set(data); return d; };
    return c;
  }
  var db = Object.freeze({ doc: makeDoc, collection: makeColl });

  /* ---------------- user ---------------- */
  var ROLES = ['Owner', 'Admin', 'Preparer', 'Viewer'];
  function roleRank(r) { var i = ROLES.indexOf(r); return i < 0 ? 99 : i; }
  function nameFromEmail(e) {
    return String(e || '').split('@')[0].split(/[._-]+/).filter(Boolean).map(function (p) { return p.charAt(0).toUpperCase() + p.slice(1); }).join(' ') || String(e || '');
  }
  var PALETTE = ['#173f36', '#1e564a', '#b98410', '#3b6ea5', '#8a4f7d', '#a5543b', '#4f7a3b', '#5a5f9e'];
  function colorFor(id) { var h = 0; String(id).split('').forEach(function (ch) { h = (h * 31 + ch.charCodeAt(0)) >>> 0; }); return PALETTE[h % PALETTE.length]; }
  function avatar(id, name) {
    var ini = String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(function (p) { return p.charAt(0).toUpperCase(); }).join('') || '?';
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="32" fill="' + colorFor(id) + '"/><text x="32" y="40" font-family="Arial,sans-serif" font-size="24" font-weight="700" fill="#fff" text-anchor="middle">' + ini.replace(/[<&>]/g, '') + '</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  function profile(id) { var n = nameFromEmail(id); return { id: id, name: n, avatarUrl: avatar(id, n), color: colorFor(id) }; }
  var user = Object.freeze({
    id: async function () { return me.id; },
    me: async function () { var p = profile(me.id); return Object.assign(p, { email: me.email, isOwner: me.role === 'Owner', canEdit: roleRank(me.role) <= 1 }); },
    isOwner: async function () { return me.role === 'Owner'; },
    canEdit: async function () { return roleRank(me.role) <= 1; },
    can: async function (name) { if (name === 'data.write') return roleRank(me.role) <= 2; return null; },
    profiles: async function (ids) { var out = {}; (ids || []).forEach(function (id) { if (id && String(id).indexOf('@') > 0) out[id] = profile(id); }); return out; },
    search: async function (q) { return []; },
    role: function () { return me.role; },
    returnGroups: function () { return (me.returnGroups || ['general']).slice(); },
  });

  /* ---------------- sample (Claude) ---------------- */
  function blobToB64(b) {
    return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result).split(',')[1] || ''); }; r.onerror = function () { rej(r.error); }; r.readAsDataURL(b); });
  }
  function parseJson(text) {
    var t = String(text || '').trim();
    try { return JSON.parse(t); } catch (e) { /* next */ }
    var fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) { try { return JSON.parse(fence[1]); } catch (e) { /* next */ } }
    var a = t.search(/[\[{]/), b = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
    if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { /* fall */ } }
    throw err('invalid_json', 'Claude\'s answer couldn\'t be read as data.', { text: text });
  }
  async function sampleImpl(input, opts) {
    opts = opts || {};
    if (opts.tools && opts.tools.length) throw err('tools_unavailable', 'Tools aren\'t available here.');
    var lim = BOOT.limits && BOOT.limits.images;
    var images = [];
    if (opts.images && opts.images.length) {
      if (!lim) throw err('images_unavailable', 'Images aren\'t available here.');
      if (opts.images.length > lim.maxCount) throw err('image_rejected', 'Too many images.');
      for (var i = 0; i < opts.images.length; i++) {
        var b = opts.images[i];
        if (lim.mediaTypes.indexOf(b.type) < 0 || b.size > lim.maxInputBytes) throw err('image_rejected', 'One of the images can\'t be sent to Claude.');
        images.push({ type: b.type, data: await blobToB64(b) });
      }
    }
    if (opts.onText) { try { opts.onText({ text: 'Thinking...', delta: '' }); } catch (e) { /* ignore */ } }
    var r = await postJson('/sample', { input: input, modelTier: opts.modelTier, images: images }, opts.signal);
    if (opts.onText) { try { opts.onText({ text: r.text, delta: r.text }); } catch (e) { /* ignore */ } }
    return { text: r.text, truncated: !!r.truncated, modelApplied: r.modelApplied };
  }
  var sample = function (input, opts) { return sampleImpl(input, opts); };
  sample.json = async function (input, opts) { var r = await sampleImpl(input, opts); return parseJson(r.text); };
  sample.limits = async function () { return clone(BOOT.limits || { maxPromptBytes: 262144 }); };
  Object.freeze(sample);

  /* ---------------- mcp (Google Drive) ---------------- */
  var DRIVE = 'Google Drive';
  function findFile(input) {
    for (var k in input) {
      var v = input[k];
      if (v && typeof v === 'object' && v.$file && v.$file.data instanceof Blob) return k;
    }
    return null;
  }
  async function callTool(server, tool, input) {
    input = input || {};
    var fileKey = findFile(input);
    var r;
    if (fileKey) {
      var f = input[fileKey].$file;
      var rest = Object.assign({}, input); delete rest[fileKey];
      var head = JSON.stringify({ server: server, tool: tool, input: rest, type: f.type || f.data.type, name: f.name || '' });
      var b64 = btoa(unescape(encodeURIComponent(head))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      r = await request('/mcp/upload', { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-wp-call': b64 }, body: f.data });
    } else {
      r = await postJson('/mcp/call', { server: server, tool: tool, input: input });
    }
    var payload = r ? r.payload : null;
    return { payload: payload, content: [{ type: 'text', text: JSON.stringify(payload) }] };
  }
  var mcp = Object.freeze({
    callTool: callTool,
    listTools: async function () { var s = [{ server: DRIVE, authStatus: 'connected' }]; if (BOOT.taxdome) s.push({ server: 'Taxdome', authStatus: 'connected' }); return { servers: s, fileArgs: true }; },
    server: async function (name) { return new Proxy({}, { get: function (t, tool) { return function (input) { return callTool(name, tool, input).then(function (x) { return x.payload; }); }; } }); },
  });

  /* ---------------- window.claude ---------------- */
  var caps = { db: db, user: user, sample: BOOT.sampleOn === false ? null : sample, mcp: mcp };
  var claude = Object.freeze({
    use: function (name) { return new Promise(function (res) { setTimeout(function () { res(Object.prototype.hasOwnProperty.call(caps, name) ? caps[name] : null); }, 0); }); },
  });
  Object.defineProperty(window, 'claude', { value: claude, writable: false, configurable: false });

  async function firmApi(method, body, retried) {
    var r;
    try {
      r = await fetch('/api/app-access', { method: method, credentials: 'same-origin',
        headers: Object.assign({ 'x-csrf-token': csrf }, body ? { 'content-type': 'application/json' } : {}),
        body: body ? JSON.stringify(body) : undefined });
    } catch (e) { throw err('unavailable', 'Couldn\'t reach the Stratvian server. Check your connection.'); }
    var j = null; try { j = await r.json(); } catch (e) { j = null; }
    if (r.ok) return j;
    var msg = (j && (j.message || j.error)) || ('HTTP ' + r.status);
    if (r.status === 403 && !retried && /session token/i.test(msg)) { await refreshSession(); return firmApi(method, body, true); }
    if (r.status === 401) throw err('session_expired', 'Your sign-in has expired. Reload the page.');
    throw err(r.status === 403 ? 'not_granted' : 'invalid_argument', msg);
  }

  // For the Workpapers page's Google additions (return groups, Drive roots, owner moves).
  window.WP = Object.freeze({
    boot: BOOT,
    rootFor: function (group) { var r = (BOOT.roots || {})[group || 'general']; return r ? r.id : null; },
    rootUrl: function (group) { var r = (BOOT.roots || {})[group || 'general']; return r ? r.url : ''; },
    groups: function () { return Object.keys(BOOT.roots || {}).length ? Object.keys(BOOT.roots) : (me.returnGroups || ['general']); },
    canSee: function (g) { return (me.returnGroups || ['general']).indexOf(g || 'general') >= 0; },
    role: function () { return me.role; },
    apps: function () { return (me.apps || ['planner', 'workpapers']).slice(); },
    canUsePlanner: function () { return (me.apps || ['planner', 'workpapers']).indexOf('planner') >= 0; },
    moveGroup: function (id, group) { return postJson('/move-group', { id: id, group: group }); },
    sendToPlanner: function (id, figures) { return postJson('/send-to-planner', Object.assign({ id: id }, figures || {})); },
    plannerUrl: BOOT.plannerUrl || '/',
    // Firm Users: the planner's staff list and App Access (owners and admins; only owners change it).
    staff: function () { return firmApi('GET'); },
    setAppAccess: function (email, apps) { return firmApi('POST', { email: email, apps: apps }); },
  });
})();
