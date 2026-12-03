'use strict';
/* Grades a return's Round 1 review notes with Claude.

   What goes to Claude: each note's text and replies, the return line it is on, the return
   type and the before and after values, with names, SSNs, EINs, emails and phone numbers
   taken out. No client name, staff name, email or workpaper id is sent; notes are numbered
   n1, n2 and so on for this request only.

   Data: one stateless Messages API request per grading session. No Files API, no batches, no
   saved conversation and no prompt caching, and the note text is never written to the server
   log. Anthropic's own retention follows Stratvian's API agreement; zero retention needs a
   zero-data-retention arrangement with Anthropic.

   When the Claude stand-in is in use (the Preview), a fixed rule set grades instead and every
   grade says so. */
const SEVS = ['Critical', 'Standard', 'Cosmetic'];
const MODEL = () => process.env.WP_MODEL_GRADE || 'claude-sonnet-5-5';

/* ---------- 2025 federal brackets, for "line change × marginal rate" ---------- */
const BRACKETS = {
  MFJ: [[23850, .10], [96950, .12], [206700, .22], [394600, .24], [501050, .32], [751600, .35], [Infinity, .37]],
  S: [[11925, .10], [48475, .12], [103350, .22], [197300, .24], [250525, .32], [626350, .35], [Infinity, .37]],
  HOH: [[17000, .10], [64850, .12], [103350, .22], [197300, .24], [250500, .32], [626350, .35], [Infinity, .37]],
  MFS: [[11925, .10], [48475, .12], [103350, .22], [197300, .24], [250525, .32], [375800, .35], [Infinity, .37]],
};
function marginalRate(w, yoyRows) {
  const fs = String((w && w.filingStatus) || '');
  if (/1120-?S|1065/i.test(fs)) return { rate: 0.24, basis: 'pass-through entity, owner rate assumed 24%' };
  if (/1120/.test(fs)) return { rate: 0.21, basis: 'C corporation flat 21%' };
  if (/1041/.test(fs)) return { rate: 0.37, basis: 'trust or estate, top bracket reached quickly' };
  const code = /jointly|surviving|widow/i.test(fs) ? 'MFJ' : /separately/i.test(fs) ? 'MFS' : /head of household/i.test(fs) ? 'HOH' : 'S';
  const row = (yoyRows || []).find(r => String(r.line).trim() === '15');
  const ti = row && typeof row.cy === 'number' ? row.cy : null;
  if (ti === null) return { rate: 0.24, basis: 'taxable income unknown, 24% assumed' };
  const rate = (BRACKETS[code].find(([top]) => ti <= top) || [0, .37])[1];
  return { rate, basis: code + ' bracket on taxable income of about $' + Math.round(ti / 1000) + 'k' };
}

/* ---------- redaction ---------- */
function redactor(names) {
  const words = [...new Set((names || []).flatMap(n => String(n || '').split(/[\s,()]+/)).map(s => s.trim()).filter(s => s.length >= 3 && !/^(test|llc|inc|corp|the|and)$/i.test(s)))];
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const nameRe = words.length ? new RegExp('\\b(' + words.map(esc).join('|') + ')\\b', 'gi') : null;
  return text => {
    let t = String(text || '').slice(0, 2000);
    t = t.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]');
    t = t.replace(/\b\d{3}-\d{2}-\d{4}\b|\b\d{9}\b/g, '[id number]');
    t = t.replace(/\b\d{2}-\d{7}\b/g, '[id number]');
    t = t.replace(/(\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g, '[phone]');
    if (nameRe) t = t.replace(nameRe, '[name]');
    return t;
  };
}

function prompt(ctx, notes) {
  return [
    'You grade review notes a tax reviewer left on a preparer\'s return at Stratvian, a tax firm. For each note, decide how serious the preparer\'s error was.',
    '',
    'Severity:',
    '- Critical: the tax due changes by $500 or more, a required form or election was missed, or the error would cause an e-file reject, an IRS or state notice, or an amended return.',
    '- Standard: a wrong input or missing support whose tax effect is below $500.',
    '- Cosmetic: formatting, labels, wording, workpaper tidiness; no tax effect.',
    'Estimate the tax effect as the size of the line change times the marginal rate given below. When a note has no amounts, estimate from what it says and keep confidence low if you are guessing.',
    'Confidence is "low" when the note could reasonably fall in two severities, when the effect sits near $500, or when the note doesn\'t give enough to tell.',
    'A note is "vague" when it doesn\'t say both what is wrong and what the correct treatment is (for example "check this" or "see me"). Still give your best severity for a vague note.',
    '',
    'Return: ' + ctx.returnType + (ctx.firstYear ? ' (first year with the firm)' : '') + '. Marginal rate: ' + Math.round(ctx.rate * 100) + '% (' + ctx.rateBasis + ').',
    '',
    'Notes:',
    JSON.stringify(notes, null, 1),
    '',
    'Work out each note\'s tax effect and severity before you write anything, so the severity matches the effect and the rules above.',
    'Reply with only JSON, one array with one object per note in the same order, and no text before or after it:',
    '[{"n":"n1","severity":"Critical|Standard|Cosmetic","confidence":"high|low","vague":false,"taxEffect":123,"reason":"one line: what was wrong and the estimated tax effect"}]',
  ].join('\n');
}

/* Every top-level [...] in the answer, in order, skipping brackets inside strings. Claude sometimes
   writes an array, then a note such as "Correction:" and a second array, so a single greedy match
   across both can't be parsed. */
function arraysIn(text) {
  const s = String(text || ''), found = [];
  let depth = 0, start = -1, inStr = false, esc = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') { if (depth > 0) inStr = true; continue; }
    if (ch === '[') { if (depth === 0) start = i; depth++; }
    else if (ch === ']' && depth > 0) { depth--; if (depth === 0 && start >= 0) { found.push(s.slice(start, i + 1)); start = -1; } }
  }
  return found;
}

function parse(text, ids) {
  // The last array that reads as grades wins, so a correction Claude adds after its first answer counts.
  let arr = null;
  for (const chunk of arraysIn(text).reverse()) {
    let a = null;
    try { a = JSON.parse(chunk); } catch (e) { a = null; }
    if (Array.isArray(a) && a.some(x => x && typeof x === 'object' && ids.includes(String(x.n)))) { arr = a; break; }
  }
  if (!arr) return null;
  const out = {};
  for (const x of arr) {
    if (!x || !ids.includes(String(x.n))) continue;
    const severity = SEVS.find(s => s.toLowerCase() === String(x.severity || '').toLowerCase());
    if (!severity) continue;
    out[x.n] = {
      severity,
      confidence: String(x.confidence).toLowerCase() === 'high' ? 'high' : 'low',
      vague: x.vague === true,
      taxEffect: Number.isFinite(Number(x.taxEffect)) ? Math.round(Math.abs(Number(x.taxEffect))) : null,
      reason: String(x.reason || '').replace(/\s+/g, ' ').slice(0, 240),
    };
  }
  return out;
}

/* The Preview's stand-in grader: fixed rules, so the screens have realistic grades to show. */
function stubGrade(ctx, notes) {
  const out = {};
  for (const n of notes) {
    const t = (n.text + ' ' + n.replies.join(' ')).toLowerCase();
    const delta = typeof n.before === 'number' && typeof n.after === 'number' ? Math.abs(n.after - n.before) : null;
    const nums = (t.match(/\$?\b\d[\d,]{2,}\b/g) || []).map(s => Number(s.replace(/[$,]/g, ''))).filter(v => v >= 100 && v < 1e8);
    const base = delta !== null ? delta : nums.length ? Math.max(...nums) : null;
    const effect = base !== null ? Math.round(base * ctx.rate) : null;
    const vague = !n.auto && (t.length < 25 || !/(should|instead|correct|use |move|add |remove|change|needs?|missing|report|reclass|was )/.test(t));
    let severity, why;
    if (/typo|format|label|spelling|wording|tick ?mark|tidy|cosmetic/.test(t)) { severity = 'Cosmetic'; why = 'Presentation only, no tax effect'; }
    else if (/missed .*(form|election)|election .*missed|missing (form|election)|reject|notice|amend/.test(t)) { severity = 'Critical'; why = 'A required form or election, or it would draw a reject, notice or amendment'; }
    else if (effect !== null && effect >= 500) { severity = 'Critical'; why = 'Changes tax due by about $' + effect.toLocaleString('en-US'); }
    else { severity = 'Standard'; why = effect !== null ? 'Wrong input, tax effect about $' + effect.toLocaleString('en-US') : 'Wrong input or missing support, tax effect under $500'; }
    const near = effect !== null && effect >= 350 && effect < 700;
    out[n.n] = { severity, confidence: near || vague || t.length < 40 ? 'low' : 'high', vague, taxEffect: effect, reason: why + '.' };
  }
  return out;
}

/** notes: [{text, replies, line, before, after, auto}]; ctx: {w, yoyRows, returnType, firstYear, names}.
    Returns { grades: [one per note, in order] , source } or { error }. */
async function gradeNotes({ callClaude, notes, ctx }) {
  const clean = redactor(ctx.names);
  const mr = marginalRate(ctx.w, ctx.yoyRows);
  const c = { returnType: ctx.returnType, firstYear: !!ctx.firstYear, rate: mr.rate, rateBasis: mr.basis };
  const sent = notes.map((n, i) => {
    const o = { n: 'n' + (i + 1), text: clean(n.text), replies: (n.replies || []).slice(0, 10).map(r => clean(r)), line: clean(n.line || n.ref || '') || 'not given' };
    if (typeof n.before === 'number') o.before = n.before;
    if (typeof n.after === 'number') o.after = n.after;
    if (n.auto) o.auto = true;
    return o;
  });
  const ids = sent.map(s => s.n);
  if (!notes.length) return { grades: [], source: 'none' };
  if (!callClaude || callClaude.isFake) {
    const g = stubGrade(c, sent);
    return { grades: ids.map(id => g[id]), source: 'stub' };
  }
  const out = await callClaude({ model: MODEL(), messages: [{ role: 'user', content: prompt(c, sent) }] });
  // The request and its answer are dropped here: nothing about the notes is kept but the grades.
  if (out.error) return { error: out.message || 'Claude couldn\'t grade the notes just now.' };
  const g = parse(out.text, ids);
  if (!g) return { error: 'Claude\'s answer couldn\'t be read.' };
  return { grades: ids.map(id => g[id] || { severity: null, confidence: 'low', vague: false, taxEffect: null, reason: 'Claude gave no grade for this note.' }), source: 'claude' };
}

module.exports = { gradeNotes, marginalRate, redactor, stubGrade, prompt, parse, arraysIn };
