import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handlePoemRequest, memoryStorage, toLambdaHandler, validateSave, normalizeWords, fillerWords, extraFillerWords, poemWords, MAX_BODY_BYTES } from '../src/server.js';
import { poemWords as clientPoemWords } from '../src/words.js'; // what react.js uses

const words = [{ text: 'bird', count: 2 }, 'sky', 'ing'];
const URL_ = 'https://example.com/api/poem';
const ORIGIN = 'https://site.example';

const setup = (initial) => {
  const storage = memoryStorage(initial);
  const call = (method, body, headers = {}) =>
    handlePoemRequest(
      new Request(URL_, {
        method,
        headers: { 'content-type': 'application/json', ...headers },
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      }),
      { words, storage, allowedOrigins: [ORIGIN] },
    );
  return { storage, call };
};
const put = (call, baseVersion, magnets) => call('PUT', { baseVersion, magnets });

test('server entry does not import React', async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../src/server.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /from ['"]react/);
  assert.equal(typeof normalizeWords, 'function');
});

test('fillerWords are importable from the server entry and validate when passed in', async () => {
  const storage = memoryStorage();
  const req = (body) => new Request(URL_, { method: 'PUT', body: JSON.stringify(body) });
  const res = await handlePoemRequest(req({ baseVersion: 0, magnets: [{ id: 'sky-1', x: 0, y: 0 }, { id: 'with-1', x: 0.2, y: 0 }] }), {
    words: [...words, ...fillerWords],
    storage,
  });
  assert.equal(res.status, 200);
  const without = await handlePoemRequest(req({ baseVersion: 1, magnets: [{ id: 'with-1', x: 0, y: 0 }] }), { words, storage });
  assert.equal(without.status, 400, 'filler words are not added automatically');
});

test('addFillers: server accepts the extra tiles only when it is on', async () => {
  const host = [{ text: 'the', count: 1 }, 'sky'];
  const body = JSON.stringify({ baseVersion: 0, magnets: [{ id: 'the-2', x: 0, y: 0 }, { id: 'my-1', x: 0.2, y: 0 }] });
  const req = () => new Request(URL_, { method: 'PUT', body });
  const off = await handlePoemRequest(req(), { words: host, storage: memoryStorage() });
  assert.equal(off.status, 400, 'extras rejected when the server has addFillers off');
  const on = await handlePoemRequest(req(), { words: host, addFillers: true, storage: memoryStorage() });
  assert.equal(on.status, 200);
  assert.equal(extraFillerWords.length, 10);
});

test('client and server build the same tiles with addFillers on', () => {
  const host = ['the', 'street', { text: 'my', count: 2 }];
  const ids = (list) => normalizeWords(list).map((t) => t.id);
  assert.deepEqual(ids(clientPoemWords(host, { addFillers: true })), ids(poemWords(host, { addFillers: true })));
  assert.equal(clientPoemWords, poemWords, 'one shared helper');
});

test('GET with nothing stored → version 0, no magnets', async () => {
  const { call } = setup();
  const res = await call('GET');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.deepEqual(await res.json(), { version: 0, magnets: [] });
});

test('PUT saves and bumps the version; GET returns it', async () => {
  const { call } = setup();
  const magnets = [{ id: 'bird-2', x: 0.1, y: 0.2 }, { id: 'ing-1', x: 0.3, y: 0.2 }];
  const res = await put(call, 0, magnets);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { version: 1, magnets });
  assert.deepEqual(await (await call('GET')).json(), { version: 1, magnets });
  const res2 = await put(call, 1, []);
  assert.deepEqual(await res2.json(), { version: 2, magnets: [] });
});

test('stale baseVersion → 409 with the current poem', async () => {
  const { call } = setup();
  await put(call, 0, [{ id: 'sky-1', x: 0.5, y: 0.5 }]);
  const res = await put(call, 0, [{ id: 'bird-1', x: 0, y: 0 }]);
  assert.equal(res.status, 409);
  assert.deepEqual(await res.json(), { current: { version: 1, magnets: [{ id: 'sky-1', x: 0.5, y: 0.5 }] } });
  const ahead = await put(call, 5, []);
  assert.equal(ahead.status, 409);
});

test('storage refusing a write (lost race) → 409', async () => {
  const storage = memoryStorage({ version: 3, magnets: [] });
  const racy = { get: async () => ({ version: 2, magnets: [] }), put: (s, v) => storage.put(s, v) };
  const res = await handlePoemRequest(
    new Request(URL_, { method: 'PUT', body: JSON.stringify({ baseVersion: 2, magnets: [] }) }),
    { words, storage: racy },
  );
  assert.equal(res.status, 409);
});

test('extra fields on magnets are dropped', async () => {
  const { call } = setup();
  const res = await put(call, 0, [{ id: 'sky-1', x: 0, y: 1, color: 'red' }]);
  assert.deepEqual((await res.json()).magnets, [{ id: 'sky-1', x: 0, y: 1 }]);
});

const invalid = {
  'not JSON': '{nope',
  'an array': '[]',
  'missing baseVersion': { magnets: [] },
  'negative baseVersion': { baseVersion: -1, magnets: [] },
  'fractional baseVersion': { baseVersion: 1.5, magnets: [] },
  'missing magnets': { baseVersion: 0 },
  'unknown id': { baseVersion: 0, magnets: [{ id: 'cat-1', x: 0, y: 0 }] },
  'id beyond count': { baseVersion: 0, magnets: [{ id: 'sky-2', x: 0, y: 0 }] },
  'duplicate id': { baseVersion: 0, magnets: [{ id: 'sky-1', x: 0, y: 0 }, { id: 'sky-1', x: 0.5, y: 0.5 }] },
  'x above 1': { baseVersion: 0, magnets: [{ id: 'sky-1', x: 1.01, y: 0 }] },
  'y below 0': { baseVersion: 0, magnets: [{ id: 'sky-1', x: 0, y: -0.1 }] },
  'x as string': { baseVersion: 0, magnets: [{ id: 'sky-1', x: '0.5', y: 0 }] },
  'y null (NaN/Infinity serialize to null)': { baseVersion: 0, magnets: [{ id: 'sky-1', x: 0, y: null }] },
  'magnet not an object': { baseVersion: 0, magnets: ['sky-1'] },
};
for (const [name, body] of Object.entries(invalid)) {
  test(`PUT 400: ${name}`, async () => {
    const { call, storage } = setup();
    const res = await call('PUT', body);
    assert.equal(res.status, 400);
    assert.equal(typeof (await res.json()).error, 'string');
    assert.equal(await storage.get(), null, 'nothing stored');
  });
}

test('PUT 400: body over 32 KB', async () => {
  const { call } = setup();
  const body = JSON.stringify({ baseVersion: 0, magnets: [], pad: 'x'.repeat(MAX_BODY_BYTES) });
  const res = await call('PUT', body);
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /too large/);
});

test('validateSave rejects non-finite numbers directly', () => {
  const ids = new Set(['sky-1']);
  assert.equal(validateSave({ baseVersion: 0, magnets: [{ id: 'sky-1', x: Infinity, y: 0 }] }, ids).ok, false);
  assert.equal(validateSave({ baseVersion: 0, magnets: [{ id: 'sky-1', x: NaN, y: 0 }] }, ids).ok, false);
  assert.equal(validateSave({ baseVersion: 0, magnets: [{ id: 'sky-1', x: 0, y: 0 }] }, ids).ok, true);
});

test('GET drops magnets whose words were removed from the list', async () => {
  const { call } = setup({ version: 4, magnets: [{ id: 'sky-1', x: 0, y: 0 }, { id: 'worm-1', x: 0, y: 0 }] });
  assert.deepEqual(await (await call('GET')).json(), { version: 4, magnets: [{ id: 'sky-1', x: 0, y: 0 }] });
});

test('OPTIONS preflight: CORS headers only for allowed origins', async () => {
  const { call } = setup();
  const ok = await call('OPTIONS', undefined, { origin: ORIGIN, 'access-control-request-method': 'PUT' });
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN);
  assert.match(ok.headers.get('access-control-allow-methods'), /PUT/);
  assert.match(ok.headers.get('access-control-allow-headers'), /content-type/);

  const other = await call('OPTIONS', undefined, { origin: 'https://evil.example' });
  assert.equal(other.status, 204);
  assert.equal(other.headers.get('access-control-allow-origin'), null);

  const get = await call('GET', undefined, { origin: ORIGIN });
  assert.equal(get.headers.get('access-control-allow-origin'), ORIGIN);
  const getOther = await call('GET', undefined, { origin: 'https://evil.example' });
  assert.equal(getOther.headers.get('access-control-allow-origin'), null);
});

for (const method of ['POST', 'DELETE', 'PATCH', 'HEAD']) {
  test(`${method} → 405`, async () => {
    const { call } = setup();
    const res = await call(method, method === 'HEAD' ? undefined : '{}');
    assert.equal(res.status, 405);
    assert.match(res.headers.get('allow'), /GET, PUT, OPTIONS/);
  });
}

test('storage errors → 500', async () => {
  const broken = { get: async () => { throw new Error('down'); }, put: async () => false };
  const orig = console.error;
  console.error = () => {};
  try {
    const res = await handlePoemRequest(new Request(URL_), { words, storage: broken });
    assert.equal(res.status, 500);
  } finally {
    console.error = orig;
  }
});

test('memoryStorage: conditional put and copies', async () => {
  const s = memoryStorage();
  assert.equal(await s.get(), null);
  assert.equal(await s.put({ version: 1, magnets: [] }, 1), false);
  const state = { version: 1, magnets: [{ id: 'a', x: 0, y: 0 }] };
  assert.equal(await s.put(state, 0), true);
  state.magnets.length = 0;
  assert.equal((await s.get()).magnets.length, 1, 'stored a copy');
  assert.equal(await s.put({ version: 2, magnets: [] }, 0), false);
});

test('toLambdaHandler: function URL events round-trip', async () => {
  const storage = memoryStorage();
  const handler = toLambdaHandler((req) => handlePoemRequest(req, { words, storage, allowedOrigins: [ORIGIN] }));
  const event = (method, body, extra = {}) => ({
    version: '2.0',
    rawPath: '/',
    rawQueryString: '',
    headers: { host: 'abc.lambda-url.us-east-1.on.aws', 'content-type': 'application/json', origin: ORIGIN },
    requestContext: { http: { method }, domainName: 'abc.lambda-url.us-east-1.on.aws' },
    body,
    isBase64Encoded: false,
    ...extra,
  });
  const putRes = await handler(event('PUT', JSON.stringify({ baseVersion: 0, magnets: [{ id: 'sky-1', x: 0.25, y: 0.5 }] })));
  assert.equal(putRes.statusCode, 200);
  assert.equal(putRes.headers['access-control-allow-origin'], ORIGIN);
  assert.deepEqual(JSON.parse(putRes.body), { version: 1, magnets: [{ id: 'sky-1', x: 0.25, y: 0.5 }] });

  const b64 = Buffer.from(JSON.stringify({ baseVersion: 0, magnets: [] })).toString('base64');
  const stale = await handler(event('PUT', b64, { isBase64Encoded: true }));
  assert.equal(stale.statusCode, 409);

  const getRes = await handler(event('GET', undefined));
  assert.equal(getRes.statusCode, 200);
  assert.equal(JSON.parse(getRes.body).version, 1);
  assert.equal(getRes.isBase64Encoded, false);

  const del = await handler(event('DELETE', undefined));
  assert.equal(del.statusCode, 405);
});
