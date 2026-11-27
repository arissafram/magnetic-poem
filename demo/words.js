// Demo word list: the site's Knicks passage (see SPEC.md appendix) plus the filler words.
import { fillerWords } from '../src/words.js';

const knicksWords = [
  { text: 'neighbors', count: 2 }, { text: 'the', count: 2 },
  'invited', 'over', 'strangers', 'high', 'fived', 'one', 'another', 'in',
  'street', 'subway', 'conductors', 'sang', 'their', 'announcements', 'and',
  'bus', 'drivers', 'danced', 'behind', 'wheel',
];

export const words = [...knicksWords, ...fillerWords];
