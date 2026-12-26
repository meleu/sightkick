import { TARGET_ROW_WIDTH } from '../../../chart-parser/renderer';

/**
 * The readable minimum: how far the sheet music shrinks to fit the screen
 * before its rows hold fewer Measures instead.
 */
export const MIN_READABLE_SCALE = 0.6;

/** The margin between the sheet music and the edges of its paper, in px. */
export const PAPER_MARGIN = 40;

/** How the sheet music is laid out and shrunk to fit a screen. */
export interface SheetFit {
  /** How much the whole sheet is shrunk, before the zoom setting. */
  scale: number;
  /** How wide each row is laid out, in px before `scale`. */
  rowWidth: number;
}

/** Fits the sheet music in `width` px. It only ever shrinks. */
export function fitSheetMusic(width: number): SheetFit {
  const margins = 2 * PAPER_MARGIN;
  const scale = Math.min(
    1,
    Math.max(MIN_READABLE_SCALE, width / (TARGET_ROW_WIDTH + margins)),
  );

  return {
    scale,
    rowWidth: Math.max(
      1,
      Math.min(TARGET_ROW_WIDTH, Math.floor(width / scale - margins)),
    ),
  };
}
