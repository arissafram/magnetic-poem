import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeWords, defaultWords, cleanMagnets, SUFFIXES, boardTiles, fillerWords } from '../src/words.js';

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

test('default list: about 150 words plus every suffix, unique ids', () => {
  const tiles = normalizeWords(defaultWords);
  const ids = tiles.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  const texts = new Set(tiles.map((t) => t.text));
  for (const s of SUFFIXES) assert.ok(texts.has(s), `missing suffix ${s}`);
  const words = [...texts].filter((t) => !SUFFIXES.includes(t));
  assert.ok(words.length >= 140 && words.length <= 200, `word count ${words.length}`);
  // each text appears once as an entry (counts carry the copies)
  const entryTexts = defaultWords.map((w) => (typeof w === 'string' ? w : w.text));
  assert.equal(new Set(entryTexts).size, entryTexts.length);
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

test('boardTiles adds the ten filler words after the host list', () => {
  assert.equal(fillerWords.length, 10);
  const tiles = boardTiles(['the', 'a']);
  assert.deepEqual(tiles.slice(0, 2).map((t) => t.id), ['the-1', 'a-1']);
  assert.equal(tiles.length, 12);
  assert.ok(tiles.some((t) => t.id === 'a-2'), 'a filler copy of a word the host also has counts up');
});
