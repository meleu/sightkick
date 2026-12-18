import { Stave, StaveNote } from 'vexflow';
import { parseChartFile, type NoteEvent } from 'scan-chart';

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
 * One drum as it was charted. This is the glossary's Note; `DrawnNote` above
 * is a drawn chord or rest.
 */
export type ChartedNote = Readonly<Pick<NoteEvent, 'tick' | 'type' | 'flags'>>;

export interface RenderedNote {
  tick: number;
  note: StaveNote;
  accents?: string[];
  ghosts?: string[];
}
