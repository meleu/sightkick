import { RefObject, useEffect, useRef, useState } from 'react';
import { DrumPart } from '../../chart-parser/drum-part';
import { renderMusic } from '../../chart-parser/renderer';
import { RenderData } from '../../chart-parser/types';
import { SHEET_MUSIC_COLORS } from '../constants';
import { SheetFit, StemDirection } from '../types';

interface UseSheetMusicParams {
  drumPart: DrumPart | undefined;
  showBarNumbers: boolean;
  enableColors: boolean;
  showTempo: boolean;
  showCounts: boolean;
  stemDirection: StemDirection;
  /** How to fit the sheet music to the screen, unless its size is fixed. */
  fit?: SheetFit;
}

interface UseSheetMusicResult {
  renderData: RenderData[];
  /** The fit `renderData` was drawn for, which lags behind a new one. */
  drawnFit: SheetFit | undefined;
  vexflowContainerRef: RefObject<HTMLDivElement | null>;
}

/** Draws a Drum part into the container the returned ref is attached to. */
export function useSheetMusic({
  drumPart,
  showBarNumbers,
  enableColors,
  showTempo,
  showCounts,
  stemDirection,
  fit,
}: UseSheetMusicParams): UseSheetMusicResult {
  const vexflowContainerRef = useRef<HTMLDivElement>(null);
  const [{ renderData, drawnFit }, setDrawing] = useState<{
    renderData: RenderData[];
    drawnFit?: SheetFit;
  }>({ renderData: [] });

  useEffect(() => {
    if (!vexflowContainerRef.current || !drumPart) {
      return;
    }

    setDrawing({
      renderData: renderMusic(
        vexflowContainerRef.current,
        drumPart,
        SHEET_MUSIC_COLORS,
        showBarNumbers,
        enableColors,
        showTempo,
        stemDirection,
        fit?.rowWidth,
        showCounts,
      ),
      drawnFit: fit,
    });
  }, [
    drumPart,
    showBarNumbers,
    enableColors,
    showTempo,
    showCounts,
    stemDirection,
    fit,
  ]);

  return { renderData, drawnFit, vexflowContainerRef };
}
