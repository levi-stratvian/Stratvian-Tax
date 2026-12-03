'use strict';
/* Reads a prior-year return PDF with Claude: the same request scan-return.php made, same
   limits and error codes, so the browser code is unchanged.

   What changed: the API key comes from Secret Manager (mounted as ANTHROPIC_API_KEY on
   the Cloud Run service) instead of config.php, and the 30-per-hour limit is per person
   in Firestore, so it holds across every Cloud Run instance. Use a key from an Anthropic
   account with zero data retention, since these are client returns. */
const express = require('express');
const { refs, getDb } = require('../store');
const { requireCsrf, HttpError } = require('../auth');
const { config } = require('../config');

const router = express.Router();
const MAX_PROMPT = 600000;
const MAX_IMAGES = 8;

function fail(res, http, code, message) { return res.status(http).json({ error: message, code }); }

async function takeScanSlot(email) {
  return getDb().runTransaction(async tx => {
    const ref = refs.rateLimit(email);
    const snap = await tx.get(ref);
    const now = Date.now();
    const recent = (snap.exists ? snap.get('scans') || [] : []).filter(t => t > now - 3600 * 1000);
    if (recent.length >= config.scanPerHour) return false;
    recent.push(now);
    tx.set(ref, { scans: recent }, { merge: true });
    return true;
  });
}

router.post(['/api/scan-return', '/api/scan-return.php'], requireCsrf, async (req, res, next) => {
  try {
    if (!config.anthropicKey) {
      throw new HttpError(503, 'Reading returns with Claude isn\'t set up on this site yet (no API key).');
    }
    const p = req.body || {};
    const prompt = p.prompt;
    let images = p.images || [];
    if (typeof prompt !== 'string' || !prompt.trim() || !Array.isArray(images)) throw new HttpError(400, 'Invalid payload');
    if (Buffer.byteLength(prompt) > MAX_PROMPT) return fail(res, 413, 'prompt_too_large', 'This PDF is too long to read in one go.');
    images = images.slice(0, MAX_IMAGES);
    for (const b64 of images) {
      if (typeof b64 !== 'string' || !b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) throw new HttpError(400, 'Invalid page image');
    }
    if (!(await takeScanSlot(req.user.email))) {
      return fail(res, 429, 'rate_limited', 'Too many returns read in the last hour. Try again later.');
    }

    const content = images.map(data => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } }));
    content.push({ type: 'text', text: prompt });
    const request = {
      model: config.anthropicModel,
      max_tokens: 16000,
      output_config: { effort: 'medium' },
      fallbacks: 'default',
      messages: [{ role: 'user', content }],
    };

    let status = 0, resp = null;
    try {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': config.anthropicKey,
          'anthropic-version': '2026-10-21',
          'anthropic-beta': 'server-side-fallback-2026-07-01',
        },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(180000),
      });
      status = r.status;
      resp = await r.json().catch(() => null);
    } catch (e) {
      console.error('scan-return: request to Claude failed:', e.message);
      return fail(res, 502, 'upstream_error', 'Couldn\'t reach Claude. Try again in a moment.');
    }

    if (status !== 200 || !resp || typeof resp !== 'object') {
      const type = String((resp && resp.error && resp.error.type) || '');
      const msg = String((resp && resp.error && resp.error.message) || '');
      console.error('scan-return: Claude API returned HTTP ' + status + ' (' + type + ')');
      if (status === 429 || status === 529 || type === 'rate_limit_error' || type === 'overloaded_error') {
        return fail(res, 429, 'rate_limited', 'Claude is busy right now. Try again in a few minutes.');
      }
      if (status === 413 || /too long|too large/i.test(msg)) return fail(res, 413, 'prompt_too_large', 'This PDF is too long to read in one go.');
      if (status === 401 || status === 403) return fail(res, 502, 'upstream_error', 'The Claude API key was refused. Check the key in Secret Manager.');
      return fail(res, 502, 'upstream_error', 'Claude couldn\'t read this return. Try again, or type the figures.');
    }
    if (resp.stop_reason === 'refusal') return fail(res, 422, 'refused', 'Claude declined to read this file.');
    if (resp.stop_reason === 'max_tokens') return fail(res, 502, 'invalid_json', 'Claude\'s answer was cut off.');

    const text = (resp.content || []).filter(b => b && b.type === 'text').map(b => String(b.text || '')).join('');
    const start = text.indexOf('{'), end = text.lastIndexOf('}');
    let result = null;
    if (start !== -1 && end > start) { try { result = JSON.parse(text.slice(start, end + 1)); } catch (e) { result = null; } }
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
      return fail(res, 502, text === '' ? 'empty_completion' : 'invalid_json', 'Claude\'s answer couldn\'t be read. Try again.');
    }
    res.json({ result });
  } catch (e) { next(e); }
});

module.exports = { router };
