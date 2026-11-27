// The <MagneticPoem> React component. Written without JSX so it needs no compile step.
import { createElement as h, forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { normalizeWords, poemWords, cleanMagnets, defaultWords } from './words.js';
import { homeLayout, hashString, orderTiles } from './layout.js';

const DRAG_THRESHOLD = 4; // px of movement before a press becomes a drag
const NUDGE = 0.01;
const NUDGE_BIG = 0.05;

/** A fixed tilt from −3° to 3° derived from the tile id, so it is the same on every load. */
export function tileTilt(id) {
  return (hashString(id) % 601) / 100 - 3;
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

/**
 * The board. It has no buttons of its own: the host renders its Save button and messages, calling
 * the ref's save() / loadLatest() and following onStatusChange.
 */
export const MagneticPoem = forwardRef(function MagneticPoem(
  {
    words = defaultWords,
    addFillers = false,
    shuffle = false,
    magnetSize = 1,
    magnetColor,
    textColor,
    fontFamily,
    boardColor,
    endpoint,
    load,
    save,
    onStatusChange,
    className,
    style,
  },
  ref,
) {
  const tiles = useMemo(() => normalizeWords(poemWords(words, { addFillers })), [words, addFillers]);
  const tileById = useMemo(() => new Map(tiles.map((t) => [t.id, t])), [tiles]);

  const [base, setBase] = useState(null); // last loaded or saved PoemState
  const [magnets, setMagnets] = useState([]);
  const [status, setStatus] = useState('loading'); // loading | load-error | idle | saving | saved | save-error | conflict
  const [conflict, setConflict] = useState(null);
  const [drag, setDrag] = useState(null); // { id, left, top } while dragging, root-relative px
  const [layout, setLayout] = useState(null); // { scale, positions } home spots, once measured

  const rootRef = useRef(null);
  const boardRef = useRef(null);
  const dragRef = useRef(null);
  const focusRef = useRef(null);
  const latest = useRef({});
  latest.current = { tileById, status, layout, api: endpoint ? endpointApi(endpoint) : { load, save } };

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

  // Set on every mount, not just the first: StrictMode (and fast refresh) unmount and remount.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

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

  // Resolves to 'saved' | 'conflict' | 'error' | 'unchanged' | 'busy'.
  const doSave = async () => {
    if (!base || status === 'loading' || status === 'load-error' || status === 'saving') return 'busy';
    if (sameMagnets(magnets, base.magnets)) return 'unchanged';
    setStatus('saving');
    try {
      const res = await latest.current.api.save({ baseVersion: base.version, magnets });
      if (!alive.current) return 'error';
      if (res.ok) {
        setBase(clean(res.state));
        setStatus('saved');
        return 'saved';
      }
      setConflict(clean(res.current));
      setStatus('conflict');
      return 'conflict';
    } catch (err) {
      console.error('magnetic-poem: save failed', err);
      if (alive.current) setStatus('save-error');
      return 'error';
    }
  };

  // Replace this visitor's poem with the newer one someone else saved (or fetch it again).
  const loadLatest = () => {
    if (conflict) apply(conflict);
    else return doLoad();
  };
  const actions = useRef({});
  actions.current = { doSave, loadLatest, doLoad };
  useImperativeHandle(
    ref,
    () => ({
      save: () => actions.current.doSave(),
      loadLatest: () => actions.current.loadLatest(),
      reload: () => actions.current.doLoad(),
    }),
    [],
  );

  // Largest x / y a tile can have and still fit on the board.
  const limits = (w, hgt) => {
    const board = boardRef.current.getBoundingClientRect();
    return { maxX: Math.max(0, 1 - w / board.width), maxY: Math.max(0, 1 - hgt / board.height), board };
  };

  const place = (id, x, y) => setMagnets((prev) => [...prev.filter((m) => m.id !== id), { id, x: round4(x), y: round4(y) }]);
  const remove = (id) => setMagnets((prev) => prev.filter((m) => m.id !== id));

  // The order words start in. A shuffle function is read through a ref and only re-run when the
  // words change or the kind of shuffle changes, so an inline arrow doesn't reshuffle every render.
  const shuffleRef = useRef(shuffle);
  shuffleRef.current = shuffle;
  const shuffleKind = typeof shuffle === 'function' ? 'function' : Boolean(shuffle);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const order = useMemo(() => orderTiles(tiles, shuffleRef.current), [tiles, shuffleKind]);

  // Measure every tile (as a fraction of the board at scale 1) and work out the home layout.
  // Tile widths scale with the board, so this only needs redoing when the words or fonts change,
  // or when the board first gets a size (e.g. it started in a hidden carousel slide).
  useLayoutEffect(() => {
    const board = boardRef.current;
    let done = false;
    const measure = () => {
      const W = board.clientWidth;
      const H = board.clientHeight;
      if (!W || !H) return;
      const current = latest.current.layout?.scale ?? 1;
      const sizes = new Map();
      const els = new Map([...board.querySelectorAll('[data-mp-tile]')].map((el) => [el.dataset.mpTile, el]));
      for (const t of order) {
        const el = els.get(t.id);
        if (!el) return;
        sizes.set(t.id, { w: el.offsetWidth / W / current, h: el.offsetHeight / H / current });
      }
      done = true;
      setLayout(homeLayout(sizes, { shuffle: shuffleKind === true }));
    };
    measure();
    const ro = new ResizeObserver(() => { if (!done) measure(); });
    ro.observe(board);
    let cancelled = false;
    const fonts = document.fonts;
    const onFonts = () => { if (!cancelled) measure(); };
    fonts?.ready.then(onFonts);
    fonts?.addEventListener?.('loadingdone', onFonts);
    return () => {
      cancelled = true;
      ro.disconnect();
      fonts?.removeEventListener?.('loadingdone', onFonts);
    };
  }, [order, shuffleKind, magnetSize, fontFamily]);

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
      if (st === 'loading' || st === 'load-error' || !latest.current.layout) return;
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
      place(d.id, clamp((left - board.left) / board.width, 0, maxX), clamp((top - board.top) / board.height, 0, maxY));
    };
    const onUp = (e) => finish(e, true);
    const onCancel = (e) => finish(e, false);

    const onWheel = (e) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) e.stopPropagation();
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

  // Keep keyboard focus on a tile that moved in the list (moved tiles render last, on top).
  useEffect(() => {
    const id = focusRef.current;
    if (!id) return;
    focusRef.current = null;
    rootRef.current?.querySelector(`[data-mp-tile="${CSS.escape(id)}"]`)?.focus();
  }, [magnets]);

  const onTileKey = (e, id) => {
    if (status === 'loading' || status === 'load-error' || !layout) return;
    const el = e.currentTarget;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      focusRef.current = id;
      remove(id); // back to its home spot
      return;
    }
    const step = e.shiftKey ? NUDGE_BIG : NUDGE;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!delta) return;
    e.preventDefault();
    const { maxX, maxY } = limits(el.offsetWidth, el.offsetHeight);
    focusRef.current = id;
    setMagnets((prev) => {
      const from = prev.find((m) => m.id === id) ?? layout.positions.get(id);
      const next = { id, x: round4(clamp(from.x + delta[0], 0, maxX)), y: round4(clamp(from.y + delta[1], 0, maxY)) };
      return prev.some((m) => m.id === id) ? prev.map((m) => (m.id === id ? next : m)) : [...prev, next];
    });
  };

  const tileEl = (tile, pos) => {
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
        'aria-label': `${tile.text}. Arrow keys move it, Delete puts it back.`,
        onKeyDown: (e) => onTileKey(e, tile.id),
        style: {
          '--mp-tilt': `${tileTilt(tile.id)}deg`,
          left: `${(pos?.x ?? 0) * 100}%`,
          top: `${(pos?.y ?? 0) * 100}%`,
        },
      },
      tile.text,
    );
  };

  const movedIds = new Set(magnets.map((m) => m.id));
  const dirty = !!base && !sameMagnets(magnets, base.magnets);
  const busy = status === 'loading' || status === 'load-error' || status === 'saving';
  // Until the first load resolves, the saved poem is unknown: hide the tiles rather than flash
  // every word at its home spot. Later reloads keep showing the current poem.
  const firstLoad = !base && status === 'loading';

  const onStatusRef = useRef(onStatusChange);
  onStatusRef.current = onStatusChange;
  useEffect(() => {
    onStatusRef.current?.({ status, dirty, canSave: dirty && !busy });
  }, [status, dirty, busy]);

  const dragTile = drag && tileById.get(drag.id);
  // One list so a tile keeps its DOM node when it moves: unmoved words first, moved ones on top.
  const tileEls = [
    ...tiles.filter((t) => !movedIds.has(t.id)).map((t) => tileEl(t, layout?.positions.get(t.id))),
    ...magnets.map((m) => tileById.get(m.id) && tileEl(tileById.get(m.id), m)),
  ];

  return h(
    'div',
    {
      ref: rootRef,
      className: ['mp', drag && 'mp--dragging', !layout && 'mp--measuring', firstLoad && 'mp--loading', className].filter(Boolean).join(' '),
      style: {
        '--mp-fit': layout?.scale ?? 1,
        '--mp-size': magnetSize,
        ...(magnetColor && { '--mp-tile-bg': magnetColor }),
        ...(textColor && { '--mp-tile-fg': textColor }),
        ...(fontFamily && { '--mp-tile-font': fontFamily }),
        ...(boardColor && { '--mp-board-bg': boardColor }),
        ...style,
      },
    },
    h(
      'div',
      { ref: boardRef, className: 'mp-board', role: 'group', 'aria-label': 'Poem board', 'aria-busy': status === 'loading' || !layout },
      tileEls,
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
});

export default MagneticPoem;
