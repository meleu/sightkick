import { DrumPart } from '../../../chart-parser/drum-part';
import { Drum } from '../../../chart-parser/kit';
import { Note } from '../../../chart-parser/types';
import { EditedMeasures } from '../../../types';

/** What adding a Note did: the session it made, and any Notes it replaced. */
export interface AddNoteResult {
  session: EditSession;
  /** The Notes on other Drums of the same Lane that the new Note took the place of. */
  replaced: readonly Note[];
}

/**
 * The drummer's edits to one Original Drum part, and the Drum part they make.
 * It is immutable: every edit returns a new session.
 */
export class EditSession {
  private constructor(
    readonly original: DrumPart,
    /** The current Drum part: the Original Drum part with every edited Measure in place. */
    readonly drumPart: DrumPart,
    /** The Notes of each edited Measure, by Measure index. */
    readonly editedMeasures: ReadonlyMap<number, readonly Note[]>,
  ) {}

  static start(original: DrumPart): EditSession {
    return new EditSession(original, original, new Map());
  }

  /**
   * Picks up stored edits: `measures` holds the Notes of each edited Measure
   * by Measure index, as Player data keeps them. Throws when a stored Note
   * doesn't fit `original`.
   */
  static resume(original: DrumPart, measures: EditedMeasures): EditSession {
    return Object.entries(measures).reduce(
      (session, [index, notes]) => session.withNotesIn(Number(index), notes),
      EditSession.start(original),
    );
  }

  /**
   * Adds a plain Note for `drum` at `tick` in Measure `measureIndex`. Any Note
   * on another Drum of the same Lane at that exact tick is removed, since a
   * Lane holds one Note at a moment.
   */
  addNote(measureIndex: number, tick: number, drum: Drum): AddNoteResult {
    const notes = this.drumPart.notesIn(measureIndex);
    const sharingLane = new Set(this.original.kit.drumsSharingLane(drum));
    const replaced = notes.filter(
      (other) => other.tick === tick && sharingLane.has(other.drum),
    );
    const added: Note = {
      tick,
      drum,
      accent: false,
      ghost: false,
      doubleKick: false,
      flam: false,
    };

    return {
      session: this.withNotesIn(measureIndex, [
        ...notes.filter((other) => !replaced.includes(other)),
        added,
      ]),
      replaced,
    };
  }

  /**
   * Removes the Note for `note`'s Drum at its tick from Measure
   * `measureIndex`, telling a double kick apart from a kick. The Measure stays
   * even when no Notes are left in it.
   */
  removeNote(
    measureIndex: number,
    note: Pick<Note, 'tick' | 'drum' | 'doubleKick'>,
  ): EditSession {
    return this.withNotesIn(
      measureIndex,
      this.drumPart
        .notesIn(measureIndex)
        .filter(
          (other) =>
            other.tick !== note.tick ||
            other.drum !== note.drum ||
            other.doubleKick !== note.doubleKick,
        ),
    );
  }

  private withNotesIn(
    measureIndex: number,
    notes: readonly Note[],
  ): EditSession {
    const drumPart = this.drumPart.withNotesIn(measureIndex, notes);
    const editedMeasures = new Map(this.editedMeasures);

    editedMeasures.set(measureIndex, drumPart.notesIn(measureIndex));

    return new EditSession(this.original, drumPart, editedMeasures);
  }
}
