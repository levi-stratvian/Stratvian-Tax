'use strict';
/* Reads Google Groups through the Cloud Identity Groups API.

   Why direct membership: the "transitive" (nested group) calls need a premium Workspace
   edition, so this checks only people added straight to each group. Don't nest groups
   inside the planner groups.

   Setup: the Cloud Run service account must hold the "Groups Reader" admin role in the
   Google Admin console. Answers are cached for GROUP_CACHE_SECONDS (default 5 minutes),
   so a change in Google Groups reaches the planner within that time. */
const { GoogleAuth } = require('google-auth-library');
const { config } = require('./config');

const API = 'https://cloudidentity.googleapis.com/v1';
const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-identity.groups.readonly'] });

const groupNameCache = new Map();   // group email -> "groups/xxxx"
const memberCache = new Map();      // email -> { at, groups:Set }
const listCache = { at: 0, users: null };

let apiImpl = null;
async function api(path) {
  if (apiImpl) return apiImpl(path);
  const client = await auth.getClient();
  const res = await client.request({ url: API + path, validateStatus: () => true });
  return { status: res.status, data: res.data };
}

async function groupName(groupEmail) {
  if (groupNameCache.has(groupEmail)) return groupNameCache.get(groupEmail);
  const r = await api('/groups:lookup?groupKey.id=' + encodeURIComponent(groupEmail));
  if (r.status !== 200 || !r.data || !r.data.name) {
    throw new Error('Could not find the Google Group ' + groupEmail + ' (HTTP ' + r.status + ')');
  }
  groupNameCache.set(groupEmail, r.data.name);
  return r.data.name;
}

async function isDirectMember(groupEmail, email) {
  if (!groupEmail) return false;
  const name = await groupName(groupEmail);
  const r = await api('/' + name + '/memberships:lookup?memberKey.id=' + encodeURIComponent(email));
  if (r.status === 200) return true;
  if (r.status === 404 || r.status === 403) return false; // 403 is what the API returns for "not a member" in some editions
  throw new Error('Group membership check failed for ' + groupEmail + ' (HTTP ' + r.status + ')');
}

/** Returns the set of config.groups keys (Owner, Admin, Preparer, Viewer, stratvian, employee) the user is in.
    A key can list several groups; being a direct member of any one of them counts. A group used by
    more than one key (Leadership as Owner and Stratvian Returns, say) is checked once. */
async function groupsFor(email) {
  const hit = memberCache.get(email);
  if (hit && Date.now() - hit.at < config.groupCacheSeconds * 1000) return hit.groups;
  const allGroups = [...new Set(Object.values(config.groups).flat())];
  const answers = await Promise.all(allGroups.map(g => isDirectMember(g, email)));
  const memberOf = new Set(allGroups.filter((g, i) => answers[i]));
  const groups = new Set(Object.keys(config.groups).filter(k => config.groups[k].some(g => memberOf.has(g))));
  memberCache.set(email, { at: Date.now(), groups });
  return groups;
}

/** Everyone in the role groups, for the read-only Firm Users screen. A person in more than one
    role group is listed once, with the highest role. */
async function listStaff() {
  if (listCache.users && Date.now() - listCache.at < config.groupCacheSeconds * 1000) return listCache.users;
  const order = ['Owner', 'Admin', 'Preparer', 'Viewer'];
  const byEmail = new Map();
  for (const role of order) {
    for (const g of config.groups[role]) {
      const name = await groupName(g);
      let pageToken = '';
      do {
        const r = await api('/' + name + '/memberships?view=BASIC&pageSize=200' + (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : ''));
        if (r.status !== 200) throw new Error('Could not list ' + g + ' (HTTP ' + r.status + ')');
        for (const m of (r.data.memberships || [])) {
          const email = String((m.preferredMemberKey && m.preferredMemberKey.id) || '').toLowerCase();
          if (email && !byEmail.has(email)) byEmail.set(email, { id: email, email, name: nameFromEmail(email), role, status: 'active' });
        }
        pageToken = r.data.nextPageToken || '';
      } while (pageToken);
    }
  }
  listCache.users = [...byEmail.values()].sort((a, b) => a.name.localeCompare(b.name));
  listCache.at = Date.now();
  return listCache.users;
}

/** "jane.doe@stratvian.com" -> "Jane Doe". IAP gives an email, not a display name. */
function nameFromEmail(email) {
  return String(email).split('@')[0].split(/[._-]+/).filter(Boolean)
    .map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ') || email;
}

/** For tests: swap the API caller and clear the caches. */
function _setApiForTest(fn) { apiImpl = fn; groupNameCache.clear(); memberCache.clear(); listCache.users = null; }

module.exports = { groupsFor, listStaff, nameFromEmail, _setApiForTest };
