# magnetic-poem

Word magnets you drag around a board to make a poem. The poem is shared: when someone clicks
**Save**, the next visitor sees it.

The package has two halves: a React component for the page, and a small request handler for the
server that stores the last saved poem. Saves use optimistic versioning, so if someone else saved
in between, the save is refused and the person is offered "Load latest".

**[Try the demo →](https://arissafram.github.io/magnetic-poem/)**

## Install

```bash
npm install github:arissafram/magnetic-poem#main
```

React is an optional peer dependency (only the component needs it). There are no runtime
dependencies.

## Client

```jsx
import { MagneticPoem, shuffle } from 'magnetic-poem';
import 'magnetic-poem/styles';
import { words } from './poem-words';

function Poem() {
  const poem = useRef(null);
  const [info, setInfo] = useState({ status: 'loading', canSave: false });
  return (
    <>
      <MagneticPoem ref={poem} words={words} shuffle={shuffle} endpoint="/api/poem" onStatusChange={setInfo} />
      <button disabled={!info.canSave} onClick={() => poem.current.save()}>Save</button>
      {info.status === 'conflict' && (
        <p>Someone saved a new poem — <button onClick={() => poem.current.loadLatest()}>Load latest</button></p>
      )}
    </>
  );
}
```

The component draws only the words. Saving is built in, but the Save button and any messages
are yours: call the ref's `save()` (resolves to `'saved' | 'conflict' | 'error' | 'unchanged' |
'busy'`), `loadLatest()` after a conflict, or `reload()`, and follow `onStatusChange`, which
receives `{ status, dirty, canSave }`. `status` is one of `loading`, `load-error`, `idle`,
`saving`, `saved`, `save-error`, `conflict`.

Props:

- `words`: the word list (default: the package's own `defaultWords`), shown in this order.
- `shuffle`: the order words start in. By default they keep the list order. Pass a function
  that gets a copy of the tiles and returns them in display order: the exported `shuffle`
  helper (Fisher–Yates, a new order on each load), or your own, e.g. one seeded by the date so
  everyone sees the same mix that day. It runs when the component mounts or the words change,
  not on every render, so an inline arrow function is fine. `shuffle={true}` mixes them in a
  fixed order (the same on every load). It never affects saved poems, ids or validation.
- `addFillers`: add ten extra filler tiles (`the a I and you is of to in my`, exported as
  `extraFillerWords`) on top of `words`. Default `false`. Pass the same option to
  `handlePoemRequest`, or the server rejects saves that use them.
- `magnetSize`: a multiplier for the magnets, `1` by default (`1.5` bigger, `0.75` smaller).
  Words still shrink if needed so the whole list fits.
- `magnetColor`, `textColor`, `fontFamily`, `boardColor`: any CSS colour / font-family. They set
  the matching custom properties below, so CSS theming works too.
- `endpoint`: a URL that answers `GET` and `PUT` (the contract is below).
- Or, instead of `endpoint`, your own `load()` → `Promise<PoemState>` and
  `save({ baseVersion, magnets })` → `Promise<{ ok: true, state } | { ok: false, current }>`.
- `onStatusChange(info)`: see above.
- `className`, `style`.

Every word lives in one 4:3 area with no visible container, scattered like magnets on a fridge.
The only control is **Save**; status text appears only while saving, on errors, and on a conflict. Words start in the order
they are listed, reading left to right and top to bottom; pass `shuffle` to mix them up instead
(a fixed mix, the same on every load). Each word's starting spot is its home; the saved poem records only the
words that were moved away from home. Drag a word anywhere on the board to move it. Tiles are
focusable: arrow keys nudge a word (Shift for bigger steps) and Delete sends it back home. Words
shrink as needed so the whole list fits. Pointer and sideways-wheel events don't reach the
component's parent, so it works inside a swipeable carousel.

### Theming

Override these custom properties on `.mp` or an ancestor: `--mp-tile-bg`, `--mp-tile-fg`,
`--mp-tile-font`, `--mp-tile-size` (default `3cqi`, 3% of
the component's width, so a poem looks the same at any size; the largest size, tiles shrink below
it to fit the list), `--mp-board-bg` and `--mp-board-border` (both transparent by default, so the
words sit right on the page; set them to show a board), `--mp-focus`, `--mp-radius`.

## Server

`magnetic-poem/server` never imports React, so a Lambda bundle stays small. It uses the standard
`Request` and `Response` (Node 18+).

```js
import { handlePoemRequest, memoryStorage, toLambdaHandler } from 'magnetic-poem/server';
import { words } from './poem-words';

const storage = memoryStorage(); // or your own PoemStorage, e.g. DynamoDB
// If the component has addFillers, pass addFillers: true here too.
export const handler = toLambdaHandler((request) =>
  handlePoemRequest(request, { words, storage, allowedOrigins: ['https://example.com'] }),
);
```

A storage is two functions:

```ts
interface PoemStorage {
  get(): Promise<PoemState | null>;
  // Write only if the stored version (0 when empty) still equals expectedVersion.
  put(state: PoemState, expectedVersion: number): Promise<boolean>;
}
```

With DynamoDB, `put` is a conditional write: `attribute_not_exists(pk)` when `expectedVersion`
is 0, otherwise `version = :expected`; return `false` on `ConditionalCheckFailedException`.

`toLambdaHandler` takes a Lambda function URL event (payload format 2.0) and returns
`{ statusCode, headers, body }`. CORS headers are only added for `allowedOrigins`; leave it out if
the function URL's own CORS settings handle it.

### HTTP contract

State: `{ version: number, magnets: [{ id, x, y }] }`. `x` and `y` are the tile's top-left corner
as a fraction (0–1) of the board's width and height. Only words moved from their home spot are
listed; later magnets sit on top.

| Request | Response |
| --- | --- |
| `GET` | `200` state; `{ "version": 0, "magnets": [] }` when nothing is stored |
| `PUT { baseVersion, magnets }` | `200` new state with `version = baseVersion + 1` |
| | `409 { "current": state }` if `baseVersion` is stale |
| | `400 { "error": "…" }` if invalid |
| `OPTIONS` | `204` CORS preflight |
| anything else | `405` |

A `PUT` is invalid unless the body is at most 32 KB of JSON, every id is in the word list, no id
appears twice, and every `x` and `y` is a finite number from 0 to 1. Magnets whose words have been
removed from the list are dropped silently when a poem is loaded.

## Words

```js
const words = [
  { text: 'bird', count: 3 },  // three copies
  'sky',                       // one copy
  { text: 'ish', suffix: true }, // tighter padding, sits flush after a word
];
```

A word can also be listed again instead of using `count` (`['the', 'sky', 'the']`), which keeps it
in place in the reading order.

Each copy gets the id `<text>-<n>` (`bird-1`, `bird-2`, `bird-3`), so reordering the list doesn't
break saved poems. `s es ed d ing ly er r y e` are suffix tiles unless `suffix: false`. Words are
lowercased, except I (and I'm, I'd, I'll, I've). `normalizeWords(words)` returns the tiles.

### Built-in lists

All three are exported from both `magnetic-poem` and `magnetic-poem/server`, and are original to
this package.

- `baseWords`: about 100 everyday nouns, verbs and describing words (moon, whisper, golden…).
- `fillerWords`: articles, pronouns, prepositions, conjunctions and helpers (a, the, I, you, is,
  and, of…), with extra copies of the most common ones, plus the suffix tiles. Add them to your
  own list to make it easy to join words into sentences: `[...myWords, ...fillerWords]`. A filler
  word that is also in your list is just another copy of it.
- `defaultWords`: `[...baseWords, ...fillerWords]`, the component's default.
- `extraFillerWords`: the ten tiles the `addFillers` option adds, one copy each. They are appended
  to your list, so if your list already has `the`, the extra one is `the-2`.
  `poemWords(words, { addFillers })` returns the list actually used; the component and server
  both call it.

Pass the same list to the component and to `handlePoemRequest`, so the server accepts every word
on the board.

## Develop

```bash
npm install
npm run dev      # demo page; the server runs in the browser, saves go to localStorage.
                 # Run demoOtherVisitorSaves() in the console to see a conflict.
npm run build:demo  # the demo as a static site in demo-dist/ (published to GitHub Pages from main)
npm test
npm run build    # dist/index.js, dist/server.js, dist/magnetic-poem.css
```
