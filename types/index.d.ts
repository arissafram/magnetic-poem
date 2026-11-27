import type { CSSProperties, ReactElement } from 'react';
import type { WordInput, PoemState, SaveRequest, SaveResult } from './words';

export * from './words';

export interface MagneticPoemProps {
  /** The word list (default: defaultWords). */
  words?: WordInput[];
  /** URL that answers GET and PUT (see the README for the contract). Use this or load/save. */
  endpoint?: string;
  /** Instead of endpoint: load the poem. */
  load?: () => Promise<PoemState>;
  /** Instead of endpoint: save the poem. */
  save?: (next: SaveRequest) => Promise<SaveResult>;
  className?: string;
  style?: CSSProperties;
}

export function MagneticPoem(props: MagneticPoemProps): ReactElement;
export default MagneticPoem;

/** The fixed tilt in degrees (−3 to 3) for a tile id. */
export function tileTilt(id: string): number;
