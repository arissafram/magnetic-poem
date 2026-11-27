// Home positions: where each word sits on the board until someone moves it. Pure, no DOM.

/** FNV-1a hash of a string, as an unsigned 32-bit number. */
export function hashString(s) {
  let hash = 2166136261;
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// Scramble a hash so ids that differ only in their last character (bird-1, bird-2) land far apart.
const mix = (h) => {
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

/** A shuffled copy of an array (Fisher–Yates). The input is not changed. */
export function shuffle(items) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * The order tiles start in. A function gets a copy of the tiles and returns them in display
 * order; anything it drops or repeats is fixed up (unknown and repeated tiles are ignored, missing
 * ones go at the end). Otherwise the list order is kept (`true` is handled by homeLayout).
 */
export function orderTiles(tiles, order) {
  if (typeof order !== 'function') return tiles;
  const byId = new Map(tiles.map((t) => [t.id, t]));
  const seen = new Set();
  const out = [];
  for (const t of order(tiles.slice()) ?? []) {
    if (t && byId.has(t.id) && !seen.has(t.id)) {
      seen.add(t.id);
      out.push(byId.get(t.id));
    }
  }
  for (const t of tiles) if (!seen.has(t.id)) out.push(t);
  return out;
}

const MARGIN = 0.025; // board fraction kept clear on every side
const GAP_X = 0.012; // minimum gap between tiles in a row (fraction of board width)
const GAP_Y = 0.01; // minimum gap between rows (fraction of board height)
const FILL = 0.78; // rows of words may take up at most this share of the board height, leaving room to work

/**
 * Lay tiles out in close rows from the top-left, like a block of magnets on a fridge.
 *
 * sizes: Map id → { w, h } as fractions of the board width / height at scale 1.
 * Returns { scale, positions: Map id → { x, y } } where scale (≤ 1) is how much the tiles must
 * shrink so they all fit. Tiles appear in the Map's order (the word list's order), reading left to
 * right, top to bottom. With { shuffle: true } they are mixed by id hash instead: the same on
 * every load, and independent of the list's order.
 */
export function homeLayout(sizes, { shuffle = false } = {}) {
  let ids = [...sizes.keys()];
  if (shuffle) {
    const key = new Map(ids.map((id) => [id, mix(hashString(id))]));
    ids = ids.sort((a, b) => key.get(a) - key.get(b) || (a < b ? -1 : 1));
  }
  const usableW = 1 - 2 * MARGIN;
  const usableH = 1 - 2 * MARGIN;

  const pack = (scale) => {
    const rows = [];
    let row = [];
    let used = 0;
    for (const id of ids) {
      const w = sizes.get(id).w * scale;
      const need = row.length ? used + GAP_X + w : w;
      if (row.length && need > usableW) {
        rows.push({ ids: row, used });
        row = [];
        used = w;
      } else {
        used = need;
      }
      row.push(id);
    }
    if (row.length) rows.push({ ids: row, used });
    return rows;
  };

  const rowH = Math.max(0, ...[...sizes.values()].map((s) => s.h));
  let scale = 1;
  let rows = pack(scale);
  while (scale > 0.2 && rows.length * rowH * scale + (rows.length - 1) * GAP_Y > usableH * FILL) {
    scale *= 0.97;
    rows = pack(scale);
  }

  // Rows sit close together like lines of text, left-aligned from the top-left corner, with a
  // little jitter so they don't look typeset.
  const positions = new Map();
  const h = rowH * scale;
  rows.forEach((r, i) => {
    const y0 = MARGIN + i * (h + GAP_Y);
    let x = MARGIN;
    r.ids.forEach((id) => {
      const hash = hashString(id);
      const w = sizes.get(id).w * scale;
      const jx = (((hash & 0xff) / 255) - 0.5) * GAP_X * 0.5;
      const jy = ((((hash >>> 8) & 0xff) / 255) - 0.5) * GAP_Y * 0.8;
      positions.set(id, {
        x: Math.min(Math.max(0, x + jx), Math.max(0, 1 - w)),
        y: Math.min(Math.max(0, y0 + jy), Math.max(0, 1 - h)),
      });
      x += w + GAP_X;
    });
  });
  return { scale, positions };
}
