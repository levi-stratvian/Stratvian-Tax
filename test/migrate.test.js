'use strict';
process.env.CSRF_SECRET = 'x'.repeat(40);
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { FakeFirestore } = require('./fakeFirestore');
const store = require('../src/store');
const { main } = require('../scripts/migrate-from-export');

test('migration copies clients, groups, settings and imports, and will not overwrite', async () => {
  const db = new FakeFirestore(); store.setDb(db);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-'));
  const exp = { firmName: 'Stratvian', website: 'x', dataVersion: 7, users: [{ email: 'a@stratvian.com', role: 'Owner' }],
    clients: [
      { id: 'c1', last: 'Smith', first: 'Pat', info: { externalId: 'e1' }, years: { '2024': { a: 1 }, '2025': { b: 2 } }, version: 4 },
      { id: 'c2', last: 'Lee', info: {}, years: {}, version: null }],
    imports: { data: { imports: [{ id: 'imp_1', status: 'pending_review', target: { clientId: 'c2' }, payload: { source: { workpaperId: 'w', version: 'v' } } }], audit: [{ at: '2026-01-01', action: 'received', importId: 'imp_1' }] }, version: 3 } };
  const f = path.join(dir, 'e.json'); fs.writeFileSync(f, JSON.stringify(exp));
  const g = path.join(dir, 'g.csv'); fs.writeFileSync(g, 'clientId,group\nc2,employee\n');
  const log = console.log, warn = console.warn, w = process.stdout.write; console.log = () => {}; console.warn = () => {}; process.stdout.write = () => true;
  try {
    assert.equal(await main([f, g]), 0);
    assert.equal(db.store.size, 0, 'check-only writes nothing');
    assert.equal(await main([f, g, '--write']), 0);
  } finally { console.log = log; console.warn = warn; process.stdout.write = w; }
  const c1 = (await store.refs.client('c1').get()).data();
  assert.deepEqual(c1.yearList, ['2024', '2025']); assert.equal(c1.group, 'general'); assert.equal(c1.version, 4);
  assert.deepEqual(await store.readYears(db, 'c1', c1.chunkCount), exp.clients[0].years);
  assert.equal((await store.refs.client('c2').get()).data().group, 'employee');
  assert.equal((await store.refs.importDoc('imp_1').get()).data().group, 'employee', 'import follows its client');
  assert.equal((await store.refs.settings().get()).data().firmName, 'Stratvian');
  await assert.rejects(main([f, '--write']), /already has 2 client/);
});
