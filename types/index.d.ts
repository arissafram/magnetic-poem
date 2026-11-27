import type { CSSProperties, ForwardRefExoticComponent, RefAttributes } from 'react';
import type { WordInput, PoemState, SaveRequest, SaveResult } from './words';

export * from './words';

export interface MagneticPoemProps {
  /** The word list (default: defaultWords). Words appear in this order unless shuffle is set. */
  words?: WordInput[];
  /** Mix the words up instead (a fixed order, the same on every load). Default false. */
  shuffle?: boolean;
  /** Magnet size multiplier: 1 is the default, 1.5 half as big again, 0.75 smaller. Words still shrink if needed to fit. */
  magnetSize?: number;
  /** Magnet background colour (any CSS colour). Sets --mp-tile-bg. */
  magnetColor?: string;
  /** Word colour. Sets --mp-tile-fg. */
  textColor?: string;
  /** Word font (a CSS font-family). Sets --mp-tile-font. */
  fontFamily?: string;
  /** Colour behind the words (default transparent). Sets --mp-board-bg. */
  boardColor?: string;
  /** URL that answers GET and PUT (see the README for the contract). Use this or load/save. */
  endpoint?: string;
  /** Instead of endpoint: load the poem. */
  load?: () => Promise<PoemState>;
  /** Instead of endpoint: save the poem. */
  save?: (next: SaveRequest) => Promise<SaveResult>;
  /** Called whenever the save state changes; use it to draw your own Save button and messages. */
  onStatusChange?: (info: MagneticPoemStatusInfo) => void;
  className?: string;
  style?: CSSProperties;
}

export type MagneticPoemStatus = 'loading' | 'load-error' | 'idle' | 'saving' | 'saved' | 'save-error' | 'conflict';

export interface MagneticPoemStatusInfo {
  status: MagneticPoemStatus;
  /** The poem differs from the last loaded or saved one. */
  dirty: boolean;
  /** dirty and not loading or saving: enable your Save button. */
  canSave: boolean;
}

export type SaveOutcome = 'saved' | 'conflict' | 'error' | 'unchanged' | 'busy';

/** The ref handle. The component draws no buttons; the host calls these. */
export interface MagneticPoemHandle {
  save(): Promise<SaveOutcome>;
  /** After a conflict, show the newer poem (discarding this visitor's moves); otherwise fetch it again. */
  loadLatest(): void | Promise<void>;
  /** Fetch the stored poem again. */
  reload(): Promise<void>;
}

export const MagneticPoem: ForwardRefExoticComponent<MagneticPoemProps & RefAttributes<MagneticPoemHandle>>;
export default MagneticPoem;

/** The fixed tilt in degrees (−3 to 3) for a tile id. */
export function tileTilt(id: string): number;
