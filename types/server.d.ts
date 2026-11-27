import type { WordInput, PoemState, PlacedMagnet } from './words';

export type { WordInput, PoemState, PlacedMagnet, Tile } from './words';
export { normalizeWords, fillerWords, baseWords, defaultWords, extraFillerWords, poemWords } from './words';

export interface PoemStorage {
  get(): Promise<PoemState | null>;
  /** Writes only if the stored version (0 when empty) still equals expectedVersion; returns whether it wrote. */
  put(state: PoemState, expectedVersion: number): Promise<boolean>;
}

export interface PoemRequestOptions {
  words: WordInput[];
  storage: PoemStorage;
  /** Accept the ten extraFillerWords on top of `words`. Must match the component's addFillers. Default false. */
  addFillers?: boolean;
  /** Origins that get Access-Control-Allow-Origin. Default: none (no CORS headers). */
  allowedOrigins?: string[];
}

/** Largest accepted PUT body, in bytes (32 KB). */
export const MAX_BODY_BYTES: number;

export function memoryStorage(initial?: PoemState): PoemStorage;
export function handlePoemRequest(request: Request, opts: PoemRequestOptions): Promise<Response>;
export function validateSave(
  body: unknown,
  tileIds: Set<string>,
): { ok: true; value: { baseVersion: number; magnets: PlacedMagnet[] } } | { ok: false; error: string };

/** Lambda function URL result (payload format 2.0). */
export interface LambdaResult {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
  isBase64Encoded: boolean;
}

/** Wraps a fetch-style handler for an AWS Lambda function URL event. */
export function toLambdaHandler(
  handler: (request: Request) => Promise<Response>,
): (event: any, context?: unknown) => Promise<LambdaResult>;
