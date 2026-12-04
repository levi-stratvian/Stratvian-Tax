'use strict';
/* The Stratvian Tax Apps menu: who sees which app. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function load(user) {
  const win = { CURRENT_USER: user };
  const doc = { addEventListener() {}, createElement: () => ({}), head: { appendChild() {} }, documentElement: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/apps-menu.js'), 'utf8'), { window: win, document: doc, location: { pathname: '/' }, console });
  return win.StratvianApps;
}
const keys = u => JSON.parse(JSON.stringify(load(u).visible().map(a => a.key)));

test('apps menu: owners see Admin and Stratvian Leadership, admins see Admin, others neither', () => {
  assert.deepStrictEqual(keys({ role: 'Owner', apps: ['planner', 'workpapers'] }), ['planner', 'workpapers', 'perf', 'stratus', 'leadership', 'vault', 'dash', 'admin']);
  assert.deepStrictEqual(keys({ role: 'Admin', apps: ['planner', 'workpapers'] }), ['planner', 'workpapers', 'perf', 'stratus', 'vault', 'dash', 'admin']);
  assert.deepStrictEqual(keys({ role: 'Preparer' }), ['planner', 'workpapers', 'perf', 'stratus', 'vault', 'dash']);
  assert.strictEqual(load({ role: 'Owner' }).apps.find(a => a.key === 'admin').url, '/admin');
});
test('apps menu: App Access hides the other app', () => {
  assert.deepStrictEqual(keys({ role: 'Preparer', apps: ['planner'] }), ['planner', 'stratus', 'vault', 'dash']);
  assert.deepStrictEqual(keys({ role: 'Viewer', apps: ['workpapers'] }), ['workpapers', 'perf', 'stratus', 'vault', 'dash']);
});
test('apps menu: Leadership opens for owners and the current app is marked', () => {
  const m = load({ role: 'Owner', apps: ['planner', 'workpapers'] });
  const h = m.html('workpapers');
  assert.strictEqual(m.apps.find(a => a.key === 'leadership').url, '/leadership');
  assert.doesNotMatch(h, /data-sa-go="leadership" aria-disabled/);
  assert.match(h, /data-sa-go="workpapers" aria-current="page"/);
  assert.match(h, /<span>Apps<\/span><b>Workpapers<\/b>/);
  assert.doesNotMatch(h, /data-sa-go="vault" aria-disabled/);
  assert.doesNotMatch(h, /data-sa-go="dash" aria-disabled/);
});
test('apps menu: Document Vault opens Google Drive in a new tab, the dashboard is its own page', () => {
  const A = load({ role: 'Preparer' }).apps;
  const v = A.find(a => a.key === 'vault'), d = A.find(a => a.key === 'dash');
  assert.strictEqual(v.url, '/vault'); assert.strictEqual(v.newTab, true); assert.ok(!v.soon);
  assert.strictEqual(d.url, '/dashboard'); assert.ok(!d.soon);
});
test('apps menu: the panel is fixed-position so a scrolling sidebar cannot clip it', () => {
  const src = fs.readFileSync(path.join(__dirname, '../public/apps-menu.js'), 'utf8');
  assert.match(src, /\.sa-panel\{position:fixed/);
  assert.match(src, /function place\(\)/);
});

test('apps menu: Performance follows Workpapers access', () => {
  assert.ok(keys({ role: 'Preparer', apps: ['workpapers'] }).includes('perf'));
  assert.ok(!keys({ role: 'Preparer', apps: ['planner'] }).includes('perf'));
});
