import { Stave, StaveNote } from 'vexflow';
import { parseChartFile } from 'scan-chart';
import type { Drum } from './kit';

/**
 * A chord or rest as drawn in a Measure. `notes`, `graceNotes`, `accents` and
 * `ghosts` are notation keys, for drawing only. `drums` holds the Drums the
 * chord is played on, and `accentedDrums` and `ghostedDrums` mark which of them
 * are accented or ghosted. A rest has no Drums.
 */
export interface DrawnNote {
  notes: string[];
  drums: Drum[];
  accentedDrums?: Drum[];
  ghostedDrums?: Drum[];
  duration: string;
  dots: number;
  isRest: boolean;
  tick: number;
  tupletId?: number;
  graceNotes?: string[][];
  accents?: string[];
  ghosts?: string[];
}

export interface TempoMark {
  bpm: number;
  duration: string;
  dots: number;
}

export interface Measure {
  timeSig: [number, number];
  sigChange: boolean;
  hasClef: boolean;
  isCompound: boolean;
  startTick: number;
  endTick: number;
  notes: DrawnNote[];
  tuplets: TupletMeta[];
  tempo?: TempoMark;
}

export interface TupletMeta {
  id: number;
  numNotes: number;
  notesOccupied: number;
}

/** A Count or syllable drawn below the staff, and when it is the current one. */
export interface TextBelow {
  element: SVGGElement;
  startTick: number;
  /** The first tick it is past at. */
  endTick: number;
}

export interface RenderData {
  stave: Stave;
  measure: Measure;
  renderedNotes: RenderedNote[];
  /**
   * The Counts or Lyrics drawn in the Measure. From one Measure to the next, none
   * starts before the one before it ends.
   */
  textsBelow: TextBelow[];
  /**
   * The y in its row that Counts or Lyrics reach down to, when they are shown. A
   * Measure with nothing sung has it too.
   */
  textBottom?: number;
  /** Where the Measure's row starts, in px from the top of the sheet music. */
  yOffset: number;
  /**
   * How much the Measure's row is shrunk to fit its width. `stave` and
   * `renderedNotes` give positions from before that.
   */
  scale: number;
}

export type ParsedChart = ReturnType<typeof parseChartFile>;

/** How ticks turn into time in a Drum part: ticks per beat, and its tempos. */
export interface Timing {
  resolution: number;
  tempos: ParsedChart['tempos'];
}

export type TimeSignature = Pick<
  ParsedChart['timeSignatures'][number],
  'tick' | 'numerator' | 'denominator'
>;

/**
 * One Drum written in a Drum part at one moment. See GLOSSARY.md. A double kick
 * is a kick Note played with the other pedal. A Flam Note is two strokes on its
 * Drum, the first just before its tick.
 */
export interface Note {
  readonly tick: number;
  readonly drum: Drum;
  readonly accent: boolean;
  readonly ghost: boolean;
  readonly doubleKick: boolean;
  readonly flam: boolean;
}

/** Where a Measure sits and how it's metered, before any Notes are drawn in it. */
export type MeasureFrame = Pick<
  Measure,
  'timeSig' | 'sigChange' | 'hasClef' | 'isCompound' | 'startTick' | 'endTick'
>;

export interface RenderedNote {
  tick: number;
  note: StaveNote;
  /** The Drum each of `note`'s heads stands for, in key order. A rest has none. */
  headDrums: (Drum | undefined)[];
  accents?: string[];
  ghosts?: string[];
}
