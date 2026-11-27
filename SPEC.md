# magnetic-poem — spec and plan

Word magnets you drag around to make a poem. The poem is shared: when someone
saves, the next visitor sees their poem.

The package is installed into `personal-site` from GitHub
(`"magnetic-poem": "github:arissafram/magnetic-poem#main"`), like the other
games. The site passes in its own word list, draws its own Save button and
hosts the save endpoint.

## Decisions

- **Packaging:** like `score-four`: Vite library build, `prepare` builds on
  install, `dist/` gitignored, React an optional peer dependency, no runtime
  dependencies, `node --test`. Entries: `magnetic-poem` (component and word
  helpers), `magnetic-poem/server` (no React), `magnetic-poem/styles` (CSS).
- **Layout:** one 4:3 area with no visible container (transparent by default).
  Every word lives in it. Words start packed in close rows from the top-left;
  dragging moves them anywhere in the area (a drop outside is clamped inside).
  Tiles shrink if needed so the whole list fits.
- **Saving:** only when the host calls `save()`. No autosave. The component
  draws no buttons or status text; the host does, from `onStatusChange`.
- **Conflicts:** optimistic versioning. A save says which version it started
  from; if someone else saved in between it is refused (`'conflict'`), and the
  host offers "Load latest" (`loadLatest()`).
- **Sync:** the poem loads when the component mounts. No live updates.
- **Backend:** AWS Amplify Gen 2 inside `personal-site`: one Lambda with a
  function URL, one DynamoDB table holding a single item.
- **Words:** passed in by the host; the same list goes to the component and
  the server, so the server can reject unknown magnets. The package's own lists
  are original, written for this package and not copied from any commercial
  kit: `baseWords` (~100 everyday nouns, verbs and describing words),
  `fillerWords` (articles, pronouns, prepositions, conjunctions, helpers and
  suffix tiles, with extra copies of the commonest) and `defaultWords`
  (= base + filler). `extraFillerWords` is ten more (the, a, I, and, you, is,
  of, to, in, my) that the `addFillers` option adds on top of any list.

## Look

- Flat white tiles, black serif text, square corners, one light shadow.
- Each tile has a small fixed tilt (−3° to 3°) derived from its id.
- Suffix tiles (`s es ed d ing ly er r y e`) get tighter padding.
- Every word is lowercased except `I` (and I'm, I'd, I'll, I've).
- Tile size is a share of the component's width, so a poem looks the same at
  any size. Colours, font and size are props, backed by CSS custom properties.

## Package API

```ts
type WordInput = string | { text: string; count?: number; suffix?: boolean };
interface Tile { id: string; text: string; suffix: boolean }
interface PlacedMagnet { id: string; x: number; y: number } // top-left, 0–1 of the area
interface PoemState { version: number; magnets: PlacedMagnet[] } // only words moved from their start

// Words (both entries)
normalizeWords(words): Tile[]
baseWords, fillerWords, defaultWords, extraFillerWords
poemWords(words, { addFillers }) // words, plus extraFillerWords when on

// Client
<MagneticPoem
  ref={poem}                 // { save(), loadLatest(), reload() }
  words={words}              // default: defaultWords
  addFillers                 // add extraFillerWords; default false
  shuffle={shuffle}          // order words start in: a function, true (fixed mix), or omitted (list order)
  endpoint="/api/poem"       // or load={...} save={...}
  onStatusChange={({ status, dirty, canSave }) => ...}
  magnetSize={1} magnetColor="#fff" textColor="#111" fontFamily="Georgia, serif" boardColor="transparent"
/>
shuffle(items) // Fisher–Yates copy
// save() resolves to 'saved' | 'conflict' | 'error' | 'unchanged' | 'busy'.
// status: loading | load-error | idle | saving | saved | save-error | conflict

// Server (magnetic-poem/server)
interface PoemStorage {
  get(): Promise<PoemState | null>;
  put(state: PoemState, expectedVersion: number): Promise<boolean>; // expectedVersion 0 = empty
}
memoryStorage(initial?)
handlePoemRequest(request, { words, storage, addFillers?, allowedOrigins? }): Promise<Response>
toLambdaHandler(handler) // for a Lambda function URL event
```

### Stable ids

Each copy of a word gets `<text>-<n>` (`the-1`, `the-2`), counting through the
whole list, so reordering doesn't break saved poems. Ids no longer in the list
are dropped silently on load. `shuffle` never affects ids or saved poems.

### HTTP contract

- `GET` → `200 PoemState`; nothing stored → `{ version: 0, magnets: [] }`.
- `PUT { baseVersion, magnets }` → `200` new state (`version = baseVersion + 1`),
  `409 { current }` if stale, `400 { error }` if invalid.
- Valid: body ≤ 32 KB, every id in the word list, no duplicate ids, `x` and
  `y` finite numbers in 0–1.
- `OPTIONS` answers CORS preflight; `Access-Control-Allow-Origin` only for
  `allowedOrigins` (none by default, for function URL CORS). Else `405`.

## Interaction

- Pointer events (mouse, touch, pen); tiles use `touch-action: none`.
- Pointer, touch and sideways wheel events don't reach the component's parent,
  so dragging on the site's carousel doesn't swipe the slide.
- Keyboard: tiles are focusable; arrow keys nudge (Shift for bigger steps),
  Delete sends a word back to its starting spot.

## personal-site integration

- `src/poem-words.ts`: the site's list (see appendix), imported by both the
  slide and the Lambda.
- `src/games/magnetic-poem.json`: a slide entry with `"demo": "magnetic-poem"`.
- `src/components/magnetic-poem-demo/`: wrapper (component, Save button,
  conflict message), registered in `components/game-slide` DEMOS.
- The endpoint URL comes from `amplify_outputs.json`.

## Amplify backend (in personal-site)

- `amplify/backend.ts`: `defineBackend({ poem })`, a DynamoDB table (key `pk`,
  one item `pk = "poem"`, on-demand), read/write for the function, a function
  URL with auth `NONE` and CORS for the live domain and
  `http://localhost:3000`, and `backend.addOutput` for the URL.
- `amplify/functions/poem/handler.ts`:
  `toLambdaHandler(req => handlePoemRequest(req, { words, storage }))` with a
  DynamoDB `PoemStorage` using a conditional write on `version` (pass
  `addFillers: true` too if the component uses it).
- `amplify.yml`: backend phase `npx ampx pipeline-deploy --branch $AWS_BRANCH --app-id $AWS_APP_ID`.
- The Amplify service role needs `AmplifyBackendDeployFullAccess`. Local: `npx ampx sandbox`.

## Phases

1. **Package** (this repo): done; push to `github.com/arissafram/magnetic-poem`.
2. **AWS account setup** (the person, guided).
3. **Site and backend** in `personal-site`; test with `ampx sandbox`; PR.
4. **Production:** merge, watch the Amplify build, check saving on the live site.

## Out of scope

Live updates between visitors, accounts, poem history, moderation.

## Appendix: personal-site word list (Knicks)

From: "Neighbors invited neighbors over. Strangers high fived one another in
the street. Subway conductors sang their announcements and bus drivers danced
behind the wheel." Plus the package's filler words.

```ts
import { fillerWords } from "magnetic-poem";

const knicksWords = [
  { text: "neighbors", count: 2 }, { text: "the", count: 2 },
  "invited", "over", "strangers", "high", "fived", "one", "another", "in",
  "street", "subway", "conductors", "sang", "their", "announcements", "and",
  "bus", "drivers", "danced", "behind", "wheel",
];

export const words = [...knicksWords, ...fillerWords];
```
