import { useEffect, useMemo } from 'react';
import { App } from 'antd';
import { Difficulty } from 'scan-chart';
import { DrumPart } from '../../chart-parser/drum-part';

interface UseDrumPartParams {
  fileData: Buffer | undefined;
  format: 'mid' | 'chart';
  fiveLaneDrums: boolean;
  proDrums: boolean;
  difficulty: Difficulty;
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
  const drumPart = useMemo(() => {
    if (!fileData) {
      return undefined;
    }

    try {
      return DrumPart.open({
        fileData,
        format,
        fiveLaneDrums,
        proDrums,
        difficulty,
      });
    } catch {
      return undefined;
    }
  }, [fileData, format, fiveLaneDrums, proDrums, difficulty]);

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
