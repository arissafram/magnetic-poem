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

const MARGIN = 0.025; // board fraction kept clear on every side
const GAP_X = 0.012; // minimum gap between tiles in a row (fraction of board width)
const GAP_Y = 0.01; // minimum gap between rows (fraction of board height)
const FILL = 0.78; // rows of words may take up at most this share of the board height, leaving room to work

/**
 * Lay tiles out in rows across the whole board, like magnets on a fridge.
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

  const positions = new Map();
  const h = rowH * scale;
  const spareY = Math.max(0, usableH - rows.length * h);
  const stepY = h + spareY / Math.max(1, rows.length);
  rows.forEach((r, i) => {
    const y0 = MARGIN + spareY / Math.max(1, rows.length) / 2 + i * stepY;
    const widths = r.ids.map((id) => sizes.get(id).w * scale);
    const spareX = usableW - widths.reduce((a, b) => a + b, 0);
    // Spread a row across the board; a short last row keeps a normal gap and is centred.
    const last = i === rows.length - 1 && r.used < usableW * 0.75;
    const gap = r.ids.length > 1 && !last ? spareX / (r.ids.length - 1) : GAP_X * 2;
    let x = last ? MARGIN + (usableW - (widths.reduce((a, b) => a + b, 0) + gap * (r.ids.length - 1))) / 2 : MARGIN;
    if (r.ids.length === 1 && !last) x = MARGIN + spareX / 2;
    r.ids.forEach((id, j) => {
      const hash = hashString(id);
      const jx = (((hash & 0xff) / 255) - 0.5) * Math.min(gap, GAP_X * 2) * 0.6;
      const jy = ((((hash >>> 8) & 0xff) / 255) - 0.5) * (stepY - h) * 0.6;
      const w = widths[j];
      positions.set(id, {
        x: Math.min(Math.max(0, x + jx), Math.max(0, 1 - w)),
        y: Math.min(Math.max(0, y0 + jy), Math.max(0, 1 - h)),
      });
      x += w + gap;
    });
  });
  return { scale, positions };
}
