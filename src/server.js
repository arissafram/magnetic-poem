// Server side: the HTTP handler, an in-memory store and a Lambda function URL adapter.
// Uses only web-standard Request/Response (Node 18+, Lambda Node runtimes). Must never import React.
import { normalizeWords, poemWords, cleanMagnets, emptyPoem } from './words.js';

export { normalizeWords, fillerWords, baseWords, defaultWords, extraFillerWords, poemWords } from './words.js';

export const MAX_BODY_BYTES = 32 * 1024;

/** A PoemStorage that keeps the poem in memory. Good for tests, demos and local servers. */
export function memoryStorage(initial) {
  let stored = initial ? clone(initial) : null;
  return {
    async get() {
      return stored ? clone(stored) : null;
    },
    async put(state, expectedVersion) {
      const current = stored ? stored.version : 0;
      if (current !== expectedVersion) return false;
      stored = clone(state);
      return true;
    },
  };
}

/**
 * Check a PUT body against the word list. Returns { ok: true, value: { baseVersion, magnets } }
 * or { ok: false, error }.
 */
export function validateSave(body, tileIds) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('body must be a JSON object');
  const { baseVersion, magnets } = body;
  if (!Number.isInteger(baseVersion) || baseVersion < 0) return fail('baseVersion must be a non-negative integer');
  if (!Array.isArray(magnets)) return fail('magnets must be an array');
  if (magnets.length > tileIds.size) return fail('too many magnets');
  const seen = new Set();
  const clean = [];
  for (const [i, m] of magnets.entries()) {
    if (!m || typeof m !== 'object') return fail(`magnets[${i}] must be an object`);
    if (typeof m.id !== 'string' || !tileIds.has(m.id)) return fail(`magnets[${i}].id is not a known word`);
    if (seen.has(m.id)) return fail(`magnets[${i}].id is a duplicate: ${m.id}`);
    for (const k of ['x', 'y']) {
      const v = m[k];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) return fail(`magnets[${i}].${k} must be a number from 0 to 1`);
    }
    seen.add(m.id);
    clean.push({ id: m.id, x: m.x, y: m.y });
  }
  return { ok: true, value: { baseVersion, magnets: clean } };
}

/**
 * Handle GET / PUT / OPTIONS for the shared poem.
 * opts: { words, storage, allowedOrigins?, addFillers? } (addFillers must match the component's). CORS headers are only added for allowedOrigins.
 */
export async function handlePoemRequest(request, opts) {
  const { words, storage, allowedOrigins = [], addFillers = false } = opts;
  const tileIds = new Set(normalizeWords(poemWords(words, { addFillers })).map((t) => t.id));
  const origin = request.headers.get('origin');
  const cors = origin && allowedOrigins.includes(origin)
    ? { 'access-control-allow-origin': origin, vary: 'Origin' }
    : {};
  const json = (status, data, extra = {}) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors, ...extra },
    });
  const current = async () => {
    const state = (await storage.get()) ?? emptyPoem();
    return { version: state.version, magnets: cleanMagnets(state.magnets, tileIds) };
  };

  try {
    switch (request.method) {
      case 'OPTIONS':
        return new Response(null, {
          status: 204,
          headers: {
            ...cors,
            'access-control-allow-methods': 'GET, PUT, OPTIONS',
            'access-control-allow-headers': 'content-type',
            'access-control-max-age': '86400',
          },
        });
      case 'GET':
        return json(200, await current());
      case 'PUT': {
        const length = Number(request.headers.get('content-length'));
        if (length > MAX_BODY_BYTES) return json(400, { error: 'body too large' });
        const text = await request.text();
        if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return json(400, { error: 'body too large' });
        let body;
        try {
          body = JSON.parse(text);
        } catch {
          return json(400, { error: 'body must be valid JSON' });
        }
        const checked = validateSave(body, tileIds);
        if (!checked.ok) return json(400, { error: checked.error });
        const { baseVersion, magnets } = checked.value;
        const stored = await current();
        if (stored.version !== baseVersion) return json(409, { current: stored });
        const next = { version: baseVersion + 1, magnets };
        if (!(await storage.put(next, baseVersion))) return json(409, { current: await current() });
        return json(200, next);
      }
      default:
        return json(405, { error: 'method not allowed' }, { allow: 'GET, PUT, OPTIONS' });
    }
  } catch (err) {
    console.error('magnetic-poem: request failed', err);
    return json(500, { error: 'internal error' });
  }
}

/**
 * Wrap a (Request) => Promise<Response> handler for an AWS Lambda function URL
 * (payload format 2.0; API Gateway REST-style events with httpMethod/path also work).
 */
export function toLambdaHandler(handler) {
  return async (event) => {
    const method = event.requestContext?.http?.method ?? event.httpMethod ?? 'GET';
    const headers = new Headers();
    for (const [k, v] of Object.entries(event.headers ?? {})) if (v != null) headers.set(k, String(v));
    if (event.cookies?.length) headers.set('cookie', event.cookies.join('; '));
    const host = headers.get('host') ?? event.requestContext?.domainName ?? 'localhost';
    const path = event.rawPath ?? event.path ?? '/';
    const query = event.rawQueryString ? `?${event.rawQueryString}` : '';
    let body;
    if (event.body != null && method !== 'GET' && method !== 'HEAD') {
      body = event.isBase64Encoded ? Buffer.from(event.body, 'base64') : event.body;
    }
    const response = await handler(new Request(`https://${host}${path}${query}`, { method, headers, body }));
    return {
      statusCode: response.status,
      headers: Object.fromEntries(response.headers),
      body: await response.text(),
      isBase64Encoded: false,
    };
  };
}

const fail = (error) => ({ ok: false, error });
const clone = (v) => JSON.parse(JSON.stringify(v));
