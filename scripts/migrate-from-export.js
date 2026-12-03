#!/usr/bin/env node
'use strict';
/*
  Moves the planner's data from the old SiteGround site into Firestore.

  1. On the old site, sign in as the Owner and open  https://stratviantax.com/api/load.php
     Save the page as a file (for example planner-export.json). It holds every client,
     every tax year and the imports queue. It is client data: keep it on your own
     computer and delete it when the move is checked.
  2. Optional: a CSV that puts clients into return groups, one line per client:
        clientId,group          (group is general, stratvian or employee)
     Clients not in the CSV go to general. Owners and Admins can move them later.
  3. Run, from this folder, signed in with  gcloud auth application-default login :
        GOOGLE_CLOUD_PROJECT=your-project node scripts/migrate-from-export.js planner-export.json [groups.csv]
     That only checks the file and prints what it would do. Add --write to copy it in.

  It refuses to write when Firestore already has clients, so it can't overwrite live work.
  Add --replace-empty-only to copy only the clients Firestore doesn't have yet.
*/
const fs = require('fs');
const path = require('path');
const store = require('../src/store');
const { cleanGroup } = require('../src/auth');
const { hashOf, groupOf } = require('../src/routes/imports');

const AUDIT_MAX = 1000;

function readGroups(file) {
  const map = new Map();
  if (!file) return map;
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, i) => {
    const t = line.trim();
    if (!t || (i === 0 && /^client/i.test(t))) return;
    const [id, g] = t.split(',').map(s => (s || '').trim().replace(/^"|"$/g, ''));
    const group = cleanGroup(g);
    if (!id || !group) throw new Error('groups CSV line ' + (i + 1) + ' is not "clientId,general|stratvian|employee": ' + t);
    map.set(id, group);
  });
  return map;
}

function label(c) { return c.name || [c.last, c.first].filter(Boolean).join(', ') || c.id; }

async function main(argv) {
  const args = argv.filter(a => !a.startsWith('--'));
  const write = argv.includes('--write');
  const onlyNew = argv.includes('--replace-empty-only');
  if (!args[0]) { console.error('Usage: node scripts/migrate-from-export.js planner-export.json [groups.csv] [--write]'); return 2; }

  const exp = JSON.parse(fs.readFileSync(args[0], 'utf8'));
  if (!exp || !Array.isArray(exp.clients)) throw new Error('That file is not the api/load.php export (no "clients" list).');
  const groups = readGroups(args[1]);
  const unknown = [...groups.keys()].filter(id => !exp.clients.some(c => String(c.id) === id));
  if (unknown.length) console.warn('Groups CSV names ' + unknown.length + ' client id(s) not in the export: ' + unknown.slice(0, 5).join(', '));

  const db = store.getDb();
  const existing = await store.refs.clients().get();
  const have = new Set(existing.docs.map(d => d.id));
  if (have.size && !onlyNew) {
    throw new Error('Firestore already has ' + have.size + ' client(s). Nothing was written. Use --replace-empty-only to add only the missing ones.');
  }

  const counts = { general: 0, stratvian: 0, employee: 0 };
  let skipped = 0, biggest = { bytes: 0, name: '' };
  const plan = [];
  for (const c of exp.clients) {
    if (!c || !c.id) continue;
    const id = String(c.id);
    if (have.has(id)) { skipped++; continue; }
    const group = groups.get(id) || 'general';
    counts[group]++;
    const years = c.years && typeof c.years === 'object' ? (Array.isArray(c.years) ? Object.assign({}, c.years) : c.years) : {};
    const bytes = store.pack(years).bytes;
    if (bytes > biggest.bytes) biggest = { bytes, name: label(c) };
    plan.push({ id, c, group, years });
  }

  const imp = exp.imports && exp.imports.data ? exp.imports.data : { imports: [], audit: [] };
  const clientGroups = new Map(plan.map(p => [p.id, p.group]));
  existing.docs.forEach(d => clientGroups.set(d.id, d.get('group') || 'general'));

  console.log('Firm: ' + (exp.firmName || '(none)'));
  console.log('Clients to copy: ' + plan.length + (skipped ? ' (' + skipped + ' already there, skipped)' : ''));
  console.log('  General Returns: ' + counts.general + ', Stratvian Returns: ' + counts.stratvian + ', Employee Returns: ' + counts.employee);
  console.log('Largest client: ' + biggest.name + ' (' + Math.round(biggest.bytes / 1024) + ' KB stored)');
  console.log('Imports queue: ' + (imp.imports || []).length + ' import(s), ' + (imp.audit || []).length + ' history line(s)');
  console.log('Staff in the old site (manage these in Google Groups now): ' + (exp.users || []).map(u => u.email + ' (' + u.role + ')').join(', '));

  if (!write) { console.log('\nChecked only. Run again with --write to copy.'); return 0; }

  const when = new Date();
  for (const p of plan) {
    await db.runTransaction(async tx => {
      const info = p.c.info && typeof p.c.info === 'object' && !Array.isArray(p.c.info) ? p.c.info : {};
      const data = Object.assign({
        last: p.c.last ?? null, first: p.c.first ?? null, name: p.c.name ?? null, info, group: p.group,
        externalId: info.externalId ? String(info.externalId) : null,
        version: Math.max(1, Number(p.c.version) || 0),
        createdAt: when, createdBy: 'migration', updatedAt: when, updatedBy: 'migration',
        yearList: Object.keys(p.years).sort(),
      }, store.writeYears(tx, p.id, p.years, 0));
      tx.set(store.refs.client(p.id), data);
      store.audit(tx, { by: 'migration', action: 'import from old site', clientId: p.id, detail: label(p.c) + ' -> ' + p.group });
    });
    process.stdout.write('.');
  }
  console.log('\nClients copied.');

  if (!onlyNew) {
    await db.runTransaction(async tx => {
      tx.set(store.refs.settings(), {
        firmName: exp.firmName || null, website: exp.website || '', dataVersion: Number(exp.dataVersion) || 0,
        migratedAt: when,
      }, { merge: true });
      for (const rec of (imp.imports || [])) {
        if (!rec || typeof rec.id !== 'string') continue;
        const packed = store.pack(rec);
        if (packed.parts.length > 1) { console.warn('Import ' + rec.id + ' is too large; left out.'); continue; }
        tx.set(store.refs.importDoc(rec.id), {
          group: groupOf(rec, clientGroups, null), h: hashOf(rec),
          status: String(rec.status || ''), receivedAt: String(rec.receivedAt || ''),
          wpId: String((rec.payload && rec.payload.source && rec.payload.source.workpaperId) || ''),
          wpVersion: String((rec.payload && rec.payload.source && rec.payload.source.version) || ''),
          d: packed.parts[0],
        });
      }
      tx.set(store.refs.importsMeta(), { version: 1, audit: store.pack((imp.audit || []).slice(0, AUDIT_MAX)).parts[0] });
    });
    console.log('Firm settings and imports queue copied.');
  }
  console.log('Done. Delete ' + path.basename(args[0]) + ' once you have checked the new site.');
  return 0;
}

if (require.main === module) {
  main(process.argv.slice(2)).then(code => process.exit(code || 0), e => { console.error(e.message || e); process.exit(1); });
}
module.exports = { main, readGroups };
