import { useCallback, useEffect, useMemo, useState } from 'react';
import { App } from 'antd';
import { Difficulty } from 'scan-chart';
import {
  DrumPartFingerprint,
  EditedDrumParts,
  EditedMeasures,
  IpcDiscardEditedDrumPartPayload,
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
  /** Whether the difficulty's stored edits are an Outdated Edited Drum part. */
  outdated: boolean;
  /** Saves every edit of the difficulty, telling the drummer if it fails. */
  save(measures: EditedMeasures): void;
  /**
   * Deletes every edit of the difficulty, outdated or not, once main confirms,
   * telling the drummer if it fails.
   */
  discard(): void;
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
  const fits =
    part !== undefined &&
    fingerprint !== undefined &&
    sameFingerprint(part.fingerprint, fingerprint);
  const stored = useMemo(
    () => (fits ? part.measures : undefined),
    [fits, part],
  );
  const outdated = part !== undefined && fingerprint !== undefined && !fits;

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
  const discard = useCallback(() => {
    if (!id || !song) {
      return;
    }

    const payload: IpcDiscardEditedDrumPartPayload = { id, difficulty };

    window.electron.ipcRenderer.once<IpcResult<Song>>(
      'discard-edited-drum-part',
      (reply) => {
        if (isIpcError(reply)) {
          notification.error({
            title: "Couldn't discard your edits",
            description: 'Your outdated edits are still kept. Try again.',
            placement: 'bottomRight',
          });

          return;
        }

        // Edits saved while the discard was on its way are kept.
        setSaved((earlier) => {
          const kept =
            earlier && earlier.song === song
              ? earlier.parts
              : song.editedDrumParts;
          const { [difficulty]: _discarded, ...others } = kept ?? {};

          return { song, parts: others };
        });
      },
    );
    window.electron.ipcRenderer.sendMessage(
      'discard-edited-drum-part',
      payload,
    );
  }, [id, song, difficulty, notification]);

  return { stored, outdated, save, discard };
}
