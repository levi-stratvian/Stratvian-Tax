'use strict';
/* Workpapers asks Claude through the server, so the API key stays in Secret Manager and
   every person's requests count against a per-hour limit kept in Firestore.

   The page sends what it used to send to the claude.ai sample capability: messages, an
   optional model tier and optional images. Prompts and answers are not logged. */
const express = require('express');
const { requireCsrf } = require('../auth');
const { config } = require('../config');

const MAX_PROMPT_BYTES = 262144;
const MAX_IMAGES = 20;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MEDIA = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

const env = process.env;
const TIERS = {
  quick: env.WP_MODEL_QUICK || 'claude-haiku-5-5',
  default: env.WP_MODEL_DEFAULT || 'claude-sonnet-5-5',
  complex: env.WP_MODEL_COMPLEX || 'claude-opus-5-5',
};

function limits() {
  return { maxPromptBytes: MAX_PROMPT_BYTES, images: { maxCount: MAX_IMAGES, maxInputBytes: MAX_IMAGE_BYTES, mediaTypes: MEDIA } };
}

function makeSampleRouter({ takeSlot, callClaude }) {
  const router = express.Router();
  const fail = (res, http, code, message) => res.status(http).json({ code, message });

  router.get('/api/sample/limits', (req, res) => res.json(limits()));

  router.post('/api/sample', requireCsrf, async (req, res, next) => {
    try {
      if (!config.anthropicKey && !callClaude.isFake) return fail(res, 503, 'sampling_disabled', 'Claude isn\'t set up on this site yet (no API key).');
      const b = req.body || {};
      let messages = b.input;
      if (typeof messages === 'string') messages = [{ role: 'user', content: messages }];
      if (!Array.isArray(messages) || !messages.length || messages.length > 200) return fail(res, 400, 'invalid_request', 'The request to Claude was empty or malformed.');
      for (const m of messages) {
        if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') return fail(res, 400, 'invalid_request', 'The request to Claude was malformed.');
      }
      if (messages[messages.length - 1].role !== 'user') return fail(res, 400, 'invalid_request', 'The last message must be from the user.');
      const bytes = messages.reduce((n, m) => n + Buffer.byteLength(m.content), 0);
      if (bytes > MAX_PROMPT_BYTES) return fail(res, 413, 'prompt_too_large', 'That is too much text to send to Claude at once.');

      const images = Array.isArray(b.images) ? b.images : [];
      if (images.length > MAX_IMAGES) return fail(res, 413, 'image_rejected', 'Too many images in one request.');
      for (const im of images) {
        if (!im || !MEDIA.includes(im.type) || typeof im.data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(im.data)) return fail(res, 400, 'image_rejected', 'One of the images can\'t be sent to Claude.');
        if (im.data.length * 0.75 > MAX_IMAGE_BYTES) return fail(res, 413, 'image_rejected', 'One of the images is too large.');
      }

      if (!(await takeSlot(req.user.email))) return fail(res, 429, 'rate_limited', 'You\'ve asked Claude a lot in the last hour. Try again a little later.');

      const tier = TIERS[b.modelTier] ? b.modelTier : 'default';
      const apiMessages = messages.map((m, i) => {
        if (i !== messages.length - 1 || !images.length) return { role: m.role, content: m.content };
        const content = images.map(im => ({ type: 'image', source: { type: 'base64', media_type: im.type, data: im.data } }));
        content.push({ type: 'text', text: m.content });
        return { role: m.role, content };
      });
      const out = await callClaude({ model: TIERS[tier], messages: apiMessages });
      if (out.error) return fail(res, out.http || 502, out.error, out.message);
      res.json({ text: out.text, truncated: !!out.truncated, modelApplied: TIERS[tier] });
    } catch (e) { next(e); }
  });

  return router;
}

/* The real call to the Claude API. Same request shape the planner's return scan uses. */
async function callClaudeApi({ model, messages }) {
  let status = 0, resp = null;
  try {
    /* Server-side refusal fallbacks exist for the Fable, Opus and Sonnet models only. Claude Haiku
       (the "quick" tier the new-client return read uses) rejects the parameter, so it's left off there. */
    const fallbackOk = !/^claude-haiku/.test(model);
    const headers = { 'content-type': 'application/json', 'x-api-key': config.anthropicKey, 'anthropic-version': '2026-10-21' };
    if (fallbackOk) headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
    const body = { model, max_tokens: 16000, output_config: { effort: 'medium' }, messages };
    if (fallbackOk) body.fallbacks = 'default';
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(240000),
    });
    status = r.status;
    resp = await r.json().catch(() => null);
  } catch (e) {
    console.error('workpapers sample: request to Claude failed:', e.message);
    return { error: 'upstream_error', message: 'Couldn\'t reach Claude. Try again in a moment.' };
  }
  if (status !== 200 || !resp || typeof resp !== 'object') {
    const type = String((resp && resp.error && resp.error.type) || '');
    const msg = String((resp && resp.error && resp.error.message) || '');
    console.error('workpapers sample: Claude API returned HTTP ' + status + ' (' + type + ') for ' + model + ': ' + msg.slice(0, 300));
    if (status === 429 || status === 529 || type === 'rate_limit_error' || type === 'overloaded_error') return { error: 'rate_limited', http: 429, message: 'Claude is busy right now. Try again in a few minutes.' };
    if (status === 413 || /too long|too large/i.test(msg)) return { error: 'prompt_too_large', http: 413, message: 'That is too much to send to Claude at once.' };
    if (status === 401 || status === 403) return { error: 'upstream_error', message: 'The Claude API key was refused. Check the key in Secret Manager.' };
    return { error: 'upstream_error', message: 'Claude couldn\'t answer just now. Try again.' };
  }
  if (resp.stop_reason === 'refusal') return { error: 'refused', http: 422, message: 'Claude declined this request.' };
  const text = (resp.content || []).filter(b => b && b.type === 'text').map(b => String(b.text || '')).join('');
  if (!text) return { error: 'empty_completion', message: 'Claude gave an empty answer. Try again.' };
  return { text, truncated: resp.stop_reason === 'max_tokens' };
}

module.exports = { makeSampleRouter, callClaudeApi, limits, TIERS };
