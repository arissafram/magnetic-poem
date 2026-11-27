// Package entry: the React component and the word helpers.
// The CSS is extracted to dist/magnetic-poem.css (import 'magnetic-poem/styles').
import './style.css';
export { MagneticPoem, tileTilt, default } from './react.js';
export { defaultWords, baseWords, fillerWords, extraFillerWords, poemWords, normalizeWords, SUFFIXES } from './words.js';
export { shuffle } from './layout.js';
