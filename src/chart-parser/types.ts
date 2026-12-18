import { Stave, StaveNote } from 'vexflow';
import { parseChartFile } from 'scan-chart';
import type { Drum } from './kit';

export interface DrawnNote {
  notes: string[];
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

export interface RenderData {
  stave: Stave;
  measure: Measure;
  renderedNotes: RenderedNote[];
  yOffset: number;
}

export type ParsedChart = ReturnType<typeof parseChartFile>;

/**
 * One Drum written in a Drum part at one moment. See GLOSSARY.md. A double kick
 * is a kick Note played with the other pedal.
 */
export interface Note {
  readonly tick: number;
  readonly drum: Drum;
  readonly accent: boolean;
  readonly ghost: boolean;
  readonly doubleKick: boolean;
}

/** Where a Measure sits and how it's metered, before any Notes are drawn in it. */
export type MeasureFrame = Pick<
  Measure,
  'timeSig' | 'sigChange' | 'hasClef' | 'isCompound' | 'startTick' | 'endTick'
>;

export interface RenderedNote {
  tick: number;
  note: StaveNote;
  accents?: string[];
  ghosts?: string[];
}
