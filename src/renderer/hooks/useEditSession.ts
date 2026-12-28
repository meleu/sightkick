import { useCallback, useMemo, useState } from 'react';
import { DrumPart } from '../../chart-parser/drum-part';
import { Drum } from '../../chart-parser/kit';
import { Note } from '../../chart-parser/types';
import { EditedMeasures } from '../../types';
import {
  EditSession,
  type Articulation,
  type CopiedMeasure,
  type FlamConversionBlocker,
  type NoteWriteResult,
  type NoteIdentity,
  type Tom2ConversionBlocker,
  type Tom2NoteCount,
  type TomSnarePairCount,
  type PasteBlocker,
} from '../services/edit-session';

/** Why the copied Measure can't be pasted, nothing having been copied included. */
export type ClipboardPasteBlocker = PasteBlocker | 'nothing-copied';

interface UseEditSessionOptions {
  /** Edits to pick up when a session starts. */
  stored?: EditedMeasures;
  /** Called after each change, undo and redo included, with every edited Measure of the session. */
  onChange?(measures: EditedMeasures): void;
}

interface UseEditSessionResult {
  /** The Drum part to show and play: the Original Drum part with the edits in place. */
  drumPart: DrumPart | undefined;
  /** Adds a Note, returning the Notes of the same Lane it replaced. */
  addNote(measureIndex: number, tick: number, drum: Drum): readonly Note[];
  removeNote(measureIndex: number, note: NoteIdentity): void;
  /**
   * Writes an Articulation on a Note, adding it on an empty Cell, as
   * `EditSession.writeArticulation` does, returning the Notes of the same Lane
   * it replaced.
   */
  writeArticulation(
    measureIndex: number,
    tick: number,
    drum: Drum,
    articulation: Articulation,
  ): readonly Note[];
  /** Switches a kick Note between the two pedals, as `EditSession.toggleDoubleKick` does. */
  toggleDoubleKick(measureIndex: number, note: NoteIdentity): void;
  /** Undoes the last change to the Notes of this difficulty, and saves. */
  undo(): void;
  /** Redoes the last undone change of this difficulty, and saves. */
  redo(): void;
  canUndo: boolean;
  canRedo: boolean;
  /** Copies a Measure, with its Notes as currently edited, for pasting on any difficulty. */
  copyMeasure(measureIndex: number): void;
  /** Pastes the copied Measure onto a Measure, unless it is blocked, and saves. */
  pasteMeasure(measureIndex: number): void;
  /** Why the copied Measure can't be pasted onto this Measure, or undefined when it can. */
  pasteBlockerFor(measureIndex: number): ClipboardPasteBlocker | undefined;
  /** Puts the Original Drum part's Notes back in one Measure, and saves. */
  revertMeasure(measureIndex: number): void;
  /** Puts the whole Original Drum part back, and saves. */
  revertDrumPart(): void;
  /** Turns every tom 1 + snare pair into a Flam, unless it is blocked, and saves. */
  convertTomSnarePairsToFlams(): void;
  /** How many tom 1 + snare pairs the Drum part has. */
  tomSnarePairCount: TomSnarePairCount;
  /** Why the pairs can't be converted, or undefined when they can. */
  flamConversionBlocker: FlamConversionBlocker | undefined;
  /** Moves every tom 2 to tom 3 where its Lane is free, unless it is blocked, and saves. */
  convertTom2ToTom3(): void;
  /** What converting the tom 2 Notes would do. */
  tom2NoteCount: Tom2NoteCount;
  /** Why the tom 2 Notes can't be converted, or undefined when they can. */
  tom2ConversionBlocker: Tom2ConversionBlocker | undefined;
  /** Whether a Measure's Notes differ from the Original Drum part's. */
  isMeasureEdited(measureIndex: number): boolean;
  /** Whether any Measure's Notes differ from the Original Drum part's. */
  isDrumPartEdited: boolean;
}

/** Stored edits that don't fit the Drum part are left out, so it still plays. */
function startSession(original: DrumPart, stored?: EditedMeasures) {
  if (!stored) {
    return EditSession.start(original);
  }

  try {
    return EditSession.resume(original, stored);
  } catch {
    return EditSession.start(original);
  }
}

/**
 * Connects an EditSession to React. Each Original Drum part, one per
 * difficulty, keeps its own session, so its undo history survives a
 * difficulty switch, as long as `original` is the same object each time its
 * difficulty comes back (`useDrumPart` sees to that). A session starts from
 * the `stored` edits the first time its Drum part is shown. A copied Measure
 * can be pasted on any difficulty. Everything is dropped when the Song closes.
 */
export function useEditSession(
  original: DrumPart | undefined,
  { stored, onChange }: UseEditSessionOptions = {},
): UseEditSessionResult {
  const [sessions, setSessions] = useState(
    () => new Map<DrumPart, EditSession>(),
  );
  const [copied, setCopied] = useState<CopiedMeasure>();
  const session = original && sessions.get(original);

  if (original && !session) {
    setSessions(
      new Map(sessions).set(original, startSession(original, stored)),
    );
  }

  const commit = useCallback(
    (next: EditSession) => {
      if (next === session) {
        return;
      }

      setSessions((current) => new Map(current).set(next.original, next));
      onChange?.(Object.fromEntries(next.editedMeasures));
    },
    [session, onChange],
  );
  /** Commits a written Note, returning the Notes of the same Lane it replaced. */
  const commitWrite = useCallback(
    ({ session: next, replaced }: NoteWriteResult) => {
      commit(next);

      return replaced;
    },
    [commit],
  );
  const addNote = useCallback(
    (measureIndex: number, tick: number, drum: Drum) => {
      if (!session) {
        return [];
      }

      return commitWrite(session.addNote(measureIndex, tick, drum));
    },
    [session, commitWrite],
  );
  const removeNote = useCallback(
    (measureIndex: number, note: NoteIdentity) => {
      if (session) {
        commit(session.removeNote(measureIndex, note));
      }
    },
    [session, commit],
  );
  const writeArticulation = useCallback(
    (
      measureIndex: number,
      tick: number,
      drum: Drum,
      articulation: Articulation,
    ) => {
      if (!session) {
        return [];
      }

      return commitWrite(
        session.writeArticulation(measureIndex, tick, drum, articulation),
      );
    },
    [session, commitWrite],
  );
  const toggleDoubleKick = useCallback(
    (measureIndex: number, note: NoteIdentity) => {
      if (session) {
        commit(session.toggleDoubleKick(measureIndex, note));
      }
    },
    [session, commit],
  );
  const undo = useCallback(() => {
    if (session) {
      commit(session.undo());
    }
  }, [session, commit]);
  const redo = useCallback(() => {
    if (session) {
      commit(session.redo());
    }
  }, [session, commit]);
  const copyMeasure = useCallback(
    (measureIndex: number) => {
      if (session) {
        setCopied(session.copyMeasure(measureIndex));
      }
    },
    [session],
  );
  const pasteMeasure = useCallback(
    (measureIndex: number) => {
      if (session && copied) {
        commit(session.pasteMeasure(measureIndex, copied));
      }
    },
    [session, copied, commit],
  );
  const pasteBlockerFor = useCallback(
    (measureIndex: number): ClipboardPasteBlocker | undefined => {
      if (!session || !copied) {
        return 'nothing-copied';
      }

      return session.pasteBlockerFor(measureIndex, copied);
    },
    [session, copied],
  );
  const revertMeasure = useCallback(
    (measureIndex: number) => {
      if (session) {
        commit(session.revertMeasure(measureIndex));
      }
    },
    [session, commit],
  );
  const revertDrumPart = useCallback(() => {
    if (session) {
      commit(session.revertDrumPart());
    }
  }, [session, commit]);
  const convertTomSnarePairsToFlams = useCallback(() => {
    if (session) {
      commit(session.convertTomSnarePairsToFlams());
    }
  }, [session, commit]);
  const tomSnarePairCount = useMemo(
    () => session?.countTomSnarePairs() ?? { pairs: 0, measures: 0 },
    [session],
  );
  const flamConversionBlocker = useMemo(
    () => (session ? session.flamConversionBlocker : 'no-pairs'),
    [session],
  );
  const convertTom2ToTom3 = useCallback(() => {
    if (session) {
      commit(session.convertTom2ToTom3());
    }
  }, [session, commit]);
  const tom2NoteCount = useMemo(
    () =>
      session?.countTom2Notes() ?? {
        moving: 0,
        measures: 0,
        staying: 0,
        existingTom3: 0,
      },
    [session],
  );
  const tom2ConversionBlocker = useMemo(
    () => (session ? session.tom2ConversionBlocker : 'no-tom2'),
    [session],
  );
  const isMeasureEdited = useCallback(
    (measureIndex: number) => session?.isMeasureEdited(measureIndex) ?? false,
    [session],
  );

  return {
    drumPart: session?.drumPart ?? original,
    addNote,
    removeNote,
    writeArticulation,
    toggleDoubleKick,
    undo,
    redo,
    canUndo: session?.canUndo ?? false,
    canRedo: session?.canRedo ?? false,
    copyMeasure,
    pasteMeasure,
    pasteBlockerFor,
    revertMeasure,
    revertDrumPart,
    convertTomSnarePairsToFlams,
    tomSnarePairCount,
    flamConversionBlocker,
    convertTom2ToTom3,
    tom2NoteCount,
    tom2ConversionBlocker,
    isMeasureEdited,
    isDrumPartEdited: session?.isDrumPartEdited ?? false,
  };
}
