// Word lists and the helpers shared by the client and the server. No React, no DOM.

/** Texts that are treated as suffix tiles when a word entry doesn't say. */
export const SUFFIXES = ['s', 'es', 'ed', 'd', 'ing', 'ly', 'er', 'r', 'y', 'e'];

/**
 * Turn a word list into tiles. Each copy of a word gets the id `<text>-<n>` (bird-1, bird-2, …),
 * so reordering the list keeps saved poems valid. Repeated entries for the same text keep counting
 * up instead of colliding.
 */
export function normalizeWords(words) {
  if (!Array.isArray(words)) throw new TypeError('words must be an array');
  const tiles = [];
  const seen = new Map();
  for (const entry of words) {
    const isString = typeof entry === 'string';
    const text = isString ? entry : entry?.text;
    if (typeof text !== 'string' || text.trim() === '') throw new TypeError(`invalid word entry: ${JSON.stringify(entry)}`);
    const word = lowerCase(text.trim());
    const count = isString || entry.count == null ? 1 : entry.count;
    if (!Number.isInteger(count) || count < 1) throw new TypeError(`invalid count for "${word}": ${count}`);
    const suffix = !isString && typeof entry.suffix === 'boolean' ? entry.suffix : SUFFIXES.includes(word);
    let n = seen.get(word) ?? 0;
    for (let i = 0; i < count; i++) {
      n += 1;
      tiles.push({ id: `${word}-${n}`, text: word, suffix });
    }
    seen.set(word, n);
  }
  return tiles;
}

/**
 * Little connecting words that are always on the board, whatever list the host passes, so any
 * set of words can be joined into sentences.
 */
export const fillerWords = ['a', 'is', 'are', 'was', 'of', 'to', 'with', 'I', 'we', 's'];

/** The tiles on the board: the host's words followed by the filler words. */
export const boardTiles = (words) => normalizeWords([...words, ...fillerWords]);

/** Lowercase a word, except the pronoun I (and I'm, I'd, I'll, I've). */
export const lowerCase = (word) => (/^I($|['’])/.test(word) ? 'I' + word.slice(1).toLowerCase() : word.toLowerCase());

/** An empty poem. */
export const emptyPoem = () => ({ version: 0, magnets: [] });

/**
 * Keep only magnets whose id is a known tile, drop duplicates (first wins) and clamp positions to
 * 0–1. Used on load so tiles removed from the word list disappear silently.
 */
export function cleanMagnets(magnets, tileIds) {
  const out = [];
  const seen = new Set();
  if (!Array.isArray(magnets)) return out;
  for (const m of magnets) {
    if (!m || typeof m.id !== 'string' || !tileIds.has(m.id) || seen.has(m.id)) continue;
    if (!Number.isFinite(m.x) || !Number.isFinite(m.y)) continue;
    seen.add(m.id);
    out.push({ id: m.id, x: clamp01(m.x), y: clamp01(m.y) });
  }
  return out;
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));

// An original general-purpose list: about 150 words plus suffix tiles. Common little words come
// in multiples so a poem can use them more than once.
export const defaultWords = [
  { text: 'the', count: 3 }, { text: 'a', count: 2 }, { text: 'and', count: 2 }, { text: 'I', count: 2 },
  { text: 'of', count: 2 }, { text: 'to', count: 2 }, { text: 'in', count: 2 }, { text: 'is', count: 2 },
  { text: 'you', count: 2 }, { text: 'my', count: 2 },
  { text: 's', count: 3 }, { text: 'ing', count: 2 }, { text: 'ed', count: 2 }, { text: 'ly', count: 2 },
  'es', 'd', 'er', 'r', 'y', 'e',
  // little words
  'an', 'or', 'but', 'if', 'as', 'on', 'at', 'by', 'for', 'with', 'from', 'into', 'over', 'under',
  'through', 'without', 'me', 'your', 'we', 'us', 'our', 'they', 'he', 'she', 'it', 'his', 'her',
  'their', 'this', 'that', 'what', 'who', 'when', 'where', 'why', 'how', 'not', 'no', 'yes', 'so',
  'than', 'like', 'still', 'again', 'here', 'there', 'now', 'then', 'always', 'never', 'only', 'almost',
  // verbs
  'am', 'are', 'was', 'be', 'have', 'can', 'will', 'must', 'let', 'go', 'come', 'make', 'give',
  'take', 'want', 'know', 'dream', 'sleep', 'wake', 'sing', 'dance', 'run', 'fall', 'rise', 'drift',
  'burn', 'grow', 'break', 'hold', 'kiss', 'whisper', 'remember', 'forget', 'wish', 'wait', 'stay',
  'find', 'lose', 'shine',
  // nouns
  'heart', 'sky', 'sea', 'moon', 'sun', 'star', 'rain', 'storm', 'wind', 'fire', 'light', 'shadow',
  'night', 'morning', 'summer', 'winter', 'river', 'stone', 'garden', 'rose', 'leaf', 'road', 'home',
  'window', 'door', 'song', 'voice', 'word', 'time', 'day', 'life', 'world', 'hand', 'eye', 'mouth',
  'skin', 'bone', 'honey', 'salt', 'water', 'smoke', 'mirror', 'ghost', 'coffee', 'city', 'secret',
  // describing words
  'blue', 'red', 'green', 'golden', 'silver', 'soft', 'wild', 'sweet', 'bitter', 'quiet', 'loud',
  'slow', 'deep', 'tender', 'cold', 'warm', 'bright', 'dark', 'lonely', 'broken', 'strange', 'old',
  'new', 'small', 'endless', 'very',
];
