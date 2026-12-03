'use strict';
/* Shares one store listener per document or collection across everyone connected to this
   server, and keeps its current contents in memory. A listener stays open for a minute after
   its last subscriber leaves, so reconnecting (which the page does whenever the set of
   things it watches changes) doesn't re-read the whole collection from Firestore. */
const LINGER_MS = 60 * 1000;

function makeHub(store, opts = {}) {
  const linger = opts.lingerMs === undefined ? LINGER_MS : opts.lingerMs;
  const targets = new Map();
  let clock = 0;

  function open(kind, path) {
    const t = { kind, path, ready: false, docs: new Map(), data: null, v: 0, subs: new Set(), error: null, timer: null };
    const fire = evt => t.subs.forEach(cb => { try { cb(evt); } catch (e) { console.error('hub subscriber failed:', e.message); } });
    const onError = e => { t.error = e; fire({ error: e }); close(t, true); };
    if (kind === 'doc') {
      t.unsub = store.watchDoc(path, data => { t.data = data; t.v = ++clock; t.ready = true; fire({ doc: true }); }, onError);
    } else {
      t.unsub = store.watchColl(path, ({ reset, changes }) => {
        if (reset) t.docs.clear();
        const out = [];
        for (const c of changes) {
          if (c.type === 'removed') { t.docs.delete(c.id); out.push({ type: 'removed', id: c.id }); }
          else { const v = ++clock; t.docs.set(c.id, { data: c.data, v }); out.push({ type: c.type, id: c.id }); }
        }
        t.ready = true;
        fire({ reset, changes: out });
      }, onError);
    }
    targets.set(kind + ':' + path, t);
    return t;
  }
  function close(t, now) {
    if (t.timer) { clearTimeout(t.timer); t.timer = null; }
    const go = () => { try { t.unsub && t.unsub(); } catch (e) { /* ignore */ } if (targets.get(t.kind + ':' + t.path) === t) targets.delete(t.kind + ':' + t.path); };
    if (now || !linger) go(); else { t.timer = setTimeout(go, linger); if (t.timer.unref) t.timer.unref(); }
  }

  /** cb gets {doc:true} | {reset, changes} | {error}. Returns {target, unsubscribe}. */
  function subscribe(kind, path, cb) {
    const key = kind + ':' + path;
    let t = targets.get(key);
    if (t && t.error) t = null;
    if (!t) t = open(kind, path);
    if (t.timer) { clearTimeout(t.timer); t.timer = null; }
    t.subs.add(cb);
    if (t.ready) queueMicrotask(() => { if (t.subs.has(cb)) cb(kind === 'doc' ? { doc: true } : { reset: true, changes: [] }); });
    return {
      target: t,
      unsubscribe() { t.subs.delete(cb); if (!t.subs.size) close(t, false); },
    };
  }

  function stats() { return { targets: targets.size }; }
  function closeAll() { [...targets.values()].forEach(t => close(t, true)); }
  return { subscribe, stats, closeAll };
}

module.exports = { makeHub };
