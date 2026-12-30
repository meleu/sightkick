import { RefObject, useEffect, useRef, useState } from 'react';
import { DrumPart } from '../../chart-parser/drum-part';
import { renderMusic, SheetMusicOptions } from '../../chart-parser/renderer';
import { RenderData } from '../../chart-parser/types';
import { SHEET_MUSIC_COLORS } from '../constants';
import { SheetFit } from '../types';

interface UseSheetMusicParams {
  drumPart: DrumPart | undefined;
  /** Must be memoised: a new object redraws, which renders the caller again. */
  options: SheetMusicOptions;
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
  options,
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
        options,
        fit?.rowWidth,
      ),
      drawnFit: fit,
    });
  }, [drumPart, options, fit]);

  return { renderData, drawnFit, vexflowContainerRef };
}
