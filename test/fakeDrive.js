'use strict';
/* A small in-memory Google Drive for tests: enough of files.get, files.list, files.create
   (folders and multipart uploads), files.update, permissions and alt=media downloads. */
const FOLDER = 'application/vnd.google-apps.folder';
function makeFakeDrive(rootIds) {
  const files = new Map();
  let n = 0;
  const add = f => { files.set(f.id, Object.assign({ trashed: false, webViewLink: 'https://drive.google.com/x/' + f.id }, f)); return files.get(f.id); };
  rootIds.forEach(id => add({ id, name: 'root ' + id, mimeType: FOLDER, parents: ['sharedDrive01'] }));
  const out = f => ({ id: f.id, name: f.name, mimeType: f.mimeType, parents: f.parents, webViewLink: f.webViewLink, size: f.data ? String(f.data.length) : undefined });
  const calls = [];
  function match(f, q) {
    if (f.trashed) return false;
    const parent = /'([A-Za-z0-9_-]+)' in parents/.exec(q);
    if (parent && !(f.parents || []).includes(parent[1])) return false;
    const name = /name = '([^']*)'/.exec(q);
    if (name && f.name !== name[1]) return false;
    const mt = /mimeType = '([^']*)'/.exec(q);
    if (mt && f.mimeType !== mt[1]) return false;
    return true;
  }
  async function request(opts) {
    calls.push(opts);
    const url = new URL(opts.url), m = /\/files(?:\/([^/]+))?(\/permissions)?$/.exec(url.pathname);
    const id = m && m[1] ? decodeURIComponent(m[1]) : null, p = opts.params || {};
    const method = opts.method || 'GET';
    if (!m) return { status: 404, data: {} };
    if (m[2]) return files.has(id) ? { status: 200, data: { permissions: [{ type: 'user', role: 'organizer', emailAddress: 'planner-run@x.iam.gserviceaccount.com' }] } } : { status: 404, data: {} };
    if (method === 'GET' && id) {
      const f = files.get(id); if (!f) return { status: 404, data: {} };
      if (p.alt === 'media') return { status: 200, data: f.data || Buffer.alloc(0) };
      return { status: 200, data: out(f) };
    }
    if (method === 'GET') return { status: 200, data: { files: [...files.values()].filter(f => match(f, p.q || '')).map(out) } };
    if (method === 'POST' && p.uploadType === 'multipart') {
      const body = opts.data.toString('latin1'), json = JSON.parse(/\r\n\r\n(\{.*?\})\r\n/.exec(body)[1]);
      const start = body.indexOf('\r\n\r\n', body.indexOf('Content-Type: ' + json.mimeType)) + 4, end = body.lastIndexOf('\r\n--');
      return { status: 200, data: out(add({ id: 'file' + String(++n).padStart(8, '0'), name: json.name, mimeType: json.mimeType, parents: json.parents, data: opts.data.subarray(start, end) })) };
    }
    if (method === 'POST') return { status: 200, data: out(add({ id: 'fold' + String(++n).padStart(8, '0'), name: opts.data.name, mimeType: opts.data.mimeType, parents: opts.data.parents })) };
    if (method === 'PATCH') {
      const f = files.get(id); if (!f) return { status: 404, data: {} };
      if (p.addParents) f.parents = [p.addParents];
      Object.assign(f, opts.data || {});
      return { status: 200, data: out(f) };
    }
    return { status: 400, data: { error: { message: 'unsupported' } } };
  }
  return { request, files, calls, FOLDER };
}
module.exports = { makeFakeDrive };
