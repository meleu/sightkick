import { useCallback, useState } from 'react';
import { DrumPart } from '../../chart-parser/drum-part';
import { Drum } from '../../chart-parser/kit';
import { Note } from '../../chart-parser/types';
import { EditedMeasures } from '../../types';
import { EditSession, type NoteIdentity } from '../services/edit-session';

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
  /** Writes the Note's next articulation, as `EditSession.cycleArticulation` does. */
  cycleArticulation(measureIndex: number, note: NoteIdentity): void;
  /** Undoes the last change to the Notes of this difficulty, and saves. */
  undo(): void;
  /** Redoes the last undone change of this difficulty, and saves. */
  redo(): void;
  canUndo: boolean;
  canRedo: boolean;
  /** Puts the Original Drum part's Notes back in one Measure, and saves. */
  revertMeasure(measureIndex: number): void;
  /** Puts the whole Original Drum part back, and saves. */
  revertDrumPart(): void;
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
 * the `stored` edits the first time its Drum part is shown. Everything is
 * dropped when the Song closes.
 */
export function useEditSession(
  original: DrumPart | undefined,
  { stored, onChange }: UseEditSessionOptions = {},
): UseEditSessionResult {
  const [sessions, setSessions] = useState(
    () => new Map<DrumPart, EditSession>(),
  );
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
  const addNote = useCallback(
    (measureIndex: number, tick: number, drum: Drum) => {
      if (!session) {
        return [];
      }

      const result = session.addNote(measureIndex, tick, drum);

      commit(result.session);

      return result.replaced;
    },
    [session, commit],
  );
  const removeNote = useCallback(
    (measureIndex: number, note: NoteIdentity) => {
      if (session) {
        commit(session.removeNote(measureIndex, note));
      }
    },
    [session, commit],
  );
  const cycleArticulation = useCallback(
    (measureIndex: number, note: NoteIdentity) => {
      if (session) {
        commit(session.cycleArticulation(measureIndex, note));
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
  const isMeasureEdited = useCallback(
    (measureIndex: number) => session?.isMeasureEdited(measureIndex) ?? false,
    [session],
  );

  return {
    drumPart: session?.drumPart ?? original,
    addNote,
    removeNote,
    cycleArticulation,
    undo,
    redo,
    canUndo: session?.canUndo ?? false,
    canRedo: session?.canRedo ?? false,
    revertMeasure,
    revertDrumPart,
    isMeasureEdited,
    isDrumPartEdited: session?.isDrumPartEdited ?? false,
  };
}
