/** A word in a list: a plain string, or an object with a count and/or an explicit suffix flag. */
export type WordInput = string | { text: string; count?: number; suffix?: boolean };

export interface Tile {
  /** `<text>-<n>`, e.g. `bird-1`, `bird-2`. Stable when the list is reordered. */
  id: string;
  text: string;
  /** Suffix tiles (s, es, ed, d, ing, ly, er, r, y, e by default) get tighter padding. */
  suffix: boolean;
}

export interface PlacedMagnet {
  id: string;
  /** Left edge as a fraction (0–1) of the board width. */
  x: number;
  /** Top edge as a fraction (0–1) of the board height. */
  y: number;
}

export interface PoemState {
  version: number;
  /** In stacking order: later magnets sit on top. */
  magnets: PlacedMagnet[];
}

export interface SaveRequest {
  baseVersion: number;
  magnets: PlacedMagnet[];
}

export type SaveResult = { ok: true; state: PoemState } | { ok: false; current: PoemState };

/** Texts that default to suffix tiles. */
export const SUFFIXES: string[];
/** Words are lowercased except I (and I'm, I'd, I'll, I've). */
export function normalizeWords(words: WordInput[]): Tile[];
/** baseWords followed by fillerWords. */
export const defaultWords: WordInput[];
/** About 100 everyday nouns, verbs and describing words. */
export const baseWords: WordInput[];
/** Articles, pronouns, prepositions, conjunctions, helpers and suffix tiles. Use `[...myWords, ...fillerWords]`. */
export const fillerWords: WordInput[];
/** Ten extra filler tiles added by the `addFillers` option: the, a, I, and, you, is, of, to, in, my. */
export const extraFillerWords: string[];
/** The list actually used: words, plus extraFillerWords when addFillers is on. Shared by client and server. */
export function poemWords(words: WordInput[], options?: { addFillers?: boolean }): WordInput[];
