import { useEffect, useMemo } from 'react';
import { App } from 'antd';
import { Difficulty } from 'scan-chart';
import { DrumPart } from '../../chart-parser/drum-part';

interface UseDrumPartParams {
  fileData: Buffer | Uint8Array | undefined;
  format: 'mid' | 'chart';
  fiveLaneDrums: boolean;
  proDrums: boolean;
  difficulty: Difficulty;
}

/**
 * The Drum parts opened from each loaded Chart file. Opening a difficulty
 * again gives back the same Original Drum part, and with it that difficulty's
 * edit history. A file's Drum parts go when the file does.
 */
const openedDrumParts = new WeakMap<
  Buffer | Uint8Array,
  Map<string, DrumPart | undefined>
>();

/** Opens a Drum part once per Chart file, or `undefined` if it can't be parsed. */
function openOnce(file: Parameters<typeof DrumPart.open>[0]) {
  const { fileData, format, fiveLaneDrums, proDrums, difficulty } = file;
  const key = [format, fiveLaneDrums, proDrums, difficulty].join(' ');
  const parts = openedDrumParts.get(fileData) ?? new Map();

  openedDrumParts.set(fileData, parts);

  if (!parts.has(key)) {
    try {
      parts.set(key, DrumPart.open(file));
    } catch {
      parts.set(key, undefined);
    }
  }

  return parts.get(key);
}

/** Opens a Song's Drum part, telling the player if it can't be opened. */
export function useDrumPart({
  fileData,
  format,
  fiveLaneDrums,
  proDrums,
  difficulty,
}: UseDrumPartParams): DrumPart | undefined {
  const { notification } = App.useApp();
  const drumPart = useMemo(
    () =>
      fileData &&
      openOnce({ fileData, format, fiveLaneDrums, proDrums, difficulty }),
    [fileData, format, fiveLaneDrums, proDrums, difficulty],
  );

  useEffect(() => {
    if (fileData && !drumPart) {
      notification.error({
        title: 'Chart parse failed',
        description:
          "This song's chart could not be parsed and cannot be displayed.",
        placement: 'bottomRight',
      });
    }
  }, [fileData, drumPart, notification]);

  return drumPart;
}
