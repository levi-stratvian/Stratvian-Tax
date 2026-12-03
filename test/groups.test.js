'use strict';
process.env.AUTH_MODE = 'iap';
process.env.CSRF_SECRET = 'x'.repeat(40);
delete process.env.K_SERVICE;

const test = require('node:test');
const assert = require('node:assert');
const { config, assertConfig, groupList } = require('../src/config');
const groups = require('../src/groups');

// A fake Cloud Identity API: group email -> list of direct members.
const MEMBERS = {
  'leadership@stratvian.com': ['levi@stratvian.com', 'lee@stratvian.com'],
  'tax-strategy@stratvian.com': ['sam@stratvian.com', 'lee@stratvian.com'],
  'tax-compliance@stratvian.com': ['cam@stratvian.com'],
  'employee-returns-access@stratvian.com': ['levi@stratvian.com', 'lee@stratvian.com', 'cam@stratvian.com'],
};
let calls = 0;
function fakeApi(path) {
  calls++;
  let m = path.match(/^\/groups:lookup\?groupKey\.id=(.+)$/);
  if (m) {
    const g = decodeURIComponent(m[1]);
    return MEMBERS[g] ? { status: 200, data: { name: 'groups/' + g } } : { status: 404, data: {} };
  }
  m = path.match(/^\/groups\/([^/]+)\/memberships:lookup\?memberKey\.id=(.+)$/);
  if (m) return (MEMBERS[m[1]] || []).includes(decodeURIComponent(m[2])) ? { status: 200, data: {} } : { status: 404, data: {} };
  m = path.match(/^\/groups\/([^/]+)\/memberships\?/);
  if (m) return { status: 200, data: { memberships: (MEMBERS[m[1]] || []).map(e => ({ preferredMemberKey: { id: e } })) } };
  return { status: 500, data: {} };
}

function setGroups(g) {
  config.groups = {
    Owner: groupList(g.Owner), Admin: groupList(g.Admin), Preparer: groupList(g.Preparer),
    Viewer: groupList(g.Viewer), stratvian: groupList(g.stratvian), employee: groupList(g.employee),
  };
  groups._setApiForTest(fakeApi);
}
const FIRM = {
  Owner: 'leadership@stratvian.com',
  Preparer: 'tax-strategy@stratvian.com;tax-compliance@stratvian.com',
  stratvian: 'leadership@stratvian.com',
  employee: 'employee-returns-access@stratvian.com',
};

test('groupList splits on semicolons, commas and spaces, lowercases and drops repeats', () => {
  assert.deepStrictEqual(groupList(' A@x.com; b@x.com ,c@x.com  a@x.com'), ['a@x.com', 'b@x.com', 'c@x.com']);
  assert.deepStrictEqual(groupList(''), []);
  assert.deepStrictEqual(groupList(undefined), []);
});

test('Admin and Viewer can be left empty; Owner, Preparer and both return groups cannot', () => {
  config.iapAudience = '/projects/1/locations/us-central1/services/stratvian-planner';
  setGroups(FIRM);
  assert.doesNotThrow(assertConfig);
  setGroups({ ...FIRM, Preparer: '' });
  assert.throws(assertConfig, /Preparer is not set/);
  setGroups({ ...FIRM, employee: 'not-an-email' });
  assert.throws(assertConfig, /not a group email address/);
});

test('a member of any one of a role\'s groups gets that role', async () => {
  setGroups(FIRM);
  assert.deepStrictEqual([...await groups.groupsFor('sam@stratvian.com')].sort(), ['Preparer']);
  assert.deepStrictEqual([...await groups.groupsFor('cam@stratvian.com')].sort(), ['Preparer', 'employee']);
});

test('one group can serve two settings, and is checked once', async () => {
  setGroups(FIRM);
  calls = 0;
  const g = await groups.groupsFor('levi@stratvian.com');
  assert.deepStrictEqual([...g].sort(), ['Owner', 'employee', 'stratvian']);
  assert.strictEqual(calls, 8); // 4 distinct groups: one lookup and one membership check each
});

test('someone in no role group gets no keys', async () => {
  setGroups(FIRM);
  assert.strictEqual((await groups.groupsFor('stranger@stratvian.com')).size, 0);
});

test('the firm users list takes everyone from every role group, highest role first', async () => {
  setGroups(FIRM);
  const users = await groups.listStaff();
  const byEmail = Object.fromEntries(users.map(u => [u.email, u.role]));
  assert.deepStrictEqual(byEmail, {
    'cam@stratvian.com': 'Preparer', 'lee@stratvian.com': 'Owner',
    'levi@stratvian.com': 'Owner', 'sam@stratvian.com': 'Preparer',
  });
});

test('a group that does not exist is reported by name', async () => {
  setGroups({ ...FIRM, Preparer: 'tax-strategy@stratvian.com;typo@stratvian.com' });
  await assert.rejects(groups.groupsFor('sam@stratvian.com'), /typo@stratvian\.com/);
});
