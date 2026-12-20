import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

/** The edits of `song`: those saved since it loaded, or else its stored ones. */
function partsOf(saved: SavedParts | undefined, song: Song | undefined) {
  return saved && saved.song === song ? saved.parts : song?.editedDrumParts;
}

interface SavedParts {
  song: Song;
  parts: EditedDrumParts;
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
  const [saved, setSaved] = useState<SavedParts>();
  const parts = partsOf(saved, song);
  const part = parts?.[difficulty];
  const fitsChart =
    part && fingerprint
      ? sameFingerprint(part.fingerprint, fingerprint)
      : undefined;
  const stored = useMemo(
    () => (fitsChart ? part?.measures : undefined),
    [fitsChart, part],
  );
  const outdated = fitsChart === false;
  // The reply listener of the discard on its way, if any. One at a time.
  const pendingDiscardRef = useRef<() => void>(undefined);

  useEffect(() => () => pendingDiscardRef.current?.(), []);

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
    if (!id || !song || pendingDiscardRef.current) {
      return;
    }

    const payload: IpcDiscardEditedDrumPartPayload = { id, difficulty };

    pendingDiscardRef.current = window.electron.ipcRenderer.once<
      IpcResult<Song>
    >('discard-edited-drum-part', (reply) => {
      pendingDiscardRef.current = undefined;

      if (isIpcError(reply)) {
        notification.error({
          title: "Couldn't discard your edits",
          description: 'Your outdated edits are still kept. Try again.',
          placement: 'bottomRight',
        });

        return;
      }

      // Only this difficulty goes; the others' edits are kept.
      setSaved((earlier) => {
        const { [difficulty]: _discarded, ...others } =
          partsOf(earlier, song) ?? {};

        return { song, parts: others };
      });
    });
    window.electron.ipcRenderer.sendMessage(
      'discard-edited-drum-part',
      payload,
    );
  }, [id, song, difficulty, notification]);

  return { stored, outdated, save, discard };
}
