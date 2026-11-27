# magnetic-poem — spec and plan

Word magnets you drag around a board to make a poem. The poem is shared: when
someone clicks **Save**, the next visitor sees their poem.

The package is installed into `personal-site` from GitHub
(`"magnetic-poem": "github:arissafram/magnetic-poem#main"`), like the other
games. The site passes in its own word list and hosts the save endpoint.

## Decisions (settled)

- **Client:** React component, same packaging conventions as `score-four`
  (Vite library build, `prepare` script builds on install, `dist/` gitignored,
  React as a peer dependency, `node --test` for tests, CSS shipped as
  `magnetic-poem/styles`).
- **Layout:** a board plus a tray. The board holds the current poem; the tray
  holds every other magnet. Dragging a magnet off the board puts it back in the
  tray.
- **Saving:** only when the person clicks **Save**. No autosave.
- **Conflicts:** optimistic versioning. A save says which version it started
  from; if someone else saved in between, the save is refused and the person
  is told and offered "Load latest".
- **Sync:** the poem loads when the page loads. No live updates.
- **Backend:** AWS Amplify Gen 2 inside `personal-site`: one Lambda with a
  function URL, one DynamoDB table holding a single item.
- **Words:** passed in by the host. The site's list lives in
  `personal-site/src/poem-words.ts` and is imported by both the slide and the
  Lambda, so the server can reject magnets that aren't in the list. The package
  ships its own **original** default list (not copied from any commercial kit;
  no "Magnetic Poetry" name anywhere).

## Look

- White tiles, black serif text, a soft box shadow and a 1px lighter top edge
  so they look slightly raised.
- Each tile has a small fixed tilt (−3° to 3°), derived from its id so it is
  the same on every load.
- Suffix tiles (`s es ed d ing ly er r y e`) get tighter padding so they sit
  flush after a word.
- Case is kept as written (`I` stays capital).
- Colors and font are CSS custom properties so the host can theme them.

## Package API

```ts
// Words
type WordInput = string | { text: string; count?: number; suffix?: boolean };
interface Tile { id: string; text: string; suffix: boolean }
function normalizeWords(words: WordInput[]): Tile[];
const defaultWords: WordInput[];

// State
interface PlacedMagnet { id: string; x: number; y: number } // x, y: 0–1 of board
interface PoemState { version: number; magnets: PlacedMagnet[] }

// Client
<MagneticPoem
  words={words}            // default: defaultWords
  endpoint="/api/poem"     // GET and PUT here
  // or instead of endpoint:
  load={() => Promise<PoemState>}
  save={(next: { baseVersion: number; magnets: PlacedMagnet[] }) =>
        Promise<{ ok: true; state: PoemState } | { ok: false; current: PoemState }>}
/>

// Server
interface PoemStorage {
  get(): Promise<PoemState | null>;
  // Writes only if the stored version still equals expectedVersion.
  put(state: PoemState, expectedVersion: number): Promise<boolean>;
}
function memoryStorage(initial?: PoemState): PoemStorage;
function handlePoemRequest(
  request: Request,
  opts: { words: WordInput[]; storage: PoemStorage; allowedOrigins?: string[] },
): Promise<Response>;
// Wraps a (Request) => Promise<Response> handler for a Lambda function URL event.
function toLambdaHandler(handler: (req: Request) => Promise<Response>): (event, context) => Promise<object>;
```

The server entry must not import React (separate export, e.g.
`magnetic-poem/server`), so the Lambda bundle stays small. No runtime
dependencies.

### Stable ids

`normalizeWords` gives each copy an id of `<text>-<n>` (e.g. `bird-1`,
`bird-2`, `bird-3`), so reordering the list doesn't break saved poems. On load,
ids that are no longer in the list are dropped silently.

### HTTP contract

- `GET` → `200 PoemState`. If nothing is stored: `{ version: 0, magnets: [] }`.
- `PUT` with `{ baseVersion, magnets }` →
  - `200 PoemState` (the new state, `version = baseVersion + 1`)
  - `409 { current: PoemState }` if `baseVersion` is stale
  - `400 { error }` if invalid
- Validation: body ≤ 32 KB; every id exists in the word list; no duplicate
  ids; `x` and `y` are finite and within 0–1; at most one entry per tile.
- `OPTIONS` answers CORS preflight; `Access-Control-Allow-Origin` only for
  `allowedOrigins`.
- Anything else → `405`.

## Interaction

- Pointer events (mouse, touch and pen). Tiles use `touch-action: none`.
- The component stops pointer and sideways wheel events from reaching its
  parent, so dragging a magnet on the site's carousel doesn't swipe the slide.
- The board has a fixed aspect ratio (4:3) so fractional positions look the
  same at any size.
- The tray is a scrollable area under the board, alphabetical.
- Controls: **Save**, **Undo changes** (back to the last loaded poem). Status
  text: "Saved", "Unsaved changes", "Someone saved a new poem — Load latest".
- Keyboard: tiles are focusable. Arrow keys nudge a tile on the board; Enter
  moves a tray tile onto the board.

## personal-site integration

- `src/poem-words.ts`: the site's list (see appendix).
- `src/games/magnetic-poem.json`: a slide entry with `"demo": "magnetic-poem"`.
- `src/components/magnetic-poem-demo/`: wrapper, registered in
  `components/game-slide` DEMOS, following `score-four-demo`.
- The endpoint URL comes from `amplify_outputs.json` (gitignored, written by
  the Amplify sandbox locally and by the pipeline in production).

## Amplify backend (in personal-site)

- `amplify/backend.ts`: `defineBackend({ poem })`, plus a DynamoDB table
  (partition key `pk`, one item `pk = "poem"`, on-demand billing) in a custom
  stack, read/write granted to the function, a function URL with auth `NONE`
  and CORS for the live domain and `http://localhost:3000`, and
  `backend.addOutput` to publish the URL.
- `amplify/functions/poem/resource.ts` and `handler.ts`: the handler is
  `toLambdaHandler(req => handlePoemRequest(req, { words, storage }))`, with a
  DynamoDB `PoemStorage` that uses a conditional write on `version`. It
  imports `../../../src/poem-words`.
- `amplify.yml`: add a backend phase running
  `npx ampx pipeline-deploy --branch $AWS_BRANCH --app-id $AWS_APP_ID`.
- The Amplify app's service role needs `AmplifyBackendDeployFullAccess`.
- Local development: `npx ampx sandbox`.

## Phases

1. **Package** (`~/Desktop/magnetic-poem`): everything above under "Package
   API", "Look" and "Interaction"; tests for `normalizeWords`, validation and
   the HTTP contract against `memoryStorage`; a local demo page; README; push
   to `github.com/arissafram/magnetic-poem`.
2. **AWS account setup** (the person does it, guided): local AWS credentials
   via IAM Identity Center; AWS Budgets alert at $5/month; find the Amplify
   app and its service role; add `AmplifyBackendDeployFullAccess`.
3. **Site and backend** (`~/Desktop/code/personal-site`, after phases 1 and 2):
   the integration and the Amplify backend above; test with `ampx sandbox`;
   then a PR.
4. **Production:** merge, watch the Amplify build, then check saving and
   loading on the live site.

## Out of scope

Live updates between visitors, accounts, poem history, moderation.

## Appendix: personal-site word list

```ts
export const words = [
  { text: "a", count: 2 }, { text: "and", count: 2 }, { text: "bird", count: 3 },
  { text: "er", count: 2 }, { text: "her", count: 2 }, { text: "I", count: 2 },
  { text: "in", count: 2 }, { text: "ing", count: 2 }, { text: "is", count: 2 },
  { text: "like", count: 2 }, { text: "ly", count: 2 }, { text: "my", count: 2 },
  { text: "of", count: 2 }, { text: "s", count: 2 }, { text: "she", count: 2 },
  { text: "the", count: 2 },
  "about", "above", "along", "always", "am", "an", "ancient", "are", "as", "at",
  "avian", "bath", "be", "beautiful", "binoculars", "black", "branch", "brilliant",
  "bug", "but", "by", "call", "camera", "can", "cardinal", "chick", "chickadee",
  "color", "come", "common", "crow", "d", "did", "distance", "distant", "dive", "do",
  "duck", "e", "early", "eat", "ed", "egg", "es", "every", "fall", "feather", "feed",
  "female", "finch", "flight", "flit", "flock", "fly", "follow", "for", "forest",
  "friend", "from", "full", "gather", "get", "give", "goose", "got", "great",
  "ground", "happy", "has", "have", "he", "here", "him", "his", "hope", "house",
  "hover", "how", "hum", "hunt", "identify", "if", "intelligent", "it", "jay",
  "juvenile", "know", "lake", "land", "listen", "look", "loud", "love", "make",
  "male", "mate", "me", "migrate", "migration", "more", "must", "nest", "no",
  "north", "on", "only", "or", "our", "out", "over", "pecker", "plumage", "preen",
  "protect", "r", "raptor", "rare", "red", "robin", "rookery", "route", "saw",
  "scope", "sea", "see", "shot", "sight", "sing", "sky", "so", "soar", "some",
  "song", "sound", "south", "sparrow", "species", "spot", "swallow", "sweet",
  "than", "that", "then", "there", "they", "this", "through", "thrush", "tiny",
  "tit", "to", "too", "tree", "try", "up", "us", "use", "wait", "warble", "was",
  "watch", "we", "were", "who", "why", "will", "wing", "with", "wood", "world",
  "worm", "wren", "y", "year", "you",
];
```
