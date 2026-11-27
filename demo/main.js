// Demo page (npm run dev, and the GitHub Pages build): the component talks to a fake /api/poem
// that runs the real server handler in the browser. The "stored" poem lives in this browser's
// localStorage, so a saved poem survives a reload (falling back to memory if storage is blocked).
import { StrictMode, createElement, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MagneticPoem, normalizeWords, shuffle } from '../src/index.js';
// Imported directly too: package.json's "sideEffects" lets a production build skip
// src/index.js's own CSS import, so the Pages build would come out unstyled.
import '../src/style.css';
import { handlePoemRequest, memoryStorage } from '../src/server.js';
import { words } from './words.js';

const STORAGE_KEY = 'magnetic-poem-demo';
const browserStorage = () => {
  const fallback = memoryStorage();
  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY));
    } catch {
      return undefined; // blocked
    }
  };
  return {
    async get() {
      const s = read();
      return s === undefined ? fallback.get() : s;
    },
    async put(state, expectedVersion) {
      const s = read();
      if (s === undefined) return fallback.put(state, expectedVersion);
      if ((s?.version ?? 0) !== expectedVersion) return false;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        return true;
      } catch {
        return fallback.put(state, expectedVersion);
      }
    },
  };
};
const storage = browserStorage();

const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.href);
  if (url.pathname !== '/api/poem') return realFetch(input, init);
  await new Promise((r) => setTimeout(r, 250)); // feel like a network
  const res = await handlePoemRequest(new Request(url, init), { words, storage, addFillers: window.demoAddFillers });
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

// The host draws its own Save button and messages; the component does the saving.
function Demo() {
  const poem = useRef(null);
  const [info, setInfo] = useState({ status: 'loading', canSave: false });
  const [look, setLook] = useState({ magnetSize: 1, magnetColor: '#ffffff', textColor: '#111111', fontFamily: '', boardColor: '', order: 'random', addFillers: false });
  const set = (k) => (e) =>
    setLook((l) => ({ ...l, [k]: k === 'magnetSize' ? Number(e.target.value) : k === 'addFillers' ? e.target.checked : e.target.value }));
  window.demoAddFillers = look.addFillers; // the fake server uses the same option as the board
  const field = (label, input) => createElement('label', null, label, ' ', input);
  const message = {
    loading: 'Loading…',
    'load-error': 'Couldn’t load the poem.',
    saving: 'Saving…',
    'save-error': 'Couldn’t save. Try again.',
  }[info.status];
  return createElement(
    'div',
    null,
    createElement(
      'div',
      { className: 'demo-look' },
      field('Size', createElement('input', { type: 'range', min: 0.5, max: 2, step: 0.1, value: look.magnetSize, onChange: set('magnetSize') })),
      field('Magnet', createElement('input', { type: 'color', value: look.magnetColor, onChange: set('magnetColor') })),
      field('Text', createElement('input', { type: 'color', value: look.textColor, onChange: set('textColor') })),
      field('Board', createElement('input', { type: 'color', value: look.boardColor || '#faf9f6', onChange: set('boardColor') })),
      field('Extra fillers', createElement('input', { type: 'checkbox', checked: look.addFillers, onChange: set('addFillers') })),
      field(
        'Order',
        createElement(
          'select',
          { value: look.order, onChange: set('order') },
          createElement('option', { value: 'list' }, 'list order'),
          createElement('option', { value: 'random' }, 'shuffle (new each load)'),
          createElement('option', { value: 'fixed' }, 'shuffle={true} (fixed mix)'),
        ),
      ),
      field(
        'Font',
        createElement(
          'select',
          { value: look.fontFamily, onChange: set('fontFamily') },
          createElement('option', { value: '' }, 'default serif'),
          createElement('option', { value: 'Georgia, serif' }, 'Georgia'),
          createElement('option', { value: "'Courier New', monospace" }, 'Courier New'),
          createElement('option', { value: 'system-ui, sans-serif' }, 'system sans'),
          createElement('option', { value: "'Comic Sans MS', cursive" }, 'Comic Sans'),
        ),
      ),
    ),
    createElement(MagneticPoem, {
      ref: poem,
      words,
      shuffle: { list: undefined, random: shuffle, fixed: true }[look.order],
      endpoint: '/api/poem',
      onStatusChange: setInfo,
      addFillers: look.addFillers,
      magnetSize: look.magnetSize,
      magnetColor: look.magnetColor,
      textColor: look.textColor,
      fontFamily: look.fontFamily || undefined,
      boardColor: look.boardColor || undefined,
    }),
    createElement(
      'div',
      { className: 'demo-controls' },
      createElement('button', { type: 'button', disabled: !info.canSave, onClick: () => poem.current.save() }, 'Save'),
      info.status === 'conflict'
        ? createElement('span', null, 'Someone saved a new poem — ', createElement('button', { type: 'button', className: 'link', onClick: () => poem.current.loadLatest() }, 'Load latest'))
        : message && createElement('span', null, message),
    ),
  );
}

// StrictMode on purpose: it mounts, unmounts and remounts in dev, like the site does.
createRoot(document.getElementById('app')).render(createElement(StrictMode, null, createElement(Demo)));
