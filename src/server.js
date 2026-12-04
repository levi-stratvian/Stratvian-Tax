'use strict';
/* Stratvian Tax Planner on Google Cloud Run.

   Every route sits behind Identity Aware Proxy and then requireUser(), which checks the
   IAP signature and the person's Google Groups. State-changing routes also check the CSRF
   token. The old PHP URLs (api/load.php and so on) still answer, so the planner's
   front end needed only small changes. */
const fs = require('fs');
const path = require('path');
const express = require('express');
const { config, assertConfig } = require('./config');
const { requireUser, requireApp, requireCsrf, csrfFor, HttpError, sendNoAccessPage, atLeast } = require('./auth');
const appAccess = require('./appAccess');
const { listStaff } = require('./groups');
const clients = require('./routes/clients');
const locks = require('./routes/locks');
const imports = require('./routes/imports');
const scan = require('./routes/scan');
const { createWorkpapers } = require('./workpapers');
const { rootsFromEnv } = require('./workpapers/drive');
const { makeTaxDome } = require('./taxdome');
const { makeTaxDomeRouter } = require('./routes/taxdome');
const { makeHubSpot } = require('./hubspot');
const { makeLeadershipRouter } = require('./apps/leadership');
const { makeDashboardRouter } = require('./apps/dashboard');
const { makeStratusRouter } = require('./apps/stratus');

function createApp(opts = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "frame-ancestors 'none'",
      'Strict-Transport-Security': 'max-age=31536000',
    });
    next();
  });

  const PUBLIC = path.join(__dirname, '..', 'public');
  const indexTemplate = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');

  // Old sign-in pages: Google sign-in replaces them.
  app.get(['/login.php', '/login', '/accept-invite.php', '/forgot-password.php', '/reset-password.php'], (req, res) => res.redirect('/'));

  // Signing out clears the IAP cookie; this person's edit locks are released first.
  app.get(['/logout', '/logout.php'], requireUser({ html: true }), async (req, res) => {
    try { await locks.releaseAllFor(req.user.id); } catch (e) { console.error('releaseAll on logout failed:', e.message); }
    res.redirect('/?gcp-iap-mode=CLEAR_LOGIN_COOKIE');
  });

  app.get(['/', '/index.php', '/index.html'], requireUser({ html: true }), requireApp('planner', { html: true }), (req, res) => {
    const json = v => JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    const boot = '<script>\n  window.CURRENT_USER = ' + json(req.user) + ';\n  window.CSRF_TOKEN = ' + json(csrfFor(req.user.email)) + ';\n</script>';
    res.set('Cache-Control', 'no-store');
    res.type('html').send(indexTemplate.replace('<!--BOOT-->', boot).replace(/__V__/g, encodeURIComponent(config.buildId)));
  });

  // Admin: its own page for Owners and Admins. Firm users and app access, return groups and
  // Drive folders, staff scoring roster and team goals, Workpapers firm settings, and the
  // service's setup. Owners change things; Admins can look. Staff themselves live in Google Groups.
  const adminTemplate = fs.readFileSync(path.join(PUBLIC, 'admin.html'), 'utf8');
  app.get(['/admin', '/admin/'], requireUser({ html: true }), (req, res) => {
    if (!atLeast(req.user, 'Admin')) return sendNoAccessPage(res, { status: 403, message: 'Admin is for owners and admins.' });
    const json = v => JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
    const boot = '<script>\n  window.CURRENT_USER = ' + json(req.user) + ';\n  window.CSRF_TOKEN = ' + json(csrfFor(req.user.email)) + ';\n</script>';
    res.set('Cache-Control', 'no-store');
    res.type('html').send(adminTemplate.replace('<!--BOOT-->', boot).replace(/__V__/g, encodeURIComponent(config.buildId)));
  });

  // Document Vault: opens the client files in Google Drive. One return group goes to its folder,
  // several to the 09_TAX VAULT shared drive, where Drive's own sharing decides what shows.
  app.get(['/vault', '/vault/'], requireUser({ html: true }), async (req, res) => {
    let url = null;
    try { url = await app.locals.workpapers.drive.vaultUrl(req.user); } catch (e) { console.error('vault:', e.message); }
    if (!url) return sendNoAccessPage(res, { status: 503, message: 'The Document Vault\'s Google Drive folders aren\'t set up yet.' });
    res.set('Cache-Control', 'no-store');
    res.redirect(302, url);
  });

  // Performance: staff scoring (My Season, Team, Awards, Pod & Firm, Manager Queue) on its own page.
  // Its numbers come from Workpapers' scoring API, so it follows the person's Workpapers access.
  const perfTemplate = fs.readFileSync(path.join(PUBLIC, 'performance.html'), 'utf8');
  app.get(['/performance', '/performance/'], requireUser({ html: true }), requireApp('workpapers', { html: true }), (req, res) => {
    const json = v => JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
    const boot = '<script>\n  window.CURRENT_USER = ' + json(req.user) + ';\n  window.CSRF_TOKEN = ' + json(csrfFor(req.user.email)) + ';\n</script>';
    res.set('Cache-Control', 'no-store');
    res.type('html').send(perfTemplate.replace('<!--BOOT-->', boot).replace(/__V__/g, encodeURIComponent(config.buildId)));
  });

  // StratUs: the team's how-things-work pages (moved in from the StratUs Google Site), for everyone with a role.
  const stratusTemplate = fs.readFileSync(path.join(PUBLIC, 'stratus.html'), 'utf8');
  app.get(['/stratus', '/stratus/'], requireUser({ html: true }), (req, res) => {
    const json = v => JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
    const boot = '<script>\n  window.CURRENT_USER = ' + json(req.user) + ';\n  window.CSRF_TOKEN = ' + json(csrfFor(req.user.email)) + ';\n</script>';
    res.set('Cache-Control', 'no-store');
    res.type('html').send(stratusTemplate.replace('<!--BOOT-->', boot).replace(/__V__/g, encodeURIComponent(config.buildId)));
  });

  // Tax Compliance Dashboard: its own page for everyone with a role.
  const dashTemplate = fs.readFileSync(path.join(PUBLIC, 'dashboard.html'), 'utf8');
  app.get(['/dashboard', '/dashboard/'], requireUser({ html: true }), (req, res) => {
    const json = v => JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
    const boot = '<script>\n  window.CURRENT_USER = ' + json(req.user) + ';\n  window.CSRF_TOKEN = ' + json(csrfFor(req.user.email)) + ';\n</script>';
    res.set('Cache-Control', 'no-store');
    res.type('html').send(dashTemplate.replace('<!--BOOT-->', boot).replace(/__V__/g, encodeURIComponent(config.buildId)));
  });

  // Stratvian Leadership: owners only. Engagements sent, signed and paid, from HubSpot.
  const leadTemplate = fs.readFileSync(path.join(PUBLIC, 'leadership.html'), 'utf8');
  app.get(['/leadership', '/leadership/'], requireUser({ html: true }), (req, res) => {
    if (!atLeast(req.user, 'Owner')) return sendNoAccessPage(res, { status: 403, message: 'Stratvian Leadership is for owners.' });
    const json = v => JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
    const boot = '<script>\n  window.CURRENT_USER = ' + json(req.user) + ';\n  window.CSRF_TOKEN = ' + json(csrfFor(req.user.email)) + ';\n</script>';
    res.set('Cache-Control', 'no-store');
    res.type('html').send(leadTemplate.replace('<!--BOOT-->', boot).replace(/__V__/g, encodeURIComponent(config.buildId)));
  });

  // Workpapers: its page at /workpapers and its own API under /workpapers/api.
  // TaxDome: one server-side connection (TAXDOME_SUBDOMAIN + the TAXDOME_API_KEY secret) for every app.
  const taxdome = opts.taxdome || makeTaxDome();
  // HubSpot: one read-only server-side connection (the HUBSPOT_TOKEN secret).
  const hubspot = opts.hubspot || makeHubSpot();
  app.locals.hubspot = hubspot;
  app.locals.taxdome = taxdome;
  const workpapers = createWorkpapers(Object.assign({ taxdome }, opts.workpapers || {}));
  app.locals.workpapers = workpapers;
  app.use(workpapers.router);

  // The shared menu and theme are checked on every load, so every app shows the current version.
  app.use(['/apps-menu.js', '/stratvian-theme.css'], (req, res, next) => { res.set('Cache-Control', 'no-cache'); next(); });
  app.use(express.static(PUBLIC, { index: false, maxAge: '1h', setHeaders: (res, file) => { if (/apps-menu\.js$|stratvian-theme\.css$/.test(file)) res.set('Cache-Control', 'no-cache'); } }));

  // API: signed-in staff only. Large bodies only where needed (return scans carry page images).
  app.use('/api', requireUser());
  app.use(['/api/scan-return', '/api/scan-return.php'], express.json({ limit: '25mb' }));
  app.use('/api', express.json({ limit: '9mb' }));

  // For other same-site apps (Workpapers, once it is hosted here) to get the CSRF token.
  app.get('/api/session', (req, res) => res.json({ user: req.user, csrf: csrfFor(req.user.email) }));

  // The Admin page's read-only setup: groups per role, return groups and their Drive folders,
  // and whether each service is set up. Never any secret's value.
  app.get('/api/admin/setup', (req, res) => {
    if (!atLeast(req.user, 'Admin')) return res.status(403).json({ error: 'Admin is for owners and admins.' });
    let roots = {};
    try { roots = rootsFromEnv(); } catch (e) { roots = {}; }
    const folder = id => (id ? 'https://drive.google.com/drive/folders/' + encodeURIComponent(id) : '');
    res.json({
      firmName: config.firmName, domain: config.allowedDomain, signIn: config.authMode === 'iap' ? 'Google sign-in (Identity-Aware Proxy)' : 'Local test sign-in',
      roles: ['Owner', 'Admin', 'Preparer', 'Viewer'].map(k => ({ role: k, groups: config.groups[k] })),
      returnGroups: [
        { key: 'general', name: 'Client Returns', groups: [], note: 'Everyone with a role', folder: folder(roots.general) },
        { key: 'stratvian', name: 'Stratvian Returns', groups: config.groups.stratvian, folder: folder(roots.stratvian) },
        { key: 'employee', name: 'Employee Returns', groups: config.groups.employee, folder: folder(roots.employee) },
      ],
      services: [
        { name: 'TaxDome', ok: !!taxdome.configured, detail: taxdome.configured ? taxdome.subdomain + '.taxdome.com' : 'TAXDOME_SUBDOMAIN and the TAXDOME_API_KEY secret are not set' },
        { name: 'HubSpot', ok: !!hubspot.configured, detail: hubspot.configured ? 'Read-only · portal ' + hubspot.portalId : 'The HUBSPOT_TOKEN secret is not set' },
        { name: 'Claude', ok: !!config.anthropicKey, detail: config.anthropicKey ? 'Model ' + config.anthropicModel : 'ANTHROPIC_API_KEY is not set' },
        { name: 'Firestore', ok: true, detail: 'Database ' + config.firestoreDatabase },
        { name: 'Google Drive', ok: !!(roots.general || roots.stratvian || roots.employee), detail: process.env.WP_DRIVE_SUBJECT ? 'Files saved as ' + process.env.WP_DRIVE_SUBJECT : 'Saved by the service account' },
        { name: 'Group lookups', ok: config.authMode !== 'iap' || ['Owner', 'Preparer'].every(k => config.groups[k].length), detail: 'Refreshed every ' + Math.round(config.groupCacheSeconds / 60) + ' minutes' },
      ],
      build: config.buildId,
    });
  });

  app.use(makeTaxDomeRouter({ taxdome, wpStore: workpapers.store }));
  // Tax Compliance Dashboard's numbers: everyone with a role, filtered to their return groups.
  app.use(makeDashboardRouter({ wpStore: workpapers.store, taxdome, clock: opts.clock }));
  app.use(makeStratusRouter());
  app.use(makeLeadershipRouter({ hubspot, taxdome, store: workpapers.store, clock: opts.clock }));

  // Which apps each person may open. Admins can see it; only owners change it. Owners always keep both.
  app.get('/api/app-access', async (req, res, next) => {
    try {
      if (!atLeast(req.user, 'Admin')) throw new HttpError(403, 'Only an owner or admin can see who uses which app.');
      const staff = config.authMode === 'dev' ? [req.user] : await listStaff();
      const saved = await appAccess.listChoices();
      res.json({
        choices: appAccess.CHOICES,
        users: staff.map(u => ({ email: u.email, name: u.name, role: u.role, apps: u.role === 'Owner' ? 'both' : (saved[u.email] || 'both'), locked: u.role === 'Owner' })),
      });
    } catch (e) { next(e); }
  });
  app.post('/api/app-access', requireCsrf, async (req, res, next) => {
    try {
      if (!atLeast(req.user, 'Owner')) throw new HttpError(403, 'Only an owner can set who uses which app.');
      const email = String((req.body && req.body.email) || '').trim().toLowerCase();
      const choice = String((req.body && req.body.apps) || '');
      if (!/^[^@\s]+@[^@\s]+$/.test(email) || email.split('@')[1] !== config.allowedDomain) throw new HttpError(400, 'That is not a firm email address.');
      if (!appAccess.CHOICES.includes(choice)) throw new HttpError(400, 'Pick Both, Planner Only or Workpapers Only.');
      if (config.authMode !== 'dev') {
        const person = (await listStaff()).find(u => u.email === email);
        if (!person) throw new HttpError(404, 'That person is not in any planner group.');
        if (person.role === 'Owner') throw new HttpError(400, 'Owners always have both apps.');
      } else if (email === req.user.email) {
        throw new HttpError(400, 'Owners always have both apps.');
      }
      await appAccess.setChoice(email, choice, req.user.email);
      res.json({ ok: true, email, apps: choice });
    } catch (e) { next(e); }
  });

  // Everything else under /api is the planner's, so Workpapers-only staff can't use it.
  app.use('/api', requireApp('planner'));

  // Staff are managed in Google Groups now; the old invite/resend/disable calls explain that.
  app.all(['/api/users', '/api/users.php'], (req, res) => res.status(410).json({
    error: 'Staff are managed in Google Groups now. Add or remove people in Google Admin under Groups.',
  }));

  app.use(clients.router);
  app.use(locks.router);
  app.use(imports.router);
  app.use(scan.router);

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // Errors: a clear message for expected ones, a generic one (and a log line) otherwise.
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'That request is too large.' });
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid payload' });
    if (err instanceof HttpError) return res.status(err.status).json(Object.assign({ error: err.message }, err.extra || {}));
    console.error(req.method, req.path, err && err.stack || err);
    if (!req.path.startsWith('/api')) return sendNoAccessPage(res, {});
    res.status(500).json({ error: 'Something went wrong on the server. Reload the page before trying again.' });
  });

  return app;
}

if (require.main === module) {
  assertConfig();
  createApp().listen(config.port, () => console.log('Stratvian planner listening on ' + config.port + ' (' + config.authMode + ')'));
}

module.exports = { createApp };
