import { RefObject, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { DrumPart } from '../../chart-parser/drum-part';
import type { Lyric } from '../../chart-parser/lyrics';
import { renderMusic, SheetMusicOptions } from '../../chart-parser/renderer';
import { RenderData } from '../../chart-parser/types';
import { SHEET_MUSIC_COLORS } from '../constants';
import { SheetFit } from '../types';

interface UseSheetMusicParams {
  drumPart: DrumPart | undefined;
  /** Must be memoised, like `options`. */
  lyrics: Lyric[];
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

/** What the sheet music was last drawn from and into, other than the options. */
interface Drawn {
  container: HTMLDivElement;
  drumPart: DrumPart;
  lyrics: Lyric[];
  fit: SheetFit | undefined;
}

/** Calls `callback` once the browser has painted, unless the returned function is called first. */
function afterPaint(callback: () => void): () => void {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  // Frame callbacks run before the paint, and a new task runs after it.
  const frame = requestAnimationFrame(() => {
    timeout = setTimeout(callback);
  });

  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(timeout);
  };
}

/**
 * Draws a Drum part and the Chart's Lyrics into the container the returned ref is attached to.
 * Drawing blocks the page, so when only the options change, the control that changed
 * them is painted first. Anything else is drawn at once, with the latest options.
 */
export function useSheetMusic({
  drumPart,
  lyrics,
  options,
  fit,
}: UseSheetMusicParams): UseSheetMusicResult {
  const vexflowContainerRef = useRef<HTMLDivElement>(null);
  const [{ renderData, drawnFit }, setDrawing] = useState<{
    renderData: RenderData[];
    drawnFit?: SheetFit;
  }>({ renderData: [] });
  const drawnRef = useRef<Drawn>(undefined);

  useEffect(() => {
    const container = vexflowContainerRef.current;

    if (!container || !drumPart) {
      return;
    }

    const draw = () => {
      drawnRef.current = { container, drumPart, lyrics, fit };
      setDrawing({
        renderData: renderMusic(
          container,
          drumPart,
          lyrics,
          SHEET_MUSIC_COLORS,
          options,
          fit?.rowWidth,
        ),
        drawnFit: fit,
      });
    };
    const drawn = drawnRef.current;
    const onlyOptionsChanged =
      drawn?.container === container &&
      drawn.drumPart === drumPart &&
      drawn.lyrics === lyrics &&
      drawn.fit === fit;

    if (onlyOptionsChanged) {
      // Without flushSync, a frame could show the new sheet music with the playhead
      // still placed on the old one.
      return afterPaint(() => flushSync(draw));
    }

    draw();
  }, [drumPart, lyrics, options, fit]);

  return { renderData, drawnFit, vexflowContainerRef };
}
