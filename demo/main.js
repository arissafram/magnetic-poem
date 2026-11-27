// Dev page: the component talks to a fake /api/poem that runs the real server handler in memory.
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MagneticPoem, defaultWords, normalizeWords } from '../src/index.js';
import { handlePoemRequest, memoryStorage } from '../src/server.js';

const storage = memoryStorage({
  version: 1,
  magnets: [
    { id: 'the-1', x: 0.08, y: 0.1 },
    { id: 'quiet-1', x: 0.2, y: 0.1 },
    { id: 'river-1', x: 0.36, y: 0.11 },
    { id: 'remember-1', x: 0.1, y: 0.22 },
    { id: 's-1', x: 0.31, y: 0.22 },
    { id: 'my-1', x: 0.12, y: 0.34 },
    { id: 'name-1', x: 0.2, y: 0.34 }, // not in the list: dropped on load
  ],
});

const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.href);
  if (url.pathname !== '/api/poem') return realFetch(input, init);
  await new Promise((r) => setTimeout(r, 250)); // feel like a network
  const res = await handlePoemRequest(new Request(url, init), { words: defaultWords, storage });
  showStored();
  return res;
};

const stored = document.getElementById('stored');
async function showStored() {
  const s = await storage.get();
  stored.textContent = `Stored: version ${s?.version ?? 0}, ${s?.magnets.length ?? 0} magnets`;
}
showStored();

// Another visitor saves a random three-word poem behind this page's back.
document.getElementById('other').addEventListener('click', async () => {
  const s = (await storage.get()) ?? { version: 0, magnets: [] };
  const tiles = normalizeWords(defaultWords);
  const pick = () => tiles[Math.floor(Math.random() * tiles.length)].id;
  const ids = [...new Set([pick(), pick(), pick()])];
  const magnets = ids.map((id, i) => ({ id, x: 0.3 + i * 0.12, y: 0.5 }));
  await storage.put({ version: s.version + 1, magnets }, s.version);
  showStored();
});

createRoot(document.getElementById('app')).render(createElement(MagneticPoem, { endpoint: '/api/poem' }));
