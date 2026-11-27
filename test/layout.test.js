import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeLayout } from '../src/layout.js';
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

test('layout does not depend on list order', () => {
  const tiles = normalizeWords(defaultWords);
  const a = homeLayout(sizes(tiles));
  const b = homeLayout(sizes([...tiles].reverse()));
  assert.deepEqual([...a.positions].sort(), [...b.positions].sort());
});

test('a short list keeps full-size tiles', () => {
  assert.equal(homeLayout(sizes(normalizeWords(['a', 'bird', 'sky']))).scale, 1);
});
