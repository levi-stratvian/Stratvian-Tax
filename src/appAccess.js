'use strict';
/* Which apps each person may open: the Tax Planner, Workpapers, or both.

   Firestore: appAccess/{email} { apps: 'both' | 'planner' | 'workpapers', updatedAt, updatedBy }
   Nobody has a document until an owner changes them, and no document means both apps, so
   everyone keeps what they have today. Owners always get both apps, whatever is saved, so the
   person who sets access can never lock themselves out.

   Roles and return groups still come from Google Groups; this only narrows which of the two
   apps a person can open. Answers are cached for 30 seconds per instance, so a change reaches
   everyone within about half a minute. */
const { getDb } = require('./store');

const CHOICES = ['both', 'planner', 'workpapers'];
const TTL_MS = 30 * 1000;
const cache = new Map();   // email -> { at, choice }

const ref = email => getDb().collection('appAccess').doc(email);

function appsFromChoice(choice) {
  if (choice === 'planner') return ['planner'];
  if (choice === 'workpapers') return ['workpapers'];
  return ['planner', 'workpapers'];
}

/** The saved choice for one person: 'both', 'planner' or 'workpapers'. */
async function choiceFor(email) {
  const hit = cache.get(email);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.choice;
  const snap = await ref(email).get();
  const saved = snap.exists ? snap.get('apps') : null;
  const choice = CHOICES.includes(saved) ? saved : 'both';
  cache.set(email, { at: Date.now(), choice });
  if (cache.size > 5000) cache.clear();
  return choice;
}

/** The apps a person may open. Owners always get both. */
async function appsFor(email, role) {
  if (role === 'Owner') return ['planner', 'workpapers'];
  return appsFromChoice(await choiceFor(email));
}

/** Every saved choice, as { email: choice }. */
async function listChoices() {
  const out = {};
  const snap = await getDb().collection('appAccess').get();
  snap.forEach(doc => { const c = doc.get('apps'); if (CHOICES.includes(c)) out[doc.id] = c; });
  return out;
}

async function setChoice(email, choice, by) {
  if (!CHOICES.includes(choice)) throw new Error('Unknown app access choice.');
  if (choice === 'both') await ref(email).delete();
  else await ref(email).set({ apps: choice, updatedAt: new Date(), updatedBy: by });
  cache.set(email, { at: Date.now(), choice });
}

function _clearCache() { cache.clear(); }

module.exports = { CHOICES, appsFor, appsFromChoice, choiceFor, listChoices, setChoice, _clearCache };
