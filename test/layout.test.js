import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeLayout, shuffle, orderTiles } from '../src/layout.js';
import { normalizeWords, defaultWords } from '../src/words.js';

// Rough tile sizes at scale 1 on a 4:3 board: width grows with the text.
const sizes = (tiles) => new Map(tiles.map((t) => [t.id, { w: 0.02 + t.text.length * 0.016, h: 0.055 }]));

test('every tile gets a home inside the board', () => {
  const s = sizes(normalizeWords(defaultWords));
  const { scale, positions } = homeLayout(s);
  assert.equal(positions.size, s.size);
  assert.ok(scale > 0 && scale <= 1);
  for (const [id, p] of positions) {
    const { w, h } = s.get(id);
    assert.ok(p.x >= 0 && p.x + w * scale <= 1 + 1e-9, `${id} x`);
    assert.ok(p.y >= 0 && p.y + h * scale <= 1 + 1e-9, `${id} y`);
  }
});

test('tiles appear in list order: left to right, then down', () => {
  const tiles = normalizeWords(defaultWords);
  const { positions } = homeLayout(sizes(tiles));
  const p = tiles.map((t) => positions.get(t.id));
  for (let i = 1; i < p.length; i++) {
    const sameRow = Math.abs(p[i].y - p[i - 1].y) < 0.02;
    assert.ok(sameRow ? p[i].x > p[i - 1].x : p[i].y > p[i - 1].y, `tile ${i} follows tile ${i - 1}`);
  }
});

test('shuffled layout does not depend on list order', () => {
  const tiles = normalizeWords(defaultWords);
  const a = homeLayout(sizes(tiles), { shuffle: true });
  const b = homeLayout(sizes([...tiles].reverse()), { shuffle: true });
  assert.deepEqual([...a.positions].sort(), [...b.positions].sort());
});

test('a short list keeps full-size tiles', () => {
  assert.equal(homeLayout(sizes(normalizeWords(['a', 'bird', 'sky']))).scale, 1);
});

test('shuffle keeps every tile and does not change its input', () => {
  const tiles = normalizeWords(defaultWords);
  const before = tiles.map((t) => t.id);
  const out = shuffle(tiles);
  assert.notEqual(out, tiles);
  assert.deepEqual(tiles.map((t) => t.id), before, 'input unchanged');
  assert.deepEqual(out.map((t) => t.id).sort(), [...before].sort(), 'same tiles');
  const orders = new Set(Array.from({ length: 5 }, () => shuffle(tiles).map((t) => t.id).join()));
  assert.ok(orders.size > 1, 'actually shuffles');
});

test('orderTiles respects a custom order function', () => {
  const tiles = normalizeWords(['b', 'a', 'c']);
  const alpha = (ts) => ts.sort((x, y) => x.text.localeCompare(y.text));
  assert.deepEqual(orderTiles(tiles, alpha).map((t) => t.id), ['a-1', 'b-1', 'c-1']);
  assert.deepEqual(tiles.map((t) => t.id), ['b-1', 'a-1', 'c-1'], 'the function gets a copy');
});

test('orderTiles: no function keeps list order; bad output is fixed up', () => {
  const tiles = normalizeWords(['b', 'a', 'c']);
  assert.equal(orderTiles(tiles, undefined), tiles);
  assert.equal(orderTiles(tiles, true), tiles);
  const messy = (ts) => [ts[2], ts[2], { id: 'zzz-1' }];
  assert.deepEqual(orderTiles(tiles, messy).map((t) => t.id), ['c-1', 'b-1', 'a-1']);
});

test('homeLayout follows the given order', () => {
  const tiles = orderTiles(normalizeWords(['b', 'a', 'c']), (ts) => ts.reverse());
  const { positions } = homeLayout(sizes(tiles));
  const xs = tiles.map((t) => positions.get(t.id).x);
  assert.ok(xs[0] < xs[1] && xs[1] < xs[2], 'c, a, b left to right');
});
