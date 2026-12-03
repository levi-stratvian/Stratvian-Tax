'use strict';
/* Sign-in, roles and CSRF.

   Identity Aware Proxy (IAP) sits in front of the service and only lets in people from the
   Google Workspace domain it allows. Every request arrives with a signed header,
   x-goog-iap-jwt-assertion, which this checks against Google's public keys, so nobody can
   reach the app around IAP or fake who they are.

   Roles come from Google Groups: Owner > Admin > Preparer > Viewer, highest wins. Someone
   who is signed in to Google but in none of the four groups gets a "no access" page.

   Return groups: every client is in one of three. "general" is open to every planner user;
   "stratvian" and "employee" are open only to direct members of their Google Group. */
const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const { config } = require('./config');
const { groupsFor, nameFromEmail } = require('./groups');
const appAccess = require('./appAccess');

const ROLE_ORDER = ['Owner', 'Admin', 'Preparer', 'Viewer'];
const RETURN_GROUPS = ['general', 'stratvian', 'employee'];
const oauth = new OAuth2Client();

class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}

async function verifyIap(req) {
  const token = req.header('x-goog-iap-jwt-assertion');
  if (!token) throw new HttpError(401, 'Not signed in.');
  const keys = await oauth.getIapPublicKeys();
  let ticket;
  try {
    ticket = await oauth.verifySignedJwtWithCertsAsync(token, keys.pubkeys, config.iapAudience, ['https://cloud.google.com/iap']);
  } catch (e) {
    throw new HttpError(401, 'Your sign-in could not be verified. Reload the page.');
  }
  const p = ticket.getPayload() || {};
  const email = String(p.email || '').toLowerCase();
  const domain = email.split('@')[1] || '';
  if (!email || domain !== config.allowedDomain || (p.hd && String(p.hd).toLowerCase() !== config.allowedDomain)) {
    throw new HttpError(403, 'This account is not allowed to use the planner.');
  }
  return email;
}

async function resolveUser(req) {
  if (config.authMode === 'dev') {
    const role = ROLE_ORDER.includes(config.dev.role) ? config.dev.role : 'Viewer';
    const rg = config.dev.returnGroups.filter(g => RETURN_GROUPS.includes(g));
    if (!rg.includes('general')) rg.unshift('general');
    return makeUser(config.dev.email, role, rg, await appAccess.appsFor(config.dev.email, role));
  }
  const email = await verifyIap(req);
  const inGroups = await groupsFor(email);
  const role = ROLE_ORDER.find(r => inGroups.has(r));
  if (!role) throw new HttpError(403, 'You are signed in as ' + email + ', but you have not been added to the planner. Ask the firm owner to add you.');
  const rg = ['general'];
  if (inGroups.has('stratvian')) rg.push('stratvian');
  if (inGroups.has('employee')) rg.push('employee');
  return makeUser(email, role, rg, await appAccess.appsFor(email, role));
}

function makeUser(email, role, returnGroups, apps) {
  // id is the email: lock and audit records name people by it.
  // apps: which of the two apps (planner, workpapers) this person may open.
  return { id: email, email, name: nameFromEmail(email), role, returnGroups, apps: apps || ['planner', 'workpapers'], status: 'active' };
}

/** Express middleware: sets req.user or answers 401/403. */
function requireUser(opts = {}) {
  return async (req, res, next) => {
    try {
      req.user = await resolveUser(req);
      next();
    } catch (e) {
      if (opts.html) return sendNoAccessPage(res, e);
      next(e);
    }
  };
}

/** Express middleware, after requireUser: lets the request through only if the person may
    open `app` ('planner' or 'workpapers'). A page request for the other app goes to the app
    they do have; an API call gets a 403. */
function requireApp(app, opts = {}) {
  const label = { planner: 'the Tax Planner', workpapers: 'Workpapers' };
  const alt = app === 'planner' ? 'workpapers' : 'planner';
  return (req, res, next) => {
    const apps = (req.user && req.user.apps) || [];
    if (apps.includes(app)) return next();
    const err = new HttpError(403, 'You do not have access to ' + label[app] + '. Ask the firm owner.');
    if (!opts.html) return next(err);
    if (apps.includes(alt)) return res.redirect(302, alt === 'planner' ? '/' : '/workpapers');
    sendNoAccessPage(res, err);
  };
}

function sendNoAccessPage(res, e) {
  const status = e.status || 500;
  const msg = e.status ? e.message : 'Something went wrong signing you in.';
  res.status(status).type('html').send('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<title>Stratvian Planner</title><div style="max-width:460px;margin:80px auto;font-family:system-ui,sans-serif;text-align:center">'
    + '<h2>Stratvian Planner</h2><p>' + escapeHtml(msg) + '</p>'
    + '<p><a href="/?gcp-iap-mode=CLEAR_LOGIN_COOKIE">Sign in with a different account</a></p></div>');
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function rank(role) { const i = ROLE_ORDER.indexOf(role); return i < 0 ? 99 : i; }
function atLeast(user, role) { return rank(user.role) <= rank(role); }
function canSeeGroup(user, group) { return user.returnGroups.includes(group || 'general'); }
function cleanGroup(g) { return RETURN_GROUPS.includes(g) ? g : null; }

/* CSRF: a per-person token, good for the day it was issued and the next. Signed with
   CSRF_SECRET, so every Cloud Run instance agrees on it without storing anything. */
function csrfFor(email, dayOffset = 0) {
  const day = Math.floor(Date.now() / 86400000) - dayOffset;
  return crypto.createHmac('sha256', config.csrfSecret).update(email + ':' + day).digest('base64url');
}
function requireCsrf(req, res, next) {
  const sent = String(req.header('x-csrf-token') || (req.body && req.body.csrf) || '');
  const ok = [0, 1].some(o => {
    const want = csrfFor(req.user.email, o);
    return sent.length === want.length && crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(want));
  });
  if (!ok) return next(new HttpError(403, 'Your session token is out of date. Reload the page.'));
  next();
}

module.exports = {
  HttpError, requireUser, requireCsrf, csrfFor, atLeast, canSeeGroup, cleanGroup,
  ROLE_ORDER, RETURN_GROUPS, sendNoAccessPage, requireApp,
};
