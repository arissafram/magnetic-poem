// The <MagneticPoem> React component. Written without JSX so it needs no compile step.
import { createElement as h, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeWords, cleanMagnets, defaultWords } from './words.js';

const DRAG_THRESHOLD = 4; // px of movement before a press becomes a drag
const NUDGE = 0.01;
const NUDGE_BIG = 0.05;

/** A fixed tilt from −3° to 3° derived from the tile id, so it is the same on every load. */
export function tileTilt(id) {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 601) / 100 - 3;
}

const round4 = (v) => Math.round(v * 10000) / 10000;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const sameMagnets = (a, b) =>
  a.length === b.length && a.every((m, i) => m.id === b[i].id && m.x === b[i].x && m.y === b[i].y);

function endpointApi(endpoint) {
  return {
    async load() {
      const res = await fetch(endpoint, { cache: 'no-store', headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error(`GET ${endpoint} failed: ${res.status}`);
      return res.json();
    },
    async save(next) {
      const res = await fetch(endpoint, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(next),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 200) return { ok: true, state: data };
      if (res.status === 409) return { ok: false, current: data.current };
      throw new Error(data.error || `PUT ${endpoint} failed: ${res.status}`);
    },
  };
}

export function MagneticPoem({ words = defaultWords, endpoint, load, save, className, style }) {
  const tiles = useMemo(() => normalizeWords(words), [words]);
  const tileById = useMemo(() => new Map(tiles.map((t) => [t.id, t])), [tiles]);
  const sortedTiles = useMemo(
    () =>
      [...tiles].sort(
        (a, b) =>
          a.text.localeCompare(b.text, undefined, { sensitivity: 'base' }) ||
          (a.text < b.text ? -1 : a.text > b.text ? 1 : 0) ||
          a.id.localeCompare(b.id, undefined, { numeric: true }),
      ),
    [tiles],
  );

  const [base, setBase] = useState(null); // last loaded or saved PoemState
  const [magnets, setMagnets] = useState([]);
  const [status, setStatus] = useState('loading'); // loading | load-error | idle | saving | saved | save-error | conflict
  const [conflict, setConflict] = useState(null);
  const [drag, setDrag] = useState(null); // { id, left, top } while dragging, root-relative px

  const rootRef = useRef(null);
  const boardRef = useRef(null);
  const trayRef = useRef(null);
  const dragRef = useRef(null);
  const focusRef = useRef(null);
  const latest = useRef({});
  latest.current = { tileById, status, api: endpoint ? endpointApi(endpoint) : { load, save } };

  const clean = (state) => ({
    version: Number.isInteger(state?.version) ? state.version : 0,
    magnets: cleanMagnets(state?.magnets, latest.current.tileById),
  });
  const apply = (state, nextStatus = 'idle') => {
    const s = clean(state);
    setBase(s);
    setMagnets(s.magnets);
    setConflict(null);
    setStatus(nextStatus);
  };

  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);

  const doLoad = async () => {
    setStatus('loading');
    try {
      const state = await latest.current.api.load();
      if (alive.current) apply(state);
    } catch (err) {
      console.error('magnetic-poem: load failed', err);
      if (alive.current) setStatus('load-error');
    }
  };
  useEffect(() => {
    doLoad();
    // reload only when the endpoint changes; load/save callbacks are read from a ref
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endpoint]);

  // Drop magnets that are no longer in the word list if the list changes.
  useEffect(() => {
    setMagnets((prev) => cleanMagnets(prev, tileById));
  }, [tileById]);

  const doSave = async () => {
    if (!base) return;
    setStatus('saving');
    try {
      const res = await latest.current.api.save({ baseVersion: base.version, magnets });
      if (!alive.current) return;
      if (res.ok) {
        setBase(clean(res.state));
        setStatus('saved');
      } else {
        setConflict(clean(res.current));
        setStatus('conflict');
      }
    } catch (err) {
      console.error('magnetic-poem: save failed', err);
      if (alive.current) setStatus('save-error');
    }
  };

  const undo = () => {
    if (!base) return;
    setMagnets(base.magnets);
    if (status === 'save-error') setStatus('idle');
  };

  // Largest x / y a tile can have and still fit on the board.
  const limits = (w, hgt) => {
    const board = boardRef.current.getBoundingClientRect();
    return { maxX: Math.max(0, 1 - w / board.width), maxY: Math.max(0, 1 - hgt / board.height), board };
  };

  const place = (id, x, y) => setMagnets((prev) => [...prev.filter((m) => m.id !== id), { id, x: round4(x), y: round4(y) }]);
  const remove = (id) => setMagnets((prev) => prev.filter((m) => m.id !== id));

  // Pointer dragging and event isolation, with native listeners so the component can stop events
  // from reaching the host (e.g. a swipeable carousel) without hiding them from React.
  useEffect(() => {
    const root = rootRef.current;
    const stop = (e) => e.stopPropagation();

    const onDown = (e) => {
      e.stopPropagation();
      if (dragRef.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const el = e.target.closest?.('[data-mp-tile]');
      if (!el || !root.contains(el)) return;
      const st = latest.current.status;
      if (st === 'loading' || st === 'load-error') return;
      const r = el.getBoundingClientRect();
      const w = el.offsetWidth;
      const hgt = el.offsetHeight;
      const left = r.left + r.width / 2 - w / 2; // unrotated top-left, client px
      const top = r.top + r.height / 2 - hgt / 2;
      dragRef.current = {
        id: el.dataset.mpTile, pointerId: e.pointerId, w, h: hgt,
        offX: e.clientX - left, offY: e.clientY - top, startX: e.clientX, startY: e.clientY, moved: false,
      };
      if (e.pointerType === 'mouse') e.preventDefault(); // no text selection
    };

    const position = (e) => {
      const d = dragRef.current;
      const rr = root.getBoundingClientRect();
      return { left: e.clientX - d.offX - rr.left, top: e.clientY - d.offY - rr.top };
    };

    const onMove = (e) => {
      const d = dragRef.current;
      if (!d || e.pointerId !== d.pointerId) return;
      e.stopPropagation();
      if (!d.moved) {
        if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < DRAG_THRESHOLD) return;
        d.moved = true;
        try { root.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
      }
      e.preventDefault();
      setDrag({ id: d.id, ...position(e) });
    };

    const finish = (e, commit) => {
      const d = dragRef.current;
      if (!d || e.pointerId !== d.pointerId) return;
      e.stopPropagation();
      dragRef.current = null;
      setDrag(null);
      if (root.hasPointerCapture?.(e.pointerId)) root.releasePointerCapture(e.pointerId);
      if (!d.moved || !commit) return;
      const { maxX, maxY, board } = limits(d.w, d.h);
      const left = e.clientX - d.offX;
      const top = e.clientY - d.offY;
      const cx = left + d.w / 2;
      const cy = top + d.h / 2;
      const onBoard = cx >= board.left && cx <= board.right && cy >= board.top && cy <= board.bottom;
      if (onBoard) {
        place(d.id, clamp((left - board.left) / board.width, 0, maxX), clamp((top - board.top) / board.height, 0, maxY));
      } else {
        remove(d.id);
      }
    };
    const onUp = (e) => finish(e, true);
    const onCancel = (e) => finish(e, false);

    const onWheel = (e) => {
      const tray = trayRef.current;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.stopPropagation();
        return;
      }
      // Vertical wheel over the tray scrolls it sideways until it reaches an end.
      if (tray && tray.contains(e.target) && tray.scrollWidth > tray.clientWidth) {
        const atStart = tray.scrollLeft <= 0 && e.deltaY < 0;
        const atEnd = tray.scrollLeft + tray.clientWidth >= tray.scrollWidth - 1 && e.deltaY > 0;
        if (!atStart && !atEnd) {
          e.preventDefault();
          e.stopPropagation();
          tray.scrollLeft += e.deltaY;
        }
      }
    };

    const opts = { passive: false };
    root.addEventListener('pointerdown', onDown);
    root.addEventListener('pointermove', onMove, opts);
    root.addEventListener('pointerup', onUp);
    root.addEventListener('pointercancel', onCancel);
    root.addEventListener('wheel', onWheel, opts);
    const isolated = ['mousedown', 'touchstart', 'touchmove', 'touchend'];
    for (const type of isolated) root.addEventListener(type, stop, { passive: true });
    return () => {
      root.removeEventListener('pointerdown', onDown);
      root.removeEventListener('pointermove', onMove, opts);
      root.removeEventListener('pointerup', onUp);
      root.removeEventListener('pointercancel', onCancel);
      root.removeEventListener('wheel', onWheel, opts);
      for (const type of isolated) root.removeEventListener(type, stop, { passive: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep keyboard focus on a tile that moved between the tray and the board.
  useEffect(() => {
    const id = focusRef.current;
    if (!id) return;
    focusRef.current = null;
    rootRef.current?.querySelector(`[data-mp-tile="${CSS.escape(id)}"]`)?.focus();
  }, [magnets]);

  const onTileKey = (e, id, placed) => {
    if (status === 'loading' || status === 'load-error') return;
    const el = e.currentTarget;
    if (!placed) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      const { maxX, maxY } = limits(el.offsetWidth, el.offsetHeight);
      const n = magnets.length;
      focusRef.current = id;
      place(id, Math.min(maxX, 0.04 + (n % 5) * 0.19), Math.min(maxY, 0.04 + (Math.floor(n / 5) % 10) * 0.095));
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      remove(id);
      return;
    }
    const step = e.shiftKey ? NUDGE_BIG : NUDGE;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!delta) return;
    e.preventDefault();
    const { maxX, maxY } = limits(el.offsetWidth, el.offsetHeight);
    setMagnets((prev) =>
      prev.map((m) =>
        m.id === id ? { id, x: round4(clamp(m.x + delta[0], 0, maxX)), y: round4(clamp(m.y + delta[1], 0, maxY)) } : m,
      ),
    );
  };

  const tileEl = (tile, extra) => {
    const placed = extra.placed;
    const cls = ['mp-tile', tile.suffix && 'mp-tile--suffix', drag?.id === tile.id && 'mp-tile--lifted']
      .filter(Boolean)
      .join(' ');
    return h(
      'div',
      {
        key: tile.id,
        className: cls,
        'data-mp-tile': tile.id,
        tabIndex: 0,
        role: 'button',
        'aria-label': placed
          ? `${tile.text}, on the board. Arrow keys move it, Delete returns it to the tray.`
          : `${tile.text}. Press Enter to put it on the board.`,
        onKeyDown: (e) => onTileKey(e, tile.id, placed),
        style: { '--mp-tilt': `${tileTilt(tile.id)}deg`, ...extra.style },
      },
      tile.text,
    );
  };

  const placedIds = new Set(magnets.map((m) => m.id));
  const dirty = !!base && !sameMagnets(magnets, base.magnets);
  const busy = status === 'loading' || status === 'load-error' || status === 'saving';

  let statusContent = '';
  if (status === 'loading') statusContent = 'Loading…';
  else if (status === 'load-error')
    statusContent = ['Couldn’t load the poem. ', h('button', { key: 'r', type: 'button', className: 'mp-link', onClick: doLoad }, 'Try again')];
  else if (status === 'conflict')
    statusContent = [
      'Someone saved a new poem — ',
      h('button', { key: 'l', type: 'button', className: 'mp-link', onClick: () => apply(conflict) }, 'Load latest'),
    ];
  else if (status === 'saving') statusContent = 'Saving…';
  else if (status === 'save-error' && dirty) statusContent = 'Couldn’t save. Try again.';
  else if (dirty) statusContent = 'Unsaved changes';
  else if (status === 'saved') statusContent = 'Saved';

  const dragTile = drag && tileById.get(drag.id);

  return h(
    'div',
    { ref: rootRef, className: ['mp', drag && 'mp--dragging', className].filter(Boolean).join(' '), style },
    h(
      'div',
      { ref: boardRef, className: 'mp-board', role: 'group', 'aria-label': 'Poem board', 'aria-busy': status === 'loading' },
      magnets.map((m) => {
        const tile = tileById.get(m.id);
        return tile && tileEl(tile, { placed: true, style: { left: `${m.x * 100}%`, top: `${m.y * 100}%` } });
      }),
    ),
    h(
      'div',
      { className: 'mp-controls' },
      h('button', { type: 'button', className: 'mp-button mp-button--primary', onClick: doSave, disabled: busy || !dirty }, 'Save'),
      h('button', { type: 'button', className: 'mp-button', onClick: undo, disabled: busy || !dirty }, 'Undo changes'),
      h('span', { className: 'mp-status', role: 'status', 'aria-live': 'polite' }, statusContent),
    ),
    h(
      'div',
      { ref: trayRef, className: 'mp-tray', role: 'group', 'aria-label': 'Word tray' },
      sortedTiles.filter((t) => !placedIds.has(t.id)).map((t) => tileEl(t, { placed: false })),
    ),
    dragTile &&
      h(
        'div',
        {
          className: ['mp-tile', 'mp-tile--ghost', dragTile.suffix && 'mp-tile--suffix'].filter(Boolean).join(' '),
          'aria-hidden': true,
          style: { '--mp-tilt': `${tileTilt(dragTile.id)}deg`, left: `${drag.left}px`, top: `${drag.top}px` },
        },
        dragTile.text,
      ),
  );
}

export default MagneticPoem;
