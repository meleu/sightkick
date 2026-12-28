import { DrumPart } from '../../../chart-parser/drum-part';
import { Drum } from '../../../chart-parser/kit';
import { MeasureFrame, Note } from '../../../chart-parser/types';
import { EditedMeasures } from '../../../types';

/**
 * What tells one Note from another: its Drum and tick, a double kick told
 * apart from a kick.
 */
export type NoteIdentity = Pick<Note, 'tick' | 'drum' | 'doubleKick'>;

/** How a Note is struck. See GLOSSARY.md. */
export type Articulation = 'normal' | 'accent' | 'ghost' | 'flam';

/**
 * The one Articulation `note` is struck with. An accented or ghosted Flam
 * from the Chart is a Flam.
 */
export function articulationOf(note: Note): Articulation {
  if (note.flam) {
    return 'flam';
  }

  if (note.ghost) {
    return 'ghost';
  }

  return note.accent ? 'accent' : 'normal';
}

/** What writing a Note did: the session it made, and any Notes it replaced. */
export interface NoteWriteResult {
  session: EditSession;
  /** The Notes on other Drums of the same Lane that the new Note took the place of. */
  replaced: readonly Note[];
}

/**
 * A Measure as it was copied: its Notes as currently edited, and the frame
 * they were written in.
 */
export type CopiedMeasure = Readonly<
  Pick<MeasureFrame, 'startTick' | 'timeSig'>
> & {
  readonly notes: readonly Note[];
};

/** Why a copied Measure can't be pasted onto a Measure. */
export type PasteBlocker =
  /** The two Measures have different time signatures. */
  | 'time-signature'
  /** A copied Note is for a Drum the Kit doesn't have. */
  | 'missing-drum'
  /**
   * A copied Note would be drawn in another Measure, or before the Drum part
   * starts. A Note charted just before a barline, or a Measure cut short by a
   * time signature change, can do that.
   */
  | 'outside-measure';

/** Why the tom 1 + snare pairs of a Drum part can't be converted to Flams. */
export type FlamConversionBlocker =
  /** The Kit has no tom 1. */
  | 'no-tom1'
  /** The Kit writes every yellow Note on tom 1, hihats included. */
  | 'ambiguous-tom1'
  /** No tom 1 and snare are written at the same tick. */
  | 'no-pairs';

/** How many tom 1 + snare pairs a Drum part has, and in how many Measures. */
export interface TomSnarePairCount {
  pairs: number;
  measures: number;
}

/** Why the tom 2 Notes of a Drum part can't be converted to tom 3. */
export type Tom2ConversionBlocker =
  /** The Kit has no tom 1, so tom 2 is its high tom. */
  | 'no-tom1'
  /** The Kit writes every blue Note on tom 2, rides included. */
  | 'ambiguous-tom2'
  /** No tom 2 is written. */
  | 'no-tom2'
  /** Every tom 2 is at the same tick as another Note of tom 3's Lane. */
  | 'lane-taken';

/** What converting the tom 2 Notes of a Drum part to tom 3 would do. */
export interface Tom2NoteCount {
  /** The tom 2 Notes that move to tom 3. */
  moving: number;
  /** The Measures those Notes are in. */
  measures: number;
  /** The tom 2 Notes that stay, as tom 3's Lane is taken at their tick. */
  staying: number;
  /** The tom 3 Notes already written. */
  existingTom3: number;
}

/** The Notes a session holds at one point in its history. */
interface Snapshot {
  drumPart: DrumPart;
  editedMeasures: ReadonlyMap<number, readonly Note[]>;
}

/**
 * The drummer's edits to one Original Drum part, and the Drum part they make.
 * It is immutable: every edit returns a new session, which remembers the
 * Notes before each change so it can be undone and redone.
 */
export class EditSession {
  private constructor(
    readonly original: DrumPart,
    /** The current Drum part: the Original Drum part with every edited Measure in place. */
    readonly drumPart: DrumPart,
    /** The Notes of each edited Measure, by Measure index. */
    readonly editedMeasures: ReadonlyMap<number, readonly Note[]>,
    /** Earlier Notes, the latest last. */
    private readonly past: readonly Snapshot[] = [],
    /** Undone Notes, the latest undone last. */
    private readonly future: readonly Snapshot[] = [],
  ) {}

  static start(original: DrumPart): EditSession {
    return new EditSession(original, original, new Map());
  }

  /** Goes back to the Notes before the last change, or stays when there is none. */
  undo(): EditSession {
    const previous = this.past.at(-1);

    if (!previous) {
      return this;
    }

    return new EditSession(
      this.original,
      previous.drumPart,
      previous.editedMeasures,
      this.past.slice(0, -1),
      [...this.future, this.snapshot()],
    );
  }

  /** Brings back the last undone change, or stays when there is none. */
  redo(): EditSession {
    const next = this.future.at(-1);

    if (!next) {
      return this;
    }

    return new EditSession(
      this.original,
      next.drumPart,
      next.editedMeasures,
      [...this.past, this.snapshot()],
      this.future.slice(0, -1),
    );
  }

  /**
   * Picks up stored edits: `measures` holds the Notes of each edited Measure
   * by Measure index, as Player data keeps them. Throws when a stored Note
   * doesn't fit `original`. The stored edits come from an earlier visit, so
   * there is nothing to undo.
   */
  static resume(original: DrumPart, measures: EditedMeasures): EditSession {
    const resumed = Object.entries(measures).reduce(
      (session, [index, notes]) => session.withNotesIn(Number(index), notes),
      EditSession.start(original),
    );

    return new EditSession(original, resumed.drumPart, resumed.editedMeasures);
  }

  /** Whether there is a change to undo. */
  get canUndo(): boolean {
    return this.past.length > 0;
  }

  /** Whether there is an undone change to redo. */
  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /** Whether any Measure's Notes differ from the Original Drum part's. */
  get isDrumPartEdited(): boolean {
    return this.editedMeasures.size > 0;
  }

  /** Whether Measure `measureIndex`'s Notes differ from the Original Drum part's. */
  isMeasureEdited(measureIndex: number): boolean {
    return this.editedMeasures.has(measureIndex);
  }

  /**
   * Adds a plain Note for `drum` at `tick` in Measure `measureIndex`. Any Note
   * on another Drum of the same Lane at that exact tick is removed, since a
   * Lane holds one Note at a moment.
   */
  addNote(measureIndex: number, tick: number, drum: Drum): NoteWriteResult {
    return this.withAddedNote(measureIndex, tick, drum, 'normal');
  }

  /**
   * Removes the Note for `note`'s Drum at its tick from Measure
   * `measureIndex`, telling a double kick apart from a kick. The Measure stays
   * even when no Notes are left in it.
   */
  removeNote(measureIndex: number, note: NoteIdentity): EditSession {
    return this.withNotesIn(
      measureIndex,
      this.drumPart
        .notesIn(measureIndex)
        .filter((other) => !isSameNote(other, note)),
    );
  }

  /**
   * Writes `articulation` on the Note for `drum` at `tick` in Measure
   * `measureIndex`, so it is struck that way and no other. On an empty Cell
   * it adds that Note, as `addNote` does. Writing the Articulation a Note
   * already has leaves the session as it is. It is for any Drum but kick,
   * whose Notes the drummer only switches between pedals with
   * `toggleDoubleKick`.
   */
  writeArticulation(
    measureIndex: number,
    tick: number,
    drum: Drum,
    articulation: Articulation,
  ): NoteWriteResult {
    const notes = this.drumPart.notesIn(measureIndex);
    const written = notes.find((other) =>
      isSameNote(other, { tick, drum, doubleKick: false }),
    );

    if (!written) {
      return this.withAddedNote(measureIndex, tick, drum, articulation);
    }

    const next = { ...written, ...ARTICULATION_MARKS[articulation] };

    if (noteKey(next) === noteKey(written)) {
      return { session: this, replaced: [] };
    }

    return {
      session: this.withNotesIn(measureIndex, [
        ...notes.filter((other) => other !== written),
        next,
      ]),
      replaced: [],
    };
  }

  /**
   * Switches the kick Note `note` in Measure `measureIndex` between the two
   * pedals, unless the other pedal's Note is already at its tick. Its
   * Articulation stays as it is.
   */
  toggleDoubleKick(measureIndex: number, note: NoteIdentity): EditSession {
    const notes = this.drumPart.notesIn(measureIndex);
    const toggled = notes.find((other) => isSameNote(other, note));

    if (!toggled) {
      return this;
    }

    const next = { ...toggled, doubleKick: !toggled.doubleKick };

    if (notes.some((other) => isSameNote(other, next))) {
      return this;
    }

    return this.withNotesIn(measureIndex, [
      ...notes.filter((other) => other !== toggled),
      next,
    ]);
  }

  /** Copies Measure `measureIndex` with its Notes as currently edited. */
  copyMeasure(measureIndex: number): CopiedMeasure {
    const { startTick, timeSig } = this.drumPart.measures[measureIndex];

    return {
      startTick,
      timeSig,
      notes: this.drumPart.notesIn(measureIndex),
    };
  }

  /**
   * Puts the `copied` Notes in place of every Note in Measure `measureIndex`,
   * Off-grid Notes included, each moved by as many ticks as the Measure
   * starts after the copied one.
   */
  pasteMeasure(measureIndex: number, copied: CopiedMeasure): EditSession {
    if (this.pasteBlockerFor(measureIndex, copied)) {
      return this;
    }

    const shift = this.shiftOnto(measureIndex, copied);

    return this.withNotesIn(
      measureIndex,
      copied.notes.map((note) => ({ ...note, tick: note.tick + shift })),
    );
  }

  /**
   * Why `copied` can't be pasted onto Measure `measureIndex`, or undefined
   * when it can.
   */
  pasteBlockerFor(
    measureIndex: number,
    copied: CopiedMeasure,
  ): PasteBlocker | undefined {
    const [numerator, denominator] =
      this.drumPart.measures[measureIndex].timeSig;

    if (copied.timeSig[0] !== numerator || copied.timeSig[1] !== denominator) {
      return 'time-signature';
    }

    if (
      copied.notes.some(({ drum }) => this.original.kit.codeFor(drum) === null)
    ) {
      return 'missing-drum';
    }

    const shift = this.shiftOnto(measureIndex, copied);

    if (
      copied.notes.some(
        ({ tick }) =>
          this.drumPart.measureIndexOfNote(tick + shift) !== measureIndex,
      )
    ) {
      return 'outside-measure';
    }

    return undefined;
  }

  /** How many ticks `copied`'s Notes move by when pasted onto Measure `measureIndex`. */
  private shiftOnto(measureIndex: number, copied: CopiedMeasure): number {
    return this.drumPart.measures[measureIndex].startTick - copied.startTick;
  }

  /** Puts the Original Drum part's Notes back in Measure `measureIndex`. */
  revertMeasure(measureIndex: number): EditSession {
    if (!this.isMeasureEdited(measureIndex)) {
      return this;
    }

    return this.withNotesIn(measureIndex, this.original.notesIn(measureIndex));
  }

  /** Puts the Original Drum part back, leaving no Measure edited. */
  revertDrumPart(): EditSession {
    if (!this.isDrumPartEdited) {
      return this;
    }

    return new EditSession(this.original, this.original, new Map(), [
      ...this.past,
      this.snapshot(),
    ]);
  }

  /** Counts the tom 1 + snare pairs of the Drum part as currently edited. */
  countTomSnarePairs(): TomSnarePairCount {
    const pairsPerMeasure = this.drumPart.measures
      .map((_, index) => tomSnarePairTicksIn(this.drumPart.notesIn(index)).size)
      .filter((pairs) => pairs > 0);

    return {
      pairs: pairsPerMeasure.reduce((total, pairs) => total + pairs, 0),
      measures: pairsPerMeasure.length,
    };
  }

  /** Why `convertTomSnarePairsToFlams` can't convert anything, or undefined when it can. */
  get flamConversionBlocker(): FlamConversionBlocker | undefined {
    const { kit } = this.original;

    if (kit.codeFor('tom1') === null) {
      return 'no-tom1';
    }

    if (kit.codeFor('hihat') === null) {
      return 'ambiguous-tom1';
    }

    return this.countTomSnarePairs().pairs === 0 ? 'no-pairs' : undefined;
  }

  /**
   * Turns every tom 1 and snare written at the same tick into one plain snare
   * Flam, in the whole Drum part as currently edited, unless it is blocked. It
   * is a single change to undo.
   */
  convertTomSnarePairsToFlams(): EditSession {
    if (this.flamConversionBlocker) {
      return this;
    }

    return this.withEveryMeasure((notes) => {
      const pairTicks = tomSnarePairTicksIn(notes);

      return pairTicks.size === 0
        ? notes
        : notes
            .filter(({ tick, drum }) => drum !== 'tom1' || !pairTicks.has(tick))
            .map((note) =>
              note.drum === 'snare' && pairTicks.has(note.tick)
                ? { ...note, ...ARTICULATION_MARKS.flam }
                : note,
            );
    });
  }

  /** Counts what `convertTom2ToTom3` would do to the Drum part as currently edited. */
  countTom2Notes(): Tom2NoteCount {
    const count: Tom2NoteCount = {
      moving: 0,
      measures: 0,
      staying: 0,
      existingTom3: 0,
    };

    this.drumPart.measures.forEach((_, index) => {
      const notes = this.drumPart.notesIn(index);
      const { moving, staying } = this.splitTom2Notes(notes);

      count.moving += moving.length;
      count.measures += moving.length > 0 ? 1 : 0;
      count.staying += staying.length;
      count.existingTom3 += notes.filter(({ drum }) => drum === 'tom3').length;
    });

    return count;
  }

  /** Why `convertTom2ToTom3` can't convert anything, or undefined when it can. */
  get tom2ConversionBlocker(): Tom2ConversionBlocker | undefined {
    const { kit } = this.original;

    if (kit.codeFor('tom1') === null) {
      return 'no-tom1';
    }

    if (kit.codeFor('ride') === null) {
      return 'ambiguous-tom2';
    }

    const { moving, staying } = this.countTom2Notes();

    if (moving > 0) {
      return undefined;
    }

    return staying > 0 ? 'lane-taken' : 'no-tom2';
  }

  /**
   * Moves every tom 2 to tom 3, marks and all, in the whole Drum part as
   * currently edited, unless it is blocked. One written at the same tick as
   * another Note of tom 3's Lane stays, since a Lane holds one Note at a
   * moment. It is a single change to undo.
   */
  convertTom2ToTom3(): EditSession {
    if (this.tom2ConversionBlocker) {
      return this;
    }

    return this.withEveryMeasure((notes) => {
      const { moving } = this.splitTom2Notes(notes);

      return moving.length === 0
        ? notes
        : notes.map((note) =>
            moving.includes(note) ? { ...note, drum: 'tom3' } : note,
          );
    });
  }

  /** The tom 2 Notes among `notes` that can move to tom 3, and those that must stay. */
  private splitTom2Notes(notes: readonly Note[]): {
    moving: readonly Note[];
    staying: readonly Note[];
  } {
    const lane: ReadonlySet<Drum> = new Set<Drum>([
      'tom3',
      ...this.original.kit.drumsSharingLane('tom3'),
    ]);
    const takenTicks = new Set(
      notes.filter(({ drum }) => lane.has(drum)).map(({ tick }) => tick),
    );
    const tom2Notes = notes.filter(({ drum }) => drum === 'tom2');

    return {
      moving: tom2Notes.filter(({ tick }) => !takenTicks.has(tick)),
      staying: tom2Notes.filter(({ tick }) => takenTicks.has(tick)),
    };
  }

  /**
   * Rewrites the Notes of each Measure of the Drum part with `rewrite`, as a
   * single change to undo. A Measure whose Notes it returns as they were is
   * left alone.
   */
  private withEveryMeasure(
    rewrite: (notes: readonly Note[]) => readonly Note[],
  ): EditSession {
    const rewritten = this.drumPart.measures.reduce<EditSession>(
      (session, _, index) => {
        const notes = this.drumPart.notesIn(index);
        const next = rewrite(notes);

        return next === notes ? session : session.withNotesIn(index, next);
      },
      this,
    );

    return new EditSession(
      this.original,
      rewritten.drumPart,
      rewritten.editedMeasures,
      [...this.past, this.snapshot()],
    );
  }

  /**
   * Adds a Note struck with `articulation`, removing any Note on another Drum
   * of the same Lane at that exact tick, since a Lane holds one Note at a
   * moment.
   */
  private withAddedNote(
    measureIndex: number,
    tick: number,
    drum: Drum,
    articulation: Articulation,
  ): NoteWriteResult {
    const notes = this.drumPart.notesIn(measureIndex);
    const sharingLane = new Set(this.original.kit.drumsSharingLane(drum));
    const replaced = notes.filter(
      (other) => other.tick === tick && sharingLane.has(other.drum),
    );
    const added: Note = {
      tick,
      drum,
      doubleKick: false,
      ...ARTICULATION_MARKS[articulation],
    };

    return {
      session: this.withNotesIn(measureIndex, [
        ...notes.filter((other) => !replaced.includes(other)),
        added,
      ]),
      replaced,
    };
  }

  private withNotesIn(
    measureIndex: number,
    notes: readonly Note[],
  ): EditSession {
    const drumPart = this.drumPart.withNotesIn(measureIndex, notes);
    const notesNow = drumPart.notesIn(measureIndex);
    const editedMeasures = new Map(this.editedMeasures);

    // A Measure back to the Original Drum part's Notes, by any route, is no
    // longer edited.
    if (isSameNoteSet(notesNow, this.original.notesIn(measureIndex))) {
      editedMeasures.delete(measureIndex);
    } else {
      editedMeasures.set(measureIndex, notesNow);
    }

    return new EditSession(this.original, drumPart, editedMeasures, [
      ...this.past,
      this.snapshot(),
    ]);
  }

  private snapshot(): Snapshot {
    return { drumPart: this.drumPart, editedMeasures: this.editedMeasures };
  }
}

/** The ticks where `notes` hold both a tom 1 and a snare. */
function tomSnarePairTicksIn(notes: readonly Note[]): ReadonlySet<number> {
  const tom1Ticks = new Set(
    notes.filter(({ drum }) => drum === 'tom1').map(({ tick }) => tick),
  );

  return new Set(
    notes
      .filter(({ tick, drum }) => drum === 'snare' && tom1Ticks.has(tick))
      .map(({ tick }) => tick),
  );
}

/** Whether `a` and `b` hold the same Notes, articulations included, in whatever order. */
function isSameNoteSet(a: readonly Note[], b: readonly Note[]): boolean {
  if (a.length !== b.length) {
    return false;
  }

  const keys = (notes: readonly Note[]) => notes.map(noteKey).sort();
  const bKeys = keys(b);

  return keys(a).every((key, i) => key === bKeys[i]);
}

/** A Note's tick, Drum and every articulation, as a comparable key. */
function noteKey(note: Note): string {
  return JSON.stringify([
    note.tick,
    note.drum,
    note.accent,
    note.ghost,
    note.doubleKick,
    note.flam,
  ]);
}

function isSameNote(a: NoteIdentity, b: NoteIdentity): boolean {
  return (
    a.tick === b.tick && a.drum === b.drum && a.doubleKick === b.doubleKick
  );
}

/** The marks a Note struck with each Articulation carries. */
const ARTICULATION_MARKS: Record<
  Articulation,
  Pick<Note, 'accent' | 'ghost' | 'flam'>
> = {
  normal: { accent: false, ghost: false, flam: false },
  accent: { accent: true, ghost: false, flam: false },
  ghost: { accent: false, ghost: true, flam: false },
  flam: { accent: false, ghost: false, flam: true },
};
