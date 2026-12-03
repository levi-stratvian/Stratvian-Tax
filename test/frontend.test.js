'use strict';
/* Front-end guard: typing in a client's data only saves if the field sits inside one of the
   containers markDirty() watches. The W-2 / investment / retirement / adjustment / itemized /
   payment editors render into #detailView; leaving it off the list lost wages on reload. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const pub = p => fs.readFileSync(path.join(__dirname, '..', 'public', p), 'utf8');

test('every view that holds editable client data is watched for changes', () => {
  const js = pub('app.js'), html = pub('index.html');
  const m = js.match(/const DATA_CONTAINERS = (\[[^\]]*\]);/);
  assert.ok(m, 'DATA_CONTAINERS not found');
  const watched = JSON.parse(m[1]);
  for (const sel of ['#grid', '#stateGrid', '#localGrid', '#bizView', '#detailView', '#editModal']) {
    assert.ok(watched.includes(sel), sel + ' is not watched, so edits there would not save');
  }
  for (const sel of watched) {
    assert.ok(html.includes('id="' + sel.slice(1) + '"') || js.includes('id="' + sel.slice(1) + '"'), sel + ' does not exist on the page');
  }
  // The detail editors really do render into #detailView.
  assert.match(js, /getElementById\("detailBody"\)/);
  assert.match(html, /id="detailView"[\s\S]*id="detailBody"/);
});
