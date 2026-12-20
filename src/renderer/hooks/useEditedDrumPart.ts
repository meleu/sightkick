import { useCallback, useEffect, useMemo, useState } from 'react';
import { App } from 'antd';
import { Difficulty } from 'scan-chart';
import {
  DrumPartFingerprint,
  EditedDrumParts,
  EditedMeasures,
  IpcResult,
  IpcSaveEditedDrumPartPayload,
  isIpcError,
  sameFingerprint,
  Song,
} from '../../types';

interface UseEditedDrumPartOptions {
  id: string | undefined;
  difficulty: Difficulty;
  song: Song | undefined;
  fingerprint: DrumPartFingerprint | undefined;
}

interface UseEditedDrumPartResult {
  /** The stored edits to play, unless they are an Outdated Edited Drum part. */
  stored: EditedMeasures | undefined;
  /** Saves every edit of the difficulty, telling the drummer if it fails. */
  save(measures: EditedMeasures): void;
}

/**
 * Reads and autosaves a Song's Edited Drum part for one difficulty. The edits
 * saved since the Song loaded are kept, so a difficulty played again picks
 * them up.
 */
export function useEditedDrumPart({
  id,
  difficulty,
  song,
  fingerprint,
}: UseEditedDrumPartOptions): UseEditedDrumPartResult {
  const { notification } = App.useApp();
  const [saved, setSaved] = useState<{
    song: Song;
    parts: EditedDrumParts;
  }>();
  const parts =
    saved && saved.song === song ? saved.parts : song?.editedDrumParts;
  const part = parts?.[difficulty];
  const stored = useMemo(
    () =>
      part && fingerprint && sameFingerprint(part.fingerprint, fingerprint)
        ? part.measures
        : undefined,
    [part, fingerprint],
  );

  useEffect(
    () =>
      window.electron.ipcRenderer.on<IpcResult<Song>>(
        'save-edited-drum-part',
        (reply) => {
          if (isIpcError(reply)) {
            notification.error({
              title: "Couldn't save your edit",
              description:
                'Your last change may be lost if you close the Song. Your next change saves every edit again.',
              placement: 'bottomRight',
            });
          }
        },
      ),
    [notification],
  );

  const save = useCallback(
    (measures: EditedMeasures) => {
      if (!id || !song || !fingerprint) {
        return;
      }

      const payload: IpcSaveEditedDrumPartPayload = {
        id,
        difficulty,
        editedDrumPart: { fingerprint, measures },
      };

      setSaved({
        song,
        parts: { ...parts, [difficulty]: payload.editedDrumPart },
      });
      window.electron.ipcRenderer.sendMessage('save-edited-drum-part', payload);
    },
    [id, song, difficulty, fingerprint, parts],
  );

  return { stored, save };
}
