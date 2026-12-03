'use strict';
/* Google Drive for Workpapers, through the server's own service account.

   The page was written for the claude.ai Google Drive connector, where each person used
   their own Drive login. Here the server does the Drive work as the Cloud Run service
   account (planner-run): either as a member of the 09_TAX VAULT shared drive, or acting as a
   Workspace user through domain-wide delegation (WP_DRIVE_SUBJECT, see below). The page still
   calls the same tool names (search_files, create_file, download_file_content and so on)
   and gets the same answer shapes back.

   Each return group has its own root folder in 09_TAX VAULT:
     general   -> General Returns     (WP_DRIVE_GENERAL)
     stratvian -> Stratvian Returns   (WP_DRIVE_STRATVIAN)
     employee  -> Employee Returns    (WP_DRIVE_EMPLOYEE)
   Every call is checked against the roots the person can see: a file or folder is reachable
   only if it sits somewhere under one of them. So a preparer without Employee Returns access
   can't open, list, rename or trash anything in that folder, even by guessing an id. */
const { GoogleAuth } = require('google-auth-library');
const { canSeeGroup, RETURN_GROUPS } = require('../auth');

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MT = 'application/vnd.google-apps.folder';
const FIELDS = 'id,name,mimeType,size,webViewLink,parents,trashed,driveId';
const MAX_DOWNLOAD = 30 * 1024 * 1024;

const DEFAULT_ROOTS = {
  general: '1wLXZzg-3OIlnSaYu9AUSAwFzRXNgluxc',
  stratvian: '1k1AeJXxAHnbASIPaRd8K3z_1jCfmA-ZA',
  employee: '174UIWTELiw64iBQxA7XH7ula4pG03Fve',
};
function rootsFromEnv(env = process.env) {
  return {
    general: env.WP_DRIVE_GENERAL || DEFAULT_ROOTS.general,
    stratvian: env.WP_DRIVE_STRATVIAN || DEFAULT_ROOTS.stratvian,
    employee: env.WP_DRIVE_EMPLOYEE || DEFAULT_ROOTS.employee,
  };
}

class ToolError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}

/* With WP_DRIVE_SUBJECT set (a Stratvian Workspace user such as levi@stratvian.com; it must be a user, not a group),
   the server acts as that user through domain-wide delegation, so 09_TAX VAULT can keep
   outside sharing turned off. Without it, the service account itself must be a member of the
   shared drive. Cloud Run has no key file, so the delegation token is signed by the IAM
   Credentials API (the service account needs Service Account Token Creator on itself). */
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';
function delegatedToken(subject) {
  const base = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] });
  let cached = null;
  return async function token() {
    if (cached && cached.exp - 120 > Date.now() / 1000) return cached.token;
    const client = await base.getClient();
    const email = (await base.getCredentials()).client_email;
    if (!email) throw new ToolError('server_unavailable', 'The server couldn\'t tell which service account it runs as.');
    const now = Math.floor(Date.now() / 1000);
    const claims = { iss: email, sub: subject, scope: DRIVE_SCOPE, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 };
    const signed = await client.request({ url: 'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/' + encodeURIComponent(email) + ':signJwt', method: 'POST', data: { payload: JSON.stringify(claims) } });
    const r = await client.request({ url: 'https://oauth2.googleapis.com/token', method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      data: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + encodeURIComponent(signed.data.signedJwt) });
    cached = { token: r.data.access_token, exp: now + (Number(r.data.expires_in) || 3600) };
    return cached.token;
  };
}

function makeDrive({ roots, request, subject } = {}) {
  roots = roots || rootsFromEnv();
  if (subject === undefined) subject = process.env.WP_DRIVE_SUBJECT || '';
  let auth = null, token = null, http = null;
  async function call(opts) {
    if (request) return request(opts);
    if (subject) {
      if (!token) { token = delegatedToken(subject); http = new (require('google-auth-library').DefaultTransporter)(); }
      const t = await token();
      const r = await http.request(Object.assign({ validateStatus: () => true }, opts, { headers: Object.assign({}, opts.headers, { Authorization: 'Bearer ' + t }) }));
      return { status: r.status, data: r.data, headers: r.headers };
    }
    if (!auth) auth = new GoogleAuth({ scopes: [DRIVE_SCOPE] });
    const client = await auth.getClient();
    const r = await client.request(Object.assign({ validateStatus: () => true }, opts));
    return { status: r.status, data: r.data, headers: r.headers };
  }
  function check(r, what) {
    if (r.status >= 200 && r.status < 300) return r.data;
    const msg = r.data && r.data.error && r.data.error.message;
    if (r.status >= 500) throw new ToolError('server_unavailable', 'Google Drive didn\'t answer.');
    if (r.status === 404) throw new ToolError('tool_error', 'Google Drive couldn\'t find ' + what + '. The service account may not have access to the 09_TAX VAULT shared drive.');
    throw new ToolError('tool_error', 'Google Drive refused it' + (msg ? ': ' + msg : '.'));
  }

  // id -> { parents, name, mimeType, at }
  const meta = new Map();
  const META_TTL = 10 * 60 * 1000;
  async function getMeta(id, fresh) {
    const hit = meta.get(id);
    if (!fresh && hit && Date.now() - hit.at < META_TTL) return hit.f;
    const f = check(await call({ url: API + '/files/' + encodeURIComponent(id), params: { fields: FIELDS, supportsAllDrives: true } }), 'that file');
    meta.set(id, { f, at: Date.now() });
    if (meta.size > 50000) meta.clear();
    return f;
  }
  function remember(f) { if (f && f.id) meta.set(f.id, { f, at: Date.now() }); }

  /** Which return group's root a Drive id sits under, or null. */
  async function groupOfId(id) {
    let cur = id;
    for (let depth = 0; depth < 30 && cur; depth++) {
      const g = RETURN_GROUPS.find(k => roots[k] === cur);
      if (g) return g;
      const f = await getMeta(cur);
      cur = (f.parents || [])[0];
    }
    return null;
  }
  async function assertReach(user, id) {
    if (!id || !/^[A-Za-z0-9_-]{10,}$/.test(String(id))) throw new ToolError('bad_request', 'That isn\'t a Google Drive id.');
    const g = await groupOfId(id);
    if (!g || !canSeeGroup(user, g)) throw new ToolError('tool_error', 'That Google Drive item isn\'t in a Workpapers folder you have access to.');
    return g;
  }

  const shape = f => ({ id: f.id, title: f.name, mimeType: f.mimeType, viewUrl: f.webViewLink || '', fileSize: f.size !== undefined ? Number(f.size) : undefined });

  /* The page's searches look like
       parentId = 'X' and mimeType = 'application/vnd.google-apps.folder' and title = '2025'
     Drive's own query language says  'X' in parents  and  name = ... */
  function translateQuery(q) {
    q = String(q || '');
    const parents = [];
    let out = q.replace(/parentId\s*=\s*'([A-Za-z0-9_-]+)'/g, (m, id) => { parents.push(id); return "'" + id + "' in parents"; });
    out = out.replace(/\btitle\s*(=|!=|contains)\s*/g, (m, op) => 'name ' + op + ' ');
    if (/\b(fullText|sharedWithMe|owners|writers|readers|properties|appProperties|visibility)\b/.test(out)) throw new ToolError('bad_request', 'That search isn\'t supported here.');
    if (!parents.length) throw new ToolError('bad_request', 'Searches must name a folder.');
    return { q: '(' + out + ') and trashed = false', parents };
  }

  const tools = {
    async search_files(user, input) {
      const { q, parents } = translateQuery(input.query);
      for (const p of parents) await assertReach(user, p);
      const pageSize = Math.min(200, Math.max(1, Number(input.pageSize) || 100));
      const params = { q, pageSize, fields: 'nextPageToken,files(' + FIELDS + ')', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'allDrives' };
      if (input.pageToken) params.pageToken = String(input.pageToken);
      const d = check(await call({ url: API + '/files', params }), 'that folder');
      (d.files || []).forEach(remember);
      return { files: (d.files || []).map(shape), nextPageToken: d.nextPageToken || undefined };
    },

    async create_file(user, input, file) {
      const parent = String(input.parentId || '');
      await assertReach(user, parent);
      const name = String(input.title || 'Untitled').slice(0, 250);
      const mimeType = String(input.contentMimeType || (file && file.type) || 'application/octet-stream');
      let f;
      if (mimeType === FOLDER_MT) {
        f = check(await call({ url: API + '/files', method: 'POST', params: { supportsAllDrives: true, fields: FIELDS }, data: { name, mimeType, parents: [parent] } }), 'the parent folder');
      } else {
        let bytes = file ? file.data : null;
        if (!bytes && typeof input.base64Content === 'string') bytes = Buffer.from(input.base64Content, 'base64');
        if (!bytes) throw new ToolError('bad_request', 'No file content was sent.');
        const boundary = 'wp' + Date.now().toString(36) + Math.random().toString(36).slice(2);
        const metaJson = JSON.stringify({ name, mimeType, parents: [parent] });
        const body = Buffer.concat([
          Buffer.from('--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + metaJson + '\r\n--' + boundary + '\r\nContent-Type: ' + mimeType + '\r\n\r\n'),
          bytes,
          Buffer.from('\r\n--' + boundary + '--'),
        ]);
        f = check(await call({ url: UPLOAD + '/files', method: 'POST', params: { uploadType: 'multipart', supportsAllDrives: true, fields: FIELDS }, headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, data: body }), 'the parent folder');
      }
      remember(f);
      return shape(f);
    },

    async download_file_content(user, input) {
      const id = String(input.fileId || '');
      await assertReach(user, id);
      const f = await getMeta(id, true);
      if (f.size && Number(f.size) > MAX_DOWNLOAD) throw new ToolError('tool_error', 'That file is too large to open here.');
      const r = await call({ url: API + '/files/' + encodeURIComponent(id), params: { alt: 'media', supportsAllDrives: true }, responseType: 'arraybuffer' });
      if (r.status < 200 || r.status >= 300) check({ status: r.status, data: null }, 'that file');
      return { base64Content: Buffer.from(r.data).toString('base64'), mimeType: f.mimeType, title: f.name };
    },

    async get_file_metadata(user, input) {
      const id = String(input.fileId || '');
      await assertReach(user, id);
      return shape(await getMeta(id, true));
    },

    async get_file_permissions(user, input) {
      const id = String(input.fileId || '');
      await assertReach(user, id);
      const d = check(await call({ url: API + '/files/' + encodeURIComponent(id) + '/permissions', params: { supportsAllDrives: true, fields: 'permissions(id,type,role,emailAddress,displayName,domain)' } }), 'that folder');
      return { permissions: d.permissions || [] };
    },

    async trash_file(user, input) {
      const id = String(input.fileId || '');
      const g = await assertReach(user, id);
      if (roots[g] === id) throw new ToolError('tool_error', 'A return group\'s root folder can\'t be trashed from Workpapers.');
      const f = check(await call({ url: API + '/files/' + encodeURIComponent(id), method: 'PATCH', params: { supportsAllDrives: true, fields: FIELDS }, data: { trashed: true } }), 'that file');
      meta.delete(id);
      return shape(f);
    },

    async update_file(user, input) {
      const id = String(input.fileId || '');
      const g = await assertReach(user, id);
      if (roots[g] === id) throw new ToolError('tool_error', 'A return group\'s root folder can\'t be renamed from Workpapers.');
      if (typeof input.title !== 'string' || !input.title.trim()) throw new ToolError('bad_request', 'A new name is required.');
      const f = check(await call({ url: API + '/files/' + encodeURIComponent(id), method: 'PATCH', params: { supportsAllDrives: true, fields: FIELDS }, data: { name: input.title.slice(0, 250) } }), 'that file');
      remember(f);
      return shape(f);
    },
  };

  /** Moves a client's Drive folder under another group's root (owner only; checked by the caller). */
  async function moveFolder(user, folderId, toGroup) {
    const from = await assertReach(user, folderId);
    if (from === toGroup) return { moved: false };
    if (!roots[toGroup]) throw new ToolError('bad_request', 'Unknown return group.');
    const f = await getMeta(folderId, true);
    const parents = (f.parents || []).join(',');
    const out = check(await call({ url: API + '/files/' + encodeURIComponent(folderId), method: 'PATCH', params: { supportsAllDrives: true, addParents: roots[toGroup], removeParents: parents, fields: FIELDS }, data: {} }), 'the client folder');
    remember(out);
    return { moved: true, folder: shape(out) };
  }

  /** Roots for the page's boot data: only the groups this person can see. */
  function rootsFor(user) {
    const out = {};
    RETURN_GROUPS.forEach(g => { if (canSeeGroup(user, g) && roots[g]) out[g] = { id: roots[g], url: 'https://drive.google.com/drive/folders/' + roots[g] }; });
    return out;
  }

  /** Document Vault: where Google Drive should open for this person. One return group: its folder.
      Several: the 09_TAX VAULT shared drive itself, where Drive's own sharing decides which folders show. */
  async function vaultUrl(user) {
    const mine = RETURN_GROUPS.filter(g => canSeeGroup(user, g) && roots[g]);
    const folder = id => 'https://drive.google.com/drive/folders/' + encodeURIComponent(id);
    if (!mine.length) return null;
    if (mine.length === 1) return folder(roots[mine[0]]);
    try {
      const f = await getMeta(roots.general || roots[mine[0]]);
      const drive = f.driveId || (f.parents || [])[0];
      if (drive) return folder(drive);
    } catch (e) { /* fall back to the person's first folder */ }
    return folder(roots[mine[0]]);
  }

  return { tools, moveFolder, rootsFor, translateQuery, groupOfId, roots, vaultUrl };
}

module.exports = { makeDrive, rootsFromEnv, ToolError, FOLDER_MT, DEFAULT_ROOTS };
