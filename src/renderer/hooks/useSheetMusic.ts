import { RefObject, useEffect, useRef, useState } from 'react';
import { DrumPart } from '../../chart-parser/drum-part';
import { renderMusic } from '../../chart-parser/renderer';
import { RenderData } from '../../chart-parser/types';
import { SHEET_MUSIC_COLORS } from '../constants';
import { StemDirection } from '../types';

interface UseSheetMusicParams {
  drumPart: DrumPart | undefined;
  showBarNumbers: boolean;
  enableColors: boolean;
  showTempo: boolean;
  stemDirection: StemDirection;
  /** The width every row has to fit in, unless their size is fixed. */
  fitRowWidth?: number;
}

interface UseSheetMusicResult {
  renderData: RenderData[];
  vexflowContainerRef: RefObject<HTMLDivElement | null>;
}

/** Draws a Drum part into the container the returned ref is attached to. */
export function useSheetMusic({
  drumPart,
  showBarNumbers,
  enableColors,
  showTempo,
  stemDirection,
  fitRowWidth,
}: UseSheetMusicParams): UseSheetMusicResult {
  const vexflowContainerRef = useRef<HTMLDivElement>(null);
  const [renderData, setRenderData] = useState<RenderData[]>([]);

  useEffect(() => {
    if (!vexflowContainerRef.current || !drumPart) {
      return;
    }

    setRenderData(
      renderMusic(
        vexflowContainerRef.current,
        drumPart,
        SHEET_MUSIC_COLORS,
        showBarNumbers,
        enableColors,
        showTempo,
        stemDirection,
        fitRowWidth,
      ),
    );
  }, [
    drumPart,
    showBarNumbers,
    enableColors,
    showTempo,
    stemDirection,
    fitRowWidth,
  ]);

  return { renderData, vexflowContainerRef };
}
