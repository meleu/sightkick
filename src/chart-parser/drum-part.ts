import { Difficulty, noteFlags, parseChartFile } from 'scan-chart';
import { lowerBound } from '../lowerBound';
import {
  kitForChart,
  PRO_KIT,
  type ChartNoteCode,
  type Drum,
  type Kit,
} from './kit';
import {
  Notation,
  layoutMeasures,
  noteMeasureFinder,
  readFlams,
} from './notation';
import { secondsToTicks, ticksToSeconds } from './timing';
import {
  Measure,
  MeasureFrame,
  Note,
  ParsedChart,
  TimeSignature,
  Timing,
} from './types';

export interface DrumPartFile {
  fileData: Buffer | Uint8Array;
  format: 'mid' | 'chart';
  proDrums: boolean;
  fiveLaneDrums: boolean;
  difficulty: Difficulty;
}

/** Everything a Drum part is notated from. */
export interface DrumPartSource extends Timing {
  timeSignatures: readonly TimeSignature[];
  kit: Kit;
  notes: readonly Note[];
  /**
   * The tick the Measures run up to. Defaults to just after the last Note.
   */
  endTick?: number;
}

interface DrumPartData extends Timing {
  measures: readonly Measure[];
  /** Defaults to the pro Kit. */
  kit?: Kit;
  /** The Notes in each Measure, by Measure index. Defaults to none. */
  notes?: readonly (readonly Note[])[];
  /** See `Notation.tupletIdStarts`. Defaults to every Measure starting at 0. */
  tupletIdStarts?: readonly number[];
}

/** The tick just after the last of these, or 0 when there are none. */
function tickAfter(events: readonly { tick: number }[]): number {
  return events.reduce((end, event) => Math.max(end, event.tick + 1), 0);
}

function byTick(notes: readonly Note[]): Note[] {
  return [...notes].sort((a, b) => a.tick - b.tick);
}

/**
 * The Drum a Chart's Note is really played on, or null when the Kit can't write
 * it. A Disco flip writes the snare and hihat in each other's Lanes, so its
 * Notes are read back onto the other Drum. A Kit with no hihat writes it as a
 * tom 1.
 */
function drumPlayed(kit: Kit, code: ChartNoteCode): Drum | null {
  const drum = kit.drumOf(code);

  if ((code.flags & noteFlags.disco) === 0) {
    return drum;
  }

  if (drum === 'snare') {
    return kit.codeFor('hihat') === null ? 'tom1' : 'hihat';
  }

  return drum === 'hihat' || drum === 'tom1' ? 'snare' : drum;
}

/** The same Measure, with its tuplets numbered `shift` further on. */
function shiftTuplets(measure: Measure, shift: number): Measure {
  if (shift === 0 || measure.tuplets.length === 0) {
    return measure;
  }

  return {
    ...measure,
    notes: measure.notes.map((note) =>
      note.tupletId === undefined
        ? note
        : { ...note, tupletId: note.tupletId + shift },
    ),
    tuplets: measure.tuplets.map((t) => ({ ...t, id: t.id + shift })),
  };
}

/**
 * What the drummer plays in a Chart at one difficulty. It never changes in
 * place: to update anything, replace the whole Drum part. Times count from its
 * own start, so they don't include the Song's audio delay.
 *
 * Its Measures are fixed when it is made. Changing the Notes in one Measure
 * re-notates only that Measure, and never adds, removes or moves one.
 */
export class DrumPart {
  readonly measures: readonly Measure[];
  readonly endSeconds: number;
  readonly kit: Kit;
  private readonly timing: Timing;
  private readonly notes: readonly (readonly Note[])[];
  private readonly tupletIdStarts: readonly number[];
  /** Built on first use, as most Drum parts never need it. */
  private noteMeasureOf?: (tick: number) => number | undefined;

  /**
   * A Drum part whose Measures are already drawn. Use `open` or `fromNotes` to
   * notate one.
   */
  constructor({
    resolution,
    tempos,
    measures,
    kit,
    notes,
    tupletIdStarts,
  }: DrumPartData) {
    this.timing = { resolution, tempos };
    this.measures = measures;
    this.kit = kit ?? PRO_KIT;
    this.notes = notes ?? [];
    this.tupletIdStarts =
      tupletIdStarts ?? new Array(measures.length + 1).fill(0);

    const lastMeasure = measures[measures.length - 1];

    this.endSeconds = lastMeasure ? this.tickToSeconds(lastMeasure.endTick) : 0;
  }

  /**
   * Throws if the file can't be parsed, or has no drum part at this difficulty.
   */
  static open({
    fileData,
    format,
    proDrums,
    fiveLaneDrums,
    difficulty,
  }: DrumPartFile): DrumPart {
    try {
      const chart = parseChartFile(new Uint8Array(fileData), format, {
        pro_drums: proDrums,
        five_lane_drums: fiveLaneDrums,
      });

      return DrumPart.fromChart(chart, fiveLaneDrums, difficulty);
    } catch (cause) {
      throw new Error('Could not open the drum part', { cause });
    }
  }

  /**
   * Reads a parsed Chart once, translating its Notes through its Kit and
   * undoing its Disco flips. Notes that fit no Drum in the Kit are dropped, but
   * still count towards how many Measures there are.
   */
  static fromChart(
    chart: ParsedChart,
    fiveLaneDrums: boolean,
    difficulty: Difficulty = 'expert',
  ): DrumPart {
    const partData = chart.trackData.find(
      (t) => t.instrument === 'drums' && t.difficulty === difficulty,
    );

    if (!partData) {
      throw new Error('no drum part');
    }

    const kit = kitForChart(chart, fiveLaneDrums);
    const events = partData.noteEventGroups.flat();
    const notes = events.flatMap((event): Note[] => {
      const drum = drumPlayed(kit, event);

      return drum === null
        ? []
        : [
            {
              tick: event.tick,
              drum,
              accent: (event.flags & noteFlags.accent) !== 0,
              ghost: (event.flags & noteFlags.ghost) !== 0,
              doubleKick:
                drum === 'kick' && (event.flags & noteFlags.doubleKick) !== 0,
              flam: (event.flags & noteFlags.flam) !== 0,
            },
          ];
    });

    return DrumPart.fromNotes({
      resolution: chart.resolution,
      tempos: chart.tempos,
      timeSignatures: chart.timeSignatures,
      kit,
      notes,
      endTick: tickAfter(events),
    });
  }

  /** Lays out the Measures and notates the Notes in them. */
  static fromNotes({
    resolution,
    tempos,
    timeSignatures,
    kit,
    notes,
    endTick,
  }: DrumPartSource): DrumPart {
    const frames = layoutMeasures(
      timeSignatures,
      endTick ?? tickAfter(notes),
      resolution,
    );

    return DrumPart.notate(
      { resolution, tempos },
      kit,
      frames,
      readFlams(frames, resolution, byTick(notes)),
    );
  }

  private static notate(
    timing: Timing,
    kit: Kit,
    frames: readonly MeasureFrame[],
    sortedNotes: readonly Note[],
  ): DrumPart {
    const { measures, tupletIdStarts } = new Notation({
      ...timing,
      frames,
      notes: sortedNotes,
    });
    const measureOf = noteMeasureFinder(frames, timing.resolution);
    const notes = frames.map((): Note[] => []);

    sortedNotes.forEach((note) => {
      const index = measureOf(note.tick);

      if (index !== undefined) {
        notes[index].push(note);
      }
    });

    return new DrumPart({ ...timing, kit, measures, notes, tupletIdStarts });
  }

  tickToSeconds(tick: number): number {
    return ticksToSeconds(tick, this.timing.resolution, this.timing.tempos);
  }

  secondsToTick(seconds: number): number {
    return secondsToTicks(seconds, this.timing.resolution, this.timing.tempos);
  }

  /**
   * The index of the measure at this tick, or undefined outside the Drum part.
   * Where a time signature change makes measures overlap, the later one wins.
   */
  measureIndexAt(tick: number): number | undefined {
    const firstAfter = lowerBound(
      this.measures.length,
      (i) => this.measures[i].startTick > tick,
    );
    const index = firstAfter - 1;

    return index >= 0 && tick < this.measures[index].endTick
      ? index
      : undefined;
  }

  /**
   * The index of the Measure a Note at this tick is drawn in, or undefined
   * outside the Drum part. Unlike `measureIndexAt`, a tick charted just before
   * a barline belongs to the Measure after it.
   */
  measureIndexOfNote(tick: number): number | undefined {
    const lastMeasure = this.measures.at(-1);

    if (tick < 0 || tick >= (lastMeasure?.endTick ?? 0)) {
      return undefined;
    }

    this.noteMeasureOf ??= noteMeasureFinder(
      this.measures,
      this.timing.resolution,
    );

    return this.noteMeasureOf(tick);
  }

  measureAt(tick: number): Measure | undefined {
    const index = this.measureIndexAt(tick);

    return index === undefined ? undefined : this.measures[index];
  }

  /** The Notes drawn in the Measure at this index, in tick order. */
  notesIn(index: number): readonly Note[] {
    return this.notes[index] ?? [];
  }

  /**
   * A Drum part with these Notes in place of the Measure's own. It keeps
   * exactly these Notes: a Flam is one Note with its flam flag set, and two
   * close strokes on the same Drum stay two Notes, which notation still draws
   * as a grace note on the later one (see `resolveNearCoincidence`). It draws
   * the same as notating the whole Drum part again from its Notes.
   *
   * That rests on one rule of notation: no notation state crosses a Measure,
   * except the tuplet ids, which are numbered across the whole Drum part. A
   * Measure's notes, rests and tuplets depend only on its own frame and Notes,
   * and its tempo mark only on the tempos. So only this Measure is notated
   * again, and the tuplets after it are renumbered. A change to notation that
   * breaks the rule must notate every Measure here instead.
   */
  withNotesIn(index: number, notes: readonly Note[]): DrumPart {
    notes.forEach(({ tick, drum, doubleKick }) => {
      if (this.measureIndexOfNote(tick) !== index) {
        throw new Error(`A Note at tick ${tick} isn't in Measure ${index}`);
      }

      if (this.kit.codeFor(drum) === null) {
        throw new Error(
          `A Note at tick ${tick} is for ${drum}, which isn't in the Kit`,
        );
      }

      if (doubleKick && drum !== 'kick') {
        throw new Error(`A Note at tick ${tick} is a double kick on ${drum}`);
      }
    });

    const sortedNotes = byTick(notes);
    // Notated without tempos, as its tempo mark doesn't depend on its Notes.
    const notation = new Notation({
      resolution: this.timing.resolution,
      frames: [this.measures[index]],
      notes: sortedNotes,
      firstTupletId: this.tupletIdStarts[index],
    });
    const [drawn] = notation.measures;
    const { tempo } = this.measures[index];
    const shift = notation.tupletIdStarts[1] - this.tupletIdStarts[index + 1];

    return new DrumPart({
      ...this.timing,
      kit: this.kit,
      measures: this.measures.map((measure, i) => {
        if (i === index) {
          return tempo ? { ...drawn, tempo } : drawn;
        }

        return i < index ? measure : shiftTuplets(measure, shift);
      }),
      notes: this.measures.map((_, i) =>
        i === index ? sortedNotes : this.notesIn(i),
      ),
      tupletIdStarts: this.tupletIdStarts.map((start, i) =>
        i <= index ? start : start + shift,
      ),
    });
  }
}
