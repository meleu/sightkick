import { type DrumPart } from './drum-part';
import { DRUMS, type Drum } from './kit';
import { Measure, Note } from './types';

/** The Subdivisions a simple Beat can take, in the order a Beat tries them. */
const SIMPLE_SUBDIVISIONS = [4, 3, 6, 8] as const;
/** The Subdivisions a compound Beat can take, in the order a Beat tries them. */
const COMPOUND_SUBDIVISIONS = [6, 12] as const;

/** One Beat of a Grid, split into its Steps. See GLOSSARY.md. */
export interface GridBeat {
  startTick: number;
  subdivision: number;
  /** The Subdivisions this Beat can take. */
  subdivisions: readonly number[];
  /** The tick of each Step, rounded to an integer. */
  stepTicks: number[];
}

/** A Note as the Grid shows it. See GLOSSARY.md. */
export interface GridNote extends Note {
  /** The index of the Beat the Note is drawn in. */
  beat: number;
  /** The Step the Note is on, or undefined for an Off-grid Note. */
  step?: number;
  /**
   * Where the Note falls in its Beat, from 0 at its start to 1 at the next
   * Beat. A Note charted just before its Beat is below 0.
   */
  position: number;
}

/** A Measure as a Grid. See GLOSSARY.md. */
export interface MeasureGrid {
  /** The Drums of the Kit, one row each. */
  drums: Drum[];
  beats: GridBeat[];
  notes: GridNote[];
}

function beatsPerMeasure({ timeSig: [numerator], isCompound }: Measure) {
  return isCompound ? numerator / 3 : numerator;
}

function stepTicksOf(
  startTick: number,
  beatTicks: number,
  subdivision: number,
) {
  return Array.from({ length: subdivision }, (_, step) =>
    Math.round(startTick + (step * beatTicks) / subdivision),
  );
}

/**
 * How far before a Beat a Note can be charted and still be drawn in it, as a
 * share of the Beat. Notation uses the same tolerance.
 */
const EARLY_TOLERANCE = 1 / 32;

function offGridCount(notes: readonly Note[], stepTicks: readonly number[]) {
  return notes.filter((note) => !stepTicks.includes(note.tick)).length;
}

/**
 * The Measure at this index as a Grid. A Beat takes the Subdivision chosen for
 * it in `subdivisions`, if any. Otherwise it opens with the first Subdivision
 * that puts every Note on a Step, or failing that the one leaving the fewest
 * Off-grid Notes, ties going to the earlier one. A Note is on a Step only when
 * its tick is the Step's tick rounded to an integer, so a Subdivision never
 * moves a Note.
 */
export function measureGrid(
  drumPart: DrumPart,
  index: number,
  subdivisions: readonly (number | undefined)[] = [],
): MeasureGrid {
  const measure = drumPart.measures[index];
  const beatCount = beatsPerMeasure(measure);
  const beatTicks = (measure.endTick - measure.startTick) / beatCount;
  const notes = drumPart.notesIn(index);
  const beatStart = (beat: number) => measure.startTick + beat * beatTicks;
  const beatOf = (note: Note) =>
    Math.min(
      beatCount - 1,
      Math.max(
        0,
        Math.floor(
          (note.tick - measure.startTick) / beatTicks + EARLY_TOLERANCE,
        ),
      ),
    );
  const candidates = measure.isCompound
    ? COMPOUND_SUBDIVISIONS
    : SIMPLE_SUBDIVISIONS;
  const beats = Array.from({ length: beatCount }, (_, beat): GridBeat => {
    const startTick = beatStart(beat);
    const chosen = subdivisions[beat];

    if (chosen !== undefined) {
      return {
        startTick: Math.round(startTick),
        subdivision: chosen,
        subdivisions: candidates,
        stepTicks: stepTicksOf(startTick, beatTicks, chosen),
      };
    }

    const notesInBeat = notes.filter((note) => beatOf(note) === beat);
    const fits = candidates.map((subdivision) => {
      const stepTicks = stepTicksOf(startTick, beatTicks, subdivision);

      return {
        subdivision,
        stepTicks,
        offGrid: offGridCount(notesInBeat, stepTicks),
      };
    });
    const best = fits.reduce((a, b) => (b.offGrid < a.offGrid ? b : a));

    return {
      startTick: Math.round(startTick),
      subdivision: best.subdivision,
      subdivisions: candidates,
      stepTicks: best.stepTicks,
    };
  });

  return {
    drums: DRUMS.filter((drum) => drumPart.kit.codeFor(drum) !== null),
    beats,
    notes: notes.map((note) => {
      const beat = beatOf(note);
      const step = beats[beat].stepTicks.indexOf(note.tick);

      return {
        ...note,
        beat,
        step: step === -1 ? undefined : step,
        position: (note.tick - beatStart(beat)) / beatTicks,
      };
    }),
  };
}
