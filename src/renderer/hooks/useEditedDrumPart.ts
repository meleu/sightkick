import { useCallback, useEffect, useMemo } from 'react';
import { App } from 'antd';
import { Difficulty } from 'scan-chart';
import {
  DrumPartFingerprint,
  IpcResult,
  IpcSaveEditedDrumPartPayload,
  isIpcError,
  Song,
} from '../../types';
import { StoredMeasures } from './useEditSession';

interface UseEditedDrumPartOptions {
  id: string | undefined;
  difficulty: Difficulty;
  song: Song | undefined;
  fingerprint: DrumPartFingerprint | undefined;
}

interface UseEditedDrumPartResult {
  /** The stored edits to play, when they were made for the Chart and Kit the Song has now. */
  stored: StoredMeasures | undefined;
  /** Saves every edit of the difficulty, telling the drummer if it fails. */
  save(measures: StoredMeasures): void;
}

const sameFingerprint = (a: DrumPartFingerprint, b: DrumPartFingerprint) =>
  a.chartHash === b.chartHash &&
  a.proDrums === b.proDrums &&
  a.fiveLaneDrums === b.fiveLaneDrums;

/** Reads and autosaves a Song's Edited Drum part for one difficulty. */
export function useEditedDrumPart({
  id,
  difficulty,
  song,
  fingerprint,
}: UseEditedDrumPartOptions): UseEditedDrumPartResult {
  const { notification } = App.useApp();
  const part = song?.editedDrumParts?.[difficulty];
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
    (measures: StoredMeasures) => {
      if (!id || !fingerprint) {
        return;
      }

      const payload: IpcSaveEditedDrumPartPayload = {
        id,
        difficulty,
        editedDrumPart: { fingerprint, measures },
      };

      window.electron.ipcRenderer.sendMessage('save-edited-drum-part', payload);
    },
    [id, difficulty, fingerprint],
  );

  return { stored, save };
}
