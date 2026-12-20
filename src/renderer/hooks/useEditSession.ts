import { useCallback, useState } from 'react';
import { DrumPart } from '../../chart-parser/drum-part';
import { Drum } from '../../chart-parser/kit';
import { Note } from '../../chart-parser/types';
import { EditSession } from '../services/edit-session/edit-session';

interface UseEditSession {
  /** The Drum part to show and play: the Original with the edits in place. */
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
export function useEditSession(original: DrumPart | undefined): UseEditSession {
  const [session, setSession] = useState(() =>
    original ? EditSession.start(original) : undefined,
  );
  const current =
    session && session.original === original ? session : undefined;

  if (original && !current) {
    setSession(EditSession.start(original));
  }

  const addNote = useCallback(
    (measureIndex: number, tick: number, drum: Drum) => {
      if (!current) {
        return [];
      }

      const result = current.addNote(measureIndex, tick, drum);

      setSession(result.session);

      return result.replaced;
    },
    [current],
  );
  const removeNote = useCallback(
    (
      measureIndex: number,
      note: Pick<Note, 'tick' | 'drum' | 'doubleKick'>,
    ) => {
      if (current) {
        setSession(current.removeNote(measureIndex, note));
      }
    },
    [current],
  );

  return {
    drumPart: current?.drumPart ?? original,
    addNote,
    removeNote,
  };
}
