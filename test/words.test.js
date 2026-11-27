import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeWords, defaultWords, baseWords, fillerWords, extraFillerWords, poemWords, cleanMagnets, SUFFIXES } from '../src/words.js';

test('ids are <text>-<n> per copy', () => {
  const tiles = normalizeWords([{ text: 'bird', count: 3 }, 'I', 'sky']);
  assert.deepEqual(tiles.map((t) => t.id), ['bird-1', 'bird-2', 'bird-3', 'I-1', 'sky-1']);
  assert.equal(tiles[3].text, 'I'); // I stays capital
});

test('words are lowercased, except I', () => {
  const tiles = normalizeWords(['Neighbors', 'neighbors', 'I', "I'm", 'If', 'NEW']);
  assert.deepEqual(tiles.map((t) => t.id), ['neighbors-1', 'neighbors-2', 'I-1', "I'm-1", 'if-1', 'new-1']);
});

test('ids do not depend on list order', () => {
  const a = normalizeWords(['sky', { text: 'bird', count: 2 }, 'nest']);
  const b = normalizeWords(['nest', { text: 'bird', count: 2 }, 'sky']);
  const ids = (ts) => new Set(ts.map((t) => t.id));
  assert.deepEqual(ids(a), ids(b));
});

test('repeated entries keep counting instead of colliding', () => {
  const tiles = normalizeWords(['the', { text: 'the', count: 2 }]);
  assert.deepEqual(tiles.map((t) => t.id), ['the-1', 'the-2', 'the-3']);
});

test('suffix flag: known suffixes by default, explicit flag wins', () => {
  const tiles = normalizeWords(['ing', 'sing', { text: 'ly', suffix: false }, { text: 'ish', suffix: true }]);
  assert.deepEqual(tiles.map((t) => t.suffix), [true, false, false, true]);
});

test('invalid entries throw', () => {
  assert.throws(() => normalizeWords('bird'));
  assert.throws(() => normalizeWords(['']));
  assert.throws(() => normalizeWords([{ text: 'x', count: 0 }]));
  assert.throws(() => normalizeWords([{ text: 'x', count: 1.5 }]));
  assert.throws(() => normalizeWords([{}]));
});

const texts = (list) => list.map((w) => (typeof w === 'string' ? w : w.text));

test('baseWords: about 100 words, each listed once, no suffixes or filler', () => {
  const t = texts(baseWords);
  assert.ok(t.length >= 90 && t.length <= 110, `base word count ${t.length}`);
  assert.equal(new Set(t).size, t.length);
  const filler = new Set(texts(fillerWords));
  for (const w of t) assert.ok(!filler.has(w) && !SUFFIXES.includes(w), `${w} is filler`);
});

test('fillerWords: common helpers with extra copies, plus every suffix', () => {
  const t = texts(fillerWords);
  assert.equal(new Set(t).size, t.length, 'each text listed once (counts carry copies)');
  for (const w of ['a', 'the', 'I', 'you', 'is', 'and', 'of', 'in', 'to', 'my', 'we', 'it', 'not']) assert.ok(t.includes(w), w);
  for (const s of SUFFIXES) assert.ok(t.includes(s), `missing suffix ${s}`);
  const the = fillerWords.find((w) => w.text === 'the');
  assert.ok(the.count >= 2);
});

test('defaultWords is baseWords then fillerWords, with unique ids', () => {
  assert.deepEqual(defaultWords, [...baseWords, ...fillerWords]);
  const ids = normalizeWords(defaultWords).map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('a host list plus fillerWords: shared words just add copies', () => {
  const tiles = normalizeWords([{ text: 'the', count: 2 }, 'street', ...fillerWords]);
  const theIds = tiles.filter((t) => t.text === 'the').map((t) => t.id);
  assert.deepEqual(theIds, ['the-1', 'the-2', 'the-3', 'the-4', 'the-5']);
});

test('cleanMagnets drops unknown ids and duplicates, clamps positions', () => {
  const ids = new Set(['a-1', 'b-1']);
  const out = cleanMagnets(
    [{ id: 'a-1', x: 0.5, y: 2 }, { id: 'gone-1', x: 0, y: 0 }, { id: 'a-1', x: 0, y: 0 }, { id: 'b-1', x: NaN, y: 0 }],
    ids,
  );
  assert.deepEqual(out, [{ id: 'a-1', x: 0.5, y: 1 }]);
  assert.deepEqual(cleanMagnets(null, ids), []);
});


test('extraFillerWords: the ten extras, one copy each', () => {
  assert.deepEqual(extraFillerWords, ['the', 'a', 'I', 'and', 'you', 'is', 'of', 'to', 'in', 'my']);
});

test('poemWords: off by default; addFillers appends the extras with the next ids', () => {
  const host = [{ text: 'the', count: 2 }, 'street'];
  assert.equal(poemWords(host), host);
  assert.equal(poemWords(host, { addFillers: false }), host);
  const tiles = normalizeWords(poemWords(host, { addFillers: true }));
  assert.equal(tiles.length, 3 + 10);
  assert.deepEqual(tiles.filter((t) => t.text === 'the').map((t) => t.id), ['the-1', 'the-2', 'the-3']);
  assert.ok(tiles.some((t) => t.id === 'my-1') && tiles.some((t) => t.id === 'I-1'));
  assert.deepEqual(host, [{ text: 'the', count: 2 }, 'street'], 'host list unchanged');
});
