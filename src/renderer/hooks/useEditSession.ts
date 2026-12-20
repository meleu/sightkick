import { useCallback, useState } from 'react';
import { DrumPart } from '../../chart-parser/drum-part';
import { Drum } from '../../chart-parser/kit';
import { Note } from '../../chart-parser/types';
import { EditSession } from '../services/edit-session';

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

/**
 * Connects an EditSession to React. A new Original Drum part, such as after a
 * difficulty switch, starts a new session. Edits are kept in memory only.
 */
export function useEditSession(
  original: DrumPart | undefined,
): UseEditSessionResult {
  const [session, setSession] = useState(() =>
    original ? EditSession.start(original) : undefined,
  );
  const sessionForOriginal =
    session && session.original === original ? session : undefined;

  if (original && !sessionForOriginal) {
    setSession(EditSession.start(original));
  }

  const addNote = useCallback(
    (measureIndex: number, tick: number, drum: Drum) => {
      if (!sessionForOriginal) {
        return [];
      }

      const result = sessionForOriginal.addNote(measureIndex, tick, drum);

      setSession(result.session);

      return result.replaced;
    },
    [sessionForOriginal],
  );
  const removeNote = useCallback(
    (
      measureIndex: number,
      note: Pick<Note, 'tick' | 'drum' | 'doubleKick'>,
    ) => {
      if (sessionForOriginal) {
        setSession(sessionForOriginal.removeNote(measureIndex, note));
      }
    },
    [sessionForOriginal],
  );

  return {
    drumPart: sessionForOriginal?.drumPart ?? original,
    addNote,
    removeNote,
  };
}
