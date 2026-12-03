'use strict';
/* Who may read and write which Workpapers data.

   Every client year is a document workpapers/{id} with a returnGroup of general, stratvian
   or employee (missing means general). Everything under it (documents, uploads, review
   points and so on) and its reviewer sign-off at data/reviewer/signoff/{id} follow that
   group: people who can't see the group can't read or change any of it, and the client list
   leaves it out for them. This is the same rule the planner uses for its clients.

   Writing:
   - Viewers can't change anything except their own "last seen" time.
   - Preparers and up can change client work.
   - Reviewer sign-offs (data/reviewer/...) need Admin or Owner, which is what the page calls
     a reviewer.
   - Firm settings (data/firm/...) and moving a client to another return group need Owner.
   - A new client can only be put in a group the person can see. */
const { atLeast, canSeeGroup } = require('../auth');
const { DbError, segments } = require('./query');
const { groupFromData } = require('./store');

const TOPS = ['workpapers', 'data', 'seen'];
const GROUP_TTL_MS = 30 * 1000;

function wpIdOf(path) {
  const s = segments(path);
  if (s[0] === 'workpapers' && s.length >= 2) return s[1];
  if (s[0] === 'data' && s[1] === 'reviewer' && s[2] === 'signoff' && s.length >= 4) return s[3];
  return null;
}

function makeAccess(store) {
  const cache = new Map();   // workpaper id -> { g, exists, at }

  async function lookup(id) {
    const hit = cache.get(id);
    if (hit && Date.now() - hit.at < GROUP_TTL_MS) return hit;
    const data = await store.getDoc('workpapers/' + id);
    const v = { g: data ? groupFromData(data) : 'general', exists: !!data, at: Date.now() };
    cache.set(id, v);
    if (cache.size > 20000) cache.clear();
    return v;
  }
  function note(id, data) { cache.set(id, { g: data ? groupFromData(data) : 'general', exists: !!data, at: Date.now() }); }

  function denied(msg) { return new DbError('not_granted', msg || 'You don\'t have access to that client.', 403); }

  async function checkRead(user, path) {
    const s = segments(path);
    if (!TOPS.includes(s[0])) throw new DbError('invalid_argument', 'Unknown data path.');
    const id = wpIdOf(path);
    if (id && !canSeeGroup(user, (await lookup(id)).g)) throw denied();
  }

  /** Checks a write and returns the data to store (a full set keeps the client's group). */
  async function checkWrite(user, op, path, data) {
    const s = segments(path);
    if (!TOPS.includes(s[0])) throw new DbError('invalid_argument', 'Unknown data path.');
    if (s[0] === 'seen') {
      if (s.length !== 2 || s[1] !== user.id) throw denied('You can only update your own "last seen" time.');
      return data;
    }
    if (!atLeast(user, 'Preparer')) throw denied('Your role can view Workpapers but not change them.');
    if (s[0] === 'data' && s[1] === 'reviewer' && !atLeast(user, 'Admin')) throw denied('Only reviewers can sign off.');
    if (s[0] === 'data' && s[1] === 'firm' && !atLeast(user, 'Owner')) throw denied('Only an owner can change firm settings.');

    const id = wpIdOf(path);
    if (!id) return data;
    const cur = await lookup(id);
    if (!canSeeGroup(user, cur.g)) {
      // Creating a client whose name and year match one in a group this person can't see.
      // A refusal already shows the id is taken, so say what to do instead of "no access".
      if (op === 'set' && s[0] === 'workpapers' && s.length === 2 && cur.exists) {
        throw new DbError('already_exists', 'A client with this name and tax year is already in a return group you can\'t open. Add a middle initial to the name, or ask an owner.', 409);
      }
      throw denied();
    }
    if (!(s[0] === 'workpapers' && s.length === 2)) return data;

    // The client document itself: guard its return group.
    if (op === 'set') {
      data = Object.assign({}, data);
      if (data.returnGroup === undefined && cur.exists) data.returnGroup = cur.g;
      const g = groupFromData(data);
      if (!canSeeGroup(user, g)) throw denied('You can\'t put a client in a return group you don\'t have access to.');
      if (cur.exists && g !== cur.g && !atLeast(user, 'Owner')) throw denied('Only an owner can move a client to another return group.');
    } else if (op === 'update' && data && Object.prototype.hasOwnProperty.call(data, 'returnGroup')) {
      const g = groupFromData(data);
      if (!canSeeGroup(user, g)) throw denied('You can\'t put a client in a return group you don\'t have access to.');
      if (g !== cur.g && !atLeast(user, 'Owner')) throw denied('Only an owner can move a client to another return group.');
    }
    return data;
  }

  /** For the client list: can this person see this client document? */
  function visible(user, path, data) {
    const s = segments(path);
    if (s[0] === 'workpapers' && s.length === 2) return canSeeGroup(user, groupFromData(data));
    return true;
  }

  return { checkRead, checkWrite, visible, note, lookup, wpIdOf };
}

module.exports = { makeAccess, wpIdOf };
