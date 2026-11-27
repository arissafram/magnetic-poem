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

// The default list: about 100 everyday, evocative base words plus the filler words that join
// them into sentences. Written for this package, not taken from any commercial kit.

/** About 100 nouns, verbs and describing words: the words a poem is made of. */
export const baseWords = [
  // nouns
  'moon', 'sun', 'star', 'sky', 'sea', 'rain', 'storm', 'wind', 'fire', 'river', 'stone', 'garden',
  'rose', 'leaf', 'tree', 'night', 'morning', 'summer', 'winter', 'shadow', 'light', 'heart',
  'dream', 'song', 'voice', 'hand', 'eye', 'mouth', 'skin', 'bone', 'honey', 'salt', 'smoke',
  'mirror', 'ghost', 'window', 'door', 'road', 'home', 'city', 'coffee', 'kiss', 'secret', 'world',
  'time', 'day', 'life',
  // verbs
  'whisper', 'run', 'burn', 'dance', 'sing', 'fall', 'rise', 'drift', 'grow', 'break', 'hold',
  'touch', 'remember', 'forget', 'wish', 'wait', 'wake', 'sleep', 'find', 'lose', 'shine', 'love',
  'want', 'need', 'know', 'go', 'come', 'make', 'give', 'take', 'see', 'feel',
  // describing words
  'blue', 'red', 'green', 'golden', 'silver', 'soft', 'wild', 'sweet', 'bitter', 'quiet', 'loud',
  'slow', 'deep', 'tender', 'cold', 'warm', 'bright', 'dark', 'lonely', 'broken', 'strange', 'old',
  'new', 'small', 'endless', 'sad', 'happy',
];

/**
 * Articles, pronouns, prepositions, conjunctions and helpers, with extra copies of the most
 * common ones, plus the suffix tiles. Add them to any list: `[...myWords, ...fillerWords]`.
 */
export const fillerWords = [
  { text: 'the', count: 3 }, { text: 'a', count: 2 }, { text: 'I', count: 2 }, { text: 'and', count: 2 },
  { text: 'you', count: 2 }, { text: 'is', count: 2 }, { text: 'of', count: 2 }, { text: 'to', count: 2 },
  { text: 'in', count: 2 }, { text: 'my', count: 2 },
  'an', 'we', 'it', 'not', 'me', 'your', 'our', 'us', 'he', 'she', 'they', 'his', 'her', 'their',
  'this', 'that', 'what', 'who', 'when', 'where', 'why', 'how', 'are', 'was', 'were', 'be', 'am',
  'have', 'has', 'can', 'will', 'do', 'on', 'at', 'by', 'for', 'with', 'from', 'into', 'over',
  'under', 'through', 'like', 'but', 'or', 'if', 'so', 'as', 'than', 'no', 'all', 'here', 'there',
  'now', 'then', 'still', 'again', 'always', 'never', 'only', 'very', 'too',
  // suffixes
  { text: 's', count: 3 }, { text: 'ing', count: 2 }, { text: 'ed', count: 2 }, { text: 'ly', count: 2 },
  'es', 'd', 'er', 'r', 'y', 'e',
];

/**
 * Ten common filler tiles, one copy each, that the `addFillers` option adds on top of any list.
 * Separate from the full fillerWords list above.
 */
export const extraFillerWords = ['the', 'a', 'I', 'and', 'you', 'is', 'of', 'to', 'in', 'my'];

/**
 * The word list actually used, shared by the component and the server so they always agree:
 * the host's words, plus extraFillerWords when addFillers is on. The extras are appended before
 * normalizeWords, so a word the host already has gets the next id (the host's 'the' is the-1, the
 * extra one the-2).
 */
export const poemWords = (words, { addFillers = false } = {}) => (addFillers ? [...words, ...extraFillerWords] : words);

/** The component's default: baseWords followed by fillerWords. */
export const defaultWords = [...baseWords, ...fillerWords];
