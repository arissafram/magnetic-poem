// Dev page: the component talks to a fake /api/poem that runs the real server handler in memory.
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MagneticPoem, normalizeWords } from '../src/index.js';
import { handlePoemRequest, memoryStorage } from '../src/server.js';
import { words } from './words.js';

const storage = memoryStorage();

const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.href);
  if (url.pathname !== '/api/poem') return realFetch(input, init);
  await new Promise((r) => setTimeout(r, 250)); // feel like a network
  const res = await handlePoemRequest(new Request(url, init), { words, storage });
  return res;
};

// To see the conflict message: move a word, run `demoOtherVisitorSaves()` in the console, then Save.
window.demoOtherVisitorSaves = async () => {
  const s = (await storage.get()) ?? { version: 0, magnets: [] };
  const tiles = normalizeWords(words);
  const pick = () => tiles[Math.floor(Math.random() * tiles.length)].id;
  const ids = [...new Set([pick(), pick(), pick()])];
  await storage.put({ version: s.version + 1, magnets: ids.map((id, i) => ({ id, x: 0.3 + i * 0.12, y: 0.5 })) }, s.version);
};

createRoot(document.getElementById('app')).render(createElement(MagneticPoem, { words, endpoint: '/api/poem' }));
