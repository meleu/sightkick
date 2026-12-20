import { useCallback, useState } from 'react';
import { DrumPart } from '../../chart-parser/drum-part';
import { Drum } from '../../chart-parser/kit';
import { Note } from '../../chart-parser/types';
import { EditSession } from '../services/edit-session';

/** The Notes of each edited Measure, by Measure index, as Player data keeps them. */
export type StoredMeasures = Readonly<Record<number, readonly Note[]>>;

interface UseEditSessionOptions {
  /** Edits to pick up when a session starts. */
  stored?: StoredMeasures;
  /** Called after each edit with every edited Measure of the session. */
  onChange?(measures: StoredMeasures): void;
}

interface UseEditSessionResult {
  /** The Drum part to show and play: the Original Drum part with the edits in place. */
  drumPart: DrumPart | undefined;
  /** Adds a Note, returning the Notes of the same Lane it replaced. */
  addNote(measureIndex: number, tick: number, drum: Drum): readonly Note[];
  removeNote(
    measureIndex: number,
    note: Pick<Note, 'tick' | 'drum' | 'doubleKick'>,
  ): void;
}

/** Stored edits that don't fit the Drum part are left out, so it still plays. */
function startSession(original: DrumPart, stored?: StoredMeasures) {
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
 * Connects an EditSession to React. A new Original Drum part, such as after a
 * difficulty switch, starts a new session from the `stored` edits.
 */
export function useEditSession(
  original: DrumPart | undefined,
  { stored, onChange }: UseEditSessionOptions = {},
): UseEditSessionResult {
  const [session, setSession] = useState(() =>
    original ? startSession(original, stored) : undefined,
  );
  const sessionForOriginal =
    session && session.original === original ? session : undefined;

  if (original && !sessionForOriginal) {
    setSession(startSession(original, stored));
  }

  const commit = useCallback(
    (next: EditSession) => {
      setSession(next);
      onChange?.(Object.fromEntries(next.editedMeasures));
    },
    [onChange],
  );
  const addNote = useCallback(
    (measureIndex: number, tick: number, drum: Drum) => {
      if (!sessionForOriginal) {
        return [];
      }

      const result = sessionForOriginal.addNote(measureIndex, tick, drum);

      commit(result.session);

      return result.replaced;
    },
    [sessionForOriginal, commit],
  );
  const removeNote = useCallback(
    (
      measureIndex: number,
      note: Pick<Note, 'tick' | 'drum' | 'doubleKick'>,
    ) => {
      if (sessionForOriginal) {
        commit(sessionForOriginal.removeNote(measureIndex, note));
      }
    },
    [sessionForOriginal, commit],
  );

  return {
    drumPart: sessionForOriginal?.drumPart ?? original,
    addNote,
    removeNote,
  };
}
